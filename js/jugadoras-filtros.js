import { handleAutocompletePais, obtenerPaisesConLigas } from '/js/api/pais.js';
import { posicionesAll, obtenerTextoPosicion } from '/js/api/posiciones.js';
import { fetchAllJugadoras, cargarJugadoraDatos, formatearValorMercado, calcularEdad, handleAutocompletePlayer } from '/js/api/jugadora.js';
import { equiposxliga } from '/js/api/equipos.js';
import { ligasxPais } from '/js/api/ligas.js';
import { jugadorasOriginal, displayJugadoras } from './jugadoras.js';
import { t, onLangChange, usaSistemaImperial, cmAPiesPulgadas, piesPulgadasACm } from '/js/utils/i18n.js';

let posicionesCache = [];
let unsubscribeLangPosiciones = null;
let unsubscribeLangFiltros = null;

const ALTURA_MIN_DEFAULT = 140;
const ALTURA_MAX_DEFAULT = 220;
const ALTURA_ABS_MIN = 120;
const ALTURA_ABS_MAX = 220;
const PASO_ALTURA_CM = 1;

// --- VARIABLES INTERNAS PARA LOS STEPPERS EN CASCADA ---
let idxPaisEquipo = 0;
let idxLiga = 0;
let idxEquipo = 0;

let opcionesPaises = [];
let opcionesLigas = [];
let opcionesEquipos = [];
let paisesConLiga = [];

// Inputs filtros
const inputNombre = document.getElementById('input-nombre');
const inputPaises = document.getElementsByClassName('input-pais');
const inputPosiciones = document.getElementById('input-posicion');
const inputValorMin = document.getElementById('input-valor-min');
const inputValorMax = document.getElementById('input-valor-max');
const inputAlturaMin = document.getElementById('input-altura-min');
const inputAlturaMax = document.getElementById('input-altura-max');
const inputEdadMin = document.getElementById('input-edad-min');
const inputEdadMax = document.getElementById('input-edad-max');
const containerPosiciones = document.getElementById('posiciones-grid');

// Estado global de todos los filtros acumulativos
const filtrosEstado = {
    jugadora: null,
    paisEquipo: null,
    liga: null,
    equipo: null,
    pais: null,
    posiciones: [],
    valorMin: null,
    valorMax: null,
    edadMin: null,
    edadMax: null,
    alturaMin: null,
    alturaMax: null
};

function parseNum(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'string') {
        const numLimpio = val.replace(/\./g, '').replace(/,/g, '').trim();
        const n = Number(numLimpio);
        return Number.isFinite(n) ? n : null;
    }
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
}

function parseAltura(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'string' && val.includes("'")) {
        return piesPulgadasACm(val);
    }
    const n = typeof val === 'number'
        ? val
        : parseFloat(String(val).replace(',', '.').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(n) || n <= 0) return null;
    return n < 3 ? Math.round(n * 100) : Math.round(n);
}

function leerAlturaInput(input) {
    if (!input || input.value.trim() === '') return null;
    return usaSistemaImperial()
        ? piesPulgadasACm(input.value)
        : parseAltura(input.value);
}

function ajustarAlturaPaso(claveEstado, inputOtro, deltaCm) {
    if (!inputAlturaMin || !inputAlturaMax) return;
    if (inputAlturaMin.disabled && filtrosEstado.jugadora) return;

    const esMin = claveEstado === 'alturaMin';
    const actualMin = filtrosEstado.alturaMin ?? ALTURA_MIN_DEFAULT;
    const actualMax = filtrosEstado.alturaMax ?? ALTURA_MAX_DEFAULT;

    if (esMin) {
        const nextMin = Math.min(actualMax, Math.max(ALTURA_ABS_MIN, actualMin + deltaCm));
        filtrosEstado.alturaMin = nextMin;
    } else {
        const nextMax = Math.max(actualMin, Math.min(ALTURA_ABS_MAX, actualMax + deltaCm));
        filtrosEstado.alturaMax = nextMax;
    }

    sincronizarUIAlturaPorIdioma();
    aplicarFiltros();
}

