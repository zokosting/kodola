// --- CONFIGURACIÓN ---
const KODI_IP = '192.168.1.136';
const KODI_PORT = '8080';
const KODI_URL = `http://${KODI_IP}:${KODI_PORT}/jsonrpc`;
const KODI_IMG_URL = `http://${KODI_IP}:${KODI_PORT}/image/`;

function cleanLabel(text) {
    if (!text) return '';
    return text.replace(/\[.*?\]/g, '').trim();
}

function getKodiImageUrl(thumb) {
    if (!thumb) return '';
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

// --- FUNCIÓN: GENERAR IMAGEN VIRTUAL CUADRADA ---
function generateFallbackImage(text) {
    // Cortamos el texto si es muy largo para que no se salga del cuadro
    let shortText = text.length > 18 ? text.substring(0, 18) + '...' : text;
    
    // Generamos un SVG cuadrado (400x400) que encaja perfecto
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
        <rect width="400" height="400" fill="#2b2b36"/>
        <text x="50%" y="50%" fill="#55c7c2" font-size="32" font-family="sans-serif" text-anchor="middle" dominant-baseline="middle" font-weight="bold">${shortText}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// --- FUNCIÓN: BUSCAR PÓSTER REAL EN INTERNET (CON BYPASS DE CORS) ---
async function getMoviePoster(title) {
    // Limpiamos el título a lo bruto: quitamos extensión, años (1999), calidades [1080p], etc.
    let cleanTitle = title.replace(/\.[^/.]+$/, "") // Quita .mkv
                        .replace(/\(.*?\)/g, '')    // Quita (1999)
                        .replace(/\[.*?\]/g, '')    // Quita [1080p]
                        .replace(/(1080p|720p|4k|bluray|bdrip|dvdrip|hdtv|web-dl)/gi, '') // Quita palabras técnicas
                        .replace(/_/g, ' ')         // Quita guiones bajos
                        .trim();
    
    let cache = {};
    try {
        cache = JSON.parse(localStorage.getItem('kodi_movie_posters')) || {};
    } catch (e) {}

    if (cache[cleanTitle]) return cache[cleanTitle]; 

    try {
        // 1. Preparamos la URL de búsqueda de Apple
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=movie&limit=1`;
        
        // 2. Usamos un proxy público para evitar el bloqueo CORS de la tablet
        const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(itunesUrl)}`;
        
        let res = await fetch(proxyUrl);
        let data = await res.json();
        
        if (data.resultCount > 0 && data.results[0].artworkUrl100) {
            // 3. Obtenemos la imagen en alta resolución
            let imgUrl = data.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
            
            cache[cleanTitle] = imgUrl;
            localStorage.setItem('kodi_movie_posters', JSON.stringify(cache)); 
            return imgUrl;
        }
    } catch (e) {
        console.log("No se pudo conectar al proxy para: " + cleanTitle);
    }
    return null; // Si falla, se queda la imagen virtual
}

async function sendKodiCommand(method, params = {}, returnData = false) {
    try {
        const response = await fetch(KODI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: method, params: params, id: 1 })
        });
        const data = await response.json();
        if (data.error) return null;
        if (returnData) return data.result;
    } catch (error) {
        console.error('Error de red:', error);
    }
    return null;
}

// --- FUNCIÓN: MOSTRAR TÍTULO Y DESCRIPCIÓN ---
const mediaTitleEl = document.getElementById('media-title');
const mediaDescEl = document.getElementById('media-desc');
let epgCache = { key: '', desc: '', ts: 0 };
let activePlayerId = null;   // id del reproductor activo (null = nada reproduciéndose)
let guiFullscreen = false;   // true si Kodi está mostrando la reproducción a pantalla completa

async function kodiRpc(method, params, id) {
    const response = await fetch(KODI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: method, params: params, id: id })
    });
    return response.json();
}

