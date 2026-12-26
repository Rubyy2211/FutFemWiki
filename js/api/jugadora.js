import { API_BASE_URL } from '../config.js';
import { fetchMultiplesEquiposPalmares } from './equipos.js';
import { t, getLang } from '/js/utils/i18n.js';
import { obtenerTextoPosicion } from './posiciones.js';
import { traducirNombrePais } from './pais.js'

let debounceTimer;
let autocompleteAbortController;

async function fetchJson(url, options = {}) {
    const response = await fetch(url, options);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json();
}

/**
 * Formatea una altura (en cm o m) según el idioma actual.
 * - 'es': "170 cm" (o "1.70 m" si pasas { unit: 'm' })
 * - 'en': "5'7\""
 */
export function formatearAltura(alturaRaw, { unit = null } = {}) {
    if (alturaRaw == null || alturaRaw === '') return 'N/A';

    const num = Number(alturaRaw);
    if (!Number.isFinite(num) || num <= 0) return 'N/A';

    // Si viene en metros (ej. 1.72), lo pasamos a cm
    const cm = num < 3 ? num * 100 : num;

    const lang = getLang?.() || localStorage.getItem('futfemwiki_lang') || 'es';
    const sistema = unit || (lang === 'en' ? 'imperial' : 'cm');

    if (sistema === 'imperial') {
        const totalPulgadas = Math.round(cm / 2.54);
        const pies = Math.floor(totalPulgadas / 12);
        const pulgadas = totalPulgadas % 12;
        return `${pies}'${pulgadas}"`;
    }

    if (sistema === 'm') {
        return `${(cm / 100).toFixed(2)} m`;
    }

    return `${Math.round(cm)} cm`;
}

function localizarAlturaJugadora(jugadora) {
    if (!jugadora || typeof jugadora !== 'object') return jugadora;

    const alturaRaw = jugadora.altura_raw ?? jugadora.altura ?? jugadora.height ?? null;

    return {
        ...jugadora,
        altura_raw: alturaRaw,
        altura_formateada: formatearAltura(alturaRaw)
    };
}

/**
 * Obtener jugadoras al escribir en un input con debounce y cancelación de peticiones previas.
 */
export function handleAutocompletePlayer(event, onSelectCallback = null) {
    const input = event.target;
    const texto = input.value.trim();
    const fotoJugadora = document.getElementById('foto-jugadora');
    const suggestionsList = document.getElementById('sugerencias');

    clearTimeout(debounceTimer);

    if (!suggestionsList) return;

    if (texto.length <= 2) {
        if (autocompleteAbortController) {
            autocompleteAbortController.abort();
        }
        suggestionsList.innerHTML = '';
        return;
    }

    debounceTimer = setTimeout(async () => {
        if (autocompleteAbortController) {
            autocompleteAbortController.abort();
        }
        autocompleteAbortController = new AbortController();

        const url = `${API_BASE_URL}/api/jugadoraxnombre?nombre=${encodeURIComponent(texto)}`;

        try {
            const results = await fetchJson(url, {
                signal: autocompleteAbortController.signal,
            });

            console.log(results)

            suggestionsList.innerHTML = '';
            if (!Array.isArray(results) || results.length === 0) {
                return;
            }

            const idsMostrados = new Set();
            const fragment = document.createDocumentFragment();

            for (const jugadora of results) {
                const { id_jugadora, Nombre_Completo, imagen } = jugadora;
                if (idsMostrados.has(id_jugadora)) continue;
                idsMostrados.add(id_jugadora);

                const listItem = document.createElement('li');
                listItem.classList.add('suggestion-item');

                const img = document.createElement('img');
                img.src = imagen || '../img/predeterm.png';
                img.alt = Nombre_Completo || '';
                img.classList.add('jugadora-img');

                const infoDiv = document.createElement('div');
                infoDiv.classList.add('jugadora-info');

                const strong = document.createElement('strong');
                strong.textContent = Nombre_Completo || '';

                infoDiv.appendChild(strong);
                listItem.append(img, infoDiv);

                listItem.addEventListener('click', () => {
                    input.value = Nombre_Completo || '';
                    input.setAttribute('data-id', id_jugadora);
                    if (fotoJugadora) {
                        fotoJugadora.src = imagen || '../img/predeterm.png';
                    }
                    suggestionsList.innerHTML = '';
                    if (typeof onSelectCallback === 'function') {
                        onSelectCallback(jugadora);
                    }
                });

                fragment.appendChild(listItem);
            }

            suggestionsList.appendChild(fragment);
        } catch (error) {
            if (error.name === 'AbortError') return;
            console.error('Error al buscar la jugadora:', error);
        }
    }, 300);
}

