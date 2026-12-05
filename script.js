// Variables globales para las coordenadas
var LAT = 40.4168; // Por defecto (Madrid) por si falla el internet
var LON = -3.7038;

// 1. Función para detectar la ubicación por IP
function getLocationByIP() {
    var xhrGeo = new XMLHttpRequest();
    // Usamos ipapi.co, que es gratuito y no requiere clave
    xhrGeo.open('GET', 'https://ipapi.co/json/', true);

    xhrGeo.onreadystatechange = function() {
        if (xhrGeo.readyState === 4) {
            if (xhrGeo.status === 200) {
                try {
                    var geoData = JSON.parse(xhrGeo.responseText);
                    LAT = geoData.latitude;
                    LON = geoData.longitude;
                    console.log("Ubicación detectada: Lat " + LAT + ", Lon " + LON);
                } catch (e) {
                    console.error("Error al leer la ubicación, usando Madrid por defecto.");
                }
            } else {
                console.error("Error de red al buscar IP, usando Madrid por defecto.");
            }
            
            // Una vez tenemos las coordenadas, pedimos el clima por primera vez
            fetchWeather(); 
        }
    };
    xhrGeo.send();
}

// 2. Función para pedir el clima (usando las coordenadas actuales)
function fetchWeather() {
    var apiUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + 
                 '&current_weather=true&daily=temperature_2m_max,temperature_2m_min&hourly=apparent_temperature,relativehumidity_2m&timezone=auto';

    var xhr = new XMLHttpRequest();
    xhr.open('GET', apiUrl, true);

    xhr.onreadystatechange = function() {
        if (xhr.readyState === 4) {
            if (xhr.status === 200) {
                try {
                    var data = JSON.parse(xhr.responseText);
                    updateUI(data);
                } catch (e) {
                    console.error("Error al procesar los datos JSON", e);
                }
            } else {
                console.error("Error HTTP en la petición del clima: " + xhr.status);
            }
        }
    };
    xhr.send();
}

// 3. Función para pintar los datos en el HTML
function updateUI(data) {
    var current = data.current_weather;
    var daily = data.daily;
    var hourly = data.hourly;

    var now = new Date();
    var timeString = now.getFullYear() + '-' + 
                     padZero(now.getMonth() + 1) + '-' + 
                     padZero(now.getDate()) + 'T' + 
                     padZero(now.getHours()) + ':00';
    
    var index = hourly.time.indexOf(timeString);
    if (index === -1) index = 0;

    var temp = Math.round(current.temperature);
    var apparent = Math.round(hourly.apparent_temperature[index]);
    var humidity = hourly.relativehumidity_2m[index];
    var minTemp = Math.round(daily.temperature_2m_min[0]);
    var maxTemp = Math.round(daily.temperature_2m_max[0]);
    var windSpeed = Math.round(current.windspeed);
    var windDegrees = current.winddirection;
    var windDir = getWindDirection(windDegrees);

    document.getElementById('temp').innerHTML = temp + '<span class="degree">°</span>';
    
    document.getElementById('apparent-temp').innerHTML = 
        'Sen. térmica <span class="apparent-val">' + apparent + '</span><span class="degree-small">°</span>';
    
    document.getElementById('details-row1').innerHTML = 
        'Humedad <span class="value-highlight">' + humidity + '%</span> • ' +
        'Bajo <span class="value-highlight">' + minTemp + '°</span> - ' +
        'Alto <span class="value-highlight">' + maxTemp + '°</span>';
    
    document.getElementById('details-row2').innerHTML = 
        'Viento desde <span class="value-highlight">' + windDir + '</span> ' +
        'hasta <span class="value-highlight">' + windSpeed + '</span> km/h';

    var code = current.weathercode;
    var icon = '?';
    if (code === 0) { icon = '☀'; }
    else if (code >= 1 && code <= 3) { icon = '☁'; }
    else if (code >= 45 && code <= 48) { icon = '≡'; }
    else if (code >= 51 && code <= 67) { icon = '☂'; }
    else if (code >= 71 && code <= 77) { icon = '❄'; }
    else if (code >= 80 && code <= 82) { icon = '☂'; }
    else if (code >= 95 && code <= 99) { icon = '⚡'; }
    
    document.getElementById('icon').innerHTML = icon;
}

function padZero(num) {
    return num < 10 ? '0' + num : num;
}

function getWindDirection(degrees) {
    var directions = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    var index = Math.round(degrees / 45) % 8;
    return directions[index];
}

// 4. Inicialización
window.onload = function() {
    // 1º Detectamos la IP y pedimos el clima por primera vez
    getLocationByIP(); 
    
    // 2º Cada 15 minutos pedimos el clima de nuevo (sin volver a preguntar la IP)
    setInterval(fetchWeather, 900000);
};