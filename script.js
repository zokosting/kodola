// Coordenadas (Madrid por defecto)
var LAT = 40.4168;
var LON = -3.7038;

function getLocationByIP() {
    var xhrGeo = new XMLHttpRequest();
    xhrGeo.open('GET', 'https://ipapi.co/json/', true);
    xhrGeo.onreadystatechange = function() {
        if (xhrGeo.readyState === 4) {
            if (xhrGeo.status === 200) {
                try {
                    var geoData = JSON.parse(xhrGeo.responseText);
                    LAT = geoData.latitude;
                    LON = geoData.longitude;
                } catch (e) { console.error("Error ubicación."); }
            }
            fetchWeather(); 
        }
    };
    xhrGeo.send();
}

function fetchWeather() {
    var apiUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + 
                 '&current_weather=true&daily=temperature_2m_max,temperature_2m_min&hourly=apparent_temperature,relativehumidity_2m&timezone=auto';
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
    var humidity = hourly.relativehumidity_2m[index];
    var minTemp = Math.round(daily.temperature_2m_min[0]);
    var maxTemp = Math.round(daily.temperature_2m_max[0]);
    var windSpeed = Math.round(current.windspeed);
    var windDegrees = current.winddirection;
    var windDir = getWindDirection(windDegrees);

    document.getElementById('temp').innerHTML = temp + '<span class="degree">°</span>';
    document.getElementById('apparent-temp').innerHTML = 'Sensación t. <span class="apparent-val">' + apparent + '</span><span class="degree-small">°</span>';
    document.getElementById('details-row1').innerHTML = 'Humedad <span class="value-highlight">' + humidity + '%</span> • Bajo <span class="value-highlight">' + minTemp + '°</span> - Alto <span class="value-highlight">' + maxTemp + '°</span>';
    document.getElementById('details-row2').innerHTML = 'Viento desde <span class="wind-highlight">' + windDir + '</span> hasta <span class="wind-highlight">' + windSpeed + '</span> km/h';

    // --- NUEVO SISTEMA DE ICONOS SVG (Escalados al 175% -> 166px) ---
    var code = current.weathercode;
    var svgIcon = '';
    
    // Icono de Sol (Código 0)
    if (code === 0) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>';
    } 
    // Icono de Nube (Códigos 1,2,3,45,48)
    else if ((code >= 1 && code <= 3) || (code >= 45 && code <= 48)) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path transform="translate(24, 0) scale(-1, 1)" d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>';
    } 
    // Icono de Lluvia (Códigos 51 a 67, 80 a 82)
    else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.8A7 7 0 1 0 4 14.9"></path><path d="M16 14v6"></path><path d="M8 14v6"></path><path d="M12 16v6"></path></svg>';
    } 
    // Icono de Nieve (Códigos 71 a 77)
    else if (code >= 71 && code <= 77) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="12" x2="22" y2="12"></line><line x1="12" y1="2" x2="12" y2="22"></line><path d="m20 16-4-4 4-4"></path><path d="m4 8 4 4-4 4"></path><path d="m16 4-4 4-4-4"></path><path d="m8 20 4-4 4 4"></path></svg>';
    } 
    // Icono de Tormenta (Códigos 95 a 99)
    else if (code >= 95 && code <= 99) {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9"></path><polyline points="13 11 9 17 15 17 11 23"></polyline></svg>';
    } 
    // Por defecto (?) 
    else {
        svgIcon = '<svg width="166" height="166" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
    }
    
    document.getElementById('icon').innerHTML = svgIcon;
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

window.onload = function() {
    updateDate();
    getLocationByIP(); 
    setInterval(updateDate, 60000);
    setInterval(fetchWeather, 900000);
};