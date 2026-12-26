
import { fetchAllJugadoras, cargarJugadoraDatos, formatearValorMercado, calcularEdad, handleAutocompletePlayer } from '/js/api/jugadora.js';
import { actualizarCardJugadora,  ajustarTextoOscilante } from '/js/wiki.js';
import { inicializarFiltros } from './jugadoras-filtros.js';
import { t, onLangChange  } from '/js/utils/i18n.js';


export let jugadorasOriginal = [];
let currentPage = 1;
const itemsPerPage = 25;
let totalPages = 1;
let jugadorasGlobal = [];
let ligasPorPais = [];


export async function iniciarJugadoras() {

    // Carga de datos
    await manejarJugadoras();

    displayJugadoras(jugadorasOriginal);

    await inicializarFiltros()
}

function resolverPosicionItem(id, fallbackAbbr) {
    if (!id) return { abbr: fallbackAbbr, name: fallbackAbbr };

    const abbrKey = `positions.${id}.abbr`;
    const nameKey = `positions.${id}.name`;
    const abbrTrad = t(abbrKey);
    const nameTrad = t(nameKey);

    return {
        abbr: abbrTrad && abbrTrad !== abbrKey ? abbrTrad : fallbackAbbr,
        name: nameTrad && nameTrad !== nameKey ? nameTrad : fallbackAbbr
    };
}


export async function manejarJugadoras() {
    if (jugadorasOriginal && jugadorasOriginal.length > 0) return jugadorasOriginal.length;
    jugadorasOriginal = await fetchAllJugadoras();
    jugadorasOriginal.forEach(j => { j.edad = calcularEdad(j.nacimiento); });
    return jugadorasOriginal.length;
}

export function displayJugadoras(jugadoras) {
    jugadorasGlobal = jugadoras;
    currentPage = 1;
    totalPages = Math.ceil(jugadorasGlobal.length / itemsPerPage) || 1;
    renderJugadorasPage(currentPage);
}

/**
 * Renderiza la lista de jugadoras correspondiente a la página solicitada.
 *
 * @param {number} [page=1] - Número de página a mostrar.
 * @returns {void}
 */
