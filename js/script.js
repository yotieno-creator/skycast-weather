/* SkyCast - weather app using Open-Meteo (no API key required) */
"use strict";

const API = {
  geo: "https://geocoding-api.open-meteo.com/v1/search",
  forecast: "https://api.open-meteo.com/v1/forecast",
  air: "https://air-quality-api.open-meteo.com/v1/air-quality",
};
const DEFAULT_PLACE = { name: "Nairobi", admin1: "Nairobi County", country: "Kenya", latitude: -1.2864, longitude: 36.8172 };
const $ = (id) => document.getElementById(id);

/* ---------- Storage (safe) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("skycast_" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("skycast_" + k, JSON.stringify(v)); } catch { /* ignore */ } },
};

const state = {
  place: null, units: store.get("units", "metric"), theme: store.get("theme", null),
  recent: store.get("recent", []), saved: store.get("saved", []),
  data: null, metric: "temp", sugg: [], active: -1, reqId: 0,
};

/* ---------- Weather codes: [label, day icon, night icon] ---------- */
const WMO = {
  0: ["Clear sky", "☀️", "🌙"], 1: ["Mainly clear", "🌤️", "🌙"], 2: ["Partly cloudy", "⛅", "☁️"], 3: ["Overcast", "☁️", "☁️"],
  45: ["Fog", "🌫️", "🌫️"], 48: ["Rime fog", "🌫️", "🌫️"],
  51: ["Light drizzle", "🌦️", "🌧️"], 53: ["Drizzle", "🌦️", "🌧️"], 55: ["Dense drizzle", "🌧️", "🌧️"],
  56: ["Freezing drizzle", "🌧️", "🌧️"], 57: ["Freezing drizzle", "🌧️", "🌧️"],
  61: ["Light rain", "🌦️", "🌧️"], 63: ["Rain", "🌧️", "🌧️"], 65: ["Heavy rain", "🌧️", "🌧️"],
  66: ["Freezing rain", "🌧️", "🌧️"], 67: ["Freezing rain", "🌧️", "🌧️"],
  71: ["Light snow", "🌨️", "🌨️"], 73: ["Snow", "❄️", "❄️"], 75: ["Heavy snow", "❄️", "❄️"], 77: ["Snow grains", "❄️", "❄️"],
  80: ["Light showers", "🌦️", "🌧️"], 81: ["Showers", "🌧️", "🌧️"], 82: ["Violent showers", "⛈️", "⛈️"],
  85: ["Snow showers", "🌨️", "🌨️"], 86: ["Heavy snow showers", "🌨️", "🌨️"],
  95: ["Thunderstorm", "⛈️", "⛈️"], 96: ["Thunderstorm with hail", "⛈️", "⛈️"], 99: ["Severe thunderstorm", "⛈️", "⛈️"],
};
const describe = (code, day = 1) => { const e = WMO[code] || ["Unknown", "❓", "❓"]; return { text: e[0], icon: day ? e[1] : e[2] }; };

