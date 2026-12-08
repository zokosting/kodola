// ================================
// CONFIGURACIÓN
// ================================
const CONFIG_KEY = 'kodola_config';
let KODI_CONFIG = null;
let KODI_URL = '';
let KODI_IMG_URL = '';

function loadStoredConfig() {
    try {
        const raw = localStorage.getItem(CONFIG_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
}

function applyConfig(cfg) {
    KODI_CONFIG = cfg;
    KODI_URL = `http://${cfg.IP}:${cfg.PORT}/jsonrpc`;
    KODI_IMG_URL = `http://${cfg.IP}:${cfg.PORT}/image/`;
}

function persistConfig(cfg) {
    applyConfig(cfg);
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); } catch (e) {}
}

function defaultConfig() {
    const proto = window.location.protocol;
    const host = window.location.hostname || '';
    const port = window.location.port || '8080';
    const autoHost = (proto === 'http:' || proto === 'https:') && host ? host : '';
    return { IP: autoHost, PORT: port, LOCAL_PATH: '' };
}

function getLocalPath() {
    return (KODI_CONFIG && KODI_CONFIG.LOCAL_PATH) || '';
}

const storedCfg = loadStoredConfig();
if (storedCfg) applyConfig(storedCfg);

// =========================================
// UTILIDADES
// =========================================
function fetchWithTimeout(url, ms) {
    return Promise.race([
        fetch(url),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
    ]);
}

function cleanLabel(text) {
    if (!text) return '';
    return text.replace(/\[.*?\]/g, '').trim();
}

function getKodiImageUrl(thumb) {
    if (!thumb || !KODI_IMG_URL) return '';
    if (thumb.startsWith('image://')) {
        let normalized = thumb.endsWith('/') ? thumb : `${thumb}/`;
        return `${KODI_IMG_URL}${encodeURIComponent(normalized)}`;
    }
    if (thumb.includes('pvrchannel_tv')) {
        let normalized = thumb.startsWith('image://') ? thumb : `image://${thumb}`;
        if (!normalized.endsWith('/')) normalized += '/';
        return `${KODI_IMG_URL}${encodeURIComponent(normalized)}`;
    }
    if (thumb.startsWith('http://') || thumb.startsWith('https://')) {
        const kodiUri = `image://${encodeURIComponent(thumb)}/`;
        return `${KODI_IMG_URL}${encodeURIComponent(kodiUri)}`;
    }
    return `${KODI_IMG_URL}${encodeURIComponent(thumb)}`;
}

function generateFallbackImage(text) {
    let shortText = text.length > 18 ? text.substring(0, 18) + '...' : text;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
        <rect width="400" height="400" fill="#2b2b36"/>
        <path d="M160,130 L240,130 L240,270 L160,270 Z M170,140 L230,140 L230,260 L170,260 Z" fill="#55c7c2" opacity="0.3"/>
        <rect x="175" y="145" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="175" y="175" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="175" y="205" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="175" y="235" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="215" y="145" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="215" y="175" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="215" y="205" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <rect x="215" y="235" width="10" height="10" fill="#55c7c2" opacity="0.6"/>
        <text x="50%" y="320" fill="#55c7c2" font-size="24" font-family="sans-serif" text-anchor="middle" font-weight="bold">${shortText}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// =========================================
// PÓSTER DE PELÍCULA (iTunes + proxies)
// =========================================
async function getMoviePoster(title) {
    let cleanTitle = title.replace(/\.[^/.]+$/, "")
                        .replace(/\(.*?\)/g, '')
                        .replace(/\[.*?\]/g, '')
                        .replace(/(1080p|720p|4k|bluray|bdrip|dvdrip|hdtv|web-dl)/gi, '')
                        .replace(/_/g, ' ')
                        .trim();
    if (!cleanTitle) return null;

    let cache = {};
    try { cache = JSON.parse(localStorage.getItem('kodi_movie_posters')) || {}; } catch (e) {}
    if (cache[cleanTitle]) return cache[cleanTitle];

    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=movie&limit=1`;
    const candidates = [
        itunesUrl, // A veces funciona directo
        `https://api.allorigins.win/raw?url=${encodeURIComponent(itunesUrl)}`,
        `https://corsproxy.io/?${encodeURIComponent(itunesUrl)}`,
        `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(itunesUrl)}`
    ];

    for (let i = 0; i < candidates.length; i++) {
        try {
            const res = await fetchWithTimeout(candidates[i], 4000);
            if (!res.ok) continue;
            const data = await res.json();
            if (data.resultCount > 0 && data.results[0].artworkUrl100) {
                const imgUrl = data.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
                cache[cleanTitle] = imgUrl;
                try { localStorage.setItem('kodi_movie_posters', JSON.stringify(cache)); } catch (e) {}
                return imgUrl;
            }
        } catch (e) { /* siguiente proxy */ }
    }
    return null;
}