function renderJugadorasPage(page = 1) {
    const container = document.getElementById('items-container');
    const cabecera = document.getElementById('cabecera-wiki-equipos');
    if (!container) return;

    container.innerHTML = '';
    container.className = 'jugadoras-grid-container';
    if (cabecera) {
        cabecera.classList.add('jugadoras');
        cabecera.style.borderBottom = 'none';
    }

    const start = (page - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    const jugadoras = jugadorasGlobal.slice(start, end);

    if (jugadoras.length > 0) {
        actualizarCardJugadora(jugadoras[0]);
    }

    jugadoras.forEach((jugadora, index) => {
        const itemElement = crearJugadoraItem(jugadora, index);
        container.appendChild(itemElement);
    });

    updatePaginationUI();
}

/**
 * Crea la estructura HTML (tarjeta DOM) para una jugadora individual.
 * 
 * @param {Object} jugadora - Objeto con la información detallada de la jugadora.
 * @param {number} index - Posición en la página actual para calcular el retardo en la animación.
 * 
 * @returns {HTMLDivElement} Elemento `div` contenedor de la tarjeta, listo para insertar en el DOM.
 */
function crearJugadoraItem(jugadora, index) {
    jugadora.edad = calcularEdad(jugadora.nacimiento);
    const nombreCompleto = jugadora.nombre_completo || 'Desconocida';
    const slugNombre = nombreCompleto.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, '');

    const div = document.createElement('div');
    div.classList.add('jugadora-item', 'glass');

    div.addEventListener('mouseenter', () => {
        actualizarCardJugadora(jugadora);
    });

    const div1 = document.createElement('div');
    const div1_2 = document.createElement('div');
    div1.className = 'jugadora-div1';

    const img = document.createElement('img');
    img.src = jugadora.imagen || '../img/predeterm.png';
    img.className = 'jugadora-imagen';
    img.alt = jugadora.apodo || nombreCompleto;
    div1.appendChild(img);

    const imgClub = document.createElement('img');
    const foto = jugadora.equipo?.escudo;
    let fotoMini = foto ? foto.replace('/clubes/', '/clubes/mini/') : '../img/equipo-predeterm.svg';
    imgClub.src = fotoMini;
    imgClub.className = 'equipo-imagen';
    imgClub.alt = jugadora.equipo?.nombre || '';

    const pNombre = document.createElement('p');
    pNombre.className = 'jugadora-nombre';
    const partes = nombreCompleto.trim().split(' ');
    const inicial = partes[0][0] + '.';
    const resto = partes.slice(1).join(' ');

    pNombre.textContent = resto ? `${inicial} ${resto}` : partes[0];
    div1_2.appendChild(pNombre);

    const pValor = document.createElement('p');
    pValor.className = 'jugadora-valor';
    pValor.textContent = formatearValorMercado(jugadora.market_value) || 'N/A';

    const divBanderaYPosicion = document.createElement('div');
    divBanderaYPosicion.className = 'jugadora-banderas-posicion';

    const divBanderas = document.createElement('div');
    divBanderas.className = 'jugadora-banderas';

    if (jugadora.nacionalidades_isos) {
        jugadora.nacionalidades_isos.forEach((iso, idx) => {
            const icon = document.createElement('span');
            icon.className = `fi fi-${iso}`; 

            icon.onclick = (e) => {
                e.stopPropagation();
                const idNacio = jugadora.nacionalidades_ids[idx];
                seleccionarPais({ id: idNacio, nombre: iso.toUpperCase(), iso: iso });
            };

            if (idx > 0) {
                icon.style.opacity = "0.5";
                icon.style.filter = "grayscale(20%)";
                icon.style.transform = "scale(0.9)";
            } else {
                icon.style.boxShadow = "0 0 3px rgba(0,0,0,0.3)";
            }
            divBanderas.appendChild(icon);
        });
    }

    const pNacimiento = document.createElement('p');
    pNacimiento.textContent = calcularEdad(jugadora.nacimiento);

    const posId = jugadora.posiciones_ids?.[0] ?? null;
    const posFallbackAbbr = jugadora.posiciones_abrev?.[0] || 'N/A';

    const posInfo = resolverPosicionItem(posId, posFallbackAbbr);

    const pPosicion = document.createElement('div');
    pPosicion.className = 'jugadora-posicion';
    if (posId != null) {
        pPosicion.dataset.posId = String(posId);
        pPosicion.dataset.fallbackAbbr = posFallbackAbbr;
        pPosicion.title = posInfo.name;
    }

    const pPosicionText = document.createElement('span');
    pPosicionText.textContent = posInfo.abbr;
    pPosicion.appendChild(pPosicionText);

    div1_2.appendChild(divBanderaYPosicion);
    div1.appendChild(div1_2);

    const pEstado = document.createElement('p');
    pEstado.className = 'jugadora-estado';

    if (jugadora.retiro) {
        pEstado.textContent = 'Retirada';
        pEstado.style.color = 'var(--color-secundario)';
    } else {
        pEstado.textContent = 'Activa';
        pEstado.style.color = 'var(--color-success)';
    }

    div1.appendChild(pEstado);

    div.addEventListener('click', () => {
        window.location.href = `jugadora_ficha.html?id=${jugadora.id_jugadora}&slug=${slugNombre}`;
    });

    div.appendChild(pPosicion);
    div.appendChild(imgClub);
    div.appendChild(div1);
    div.appendChild(pNacimiento);
    div.appendChild(pValor);
    div.appendChild(pEstado);

    setTimeout(() => {
        div.classList.add('visible');
    }, index * 50);

    onLangChange(() => {
        const selectors = [
            '.jugadora-posicion[data-pos-id]',
            '#jugadora-posicion[data-pos-id]',
            '#posicion span[data-pos-id]'
        ].join(', ');

        document.querySelectorAll(selectors).forEach((el) => {
            const id = el.dataset.posId;
            if (!id) return;

            const fallbackAbbr = el.dataset.fallbackAbbr || el.textContent?.trim() || 'N/A';
            const fallbackName = el.dataset.fallbackName || fallbackAbbr;
            const resuelta = resolverPosicionItem(id, fallbackAbbr, fallbackName) || {};

            const abbr = resuelta.abbr || resuelta.sigla || fallbackAbbr;
            const name = resuelta.name || resuelta.nombre || fallbackName;

            const targetText = el.matches('#jugadora-posicion') ? el : (el.querySelector('span') || el);
            targetText.textContent = abbr;
            el.title = name;
            el.setAttribute('aria-label', name);
        });

        const indicator = document.getElementById('pageIndicator'); // o la referencia que uses
        if (indicator && typeof currentPage === 'number' && typeof totalPages === 'number') {
            indicator.textContent = t('pagination.page_of', { current: currentPage, total: totalPages });
        }
    });

    return div;
}