// Descripción del programa que se emite ahora en un canal (guía EPG)
async function getEpgNow(channelId) {
    try {
        const data = await kodiRpc('PVR.GetBroadcasts', {
            channelid: channelId,
            properties: ['title', 'plot', 'plotoutline', 'isactive']
        }, 4);
        const list = (data.result && data.result.broadcasts) ? data.result.broadcasts : [];
        const current = list.find(b => b.isactive);
        if (current) return current.plot || current.plotoutline || '';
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
            const playerId = dataPlayers.result[0].playerid;
            activePlayerId = playerId;
            const dataItem = await kodiRpc('Player.GetItem', {
                playerid: playerId,
                properties: ['title', 'showtitle', 'plot', 'plotoutline', 'tagline', 'file']
            }, 3);

            if (dataItem.result && dataItem.result.item) {
                const item = dataItem.result.item;
                let title = item.title || item.label || "Reproduciendo";
                if (item.showtitle) title = item.showtitle + " - " + title;
                title = cleanLabel(title);

                // Descripción: la del propio elemento y, si es TV en directo sin ella, la de la guía EPG
                let desc = item.plot || item.plotoutline || item.tagline || '';
                if (!desc && item.type === 'channel' && item.id > 0) {
                    const key = item.id + '|' + title;
                    if (epgCache.key !== key || Date.now() - epgCache.ts > 60000) {
                        epgCache = { key: key, desc: await getEpgNow(item.id), ts: Date.now() };
                    }
                    desc = epgCache.desc;
                }
                setMediaText(title, cleanLabel(desc));
                setActiveSection(item);
            }
        } else {
            activePlayerId = null;
            setMediaText("Kodi", "");
            setActiveSection(null);
        }
        updateButtonModes();
    } catch (error) {}
}
setInterval(updateMediaTitle, 2000);
updateMediaTitle();

// --- ESTADO DE REPRODUCCIÓN / PANTALLA ---
async function refreshPlayerId() {
    try {
        const data = await kodiRpc('Player.GetActivePlayers', undefined, 6);
        activePlayerId = (data.result && data.result.length > 0) ? data.result[0].playerid : null;
    } catch (e) {}
}

async function refreshGuiState() {
    try {
        const data = await kodiRpc('GUI.GetProperties', { properties: ['fullscreen'] }, 5);
        if (data.result) guiFullscreen = !!data.result.fullscreen;
    } catch (e) {}
    updateButtonModes();
}

// OK pasa a mostrar Play/Pause cuando hay vídeo a pantalla completa;
// el botón de pantalla completa cambia de icono según el estado.
function updateButtonModes() {
    const okBtn = document.querySelector('.btn-ok');
    const fsBtn = document.querySelector('.btn-fs');
    const playMode = activePlayerId !== null && guiFullscreen;
    if (okBtn) { if (playMode) { okBtn.classList.add('playmode'); } else { okBtn.classList.remove('playmode'); } }
    if (fsBtn) { if (guiFullscreen) { fsBtn.classList.add('is-fullscreen'); } else { fsBtn.classList.remove('is-fullscreen'); } }
}
// Resalta la sección (Películas / TV / Vídeos) a la que pertenece lo que se está reproduciendo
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

// --- MANEJADOR DE BOTONES DEL MANDO ---
async function goNext() {
    const pid = activePlayerId !== null ? activePlayerId : 1;
    const result = await sendKodiCommand('Player.GoTo', { playerid: pid, to: 'next' }, true);
    if (!result) sendKodiCommand('Input.ExecuteAction', { action: 'skipnext' }); // p. ej. TV en directo
}

document.querySelectorAll('button[data-action]').forEach(button => {
    if (button.dataset.action === 'Power') return; // tiene su propio manejador (pulsación larga)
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
                // Vídeo a pantalla completa: OK = Play/Pause. En los menús: OK = Seleccionar.
                await Promise.all([refreshPlayerId(), refreshGuiState()]);
                if (activePlayerId !== null && guiFullscreen) {
                    method = 'Player.PlayPause';
                    params = { playerid: activePlayerId };
                } else {
                    method = 'Input.Select';
                }
                break;
            case 'Back': method = 'Input.Back'; break;
            case 'Home': method = 'Input.Home'; break;
            case 'Info': method = 'Input.Info'; break;
            case 'Party': method = 'Player.Open'; params = { item: { partymode: 'music' } }; break; // modo fiesta
            case 'Stop': method = 'Player.Stop'; params = { playerid: activePlayerId !== null ? activePlayerId : 1 }; break;
            case 'Fullscreen':
                // Alterna entre pantalla completa y vista previa (la reproducción continúa)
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
        setTimeout(refreshGuiState, 500); // actualiza iconos tras el cambio
    });
});

// --- BOTÓN DE APAGADO ---
// Pulsación corta: apagar Kodi · Mantenido más de 1 s: información del proceso de reproducción (códec)
const powerBtn = document.querySelector('button[data-action="Power"]');
const POWER_HOLD_MS = 1000;
let powerTimer = null;
let powerHeld = false;
let powerLastTouch = 0;