function inicializarControlesAltura() {
    document.querySelectorAll('.btn-rango-step[data-target^="input-altura-"]').forEach((btn) => {
        if (btn.dataset.bound === 'true') return;
        btn.dataset.bound = 'true';

        btn.addEventListener('click', () => {
            const esMin = btn.dataset.target === 'input-altura-min';
            const dir = Number(btn.dataset.dir) || 1;
            ajustarAlturaPaso(
                esMin ? 'alturaMin' : 'alturaMax',
                esMin ? inputAlturaMax : inputAlturaMin,
                dir * PASO_ALTURA_CM
            );
        });
    });

    const bindTecladoRueda = (input, claveEstado) => {
        if (!input || input.dataset.stepBound === 'true') return;
        input.dataset.stepBound = 'true';

        input.addEventListener('keydown', (e) => {
            if (input.disabled) return;
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                e.preventDefault();
                ajustarAlturaPaso(claveEstado, null, PASO_ALTURA_CM);
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                e.preventDefault();
                ajustarAlturaPaso(claveEstado, null, -PASO_ALTURA_CM);
            }
        });

        input.addEventListener('wheel', (e) => {
            if (input.disabled || document.activeElement !== input) return;
            e.preventDefault();
            ajustarAlturaPaso(claveEstado, null, e.deltaY < 0 ? PASO_ALTURA_CM : -PASO_ALTURA_CM);
        }, { passive: false });
    };

    bindTecladoRueda(inputAlturaMin, 'alturaMin');
    bindTecladoRueda(inputAlturaMax, 'alturaMax');
}

function sincronizarUIAlturaPorIdioma() {
    const imperial = usaSistemaImperial();
    const grupo = document.getElementById('filtro-altura');
    const label = grupo?.querySelector('label');

    if (label) {
        label.textContent = imperial
            ? t('players.filters.height_label_imperial')
            : t('players.filters.height_label');
    }

    const syncInput = (input, claveEstado, fallbackCm, placeholderEs, placeholderEn) => {
        if (!input) return;

        // Si está bloqueada por una jugadora con texto formateado, solo refresca el texto si ya tiene valor
        if (input.disabled && filtrosEstado.jugadora) {
            const cmJugadora = parseAltura(filtrosEstado[claveEstado]);
            if (cmJugadora !== null) {
                input.type = 'text';
                input.value = imperial ? cmAPiesPulgadas(cmJugadora) : `${cmJugadora} cm`;
            }
            return;
        }

        const cmActual = filtrosEstado[claveEstado] ?? fallbackCm;

        if (imperial) {
            input.type = 'text';
            input.inputMode = 'text';
            input.placeholder = placeholderEn;
            input.value = cmAPiesPulgadas(cmActual);
        } else {
            input.type = 'number';
            input.inputMode = 'numeric';
            input.placeholder = placeholderEs;
            input.min = String(ALTURA_MIN_DEFAULT);
            input.max = String(ALTURA_MAX_DEFAULT);
            input.value = String(Math.round(cmActual));
        }
    };

    syncInput(inputAlturaMin, 'alturaMin', ALTURA_MIN_DEFAULT, 'Mín', "4'7\"");
    syncInput(inputAlturaMax, 'alturaMax', ALTURA_MAX_DEFAULT, 'Máx', "7'2\"");
}

function refrescarEtiquetasSteppers() {
    if (opcionesPaises[0]) {
        opcionesPaises[0].nombre = t('players.filters.all_countries');
    }
    for (let i = 1; i < opcionesPaises.length; i++) {
        const p = opcionesPaises[i];
        if (!p) continue;
        const id = p.id_pais ?? p.id ?? p.pais;
        const base = p.nombre_original ?? p.nombre ?? '';
        const trad = id != null ? t(`leagues.countries.${id}`) : '';
        p.nombre_original = base;
        p.nombre = trad && trad !== `leagues.countries.${id}` ? trad : base;
    }

    if (opcionesLigas[0]) {
        opcionesLigas[0].nombre = t('players.filters.all_leagues');
    }
    if (opcionesEquipos[0]) {
        opcionesEquipos[0].nombre = t('players.filters.all_teams');
    }

    const paisSel = opcionesPaises[idxPaisEquipo];
    const ligaSel = opcionesLigas[idxLiga];
    const equipoSel = opcionesEquipos[idxEquipo];

    const elPais = document.getElementById('pais-nombre');
    const elLiga = document.getElementById('liga-nombre');
    const elEquipo = document.getElementById('equipo-nombre');

    if (elPais && paisSel) {
        elPais.textContent = idxPaisEquipo === 0 ? t('players.filters.all_countries') : paisSel.nombre;
    }
    if (elLiga && ligaSel && !filtrosEstado.jugadora) {
        elLiga.textContent = idxLiga === 0 ? t('players.filters.all_leagues') : ligaSel.nombre;
    }
    if (elEquipo && equipoSel && !filtrosEstado.jugadora) {
        elEquipo.textContent = idxEquipo === 0 ? t('players.filters.all_teams') : equipoSel.nombre;
    }
}

