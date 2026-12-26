import {calcularEdad, fetchJugadoraTrayectoriaById, fetchJugadoraPalmaresById, cargarJugadoraDatos, fetchJugadoraCompanyerasById, formatearValorMercado} from '/js/api/jugadora.js'; 
import { obtenerTextoPosicion } from '/js/api/posiciones.js';
import { actualizarCardJugadora, ajustarTextoOscilante } from '/js/wiki.js';    
import { t, onLangChange, esperarIdiomaListo, usaSistemaImperial, cmAPiesPulgadas, piesPulgadasACm, getCountryLabel } from '/js/utils/i18n.js';

let trayectorias, palmares, jugadora, companyeras;
let unsubscribeLangFicha = null;

// Variable global o superior para guardar las compañeras
let todasLasCompanyeras = [];
const edad = document.getElementById('edad');
const mostrador = document.getElementById('mostrador-tarjetas');
const pais = document.getElementById('pais');
const posicion = document.getElementById('posicion');
const info = document.getElementById('jugadora-info');
const palmaresIndiv = document.getElementById('palmares-individual');
const contenedorPais = document.getElementById('pais-info');
const contenedorPais2 = document.querySelector('#nacionalidad-nombre a');
const campo = document.getElementById('campo');
const nombreCompleto = document.getElementById('nombre-completo');

// si el width de la pantalla es menor a 768px, quitamos la clase vertical al campo
function renderPosiciones(posiciones = []) {
    if (!Array.isArray(posiciones) || posiciones.length === 0) return;

    const contenedor = document.getElementById('posicion');
    const spanPrincipal = document.getElementById('span-posicion');
    contenedor.innerHTML = '';

    posiciones.forEach((pos, i) => {
        const abbr = pos.abreviatura_original || pos.abreviatura
            || pos.nombre?.substring(0, 3).toUpperCase() || 'N/A';
        const { sigla, nombre } = obtenerTextoPosicion(pos, abbr, pos.nombre || abbr);

        const span = document.createElement('span');
        span.textContent = sigla;
        span.title = nombre;
        const clase = pos.abreviatura_original || pos.abreviatura;
        if (clase) span.classList.add(`pos-${clase}`);
        contenedor.appendChild(span);

        if (i === 0 && spanPrincipal) {
            spanPrincipal.textContent = sigla;
            spanPrincipal.title = nombre;
        }
    });

    // Cartas de trayectoria (posición principal)
    const pos0 = posiciones[0];
    const abbr0 = pos0.abreviatura_original || pos0.abreviatura
        || pos0.nombre?.substring(0, 3).toUpperCase() || 'N/A';
    const { sigla: sigla0, nombre: nombre0 } = obtenerTextoPosicion(pos0, abbr0, pos0.nombre || abbr0);

    document.querySelectorAll('#mostrador-tarjetas .tarjeta-jugadora .equipo-pais p').forEach((p) => {
        p.textContent = sigla0;
        p.title = nombre0;
    });
}

function extraerAlturaCm(jugadora) {
    const raw = jugadora?.altura_raw ?? jugadora?.altura;
    if (raw == null || raw === '') return null;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    const str = String(raw).trim();
    if (str.includes("'")) return piesPulgadasACm(str);
    const num = Number(str.replace(',', '.').replace(/[^\d.]/g, ''));
    return Number.isFinite(num) && num > 0 ? (num < 3 ? Math.round(num * 100) : Math.round(num)) : null;
}

function renderAlturaFicha(jugadora) {
    const cm = extraerAlturaCm(jugadora);
    const texto = cm != null
        ? (usaSistemaImperial() ? cmAPiesPulgadas(cm) : `${cm} cm`)
        : (jugadora?.altura ?? '');

    const elAltura = document.getElementById('altura');
    const elAlturaDatos = document.getElementById('altura-datos');
    if (elAltura) elAltura.textContent = texto;
    if (elAlturaDatos) elAlturaDatos.textContent = texto;
}

function renderNacionalidadFicha(jugadora) {
    const elTexto = document.getElementById('nacionalidad-nombre-texto');
    if (!elTexto || !jugadora) return;

    const pais = jugadora.nacionalidad || jugadora.Nacionalidad || {};
    const id = pais.id ?? pais.id_pais ?? jugadora.nacionalidades_ids?.[0] ?? jugadora.pais_id ?? jugadora.id_pais;
    const nombreBase = pais.nombre ?? jugadora.nacionalidades_nombres?.[0] ?? jugadora.pais_nombre ?? jugadora.pais ?? 'Desconocida';

    const traducido = id != null ? getCountryLabel({ id, nombre: nombreBase }) : nombreBase;
    elTexto.textContent = traducido || nombreBase;
}

