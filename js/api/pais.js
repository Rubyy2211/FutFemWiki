import { API_BASE_URL } from '../config.js';
import { t, getLang } from '/js/utils/i18n.js';

// Cache opcional de todos los países para búsquedas en inglés
let paisesCacheAutocomplete = null;

function getCountryName(id, fallbackNombre) {
    const key = `leagues.countries.${id}`;
    const translated = t(key);
    return translated && translated !== key ? translated : fallbackNombre;
}

// Normaliza acentos y mayúsculas para buscar mejor ("espana" -> "España")
function normalizar(str = '') {
    return str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

async function obtenerPaisesParaAutocomplete() {
    if (paisesCacheAutocomplete) return paisesCacheAutocomplete;

    try {
        const res = await fetch(`${API_BASE_URL}/api/paisesall`); // o el endpoint que ya uses para listar países
        if (!res.ok) return [];
        const data = await res.json();
        paisesCacheAutocomplete = Array.isArray(data) ? data : (data.success || []);
        return paisesCacheAutocomplete;
    } catch {
        return [];
    }
}

export function traducirNombrePais(id, fallback = '') {
    if (id == null) return fallback;
    const key = `leagues.countries.${id}`;
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
}

function localizarPaisesConLigas(data) {
    const aplicarTraduccion = (pais) => {
        if (!pais || typeof pais !== 'object') return pais;
        const id = pais.id_pais ?? pais.id ?? pais.pais;
        return {
            ...pais,
            nombre_original: pais.nombre_original ?? pais.nombre,
            nombre: traducirNombrePais(id, pais.nombre)
        };
    };

    if (Array.isArray(data)) {
        return data.map(aplicarTraduccion);
    }

    if (data && Array.isArray(data.success)) {
        return {
            ...data,
            success: data.success.map(aplicarTraduccion)
        };
    }

    return data;
}



export async function handleAutocompletePais(event, id, onSelectCallback = null) {
    const input = event.target;
    const texto = input.value.trim();
    const suggestionsList = document.getElementById(id);

    // Limpiar sugerencias previas
    suggestionsList.innerHTML = '';

    if (texto.length <= 2) return;

    const queryNorm = normalizar(texto);
    const lang = getLang?.() || 'es';
    let results = [];

    try {
        if (lang !== 'es') {
            // 1. Si está en inglés, filtramos localmente usando los nombres traducidos
            const todos = await obtenerPaisesParaAutocomplete();
            results = todos.filter((nation) => {
                const idPais = nation.pais ?? nation.id_pais ?? nation.id;
                const nombreTrad = getCountryName(idPais, nation.nombre);
                return (
                    normalizar(nombreTrad).includes(queryNorm) ||
                    normalizar(nation.nombre || '').includes(queryNorm)
                );
            });
        } else {
            // 2. En español, seguimos usando el endpoint normal
            const url = `${API_BASE_URL}/api/paisxnombre?nombre=${encodeURIComponent(texto)}`;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            results = await response.json();
        }

        const idsMostrados = new Set();

        results.forEach((nation) => {
            const idPais = nation.pais ?? nation.id_pais ?? nation.id;
            const iso = (nation.iso || '').toLowerCase();
            const nombreMostrar = getCountryName(idPais, nation.nombre);

            if (!idsMostrados.has(idPais)) {
                idsMostrados.add(idPais);

                const listItem = document.createElement('li');
                listItem.classList.add('suggestion-item');

                listItem.innerHTML = `
                    <span class="fi fi-${iso} fis"></span>
                    <div class="jugadora-info">
                        <strong>${nombreMostrar}</strong>
                    </div>
                `;

                listItem.addEventListener('click', () => {
                    suggestionsList.innerHTML = '';
                    input.value = '';
                    input.focus();

                    if (onSelectCallback && typeof onSelectCallback === 'function') {
                        onSelectCallback({
                            id: idPais,
                            nombre: nombreMostrar,
                            iso: iso
                        });
                    }
                });

                suggestionsList.appendChild(listItem);
            }
        });
    } catch (error) {
        console.error('Error al buscar país:', error);
    }
}

export async function fetchPaisesById(ids){
    // Generar la URL para obtener las banderas con IDs como parámetros de consulta
    const response = await fetch(`${API_BASE_URL}/api/paisesxid?id[]=${ids.join('&id[]=')}`)
    if (!response.ok) {
        throw new Error(`Error en la solicitud: ${response.statusText}`);
    }
    const data = await response.json();
    if (data !== null) {
        return data.success;
    } else {
        return null;
    }
} 

export async function obtenerPaisesConLigas() {
    const cache = localStorage.getItem('paises_con_ligas');

    if (cache) {
        console.log('Cargando países con ligas desde la caché local...');
        try {
            const parsed = JSON.parse(cache);
            return localizarPaisesConLigas(parsed);
        } catch {
            localStorage.removeItem('paises_con_ligas');
        }
    }

    try {
        console.log('Caché vacía. Solicitando países al servidor...');
        const response = await fetch(`${API_BASE_URL}/api/paisesconligas`);
        if (!response.ok) throw new Error('Error al traer países');

        const data = await response.json();

        // Guardamos el JSON original sin traducir para no fijar el idioma en caché
        localStorage.setItem('paises_con_ligas', JSON.stringify(data));

        return localizarPaisesConLigas(data);
    } catch (error) {
        console.error('Hubo un problema con la solicitud de países:', error);
        return [];
    }
}