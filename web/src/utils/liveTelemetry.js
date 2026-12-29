// Real-time client-side live data merger for SAR-Cast Penanggungan
// Fetches LIVE Open-Meteo 7-day hourly forecast, LIVE USGS earthquakes, and LIVE BMKG (via Netlify Function)
// every time a visitor opens the app so dates & conditions are NEVER frozen to an old build snapshot.

const PAWITRA_LAT = -7.6157;
const PAWITRA_LON = 112.6201;

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];

const WMO_DESC_ID = {
  0: 'Cerah',
  1: 'Cerah Berawan',
  2: 'Berawan Sebagian',
  3: 'Berawan Tebal',
  45: 'Berkabut',
  48: 'Kabut Tebal',
  51: 'Gerimis Ringan',
  53: 'Gerimis Sedang',
  55: 'Gerimis Lebat',
  61: 'Hujan Ringan',
  63: 'Hujan Sedang',
  65: 'Hujan Lebat',
  80: 'Hujan Lokal Ringan',
  81: 'Hujan Lokal Sedang',
  82: 'Hujan Lokal Lebat',
  95: 'Hujan Petir',
  96: 'Hujan Petir & Angin',
  99: 'Badai Petir Berat',
};

const VILLAGE_META = [
  { name: 'Tamiajeng', adm4: '35.16.04.2004', elev_m: 678 },
  { name: 'Seloliman', adm4: '35.16.04.2013', elev_m: 477 },
  { name: 'Kedungudi', adm4: '35.16.04.2009', elev_m: 529 },
  { name: 'Penanggungan', adm4: '35.16.04.2008', elev_m: 620 },
  { name: 'Duyung', adm4: '35.16.04.2007', elev_m: 640 },
  { name: 'Ketapanrame', adm4: '35.16.04.2001', elev_m: 720 },
  { name: 'Trawas', adm4: '35.16.04.2002', elev_m: 700 },
];