export async function cargarFichaJugadora(id_jugadora) {

    // 1. Suscribirse ANTES de cualquier await, para no perder el aviso de idioma
    unsubscribeLangFicha?.();
    unsubscribeLangFicha = onLangChange(() => renderPosiciones(jugadora?.Posiciones));

    // 2. Datos e idioma en paralelo, y no se pinta hasta tener ambos
    const idiomaListo = esperarIdiomaListo();
    [jugadora, trayectorias] = await Promise.all([
        cargarJugadoraDatos(id_jugadora),
        fetchJugadoraTrayectoriaById(id_jugadora),
    ]);
    await idiomaListo;

    actualizarCardJugadora(jugadora);
    renderPosiciones(jugadora.Posiciones);  
    renderAlturaFicha(jugadora);
    renderNacionalidadFicha(jugadora);

    const ultimo = trayectorias.at(-1);
    const posiciones = jugadora.Posiciones.map(pos => pos.abreviatura || pos.nombre.substring(0, 3).toUpperCase());
    // colocar clase primaria/secundaria en el campo según la posición principal de la jugadora usando el data-pos del slot correspondiente
    // Posición principal: colorear TODOS los slots que tengan esa posición
    const posPrincipal = jugadora.Posiciones[0];

    if (posPrincipal) {
        const fallbackAbbr = posPrincipal.abreviatura || posPrincipal.nombre?.substring(0, 3).toUpperCase() || 'N/A';
        const { sigla, nombre } = obtenerTextoPosicion(posPrincipal, fallbackAbbr, posPrincipal.nombre || fallbackAbbr);
        const spanPrincipal = document.getElementById('span-posicion');
        if (spanPrincipal) {
            spanPrincipal.textContent = sigla;
            spanPrincipal.title = nombre;
        }
    }

    // Posiciones secundarias: colorear TODOS los slots correspondientes
    jugadora.Posiciones.slice(1).forEach(pos => {
        const slotsSecundarios = document.querySelectorAll(
            `.pos-slot[data-pos="${pos.id}"]`
        );

        slotsSecundarios.forEach(slot => {
            slot.classList.add('pos-secundaria');
        });
    });
    // 2. Cargamos lo secundario sin bloquear el primer render
    const companyeras = fetchJugadoraCompanyerasById(id_jugadora, 1000);
    document.getElementById('nombre-jugadora').textContent = jugadora.nombre_completo;
    //nombreCompleto.textContent = jugadora.nombre;
    document.getElementById('jugadora-img').src = jugadora.imagen
    document.getElementById('jugadora-imagen').src = jugadora.imagen
    document.getElementById('nacimiento').textContent = jugadora.Nacimiento + ' (' + calcularEdad(jugadora.Nacimiento) + ')'
    document.getElementById('nacimiento-datos').textContent = jugadora.Nacimiento + ' (' + calcularEdad(jugadora.Nacimiento) + ')'
    //document.getElementById('span-posicion').textContent = jugadora.Posiciones[0].abreviatura
    document.getElementById('pie-img').src = '/img/'+jugadora.pie+'.webp'
    document.getElementById('pie-img').style.maxHeight = '50px' ;
    document.getElementById('valor').textContent = formatearValorMercado(jugadora.Valor)
    const bandera = document.getElementById('bandera-pais');
    const bandera2 = document.getElementById('pais-bandera');
    const nacionalidadNombreTexto = document.getElementById('nacionalidad-nombre-texto');

    // debe comprobarlo todo el rato
    document.addEventListener('resize', () => {
        if (window.innerWidth < 768) {
            campo.classList.remove('vertical');
        } else {
            campo.classList.add('vertical');
        }
    });

    palmares = await fetchJugadoraPalmaresById(id_jugadora, trayectorias);

    // Variables globales (o pasadas por parámetro) para usar en cargarTrayectorias
    window.trayectorias = trayectorias;
    window.palmares = palmares;
    window.companyeras = companyeras;

    //edad.textContent = jugadora.Nacimiento + '(' + calcularEdad(jugadora.Nacimiento) + ')';
    
    posicion.innerHTML = ''; // Evita duplicados si recargas otra jugadora
    jugadora.Posiciones.forEach((pos) => {
        const id = pos.id ?? pos.id_posicion;
        const fallbackAbbr = pos.abreviatura || pos.nombre?.substring(0, 3).toUpperCase() || 'N/A';
        const fallbackName = pos.nombre || fallbackAbbr;
        const { sigla, nombre } = obtenerTextoPosicion(pos, fallbackAbbr, fallbackName);

        const span = document.createElement('span');
        span.textContent = sigla;
        span.title = nombre;
        if (id != null) span.dataset.posId = String(id);
        span.dataset.fallbackAbbr = fallbackAbbr;
        span.dataset.fallbackName = fallbackName;
        if (pos.abreviatura) span.classList.add(`pos-${pos.abreviatura}`);
        posicion.appendChild(span);
    });

    console.log('DEBUG POS:', {
        lang: localStorage.getItem('futfemwiki_lang'),
        pos0: jugadora.Posiciones?.[0],
        tDirecto: t?.(`positions.${jugadora.Posiciones?.[0]?.id}.abbr`),
        helper: obtenerTextoPosicion(jugadora.Posiciones?.[0])
    });

    renderPosiciones(jugadora.Posiciones);

    onLangChange((lang) => {
        renderPosiciones(jugadora?.Posiciones);
        renderAlturaFicha(jugadora);
        renderNacionalidadFicha(jugadora);
        actualizarCardJugadora(jugadora);
    });



    // 1. Limpiamos el contenido previo (por si cambias de jugadora)
    contenedorPais.innerHTML = ''; 
    contenedorPais2.innerHTML = ''; 
    bandera2.classList.add('fi', `fi-${jugadora.pais_iso[0].toLowerCase()}`);
    // 2. Comprobamos que existan nacionalidades
    if (jugadora.pais_iso && jugadora.pais_iso.length > 0) {
        
        jugadora.pais_iso.forEach((iso, index) => {

            const span = document.createElement('span');

            span.classList.add('fi', `fi-${iso.toLowerCase()}`);
            span.style.display = 'inline-block';

            contenedorPais.appendChild(span)
            
            // Añadimos las clases de la librería
            //bandera.classList.add('fi', `fi-${iso.toLowerCase()}`);
            
            // Estilos para diferenciar principal de secundarias
            bandera.style.display = 'inline-block';
            bandera2.style.display = 'inline-block';

            if (index > 0) {
                // Nacionalidades secundarias: apagadas
                bandera.style.opacity = '0.4';
                bandera.style.transform = 'scale(0.85)';
                bandera.style.filter = 'saturate(0.6)';
            } else {
                // Nacionalidad principal: destacada
                bandera.style.opacity = '1';
                bandera.style.transform = 'scale(1.0)';
                bandera.style.boxShadow = '0 1px 3px rgba(0,0,0,0.2)';
            }

            renderNacionalidadFicha(jugadora);

            // Añadimos la bandera al contenedor principal
            contenedorPais2.appendChild(bandera2);
            contenedorPais2.appendChild(nacionalidadNombreTexto);
        });
    }
    if (!palmares.individual) {palmares.individual = [];}
    /*palmaresIndiv.innerHTML = `
        ${
            palmares.individual.length
            ? palmares.individual.map(t => `
                <img src="/${t.icono}" title="${t.nombre}">
            `).join('')
            : `<p class="sin-trofeos">Sin trofeos individuales</p>`
        }
    `;*/
    window.todasLasCompanyeras = await companyeras;
    await cargarTrayectorias(jugadora, trayectorias, palmares);
    console.log(palmares)

    // 3. INICIALIZAR SWIPER (Fuera del bucle)
    new Swiper(".mySwiper", {
        effect: "coverflow",
        grabCursor: true,
        centeredSlides: true,
        slidesPerView: "auto",

        // 🚀 1. Habilitamos los observadores DOM para detectar visibilidad y dimensiones iniciales
        observer: true,
        observeParents: true,
        observeSlideChildren: true,

        coverflowEffect: {
            rotate: 0,
            stretch: 0,
            depth: 200,
            modifier: 1,
            slideShadows: false, // Desactivar si tus tarjetas ya tienen sombras
        },
        spaceBetween: 30,
        loop: false,
        pagination: {
            el: ".swiper-pagination",
            clickable: true
        },
        on: {
            init: function () {
                const self = this;

                // 🚀 2. Forzamos un update de renderizado tras la carga del DOM
                requestAnimationFrame(() => {
                    self.update();
                    self.setTranslate(self.translate);
                });

                // Lógica original de palmarés
                const initialId = this.slides[this.activeIndex]?.getAttribute('data-equipo-id');
                displayPalmares(palmares, this.activeIndex);
            },
            slideChange: function () {
                const activeId = this.slides[this.activeIndex]?.getAttribute('data-equipo-id');
                displayPalmares(palmares, this.activeIndex);
            }
        }
    });

}