export async function inicializarFiltros() {
    paisesConLiga = await obtenerPaisesConLigas();

    // Autocorrección de rangos (sin listeners duplicados de filtrosEstado)
    configurarParRango(inputEdadMin, inputEdadMax, 15, 60, 15, 60);
    configurarParRango(inputValorMin, inputValorMax, 0, 2000000, 0, 2000000);
    configurarParRango(inputAlturaMin, inputAlturaMax, ALTURA_MIN_DEFAULT, ALTURA_MAX_DEFAULT, ALTURA_MIN_DEFAULT, ALTURA_MAX_DEFAULT);

    inicializarControlesAltura();
    sincronizarUIAlturaPorIdioma();

    onLangChange(() => {
        sincronizarUIAlturaPorIdioma();
        refrescarEtiquetasSteppers();
    });

    await inicializarSteppersCascada();

    // --- AUTOCOMPLETE NOMBRE JUGADORA ---
    if (inputNombre) {
        inputNombre.addEventListener('input', (event) => {
            if (inputNombre.value.trim() === '') {
                desbloquearFiltros();
                return;
            }

            handleAutocompletePlayer(event, async (jugadora) => {
                if (jugadora?.id_jugadora) {
                    inputNombre.value = jugadora.nombre_completo;
                    filtrosEstado.jugadora = {
                        id_jugadora: Number(jugadora.id_jugadora),
                        nombre: jugadora.nombre_completo
                    };
                    await bloquearFiltrosPorJugadora(jugadora);
                }
            });
        });

        inputNombre.addEventListener('search', () => {
            if (inputNombre.value === '') desbloquearFiltros();
        });
    }

    // --- AUTOCOMPLETE NACIONALIDAD JUGADORA ---
    if (inputPaises[0]) {
        inputPaises[0].addEventListener('input', (event) => {
            if (inputPaises[0].value.trim() === '') {
                limpiarPais();
                return;
            }

            handleAutocompletePais(event, 'sugerencias-pais2', (pais) => {
                const idPais = typeof pais === 'object' ? pais.id : pais;
                const nombrePais = typeof pais === 'object' ? pais.nombre : t('ui.unknown');
                const isoPais = typeof pais === 'object' ? pais.iso : '';

                if (idPais) {
                    seleccionarPais({ id: Number(idPais), nombre: nombrePais, iso: isoPais });
                }
            });
        });

        inputPaises[0].addEventListener('search', () => {
            if (inputPaises[0].value === '') limpiarPais();
        });
    }

    // --- POSICIONES ---
    await renderizarCasillasPosiciones();
    inicializarTogglePosiciones();

    // --- FILTROS DE RANGO (VALOR, ALTURA Y EDAD) ---
    const listenerRango = () => {
        filtrosEstado.valorMin = parseNum(inputValorMin?.value);
        filtrosEstado.valorMax = parseNum(inputValorMax?.value);
        filtrosEstado.alturaMin = leerAlturaInput(inputAlturaMin);
        filtrosEstado.alturaMax = leerAlturaInput(inputAlturaMax);
        filtrosEstado.edadMin = parseNum(inputEdadMin?.value);
        filtrosEstado.edadMax = parseNum(inputEdadMax?.value);

        aplicarFiltros();
    };

    [inputValorMin, inputValorMax, inputAlturaMin, inputAlturaMax, inputEdadMin, inputEdadMax]
        .forEach((input) => input?.addEventListener('input', listenerRango));
}