const ALTITUDE_CHECKPOINTS = [
  { name: 'Basecamp Tamiajeng', elev_m: 678, lat: -7.6447, lon: 112.6055, trail: 'Tamiajeng', signal: '4G Stabil', water: 'Tersedia' },
  { name: 'Basecamp Jolotundo', elev_m: 477, lat: -7.6083, lon: 112.5931, trail: 'Jolotundo', signal: '4G Stabil', water: 'Petirtaan / Warung' },
  { name: 'Pos 2 Tamiajeng', elev_m: 726, lat: -7.6338, lon: 112.6105, trail: 'Tamiajeng', signal: '4G Lemah', water: 'Warung Musiman' },
  { name: 'Pos 3 Tamiajeng', elev_m: 827, lat: -7.6298, lon: 112.6123, trail: 'Tamiajeng', signal: 'Terbatas', water: 'Tidak Ada' },
  { name: 'Pos 4 Tamiajeng', elev_m: 1075, lat: -7.6252, lon: 112.6159, trail: 'Tamiajeng', signal: 'Blind Spot', water: 'Tidak Ada' },
  { name: 'Puncak Bayangan', elev_m: 1237, lat: -7.6223, lon: 112.6174, trail: 'Tamiajeng', signal: '4G Terbuka', water: 'Tidak Ada (Area Camp)' },
  { name: 'Gunung Bekel', elev_m: 1268, lat: -7.6087, lon: 112.6078, trail: 'Jolotundo', signal: 'Terbuka', water: 'Tidak Ada' },
  { name: 'Puncak Pawitra', elev_m: 1653, lat: -7.6157, lon: 112.6201, trail: 'Puncak Utama', signal: '4G Terbuka', water: 'Tidak Ada (Terbuka Penuh)' },
];

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return round1(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function formatDayLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAY_NAMES_ID[dt.getUTCDay()]}, ${String(d).padStart(2, '0')} ${MONTH_NAMES_ID[m - 1]}`;
}

function getWibNowParts() {
  const now = new Date();
  const wib = new Date(now.getTime() + 7 * 3600 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wib.getUTCDate()).padStart(2, '0');
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    hour: wib.getUTCHours(),
    isoHour: `${y}-${m}-${d}T${hh}:00`,
    pretty: `${d} ${MONTH_NAMES_ID[wib.getUTCMonth()]} ${y} · ${hh}:${mm} WIB`,
  };
}

function scoreHourlyWindow(r) {
  const rainScore = Math.min(100, r.precipitation_mm * 14 + r.rain_prob_pct * 0.25);
  const windScore = Math.min(100, Math.max(0, (r.wind_gust_kmh - 18) * 2.5));
  const fogScore = r.visibility_m < 400 ? 90 : r.visibility_m < 1200 ? 60 : r.visibility_m < 3000 ? 25 : 0;
  const coldWetScore = r.summit_temp_c < 14 && r.humidity_pct >= 90 ? 75 : r.summit_temp_c < 16 && r.humidity_pct >= 90 ? 35 : 0;
  const heatUvScore = r.uv_index >= 7 ? Math.min(100, r.uv_index * 8.5) : 0;

  const score = round1(
    Math.min(
      100,
      0.34 * rainScore + 0.22 * windScore + 0.20 * fogScore + 0.12 * coldWetScore + 0.12 * heatUvScore
    )
  );
  const status = score >= 55 ? 'BAHAYA' : score >= 28 ? 'WASPADA' : 'IDEAL';
  return { score, status };
}

function buildAltitudeStations(currRec, gridElevM) {
  const baseTemp = currRec.temp_c;
  const baseRh = currRec.humidity_pct;
  const baseGust = currRec.wind_gust_kmh;
  const baseUv = currRec.uv_index;
  const baseVis = currRec.visibility_m;

  return ALTITUDE_CHECKPOINTS.map((cp) => {
    const tempC = baseTemp + ((gridElevM - cp.elev_m) / 100) * 0.65;
    const windFactor = 0.55 + 0.45 * (cp.elev_m / 1653);
    const gustKmh = baseGust * windFactor;
    const feelsLike = tempC < 20 ? tempC - 0.08 * Math.max(0, gustKmh - 10) : tempC;
    const uvAlt = Math.max(0, baseUv * (1 + 0.1 * ((cp.elev_m - gridElevM) / 1000)));
    return {
      ...cp,
      temp_c: round1(tempC),
      feels_like_c: round1(feelsLike),
      humidity_pct: Math.round(Math.min(100, Math.max(35, baseRh))),
      wind_gust_kmh: round1(gustKmh),
      uv_index: round1(uvAlt),
      visibility_m: Math.round(baseVis),
      hypothermia_risk:
        feelsLike < 13 && baseRh >= 85 ? 'Tinggi' : feelsLike < 16 ? 'Sedang' : 'Rendah',
    };
  });
}

function buildFallbackVillagesFromHourly(hourlyRecords, currIdx, gridElevM) {
  const out = {};
  const sliceSlots = [];
  for (let i = currIdx; i < Math.min(hourlyRecords.length, currIdx + 36); i += 3) {
    sliceSlots.push(hourlyRecords[i]);
  }
  for (const v of VILLAGE_META) {
    const slots = sliceSlots.map((h) => {
      const tVillage = round1(h.temp_c + ((gridElevM - v.elev_m) / 100) * 0.65);
      return {
        datetime: h.datetime.replace('T', ' '),
        temp_c: tVillage,
        humidity_pct: h.humidity_pct,
        weather_desc: WMO_DESC_ID[h.weather_code] || 'Berawan',
        wind_speed_kmh: round1(h.wind_speed_kmh * 0.75),
        wind_dir: 'B',
        cloud_pct: h.cloud_cover_pct,
        vis_text: h.visibility_m >= 10000 ? '> 10 km' : `${round1(h.visibility_m / 1000)} km`,
      };
    });
    out[v.name] = {
      adm4: v.adm4,
      latest: slots[0] || null,
      slots,
      source: 'Open-Meteo Live (Fallback BMKG)',
    };
  }
  return out;
}

export async function enrichWithLiveTelemetry(baseData) {
  const wibNow = getWibNowParts();
  const liveSources = [];

  const omUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${PAWITRA_LAT}&longitude=${PAWITRA_LON}` +
    `&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,precipitation_probability,` +
    `weather_code,cloud_cover,visibility,wind_speed_10m,wind_gusts_10m,uv_index,uv_index_clear_sky,soil_moisture_0_to_1cm` +
    `&timezone=Asia%2FJakarta&forecast_days=7`;

  const usgsStart = new Date(Date.now() - 365 * 86400 * 1000).toISOString().slice(0, 10);
  const usgsUrl =
    `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson` +
    `&latitude=${PAWITRA_LAT}&longitude=${PAWITRA_LON}&maxradiuskm=250&minmagnitude=3.5` +
    `&starttime=${usgsStart}&limit=120&orderby=time`;

  const [omRes, usgsRes, bmkgRes] = await Promise.allSettled([
    fetch(omUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Open-Meteo ${r.status}`)))),
    fetch(usgsUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`USGS ${r.status}`)))),
    fetch('/.netlify/functions/bmkg').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  let nextData = {
    ...baseData,
    meta: { ...baseData.meta },
    current_status: { ...baseData.current_status },
    earthquakes: { ...baseData.earthquakes },
  };

  let gridElevM = 1613;
  let currIdx = 0;

  // 1. Live Open-Meteo 7-day hourly forecast
  if (omRes.status === 'fulfilled' && omRes.value?.hourly?.time?.length) {
    const h = omRes.value.hourly;
    gridElevM = Number(omRes.value.elevation) || 1613;
    const summitOffset = ((gridElevM - 1653) / 100) * 0.65;

    const hourlyRecords = h.time.map((dtStr, i) => {
      const [datePart, timePart] = dtStr.split('T');
      const hour = parseInt(timePart.slice(0, 2), 10);
      const tempC = Number(h.temperature_2m?.[i] ?? 20);
      const summitTempC = round1(tempC + summitOffset);
      const rec = {
        datetime: dtStr,
        date: datePart,
        day_label: formatDayLabel(datePart),
        hour,
        temp_c: round1(tempC),
        summit_temp_c: summitTempC,
        feels_like_c: round1(Number(h.apparent_temperature?.[i] ?? tempC)),
        humidity_pct: Math.round(Number(h.relative_humidity_2m?.[i] ?? 80)),
        precipitation_mm: round2(Number(h.precipitation?.[i] ?? 0)),
        rain_prob_pct: Math.round(Number(h.precipitation_probability?.[i] ?? 0)),
        weather_code: Number(h.weather_code?.[i] ?? 3),
        cloud_cover_pct: Math.round(Number(h.cloud_cover?.[i] ?? 50)),
        visibility_m: Math.round(Number(h.visibility?.[i] ?? 10000)),
        wind_speed_kmh: round1(Number(h.wind_speed_10m?.[i] ?? 8)),
        wind_gust_kmh: round1(Number(h.wind_gusts_10m?.[i] ?? 15)),
        uv_index: round2(Number(h.uv_index?.[i] ?? 0)),
        uv_clear_sky: round2(Number(h.uv_index_clear_sky?.[i] ?? 0)),
        soil_moisture: +(Number(h.soil_moisture_0_to_1cm?.[i] ?? 0.3)).toFixed(3),
      };
      const { score, status } = scoreHourlyWindow(rec);
      rec.hazard_score = score;
      rec.window_status = status;
      return rec;
    });

    // Match exact current WIB hour inside today's forecast
    const foundIdx = hourlyRecords.findIndex((r) => r.datetime === wibNow.isoHour);
    currIdx = foundIdx >= 0 ? foundIdx : Math.min(wibNow.hour, hourlyRecords.length - 1);
    const currRec = hourlyRecords[currIdx];

    // Daily 7-day summary
    const byDate = new Map();
    for (const r of hourlyRecords) {
      if (!byDate.has(r.date)) byDate.set(r.date, []);
      byDate.get(r.date).push(r);
    }
    const daily7d = Array.from(byDate.entries()).map(([date, arr]) => ({
      date,
      day_label: arr[0].day_label,
      temp_min_c: round1(Math.min(...arr.map((x) => x.summit_temp_c))),
      temp_max_c: round1(Math.max(...arr.map((x) => x.summit_temp_c))),
      rain_sum_mm: round1(arr.reduce((s, x) => s + x.precipitation_mm, 0)),
      rain_prob_max: Math.max(...arr.map((x) => x.rain_prob_pct)),
      humidity_mean: Math.round(arr.reduce((s, x) => s + x.humidity_pct, 0) / arr.length),
      uv_max: round1(Math.max(...arr.map((x) => x.uv_index))),
      gust_max_kmh: round1(Math.max(...arr.map((x) => x.wind_gust_kmh))),
      vis_min_m: Math.min(...arr.map((x) => x.visibility_m)),
      soil_moisture_mean: +(arr.reduce((s, x) => s + x.soil_moisture, 0) / arr.length).toFixed(3),
      hazard_max: round1(Math.max(...arr.map((x) => x.hazard_score))),
      ideal_hours: arr.filter((x) => x.window_status === 'IDEAL').length,
    }));

    const next24Slice = hourlyRecords.slice(currIdx, currIdx + 24);
    const rain24h = round1(next24Slice.reduce((s, x) => s + x.precipitation_mm, 0));

    nextData.hourly_forecast_7d = hourlyRecords;
    nextData.daily_forecast_7d = daily7d;
    nextData.altitude_stations = buildAltitudeStations(currRec, gridElevM);
    nextData.current_status = {
      ...nextData.current_status,
      snapshot: currRec,
      rain_24h_mm: rain24h,
    };
    liveSources.push('Open-Meteo Live');
  }

  // 2. Live USGS Earthquakes (last 365 days within 250 km)
  let nearbyFeltAlert = false;
  if (usgsRes.status === 'fulfilled' && Array.isArray(usgsRes.value?.features)) {
    const nowMs = Date.now();
    const quakes = usgsRes.value.features.map((f) => {
      const [lon, lat, depth] = f.geometry.coordinates;
      const tMs = f.properties.time;
      const distKm = haversineKm(PAWITRA_LAT, PAWITRA_LON, lat, lon);
      const mag = round1(Number(f.properties.mag || 0));
      if (nowMs - tMs <= 72 * 3600 * 1000 && mag >= 4.0 && distKm <= 180) {
        nearbyFeltAlert = true;
      }
      return {
        id: f.id,
        date: new Date(tMs + 7 * 3600 * 1000).toISOString().slice(0, 10),
        magnitude: mag,
        depth_km: round1(Number(depth || 10)),
        lat: +lat.toFixed(4),
        lon: +lon.toFixed(4),
        distance_km: distKm,
        place: f.properties.place || 'Jawa Timur',
      };
    });
    if (quakes.length > 0) {
      nextData.earthquakes.usgs_historical = quakes;
      nextData.earthquakes.usgs_stats = {
        ...nextData.earthquakes.usgs_stats,
        within_100km: quakes.filter((q) => q.distance_km <= 100).length,
        mag_ge_5: quakes.filter((q) => q.magnitude >= 5.0).length,
        nearest_km: round1(Math.min(...quakes.map((q) => q.distance_km))),
      };
      liveSources.push('USGS Live');
    }
  }

  // 3. Live BMKG 7 Desa Trawas + Felt Earthquakes (via Netlify Function, fallback to Open-Meteo Live villages)
  if (
    bmkgRes.status === 'fulfilled' &&
    bmkgRes.value?.ok &&
    bmkgRes.value.bmkg_villages &&
    Object.keys(bmkgRes.value.bmkg_villages).length > 0
  ) {
    nextData.bmkg_villages = bmkgRes.value.bmkg_villages;
    if (Array.isArray(bmkgRes.value.bmkg_felt_live) && bmkgRes.value.bmkg_felt_live.length > 0) {
      nextData.earthquakes.bmkg_felt_live = bmkgRes.value.bmkg_felt_live;
      if (bmkgRes.value.bmkg_felt_live.some((e) => e.magnitude >= 4.0 && e.distance_km <= 180)) {
        nearbyFeltAlert = true;
      }
    }
    liveSources.push('BMKG Live');
  } else if (omRes.status === 'fulfilled' && nextData.hourly_forecast_7d?.length) {
    // Prevent stale Nov 2026 dates in BMKG card when running locally without Netlify Functions
    nextData.bmkg_villages = buildFallbackVillagesFromHourly(
      nextData.hourly_forecast_7d,
      currIdx,
      gridElevM
    );
  }

  // 4. Recompute live 4-pillar scores, composite risk index, and 3 elevation zones from live snapshot
  const snap = nextData.current_status.snapshot;
  const rain24h = nextData.current_status.rain_24h_mm ?? 0;
  const soilPct = (snap?.soil_moisture ?? 0.3) * 100;
  const compoundScore = round1(
    Math.min(
      100,
      (nearbyFeltAlert ? 48 : 14) + Math.min(35, soilPct * 0.72) + Math.min(20, rain24h * 0.5)
    )
  );

  const rainP = round1(Math.min(100, (snap?.precipitation_mm ?? 0) * 15 + (snap?.rain_prob_pct ?? 0) * 0.35));
  const humP = round1(Math.min(100, Math.max(0, ((snap?.humidity_pct ?? 75) - 65) * 2.4)));
  const sunP = round1(
    Math.min(100, (snap?.uv_index ?? 0) * 9.5 + Math.max(0, ((snap?.feels_like_c ?? 20) - 22) * 8))
  );
  const eqP = compoundScore;
  const overallRisk = round1(Math.min(100, 0.35 * rainP + 0.25 * humP + 0.20 * sunP + 0.20 * eqP));
  const riskLevel = overallRisk >= 65 ? 'SIAGA TINGGI' : overallRisk >= 38 ? 'WASPADA' : 'SIAGA RENDAH';

  nextData.current_status = {
    ...nextData.current_status,
    overall_risk_score: overallRisk,
    risk_level: riskLevel,
    nearby_felt_eq_alert: nearbyFeltAlert,
    compound_rockfall_score: compoundScore,
    pillar_scores: {
      cuaca: rainP,
      kelembapan: humP,
      matahari_uv: sunP,
      gempa_longsor: eqP,
    },
  };

  if (Array.isArray(nextData.elevation_zones) && snap) {
    nextData.elevation_zones = nextData.elevation_zones.map((z) => {
      if (z.zone_id === 'lower') {
        return {
          ...z,
          temp_est_c: round1(snap.temp_c + ((gridElevM - 650) / 100) * 0.65),
          risk_score: round1(Math.min(100, 0.55 * overallRisk + 8)),
        };
      }
      if (z.zone_id === 'middle') {
        return {
          ...z,
          temp_est_c: round1(snap.temp_c + ((gridElevM - 1050) / 100) * 0.65),
          risk_score: round1(Math.min(100, 0.85 * overallRisk + (rain24h > 15 ? 18 : 6))),
        };
      }
      return {
        ...z,
        temp_est_c: snap.summit_temp_c,
        risk_score: round1(Math.min(100, 1.12 * overallRisk + 8)),
      };
    });
  }

  if (liveSources.length > 0) {
    nextData.meta.is_live = true;
    nextData.meta.live_sources = liveSources;
    nextData.meta.generated_at = wibNow.pretty;
  }

  return nextData;
}