// Asegúrate de tener Swiper importado o cargado en el HTML
async function cargarTrayectorias(jugadora, trayectorias, palmaresPromise) {
    const mostrador = document.getElementById('mostrador-tarjetas');
    const filtros = document.getElementById('filtros-equipo');
    const fragment = document.createDocumentFragment();
    const nombre = document.getElementById('equipo-nombre');
    const nombreLink = document.querySelector('#equipo-nombre a');
    const escudoEquipo = document.getElementById('escudo-equipo');
    const escudoNombre = document.getElementById('equipo-nombre-texto');

    if (trayectorias[trayectorias.length - 1].equipo_actual) {
        escudoEquipo.src = (trayectorias[trayectorias.length - 1]?.escudo || '/img/equipo-predeterm.svg') ;
        escudoEquipo.alt = trayectorias[trayectorias.length - 1]?.nombre || '';
        escudoEquipo.title = trayectorias[trayectorias.length - 1]?.nombre || '';
        escudoNombre.textContent = trayectorias[trayectorias.length - 1]?.nombre || '';
        document.documentElement.style.setProperty('--equipo-color', trayectorias[trayectorias.length - 1]?.color || 'var(--color-primario)');
        mostrador.innerHTML = ''; // Limpiar

        nombreLink.href = `/equipo_ficha.html?id=${trayectorias[trayectorias.length - 1].equipo}&slug=${trayectorias[trayectorias.length - 1].slug}`;

        requestAnimationFrame(() => {
            ajustarTextoOscilante(nombre);
        });
        
    }else{
        escudoEquipo.src = '/img/equipo-predeterm.svg';
        escudoEquipo.alt = 'Sin equipo';
        escudoEquipo.title = 'Sin equipo';
        escudoNombre.textContent = 'Sin equipo';
        document.documentElement.style.setProperty('--equipo-color', 'grey');
        mostrador.innerHTML = ''; // Limpiar
    }

    // Nota: Aunque no use el palmarés en el "back", mantengo el await 
    // por si tu código lo requiere para no romper flujos asíncronos externos.
    await palmaresPromise; 

    const equiposAñadidos = new Set();

    trayectorias.forEach((trayectoria, index) => {
        
        // 1. Extraer colores con los mismos fallbacks
        const colorPrimario = trayectoria.color || trayectoria.equipo?.color || 'var(--color-primario)';
        const colorSecundario = trayectoria.colorSecundario || trayectoria.equipo?.colorSecundario || 'transparent';

        // 2. Aplicar el diseño de color-mix al elemento 'info'
        if (typeof info !== 'undefined') {
            /*info.style.background = `
                linear-gradient(
                    to bottom,
                    color-mix(in srgb, ${colorPrimario} 30%, transparent),
                    color-mix(in srgb, ${colorSecundario} 30%, transparent)
                )
            `;
            info.style.border = `1px solid ${colorPrimario}`;*/
        }

        // 3. Crear el Slide de Swiper
        const swiperSlide = document.createElement('div');
        swiperSlide.classList.add('swiper-slide');

        const equipoId = trayectoria.equipo.id || trayectoria.equipo;
        swiperSlide.setAttribute('data-equipo-id', equipoId);

        // 4. Crear únicamente la Tarjeta (Directa al slide, sin wrappers de flip)
        const front = document.createElement('div');
        front.classList.add('tarjeta-front', 'glass', 'tarjeta-jugadora');
        
        const backgroundGradient = `
            linear-gradient(
                to bottom,
                color-mix(in srgb, ${colorPrimario} 50%, transparent 50%),
                color-mix(in srgb, ${colorPrimario} 80%, #000 20%)
            ),
            url('/img/fondo_cesped.webp') center / cover no-repeat
        `;
        
        front.style.background = backgroundGradient;
        front.style.border = `1px solid ${colorPrimario}`;

        // 5. Lógica de contenido
        const imgSrc = trayectoria.imagen?.trim() ? `${trayectoria.imagen}` : jugadora.imagen?.trim() ? `${jugadora.imagen}` : "/img/predeterm.png";
        const iso = jugadora.pais_iso && jugadora.pais_iso.length > 0 ? jugadora.pais_iso[0] : 'xx';
        const anyos = trayectoria.fecha_inicio ? (trayectoria.fecha_inicio.substring(0, 4) + (trayectoria.fecha_fin ? ' - ' + trayectoria.fecha_fin.substring(0, 4) : ' - Act.')) : '';

        const pos0 = jugadora.Posiciones?.[0];
        const abbr0 = pos0?.abreviatura_original || pos0?.abreviatura
            || pos0?.nombre?.substring(0, 3).toUpperCase() || 'POS';
        const { sigla: sigla0, nombre: nombre0 } = pos0
            ? obtenerTextoPosicion(pos0, abbr0, pos0.nombre || abbr0)
            : { sigla: abbr0, nombre: abbr0 };

        front.innerHTML = `
            <img class="imagen-jugadora" src="${imgSrc}" alt="${jugadora.nombre_completo} - ${trayectoria.equipo.nombre}" width="300" height="400" style="width: 100%; height: auto; object-fit: cover;" fetchpriority="high" loading="eager">
            <p class="nombre">${jugadora.nombre_completo}</p>
            <div class="detalles">
                <div class="equipo-pais">
                    <p title="${nombre0}">${sigla0}</p>
                    <img src="${trayectoria.escudo}" alt="${trayectoria.equipo.nombre}" title="${trayectoria.equipo.nombre}">
                    <span class="fi fi-${iso}" style="font-size: large;"></span>
                </div>
            </div>
        `;

        if (trayectoria.club === 83) {
            if (typeof info !== 'undefined' && info.querySelector('img')) {
                info.querySelector('img').classList.add('vintage');
            }
            front.querySelector('.imagen-jugadora').classList.add('vintage');
        }

        // 6. Estilos dinámicos para nombre
        const nombre = front.querySelector('.nombre');
        if (nombre) {
            nombre.style.background = colorPrimario; 
        }

        // 7. Ensamblaje simplificado: La tarjeta va directo al swiperSlide
        swiperSlide.appendChild(front);
        swiperSlide.appendChild(anyos ? (() => {
            const anyosDiv = document.createElement('div');
            anyosDiv.classList.add('anyos');
            anyosDiv.textContent = anyos;
            return anyosDiv;
        })() : document.createElement('div')); // Añadimos un div vacío si no hay años
        fragment.appendChild(swiperSlide);

        if (equiposAñadidos.has(trayectoria.equipo)) return;

        // Registramos el equipo para no repetirlo
        equiposAñadidos.add(trayectoria.equipo);

        const botonEquipo = document.createElement('button');
        botonEquipo.innerHTML = `<img src="${trayectoria.escudo}">`;
        botonEquipo.dataset.id = trayectoria.equipo;
        filtros.appendChild(botonEquipo);

        botonEquipo.addEventListener('click', async function() {
            await cargarCompanyeras(botonEquipo.dataset.id);
        });
    });
    
    mostrador.appendChild(fragment);

    onLangChange(() => {
        renderPosiciones(jugadora.Posiciones);
    });
}

