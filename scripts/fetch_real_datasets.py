"""
Fetch & Verify Real Datasets for SAR-Cast Gunung Penanggungan
Sources (100% real public APIs):
1. Open-Meteo Historical Weather Archive API (ERA5, 2021-01-01 to present)
2. Open-Meteo Live 7-Day Hourly Forecast API (incl. real UV, visibility, wind gusts, soil moisture)
3. BMKG Live Weather JSON API (Kec. Trawas villages: Tamiajeng, Seloliman, Kedungudi, Duyung)
4. BMKG Live Felt Earthquakes JSON + USGS Historical East Java Earthquakes (2021-present)
5. OpenStreetMap Overpass API (real trails, peaks, candi/POIs around Gunung Penanggungan) + Open-Meteo Elevation API
6. Google Trends (pytrends) updated to latest week + Indonesia holidays
7. Verified Real Historical Incidents (strictly from verified news/BPBD reports, enriched with real historical weather)
"""

import os
import json
import math
import time
import random
from datetime import date, timedelta

import requests
import pandas as pd
import numpy as np
import holidays

OUT_DIR = os.path.join("data", "real")
os.makedirs(OUT_DIR, exist_ok=True)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}

# Coordinates of Puncak Pawitra (Gunung Penanggungan, 1653 mdpl)
LAT_PEAK = -7.6150
LON_PEAK = 112.6200
ELEV_PEAK = 1653.0


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def fetch_open_meteo_historical():
    print("[1/7] Fetching Open-Meteo Historical Daily Weather (2021-01-01 to yesterday)...")
    end_date = (date.today() - timedelta(days=2)).isoformat()
    url = "https://archive-api.open-meteo.com/v1/archive"
    params = {
        "latitude": LAT_PEAK,
        "longitude": LON_PEAK,
        "start_date": "2021-01-01",
        "end_date": end_date,
        "daily": ",".join([
            "weather_code",
            "temperature_2m_max",
            "temperature_2m_min",
            "temperature_2m_mean",
            "apparent_temperature_max",
            "apparent_temperature_min",
            "relative_humidity_2m_mean",
            "relative_humidity_2m_max",
            "precipitation_sum",
            "rain_sum",
            "precipitation_hours",
            "wind_speed_10m_max",
            "wind_gusts_10m_max",
            "shortwave_radiation_sum",
            "sunshine_duration",
        ]),
        "timezone": "Asia/Jakarta",
    }
    r = requests.get(url, params=params, headers=HEADERS, timeout=30)
    r.raise_for_status()
    js = r.json()
    grid_elev = float(js.get("elevation", 1000.0))
    daily = pd.DataFrame(js["daily"])
    daily.rename(columns={"time": "date"}, inplace=True)
    daily["grid_elevation_m"] = grid_elev

    # Standard environmental lapse rate (-0.65 C per 100m) from ERA5 grid elevation to Puncak Pawitra (1653m)
    lapse_delta = ((ELEV_PEAK - grid_elev) / 100.0) * 0.65
    daily["summit_temp_min_est_c"] = (daily["temperature_2m_min"] - lapse_delta).round(2)
    daily["summit_temp_max_est_c"] = (daily["temperature_2m_max"] - lapse_delta).round(2)
    daily["sunshine_hours"] = (daily["sunshine_duration"].fillna(0) / 3600.0).round(2)

    # Consecutive dry days (precipitation_sum < 1.0 mm) as fire-risk dryness proxy
    dry_streak = []
    streak = 0
    for p in daily["precipitation_sum"].fillna(0):
        if p < 1.0:
            streak += 1
        else:
            streak = 0
        dry_streak.append(streak)
    daily["consecutive_dry_days"] = dry_streak

    # Calendar flags
    dt_series = pd.to_datetime(daily["date"])
    id_hols = holidays.Indonesia(years=range(2021, date.today().year + 1))
    daily["day_of_week"] = dt_series.dt.dayofweek
    daily["is_weekend"] = daily["day_of_week"] >= 5
    daily["is_holiday"] = dt_series.dt.date.apply(lambda d: d in id_hols)
    daily["month"] = dt_series.dt.month

    out_path = os.path.join(OUT_DIR, "weather_historical_daily.csv")
    daily.to_csv(out_path, index=False)
    print(f"  -> Saved {len(daily)} rows (grid_elev={grid_elev}m) to {out_path}")
    return daily


