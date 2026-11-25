// --- CONFIGURACIÓN ---
const KODI_IP = '192.168.1.100'; // <--- ¡CÁMBIALO POR TU IP!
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

document.querySelectorAll('button').forEach(button => {
    button.addEventListener('click', () => {
        const action = button.dataset.action;
        let method = '';
        let params = {};

        switch (action) {
            // Navegación
            case 'Up':          method = 'Input.Up'; break;
            case 'Down':        method = 'Input.Down'; break;
            case 'Left':        method = 'Input.Left'; break;
            case 'Right':       method = 'Input.Right'; break;
            case 'Select':      method = 'Input.Select'; break; // Botón OK
            case 'Back':        method = 'Input.Back'; break;
            case 'Home':        method = 'Input.Home'; break;
            case 'Info':        method = 'Input.Info'; break;
            
            // Reproducción
            case 'PlayPause':   method = 'Player.PlayPause'; params = { playerid: 1 }; break;
            case 'Stop':        method = 'Player.Stop'; params = { playerid: 1 }; break;
            
            // Volumen
            case 'VolumeUp':    method = 'Application.SetVolume'; params = { volume: 'increment' }; break;
            case 'VolumeDown':  method = 'Application.SetVolume'; params = { volume: 'decrement' }; break;
            case 'Mute':        method = 'Application.SetMute'; params = { mute: 'toggle' }; break;
            
            // Sistema
            case 'Power':       method = 'System.Shutdown'; break;

            default: console.warn('Acción no reconocida:', action); return;
        }
        
        sendKodiCommand(method, params);
    });
});