/* ---------- Formatting ---------- */
const metric = () => state.units === "metric";
const U = () => metric() ? { t: "°C", w: "km/h", p: "mm", v: "km" } : { t: "°F", w: "mph", p: "in", v: "mi" };
const r = (n) => (n == null || Number.isNaN(n) ? "--" : Math.round(n));
const deg = (n) => `${r(n)}°`;
const h12 = (h) => `${h % 12 || 12} ${h >= 12 ? "PM" : "AM"}`;
const fmtHour = (iso) => h12(+iso.slice(11, 13));
const fmtTime = (iso) => `${h12(+iso.slice(11, 13)).replace(" ", ":" + iso.slice(14, 16) + " ")}`;
const utcDate = (iso) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fmtDate = (iso) => utcDate(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const dayName = (iso, i) => i === 0 ? "Today" : utcDate(iso).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
const compass = (d) => d == null ? "" : ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(d / 22.5) % 16];
const uvLabel = (u) => u == null ? "" : u < 3 ? "Low" : u < 6 ? "Moderate" : u < 8 ? "High" : u < 11 ? "Very high" : "Extreme";
const aqiLabel = (a) => a <= 50 ? "Good" : a <= 100 ? "Moderate" : a <= 150 ? "Unhealthy for sensitive groups" : a <= 200 ? "Unhealthy" : a <= 300 ? "Very unhealthy" : "Hazardous";
const label = (p) => [p.name, p.admin1, p.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ");
const keyOf = (p) => `${(+p.latitude).toFixed(2)},${(+p.longitude).toFixed(2)}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- View state ---------- */
function view(which) {
  $("loader").hidden = which !== "loader";
  $("error").hidden = which !== "error";
  $("content").hidden = which !== "content";
}
function fail(msg) { $("error-text").textContent = msg; view("error"); }

/* ---------- Theme & units ---------- */
function applyTheme() {
  const t = state.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = t;
  $("theme-btn").textContent = t === "dark" ? "☀️" : "🌙";
  if (state.data) skyBackground();
}
$("theme-btn").onclick = () => { state.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; store.set("theme", state.theme); applyTheme(); };
$("unit-btn").onclick = () => { state.units = metric() ? "imperial" : "metric"; store.set("units", state.units); $("unit-btn").textContent = U().t; if (state.place) loadWeather(state.place); };

/* ---------- Network ---------- */
async function getJSON(url) {
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/* ---------- Search ---------- */
let debounce;
const input = $("search-input"), list = $("suggestions");
input.addEventListener("input", () => {
  clearTimeout(debounce);
  const q = input.value.trim();
  if (q.length < 2) return hideSugg();
  debounce = setTimeout(async () => {
    try { state.sugg = (await getJSON(`${API.geo}?name=${encodeURIComponent(q)}&count=6&language=en&format=json`)).results || []; drawSugg(); }
    catch { hideSugg(); }
  }, 300);
});
function drawSugg() {
  list.innerHTML = ""; state.active = -1;
  if (!state.sugg.length) return hideSugg();
  state.sugg.forEach((p, i) => {
    const li = document.createElement("li"); li.setAttribute("role", "option");
    li.innerHTML = `<strong>${esc(p.name)}</strong><small>${esc([p.admin1, p.country].filter(Boolean).join(", "))}</small>`;
    li.onmousedown = (e) => { e.preventDefault(); pick(i); };
    list.appendChild(li);
  });
  list.hidden = false; input.setAttribute("aria-expanded", "true");
}
function hideSugg() { list.hidden = true; list.innerHTML = ""; state.sugg = []; input.setAttribute("aria-expanded", "false"); }
function pick(i) { const p = state.sugg[i]; if (!p) return; input.value = ""; hideSugg(); loadWeather(p); }
input.addEventListener("keydown", (e) => {
  const items = list.querySelectorAll("li"); if (!items.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); state.active = (state.active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items.forEach((li, i) => li.classList.toggle("active", i === state.active));
  } else if (e.key === "Enter" && state.active >= 0) { e.preventDefault(); pick(state.active); }
  else if (e.key === "Escape") hideSugg();
});
input.addEventListener("blur", () => setTimeout(hideSugg, 150));
$("search-form").addEventListener("submit", async (e) => {
  e.preventDefault(); clearTimeout(debounce);
  const q = input.value.trim(); if (!q) return;
  view("loader");
  try {
    const res = (await getJSON(`${API.geo}?name=${encodeURIComponent(q)}&count=1&language=en&format=json`)).results;
    if (!res?.length) return fail(`No place found for "${q}". Check the spelling or try a nearby city.`);
    input.value = ""; hideSugg(); loadWeather(res[0]);
  } catch { fail("The search failed. Check your connection and try again."); }
});

/* ---------- Geolocation ---------- */
function locate(silent) {
  if (!navigator.geolocation) return silent ? loadWeather(state.recent[0] || DEFAULT_PLACE) : fail("Your browser doesn't support location access. Search for a city instead.");
  view("loader");
  navigator.geolocation.getCurrentPosition(
    (pos) => loadWeather({ name: "My location", admin1: "", country: "", latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
    (err) => silent ? loadWeather(state.recent[0] || DEFAULT_PLACE)
      : fail(err.code === 1 ? "Location access was blocked. Allow it in your browser settings, or search for a city." : "We couldn't find your location. Search for a city instead."),
    { timeout: silent ? 6000 : 10000, maximumAge: 300000 });
}
$("locate-btn").onclick = () => locate(false);
$("retry-btn").onclick = () => loadWeather(state.place || DEFAULT_PLACE);

/* ---------- Saved & recent places ---------- */
const isSaved = (p) => state.saved.some((s) => keyOf(s) === keyOf(p));
function addRecent(p) {
  state.recent = [p, ...state.recent.filter((x) => keyOf(x) !== keyOf(p))].slice(0, 5);
  store.set("recent", state.recent);
}
function drawPlaces() {
  const nav = $("places"); nav.innerHTML = "";
  const all = [...state.saved, ...state.recent.filter((p) => !isSaved(p))];
  nav.hidden = !all.length;
  all.forEach((p) => {
    const b = document.createElement("button"); b.type = "button";
    b.className = "chip" + (isSaved(p) ? " saved" : "") + (state.place && keyOf(p) === keyOf(state.place) ? " active" : "");
    b.textContent = p.name; b.onclick = () => loadWeather(p); nav.appendChild(b);
  });
}
function drawFav() {
  const on = state.place && isSaved(state.place);
  const b = $("fav-btn"); b.textContent = on ? "★" : "☆"; b.setAttribute("aria-pressed", on);
  b.title = b.ariaLabel = on ? "Remove from saved places" : "Save this place";
  b.hidden = state.place?.name === "My location";
}
$("fav-btn").onclick = () => {
  const p = state.place;
  state.saved = isSaved(p) ? state.saved.filter((s) => keyOf(s) !== keyOf(p)) : [...state.saved, p].slice(-8);
  store.set("saved", state.saved); drawFav(); drawPlaces();
};

/* ---------- Load weather ---------- */
async function loadWeather(place) {
  const id = ++state.reqId;
  state.place = place; view("loader"); $("offline").hidden = true;
  const m = metric();
  const q = new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude, timezone: "auto", forecast_days: 7,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
    hourly: "temperature_2m,precipitation_probability,weather_code,is_day,visibility,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_sum,precipitation_probability_max",
    temperature_unit: m ? "celsius" : "fahrenheit", wind_speed_unit: m ? "kmh" : "mph", precipitation_unit: m ? "mm" : "inch",
  });
  const cacheKey = `cache_${keyOf(place)}_${state.units}`;
  try {
    const [weather, air] = await Promise.all([
      getJSON(`${API.forecast}?${q}`),
      getJSON(`${API.air}?latitude=${place.latitude}&longitude=${place.longitude}&current=us_aqi,pm2_5&timezone=auto`).catch(() => null),
    ]);
    if (id !== state.reqId) return; // a newer request superseded this one
    state.data = { weather, air }; store.set(cacheKey, { weather, air });
    if (place.name !== "My location") addRecent(place);
  } catch (err) {
    if (id !== state.reqId) return;
    const cached = store.get(cacheKey, null);
    if (!cached) return fail(err.name === "AbortError" ? "The weather service took too long to respond. Try again." : "We couldn't load the forecast. Check your connection and try again.");
    state.data = cached; $("offline").hidden = false;
  }
  render(); view("content"); drawPlaces(); drawFav();
}

/* ---------- Render ---------- */
function tip(c, d) {
  const rain = d.precipitation_probability_max[0] || 0, uv = d.uv_index_max[0] || 0, t = c.apparent_temperature;
  const hot = metric() ? t >= 30 : t >= 86, cold = metric() ? t <= 8 : t <= 46;
  if ([95, 96, 99].includes(c.weather_code)) return "Thunderstorms nearby. Stay indoors if you can.";
  if (rain >= 60) return "Rain is likely today. Take an umbrella.";
  if (uv >= 8) return "UV is very high today. Wear sunscreen and a hat.";
  if (hot) return "It's hot out there. Drink plenty of water.";
  if (cold) return "It's cold. Dress in warm layers.";
  if (rain >= 30) return "A shower is possible later. A light jacket may help.";
  return "Conditions look comfortable for being outside.";
}

function render() {
  const { weather: w, air } = state.data, u = U(), c = w.current, d = w.daily, h = w.hourly, p = state.place;
  const info = describe(c.weather_code, c.is_day);
  $("place-name").textContent = label(p) || "My location";
  $("place-date").textContent = `${fmtDate(c.time)}, local time ${fmtTime(c.time)}`;
  $("hero-icon").textContent = info.icon;
  $("hero-temp").textContent = `${r(c.temperature_2m)}${u.t}`;
  $("hero-desc").textContent = info.text;
  $("hero-feels").textContent = `Feels like ${r(c.apparent_temperature)}${u.t}`;
  $("hero-tip").textContent = tip(c, d);
  $("hero-high").textContent = deg(d.temperature_2m_max[0]); $("hero-low").textContent = deg(d.temperature_2m_min[0]);
  $("hero-sunrise").textContent = fmtTime(d.sunrise[0]); $("hero-sunset").textContent = fmtTime(d.sunset[0]);
  document.title = `${r(c.temperature_2m)}${u.t} in ${p.name} | SkyCast`;

  let idx = h.time.indexOf(c.time.slice(0, 13) + ":00"); if (idx < 0) idx = 0;
  state.idx = idx;

  $("st-humidity").textContent = `${r(c.relative_humidity_2m)}%`;
  $("st-humidity-note").textContent = c.relative_humidity_2m >= 70 ? "Humid" : c.relative_humidity_2m <= 30 ? "Dry" : "Comfortable";
  $("st-wind").textContent = `${r(c.wind_speed_10m)} ${u.w}`;
  $("st-wind-note").textContent = `From ${compass(c.wind_direction_10m)}, gusts ${r(c.wind_gusts_10m)} ${u.w}`;
  $("compass").firstElementChild.style.transform = `rotate(${(c.wind_direction_10m || 0) + 180}deg)`;
  $("st-pressure").textContent = `${r(c.pressure_msl)} hPa`;
  $("st-pressure-note").textContent = c.pressure_msl < 1009 ? "Low, unsettled" : c.pressure_msl > 1022 ? "High, settled" : "Normal";
  const uv = d.uv_index_max[0];
  $("st-uv").textContent = uv == null ? "--" : uv.toFixed(1); $("st-uv-note").textContent = `${uvLabel(uv)}, today's peak`;
  $("uv-bar").style.width = `${Math.min(100, ((uv || 0) / 12) * 100)}%`; $("uv-bar").style.setProperty("--full", "100%");
  const vm = h.visibility[idx];
  $("st-vis").textContent = vm == null ? "--" : (() => { const v = metric() ? vm / 1000 : vm / 1609.34; return `${v >= 10 ? Math.round(v) : v.toFixed(1)} ${u.v}`; })();
  $("st-cloud").textContent = `${r(c.cloud_cover)}%`;
  $("st-precip").textContent = `${c.precipitation ?? 0} ${u.p}`;
  $("st-precip-note").textContent = `Today ${d.precipitation_sum[0] ?? 0} ${u.p}, ${d.precipitation_probability_max[0] ?? 0}% chance`;
  const aqi = air?.current?.us_aqi;
  $("st-aqi").textContent = aqi == null ? "--" : Math.round(aqi);
  $("st-aqi-note").textContent = aqi == null ? "Not available for this place" : `${aqiLabel(aqi)}, PM2.5 ${r(air.current.pm2_5)} µg/m³`;
  $("aqi-bar").style.width = `${Math.min(100, ((aqi || 0) / 300) * 100)}%`;

  skyBackground(); drawChart(); drawHourly(); drawDaily();
}