def fetch_open_meteo_forecast_hourly():
    print("[2/7] Fetching Open-Meteo Live 7-Day Hourly Forecast (real UV, visibility, gusts, soil moisture)...")
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": LAT_PEAK,
        "longitude": LON_PEAK,
        "hourly": ",".join([
            "temperature_2m",
            "apparent_temperature",
            "relative_humidity_2m",
            "precipitation",
            "precipitation_probability",
            "weather_code",
            "cloud_cover",
            "visibility",
            "wind_speed_10m",
            "wind_gusts_10m",
            "uv_index",
            "uv_index_clear_sky",
            "soil_moisture_0_to_1cm",
        ]),
        "forecast_days": 7,
        "timezone": "Asia/Jakarta",
    }
    r = requests.get(url, params=params, headers=HEADERS, timeout=20)
    r.raise_for_status()
    js = r.json()
    grid_elev = float(js.get("elevation", 1000.0))
    df = pd.DataFrame(js["hourly"])
    df.rename(columns={"time": "datetime"}, inplace=True)
    lapse_delta = ((ELEV_PEAK - grid_elev) / 100.0) * 0.65
    df["grid_elevation_m"] = grid_elev
    df["summit_temp_est_c"] = (df["temperature_2m"] - lapse_delta).round(2)

    out_path = os.path.join(OUT_DIR, "weather_forecast_hourly_7d.csv")
    df.to_csv(out_path, index=False)
    print(f"  -> Saved {len(df)} hourly rows to {out_path}")
    return df


def fetch_bmkg_trawas_villages():
    print("[3/7] Discovering & Fetching BMKG Live Weather for Kec. Trawas (35.16.04.*)...")
    rows = []
    discovered = []
    # Kec. Trawas has 13 villages (35.16.04.2001 .. 2013)
    for idx in range(1, 14):
        adm4 = f"35.16.04.20{idx:02d}"
        url = f"https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4={adm4}"
        try:
            r = requests.get(url, headers=HEADERS, timeout=10)
            if r.status_code == 200:
                js = r.json()
                lok = js.get("lokasi", {})
                desa = lok.get("desa", "")
                discovered.append((adm4, desa, lok.get("lat"), lok.get("lon")))
                # Keep key hiking basecamp villages around Gunung Penanggungan
                if desa.lower() in {"tamiajeng", "seloliman", "kedungudi", "duyung", "trawas", "ketapanrame", "penanggungan"}:
                    for block in js.get("data", []):
                        for grp in block.get("cuaca", []):
                            for item in grp:
                                rows.append({
                                    "adm4": adm4,
                                    "desa": desa,
                                    "kecamatan": lok.get("kecamatan", ""),
                                    "lat": lok.get("lat"),
                                    "lon": lok.get("lon"),
                                    "local_datetime": item.get("local_datetime"),
                                    "weather_code": item.get("weather"),
                                    "weather_desc": item.get("weather_desc"),
                                    "temp_c": item.get("t"),
                                    "humidity_pct": item.get("hu"),
                                    "wind_speed_kmh": item.get("ws"),
                                    "wind_dir": item.get("wd"),
                                    "cloud_cover_pct": item.get("tcc"),
                                    "visibility_text": item.get("vs_text"),
                                })
        except Exception as e:
            print(f"    warn {adm4}: {e}")
        time.sleep(0.2)

    print("  -> Discovered Trawas adm4 villages:", [(a, d) for a, d, _, _ in discovered])
    df = pd.DataFrame(rows)
    out_path = os.path.join(OUT_DIR, "bmkg_weather_trawas_live.csv")
    df.to_csv(out_path, index=False)
    print(f"  -> Saved {len(df)} BMKG forecast rows across {df['desa'].nunique() if not df.empty else 0} villages to {out_path}")
    return df