function powerPressStart() {
    clearTimeout(powerTimer);
    powerTimer = setTimeout(() => {
        powerHeld = true;
        if (navigator.vibrate) navigator.vibrate(50);
        sendKodiCommand('Input.ExecuteAction', { action: 'playerprocessinfo' });
    }, POWER_HOLD_MS);
}

function powerPressEnd() {
    clearTimeout(powerTimer);
    if (powerHeld) setTimeout(() => { powerHeld = false; }, 500); // evita que el "click" posterior apague
}

powerBtn.addEventListener('touchstart', () => { powerLastTouch = Date.now(); powerPressStart(); }, { passive: true });
powerBtn.addEventListener('touchend', () => { powerLastTouch = Date.now(); powerPressEnd(); });
powerBtn.addEventListener('touchcancel', powerPressEnd);
// Ratón (y eventos de ratón emulados tras un toque, que se ignoran)
powerBtn.addEventListener('mousedown', () => { if (Date.now() - powerLastTouch > 800) powerPressStart(); });
powerBtn.addEventListener('mouseup', powerPressEnd);
powerBtn.addEventListener('mouseleave', powerPressEnd);
powerBtn.addEventListener('contextmenu', e => e.preventDefault());
powerBtn.addEventListener('click', () => {
    if (powerHeld) return; // fue una pulsación larga
    sendKodiCommand('System.Shutdown');
});

// =========================================
// LÓGICA DE LIVE TV (IPTV)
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
// LÓGICA DE YOUTUBE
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

    if (ytHistory.length === 0 || ytHistory[ytHistory.length-1].path !== path) {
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
// LÓGICA DE TECLADO EN TIEMPO REAL (TABLET -> TV)
// =========================================
const hiddenSearch = document.getElementById('hidden-search');

hiddenSearch.addEventListener('input', (e) => {
    sendKodiCommand('Input.SendText', { text: e.target.value, done: false });
});

hiddenSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const query = e.target.value;
        if (!query) return;

        sendKodiCommand('Input.SendText', { text: query, done: true });
        hiddenSearch.blur(); 

        setTimeout(() => {
            sendKodiCommand('Input.Select');

            setTimeout(() => {
                if (ytHistory.length > 0) {
                    const currentPath = ytHistory[ytHistory.length - 1].path;
                    loadYoutube(currentPath, 'Resultados de búsqueda');
                }
            }, 1500);
            
        }, 1000);
    }
});

// =========================================
// LÓGICA DE ARCHIVOS LOCALES (PELÍCULAS)
// =========================================
const localOverlay = document.getElementById('local-overlay');
const localItems = document.getElementById('local-items');
const localBack = document.getElementById('local-back');
const localTitle = document.getElementById('local-title');
let localHistory = [];

const LOCAL_PATH = 'F:/Users/Usuario/Videos/'; 

document.getElementById('btn-local').addEventListener('click', () => {
    localOverlay.classList.remove('hidden');
    localHistory = [];
    loadLocalFiles(LOCAL_PATH, 'Películas');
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

    if (localHistory.length === 0 || localHistory[localHistory.length-1].path !== path) {
        localHistory.push({ path: path, title: title });
    }

    if (localHistory.length > 1) { localBack.classList.remove('hidden'); } else { localBack.classList.add('hidden'); }

    const result = await sendKodiCommand('Files.GetDirectory', {
        directory: path,
        media: 'video',
        properties: ['title', 'thumbnail']
    }, true);

    if (result && result.files) {
        localItems.innerHTML = '';
        result.files.forEach(item => {
            const btn = document.createElement('button');
            btn.className = 'channel-btn';
            
            let rawTitle = cleanLabel(item.label);
            let cleanTitle = rawTitle.replace(/\.[^/.]+$/, ""); 
            
            let fallbackUrl = generateFallbackImage(cleanTitle);
            
            // Nota: Quitamos el style="object-fit: contain;" y dejamos que el CSS lo ajuste
            btn.innerHTML = `<img src="${fallbackUrl}" loading="lazy"> <span>${rawTitle}</span>`;
            
            if (item.isFolder === false) {
                getMoviePoster(cleanTitle).then(realPosterUrl => {
                    if (realPosterUrl) {
                        let imgEl = btn.querySelector('img');
                        if (imgEl) imgEl.src = realPosterUrl; 
                    }
                });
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
    } else {
        localItems.innerHTML = '<span style="color:white;">No se encontraron archivos o la ruta no es accesible.</span>';
    }
}