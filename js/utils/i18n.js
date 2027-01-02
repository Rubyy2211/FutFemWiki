const SUPPORTED_LANGS = ['es', 'val', 'en', 'nl'];
const LANG_META = {
    es: { label: 'ES', flag: 'es' },
    en: { label: 'EN', flag: 'gb' },
    nl: { label: 'NL', flag: 'nl' },
    va: { label: 'VAL', flag: 'val' }, // o la clase que uses en flag-icons / CSS
};
const DEFAULT_LANG = 'es';
const STORAGE_KEY = 'futfemwiki_lang';

let currentLang = DEFAULT_LANG;
let dict = {};
let initPromise = null;
const listeners = new Set();

function resolvePath(obj, key) {
    return key.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

export function getLang() {
    return currentLang;
}

export function t(key, params = {}) {
    const value = resolvePath(dict, key);
    if (typeof value !== 'string') return key;

    return value.replace(/\{\{(\w+)\}\}/g, (_, name) =>
        params[name] !== undefined ? String(params[name]) : `{{${name}}}`
    );
}

function syncSelectors(lang) {
    document.querySelectorAll('[data-lang-selector], #lang-selector').forEach((el) => {
        if ('value' in el) el.value = lang;
    });
}

export function applyTranslationsToDOM(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((el) => {
        const text = t(el.dataset.i18n);
        if (el.tagName === 'TITLE') {
            document.title = text;
        } else {
            el.textContent = text;
        }
    });

    root.querySelectorAll('[data-i18n-html]').forEach((el) => {
        el.innerHTML = t(el.dataset.i18nHtml);
    });

    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        el.placeholder = t(el.dataset.i18nPlaceholder);
    });

    root.querySelectorAll('[data-i18n-content]').forEach((el) => {
        el.setAttribute('content', t(el.dataset.i18nContent));
    });

    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
        el.title = t(el.dataset.i18nTitle);
    });

    root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
    });
}