def fetch_earthquakes():
    print("[4/7] Fetching USGS Historical Earthquakes (2021-present, <=250km) & BMKG Live Felt Earthquakes...")
    # USGS
    usgs_url = "https://earthquake.usgs.gov/fdsnws/event/1/query"
    params = {
        "format": "geojson",
        "latitude": LAT_PEAK,
        "longitude": LON_PEAK,
        "maxradiuskm": 250,
        "starttime": "2021-01-01",
        "minmagnitude": 3.5,
    }
    r = requests.get(usgs_url, params=params, headers=HEADERS, timeout=20)
    r.raise_for_status()
    feats = r.json().get("features", [])
    usgs_rows = []
    for f in feats:
        prop = f["properties"]
        lon, lat, depth = f["geometry"]["coordinates"]
        dist = haversine_km(LAT_PEAK, LON_PEAK, lat, lon)
        usgs_rows.append({
            "event_id": f["id"],
            "time_utc": pd.to_datetime(prop["time"], unit="ms", utc=True).isoformat(),
            "date": pd.to_datetime(prop["time"], unit="ms", utc=True).tz_convert("Asia/Jakarta").strftime("%Y-%m-%d"),
            "magnitude": prop.get("mag"),
            "mag_type": prop.get("magType"),
            "depth_km": round(depth, 2),
            "latitude": round(lat, 4),
            "longitude": round(lon, 4),
            "distance_to_penanggungan_km": round(dist, 2),
            "place": prop.get("place"),
        })
    df_usgs = pd.DataFrame(usgs_rows)
    usgs_path = os.path.join(OUT_DIR, "earthquakes_east_java_usgs.csv")
    df_usgs.to_csv(usgs_path, index=False)
    print(f"  -> Saved {len(df_usgs)} USGS earthquakes to {usgs_path}")

    # BMKG Live Felt Earthquakes
    bmkg_url = "https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json"
    r2 = requests.get(bmkg_url, headers=HEADERS, timeout=15)
    r2.raise_for_status()
    gempa_list = r2.json().get("Infogempa", {}).get("gempa", [])
    df_bmkg_eq = pd.DataFrame(gempa_list)
    if not df_bmkg_eq.empty and "Coordinates" in df_bmkg_eq.columns:
        dists = []
        for coord in df_bmkg_eq["Coordinates"]:
            try:
                lat_s, lon_s = str(coord).split(",")
                dists.append(round(haversine_km(LAT_PEAK, LON_PEAK, float(lat_s), float(lon_s)), 2))
            except Exception:
                dists.append(np.nan)
        df_bmkg_eq["distance_to_penanggungan_km"] = dists
    bmkg_eq_path = os.path.join(OUT_DIR, "earthquakes_bmkg_felt_live.csv")
    df_bmkg_eq.to_csv(bmkg_eq_path, index=False)
    print(f"  -> Saved {len(df_bmkg_eq)} BMKG felt earthquakes to {bmkg_eq_path}")
    return df_usgs, df_bmkg_eq