function aplicarFiltros() {
    const idPaisFiltro = filtrosEstado.paisEquipo?.id ?? filtrosEstado.paisEquipo?.id_pais ?? null;
    const idLigaFiltro = filtrosEstado.liga
        ? (filtrosEstado.liga.id ?? filtrosEstado.liga.id_liga ?? filtrosEstado.liga.liga ?? filtrosEstado.liga.id_competicion ?? null)
        : null;
    const idEquipoFiltro = filtrosEstado.equipo?.id ?? filtrosEstado.equipo?.id_equipo ?? null;

    let valorMin = parseNum(filtrosEstado.valorMin);
    let valorMax = parseNum(filtrosEstado.valorMax);
    let alturaMin = parseAltura(filtrosEstado.alturaMin);
    let alturaMax = parseAltura(filtrosEstado.alturaMax);
    let edadMin = parseNum(filtrosEstado.edadMin);
    let edadMax = parseNum(filtrosEstado.edadMax);

    if (valorMin !== null && valorMin <= 0) valorMin = null;
    if (valorMax !== null && valorMax >= 2000000) valorMax = null;

    if (alturaMin !== null && alturaMin <= ALTURA_MIN_DEFAULT) alturaMin = null;
    if (alturaMax !== null && alturaMax >= ALTURA_MAX_DEFAULT) alturaMax = null;

    if (edadMin !== null && edadMin <= 15) edadMin = null;
    if (edadMax !== null && edadMax >= 60) edadMax = null;

    const sinFiltrosActivos =
        !filtrosEstado.jugadora &&
        idPaisFiltro === null &&
        idLigaFiltro === null &&
        idEquipoFiltro === null &&
        !filtrosEstado.pais &&
        (!filtrosEstado.posiciones || filtrosEstado.posiciones.length === 0) &&
        valorMin === null && valorMax === null &&
        alturaMin === null && alturaMax === null &&
        edadMin === null && edadMax === null;

    const resultado = sinFiltrosActivos
        ? jugadorasOriginal
        : jugadorasOriginal.filter((jugadora) => {
            if (filtrosEstado.jugadora) {
                return String(jugadora.id_jugadora) === String(filtrosEstado.jugadora.id_jugadora);
            }

            if (idPaisFiltro !== null) {
                const idPaisLiga = jugadora.id_pais_liga
                    ?? jugadora.liga?.id_pais
                    ?? jugadora.equipo?.liga?.id_pais
                    ?? jugadora.liga?.pais_id;
                if (idPaisLiga == null || String(idPaisLiga) !== String(idPaisFiltro)) return false;
            }

            if (idLigaFiltro !== null) {
                const idLiga = jugadora.id_liga ?? jugadora.liga?.id ?? jugadora.equipo?.id_liga;
                if (idLiga == null || String(idLiga) !== String(idLigaFiltro)) return false;
            }

            if (idEquipoFiltro !== null) {
                const idEquipo = jugadora.equipo?.id ?? jugadora.id_equipo;
                if (idEquipo == null || String(idEquipo) !== String(idEquipoFiltro)) return false;
            }

            if (filtrosEstado.pais?.id != null) {
                const coincidePais = jugadora.nacionalidades_ids?.some(
                    (id) => String(id) === String(filtrosEstado.pais.id)
                );
                if (!coincidePais) return false;
            }

            if (filtrosEstado.posiciones?.length > 0) {
                const coincidePos = filtrosEstado.posiciones.some((pos) =>
                    jugadora.posiciones_ids?.some((posId) => String(posId) === String(pos.id))
                );
                if (!coincidePos) return false;
            }

            const valorMercado = parseNum(jugadora.market_value) ?? 0;
            if (valorMin !== null && valorMercado < valorMin) return false;
            if (valorMax !== null && valorMercado > valorMax) return false;

            if (alturaMin !== null || alturaMax !== null) {
                const altura = parseAltura(jugadora.altura_raw ?? jugadora.altura);
                if (altura === null) return false;
                if (alturaMin !== null && altura < alturaMin) return false;
                if (alturaMax !== null && altura > alturaMax) return false;
            }

            if (edadMin !== null || edadMax !== null) {
                const edad = parseNum(jugadora.edad);
                if (!edad) return false;
                if (edadMin !== null && edad < edadMin) return false;
                if (edadMax !== null && edad > edadMax) return false;
            }

            return true;
        });

    if (window.innerWidth < 768) {
        document.getElementById('cabecera-wiki-equipos')?.classList.remove('active');
    }

    displayJugadoras(resultado);
}