export async function fetchJugadoraNacionalidadById(id) {
    try {
        return await fetchJson(
            `${API_BASE_URL}/api/jugadora_pais?id=${encodeURIComponent(id)}`
        );
    } catch (error) {
        console.error('Error fetchJugadoraNacionalidad:', error);
        return null;
    }
}

export async function fetchJugadoraTrayectoriaById(id) {
    try {
        const data = await fetchJson(
            `${API_BASE_URL}/api/jugadora_trayectoria?id=${encodeURIComponent(id)}`
        );
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error('Error fetchJugadoraTrayectoria:', error);
        return [];
    }
}

export async function fetchJugadoraCompanyerasById(id, limite = 100) {
    try {
        const url = `${API_BASE_URL}/api/jugadora_companyeras?id_jugadora=${encodeURIComponent(id)}&limite=${encodeURIComponent(limite)}`;
        const data = await fetchJson(url);
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error('Error al cargar compañeras:', error);
        return [];
    }
}

export async function fetchJugadoraById(id) {
    try {
        const url = `${API_BASE_URL}/api/jugadoraxid?id=${encodeURIComponent(id)}`;
        const data = await fetchJson(url);
        return data ?? null;
    } catch (error) {
        console.error('Error al obtener los datos de la jugadora:', error);
        return null;
    }
}

function localizarJugadoraDatos(jugadora) {
    if (!jugadora || typeof jugadora !== 'object') return jugadora;

    const lang = getLang?.() || localStorage.getItem('futfemwiki_lang') || 'es';

    // 1. Posiciones (soporta tanto `Posiciones` como `posiciones` si cambia el backend)
    const rawPosiciones = Array.isArray(jugadora.Posiciones)
        ? jugadora.Posiciones
        : Array.isArray(jugadora.posiciones)
            ? jugadora.posiciones
            : [];

    const posicionesLocalizadas = rawPosiciones.map((pos) => {
        const fallbackAbbr = pos?.abreviatura || pos?.siglas || pos?.nombre?.slice(0, 3).toUpperCase() || 'POS';
        const fallbackName = pos?.nombre || fallbackAbbr;
        const { sigla, nombre } = obtenerTextoPosicion(pos, fallbackAbbr, fallbackName);

        return {
            ...pos,
            abreviatura_original: pos?.abreviatura_original ?? pos?.abreviatura,
            nombre_original: pos?.nombre_original ?? pos?.nombre,
            abreviatura: sigla,
            nombre
        };
    });

    // 2. Nacionalidad principal
    const nacObj = jugadora.nacionalidad || jugadora.Nacionalidad || null;
    const idPais = nacObj?.id ?? nacObj?.id_pais ?? jugadora.pais_id ?? jugadora.nacionalidades_ids?.[0] ?? null;
    const nombrePaisOriginal = nacObj?.nombre || t('ui.unknown');
    const nombrePaisTrad = idPais != null ? traducirNombrePais(idPais, nombrePaisOriginal) : nombrePaisOriginal;

    // 3. Estado y altura formateada
    const estadoTexto = jugadora.retiro ? t('player.retired') : t('player.active');
    const alturaRaw = jugadora.altura ?? jugadora.height ?? null;

    return {
        ...jugadora,
        lang,
        Posiciones: posicionesLocalizadas,
        nacionalidad: nacObj
            ? { ...nacObj, nombre_original: nombrePaisOriginal, nombre: nombrePaisTrad }
            : (idPais != null ? { id: idPais, nombre: nombrePaisTrad } : null),
        estado_i18n: estadoTexto,
        altura_raw: alturaRaw,
        altura_formateada: formatearAltura(alturaRaw)
    };
}