// =========================================
// METADATOS EN VIVO DE RADIOS (emisora.org.es)
// =========================================
// Pon aquí la URL de tu proxy propio (ver worker.js), p. ej.:
//   'https://kodola-proxy.TU-USUARIO.workers.dev/'
// Si se deja vacío se usan proxies públicos, que son poco fiables
// (cachean respuestas, bloquean la API y fallan a menudo).
const RADIO_PROXY = 'https://black-scene-6916.felipemunyoz.workers.dev/';

const EMISORA_STATIONS = {
    'radio 3':         { id: 38, slug: 'radio-3' },
    'radio 3 (rne)':   { id: 38, slug: 'radio-3' },
    'radio clasica':   { id: 36, slug: 'radio-clasica' },
    'radio nacional':  { id: 35, slug: 'radio-nacional' },
    'cope':            { id: 10, slug: 'cope' },
    'cadena ser':      { id: 4,  slug: 'cadena-ser' },
    'onda cero':       { id: 17, slug: 'onda-cero' },
    'los 40':          { id: 14, slug: 'los40' }
};

const RADIO_META_TTL = 20000;
let radioMetaCache = { key: '', text: '', ts: 0 };
let radioMetaInflight = null; // { key, promise }: evita peticiones solapadas

function normalizeStationName(name) {
    // Sin String.normalize (no existe en Firefox para Android antiguo)
    const map = { 'á':'a','à':'a','ä':'a','â':'a','é':'e','è':'e','ë':'e','ê':'e',
                  'í':'i','ì':'i','ï':'i','î':'i','ó':'o','ò':'o','ö':'o','ô':'o',
                  'ú':'u','ù':'u','ü':'u','û':'u','ñ':'n','ç':'c' };
    return name.toLowerCase().replace(/[áàäâéèëêíìïîóòöôúùüûñç]/g, c => map[c] || c).trim();
}

// Devuelve la lista de URLs a probar (proxy propio primero; públicos con cache-buster)
function radioProxyUrls(target) {
    const sep = target.indexOf('?') !== -1 ? '&' : '?';
    const bust = `${target}${sep}_=${Date.now()}`; // las cachés (proxy u origen) usan la URL como clave
    // Con proxy propio no se usan los públicos (están caídos y solo añaden esperas de 6 s cada uno)
    if (RADIO_PROXY) return [`${RADIO_PROXY}?url=${encodeURIComponent(bust)}`];
    const list = [];
    list.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(bust)}`);
    list.push(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(bust)}`);
    return list;
}

async function fetchViaProxies(target) {
    for (const url of radioProxyUrls(target)) {
        try {
            const res = await fetchWithTimeout(url, 6000);
            if (!res.ok) continue;
            const text = await res.text();
            if (text && text.trim()) return text;
        } catch (e) { /* siguiente proxy */ }
    }
    return null;
}

// Busca de forma tolerante { título, artista } en cualquier JSON
function findTrackInJson(node, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 6) return null;
    if (!Array.isArray(node)) {
        const keys = Object.keys(node);
        const tKey = keys.find(k => /^(title|song|song_name|track|track_name|name)$/i.test(k) && typeof node[k] === 'string');
        const aKey = keys.find(k => /^(artist|artist_name|author|performer)$/i.test(k) && typeof node[k] === 'string');
        if (tKey && aKey && node[tKey].trim()) {
            return { title: node[tKey].trim(), artist: node[aKey].trim() };
        }
        // prioridad a las claves que suenan a "ahora mismo"
        const pref = keys.filter(k => /current|now|live|playing/i.test(k));
        for (const k of pref.concat(keys.filter(k => pref.indexOf(k) === -1))) {
            const r = findTrackInJson(node[k], depth + 1);
            if (r) return r;
        }
        return null;
    }
    for (const item of node) { // en las listas, el primero es el más reciente
        const r = findTrackInJson(item, depth + 1);
        if (r) return r;
    }
    return null;
}

function formatTrack(t) {
    if (!t || !t.title) return null;
    return t.artist ? `${t.artist} — ${t.title}` : t.title;
}

// Extrae la canción de la página HTML (fila marcada "En vivo")
function findTrackInHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');

    // Bloque de la canción actual: .playlist__item--current (confirmado en la web)
    const cur = doc.querySelector('.playlist__item--current, [data-playlist-current-song]');
    const meta = (cur && cur.querySelector('.playlist__metadata')) || doc.querySelector('.playlist__metadata');
    if (!meta && cur && cur.getAttribute('title')) {
        const m = cur.getAttribute('title').split(' - '); // "Artista - Canción"
        if (m.length >= 2) return `${m[0].trim()} — ${m.slice(1).join(' - ').trim()}`;
    }
    if (meta) {
        const song = (meta.querySelector('.playlist__song-name') || {}).textContent;
        const artist = (meta.querySelector('.playlist__artist-name') || {}).textContent;
        const t = formatTrack({ title: (song || '').trim(), artist: (artist || '').trim() });
        if (t) return t;
    }

    // Plan B: localizar el "En vivo" y subir hasta una fila con título y artista
    const live = Array.from(doc.querySelectorAll('body *')).find(el =>
        el.children.length === 0 && /^\s*en vivo\s*$/i.test(el.textContent));
    if (live) {
        let row = live.parentElement;
        for (let i = 0; i < 5 && row; i++, row = row.parentElement) {
            const lines = row.innerText !== undefined ? row.innerText : row.textContent;
            const parts = lines.split('\n').map(s => s.trim()).filter(s => s && !/^en vivo$/i.test(s));
            if (parts.length >= 2) return `${parts[1]} — ${parts[0]}`;
        }
    }
    return null;
}

