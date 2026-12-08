# SkyCast Weather

A responsive weather app built with plain HTML, CSS and JavaScript. It uses the free Open-Meteo APIs, so no API key is needed.

## Run it
1. Unzip the folder.
2. Open `index.html` in a browser. For location access, serve the folder instead: `python -m http.server 8000`, then visit http://localhost:8000.

## Features
- City search with suggestions and keyboard navigation
- Current location, saved places and recent searches
- Current conditions, practical tip, sunrise and sunset
- 24-hour chart (temperature, rain chance, wind) and hourly strip
- 7-day forecast, UV index, air quality, wind compass
- °C/°F units, light/dark theme, offline fallback to the last forecast
- Skeleton loading, error handling, accessible and responsive

## Structure
```
skycast-weather/
  index.html
  css/style.css
  js/script.js
  README.md
```
Weather data by Open-Meteo.com (CC BY 4.0), free for non-commercial use.