async function cargarCompanyeras(equipoId) {
    const contenedor = document.getElementById('container-companyeras');
    contenedor.innerHTML = '';
    // Validación de seguridad: si aún no hay datos, no ejecutamos el filtro
    if (!window.todasLasCompanyeras || !Array.isArray(window.todasLasCompanyeras)) {
        console.warn("Las compañeras aún no se han cargado.");
        return;
    }
    // Filtrar las compañeras que coincidan con el equipo del slide activo
    // Asegúrate de comparar el ID como número o string según tu BD
    const filtradas = window.todasLasCompanyeras.filter(c => String(c.equipo) === String(equipoId));

    let contadorCompanyeras = 1;

    const companyerasAnyadidas = new Set();

    filtradas.forEach(compañera => {

        if (companyerasAnyadidas.has(compañera.id_jug_comp)) return;

        companyerasAnyadidas.add(compañera.id_jug_comp);

        

        contadorCompanyeras += 1;
        const slugNombre = (compañera.Nombre_Completo || compañera.nombre).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9\-]/g, ''); // Limpiamos caracteres especiales para el slug
        const card = document.createElement('div');
        card.classList.add('companyera-card', 'glass');
        let imgSrc = compañera.imagen?.trim()
        ? `${compañera.imagen.replace(/^\/+/, "")}`
        : "/img/predeterm.png";

        if(imgSrc==='img/predeterm.jpg'){ imgSrc = '/img/predeterm.png' }

        card.innerHTML = `
            <img src="${imgSrc}" alt="${compañera.Nombre_Completo}" width="100" height="130" style="width: 100%; height: auto; object-fit: cover;" loading="lazy">
            <p>${compañera.Nombre_Completo}</p>
        `;
        card.style.borderColor = compañera.color || '#ccc';
        card.style.background = `linear-gradient(to bottom, 
        color-mix(in srgb, ${compañera.color} 30%, transparent), 
        color-mix(in srgb, ${compañera.color} 50%, transparent))`;
        // Evento click para redirigir a la ficha de la compañera
        card.addEventListener('click', () => {
            window.location.href = `/jugadora_ficha.html?id=${compañera.id_jug_comp}&slug=${slugNombre}`;
        });
        contenedor.appendChild(card);
    });
    // Si no hay compañeras, crear tarjeta de "Sin compañeras"
    if (filtradas.length === 0) {
        const card = document.createElement('div');
        card.classList.add('companyera-card', 'glass', 'sin-companyeras');
        card.innerHTML = `
            <p>Sin compañeras en este equipo</p>
        `;
        contenedor.appendChild(card);
    }

    contenedor.style.setProperty('--elementos', contadorCompanyeras)
}