let radioDebugInfo = '';
const SCRIPT_VERSION = 'v3';
const RADIO_DEBUG = /debug/.test(window.location.search); // abre la app con ?debug para ver el estado en pantalla

async function fetchRadioMetadata(stationName) {
    const st = EMISORA_STATIONS[normalizeStationName(stationName)];
    if (!st) { radioDebugInfo = 'emisora no configurada'; return null; }
    radioDebugInfo = '';

    // 1. API de instant.audio (la que actualiza la web en vivo)
    const apiText = await fetchViaProxies(`https://api.instant.audio/data/streams/${st.id}/${st.slug}`);
    if (apiText) {
        try {
            const r = formatTrack(findTrackInJson(JSON.parse(apiText)));
            if (r) return r;
            radioDebugInfo = 'API sin cancion';
        } catch (e) { radioDebugInfo = 'API no JSON'; }
    } else {
        radioDebugInfo = 'API sin respuesta';
    }

    // 2. Respaldo: la página HTML (puede estar en caché y mostrar una canción antigua)
    const html = await fetchViaProxies(`https://emisora.org.es/${st.slug}/`);
    if (html) {
        try {
            const r = findTrackInHtml(html);
            if (r) return r;
            radioDebugInfo += ' / HTML sin cancion';
        } catch (e) { radioDebugInfo += ' / HTML error'; }
    } else {
        radioDebugInfo += ' / HTML sin respuesta';
    }
    return null;
}

async function getRadioMetadata(stationName) {
    const key = normalizeStationName(stationName);
    const now = Date.now();
    if (radioMetaCache.key === key && (now - radioMetaCache.ts) < RADIO_META_TTL) {
        return radioMetaCache.text || null;
    }
    // Si ya hay una petición en curso para esta emisora, esperar a esa
    if (radioMetaInflight && radioMetaInflight.key === key) return radioMetaInflight.promise;

    const done = () => { if (radioMetaInflight && radioMetaInflight.promise === promise) radioMetaInflight = null; };
    const promise = fetchRadioMetadata(stationName).then(text => {
        radioMetaCache = { key: key, text: text || '', ts: Date.now() };
        done();
        return text;
    }, err => {
        radioDebugInfo = 'error: ' + (err && err.message);
        radioMetaCache = { key: key, text: '', ts: Date.now() };
        done();
        return null;
    });
    radioMetaInflight = { key: key, promise: promise };
    return promise;
}

// Para depurar desde la consola del navegador: await debugRadio('Radio 3')
window.debugRadio = async function (name) {
    const st = EMISORA_STATIONS[normalizeStationName(name)];
    if (!st) return console.log('Emisora no configurada');
    const api = await fetchViaProxies(`https://api.instant.audio/data/streams/${st.id}/${st.slug}`);
    console.log('API (primeros 3000 caracteres):', api ? api.slice(0, 3000) : 'sin respuesta');
    const html = await fetchViaProxies(`https://emisora.org.es/${st.slug}/`);
    if (html) {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const cur = doc.querySelector('.playlist__item--current');
        console.log('HTML: ' + html.length + ' bytes. Bloque actual:', cur ? cur.outerHTML.slice(0, 800) : 'no encontrado');
    } else {
        console.log('HTML: sin respuesta');
    }
    console.log('Resultado final:', await fetchRadioMetadata(name), '| estado:', radioDebugInfo);
};

// =========================================
// COMUNICACIÓN CON KODI
// =========================================
async function sendKodiCommand(method, params = {}, returnData = false) {
    if (!KODI_URL) return null;
    try {
        const response = await fetch(KODI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: method, params: params, id: 1 })
        });
        const data = await response.json();
        if (data.error) return null;
        if (returnData) return data.result;
    } catch (error) {}
    return null;
}

async function kodiRpc(method, params, id) {
    if (!KODI_URL) return {};
    const response = await fetch(KODI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: method, params: params, id: id })
    });
    return response.json();
}

