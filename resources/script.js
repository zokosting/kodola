// --- CONFIGURACIÓN ---
const KODI_IP = '192.168.1.136';
const KODI_PORT = '8080';
const KODI_URL = `http://${KODI_IP}:${KODI_PORT}/jsonrpc`;

async function sendKodiCommand(method, params = {}) {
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
        if (data.error) console.error('Error de Kodi:', data.error);
    } catch (error) {
        console.error('Error de red:', error);
    }
}

// --- NUEVA FUNCIÓN: MOSTRAR TÍTULO ---
async function updateMediaTitle() {
    try {
        // 1. Preguntar a Kodi si hay algo reproduciéndose
        const responsePlayers = await fetch(KODI_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                method: 'Player.GetActivePlayers',
                id: 2
            })
        });
        const dataPlayers = await responsePlayers.json();

        if (dataPlayers.result && dataPlayers.result.length > 0) {
            const playerId = dataPlayers.result[0].playerid;
            
            // 2. Si hay algo, pedir el título (o nombre de la radio/canción)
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
                if (item.showtitle) {
                    title = item.showtitle + " - " + title;
                }
                document.getElementById('media-title').innerText = title;
            }
        } else {
            // Si no hay nada, mostrar "Kodi" por defecto
            document.getElementById('media-title').innerText = "Kodi";
        }
    } catch (error) {
        // Si Kodi está apagado o hay error de red, no hacemos nada para no ensuciar la consola
    }
}

// Actualizar cada 2 segundos y al cargar la página
setInterval(updateMediaTitle, 2000);
updateMediaTitle();

// --- MANEJADOR DE BOTONES ---
document.querySelectorAll('button').forEach(button => {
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
            case 'Info':        method = 'Input.Info'; break;
            
            case 'Stop':        method = 'Player.Stop'; params = { playerid: 1 }; break;
            
            case 'VolumeUp':    method = 'Application.SetVolume'; params = { volume: 'increment' }; break;
            case 'VolumeDown':  method = 'Application.SetVolume'; params = { volume: 'decrement' }; break;
            case 'Mute':        method = 'Application.SetMute'; params = { mute: 'toggle' }; break;
            
            case 'Power':       method = 'System.Shutdown'; break;

            default: console.warn('Acción no reconocida:', action); return;
        }
        
        sendKodiCommand(method, params);
    });
});