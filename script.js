// Coordenadas por defecto
var LAT = 40.4168;
var LON = -3.7038;
var ZOKO_JSON_URL = 'https://zokosting.github.io/Zoko/random_url.json';

// Configuración de Kodi pulsando el botón ~1 segundo
var YATSE_PACKAGE = 'org.leetzone.android.yatsewidgetfree';
var KODI_STORAGE_KEY = 'kodiConfigWs';
var KODI_DEFAULT_WS_PORT = '9090';

// Tiempos del botón inteligente (ms)
var KODI_LAUNCH_PORT = '5000';       // puerto del servicio del PC que arranca Kodi
var KODI_CHECK_TIMEOUT = 1000;       // espera máx. a que el PC conteste algo en el 9090 (solo si no contesta nada)
var KODI_LAUNCH_TIMEOUT = 2000;      // espera máx. a la respuesta del lanzador (:5000)
var KODI_FLASH_MS = 3000;            // duración del borde degradado
var KODI_RELAUNCH_LOCK_MS = 5000;    // tras mandar la orden, no se repite durante este tiempo

// Estado interno
var kodiBusy = false;
var kodiLockUntil = 0;
var kodiFlashTimer = null;

function getLocationByIP() {
    var xhrGeo = new XMLHttpRequest();
    xhrGeo.open('GET', 'https://ipwho.is/', true);
    xhrGeo.onreadystatechange = function() {
        if (xhrGeo.readyState === 4) {
            if (xhrGeo.status === 200) {
                try {
                    var geoData = JSON.parse(xhrGeo.responseText);
                    if (geoData.success === true && geoData.latitude && geoData.longitude) {
                        LAT = geoData.latitude;
                        LON = geoData.longitude;
                        console.log("Ubicación detectada: " + (geoData.city || "Desconocida") + " (" + LAT + ", " + LON + ")");
                    } else {
                        console.warn("ipwho.is no pudo detectar la ubicación. Usando coordenadas por defecto.");
                    }
                } catch (e) { 
                    console.error("Error al procesar la ubicación con ipwho.is."); 
                }
            }
            fetchWeather(); 
        }
    };
    xhrGeo.send();
}

function fetchWeather() {
    var apiUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + 
                 '&current_weather=true&daily=temperature_2m_max,temperature_2m_min&hourly=apparent_temperature,precipitation_probability&timezone=auto';
    var xhr = new XMLHttpRequest();
    xhr.open('GET', apiUrl, true);
    xhr.onreadystatechange = function() {
        if (xhr.readyState === 4 && xhr.status === 200) {
            try {
                var data = JSON.parse(xhr.responseText);
                updateUI(data);
            } catch (e) { console.error("Error JSON", e); }
        }
    };
    xhr.send();
}

function syncKodiPanelWidth() {
    var weatherPanel = document.getElementById('weather-panel');
    var kodiPanel = document.getElementById('kodi-panel');
    if (weatherPanel && kodiPanel && weatherPanel.offsetWidth > 0) {
        kodiPanel.style.width = weatherPanel.offsetWidth + 'px';
    }
}

