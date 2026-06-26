/**
 * Motor de Cálculo para la Norma IRAM 15-1 / ISO 2859-1
 * Procesa la lógica de inspección por atributos: simple, doble y múltiple.
 * Incluye cálculos estadísticos dinámicos (Binomial/Poisson) de riesgos, curva CO y AOQL.
 */

const IramEngine = {
    // Orden estricto de las letras código según la norma
    LETTERS: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'P', 'Q', 'R', 'S'],
    
    // Caché para el logaritmo de los factoriales
    _logFactCache: [0, 0], // ln(0!) = 0, ln(1!) = 0

    /**
     * Retorna ln(x!) de forma eficiente usando caché (memoization).
     */
    _logFactorial(x) {
        if (x < 0) return 0;
        while (this._logFactCache.length <= x) {
            const n = this._logFactCache.length;
            this._logFactCache.push(this._logFactCache[n - 1] + Math.log(n));
        }
        return this._logFactCache[x];
    },

    /**
     * Calcula ln(n! / (d! * (n-d)!)) para evitar desbordamiento numérico.
     */
    _logCombinatoria(n, d) {
        if (d < 0 || d > n) return -Infinity;
        return this._logFactorial(n) - this._logFactorial(d) - this._logFactorial(n - d);
    },

    /**
     * Calcula la Probabilidad de Aceptación (Pa) usando distribución Binomial.
     */
    calcularPaBinomial(n, Ac, p) {
        if (p <= 0) return 1.0;
        if (p >= 1) return Ac >= n ? 1.0 : 0.0;
        
        let sum = 0.0;
        const logP = Math.log(p);
        const log1MinusP = Math.log(1.0 - p);

        for (let d = 0; d <= Ac; d++) {
            const logTerm = this._logCombinatoria(n, d) + d * logP + (n - d) * log1MinusP;
            sum += Math.exp(logTerm);
        }
        return Math.min(1.0, Math.max(0.0, sum));
    },

    /**
     * Calcula la Probabilidad de Aceptación (Pa) usando distribución de Poisson.
     */
    calcularPaPoisson(n, Ac, p) {
        const lambda = n * p;
        if (lambda <= 0) return 1.0;

        let sum = 0.0;
        const logLambda = Math.log(lambda);

        for (let d = 0; d <= Ac; d++) {
            const logTerm = -lambda + d * logLambda - this._logFactorial(d);
            sum += Math.exp(logTerm);
        }
        return Math.min(1.0, Math.max(0.0, sum));
    },

    /**
     * Calcula Pa según el modo seleccionado (binomial o poisson).
     */
    calcularPa(n, Ac, p, modo) {
        return modo === 'binomial' ? 
            this.calcularPaBinomial(n, Ac, p) : 
            this.calcularPaPoisson(n, Ac, p);
    },

    /**
     * Calcula el Riesgo del Productor (Alpha) en porcentaje en el punto p = AQL.
     */
    calcularRiesgoProductor(n, Ac, aqlPercent, modo) {
        const p = aqlPercent / 100.0;
        const Pa = this.calcularPa(n, Ac, p, modo);
        return (1.0 - Pa) * 100.0;
    },

    /**
     * Calcula el LTPD (Riesgo del Consumidor Beta = 10%) mediante el método de bisección.
     * Retorna el porcentaje p * 100 donde Pa(p) = 0.10.
     */
    calcularLTPD(n, Ac, modo) {
        let low = 0.0;
        let high = 1.0;
        const target = 0.10;
        const epsilon = 1e-7;

        // Bisección numérica
        for (let i = 0; i < 30; i++) {
            const mid = (low + high) / 2;
            const Pa = this.calcularPa(n, Ac, mid, modo);

            if (Math.abs(Pa - target) < epsilon) {
                return mid * 100.0;
            }
            if (Pa > target) {
                low = mid;
            } else {
                high = mid;
            }
        }
        return ((low + high) / 2) * 100.0;
    },

    /**
     * Calcula el Límite de Calidad Media de Salida (AOQL) mediante optimización lineal.
     * Retorna el porcentaje máximo de p * Pa(p) * 100.
     */
    calcularAOQL(n, Ac, modo) {
        let maxAOQ = 0.0;
        const steps = 1000;

        for (let i = 0; i <= steps; i++) {
            const p = i / steps;
            const Pa = this.calcularPa(n, Ac, p, modo);
            const aoq = p * Pa;
            if (aoq > maxAOQ) {
                maxAOQ = aoq;
            }
        }
        return maxAOQ * 100.0;
    },

    /**
     * Busca la clave de AQL que coincida numéricamente con el valor ingresado.
     */
    _buscarClaveAQL(plans, aqlStr) {
        const aqlNum = parseFloat(aqlStr.replace(',', '.'));
        return Object.keys(plans).find(k => Math.abs(parseFloat(k) - aqlNum) < 0.0001);
    },

    /**
     * Busca el plan de muestreo "gemelo" normal en la Tabla 2-A.
     * Dado el Ac_operativo y la letra código original, busca qué AQL produce ese Ac en la Tabla 2-A.
     */
    buscarGemeloNormal(letraOriginal, acOperativo) {
        const tablaNormal = IRAM_DATA.Tabla_2_A;
        if (!tablaNormal) return null;

        const letraInfo = tablaNormal[letraOriginal];
        if (!letraInfo) return null;

        // Buscar el AQL en plans que dé exactamente el Ac esperado
        const aqlEquivKey = Object.keys(letraInfo.plans).find(aqlKey => {
            const plan = letraInfo.plans[aqlKey];
            return Array.isArray(plan) && plan[0] === acOperativo;
        });

        if (aqlEquivKey) {
            return {
                aql: aqlEquivKey,
                n: letraInfo.sampleSize,
                Ac: acOperativo,
                Re: acOperativo + 1
            };
        }
        return null;
    },

    /**
     * Obtiene la letra código inicial según el tamaño del lote y el nivel de inspección.
     */
    obtenerLetraCodigo(lote, nivel) {
        if (typeof IRAM_DATA === 'undefined' || !IRAM_DATA.Tabla_1) {
            throw new Error("Datos de la norma no cargados");
        }
        
        const filaIndex = IRAM_DATA.Tabla_1.lotSizes.findIndex(r => lote >= r[0] && (r[1] === null || lote <= r[1]));
        if (filaIndex === -1) return null;
        
        return IRAM_DATA.Tabla_1[nivel]?.[filaIndex] || null;
    },

    /**
     * Resuelve el plan de muestreo simple contemplando la regla de la flecha.
     */
    resolverSimple(letraInicial, aql, severidad, lote) {
        const tablaName = `Tabla_2_${this._sufijoSeveridad(severidad)}`;
        const tabla = IRAM_DATA[tablaName];
        if (!tabla) return null;

        let letraActual = letraInicial;
        let iteraciones = 0;

        while (iteraciones < this.LETTERS.length) {
            const letraInfo = tabla[letraActual];
            if (!letraInfo) return null;

            const aqlKey = this._buscarClaveAQL(letraInfo.plans, aql);
            if (!aqlKey) return null;

            const plan = letraInfo.plans[aqlKey];
            if (!plan) return null;

            if (plan === 'DOWN') {
                const idx = this.LETTERS.indexOf(letraActual);
                if (idx < this.LETTERS.length - 1) {
                    letraActual = this.LETTERS[idx + 1];
                } else {
                    break;
                }
            } else if (plan === 'UP') {
                const idx = this.LETTERS.indexOf(letraActual);
                if (idx > 0) {
                    letraActual = this.LETTERS[idx - 1];
                } else {
                    break;
                }
            } else {
                // Plan numérico [Ac, Re]
                let n = letraInfo.sampleSize;
                let nota = "";
                let inspeccion100 = false;
                let advertenciaHueco = "";

                if (n >= lote) {
                    n = lote;
                    inspeccion100 = true;
                    nota = "Tamaño de muestra iguala o excede el tamaño del lote. Se realiza inspección 100%.";
                }

                // Lógica de Huecos (Inspección Simplificada)
                // Ej: Ac = 1, Re = 4. Brecha > 1.
                if (plan[1] - plan[0] > 1) {
                    advertenciaHueco = `Atención: Plan con brecha operativa (Ac: ${plan[0]}, Re: ${plan[1]}). Si se encuentran defectos entre Ac + 1 y Re - 1, el lote se acepta pero se pierde el beneficio de Inspección Simplificada para el próximo lote.`;
                }

                return {
                    letraOriginal: letraInicial,
                    letraAplicada: letraActual,
                    n: n,
                    Ac: plan[0],
                    Re: plan[1],
                    tablaOrigen: this._nombreTablaSimple(severidad),
                    inspeccion100: inspeccion100,
                    nota: nota,
                    advertenciaHueco: advertenciaHueco
                };
            }
            iteraciones++;
        }
        return null;
    },

    /**
     * Resuelve el plan de muestreo doble contemplando flechas.
     */
    resolverDoble(letraInicial, aql, severidad, lote) {
        const tablaName = `Tabla_3_${this._sufijoSeveridad(severidad)}`;
        const tabla = IRAM_DATA[tablaName];
        if (!tabla) return null;

        let letraActual = letraInicial;
        let iteraciones = 0;

        while (iteraciones < this.LETTERS.length) {
            const letraInfo = tabla[letraActual];
            if (!letraInfo) return null;

            const aqlKey = this._buscarClaveAQL(letraInfo.plans, aql);
            if (!aqlKey) return null;

            const plan = letraInfo.plans[aqlKey];
            if (!plan) return null;

            if (plan === 'DOWN') {
                const idx = this.LETTERS.indexOf(letraActual);
                if (idx < this.LETTERS.length - 1) {
                    letraActual = this.LETTERS[idx + 1];
                } else {
                    break;
                }
            } else if (plan === 'UP') {
                const idx = this.LETTERS.indexOf(letraActual);
                if (idx > 0) {
                    letraActual = this.LETTERS[idx - 1];
                } else {
                    break;
                }
            } else if (plan === '*') {
                // Usar plan simple correspondiente
                const planSimple = this.resolverSimple(letraActual, aql, severidad, lote);
                if (planSimple) {
                    planSimple.nota = "Plan doble no disponible para esta combinación. Se aplica el plan simple correspondiente según la norma.";
                    return planSimple;
                }
                return null;
            } else {
                // Plan doble estructurado {"first": [Ac1, Re1], "second": [Ac2, Re2]}
                const n1 = letraInfo.sampleSizes[0];
                const n2 = letraInfo.sampleSizes[1];
                return {
                    letraOriginal: letraInicial,
                    letraAplicada: letraActual,
                    n1: n1,
                    n2: n2,
                    nAcum: n1 + n2,
                    Ac1: plan.first[0],
                    Re1: plan.first[1],
                    Ac2: plan.second[0],
                    Re2: plan.second[1],
                    tablaOrigen: this._nombreTablaDoble(severidad),
                    esDoble: true
                };
            }
            iteraciones++;
        }
        return null;
    },

    /**
     * Resuelve el plan de muestreo múltiple (5 etapas).
     */
    resolverMultiple(letraInicial, aql, severidad, lote) {
        const tablaName = `Tabla_4_${this._sufijoSeveridad(severidad)}`;
        const tabla = IRAM_DATA[tablaName];
        if (!tabla) return null;

        let letraActual = letraInicial;
        let iteraciones = 0;

        while (iteraciones < this.LETTERS.length) {
            const letraInfo = tabla[letraActual];
            if (!letraInfo) return null;

            const aqlKey = this._buscarClaveAQL(letraInfo.plans, aql);
            if (!aqlKey) return null;

            const plan = letraInfo.plans[aqlKey];
            if (!plan) return null;

            if (plan === 'DOWN') {
                const idx = this.LETTERS.indexOf(letraActual);
                if (idx < this.LETTERS.length - 1) {
                    letraActual = this.LETTERS[idx + 1];
                } else {
                    break;
                }
            } else if (plan === 'UP') {
                const idx = this.LETTERS.indexOf(letraActual);
                if (idx > 0) {
                    letraActual = this.LETTERS[idx - 1];
                } else {
                    break;
                }
            } else if (plan === '*' || plan === '++') {
                const planSimple = this.resolverSimple(letraActual, aql, severidad, lote);
                if (planSimple) {
                    planSimple.nota = `Plan múltiple no disponible para esta combinación. Se aplica el plan simple correspondiente.`;
                    return planSimple;
                }
                return null;
            } else {
                // Plan múltiple estructurado con 5 etapas
                const sizes = letraInfo.sampleSizes;
                const etapas = [
                    { n: sizes[0], nAcum: sizes[0], Ac: plan.first[0], Re: plan.first[1] },
                    { n: sizes[1], nAcum: sizes[0] + sizes[1], Ac: plan.second[0], Re: plan.second[1] },
                    { n: sizes[2], nAcum: sizes[0] + sizes[1] + sizes[2], Ac: plan.third[0], Re: plan.third[1] },
                    { n: sizes[3], nAcum: sizes[0] + sizes[1] + sizes[2] + sizes[3], Ac: plan.fourth[0], Re: plan.fourth[1] },
                    { n: sizes[4], nAcum: sizes[0] + sizes[1] + sizes[2] + sizes[3] + sizes[4], Ac: plan.fifth[0], Re: plan.fifth[1] }
                ];
                return {
                    letraOriginal: letraInicial,
                    letraAplicada: letraActual,
                    etapas: etapas,
                    tablaOrigen: this._nombreTablaMultiple(severidad),
                    esMultiple: true
                };
            }
            iteraciones++;
        }
        return null;
    },

    _nombreTablaSimple(sev) {
        if (sev === 'Normal') return "Tabla 2-A (Simple Normal)";
        if (sev === 'Estricta') return "Tabla 2-B (Simple Estricta)";
        return "Tabla 2-C (Simple Simplificada)";
    },

    _nombreTablaDoble(sev) {
        if (sev === 'Normal') return "Tabla 3-A (Doble Normal)";
        if (sev === 'Estricta') return "Tabla 3-B (Doble Estricta)";
        return "Tabla 3-C (Doble Simplificada)";
    },

    _nombreTablaMultiple(sev) {
        if (sev === 'Normal') return "Tabla 4-A (Múltiple Normal)";
        if (sev === 'Estricta') return "Tabla 4-B (Múltiple Estricta)";
        return "Tabla 4-C (Múltiple Simplificada)";
    },

    _sufijoSeveridad(sev) {
        if (sev === 'Normal') return 'A';
        if (sev === 'Estricta') return 'B';
        return 'C';
    }
};