// =========================================
// TÍTULO Y DESCRIPCIÓN
// =========================================
const mediaTitleEl = document.getElementById('media-title');
const mediaDescEl = document.getElementById('media-desc');
let epgCache = { key: '', desc: '', ts: 0 };
let activePlayerId = null;
let activePlayerType = null;
let guiFullscreen = false;

async function getEpgNow(channelId) {
    try {
        const data = await kodiRpc('PVR.GetBroadcasts', {
            channelid: channelId,
            properties: ['title', 'plot', 'plotoutline', 'isactive']
        }, 4);
        const list = (data.result && data.result.broadcasts) ? data.result.broadcasts : [];
        const current = list.find(b => b.isactive);
        if (current) {
            let epgTitle = current.title || '';
            let epgPlot = current.plot || current.plotoutline || '';
            if (epgTitle && epgPlot) return `${epgTitle} - ${epgPlot}`;
            return epgTitle || epgPlot;
        }
    } catch (e) {}
    return '';
}

function setMediaText(title, desc) {
    if (mediaTitleEl.textContent !== title) mediaTitleEl.textContent = title;
    if (mediaDescEl.textContent !== desc) mediaDescEl.textContent = desc;
    if (desc) { mediaDescEl.classList.remove('hidden'); } else { mediaDescEl.classList.add('hidden'); }
}

async function updateMediaTitle() {
    try {
        const dataPlayers = await kodiRpc('Player.GetActivePlayers', undefined, 2);

        if (dataPlayers.result && dataPlayers.result.length > 0) {
            const player = dataPlayers.result[0];
            const playerId = player.playerid;
            activePlayerId = playerId;
            activePlayerType = player.type;

            const dataItem = await kodiRpc('Player.GetItem', {
                playerid: playerId,
                properties: ['title', 'showtitle', 'plot', 'plotoutline', 'tagline', 'file']
            }, 3);

            if (dataItem.result && dataItem.result.item) {
                const item = dataItem.result.item;
                let title = '';
                let desc = '';

                if (item.type === 'channel') {
                    title = item.label || item.channelname || "Canal";
                    const epgTitle = item.title || '';
                    const epgPlot = item.plot || item.plotoutline || item.tagline || '';
                    if (epgTitle && epgPlot) desc = epgTitle + ' - ' + epgPlot;
                    else desc = epgTitle || epgPlot;
                } else {
                    title = item.title || item.label || "Reproduciendo";
                    if (item.showtitle) title = item.showtitle + " - " + title;
                    desc = item.plot || item.plotoutline || item.tagline || '';
                }

                title = cleanLabel(title);
                desc = cleanLabel(desc);

                // Evita parpadeo: mientras se refresca, se mantiene la última canción de la radio
                let shownDesc = desc;
                if (item.type === 'channel' && !desc && radioMetaCache.text &&
                    radioMetaCache.key === normalizeStationName(item.label || item.channelname || item.title || '')) {
                    shownDesc = cleanLabel(radioMetaCache.text);
                }
                if (RADIO_DEBUG && !shownDesc) {
                    shownDesc = '[' + SCRIPT_VERSION + ' tipo=' + item.type + (item.type === 'channel' ? ', consultando radio...' : '') + ']';
                }
                setMediaText(title, shownDesc);
                setActiveSection(item);

                // Si es canal y no tiene EPG, buscamos metadatos en la radio
                if (item.type === 'channel' && !desc) {
                    const key = item.id + '|' + title;
                    const stationLabel = item.label || item.channelname || item.title || '';
                    const showRadio = () => getRadioMetadata(stationLabel).then(radio => {
                        // Solo se aplica si seguimos en el mismo canal
                        if (mediaTitleEl.textContent !== title) return;
                        if (radio) setMediaText(title, cleanLabel(radio));
                        else if (RADIO_DEBUG) setMediaText(title, '[' + SCRIPT_VERSION + ' radio: ' + radioDebugInfo + ']');
                        else setMediaText(title, '');
                    }).catch(err => {
                        if (RADIO_DEBUG) setMediaText(title, '[' + SCRIPT_VERSION + ' error: ' + (err && err.message) + ']');
                    });
                    if (epgCache.key !== key || Date.now() - epgCache.ts > 60000) {
                        epgCache = { key: key, desc: '', ts: Date.now() };
                        getEpgNow(item.id).then(epgDesc => {
                            epgCache = { key: key, desc: epgDesc, ts: Date.now() };
                            if (epgDesc) setMediaText(title, cleanLabel(epgDesc));
                            else showRadio();
                        });
                    } else if (epgCache.desc) {
                        setMediaText(title, cleanLabel(epgCache.desc));
                    } else {
                        showRadio();
                    }
                }
            }
        } else {
            activePlayerId = null;
            activePlayerType = null;
            setMediaText("Kodi", "");
            setActiveSection(null);
        }
        updateButtonModes();
    } catch (error) {}
}
setInterval(updateMediaTitle, 2000);
updateMediaTitle();