function updateUI(data) {
    var current = data.current_weather;
    var daily = data.daily;
    var hourly = data.hourly;

    var now = new Date();
    var timeString = now.getFullYear() + '-' + padZero(now.getMonth() + 1) + '-' + 
                     padZero(now.getDate()) + 'T' + padZero(now.getHours()) + ':00';
    var index = hourly.time.indexOf(timeString);
    if (index === -1) index = 0;

    var temp = Math.round(current.temperature);
    var apparent = Math.round(hourly.apparent_temperature[index]);
    var precipRaw = hourly.precipitation_probability ? hourly.precipitation_probability[index] : null;
    var precip = (precipRaw === null || precipRaw === undefined) ? '--' : Math.round(precipRaw);
    var minTemp = Math.round(daily.temperature_2m_min[0]);
    var maxTemp = Math.round(daily.temperature_2m_max[0]);
    var windSpeed = Math.round(current.windspeed);
    var windDegrees = current.winddirection;
    var windDir = getWindDirection(windDegrees);

    document.getElementById('temp').innerHTML = temp + '<span class="degree">°</span>';
    document.getElementById('apparent-temp').innerHTML = 'Sensación térm. <span class="apparent-val">' + apparent + '</span><span class="degree-small">°</span>';
    document.getElementById('details-row1').innerHTML = 'Precipitación <span class="value-highlight">' + precip + '%</span> • Baja <span class="value-highlight">' + minTemp + '°</span> - Alta <span class="value-highlight">' + maxTemp + '°</span>';
    document.getElementById('details-row2').innerHTML = 'Viento desde <span class="wind-highlight">' + windDir + '</span> de hasta <span class="wind-highlight">' + windSpeed + '</span> km/h';

    var code = current.weathercode;
    var isDay = current.is_day === 1;
    var svgIcon = '';
    
    // Icono de Sol (Códigos 0: despejado, 1: principalmente despejado)
    if (code === 0 || code === 1) {
        if (isDay) {
            svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
        } else {
            // Luna
            svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="rotate(10 12 12)"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></g></svg>';
        }
    } 
    // Icono de Sol/Luna tras nubes (Código 2)
    else if (code === 2) {
        if (isDay) {
            svgIcon = `<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <g transform="translate(5.5, 0.5) scale(0.75)">
                    <circle cx="12" cy="12" r="5"></circle>
                    <line x1="12" y1="1" x2="12" y2="3"></line>
                    <line x1="12" y1="21" x2="12" y2="23"></line>
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
                    <line x1="1" y1="12" x2="3" y2="12"></line>
                    <line x1="21" y1="12" x2="23" y2="12"></line>
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
                </g>   
                <path transform="translate(1.5, 6.0) scale(0.65, 0.65)" d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" fill="#000000" stroke="#000000" stroke-width="6"></path>
                <path transform="translate(1.5, 6.0) scale(0.65, 0.65)" d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" fill="none" stroke="#FFFFFF" stroke-width="2"></path>
            </svg>`;
        } else {
            // Luna tras nubes
            svgIcon = `<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(5.5, 0.5) scale(0.75)"><g transform="rotate(10 12 12)"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></g></g><path transform="translate(1.5, 6.0) scale(0.65, 0.65)" d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" fill="#000000" stroke="#000000" stroke-width="6"></path><path transform="translate(1.5, 6.0) scale(0.65, 0.65)" d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" fill="none" stroke="#FFFFFF" stroke-width="2"></path></svg>`;
        }
    }
    // Icono de Nube (Códigos 3, 45, 48)
    else if (code === 3 || (code >= 45 && code <= 48)) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(24, 0) scale(-1, 1)" d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>';
    } 
    // Icono de Lluvia (Códigos 51 a 67, 80 a 82)
    else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(24, 0) scale(-1, 1)"><path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9"></path><path d="M16 14v6"></path><path d="M8 14v6"></path><path d="M12 16v6"></path></g></svg>';
    } 
    // Icono de Nieve (Códigos 71 a 77)
    else if (code >= 71 && code <= 77) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="12" x2="22" y2="12"></line><line x1="12" y1="2" x2="12" y2="22"></line><path d="m20 16-4-4 4-4"></path><path d="m4 8 4 4-4 4"></path><path d="m16 4-4 4-4-4"></path><path d="m8 20 4-4 4 4"></path></svg>';
    } 
    // Icono de Tormenta (Códigos 95 a 99)
    else if (code >= 95 && code <= 99) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(24, 0) scale(-1, 1)"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"></path><polyline points="13 11 9 17 15 17 11 23"></polyline></g></svg>';
    } 
    // Por defecto (?) 
    else {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
    }
    
    document.getElementById('icon').innerHTML = svgIcon;
    syncKodiPanelWidth();
}

// ... (resto de funciones de Kodi y Zoko sin cambios) ...

function loadKodiConfig() {
    try {
        var raw = localStorage.getItem(KODI_STORAGE_KEY);
        if (!raw) return null;
        var cfg = JSON.parse(raw);
        if (cfg && cfg.ip) return cfg;
    } catch (e) {}
    return null;
}

function saveKodiConfig(cfg) {
    try {
        localStorage.setItem(KODI_STORAGE_KEY, JSON.stringify(cfg));
        return true;
    } catch (e) {
        return false;
    }
}