function displayPalmares(palmares, equipoId) {
    const contenedor = document.getElementById('palmares-container');
    contenedor.innerHTML = ''; // Limpiar contenido previo
    // Filtrar palmarés por equipo
    const palmaresEquipo = palmares.equipo[equipoId] || [];
    if (palmaresEquipo.length === 0) {
        contenedor.innerHTML = `<p class="sin-palmares" data-i18n="player.no_team_trophies">${t('player.no_team_trophies')}</p>`;
        return;
    }
    // Agrupar trofeos por ID y juntar temporadas
    const palmaresAgrupado = agruparTrofeos(palmaresEquipo);
    palmaresAgrupado.forEach(trofeo => {
        const card = document.createElement('div');
        
        card.classList.add('trofeo-card');
        // El nombre del trofeo como tooltip y el número de veces ganado
        const tooltip = `${trofeo.nombre}` + (trofeo.temporadas && trofeo.temporadas.length > 0 ? `\n(${trofeo.temporadas.join(', ')})` : '');        card.setAttribute('title', tooltip);
        
        card.innerHTML = `
            <img src="${trofeo.icono || '/img/default/trophy.webp'}" alt="${trofeo.nombre}" title="${tooltip}" width="50" height="50" style="width: 50px; height: 50px; object-fit: contain;" loading="lazy">
            <p>${trofeo.count}</p>
        `;
        card.style.borderColor = trofeo.color || '#ccc';
        card.style.background = `linear-gradient(to bottom, 
        color-mix(in srgb, ${trofeo.color} 30%, transparent), 
        color-mix(in srgb, ${trofeo.color} 50%, transparent))`;

        if(trofeo.competicion){
            console.log('entrando')
            const pais = document.createElement('span');
            pais.classList.add('fi', `fi-${trofeo.competicion.pais.iso}`)
            console.log(pais)
            card.appendChild(pais);
        }
        
        contenedor.appendChild(card);
    });
    console.log(palmares.equipo[equipoId], equipoId);

}

// Agrupar trofeos por ID y juntar temporadas
function agruparTrofeos(trofeos) {
    const agrupado = {};
    
    trofeos.forEach(t => {
        if (!agrupado[t.id]) {
            // 1. Clonamos el trofeo e inicializamos el contador y el array de temporadas
            agrupado[t.id] = { 
                ...t, 
                count: 0, 
                temporadas: [] // Creamos el saco para guardar los años
            };
        }
        
        // 2. Incrementamos las veces ganado
        agrupado[t.id].count += 1;
        
        // 3. Si el trofeo trae una temporada y no la hemos metido ya, la añadimos
        if (t.temporada && !agrupado[t.id].temporadas.includes(t.temporada)) {
            agrupado[t.id].temporadas.push(t.temporada);
        }
    });
    
    return Object.values(agrupado);
}