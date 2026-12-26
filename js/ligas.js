import { handleAutocompletePais, obtenerPaisesConLigas } from '/js/api/pais.js';
import { handleAutocompletePosicion } from '/js/api/posiciones.js';
import { equiposxliga, handleAutocompleteEquipo, fetchEquipoById } from '/js/api/equipos.js';
import { fetchAllJugadoras, formatearValorMercado, calcularEdad } from '/js/api/jugadora.js';
import { getDominantColors,  rgbToRgba } from '/js/utils/color-thief.js';
import { API_BASE_URL } from '/js/config.js';
import { t, onLangChange, getCountryLabel, getLeagueLabel } from '/js/utils/i18n.js';

let paisesConLigasCache = null;
let unsubscribeLangLigas = null;
const containerDisplay = document.getElementById('container-display')

export async function inicializarLigas() {
    const paisesConLigas = await obtenerPaisesConLigas();
    paisesConLigasCache = paisesConLigas;

    const sectionWiki = document.getElementById('wiki-equipos');
    const container = document.getElementById('container-display');
    const cabecera = document.getElementById('cabecera-wiki-equipos');
    const cabeceraLigas = document.getElementById('cabecera-equipo');
    const cabeceraJugadoras = document.getElementById('cabecera-jugadora');

    // UI Dropdown Personalizado: Países
    const dropdownMenuPais = document.getElementById('dropdown-pais-list');
    const dropdownBtnPais = document.getElementById('dropdown-pais-btn');
    const selectedFlagPais = document.getElementById('selected-flag');
    const selectedTextPais = document.getElementById('selected-text');

    // UI Dropdown Personalizado: Ligas
    const dropdownMenuLigas = document.getElementById('dropdown-liga-list');
    const dropdownBtnLiga = document.getElementById('dropdown-liga-btn');

    await displayPaises(paisesConLigas);

    // ==========================================
    // 2. COMPORTAMIENTO DE APERTURA/CIERRE (DROPDOWNS)
    // ==========================================
    if (dropdownBtnPais && dropdownMenuPais) {
        dropdownBtnPais.onclick = (e) => {
            e.stopPropagation();
            dropdownMenuPais.classList.toggle('open');
        };
    }

    document.onclick = () => {
        dropdownMenuPais?.classList.remove('open');
    };

    // ==========================================
    // 3. RENDERIZADO DEL DROPDOWN DE PAÍSES
    // ==========================================
    if (dropdownMenuPais) {
        dropdownMenuPais.innerHTML = '';

        paisesConLigas.forEach((pais) => {
            const li = document.createElement('li');
            li.className = 'dropdown-item';
            li.dataset.id = pais.id_pais;

            const codigoIso = pais.iso ? pais.iso.toLowerCase() : 'xx';
            const nombrePais = getCountryLabel(pais);

            li.innerHTML = `
                <span class="fi fi-${codigoIso}"></span>
                <span class="pais-name">${nombrePais}</span>
            `;

            li.addEventListener('click', () => {
                if (dropdownBtnPais) dropdownBtnPais.dataset.id = pais.iso;
                if (selectedTextPais) selectedTextPais.textContent = getCountryLabel(pais);
                if (selectedFlagPais) selectedFlagPais.className = `fi fi-${codigoIso}`;

                dropdownMenuPais.classList.remove('open');

                const targetPais = document.getElementById(pais.iso);
                if (targetPais && container) {
                    const containerTop = container.getBoundingClientRect().top;
                    const targetTop = targetPais.getBoundingClientRect().top;
                    const targetPosition = targetTop - containerTop + container.scrollTop;

                    container.scrollTo({
                        top: targetPosition,
                        behavior: 'smooth'
                    });
                }
            });

            dropdownMenuPais.appendChild(li);
        });
    }

    sectionWiki?.classList.add('equipos');
    cabecera?.classList.add('equipos');
    cabeceraLigas?.classList.add('active');

    // País por defecto (España, ID: 1)
    const paisPorDefecto = paisesConLigas.find((p) => Number(p.id_pais) === 1);

    if (paisPorDefecto) {
        if (dropdownBtnPais) dropdownBtnPais.dataset.id = paisPorDefecto.id_pais;
        if (selectedTextPais) selectedTextPais.textContent = getCountryLabel(paisPorDefecto);
        if (selectedFlagPais) {
            selectedFlagPais.className = `fi fi-${(paisPorDefecto.iso || 'xx').toLowerCase()}`;
        }
    }

    // Evita registrar listeners duplicados si inicializarLigas se vuelve a invocar
    if (unsubscribeLangLigas) unsubscribeLangLigas();
    unsubscribeLangLigas = onLangChange(refrescarIdiomaLigas);
    refrescarIdiomaLigas();
}

function refrescarIdiomaLigas() {
    if (!paisesConLigasCache) return;

    const dropdownBtnPais = document.getElementById('dropdown-pais-btn');
    const selectedTextPais = document.getElementById('selected-text');

    document.querySelectorAll('#dropdown-pais-list .dropdown-item').forEach((li) => {
        const pais = paisesConLigasCache.find((p) => String(p.id_pais) === String(li.dataset.id));
        const span = li.querySelector('.pais-name');
        if (pais && span) span.textContent = getCountryLabel(pais);
    });

    document.querySelectorAll('.container-pais').forEach((box) => {
        const pais = paisesConLigasCache.find((p) => p.iso === box.id);
        const span = box.querySelector('.liga-name');
        if (pais && span) span.textContent = getCountryLabel(pais);
    });

    if (dropdownBtnPais && selectedTextPais) {
        const idActual = dropdownBtnPais.dataset.id;
        const paisActual = paisesConLigasCache.find(
            (p) => String(p.id_pais) === String(idActual) || String(p.iso) === String(idActual)
        );
        if (paisActual) {
            selectedTextPais.textContent = getCountryLabel(paisActual);
        }
    }

    document.querySelectorAll('.liga-item img').forEach((img) => {
        const nombre = img.dataset.leagueName;
        img.alt = nombre
            ? t('leagues.logo_alt', { league: nombre })
            : t('leagues.default_logo_alt');
    });
}