async function fetchDict(lang) {
    const res = await fetch(`/locales/${lang}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`No se pudo cargar /locales/${lang}.json`);
    return res.json();
}

export async function setLang(lang, { silent = false, persist = true } = {}) {
    const normalized = SUPPORTED_LANGS.includes(lang) ? lang : DEFAULT_LANG;
    const nextDict = await fetchDict(normalized);

    dict = nextDict;
    currentLang = normalized;
    document.documentElement.lang = normalized;

    if (persist) {
        localStorage.setItem(STORAGE_KEY, normalized);
    }

    applyTranslationsToDOM(document);
    syncSelectors(normalized);

    if (!silent) {
        listeners.forEach((cb) => cb(normalized));
    }
}

export function onLangChange(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
}

function bindGlobalEvents() {
    if (bindGlobalEvents.bound) return;
    bindGlobalEvents.bound = true;

    document.addEventListener('change', (e) => {
        const target = e.target.closest('[data-lang-selector], #lang-selector');
        if (target) {
            setLang(target.value);
        }
    });

    window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY && e.newValue && e.newValue !== currentLang) {
            setLang(e.newValue, { persist: false });
        }
    });

    window.addEventListener('pageshow', (e) => {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (e.persisted && saved && saved !== currentLang) {
            setLang(saved, { persist: false });
        } else {
            syncSelectors(currentLang);
        }
    });
}

export function initI18n() {
    bindGlobalEvents();
    if (initPromise) return initPromise;

    const saved = localStorage.getItem(STORAGE_KEY);
    const browserLang = navigator.language?.slice(0, 2).toLowerCase();
    const initial = saved || (SUPPORTED_LANGS.includes(browserLang) ? browserLang : DEFAULT_LANG);

    initPromise = setLang(initial, { silent: true, persist: false }).finally(() => {
        ensureLangSelector();
    });
    return initPromise;
}

function ensureLangSelector() {
    if (document.querySelector('[data-lang-selector], #lang-selector')) {
        syncSelectors(currentLang);
        return;
    }

    const headerContainer =
        document.querySelector('.header-container') ||
        document.querySelector('header .container') ||
        document.querySelector('header');

    let host = headerContainer?.querySelector('.botons') || document.querySelector('.botones');

    if (!host && headerContainer) {
        host = document.createElement('div');
        host.className = 'botones';
        const toggle = headerContainer.querySelector('.nav-toggle');
        if (toggle) {
            toggle.replaceWith(host);
            host.appendChild(toggle);
        } else {
            headerContainer.prepend(host);
        }
    }

    if (!host) host = document.body;

    const wrapper = document.createElement('div');
    wrapper.className = 'lang-picker';
    if (host === document.body) wrapper.classList.add('i18n-floating-selector');

    // Select nativo oculto para mantener compatibilidad con syncSelectors / formularios
    const select = document.createElement('select');
    select.id = 'lang-selector';
    select.dataset.langSelector = 'true';
    select.setAttribute('aria-label', 'Language');
    select.className = 'lang-picker__native';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lang-picker__trigger';
    button.setAttribute('aria-expanded', 'false');

    const menu = document.createElement('div');
    menu.className = 'lang-picker__menu';
    menu.setAttribute('role', 'listbox');

    SUPPORTED_LANGS.forEach((lang) => {
        const meta = LANG_META[lang] || { label: lang.toUpperCase(), flag: lang };

        const option = document.createElement('option');
        option.value = lang;
        option.textContent = meta.label;
        select.appendChild(option);

        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'lang-picker__option';
        item.dataset.lang = lang;
        item.setAttribute('role', 'option');
        item.innerHTML = `<span class="fi fi-${meta.flag} lang-picker__flag" aria-hidden="true"></span><span>${meta.label}</span>`;

        item.addEventListener('click', () => {
            select.value = lang;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            closeMenu();
        });

        menu.appendChild(item);
    });

    function renderTrigger(lang) {
        const meta = LANG_META[lang] || { label: lang.toUpperCase(), flag: lang };
        button.dataset.lang = lang;
        button.innerHTML = `
            <span class="fi fi-${meta.flag} lang-picker__flag" aria-hidden="true"></span>
            <span class="lang-picker__code">${meta.label}</span>
            <span class="lang-picker__caret" aria-hidden="true">▾</span>
        `;
        menu.querySelectorAll('.lang-picker__option').forEach((el) => {
            el.classList.toggle('is-active', el.dataset.lang === lang);
        });
    }

    function closeMenu() {
        wrapper.classList.remove('is-open');
        button.setAttribute('aria-expanded', 'false');
    }

    button.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = wrapper.classList.toggle('is-open');
        button.setAttribute('aria-expanded', String(open));
    });

    select.addEventListener('change', () => renderTrigger(select.value));

    document.addEventListener('click', (e) => {
        if (!wrapper.contains(e.target)) closeMenu();
    });

    select.value = currentLang;
    renderTrigger(currentLang);

    wrapper.append(select, button, menu);
    host.appendChild(wrapper);
}

export async function esperarIdiomaListo() {
    if (initPromise) {
        await initPromise;
        return currentLang;
    }

    const saved = localStorage.getItem(STORAGE_KEY);
    const browserLang = navigator.language?.slice(0, 2).toLowerCase();
    const targetLang = saved || (SUPPORTED_LANGS.includes(browserLang) ? browserLang : DEFAULT_LANG);

    // Si aún no se ha inicializado el diccionario, arrancamos initI18n()
    if (Object.keys(dict).length === 0) {
        await initI18n();
    }

    // Si localStorage cambió (o el navegador pidió otro idioma) antes de cargar la ficha, alineamos
    if (targetLang !== currentLang) {
        await setLang(targetLang, { silent: true, persist: false });
    }

    return currentLang;
}


// FUNCIONES PARA BD
export function getCountryLabel(pais) {
    const id = pais?.id_pais ?? pais?.id;
    const mapped = id != null ? t(`leagues.countries.${id}`) : null;
    return mapped && !mapped.startsWith('leagues.countries.') ? mapped : (pais?.nombre || '');
}

export function getLeagueLabel(liga) {
    const id = liga?.id_liga ?? liga?.id;
    const mapped = id != null ? t(`leagues.names.${id}`) : null;
    return mapped && !mapped.startsWith('leagues.names.') ? mapped : (liga?.nombre || '');
}


export function usaSistemaImperial() {
    const lang = getLang?.() || localStorage.getItem('futfemwiki_lang') || 'es';
    return lang === 'en';
}

export function cmAPiesPulgadas(cm) {
    const n = Number(cm);
    if (!Number.isFinite(n) || n <= 0) return '';
    const totalIn = Math.round(n / 2.54);
    const ft = Math.floor(totalIn / 12);
    const inch = totalIn % 12;
    return `${ft}'${inch}"`;
}

export function piesPulgadasACm(valor) {
    if (valor == null || valor === '') return null;
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;

    const str = String(valor).trim();
    // Formato 5'7" o 5'7
    const match = str.match(/^(\d+)\s*['′]\s*(\d{1,2})?\s*["″]?$/);
    if (match) {
        const ft = Number(match[1]);
        const inch = Number(match[2] || 0);
        return Math.round((ft * 12 + inch) * 2.54);
    }

    // Si escribió un número suelto en modo imperial (ej. 5.6 -> pies decimales o cm)
    const num = Number(str.replace(',', '.').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(num) || num <= 0) return null;
    return num < 3 ? Math.round(num * 100) : Math.round(num);
}