/* ---------- Chart (inline SVG) ---------- */
function drawChart() {
  const h = state.data.weather.hourly, s = state.idx, n = Math.min(24, h.time.length - s), m = state.metric, u = U();
  const vals = [...Array(n)].map((_, i) => m === "temp" ? h.temperature_2m[s + i] : m === "rain" ? h.precipitation_probability[s + i] : h.wind_speed_10m[s + i]);
  const W = 800, H = 220, L = 20, R = 20, T = 30, B = 34;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (m !== "temp") lo = 0; if (m === "rain") hi = 100; if (hi === lo) hi = lo + 1;
  const x = (i) => L + (i * (W - L - R)) / Math.max(n - 1, 1), y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const pts = vals.map((v, i) => [x(i), y(v ?? lo)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const smooth = pts.map((p, i) => { if (!i) return `M${p[0]},${p[1]}`; const q = pts[i - 1], cx = (q[0] + p[0]) / 2; return `C${cx},${q[1]} ${cx},${p[1]} ${p[0]},${p[1]}`; }).join(" ");
  const unit = m === "temp" ? "°" : m === "rain" ? "%" : "";
  let out = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hourly ${m} for the next ${n} hours"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`;
  out += m === "rain"
    ? pts.map((p, i) => `<rect x="${p[0] - 9}" y="${p[1]}" width="18" height="${H - B - p[1]}" rx="4" fill="var(--accent)" opacity=".75"/>`).join("")
    : `<path d="${smooth} L${pts.at(-1)[0]},${H - B} L${pts[0][0]},${H - B}Z" fill="url(#g)"/><path d="${smooth}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>`;
  pts.forEach((p, i) => {
    if (i % 3 === 0) out += `<text x="${p[0]}" y="${H - 10}" text-anchor="middle">${i === 0 ? "Now" : fmtHour(h.time[s + i])}</text><text class="val" x="${p[0]}" y="${p[1] - 10}" text-anchor="middle">${r(vals[i])}${unit}</text><circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--accent)"/>`;
  });
  $("chart").innerHTML = out + "</svg>";
}
document.querySelectorAll(".seg-btn").forEach((b) => b.onclick = () => {
  state.metric = b.dataset.metric;
  document.querySelectorAll(".seg-btn").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); });
  drawChart();
});