def fetch_osm_geospatial():
    print("[5/7] Fetching Real Gunung Penanggungan POIs & Hiking Trails from OpenStreetMap Overpass API...")
    query = """
    [out:json][timeout:25];
    (
      node(around:6500,-7.615,112.620)["natural"="peak"];
      node(around:6500,-7.615,112.620)["historic"];
      node(around:6500,-7.615,112.620)["tourism"~"camp_site|viewpoint|information|attraction"];
      node(around:6500,-7.615,112.620)["name"~"Penanggungan|Pawitra|Bayangan|Tamiajeng|Jolotundo|Kedungudi|Kunjorowesi|Watu Talang|Sumber Lumpang|Bekel|Candi",i];
      way(around:5500,-7.615,112.620)["highway"~"path|footway|track"]["name"];
      way(around:5500,-7.615,112.620)["highway"="path"];
    );
    out body;
    >;
    out skel qt;
    """
    overpass_urls = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ]
    data = None
    for url in overpass_urls:
        try:
            r = requests.post(url, data={"data": query}, headers={"User-Agent": "SARCastPenanggungan/1.0"}, timeout=30)
            if r.status_code == 200 and r.text.strip().startswith("{"):
                data = r.json()
                print(f"  -> Overpass OK from {url} ({len(data.get('elements', []))} elements)")
                break
            else:
                print(f"  -> {url} returned HTTP {r.status_code}")
        except Exception as e:
            print(f"  -> {url} error: {e}")

    if not data:
        print("  -> Overpass failed on all mirrors.")
        return pd.DataFrame(), {}

    elements = data.get("elements", [])
    nodes_map = {el["id"]: (el["lat"], el["lon"]) for el in elements if el["type"] == "node"}

    pois = []
    for el in elements:
        if el["type"] == "node" and "tags" in el:
            tags = el["tags"]
            name = tags.get("name", "")
            if not name:
                continue
            category = (
                "peak" if tags.get("natural") == "peak"
                else "historic_candi" if "historic" in tags
                else tags.get("tourism", tags.get("amenity", "landmark"))
            )
            pois.append({
                "osm_id": el["id"],
                "name": name,
                "category": category,
                "latitude": round(el["lat"], 6),
                "longitude": round(el["lon"], 6),
                "osm_ele": tags.get("ele", ""),
                "distance_to_peak_km": round(haversine_km(LAT_PEAK, LON_PEAK, el["lat"], el["lon"]), 2),
            })

    df_pois = pd.DataFrame(pois).drop_duplicates(subset=["name", "latitude", "longitude"]).reset_index(drop=True)

    # Enrich POIs with real DEM elevation from Open-Meteo Elevation API (batched max 90 per call)
    if not df_pois.empty:
        elevs = []
        for i in range(0, len(df_pois), 80):
            batch = df_pois.iloc[i:i + 80]
            lats = ",".join(batch["latitude"].astype(str))
            lons = ",".join(batch["longitude"].astype(str))
            try:
                re = requests.get(
                    f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}",
                    headers=HEADERS,
                    timeout=15,
                )
                if re.status_code == 200:
                    elevs.extend(re.json().get("elevation", [np.nan] * len(batch)))
                else:
                    elevs.extend([np.nan] * len(batch))
            except Exception:
                elevs.extend([np.nan] * len(batch))
        df_pois["dem_elevation_m"] = elevs

    poi_path = os.path.join(OUT_DIR, "penanggungan_pois_osm.csv")
    df_pois.to_csv(poi_path, index=False)

    # Build GeoJSON for hiking paths/ways
    features = []
    for el in elements:
        if el["type"] == "way" and "nodes" in el:
            coords = []
            for nid in el["nodes"]:
                if nid in nodes_map:
                    lat, lon = nodes_map[nid]
                    coords.append([round(lon, 6), round(lat, 6)])
            if len(coords) >= 2:
                tags = el.get("tags", {})
                features.append({
                    "type": "Feature",
                    "properties": {
                        "osm_id": el["id"],
                        "name": tags.get("name", "Jalur Pendakian (Unnamed)"),
                        "highway": tags.get("highway", ""),
                        "sac_scale": tags.get("sac_scale", ""),
                        "surface": tags.get("surface", ""),
                    },
                    "geometry": {"type": "LineString", "coordinates": coords},
                })
    geojson = {"type": "FeatureCollection", "features": features}
    geo_path = os.path.join(OUT_DIR, "penanggungan_trails_osm.geojson")
    with open(geo_path, "w", encoding="utf-8") as f:
        json.dump(geojson, f, ensure_ascii=False)

    print(f"  -> Saved {len(df_pois)} POIs to {poi_path} and {len(features)} trail segments to {geo_path}")
    return df_pois, geojson