// =========================================
// ESTADO DE REPRODUCCIÓN / PANTALLA
// =========================================
async function refreshPlayerId() {
    try {
        const data = await kodiRpc('Player.GetActivePlayers', undefined, 6);
        if (data.result && data.result.length > 0) {
            activePlayerId = data.result[0].playerid;
            activePlayerType = data.result[0].type;
        } else {
            activePlayerId = null;
            activePlayerType = null;
        }
    } catch (e) {}
}

async function refreshGuiState() {
    try {
        const data = await kodiRpc('GUI.GetProperties', { properties: ['fullscreen'] }, 5);
        if (data.result) guiFullscreen = !!data.result.fullscreen;
    } catch (e) {}
    updateButtonModes();
}

function updateButtonModes() {
    const okBtn = document.querySelector('.btn-ok');
    const fsBtn = document.querySelector('.btn-fs');
    const playMode = activePlayerId !== null && (guiFullscreen || activePlayerType === 'audio');
    if (okBtn) { if (playMode) { okBtn.classList.add('playmode'); } else { okBtn.classList.remove('playmode'); } }
    if (fsBtn) { if (guiFullscreen) { fsBtn.classList.add('is-fullscreen'); } else { fsBtn.classList.remove('is-fullscreen'); } }
}

function setActiveSection(item) {
    let section = '';
    if (item) {
        if (item.type === 'channel') section = 'btn-livetv';
        else if (item.file && item.file.indexOf('plugin://plugin.video.youtube') === 0) section = 'btn-youtube';
        else if (item.file) section = 'btn-local';
    }
    ['btn-livetv', 'btn-youtube', 'btn-local'].forEach(id => {
        const b = document.getElementById(id);
        if (!b) return;
        if (id === section) { b.classList.add('section-active'); } else { b.classList.remove('section-active'); }
    });
}

setInterval(refreshGuiState, 2000);
refreshGuiState();

// =========================================
// BOTONES DEL MANDO
// =========================================
async function goNext() {
    const pid = activePlayerId !== null ? activePlayerId : 1;
    const result = await sendKodiCommand('Player.GoTo', { playerid: pid, to: 'next' }, true);
    if (!result) sendKodiCommand('Input.ExecuteAction', { action: 'skipnext' });
}

document.querySelectorAll('button[data-action]').forEach(button => {
    if (button.dataset.action === 'Power') return;
    button.addEventListener('click', async () => {
        const action = button.dataset.action;
        let method = '';
        let params = {};

        if (action === 'Next') {
            await goNext();
            setTimeout(updateMediaTitle, 800);
            return;
        }

        switch (action) {
            case 'Up': method = 'Input.Up'; break;
            case 'Down': method = 'Input.Down'; break;
            case 'Left': method = 'Input.Left'; break;
            case 'Right': method = 'Input.Right'; break;
            case 'Select':
                await Promise.all([refreshPlayerId(), refreshGuiState()]);
                if (activePlayerId !== null && (guiFullscreen || activePlayerType === 'audio')) {
                    method = 'Player.PlayPause';
                    params = { playerid: activePlayerId };
                } else {
                    method = 'Input.Select';
                }
                break;
            case 'Back': method = 'Input.Back'; break;
            case 'Home': method = 'Input.Home'; break;
            case 'Info': method = 'Input.Info'; break;
            case 'Party': method = 'Player.Open'; params = { item: { partymode: 'music' } }; break;
            case 'Stop': method = 'Player.Stop'; params = { playerid: activePlayerId !== null ? activePlayerId : 1 }; break;
            case 'Fullscreen':
                await refreshPlayerId();
                if (activePlayerId === null) return;
                method = 'GUI.SetFullscreen';
                params = { fullscreen: 'toggle' };
                break;
            case 'VolumeUp': method = 'Application.SetVolume'; params = { volume: 'increment' }; break;
            case 'VolumeDown': method = 'Application.SetVolume'; params = { volume: 'decrement' }; break;
            case 'Mute': method = 'Application.SetMute'; params = { mute: 'toggle' }; break;
            default: return;
        }
        await sendKodiCommand(method, params);
        setTimeout(refreshGuiState, 500);
    });
});

// =========================================
// BOTÓN POWER (Configuración 0.8s, Click normal apaga)
// =========================================
const powerBtn = document.querySelector('button[data-action="Power"]');
const POWER_HOLD_MS = 800;
let powerTimer = null;
let powerHeld = false;
let powerLastTouch = 0;

function powerPressStart() {
    clearTimeout(powerTimer);
    powerTimer = setTimeout(() => {
        powerHeld = true;
        if (navigator.vibrate) navigator.vibrate(50);
        openSetup();
    }, POWER_HOLD_MS);
}

function powerPressEnd() {
    clearTimeout(powerTimer);
    if (powerHeld) setTimeout(() => { powerHeld = false; }, 500);
}