function drawHourly() {
  const h = state.data.weather.hourly, s = state.idx, box = $("hourly"); box.innerHTML = "";
  for (let i = s; i < Math.min(s + 24, h.time.length); i++) {
    const info = describe(h.weather_code[i], h.is_day[i]), pop = h.precipitation_probability[i], el = document.createElement("div");
    el.className = "hour" + (i === s ? " now" : "");
    el.innerHTML = `<span class="t">${i === s ? "Now" : fmtHour(h.time[i])}</span><span class="i" title="${info.text}">${info.icon}</span><span class="v">${deg(h.temperature_2m[i])}</span><span class="p">${pop ? "💧" + pop + "%" : ""}</span>`;
    box.appendChild(el);
  }
}

function drawDaily() {
  const d = state.data.weather.daily, box = $("daily"); box.innerHTML = "";
  const min = Math.min(...d.temperature_2m_min), span = (Math.max(...d.temperature_2m_max) - min) || 1;
  d.time.forEach((t, i) => {
    const info = describe(d.weather_code[i]), lo = d.temperature_2m_min[i], hi = d.temperature_2m_max[i], pop = d.precipitation_probability_max[i];
    const li = document.createElement("li"); li.className = "day";
    li.innerHTML = `<span class="name">${dayName(t, i)}</span><span class="ic" title="${info.text}">${info.icon}</span><span class="desc">${info.text}</span><span class="lo">${deg(lo)}</span><span class="range-w"><div class="range"><i style="left:${((lo - min) / span) * 100}%;width:${Math.max(((hi - lo) / span) * 100, 4)}%"></i></div></span><span class="hi">${deg(hi)}</span><span class="rn">${pop ? "💧" + pop + "%" : ""}</span>`;
    box.appendChild(li);
  });
}

/* ---------- Sky-reactive background ---------- */
function skyBackground() {
  const root = document.documentElement, c = state.data.weather.current, code = c.weather_code;
  const set = (a, b) => { root.style.setProperty("--bg1", a); root.style.setProperty("--bg2", b); };
  if (root.dataset.theme === "dark") { root.style.removeProperty("--bg1"); root.style.removeProperty("--bg2"); return; }
  if (!c.is_day) set("#1b2f5e", "#3a5a9b");
  else if ([95, 96, 99].includes(code)) set("#4b5766", "#2d3640");
  else if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) set("#5c7a99", "#93adc8");
  else if ([71, 73, 75, 77, 85, 86].includes(code)) set("#a6c1ee", "#dbe7f8");
  else if ([45, 48, 3].includes(code)) set("#8e9eab", "#c7d1d8");
  else if (code === 2) set("#56a8f5", "#9ad0f5");
  else set("#4facfe", "#00c6fb");
}

/* ---------- Init ---------- */
addEventListener("online", () => { $("offline").hidden = true; if (state.place) loadWeather(state.place); });
$("unit-btn").textContent = U().t;
applyTheme(); drawPlaces(); locate(true);