def fetch_google_trends_fresh():
    print("[6/7] Fetching Fresh Google Trends (2021-present, East Java ID-JI)...")
    try:
        from pytrends.request import TrendReq
        from pytrends.exceptions import TooManyRequestsError
    except ImportError:
        print("  -> pytrends not installed in this Python.")
        return pd.DataFrame()

    # Pull separately or with well-balanced keywords so low-volume keywords don't get crushed to 0
    kw_list = ["gunung penanggungan", "tamiajeng", "jolotundo", "puncak bayangan"]
    combined = None
    for kw in kw_list:
        for attempt in range(3):
            try:
                pytrends = TrendReq(hl="id-ID", tz=420, timeout=(10, 25), requests_args={"headers": HEADERS})
                pytrends.build_payload([kw], cat=0, timeframe="today 5-y", geo="ID-JI", gprop="")
                df_kw = pytrends.interest_over_time()
                if df_kw is not None and not df_kw.empty:
                    if "isPartial" in df_kw.columns:
                        df_kw = df_kw.drop(columns=["isPartial"])
                    df_kw = df_kw.reset_index().rename(columns={"date": "week_start"})
                    if combined is None:
                        combined = df_kw
                    else:
                        combined = combined.merge(df_kw, on="week_start", how="outer")
                    print(f"  -> Keyword '{kw}': {len(df_kw)} rows, zeros={(df_kw[kw]==0).sum()}, mean={df_kw[kw].mean():.2f}")
                    break
            except TooManyRequestsError:
                wait = 15 * (attempt + 1) + random.uniform(2, 5)
                print(f"  -> Rate limited (429) on '{kw}', waiting {wait:.1f}s...")
                time.sleep(wait)
            except Exception as e:
                print(f"  -> Error on '{kw}': {e}")
                break
        time.sleep(random.uniform(3, 6))

    if combined is None or combined.empty:
        print("  -> Fresh Google Trends pull failed/rate-limited; will evaluate existing CSV.")
        return pd.DataFrame()

    combined = combined.sort_values("week_start").reset_index(drop=True)
    id_hols = holidays.Indonesia(years=range(combined["week_start"].dt.year.min(), combined["week_start"].dt.year.max() + 1))
    combined["has_holiday_in_week"] = combined["week_start"].apply(
        lambda d: any((d + pd.Timedelta(days=i)).date() in id_hols for i in range(7))
    )
    combined["month"] = combined["week_start"].dt.month
    combined["is_school_holiday_season"] = combined["month"].isin([6, 7, 12])
    combined["is_hut_ri_week"] = (combined["month"] == 8) & (combined["week_start"].dt.day.between(8, 18))

    # Weighted composite demand index (each keyword already independently scaled 0-100!)
    present_kws = [k for k in kw_list if k in combined.columns]
    weights = {"gunung penanggungan": 0.45, "tamiajeng": 0.25, "puncak bayangan": 0.20, "jolotundo": 0.10}
    w_sum = sum(weights[k] for k in present_kws)
    combined["demand_index"] = sum(combined[k].fillna(0) * (weights[k] / w_sum) for k in present_kws).round(2)

    out_path = os.path.join(OUT_DIR, "demand_trends_weekly.csv")
    combined.to_csv(out_path, index=False)
    print(f"  -> Saved {len(combined)} weekly rows ({combined['week_start'].min().date()} to {combined['week_start'].max().date()}) to {out_path}")
    return combined