async function bloquearFiltrosPorJugadora(jugadoraBasica) {
    const data = await cargarJugadoraDatos(jugadoraBasica.id_jugadora);
    const selectores = document.querySelectorAll('.btn-stepper');
    const display2 = document.getElementById('display-liga');
    const display3 = document.getElementById('display-equipo');

    const jugadora = (Array.isArray(data) ? data[0] : data) || jugadoraBasica;
    if (!jugadora) return;

    if (inputNombre) {
        inputNombre.value = jugadora.nombre_completo || jugadora.nombre || jugadoraBasica.nombre || '';
    }

    const fotoJugadora = document.getElementById('foto-jugadora');
    if (fotoJugadora) fotoJugadora.src = jugadora.imagen || '/img/predeterm.png';

    const idPais = jugadora.nacionalidades_ids?.[0] || jugadora.pais_id || jugadora.id_pais || (Array.isArray(jugadora.pais_iso) ? jugadora.pais_iso[0] : null);
    const isoPais = Array.isArray(jugadora.pais_iso) ? jugadora.pais_iso[0] : (jugadora.nacionalidades_isos?.[0] || jugadora.pais_iso || 'xx');
    const nombrePais = jugadora.nacionalidades_nombres?.[0] || jugadora.nacionalidad?.nombre || jugadora.pais_nombre || jugadora.pais || '';

    if (idPais || isoPais) {
        seleccionarPais({ id: Number(idPais) || 0, nombre: nombrePais, iso: isoPais });
    }

    const inputPais = document.getElementById('input-pais');
    if (inputPais) inputPais.disabled = true;

    if (jugadora.equipo) {
        const nombreEquipo = jugadora.equipo.nombre || jugadora.equipo.nombre_equipo || '';
        const ligaNombre = jugadora.equipo.liga?.nombre || '';
        const idEquipo = jugadora.equipo.id || jugadora.equipo.id_equipo;
        const escudoEquipo = jugadora.equipo.escudo || jugadora.equipo.logo || jugadora.equipo.imagen || '/img/equipo-predeterm.svg';
        const ligaLogo = jugadora.equipo.liga?.logo || '/img/equipo-predeterm.svg';

        filtrosEstado.equipo = idEquipo ? { id: Number(idEquipo), nombre: nombreEquipo, escudo: escudoEquipo } : null;

        if (display2) {
            display2.innerHTML = `<img id="liga-logo" src="${ligaLogo}" alt="Logo" class="icono-liga">
                                  <span id="liga-nombre">${ligaNombre}</span>`;
        }
        if (display3) {
            display3.innerHTML = `<img id="equipo-escudo" src="${escudoEquipo}" alt="Escudo" class="icono-equipo">
                                  <span id="equipo-nombre">${nombreEquipo}</span>`;
        }
        selectores.forEach((el) => { el.disabled = true; });
    } else {
        selectores.forEach((el) => { el.disabled = true; });
    }

    if (jugadora.posiciones_ids?.length > 0) {
        filtrosEstado.posiciones = jugadora.posiciones_ids.map((id, index) => ({
            id: Number(id),
            nombre: jugadora.posiciones_abrev?.[index] || 'POS'
        }));
        sincronizarEstadoPosicionesUI({ disabled: true });
    }
    if (inputPosiciones) inputPosiciones.disabled = true;

    const edad = jugadora.edad || (jugadora.nacimiento ? calcularEdad(jugadora.nacimiento) : null);
    if (edad) {
        filtrosEstado.edadMin = Number(edad);
        filtrosEstado.edadMax = Number(edad);
        [inputEdadMin, inputEdadMax].forEach((input) => {
            if (!input) return;
            input.value = edad;
            input.disabled = true;
        });
    } else {
        [inputEdadMin, inputEdadMax].forEach((input) => { if (input) input.disabled = true; });
    }

    const alturaNumerica = parseAltura(jugadora.altura_raw ?? jugadora.altura);
    if (alturaNumerica !== null) {
        filtrosEstado.alturaMin = alturaNumerica;
        filtrosEstado.alturaMax = alturaNumerica;
        const textoAltura = jugadora.altura_formateada || (usaSistemaImperial() ? cmAPiesPulgadas(alturaNumerica) : `${alturaNumerica} cm`);
        [inputAlturaMin, inputAlturaMax].forEach((input) => {
            if (!input) return;
            input.type = 'text';
            input.value = textoAltura;
            input.disabled = true;
        });
    } else {
        filtrosEstado.alturaMin = null;
        filtrosEstado.alturaMax = null;
        [inputAlturaMin, inputAlturaMax].forEach((input) => {
            if (!input) return;
            input.type = usaSistemaImperial() ? 'text' : 'number';
            input.value = '';
            input.disabled = true;
        });
    }

    if (jugadora.Valor) {
        filtrosEstado.valorMin = Number(jugadora.Valor);
        filtrosEstado.valorMax = Number(jugadora.Valor);
        [inputValorMin, inputValorMax].forEach((input) => {
            if (!input) return;
            input.value = jugadora.Valor;
            input.disabled = true;
        });
    } else {
        [inputValorMin, inputValorMax].forEach((input) => { if (input) input.disabled = true; });
    }

    aplicarFiltros();
}