function clearKodiConfig() {
    try { localStorage.removeItem(KODI_STORAGE_KEY); } catch (e) {}
}

function sendKodiRpc(method, params) {
    var cfg = loadKodiConfig();
    if (!cfg) {
        openKodiSetup();
        return;
    }

    var address = cfg.ip + ':' + (cfg.port || KODI_DEFAULT_WS_PORT);
    var payload = JSON.stringify({
        jsonrpc: '2.0',
        method: method,
        params: params || {},
        id: 1
    });

    var ws;
    try {
        ws = new WebSocket('ws://' + address + '/jsonrpc');
    } catch (e) {
        console.error('Error al conectar con Kodi:', e);
        return;
    }

    var timer = setTimeout(function() {
        try { ws.close(); } catch (e) {}
    }, 4000);

    function done() {
        clearTimeout(timer);
        try { ws.close(); } catch (e) {}
    }

    ws.onopen = function() {
        ws.send(payload);
    };
    ws.onmessage = function(ev) {
        var msg;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.id !== 1) return; // ignorar notificaciones de Kodi
        if (msg.error) console.error('Kodi rechazó el comando:', msg.error.message);
        done();
    };
    ws.onerror = function() {
        console.error('No se pudo conectar con Kodi en ' + address);
        done();
    };
}

function toggleKodiMute() {
    sendKodiRpc('Application.SetMute', { mute: 'toggle' });
}

function sendKodiVolume(direction) {
    sendKodiRpc('Application.SetVolume', { volume: direction });
}

function openYatseApp() {
    if (window.fully && typeof window.fully.startApplication === 'function') {
        window.fully.startApplication(YATSE_PACKAGE);
        return;
    }
    var fallback = (location.protocol === 'http:' || location.protocol === 'https:')
        ? ';S.browser_fallback_url=' + encodeURIComponent(location.href) : '';
    window.location.href = 'intent://command/show/remote#Intent;scheme=yatse;package=' +
        YATSE_PACKAGE + fallback + ';end';
}

// ---------------------------------------------------------------------------
// Botón inteligente: estados visuales
//   'normal'    -> borde fino y flecha azul
//   'launching' -> borde grueso con degradado (arrancando Kodi en el PC)
//   'pc-off'    -> sin borde y flecha gris (el PC no contesta)
// Solo uno de los estados está activo a la vez.
// ---------------------------------------------------------------------------
function setKodiBtnState(state) {
    var btn = document.getElementById('btn-yatse-open-app');
    if (!btn) return;
    clearTimeout(kodiFlashTimer);
    btn.classList.remove('kodi-btn-flash');
    btn.classList.remove('kodi-btn-pc-off');
    if (state === 'launching') {
        btn.classList.add('kodi-btn-flash');
        kodiFlashTimer = setTimeout(function() {
            btn.classList.remove('kodi-btn-flash');
        }, KODI_FLASH_MS);
    } else if (state === 'pc-off') {
        btn.classList.add('kodi-btn-pc-off');
    }
}

// Comprueba si algo contesta en la URL del lanzador (puerto 5000).
// - Con fetch en modo 'no-cors' basta con que el servidor responda (aunque no envíe
//   cabeceras CORS) para dar el PC por encendido; solo falla si no hay conexión.
// - Sin fetch usa XHR (ahí un servidor sin CORS se vería como fallo).
// Llama exactamente a UNO de los dos callbacks.
function pingLauncher(url, timeoutMs, onAnswer, onNoAnswer) {
    var finished = false;
    var timer = setTimeout(function() {
        if (finished) return;
        finished = true;
        onNoAnswer();
    }, timeoutMs);

    function ok() {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        onAnswer();
    }
    function ko() {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        onNoAnswer();
    }

    if (window.fetch) {
        window.fetch(url, { mode: 'no-cors', cache: 'no-store' }).then(ok, ko);
    } else {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.onload = ok;
        xhr.onerror = ko;
        xhr.send();
    }
}

