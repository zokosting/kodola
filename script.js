// --- CONFIGURACIÓN ---
const KODI_IP = '192.168.1.136';
const KODI_PORT = '8080';
const KODI_URL = `http://${KODI_IP}:${KODI_PORT}/jsonrpc`;
const KODI_IMG_URL = `http://${KODI_IP}:${KODI_PORT}/image/`;

// Modificada para poder devolver datos si lo necesitamos (returnData = true)
async function sendKodiCommand(method, params = {}, returnData = false) {
    try {
        const response = await fetch(KODI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                method: method,
                params: params,
                id: 1
            })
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
                    jsonrpc: '2.0',
                    method: 'Player.GetItem',
                    params: { playerid: playerId, properties: ['title', 'showtitle'] },
                    id: 3
                })
            });
            const dataItem = await responseItem.json();

            if (dataItem.result && dataItem.result.item) {
                const item = dataItem.result.item;
                let title = item.title || item.label || "Reproduciendo";
                if (item.showtitle) title = item.showtitle + " - " + title;
                document.getElementById('media-title').innerText = title;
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
            case 'Up':          method = 'Input.Up'; break;
            case 'Down':        method = 'Input.Down'; break;
            case 'Left':        method = 'Input.Left'; break;
            case 'Right':       method = 'Input.Right'; break;
            case 'Select':      method = 'Input.Select'; break; 
            case 'Back':        method = 'Input.Back'; break;
            case 'Home':        method = 'Input.Home'; break;
            case 'Stop':        method = 'Player.Stop'; params = { playerid: 1 }; break;
            case 'VolumeUp':    method = 'Application.SetVolume'; params = { volume: 'increment' }; break;
            case 'VolumeDown':  method = 'Application.SetVolume'; params = { volume: 'decrement' }; break;
            case 'Mute':        method = 'Application.SetMute'; params = { mute: 'toggle' }; break;
            case 'Power':       method = 'System.Shutdown'; break;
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
            btn.innerText = group.label;
            btn.onclick = () => {
                document.querySelectorAll('.group-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                loadChannels(group.channelgroupid);
            };
            tvGroups.appendChild(btn);
        });
        
        // Cargar el primer grupo por defecto
        if (groups.channelgroups.length > 0) {
            tvGroups.firstChild.click();
        }
    } else {
        tvGroups.innerHTML = '<span style="color:white;">No hay grupos IPTV configurados en Kodi.</span>';
    }
}

async function loadChannels(groupId) {
    tvChannels.innerHTML = '<span style="color:white;">Cargando canales...</span>';
    
    const channels = await sendKodiCommand('PVR.GetChannels', { 
        channelgroupid: groupId, 
        properties: ['thumbnail'] 
    }, true);
    
    if (channels && channels.channels) {
        tvChannels.innerHTML = '';
        channels.channels.forEach(channel => {
            const btn = document.createElement('button');
            btn.className = 'channel-btn';
            
            // Si el canal tiene logo, lo mostramos
            let imgHtml = '';
            if (channel.thumbnail) {
                imgHtml = `<img src="${KODI_IMG_URL}${encodeURIComponent(channel.thumbnail)}" alt="logo">`;
            }
            
            btn.innerHTML = `${imgHtml} <span>${channel.label}</span>`;
            
            // Al hacer clic, reproducimos el canal y cerramos la ventana
            btn.onclick = () => {
                sendKodiCommand('Player.Open', { item: { channelid: channel.channelid } });
                tvOverlay.classList.add('hidden');
            };
            
            tvChannels.appendChild(btn);
        });
    } else {
        tvChannels.innerHTML = '<span style="color:white;">No se encontraron canales en este grupo.</span>';
    }
}