function desbloquearFiltros() {
    filtrosEstado.jugadora = null;
    filtrosEstado.equipo = null;
    filtrosEstado.posiciones = [];
    filtrosEstado.edadMin = null;
    filtrosEstado.edadMax = null;
    filtrosEstado.alturaMin = null;
    filtrosEstado.alturaMax = null;
    filtrosEstado.valorMin = null;
    filtrosEstado.valorMax = null;

    const selectores = document.querySelectorAll('.btn-stepper');
    const display2 = document.getElementById('display-liga');
    const display3 = document.getElementById('display-equipo');

    if (inputNombre) inputNombre.value = '';
    const fotoJugadora = document.getElementById('foto-jugadora');
    if (fotoJugadora) fotoJugadora.src = '/img/predeterm.png';

    limpiarPais();
    const inputPais = document.getElementById('input-pais');
    if (inputPais) inputPais.disabled = false;

    sincronizarEstadoPosicionesUI({ disabled: false });
    if (inputPosiciones) inputPosiciones.disabled = false;

    [inputEdadMin, inputEdadMax, inputValorMin, inputValorMax].forEach((input) => {
        if (!input) return;
        input.value = '';
        input.disabled = false;
    });

    [inputAlturaMin, inputAlturaMax].forEach((input) => {
        if (!input) return;
        input.disabled = false;
        input.type = usaSistemaImperial() ? 'text' : 'number';
        input.value = '';
    });

    if (display2) {
        display2.innerHTML = `<img id="liga-logo" src="/img/equipo-predeterm.svg" alt="Logo" class="icono-liga">
                              <span id="liga-nombre">${t('players.filters.all_leagues')}</span>`;
    }
    if (display3) {
        display3.innerHTML = `<img id="equipo-escudo" src="/img/equipo-predeterm.svg" alt="Escudo" class="icono-equipo">
                              <span id="equipo-nombre">${t('players.filters.all_teams')}</span>`;
    }
    selectores.forEach((el) => { el.disabled = false; });

    aplicarFiltros();
}

function configurarParRango(inputMin, inputMax, absMin, absMax, defaultMin, defaultMax) {
    if (!inputMin || !inputMax) return;

    inputMin.min = String(absMin);
    inputMin.max = String(absMax);
    inputMax.min = String(absMin);
    inputMax.max = String(absMax);

    const esAltura = inputMin === inputAlturaMin;

    const normalizarValor = (input, fallback) => {
        const raw = input.value.trim();
        if (raw === '') return fallback;
        if (esAltura && usaSistemaImperial()) {
            const cm = piesPulgadasACm(raw);
            return cm ?? fallback;
        }
        const n = Number(raw);
        return Number.isFinite(n) ? n : fallback;
    };

    inputMin.addEventListener('change', () => {
        let valMin = normalizarValor(inputMin, defaultMin);
        let valMax = normalizarValor(inputMax, defaultMax);

        if (valMin < absMin) valMin = absMin;
        if (valMin > valMax) valMin = valMax;

        if (esAltura) {
            filtrosEstado.alturaMin = valMin;
            inputMin.value = usaSistemaImperial() ? cmAPiesPulgadas(valMin) : String(valMin);
        } else {
            inputMin.value = String(valMin);
        }
        inputMin.dispatchEvent(new Event('input'));
    });

    inputMax.addEventListener('change', () => {
        let valMin = normalizarValor(inputMin, defaultMin);
        let valMax = normalizarValor(inputMax, defaultMax);

        if (valMax > absMax) valMax = absMax;
        if (valMax < valMin) valMax = valMin;

        if (esAltura) {
            filtrosEstado.alturaMax = valMax;
            inputMax.value = usaSistemaImperial() ? cmAPiesPulgadas(valMax) : String(valMax);
        } else {
            inputMax.value = String(valMax);
        }
        inputMax.dispatchEvent(new Event('input'));
    });
}

/* ==========================================================================
   STEPPERS EN CASCADA (PAÍS EQUIPO -> LIGA -> EQUIPO)
   ========================================================================== */

export async function inicializarSteppersCascada() {
    document.getElementById('btn-pais-prev')?.addEventListener('click', () => moverPais(-1));
    document.getElementById('btn-pais-next')?.addEventListener('click', () => moverPais(1));
    document.getElementById('btn-liga-prev')?.addEventListener('click', () => moverLiga(-1));
    document.getElementById('btn-liga-next')?.addEventListener('click', () => moverLiga(1));
    document.getElementById('btn-equipo-prev')?.addEventListener('click', () => moverEquipo(-1));
    document.getElementById('btn-equipo-next')?.addEventListener('click', () => moverEquipo(1));

    opcionesPaises = [
        { id_pais: null, nombre: t('players.filters.all_countries'), iso: '' },
        ...(paisesConLiga || [])
    ];

    await Promise.all(
        opcionesPaises.map(async (pais) => {
            const idPais = pais.id_pais ?? pais.id ?? null;
            if (idPais !== null) {
                pais.ligas = await ligasxPais(idPais);
                if (Array.isArray(pais.ligas) && pais.ligas.length > 0) {
                    await Promise.all(
                        pais.ligas.map(async (liga) => {
                            const idLiga = liga.id_liga ?? liga.liga ?? liga.id ?? liga.id_competicion;
                            liga.equipos = await equiposxliga(idLiga);
                        })
                    );
                }
            } else {
                pais.ligas = [];
            }
        })
    );

    idxPaisEquipo = 0;
    actualizarUIPais();
}