def build_verified_real_incidents(weather_daily_df):
    print("[7/7] Building Strictly Verified Real Incidents Dataset enriched with Real Historical Weather...")
    # Only strictly verified events from real Indonesian news/BPBD reports found during research
    verified_events = [
        {
            "incident_id": "REAL-01",
            "date": "2020-07-04",
            "incident_type": "Tersesat / Hilang Kontak",
            "trail": "Jalur Kunjorowesi (Telogo)",
            "location_detail": "Area Puncak / Lereng Kunjorowesi",
            "latitude": -7.6020,
            "longitude": 112.6330,
            "victims_count": 2,
            "fatalities": 0,
            "severity": "Sedang",
            "hiker_mode": "Camp",
            "trigger_cause": "Kabut tebal, angin kencang, miskomunikasi jadwal turun",
            "source_media": "Suara.com / Tribunnews / Jatimnow (6 Jul 2020)",
        },
        {
            "incident_id": "REAL-02",
            "date": "2022-01-22",
            "incident_type": "Terpeleset & Kelelahan Fatal",
            "trail": "Jalur Tamiajeng",
            "location_detail": "Puncak Bayangan menuju Pos 1",
            "latitude": -7.6240,
            "longitude": 112.6130,
            "victims_count": 1,
            "fatalities": 1,
            "severity": "Tinggi",
            "hiker_mode": "Camp / Diklat",
            "trigger_cause": "Terpeleset 3 kali saat turun dari Puncak Bayangan & kelelahan berat",
            "source_media": "Suara Surabaya (23 Jan 2022)",
        },
        {
            "incident_id": "REAL-03",
            "date": "2023-01-29",
            "incident_type": "Tersesat / Terpisah Rombongan",
            "trail": "Jalur Tamiajeng",
            "location_detail": "Puncak Pawitra",
            "latitude": -7.6150,
            "longitude": 112.6200,
            "victims_count": 1,
            "fatalities": 0,
            "severity": "Tinggi",
            "hiker_mode": "Camp",
            "trigger_cause": "Terpisah dari rombongan saat summit sendiri tanpa bekal cukup",
            "source_media": "Jawa Pos (30 Jan 2023)",
        },
        {
            "incident_id": "REAL-04",
            "date": "2023-08-11",
            "incident_type": "Karhutla (Kebakaran Savana)",
            "trail": "Kawasan Gunung Bekel / Jolotundo",
            "location_detail": "Lereng Gunung Bekel (~15 ha terbakar)",
            "latitude": -7.6165,
            "longitude": 112.6010,
            "victims_count": 0,
            "fatalities": 0,
            "severity": "Tinggi",
            "hiker_mode": "Penutupan Jalur",
            "trigger_cause": "Kemarau kering & semak ilalang mudah terbakar",
            "source_media": "TIMES Indonesia / BPBD Kab. Mojokerto (12 Ags 2023)",
        },
        {
            "incident_id": "REAL-05",
            "date": "2023-10-20",
            "incident_type": "Karhutla (Kebakaran Savana)",
            "trail": "Kawasan Gunung Bekel / BKPH Penanggungan",
            "location_detail": "Lereng BKPH Penanggungan (~8 ha terbakar)",
            "latitude": -7.6140,
            "longitude": 112.6060,
            "victims_count": 0,
            "fatalities": 0,
            "severity": "Sedang",
            "hiker_mode": "Penutupan Jalur",
            "trigger_cause": "Kemarau panjang El Nino 2023 & titik api vegetasi kering",
            "source_media": "Disway / BPBD Kab. Mojokerto (21 Okt 2023)",
        },
        {
            "incident_id": "REAL-06",
            "date": "2023-11-02",
            "incident_type": "Karhutla Besar (Kebakaran Hutan)",
            "trail": "Seluruh Jalur (Trawas - Ngoro)",
            "location_detail": "Blok Petak 1 Lereng Trawas hingga Ngoro (45-135 ha)",
            "latitude": -7.6100,
            "longitude": 112.6250,
            "victims_count": 0,
            "fatalities": 0,
            "severity": "Kritis",
            "hiker_mode": "Penutupan Total",
            "trigger_cause": "Puncak kemarau ekstrem & angin kencang lereng gunung",
            "source_media": "Kompas / CNN Indonesia / BPBD Jatim (2-4 Nov 2023)",
        },
        {
            "incident_id": "REAL-07",
            "date": "2024-04-21",
            "incident_type": "Tersesat & Hipotermia",
            "trail": "Jalur Kunjorowesi",
            "location_detail": "Puncak Pawitra arah timur Wonosunyo (1300-1400 mdpl)",
            "latitude": -7.6160,
            "longitude": 112.6270,
            "victims_count": 2,
            "fatalities": 0,
            "severity": "Tinggi",
            "hiker_mode": "Tektok",
            "trigger_cause": "Hujan & kabut tebal sore hari (16.00 WIB), kehabisan bekal & kedinginan",
            "source_media": "Detik / Jatimnet / Disway (22 Apr 2024)",
        },
        {
            "incident_id": "REAL-08",
            "date": "2024-12-06",
            "incident_type": "Banjir Bandang / Terseret Arus",
            "trail": "Jalur Jolotundo (Gunung Bekel)",
            "location_detail": "Coban Musiman Watu Talang menuju Dam Klerek",
            "latitude": -7.6185,
            "longitude": 112.5965,
            "victims_count": 1,
            "fatalities": 1,
            "severity": "Kritis",
            "hiker_mode": "Tektok",
            "trigger_cause": "Hujan deras sore hari memicu air bah mendadak di alur Watu Talang",
            "source_media": "RRI / Detik / Jawa Pos (6 Des 2024)",
        },
        {
            "incident_id": "REAL-09",
            "date": "2026-11-15",
            "incident_type": "Dehidrasi, Kelelahan & Jatuh Fatal",
            "trail": "Jalur Sumber Lumpang",
            "location_detail": "Latar Pawitra (mendekati puncak)",
            "latitude": -7.6210,
            "longitude": 112.6180,
            "victims_count": 1,
            "fatalities": 1,
            "severity": "Kritis",
            "hiker_mode": "Tektok",
            "trigger_cause": "Kelelahan ekstrem, kehabisan air minum/dehidrasi, terjatuh di tebing curam",
            "source_media": "CNN Indonesia / Kompas / Detik (15-16 Nov 2026)",
        },
    ]
    df_inc = pd.DataFrame(verified_events)

    # Fetch 2020-07-04 weather separately if outside 2021+ archive
    w_map = weather_daily_df.set_index("date")
    extra_rows = []
    for d in df_inc["date"]:
        if d not in w_map.index:
            try:
                r = requests.get(
                    "https://archive-api.open-meteo.com/v1/archive",
                    params={
                        "latitude": LAT_PEAK,
                        "longitude": LON_PEAK,
                        "start_date": d,
                        "end_date": d,
                        "daily": "weather_code,temperature_2m_max,temperature_2m_min,temperature_2m_mean,apparent_temperature_max,relative_humidity_2m_mean,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,sunshine_duration",
                        "timezone": "Asia/Jakarta",
                    },
                    headers=HEADERS,
                    timeout=15,
                )
                if r.status_code == 200:
                    js = r.json()
                    row = {k: v[0] for k, v in js["daily"].items()}
                    row["date"] = row.pop("time")
                    grid_elev = float(js.get("elevation", 1000.0))
                    lapse_delta = ((ELEV_PEAK - grid_elev) / 100.0) * 0.65
                    row["summit_temp_min_est_c"] = round(row["temperature_2m_min"] - lapse_delta, 2)
                    row["sunshine_hours"] = round(float(row.pop("sunshine_duration", 0) or 0) / 3600.0, 2)
                    row["consecutive_dry_days"] = np.nan
                    extra_rows.append(row)
            except Exception as e:
                print(f"    warn extra weather {d}: {e}")

    w_lookup = weather_daily_df[[
        "date", "weather_code", "temperature_2m_max", "temperature_2m_min",
        "apparent_temperature_max", "relative_humidity_2m_mean", "sunshine_hours",
        "summit_temp_min_est_c", "precipitation_sum", "wind_speed_10m_max",
        "wind_gusts_10m_max", "consecutive_dry_days"
    ]].copy()
    if extra_rows:
        w_lookup = pd.concat([w_lookup, pd.DataFrame(extra_rows)], ignore_index=True)

    df_inc = df_inc.merge(w_lookup, on="date", how="left")
    df_inc["data_origin"] = "real_verified"
    out_path = os.path.join(OUT_DIR, "incidents_verified_real.csv")
    df_inc.to_csv(out_path, index=False)
    print(f"  -> Saved {len(df_inc)} strictly verified real incidents (enriched with real historical weather) to {out_path}")
    return df_inc


if __name__ == "__main__":
    import sys
    weather_only = "--weather-only" in sys.argv
    w_daily = fetch_open_meteo_historical()
    if not weather_only:
        fetch_open_meteo_forecast_hourly()
        fetch_bmkg_trawas_villages()
        fetch_earthquakes()
        fetch_osm_geospatial()
        fetch_google_trends_fresh()
    build_verified_real_incidents(w_daily)
    print("\nALL REAL DATASET FETCHES COMPLETED.")