function checkKodiStatusAndOpen() {
    var cfg = loadKodiConfig();
    if (!cfg || !cfg.ip) {
        openKodiSetup();
        return;
    }
    if (kodiBusy) return; // ya hay una comprobación en curso
    kodiBusy = true;

    var address = cfg.ip + ':' + (cfg.port || KODI_DEFAULT_WS_PORT);
    var decided = false;
    var wsCheck = null;
    var timeoutId = null;

    // Se ejecuta UNA sola vez, con la primera señal que llegue.
    //   kodiIsOpen : el puerto 9090 aceptó la conexión
    //   pcAnswered : el PC contestó algo (aunque fuera rechazando la conexión)
    function decide(kodiIsOpen, pcAnswered) {
        if (decided) return;
        decided = true;
        clearTimeout(timeoutId);
        if (wsCheck) { try { wsCheck.close(); } catch (e) {} }

        if (kodiIsOpen) {
            kodiBusy = false;
            window.location.href = 'http://' + cfg.ip + ':8080/';
            // --- CÓDIGO ANTIGUO PARA ABRIR YATSE (COMENTADO POR SI SE QUIERE RESTAURAR) ---
            // openYatseApp();
        } else if (Date.now() < kodiLockUntil) {
            // Ya se mandó la orden de arranque hace poco: no se repite
            kodiBusy = false;
        } else {
            launchKodiOnPC(cfg.ip, pcAnswered);
        }
    }

    try {
        wsCheck = new WebSocket('ws://' + address + '/jsonrpc');
    } catch (e) {
        decide(false, false);
        return;
    }

    wsCheck.onopen = function() { decide(true, true); };
    // PC encendido y Kodi apagado: el PC rechaza la conexión al instante -> sin esperas
    wsCheck.onerror = function() { decide(false, true); };
    wsCheck.onclose = function() { decide(false, true); };
    // PC apagado (o firewall que descarta paquetes): no llega ninguna señal, solo queda el tiempo
    timeoutId = setTimeout(function() { decide(false, false); }, KODI_CHECK_TIMEOUT);
}

// pcAnswered = true  -> el PC ya contestó (rechazó el 9090): borde degradado inmediato
// pcAnswered = false -> no sabemos nada aún: el estado lo decide la respuesta del :5000
function launchKodiOnPC(ip, pcAnswered) {
    console.log('Kodi está apagado. Activando en el PC...');
    kodiLockUntil = Date.now() + KODI_RELAUNCH_LOCK_MS;

    if (location.protocol === 'https:') {
        // Desde https el navegador bloquea las peticiones http (contenido mixto): no se puede
        // saber si el PC contesta. Solo se manda la orden y se muestra el borde.
        setKodiBtnState('launching');
        try {
            var wsLaunch = new WebSocket('ws://' + ip + ':' + KODI_LAUNCH_PORT + '/');
            setTimeout(function() { try { wsLaunch.close(); } catch (e) {} }, 3000);
        } catch (e) {
            console.error('No se pudo lanzar Kodi en el PC:', e);
        }
        kodiBusy = false;
        return;
    }

    if (pcAnswered) setKodiBtnState('launching');

    pingLauncher('http://' + ip + ':' + KODI_LAUNCH_PORT + '/', KODI_LAUNCH_TIMEOUT,
        function() { // el lanzador contestó: el PC está encendido
            kodiBusy = false;
            if (!pcAnswered) setKodiBtnState('launching');
        },
        function() { // el lanzador no contesta: PC apagado, en el momento
            kodiBusy = false;
            kodiLockUntil = 0;
            setKodiBtnState('pc-off');
        }
    );
}

function closeKodiSetup() {
    var el = document.getElementById('kodi-setup');
    if (el && el.parentNode) el.parentNode.removeChild(el);
}