function moverPais(dir) {
    if (!opcionesPaises.length) return;
    idxPaisEquipo = (idxPaisEquipo + dir + opcionesPaises.length) % opcionesPaises.length;
    actualizarUIPais();
}

function actualizarUIPais() {
    const paisSel = opcionesPaises[idxPaisEquipo];
    const elNombre = document.getElementById('pais-nombre');
    const elBandera = document.getElementById('pais-bandera');

    if (elNombre) elNombre.textContent = idxPaisEquipo === 0 ? t('players.filters.all_countries') : paisSel.nombre;
    if (elBandera) elBandera.className = paisSel.iso ? `fi fi-${paisSel.iso.toLowerCase()}` : 'fi';

    const idPais = paisSel.id_pais ?? paisSel.id ?? null;
    filtrosEstado.paisEquipo = idPais !== null ? { id: idPais, nombre: paisSel.nombre, iso: paisSel.iso } : null;

    actualizarOpcionesLigas();
}

function actualizarOpcionesLigas() {
    const paisActual = opcionesPaises[idxPaisEquipo];
    const ligasDelPais = paisActual?.ligas || [];

    opcionesLigas = [
        { id: null, id_liga: null, nombre: t('players.filters.all_leagues') },
        ...ligasDelPais.filter((liga) => Number(liga.tipo) === 1)
    ];
    idxLiga = 0;
    actualizarUILiga();
}

function moverLiga(dir) {
    if (!opcionesLigas.length) return;
    idxLiga = (idxLiga + dir + opcionesLigas.length) % opcionesLigas.length;
    actualizarUILiga();
}

function actualizarUILiga() {
    const ligaSel = opcionesLigas[idxLiga];
    const elNombre = document.getElementById('liga-nombre');
    const logo = document.getElementById('liga-logo');

    if (elNombre) elNombre.textContent = idxLiga === 0 ? t('players.filters.all_leagues') : ligaSel.nombre;
    if (logo) logo.src = ligaSel.logo || '/img/equipo-predeterm.svg';

    const idLiga = ligaSel ? (ligaSel.id ?? ligaSel.id_liga ?? ligaSel.liga ?? ligaSel.id_competicion ?? null) : null;
    filtrosEstado.liga = idLiga !== null ? { ...ligaSel, id: idLiga } : null;

    actualizarOpcionesEquipos();
}

function actualizarOpcionesEquipos() {
    const paisActual = opcionesPaises[idxPaisEquipo];
    const ligaActual = opcionesLigas[idxLiga];

    let equiposFiltrados = [];
    const idLigaActual = ligaActual ? (ligaActual.id ?? ligaActual.id_liga ?? ligaActual.liga ?? ligaActual.id_competicion ?? null) : null;
    const idPaisActual = paisActual ? (paisActual.id_pais ?? paisActual.id ?? null) : null;

    if (idLigaActual !== null && ligaActual.equipos) {
        equiposFiltrados = ligaActual.equipos;
    } else if (idPaisActual !== null && paisActual.ligas) {
        equiposFiltrados = paisActual.ligas.flatMap((l) => l.equipos || []);
    }

    opcionesEquipos = [
        { id: null, id_equipo: null, nombre: t('players.filters.all_teams'), escudo: '/img/equipo-predeterm.svg' },
        ...equiposFiltrados
    ];
    idxEquipo = 0;
    actualizarUIEquipo();
}

function moverEquipo(dir) {
    if (!opcionesEquipos.length) return;
    idxEquipo = (idxEquipo + dir + opcionesEquipos.length) % opcionesEquipos.length;
    actualizarUIEquipo();
}

function actualizarUIEquipo() {
    const equipoSel = opcionesEquipos[idxEquipo];
    const elNombre = document.getElementById('equipo-nombre');
    const elEscudo = document.getElementById('equipo-escudo');

    if (elNombre) elNombre.textContent = idxEquipo === 0 ? t('players.filters.all_teams') : equipoSel.nombre;
    if (elEscudo) elEscudo.src = equipoSel.escudo || equipoSel.logo || equipoSel.imagen || '/img/equipo-predeterm.svg';

    const idEquipo = equipoSel ? (equipoSel.id ?? equipoSel.id_equipo ?? null) : null;
    filtrosEstado.equipo = idEquipo !== null ? { id: idEquipo, nombre: equipoSel.nombre, escudo: equipoSel.escudo } : null;

    aplicarFiltros();
}