powerBtn.addEventListener('touchstart', () => { powerLastTouch = Date.now(); powerPressStart(); }, { passive: true });
powerBtn.addEventListener('touchend', () => { powerLastTouch = Date.now(); powerPressEnd(); });
powerBtn.addEventListener('touchcancel', powerPressEnd);
powerBtn.addEventListener('mousedown', () => { if (Date.now() - powerLastTouch > 800) powerPressStart(); });
powerBtn.addEventListener('mouseup', powerPressEnd);
powerBtn.addEventListener('mouseleave', powerPressEnd);
powerBtn.addEventListener('contextmenu', e => e.preventDefault());
powerBtn.addEventListener('click', () => {
    if (powerHeld) return;
    sendKodiCommand('System.Shutdown');
});

// =========================================
// TÍTULO KODI (Info de reproducción 0.5s)
// =========================================
const titleWrapper = document.getElementById('title-wrapper');
let titlePressTimer = null;

function titlePressStart() {
    clearTimeout(titlePressTimer);
    titlePressTimer = setTimeout(() => {
        if (navigator.vibrate) navigator.vibrate(50);
        sendKodiCommand('Input.ExecuteAction', { action: 'playerprocessinfo' });
    }, 500);
}

function titlePressEnd() {
    clearTimeout(titlePressTimer);
}

titleWrapper.addEventListener('touchstart', titlePressStart, { passive: true });
titleWrapper.addEventListener('touchend', titlePressEnd);
titleWrapper.addEventListener('touchmove', titlePressEnd);
titleWrapper.addEventListener('touchcancel', titlePressEnd);
titleWrapper.addEventListener('mousedown', titlePressStart);
titleWrapper.addEventListener('mouseup', titlePressEnd);
titleWrapper.addEventListener('mouseleave', titlePressEnd);

// =========================================
// LIVE TV (IPTV)
// =========================================
const tvOverlay = document.getElementById('tv-overlay');
const tvGroups = document.getElementById('tv-groups');
const tvChannels = document.getElementById('tv-channels');

document.getElementById('btn-livetv').addEventListener('click', () => {
    tvOverlay.classList.remove('hidden');
    loadChannelGroups();
});

document.getElementById('close-tv').addEventListener('click', () => {
    tvOverlay.classList.add('hidden');
});