export async function cargarJugadoraDatos(id) {
    try {
        const url = `${API_BASE_URL}/api/jugadora_datos?id=${encodeURIComponent(id)}`;
        const data = await fetchJson(url);
        const jugadora = data?.success ?? null;
        if (!jugadora) return null;

        return localizarJugadoraDatos(jugadora);
    } catch (error) {
        console.error('Error al obtener los datos:', error);
        return null;
    }
}

export async function fetchRandomPlayer() {
    try {
        return await fetchJson(`${API_BASE_URL}/api/random-player/`);
    } catch (error) {
        console.error('Error al obtener jugadora aleatoria:', error);
        return null;
    }
}

export async function fetchAllJugadoras() {
    try {
        const data = await fetchJson(`${API_BASE_URL}/api/jugadoras`);
        const lista = data?.success ?? null;
        if (!Array.isArray(lista)) return lista;

        return lista.map(localizarAlturaJugadora);
    } catch (error) {
        console.error('Error al obtener los datos:', error);
        return null;
    }
}

export function calcularEdad(fechaNacimiento) {
    if (!fechaNacimiento) return null;
    const hoy = new Date();
    const nacimiento = new Date(fechaNacimiento);
    if (Number.isNaN(nacimiento.getTime())) return null;

    let edad = hoy.getFullYear() - nacimiento.getFullYear();
    const mes = hoy.getMonth() - nacimiento.getMonth();

    if (mes < 0 || (mes === 0 && hoy.getDate() < nacimiento.getDate())) {
        edad--;
    }

    return edad;
}

export function formatearValorMercado(valor) {
    if (valor === null || valor === undefined || valor === '' || Number.isNaN(Number(valor))) {
        return 'N/A';
    }

    const num = Number(valor);
    if (Math.abs(num) >= 1_000_000) {
        const millones = num / 1_000_000;
        return `${millones.toFixed(num % 1_000_000 === 0 ? 0 : 1)}M €`;
    }
    if (Math.abs(num) >= 1_000) {
        const miles = num / 1_000;
        return `${miles.toFixed(num % 1_000 === 0 ? 0 : 1)}k €`;
    }

    return `${num} €`;
}

async function fetchJugadoraTrofeosIndividualesById(id) {
    const data = await fetchJson(
        `${API_BASE_URL}/api/jugadora_trofeos_individuales?jugadora=${encodeURIComponent(id)}`
    );
    return data?.success ?? [];
}

export async function fetchJugadoraPalmaresById(id, trayectoria = []) {
    const listaEquipos = [];
    const listaTemporadas = [];

    for (const etapa of trayectoria) {
        if (!etapa?.fecha_inicio) continue;
        const anioInicio = String(etapa.fecha_inicio).substring(0, 4);
        const anioFin = etapa.fecha_fin ? String(etapa.fecha_fin).substring(0, 4) : 'act';

        listaEquipos.push(etapa.equipo);
        listaTemporadas.push(`${anioInicio}-${anioFin}`);
    }

    const [palmaresIndividual, respuestaMasiva] = await Promise.all([
        //fetchJugadoraTrofeosIndividualesById(id)
         null,
        fetchMultiplesEquiposPalmares(listaEquipos, listaTemporadas),
    ]);

    return {
        equipo: respuestaMasiva?.success ?? [],
        individual: palmaresIndividual,
    };
}

export async function obtenerValorMercado(urlJugador) {
    try {
        const data = await fetchJson(`${API_BASE_URL}/api/jugadora-valor-mercado/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ url: urlJugador }),
        });

        if (data.error) {
            console.error('Error:', data.error);
        }
        return data;
    } catch (error) {
        console.error('Error en fetch:', error);
        return null;
    }
}

export async function fetchClubPlayers(clubUrl) {
    try {
        const data = await fetchJson(
            `${API_BASE_URL}/api/club_players/?club_url=${encodeURIComponent(clubUrl)}`
        );
        if (data.error) {
            console.error('Error:', data.error);
            return [];
        }
        return Array.isArray(data.player_urls) ? data.player_urls : [];
    } catch (err) {
        console.error('Fetch fallido:', err);
        return [];
    }
}