function refrescarIdiomaPosiciones(container) {
    if (!container || posicionesCache.length === 0) return;

    const mapaPos = new Map(
        posicionesCache.map((p) => [Number(p.id ?? p.id_posicion), p])
    );

    container.querySelectorAll('.posicion-chip').forEach((btn) => {
        const id = Number(btn.dataset.id);
        const pos = mapaPos.get(id);
        if (!pos) return;

        const { sigla, nombre } = obtenerTextoPosicion(pos);
        btn.textContent = sigla;
        btn.title = nombre;
        btn.setAttribute('aria-label', nombre);

        const activo = filtrosEstado.posiciones.find((p) => Number(p.id) === id);
        if (activo) activo.nombre = sigla;
    });
}

async function renderizarCasillasPosiciones() {
    const posiciones = await posicionesAll();
    const container = document.getElementById('posiciones-grid');
    if (!container) return;

    posicionesCache = Array.isArray(posiciones) ? posiciones : [];
    container.innerHTML = '';

    posicionesCache.forEach((pos) => {
        const id = Number(pos.id ?? pos.id_posicion);
        if (!id) return;

        const { sigla, nombre } = obtenerTextoPosicion(pos);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'posicion-chip';
        btn.dataset.id = String(id);
        btn.textContent = sigla;
        btn.title = nombre || sigla;

        const estaActiva = filtrosEstado.posiciones.some((p) => Number(p.id) === id);
        btn.classList.toggle('active', estaActiva);
        btn.setAttribute('aria-pressed', String(estaActiva));

        btn.addEventListener('click', () => {
            if (btn.disabled) return;

            const idx = filtrosEstado.posiciones.findIndex((p) => Number(p.id) === id);
            if (idx >= 0) {
                filtrosEstado.posiciones.splice(idx, 1);
                btn.classList.remove('active');
                btn.setAttribute('aria-pressed', 'false');
            } else {
                const { sigla: siglaActual } = obtenerTextoPosicion(pos);
                filtrosEstado.posiciones.push({ id, nombre: siglaActual });
                btn.classList.add('active');
                btn.setAttribute('aria-pressed', 'true');
            }

            aplicarFiltros();
        });

        container.appendChild(btn);
    });

    if (unsubscribeLangPosiciones) unsubscribeLangPosiciones();
    unsubscribeLangPosiciones = onLangChange(() => {
        refrescarIdiomaPosiciones(containerPosiciones || document.getElementById('posiciones-grid'));
    });
}

function sincronizarEstadoPosicionesUI({ disabled = false } = {}) {
    const container = document.getElementById('posiciones-chips');
    if (!container) return;

    const idsActivos = new Set(filtrosEstado.posiciones.map((p) => Number(p.id)));

    container.querySelectorAll('.posicion-chip').forEach((btn) => {
        const id = Number(btn.dataset.id);
        const activa = idsActivos.has(id);
        btn.classList.toggle('active', activa);
        btn.setAttribute('aria-pressed', String(activa));
        btn.disabled = disabled;
    });
}

function inicializarTogglePosiciones() {
    const grupo = document.getElementById('filtro-posicion');
    const btn = document.getElementById('toggle-posiciones-btn');
    if (!grupo || !btn || btn.dataset.bound === 'true') return;

    btn.dataset.bound = 'true';

    btn.addEventListener('click', () => {
        const abierto = grupo.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', String(abierto));
    });
}

// 🎯 Funciones para gestión de Selección Única de País
function seleccionarPais(paisObj) {
    filtrosEstado.pais = paisObj;
    
    // Mantiene el nombre del país visible para que el input tipo search active su 'X'
    const inputPais = document.getElementById('input-pais');
    if (inputPais) {
        inputPais.value = paisObj.nombre;
    }

    actualizarFotoPaisUI();
    aplicarFiltros();
}

function limpiarPais() {
    filtrosEstado.pais = null;
    
    // Vacía el input si la limpieza se activó desde la bandera u otra acción
    const inputPais = document.getElementById('input-pais');
    if (inputPais && inputPais.value !== '') {
        inputPais.value = '';
    }

    actualizarFotoPaisUI();
    aplicarFiltros();
}

function actualizarFotoPaisUI() {
    const fotoPais = document.getElementById('foto-pais');
    if (!fotoPais) return;

    if (filtrosEstado.pais && filtrosEstado.pais.iso) {
        fotoPais.className = `fi fi-${filtrosEstado.pais.iso.toLowerCase()}`;
        fotoPais.title = `Filtro: ${filtrosEstado.pais.nombre}. Clic para quitar.`;
        fotoPais.style.cursor = 'pointer';
        fotoPais.onclick = limpiarPais; // Al hacer clic en la bandera seleccionada, se borra el filtro
    } else {
        fotoPais.className = 'fi fi-xx';
        fotoPais.title = '';
        fotoPais.style.cursor = 'default';
        fotoPais.onclick = null;
    }
}