async function loadChannelGroups() {
    tvGroups.innerHTML = '<span style="color:white;">Cargando grupos...</span>';
    tvChannels.innerHTML = '';
    const groups = await sendKodiCommand('PVR.GetChannelGroups', { channeltype: 'tv' }, true);

    if (groups && groups.channelgroups) {
        tvGroups.innerHTML = '';
        groups.channelgroups.forEach(group => {
            const btn = document.createElement('button');
            btn.className = 'group-btn';
            btn.innerText = cleanLabel(group.label);
            btn.onclick = () => {
                document.querySelectorAll('.group-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                loadChannels(group.channelgroupid);
            };
            tvGroups.appendChild(btn);
        });
        if (groups.channelgroups.length > 0) tvGroups.firstChild.click();
    } else {
        tvGroups.innerHTML = '<span style="color:white;">No hay grupos IPTV configurados.</span>';
    }
}

async function loadChannels(groupId) {
    tvChannels.innerHTML = '<span style="color:white;">Cargando canales...</span>';
    const channels = await sendKodiCommand('PVR.GetChannels', { channelgroupid: groupId, properties: ['thumbnail', 'icon'] }, true);

    if (channels && channels.channels) {
        tvChannels.innerHTML = '';
        channels.channels.forEach(channel => {
            const btn = document.createElement('button');
            btn.className = 'channel-btn';

            const rawImg = channel.icon || channel.thumbnail;
            const imgUrl = getKodiImageUrl(rawImg);
            let imgHtml = imgUrl ? `<img src="${imgUrl}" loading="lazy" onerror="this.style.display='none'">` : '';

            btn.innerHTML = `${imgHtml} <span>${cleanLabel(channel.label)}</span>`;
            btn.onclick = () => {
                sendKodiCommand('Player.Open', { item: { channelid: channel.channelid } });
                tvOverlay.classList.add('hidden');
            };
            tvChannels.appendChild(btn);
        });
    } else {
        tvChannels.innerHTML = '<span style="color:white;">No se encontraron canales.</span>';
    }
}

// =========================================
// YOUTUBE
// =========================================
const ytOverlay = document.getElementById('yt-overlay');
const ytItems = document.getElementById('yt-items');
const ytBack = document.getElementById('yt-back');
const ytTitle = document.getElementById('yt-title');
let ytHistory = [];

document.getElementById('btn-youtube').addEventListener('click', () => {
    ytOverlay.classList.remove('hidden');
    ytHistory = [];
    loadYoutube('plugin://plugin.video.youtube/', 'YouTube');
});

document.getElementById('close-yt').addEventListener('click', () => {
    ytOverlay.classList.add('hidden');
});

ytBack.addEventListener('click', () => {
    if (ytHistory.length > 1) {
        ytHistory.pop();
        const prev = ytHistory.pop();
        loadYoutube(prev.path, prev.title);
    }
});

async function loadYoutube(path, title) {
    ytTitle.innerText = cleanLabel(title);
    ytItems.innerHTML = '<span style="color:white;">Cargando...</span>';

    if (ytHistory.length === 0 || ytHistory[ytHistory.length - 1].path !== path) {
        ytHistory.push({ path: path, title: title });
    }

    if (ytHistory.length > 1) { ytBack.classList.remove('hidden'); } else { ytBack.classList.add('hidden'); }

    const result = await sendKodiCommand('Files.GetDirectory', {
        directory: path,
        media: 'video',
        properties: ['title', 'thumbnail']
    }, true);

    if (result && result.files) {
        ytItems.innerHTML = '';
        result.files.forEach(item => {
            const btn = document.createElement('button');
            btn.className = 'channel-btn';
            
            const imgUrl = getKodiImageUrl(item.thumbnail);
            let imgHtml = imgUrl ? `<img src="${imgUrl}" loading="lazy" onerror="this.style.display='none'">` : '';
            let cleanTitle = cleanLabel(item.label);
            btn.innerHTML = `${imgHtml} <span>${cleanTitle}</span>`;
            
            btn.onclick = () => {
                if (cleanTitle.toLowerCase().includes('nueva búsqueda') || cleanTitle.toLowerCase().includes('new search')) {
                    loadYoutube(item.file, item.label);
                    setTimeout(() => {
                        const hiddenInput = document.getElementById('hidden-search');
                        hiddenInput.value = '';
                        hiddenInput.focus();
                    }, 600);
                    return;
                }

                if (item.isFolder === false || item.filetype === 'file') {
                    sendKodiCommand('Player.Open', { item: { file: item.file } });
                    ytOverlay.classList.add('hidden');
                } else {
                    loadYoutube(item.file, item.label);
                }
            };
            ytItems.appendChild(btn);
        });
    } else {
        ytItems.innerHTML = '<span style="color:white;">No hay resultados o error al cargar.</span>';
    }
}

// =========================================
// TECLADO EN TIEMPO REAL (TABLET → TV)
// =========================================
const hiddenSearch = document.getElementById('hidden-search');

hiddenSearch.addEventListener('input', (e) => {
    sendKodiCommand('Input.SendText', { text: e.target.value, done: false });
});

hiddenSearch.addEventListener('blur', () => {
    setTimeout(() => {
        const doc = document;
        const isFs = doc.fullscreenElement || doc.mozFullScreenElement || doc.webkitFullscreenElement;
        if (!isFs) {
            toggleBrowserFullscreen();
        }
    }, 250);
});

hiddenSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const query = e.target.value;
        if (!query) return;

        sendKodiCommand('Input.SendText', { text: query, done: true });
        hiddenSearch.blur();

        setTimeout(() => {
            const searchPath = `plugin://plugin.video.youtube/search/?q=${encodeURIComponent(query)}`;
            loadYoutube(searchPath, `Resultados: ${query}`);
        }, 1500);
    }
});

// =========================================
// PELÍCULAS LOCALES
// =========================================
const localOverlay = document.getElementById('local-overlay');
const localItems = document.getElementById('local-items');
const localBack = document.getElementById('local-back');
const localTitle = document.getElementById('local-title');
let localHistory = [];

document.getElementById('btn-local').addEventListener('click', () => {
    localOverlay.classList.remove('hidden');
    localHistory = [];
    const path = getLocalPath();
    if (!path) {
        localItems.innerHTML = '<span style="color:white;">Configura la ruta de películas (mantén pulsado el botón de apagar 0.8s).</span>';
        return;
    }
    loadLocalFiles(path, 'Películas');
});

document.getElementById('close-local').addEventListener('click', () => {
    localOverlay.classList.add('hidden');
});

localBack.addEventListener('click', () => {
    if (localHistory.length > 1) {
        localHistory.pop();
        const prev = localHistory.pop();
        loadLocalFiles(prev.path, prev.title);
    }
});

