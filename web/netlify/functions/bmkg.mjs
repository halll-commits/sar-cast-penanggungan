// Netlify Function (v2): Server-side live proxy for BMKG 7 Desa Trawas + BMKG Gempa Dirasakan
// Runs on Netlify CDN with 30-minute edge cache so the browser never hits CORS or 403 blocks.

const VILLAGES = [
  { name: 'Tamiajeng', adm4: '35.16.04.2004' },
  { name: 'Seloliman', adm4: '35.16.04.2013' },
  { name: 'Kedungudi', adm4: '35.16.04.2009' },
  { name: 'Penanggungan', adm4: '35.16.04.2008' },
  { name: 'Duyung', adm4: '35.16.04.2007' },
  { name: 'Ketapanrame', adm4: '35.16.04.2001' },
  { name: 'Trawas', adm4: '35.16.04.2002' },
];

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return +(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1);
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export default async function handler() {
  try {
    const [villageResults, quakeData] = await Promise.all([
      Promise.allSettled(
        VILLAGES.map(async (v) => {
          const json = await fetchJson(
            `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${v.adm4}`
          );
          const days = json?.data?.[0]?.cuaca || [];
          const slots = [];
          for (const dayArr of days) {
            for (const item of dayArr || []) {
              slots.push({
                datetime: item.local_datetime || '',
                temp_c: item.t != null ? Number(item.t) : null,
                humidity_pct: item.hu != null ? Number(item.hu) : null,
                weather_desc: item.weather_desc || 'Berawan',
                wind_speed_kmh: item.ws != null ? Number(item.ws) : null,
                wind_dir: item.wd || '-',
                cloud_pct: item.tcc != null ? Number(item.tcc) : null,
                vis_text: item.vs_text || '> 10 km',
              });
            }
          }
          return {
            name: v.name,
            adm4: v.adm4,
            latest: slots[0] || null,
            slots: slots.slice(0, 12),
          };
        })
      ),
      fetchJson('https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json').catch(() => null),
    ]);

    const bmkg_villages = {};
    for (const r of villageResults) {
      if (r.status === 'fulfilled' && r.value.slots.length > 0) {
        bmkg_villages[r.value.name] = {
          adm4: r.value.adm4,
          latest: r.value.latest,
          slots: r.value.slots,
        };
      }
    }

    const bmkg_felt_live = [];
    const gempaArr = quakeData?.Infogempa?.gempa || [];
    for (const g of gempaArr.slice(0, 15)) {
      const [latStr, lonStr] = String(g.Coordinates || '').split(',');
      const lat = parseFloat(latStr);
      const lon = parseFloat(lonStr);
      const distKm = Number.isFinite(lat) && Number.isFinite(lon)
        ? haversineKm(-7.6157, 112.6201, lat, lon)
        : 999;
      const wilayah = String(g.Wilayah || '');
      const isEastJava =
        distKm <= 300 || /jawa timur|jatim|malang|pasuruan|mojokerto|blitar|lumajang|pacitan|banyuwangi|surabaya|sidoarjo/i.test(wilayah);
      bmkg_felt_live.push({
        datetime_wib: `${g.Tanggal || ''} ${g.Jam || ''}`.trim(),
        magnitude: parseFloat(g.Magnitude) || 0,
        depth_km: parseFloat(String(g.Kedalaman || '').replace(/[^\d.]/g, '')) || 10,
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
        region: wilayah,
        felt_mmi: g.Dirasakan || '-',
        distance_km: distKm,
        is_east_java: isEastJava,
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        fetched_at: new Date().toISOString(),
        bmkg_villages,
        bmkg_felt_live,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=1800',
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: String(err?.message || err) }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }
}