export function displayPaises(data) {
    
    const containerEquipos = document.getElementById('items-container');
    const paisesAptos = [1,2,4,6,7,15,16,18,62];
    
    // Limpieza de seguridad: vaciamos el contenedor de equipos y el dropdown de ligas viejo
    containerEquipos.innerHTML = '';
    containerDisplay.innerHTML = '';
    //dropdownMenuLigas.innerHTML = '';

    if (data.error) {
        //dropdownMenuLigas.innerHTML = `<li class="dropdown-item error">Error: ${data.error}</li>`;
        return;
    }

    data.forEach(async (pais, index) => {

        if(!paisesAptos.includes(pais.id_pais)){return}

        const containerPais = document.createElement('div');
        const headerPais = document.createElement('div');
        const elementosPais = document.createElement('div');
        containerPais.className = 'container-pais';
        containerPais.id = pais.iso;
        headerPais.id = 'header-'+pais.id_pais
        headerPais.className = 'header-pais';

        /*const foto = liga.logo;
        const fotoMini = foto.replace('/ligas/', '/ligas/mini/');*/

        elementosPais.innerHTML = `
            <span class="fi fi-${pais.iso}"></span>
            <span class="liga-name">${pais.nombre}</span>
        `;

        headerPais.appendChild(elementosPais);

        // Auto-selección de la primera liga del lote (Efecto por defecto)
        if (index === 0) {
            // Pequeño timeout para asegurar que el DOM ha procesado el elemento
            //setTimeout(() => li.click(), 50);
        }
        containerPais.appendChild(headerPais)
        // 3. CREAR CONTENEDOR ESPECÍFICO PARA LOS EQUIPOS DE ESTA LIGA
        const ligasGrid = document.createElement('div');
        ligasGrid.className = 'ligas';
        ligasGrid.id = 'ligas-'+pais.id_pais
        containerPais.appendChild(ligasGrid);
        containerDisplay.appendChild(containerPais);

        // 4. OBTENER Y MOSTRAR LOS EQUIPOS
        try {
            // Pasar liga.liga (la ID o slug) en lugar del objeto completo
            const ligas = await ligasxpais(pais.id_pais); 
            
            // Pasamos 'equiposGrid' como segundo parámetro para que pinte ahí los equipos
            displayLigas(ligas.success, ligasGrid); 
        } catch (error) {
            console.error(`Error cargando equipos de ${liga.nombre}:`, error);
        }

        // Efecto Fade progresivo
        setTimeout(() => {
            //li.classList.add('visible');
        }, index * 100);
    });
}

async function ligasxpais(id_pais) {
    try {
        const response = await fetch(`${API_BASE_URL}/api/ligasxpais?pais=${id_pais}`); 
        const data = await response.json();
        if (data.success) {
            displayLigas(data.success);
        } 
        else{
            displayLigas(data);
        }
        return data;
    } catch (error) {
        console.error("Error fetching ligas:", error);
        return { error: "Error fetching ligas" };
    }
}

export function displayLigas(data, container) {
   
    //dropdownMenuLigas.innerHTML = '';

    if (data.error) {
        //dropdownMenuLigas.innerHTML = `<li class="dropdown-item error">Error: ${data.error}</li>`;
        return;
    }

    data.forEach(async (liga, index) => {
        if(liga.tipo === 2){ return; }
        ///if(liga.)
        const ligaItem = document.createElement('div');
        const img = document.createElement('img');
        ligaItem.className = 'liga-item';
        ligaItem.dataset.id = liga.id_liga || liga.id; // Asegura capturar la ID
        img.src = liga.logo;
        ligaItem.appendChild(img);

        img.crossOrigin = 'anonymous'
        img.onload = async () => {
            try {
                const colors = await getDominantColors(img, 4);

                colors.forEach((color, index) => {
                    // Si 'color' viene como array [r, g, b], lo formateamos a rgb()
                    const colorFormatted = Array.isArray(color) 
                        ? `rgb(${color.join(',')})` 
                        : color;

                    // CORRECCIÓN: Usar .style.setProperty y ajustar el índice a 1..4
                    ligaItem.style.setProperty(`--liga-color-${index + 1}`, colorFormatted);
                });
            } catch (error) {
                console.error('Error extrayendo colores de la imagen:', error);
            }
        };

        if(ligaItem && container){
            container.appendChild(ligaItem);

            // NAVEGACIÓN HACIA LA PÁGINA DE LA LIGA
            ligaItem.addEventListener('click', () => {
                const ligaSlug = (liga.nombre || '')
                    .toLowerCase()
                    .replace(/\s+/g, '-')
                    .replace(/[^a-z0-9\-]/g, '');

                // Redirige a la página dedicada de la liga
                window.location.href = `liga.html?id=${liga.liga || liga.id}&slug=${ligaSlug}`;
            });
        }
    });
}