async function loadLocalFiles(path, title) {
    localTitle.innerText = cleanLabel(title);
    localItems.innerHTML = '<span style="color:white;">Cargando...</span>';

    if (localHistory.length === 0 || localHistory[localHistory.length - 1].path !== path) {
        localHistory.push({ path: path, title: title });
    }
    if (localHistory.length > 1) { localBack.classList.remove('hidden'); } else { localBack.classList.add('hidden'); }

    const result = await sendKodiCommand('Files.GetDirectory', {
        directory: path,
        media: 'video',
        properties: ['title', 'thumbnail', 'art']
    }, true);

    if (!result || !result.files) {
        localItems.innerHTML = '<span style="color:white;">No se encontraron archivos o la ruta no es accesible.</span>';
        return;
    }

    localItems.innerHTML = '';
    result.files.forEach(item => {
        const btn = document.createElement('button');
        btn.className = 'channel-btn';

        const rawTitle = cleanLabel(item.label);
        const cleanTitle = rawTitle.replace(/\.[^/.]+$/, '');

        const fallbackUrl = generateFallbackImage(cleanTitle);
        btn.innerHTML = `<img src="${fallbackUrl}"> <span>${rawTitle}</span>`;

        if (item.isFolder === false || item.filetype === 'file') {
            const imgEl = btn.querySelector('img');

            const applyPoster = (url) => {
                if (!url) return;
                const probe = new Image();
                probe.onload = () => { imgEl.src = url; };
                probe.onerror = () => { };
                probe.src = url;
            };

// Prioridad: póster real de la biblioteca. Se descartan los fotogramas
// extraídos del vídeo (image://video@...), que no son portadas.
const art = item.art || {};
let rawThumb = art.poster || item.thumbnail || '';
if (/^image:\/\/video@/i.test(rawThumb)) rawThumb = '';
const kodiThumb = getKodiImageUrl(rawThumb);

            if (kodiThumb) {
                const probe = new Image();
                probe.onload = () => { imgEl.src = kodiThumb; };
                probe.onerror = () => { getMoviePoster(cleanTitle).then(applyPoster); };
                probe.src = kodiThumb;
            } else {
                getMoviePoster(cleanTitle).then(applyPoster);
            }
        }

        btn.onclick = () => {
            if (item.isFolder === true || item.filetype === 'directory') {
                loadLocalFiles(item.file, item.label);
            } else {
                sendKodiCommand('Player.Open', { item: { file: item.file } });
                localOverlay.classList.add('hidden');
            }
        };
        localItems.appendChild(btn);
    });
}

// =========================================
// PANTALLA COMPLETA AL TOCAR CUALQUIER ZONA VACÍA
// =========================================
let suppressNextClick = false;

function toggleBrowserFullscreen() {
    const doc = document;
    const el = document.documentElement;
    const isFs = doc.fullscreenElement || doc.mozFullScreenElement || doc.webkitFullscreenElement;
    if (!isFs) {
        if (el.requestFullscreen) el.requestFullscreen();
        else if (el.mozRequestFullScreen) el.mozRequestFullScreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } else {
        if (doc.exitFullscreen) doc.exitFullscreen();
        else if (doc.mozCancelFullScreen) doc.mozCancelFullScreen();
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
    }
}

document.addEventListener('click', (e) => {
    if (suppressNextClick) return;
    if (e.target.closest('.top-bar') || 
        e.target.closest('button') ||
        e.target.closest('input') ||
        e.target.closest('label') ||
        e.target.closest('#setup-overlay') ||
        e.target.closest('#tv-overlay') ||
        e.target.closest('#yt-overlay') ||
        e.target.closest('#local-overlay')) {
        return;
    }
    toggleBrowserFullscreen();
});

// =========================================
// CONFIGURACIÓN INICIAL / RE-APERTURA
// =========================================
const setupOverlay = document.getElementById('setup-overlay');
const setupIp = document.getElementById('setup-ip');
const setupPort = document.getElementById('setup-port');
const setupPath = document.getElementById('setup-path');
const setupCancel = document.getElementById('setup-cancel');
const setupSave = document.getElementById('setup-save');

function openSetup() {
    const cfg = KODI_CONFIG || defaultConfig();
    setupIp.value = cfg.IP || '';
    setupPort.value = cfg.PORT || '8080';
    setupPath.value = cfg.LOCAL_PATH || '';
    setupCancel.classList.toggle('hidden', !KODI_CONFIG);
    setupOverlay.classList.remove('hidden');
}

function closeSetup() {
    setupOverlay.classList.add('hidden');
}

setupSave.addEventListener('click', () => {
    const ip = setupIp.value.trim();
    const port = setupPort.value.trim() || '8080';
    const path = setupPath.value.trim();
    if (!ip) {
        alert('Introduce la IP o nombre de Kodi.');
        return;
    }
    persistConfig({ IP: ip, PORT: port, LOCAL_PATH: path });
    closeSetup();
    updateMediaTitle();
    refreshGuiState();
});

setupCancel.addEventListener('click', closeSetup);

if (!KODI_CONFIG) {
    openSetup();
}

// =========================================
// FORZAR PANTALLA COMPLETA AL CARGAR
// =========================================
window.addEventListener('load', () => {
    // Pequeño retraso de 100ms para asegurar que el DOM está listo
    setTimeout(() => {
        const doc = document;
        const el = document.documentElement;
        const isFs = doc.fullscreenElement || doc.mozFullScreenElement || doc.webkitFullscreenElement;
        
        if (!isFs) {
            if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
            else if (el.mozRequestFullScreen) el.mozRequestFullScreen();
            else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        }
    }, 100);
});