function openKodiSetup() {
    if (document.getElementById('kodi-setup')) return;
    var cfg = loadKodiConfig() || { ip: '', port: KODI_DEFAULT_WS_PORT };

    var overlay = document.createElement('div');
    overlay.id = 'kodi-setup';
    overlay.innerHTML =
        '<div class="setup-box">' +
            '<h2>Conexión con Kodi</h2>' +
            '<div class="setup-row">' +
                '<label class="setup-ip">IP<input id="kodi-cfg-ip" type="text" autocomplete="off" placeholder="192.168.1.xxx"></label>' +
                '<label class="setup-port">Puerto<input id="kodi-cfg-port" type="text" autocomplete="off"></label>' +
            '</div>' +
            '<div class="setup-buttons">' +
                '<button type="button" id="kodi-cfg-save">Guardar</button>' +
                '<button type="button" id="kodi-cfg-cancel">Cancelar</button>' +
                '<button type="button" id="kodi-cfg-clear">Borrar</button>' +
            '</div>' +
        '</div>';
    document.body.appendChild(overlay);

    document.getElementById('kodi-cfg-ip').value = cfg.ip || '';
    document.getElementById('kodi-cfg-port').value = cfg.port || KODI_DEFAULT_WS_PORT;

    document.getElementById('kodi-cfg-save').addEventListener('click', function() {
        var ip = document.getElementById('kodi-cfg-ip').value.trim();
        if (!ip) return;
        saveKodiConfig({
            ip: ip,
            port: document.getElementById('kodi-cfg-port').value.trim() || KODI_DEFAULT_WS_PORT
        });
        closeKodiSetup();
    });
    document.getElementById('kodi-cfg-cancel').addEventListener('click', closeKodiSetup);
    document.getElementById('kodi-cfg-clear').addEventListener('click', function() {
        clearKodiConfig();
        closeKodiSetup();
    });
}

function initKodiWidget() {
    var btnDown = document.getElementById('btn-kodi-vol-down');
    var btnMute = document.getElementById('btn-kodi-mute');
    var btnApp = document.getElementById('btn-yatse-open-app');
    var btnUp = document.getElementById('btn-kodi-vol-up');

    if (btnDown) {
        btnDown.addEventListener('click', function() {
            sendKodiVolume('decrement');
        });
    }
    if (btnMute) {
        btnMute.addEventListener('click', toggleKodiMute);
    }
    if (btnUp) {
        btnUp.addEventListener('click', function() {
            sendKodiVolume('increment');
        });
    }
    if (btnApp) {
        var pressTimer = null;
        var longPressed = false;
        function startPress() {
            longPressed = false;
            clearTimeout(pressTimer);
            pressTimer = setTimeout(function() {
                longPressed = true;
                openKodiSetup();
            }, 900);
        }
        function endPress() { clearTimeout(pressTimer); }

        btnApp.addEventListener('touchstart', startPress);
        btnApp.addEventListener('touchend', endPress);
        btnApp.addEventListener('touchmove', endPress);
        btnApp.addEventListener('touchcancel', endPress);
        btnApp.addEventListener('mousedown', startPress);
        btnApp.addEventListener('mouseup', endPress);
        btnApp.addEventListener('mouseleave', endPress);
        btnApp.addEventListener('contextmenu', function(e) { e.preventDefault(); });
        
        btnApp.addEventListener('click', function() {
            if (longPressed) { longPressed = false; return; }
            checkKodiStatusAndOpen();
        });
    }
}

function hideZokoPanel() {
    var panel = document.getElementById('zoko-panel');
    panel.innerHTML = '';
    panel.classList.remove('overflowing');
    panel.style.display = 'none';
}

function updateZokoFade() {
    var panel = document.getElementById('zoko-panel');
    if (!panel || panel.style.display === 'none') return;
    panel.classList.remove('overflowing');
    if (panel.scrollHeight > panel.clientHeight + 1) {
        panel.classList.add('overflowing');
    }
}

function isImageUrl(url) {
    return /\.(png|jpe?g|gif|webp|bmp|svg|avif)(\?.*)?$/i.test(url || '');
}

function extractPlainTextWithNewlines(node) {
    if (!node) return '';
    if (node.nodeType === 3) {
        return node.nodeValue.replace(/\u00a0/g, ' ');
    }
    if (node.nodeType !== 1) return '';

    var tag = node.tagName.toLowerCase();
    if (tag === 'img' || tag === 'script' || tag === 'style') {
        return '';
    }
    if (tag === 'br') {
        return '\n';
    }

    var text = '';
    for (var i = 0; i < node.childNodes.length; i++) {
        text += extractPlainTextWithNewlines(node.childNodes[i]);
    }

    if (tag === 'div' || tag === 'p' || tag === 'li' || tag === 'blockquote' || tag === 'section' || tag === 'article') {
        text += '\n';
    }
    return text;
}

