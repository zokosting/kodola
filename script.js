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

// --- NUEVA FUNCIÓN: BUSCAR PÓSTER EN INTERNET ---
async function getMoviePoster(title) {
    // Limpiamos el nombre del archivo (quitamos .mkv, .mp4, etc.)
    let cleanTitle = title.replace(/\.[^/.]+$/, "").replace(/_/g, ' ').trim();
    
    // 1. Comprobar si la imagen ya está guardada en la memoria de la tablet
    let cache = {};
    try {
        cache = JSON.parse(localStorage.getItem('kodi_movie_posters')) || {};
    } catch (e) {}

    if (cache[cleanTitle]) {
        return cache[cleanTitle]; // ¡Carga instantánea!
    }

    // 2. Si no está en caché, buscar en iTunes (No requiere API Key)
    try {
        let res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=movie&limit=1`);
        let data = await res.json();
        
        if (data.resultCount > 0) {
            // iTunes devuelve imágenes de 100x100, las cambiamos a 600x600 para que se vean bien
            let imgUrl = data.results[0].artworkUrl100.replace('100x100bb.jpg', '600x600bb.jpg');
            cache[cleanTitle] = imgUrl;
            localStorage.setItem('kodi_movie_posters', JSON.stringify(cache)); // Guardamos en memoria
            return imgUrl;
        }
    } catch (e) {
        console.error("Error buscando póster en iTunes", e);
    }

    // 3. Si no se encuentra, generamos una imagen genérica con el título
    return `https://placehold.co/400x600/2b2b36/55c7c2?text=${encodeURIComponent(cleanTitle)}`;
}


async function sendKodiCommand(method, params = {}, returnData = false) {
    try {
        const response = await fetch(KODI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: method, params: params, id: 1 })
        });
        const data = await response.json();
        if (data.error) {
            console.error('Error de Kodi:', data.error);
            return null;
        }
        if (returnData) return data.result;
    } catch (error) {
        console.error('Error de red:', error);
    }
    return null;
}

// --- FUNCIÓN: MOSTRAR TÍTULO ---
async function updateMediaTitle() {
    try {
        const responsePlayers = await fetch(KODI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: 'Player.GetActivePlayers', id: 2 })
        });
        const dataPlayers = await responsePlayers.json();

        if (dataPlayers.result && dataPlayers.result.length > 0) {
            const playerId = dataPlayers.result[0].playerid;
            const responseItem = await fetch(KODI_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0', method: 'Player.GetItem',
                    params: { playerid: playerId, properties: ['title', 'showtitle'] }, id: 3
                })
            });
            const dataItem = await responseItem.json();
            if (dataItem.result && dataItem.result.item) {
                const item = dataItem.result.item;
                let title = item.title || item.label || "Reproduciendo";
                if (item.showtitle) title = item.showtitle + " - " + title;
                document.getElementById('media-title').innerText = cleanLabel(title);
            }
        } else {
            document.getElementById('media-title').innerText = "Kodi";
        }
    } catch (error) {}
}
setInterval(updateMediaTitle, 2000);
updateMediaTitle();

// --- MANEJADOR DE BOTONES DEL MANDO ---
document.querySelectorAll('button[data-action]').forEach(button => {
    button.addEventListener('click', () => {
        const action = button.dataset.action;
        let method = '';
        let params = {};
        switch (action) {
            case 'Up': method = 'Input.Up'; break;
            case 'Down': method = 'Input.Down'; break;
            case 'Left': method = 'Input.Left'; break;
            case 'Right': method = 'Input.Right'; break;
            case 'Select': method = 'Input.Select'; break; 
            case 'Back': method = 'Input.Back'; break;
            case 'Home': method = 'Input.Home'; break;
            case 'Info': method = 'Input.Info'; break;
            case 'Stop': method = 'Player.Stop'; params = { playerid: 1 }; break;
            case 'VolumeUp': method = 'Application.SetVolume'; params = { volume: 'increment' }; break;
            case 'VolumeDown': method = 'Application.SetVolume'; params = { volume: 'decrement' }; break;
            case 'Mute': method = 'Application.SetMute'; params = { mute: 'toggle' }; break;
            case 'Power': method = 'System.Shutdown'; break;
            default: return;
        }
        sendKodiCommand(method, params);
    });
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
                // DETECCIÓN DEL BOTÓN BUSCAR EN YOUTUBE
                if (cleanTitle.toLowerCase().includes('buscar') || cleanTitle.toLowerCase().includes('search')) {
                    // 1. Abrimos la carpeta en Kodi (teclado en la TV)
                    loadYoutube(item.file, item.label);
                    
                    // 2. Hacemos foco en el input invisible de la tablet (teclado en la tablet)
                    setTimeout(() => {
                        const hiddenInput = document.getElementById('hidden-search');
                        hiddenInput.value = ''; // Limpiamos por si había texto anterior
                        hiddenInput.focus();    // Fuerza la apertura del teclado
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

// Cada vez que escribes una letra en el teclado de la tablet...
hiddenSearch.addEventListener('input', (e) => {
    // Enviamos el texto actual a Kodi sin pulsar "Enter" aún
    sendKodiCommand('Input.SendText', { text: e.target.value, done: false });
});

// Si pulsas "Enter" (o "Buscar" en el teclado de la tablet)...
hiddenSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        // Enviamos el texto definitivo y le decimos a Kodi que procese la búsqueda
        sendKodiCommand('Input.SendText', { text: e.target.value, done: true });
        hiddenSearch.blur(); // Cierra el teclado de la tablet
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
            
            let cleanTitle = cleanLabel(item.label);
            
            // Ponemos la etiqueta <img> sin src para que se cargue de forma asíncrona
            btn.innerHTML = `<img src="" loading="lazy" style="object-fit: contain;"> <span>${cleanTitle}</span>`;
            
            // Buscamos la imagen de internet (esto no bloquea la interfaz)
            if (item.isFolder === false) {
                getMoviePoster(cleanTitle).then(url => {
                    let imgEl = btn.querySelector('img');
                    if (imgEl) imgEl.src = url;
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