function updatePaginationUI() {
    const paginationContainer = document.getElementById('pagination');
    if (!paginationContainer) return;

    paginationContainer.innerHTML = '';

    const prevBtn = document.createElement('button');
    const prevSpan = document.createElement('span');
    prevBtn.id = 'prevPage';
    prevSpan.textContent = '<<';
    prevBtn.appendChild(prevSpan);

    const nextBtn = document.createElement('button');
    const nextSpan = document.createElement('span');
    nextBtn.id = 'nextPage';
    nextSpan.textContent = '>>';
    nextBtn.appendChild(nextSpan);

    const indicator = document.createElement('span');
    indicator.id = 'pageIndicator';
    indicator.textContent = t('pagination.page_of', { current: currentPage, total: totalPages });

    paginationContainer.appendChild(prevBtn);
    paginationContainer.appendChild(indicator);
    paginationContainer.appendChild(nextBtn);

    prevBtn.disabled = currentPage === 1;
    nextBtn.disabled = currentPage === totalPages;

    const cambiarPagina = (nuevaPagina) => {
        currentPage = nuevaPagina;
        renderJugadorasPage(currentPage);

        const contenedorResto = document.getElementById('resto');
        if (contenedorResto) {
            contenedorResto.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    prevBtn.onclick = () => {
        if (currentPage > 1) {
            cambiarPagina(currentPage - 1);
        }
    };

    nextBtn.onclick = () => {
        if (currentPage < totalPages) {
            cambiarPagina(currentPage + 1);
        }
    };
}

// LOGICA DE POPUP FILTRO EN MOVIL
const btnVerFiltros = document.getElementById('ver-filtros');
const btnCerrarFiltros = document.getElementById('cerrar-filtros');
const contenedorFiltros = document.getElementById('filtros');

let overlay = document.getElementById('filtros-overlay');
if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'filtros-overlay';
    overlay.className = 'filtros-overlay';
    document.body.appendChild(overlay);
}

function abrirFiltros() {
    contenedorFiltros.classList.add('active');
    overlay.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function cerrarFiltros() {
    contenedorFiltros.classList.remove('active');
    overlay.classList.remove('active');
    document.body.style.overflow = '';
}

if (btnVerFiltros) btnVerFiltros.addEventListener('click', abrirFiltros);
if (btnCerrarFiltros) btnCerrarFiltros.addEventListener('click', cerrarFiltros);
if (overlay) overlay.addEventListener('click', cerrarFiltros);

const contenedorResto = document.getElementById('resto');
const headerList = document.querySelector('.header-list');

if (contenedorResto && headerList) {
    contenedorResto.addEventListener('scroll', () => {
        if (contenedorResto.scrollTop > 0) {
            headerList.classList.add('is-scrolled');
        } else {
            headerList.classList.remove('is-scrolled');
        }
    });
}

const itemsContainer = document.getElementById('items-container');

if (itemsContainer) {
    function comprobarScrollFinal() {
        const alFinal = itemsContainer.scrollHeight - itemsContainer.scrollTop <= itemsContainer.clientHeight + 5;
        
        if (alFinal) {
            itemsContainer.classList.add('at-bottom');
        } else {
            itemsContainer.classList.remove('at-bottom');
        }
    }

    itemsContainer.addEventListener('scroll', comprobarScrollFinal);
    comprobarScrollFinal();
}