function normalizePlainText(rawText) {
    return rawText
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function extractTargetUrl(jsonData) {
    if (!jsonData) return '';
    if (typeof jsonData === 'string') return jsonData.trim();
    if (jsonData.url) return String(jsonData.url).trim();
    if (jsonData.random_url) return String(jsonData.random_url).trim();
    if (Array.isArray(jsonData) && jsonData.length > 0) {
        return extractTargetUrl(jsonData[0]);
    }
    return '';
}

function fetchZokoNote() {
    var xhrJson = new XMLHttpRequest();
    xhrJson.open('GET', ZOKO_JSON_URL + '?t=' + Date.now(), true);
    xhrJson.onreadystatechange = function() {
        if (xhrJson.readyState === 4) {
            if (xhrJson.status !== 200) {
                hideZokoPanel();
                return;
            }
            var targetUrl = '';
            try {
                var parsedJson = JSON.parse(xhrJson.responseText);
                targetUrl = extractTargetUrl(parsedJson);
            } catch (e) {
                targetUrl = xhrJson.responseText.trim().replace(/^"+|"+$/g, '');
            }

            if (!targetUrl || isImageUrl(targetUrl)) {
                hideZokoPanel();
                return;
            }

            fetchZokoHtml(targetUrl);
        }
    };
    xhrJson.send();
}

function fetchZokoHtml(targetUrl) {
    var xhrHtml = new XMLHttpRequest();
    xhrHtml.open('GET', targetUrl, true);
    xhrHtml.onreadystatechange = function() {
        if (xhrHtml.readyState === 4) {
            if (xhrHtml.status !== 200) {
                hideZokoPanel();
                return;
            }

            var responseText = xhrHtml.responseText;
            var contentType = (xhrHtml.getResponseHeader('Content-Type') || '').toLowerCase();
            if (contentType.indexOf('image/') === 0) {
                hideZokoPanel();
                return;
            }

            var parser = new DOMParser();
            var doc = parser.parseFromString(responseText, 'text/html');
            var titleEl = doc.querySelector('title');
            var titleText = titleEl ? titleEl.textContent.replace(/\s+/g, ' ').trim() : '';

            var contentEl = doc.querySelector('content') || doc.body;
            if (!contentEl) {
                hideZokoPanel();
                return;
            }

            var hasImages = contentEl.querySelectorAll('img').length > 0;
            var bodyText = normalizePlainText(extractPlainTextWithNewlines(contentEl));

            if (!bodyText && hasImages) {
                hideZokoPanel();
                return;
            }

            if (!titleText && !bodyText) {
                hideZokoPanel();
                return;
            }

            var panel = document.getElementById('zoko-panel');
            var strongEl = document.createElement('strong');
            strongEl.textContent = titleText;

            panel.innerHTML = '';
            if (titleText) {
                panel.appendChild(strongEl);
            }
            if (bodyText) {
                panel.appendChild(document.createTextNode(bodyText));
            }
            panel.style.display = 'block';
            updateZokoFade();
        }
    };
    xhrHtml.send();
}

function updateDate() {
    var days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    var months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    var now = new Date();
    var formattedDate = days[now.getDay()] + ', ' + now.getDate() + ' de ' + months[now.getMonth()] + ' de ' + now.getFullYear();
    document.getElementById('date-display').textContent = formattedDate;
}

function padZero(num) { return num < 10 ? '0' + num : num; }
function getWindDirection(degrees) {
    var directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    return directions[Math.round(degrees / 45) % 8];
}

window.addEventListener('resize', updateZokoFade);
window.addEventListener('resize', syncKodiPanelWidth);

window.onload = function() {
    initKodiWidget();
    syncKodiPanelWidth();
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(syncKodiPanelWidth);
    }
    updateDate();
    getLocationByIP();
    fetchZokoNote();
    setInterval(updateDate, 60000);
    setInterval(fetchWeather, 900000);
    setInterval(fetchZokoNote, 900000);
};