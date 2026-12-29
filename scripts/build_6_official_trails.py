"""
Extracts & Stitches the 6 Official Gunung Penanggungan Hiking Routes
from the real OpenStreetMap 142-way network (data/real/penanggungan_trails_osm.geojson)
with verified village basecamp starting points, luminous high-contrast colors,
and Pos, Camp, & Peak waypoints for each official trail.
Outputs: web/public/data/official_routes.json
"""

import os
import json
import math
import heapq

IN_GEO = os.path.join("data", "real", "penanggungan_trails_osm.geojson")
OUT_JSON = os.path.join("web", "public", "data", "official_routes.json")


def haversine_m(lon1, lat1, lon2, lat2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def build_osm_graph(features):
    nodes = []
    node_idx = {}
    adj = {}

    def get_id(lon, lat):
        key = (round(lon, 6), round(lat, 6))
        if key not in node_idx:
            idx = len(nodes)
            node_idx[key] = idx
            nodes.append((lon, lat))
            adj[idx] = []
        return node_idx[key]

    for ft in features:
        coords = ft["geometry"]["coordinates"]
        for i in range(len(coords) - 1):
            u = get_id(coords[i][0], coords[i][1])
            v = get_id(coords[i + 1][0], coords[i + 1][1])
            d = haversine_m(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1])
            adj[u].append((v, d))
            adj[v].append((u, d))

    n = len(nodes)
    for i in range(n):
        lon1, lat1 = nodes[i]
        for j in range(i + 1, n):
            lon2, lat2 = nodes[j]
            if abs(lon1 - lon2) > 0.0035 or abs(lat1 - lat2) > 0.0035:
                continue
            d = haversine_m(lon1, lat1, lon2, lat2)
            if 0.5 < d <= 320.0:
                adj[i].append((j, d * 2.4))
                adj[j].append((i, d * 2.4))

    return nodes, adj


def nearest_node(nodes, lon, lat):
    best_i, best_d = 0, float("inf")
    for i, (nlon, nlat) in enumerate(nodes):
        d = haversine_m(lon, lat, nlon, nlat)
        if d < best_d:
            best_d = d
            best_i = i
    return best_i, best_d


def shortest_path(nodes, adj, start_lonlat, goal_lonlat, via_lonlats=None):
    waypoints = [start_lonlat] + (via_lonlats or []) + [goal_lonlat]
    full_coords = []
    total_real_m = 0.0

    for k in range(len(waypoints) - 1):
        s_idx, _ = nearest_node(nodes, waypoints[k][0], waypoints[k][1])
        g_idx, _ = nearest_node(nodes, waypoints[k + 1][0], waypoints[k + 1][1])

        dist = {s_idx: 0.0}
        prev = {}
        pq = [(0.0, s_idx)]
        while pq:
            cost, u = heapq.heappop(pq)
            if u == g_idx:
                break
            if cost > dist.get(u, float("inf")):
                continue
            for v, w in adj[u]:
                nc = cost + w
                if nc < dist.get(v, float("inf")):
                    dist[v] = nc
                    prev[v] = u
                    heapq.heappush(pq, (nc, v))

        seg = []
        cur = g_idx
        while cur in prev:
            seg.append(nodes[cur])
            cur = prev[cur]
        seg.append(nodes[s_idx])
        seg.reverse()

        if k > 0 and full_coords:
            seg = seg[1:]
        full_coords.extend(seg)

    for i in range(len(full_coords) - 1):
        total_real_m += haversine_m(
            full_coords[i][0], full_coords[i][1],
            full_coords[i + 1][0], full_coords[i + 1][1],
        )

    return [[round(lon, 6), round(lat, 6)] for lon, lat in full_coords], round(total_real_m / 1000.0, 2)


def snap_to_polyline(lat, lon, latlons):
    """Project (lat, lon) orthogonally onto the nearest segment of latlons so marker sits dead-center on the line."""
    cos_lat = math.cos(math.radians(lat))
    best_d = float("inf")
    best_pt = latlons[0]

    for i in range(len(latlons) - 1):
        lat1, lon1 = latlons[i]
        lat2, lon2 = latlons[i + 1]
        dx = (lon2 - lon1) * cos_lat
        dy = lat2 - lat1
        seg_len2 = dx * dx + dy * dy
        if seg_len2 < 1e-16:
            t = 0.0
        else:
            px = (lon - lon1) * cos_lat
            py = lat - lat1
            t = max(0.0, min(1.0, (px * dx + py * dy) / seg_len2))
        proj_lat = lat1 + t * (lat2 - lat1)
        proj_lon = lon1 + t * (lon2 - lon1)
        d = haversine_m(lon, lat, proj_lon, proj_lat)
        if d < best_d:
            best_d = d
            best_pt = [round(proj_lat, 6), round(proj_lon, 6)]

    return best_pt[0], best_pt[1], best_d


def main():
    with open(IN_GEO, encoding="utf-8") as f:
        gj = json.load(f)

    nodes, adj = build_osm_graph(gj["features"])
    summit = (112.620057, -7.615660)

    route_defs = [
        {
            "id": "tamiajeng",
            "name": "Via Tamiajeng",
            "kecamatan": "Trawas, Kab. Mojokerto",
            "color": "#FF9F1C",
            "start_lonlat": (112.605480, -7.644690),
            "via": [(112.606083, -7.641595), (112.615051, -7.626516), (112.618111, -7.620444)],
            "start_elev_m": 678,
            "elev_gain_m": 975,
            "est_up_hr": "3,5 – 4,5 jam",
            "est_down_hr": "2 – 2,5 jam",
            "difficulty": "Menengah (Paling Populer / Pemula)",
            "terrain": "Kebun warga → hutan pinus/semak → tanjakan tanah & batuan menuju Puncak Bayangan → jalur batu curam ke Pawitra.",
            "water_source": "Tersedia di Basecamp & warung Pos 1–2 (musiman). Pos 3 hingga Puncak tidak ada air.",
            "highlights": "Jalur paling populer, ramah pemula, & fasilitas paling lengkap dengan area camp luas di Puncak Bayangan.",
            "hazard_note": "Padat pendaki saat akhir pekan/HUT RI; jalur batu Puncak Bayangan–Pawitra licin saat hujan.",
            "markers": [
                {"name": "Basecamp & Pos 1 Tamiajeng", "type": "pos", "lat": -7.644690, "lon": 112.605480, "elev_m": 678, "desc": "Pos registrasi utama Desa Tamiajeng."},
                {"name": "Pos 2 Tamiajeng", "type": "pos", "lat": -7.633843, "lon": 112.610489, "elev_m": 726, "desc": "Shelter istirahat di bawah naungan pohon."},
                {"name": "Pos 3 Tamiajeng", "type": "pos", "lat": -7.629834, "lon": 112.612335, "elev_m": 827, "desc": "Batas akhir vegetasi rapat sebelum tanjakan terbuka."},
                {"name": "Pos 4 Tamiajeng", "type": "pos", "lat": -7.625153, "lon": 112.615881, "elev_m": 1075, "desc": "Pos lereng tengah (area blind-spot sinyal seluler)."},
                {"name": "Area Camp Puncak Bayangan", "type": "camp", "lat": -7.622329, "lon": 112.617409, "elev_m": 1237, "desc": "Lokasi camp utama terluas dengan pemandangan langsung ke kerucut Puncak Pawitra."},
                {"name": "Puncak Pawitra", "type": "peak", "lat": -7.615660, "lon": 112.620057, "elev_m": 1653, "desc": "Titik tertinggi Gunung Penanggungan (1.653 mdpl)."},
            ],
        },
        {
            "id": "jolotundo",
            "name": "Via Jolotundo",
            "kecamatan": "Seloliman, Trawas, Mojokerto",
            "color": "#00D2FF",
            "start_lonlat": (112.593008, -7.607967),
            "via": [(112.607822, -7.608712), (112.612895, -7.611193), (112.617452, -7.614841)],
            "start_elev_m": 477,
            "elev_gain_m": 1176,
            "est_up_hr": "5 – 6 jam",
            "est_down_hr": "3 – 3,5 jam",
            "difficulty": "Menengah – Berat (Jalur Sejarah Candi)",
            "terrain": "Hutan lembap → alur sungai batu padas (Watu Talang) → deretan situs candi kuno & Gunung Bekel → punggungan puncak.",
            "water_source": "Hanya di area Petirtaan Jolotundo (bawah); sepanjang jalur atas tidak ada sumber air bersih.",
            "highlights": "Melewati banyak situs purbakala (Candi Bayi, Putri, Pura, Gentong, Sinta, Kendalisodo) & Puncak Bekel.",
            "hazard_note": "KRITIS: Alur Coban Watu Talang sangat rawan banjir bandang mendadak saat hujan deras (insiden 6 Des 2024).",
            "markers": [
                {"name": "Basecamp & Pos Jolotundo", "type": "pos", "lat": -7.608318, "lon": 112.593146, "elev_m": 477, "desc": "Pos awal dekat Petirtaan Jolotundo."},
                {"name": "Pos Alur Watu Talang", "type": "pos", "lat": -7.611200, "lon": 112.601500, "elev_m": 850, "desc": "Titik penyeberangan alur air batu padas — dilarang melintas saat hujan lebat!"},
                {"name": "Camp Candi Putri / Gentong", "type": "camp", "lat": -7.611171, "lon": 112.612272, "elev_m": 1132, "desc": "Area datar terbatas di sekitar sabuk percandian lereng barat."},
                {"name": "Camp Pelawangan Gunung Bekel", "type": "camp", "lat": -7.608900, "lon": 112.608500, "elev_m": 1240, "desc": "Area camp populer menikmati sunset di punggungan Gunung Bekel."},
                {"name": "Puncak Gunung Bekel", "type": "peak", "lat": -7.608712, "lon": 112.607822, "elev_m": 1268, "desc": "Puncak pendamping di sisi barat laut Penanggungan (1.268 mdpl)."},
                {"name": "Puncak Pawitra", "type": "peak", "lat": -7.615660, "lon": 112.620057, "elev_m": 1653, "desc": "Titik tertinggi Gunung Penanggungan (1.653 mdpl)."},
            ],
        },
        {
            "id": "kedungudi",
            "name": "Via Kedungudi",
            "kecamatan": "Trawas, Kab. Mojokerto",
            "color": "#2CEAA3",
            "start_lonlat": (112.597667, -7.633972),
            "via": [(112.608098, -7.625104), (112.612561, -7.611247), (112.617452, -7.614841)],
            "start_elev_m": 529,
            "elev_gain_m": 1124,
            "est_up_hr": "4,5 – 5,5 jam",
            "est_down_hr": "3 jam",
            "difficulty": "Menengah – Berat (Rute Candi Selokelir)",
            "terrain": "Perkebunan warga → semak ilalang terbuka → Candi Selokelir → bertemu sabuk Candi Naga/Sinta hingga puncak.",
            "water_source": "Hanya di desa awal Kedungudi; jalur atas kering dan terbuka.",
            "highlights": "Lebih tenang dari Tamiajeng, melewati Candi Selokelir & Candi Shiwa dengan panorama lereng barat daya.",
            "hazard_note": "Semak ilalang terbuka cukup panas di siang hari dan licin berlumut saat musim hujan.",
            "markers": [
                {"name": "Pos Registrasi Kedungudi", "type": "pos", "lat": -7.633972, "lon": 112.597667, "elev_m": 529, "desc": "Titik awal pendakian Desa Kedungudi."},
                {"name": "Pos Candi Selokelir", "type": "pos", "lat": -7.625104, "lon": 112.608098, "elev_m": 813, "desc": "Pos peristirahatan di dekat situs Candi Selokelir."},
                {"name": "Area Camp Sabuk Candi Sinta", "type": "camp", "lat": -7.611247, "lon": 112.612561, "elev_m": 1148, "desc": "Titik temu jalur Kedungudi & Jolotundo sebelum tanjakan puncak."},
                {"name": "Puncak Pawitra", "type": "peak", "lat": -7.615660, "lon": 112.620057, "elev_m": 1653, "desc": "Titik tertinggi Gunung Penanggungan (1.653 mdpl)."},
            ],
        },
        {
            "id": "kunjorowesi",
            "name": "Via Kunjorowesi",
            "kecamatan": "Kunjorowesi, Ngoro, Mojokerto",
            "color": "#C77DFF",
            "start_lonlat": (112.639426, -7.610350),
            "via": [(112.633500, -7.611800), (112.626800, -7.613800), (112.621362, -7.615253)],
            "start_elev_m": 495,
            "elev_gain_m": 1158,
            "est_up_hr": "4,5 – 5,5 jam",
            "est_down_hr": "3 jam",
            "difficulty": "Berat / Terjal (Sisi Timur Laut)",
            "terrain": "Start dari Desa Kunjorowesi, Ngoro (495m) menyusuri punggungan sisi timur laut langsung menuju bibir kawah Puncak Pawitra.",
            "water_source": "Tidak ada sumber air sepanjang jalur atas; wajib bawa penuh dari Basecamp Kunjorowesi.",
            "highlights": "Panorama terbuka ke arah timur laut & dataran Ngoro–Gempol dengan tanjakan punggungan menantang.",
            "hazard_note": "Rawan tersesat ke arah timur saat kabut tebal turun sore hari (insiden 21 Apr 2024).",
            "markers": [
                {"name": "Basecamp Desa Kunjorowesi", "type": "pos", "lat": -7.610350, "lon": 112.639426, "elev_m": 495, "desc": "Pos registrasi awal jalur pendakian Desa Kunjorowesi (Ngoro, sisi timur laut)."},
                {"name": "Pos 2 Punggungan Timur Laut", "type": "pos", "lat": -7.611800, "lon": 112.633500, "elev_m": 810, "desc": "Pos istirahat punggungan bawah sisi timur laut."},
                {"name": "Pos 3 Savana Timur Laut", "type": "pos", "lat": -7.613800, "lon": 112.626800, "elev_m": 1140, "desc": "Batas vegetasi terbuka menuju kubah puncak."},
                {"name": "Area Camp Pelawangan Timur", "type": "camp", "lat": -7.614900, "lon": 112.622800, "elev_m": 1390, "desc": "Area camp terbatas sebelum tanjakan batu terakhir ke Pawitra."},
                {"name": "Puncak Pawitra", "type": "peak", "lat": -7.615660, "lon": 112.620057, "elev_m": 1653, "desc": "Titik tertinggi Gunung Penanggungan (1.653 mdpl)."},
            ],
        },
        {
            "id": "sumber_lumpang",
            "name": "Via Sumber Lumpang",
            "kecamatan": "Ketapanrame / Duyung, Trawas",
            "color": "#FF4D6D",
            "start_lonlat": (112.620410, -7.646700),
            "via": [(112.619227, -7.639561), (112.623339, -7.636408), (112.621814, -7.627742), (112.620534, -7.615784)],
            "start_elev_m": 591,
            "elev_gain_m": 1062,
            "est_up_hr": "4,5 – 5,5 jam",
            "est_down_hr": "3 jam",
            "difficulty": "Berat / Curam (Sisi Selatan–Tenggara)",
            "terrain": "Berangkat dari Basecamp Sumber Lumpang (perbatasan Ketapanrame–Duyung, 591m) melewati kebun pinus lalu punggungan terbuka curam langsung ke Latar Pawitra.",
            "water_source": "Hanya di area bawah Sumber Lumpang; punggungan tengah hingga atas sangat kering dan terik.",
            "highlights": "Rute langsung sisi selatan–tenggara (dekat Duyung) menuju Latar Pawitra tanpa memutar ke Puncak Bayangan.",
            "hazard_note": "KRITIS: Tanjakan panjang terbuka berisiko tinggi memicu dehidrasi & kelelahan ekstrem pada pendaki tektok (insiden 15 Nov 2026 di Latar Pawitra).",
            "markers": [
                {"name": "Basecamp Sumber Lumpang", "type": "pos", "lat": -7.646700, "lon": 112.620410, "elev_m": 591, "desc": "Pos registrasi awal jalur pendakian Sumber Lumpang (Ketapanrame / perbatasan Duyung)."},
                {"name": "Pos 2 Hutan Pinus", "type": "pos", "lat": -7.636408, "lon": 112.623339, "elev_m": 820, "desc": "Pos teduh terakhir sebelum memasuki punggungan terbuka."},
                {"name": "Pos 3 Punggungan Tenggara", "type": "pos", "lat": -7.627742, "lon": 112.621814, "elev_m": 1085, "desc": "Pos tengah lereng terjal terbuka."},
                {"name": "Area Camp Latar Pawitra", "type": "camp", "lat": -7.619200, "lon": 112.620500, "elev_m": 1490, "desc": "Pelataran sempit di bawah tebing kubah puncak utama."},
                {"name": "Puncak Pawitra", "type": "peak", "lat": -7.615660, "lon": 112.620057, "elev_m": 1653, "desc": "Titik tertinggi Gunung Penanggungan (1.653 mdpl)."},
            ],
        },
        {
            "id": "genting",
            "name": "Via Genting (Wotanmasjedong)",
            "kecamatan": "Ngoro, Kab. Mojokerto (Sisi Utara)",
            "color": "#FFE600",
            "start_lonlat": (112.614112, -7.589583),
            "via": [(112.614254, -7.596829), (112.611103, -7.609042), (112.617452, -7.614841)],
            "start_elev_m": 388,
            "elev_gain_m": 1265,
            "est_up_hr": "5,5 – 6,5 jam",
            "est_down_hr": "3,5 – 4 jam",
            "difficulty": "Berat (Elevasi Awal Paling Rendah)",
            "terrain": "Start dari ketinggian rendah sisi utara (~388 mdpl, Desa Wotanmasjedong) melewati Watu Prasasti, Punden Mbah Wiyu, dan tanjakan panjang sisi utara.",
            "water_source": "Tidak ada sumber air di jalur atas; butuh persediaan air ekstra karena total tanjakan >1.250 meter.",
            "highlights": "Rute petualangan sisi utara yang sepi, melewati situs Watu Prasasti & Candi Tumpak Wolu.",
            "hazard_note": "Lintasan dengan kenaikan elevasi terbesar (+1.265m); rawan kram & kelelahan jika start kesiangan.",
            "markers": [
                {"name": "Basecamp & Pos 1 Genting", "type": "pos", "lat": -7.590877, "lon": 112.611997, "elev_m": 388, "desc": "Pos registrasi awal jalur utara Genting / Wotanmasjedong (388 mdpl)."},
                {"name": "Pos 2 Watu Prasasti", "type": "pos", "lat": -7.596268, "lon": 112.612872, "elev_m": 513, "desc": "Pos dekat situs Watu Prasasti & Punden Mbah Wiyu."},
                {"name": "Pos 3 Candi Tumpak Wolu", "type": "pos", "lat": -7.603223, "lon": 112.615890, "elev_m": 842, "desc": "Pos punggungan utara menuju sabuk candi atas."},
                {"name": "Camp Pertemuan Sabuk Utara", "type": "camp", "lat": -7.609042, "lon": 112.611103, "elev_m": 1110, "desc": "Area datar terbatas sebelum tanjakan akhir puncak."},
                {"name": "Puncak Pawitra", "type": "peak", "lat": -7.615660, "lon": 112.620057, "elev_m": 1653, "desc": "Titik tertinggi Gunung Penanggungan (1.653 mdpl)."},
            ],
        },
    ]

    output_routes = []
    all_pts = []
    for r in route_defs:
        coords, dist_km = shortest_path(nodes, adj, r["start_lonlat"], summit, r["via"])
        latlons = [[c[1], c[0]] for c in coords]
        # Ensure every route line connects cleanly into the exact Puncak Pawitra summit coordinate
        if haversine_m(latlons[-1][1], latlons[-1][0], summit[0], summit[1]) > 0.5:
            latlons.append([round(summit[1], 6), round(summit[0], 6)])

        # Snap every Pos, Camp, and Peak icon cleanly onto the route polyline (0.0m offset!)
        snapped_markers = []
        for idx_m, m in enumerate(r["markers"]):
            m_copy = dict(m)
            if idx_m == 0:
                m_copy["lat"], m_copy["lon"] = latlons[0][0], latlons[0][1]
            elif m["type"] == "peak" and "Pawitra" in m["name"]:
                m_copy["lat"], m_copy["lon"] = latlons[-1][0], latlons[-1][1]
            else:
                slat, slon, _ = snap_to_polyline(m["lat"], m["lon"], latlons)
                m_copy["lat"], m_copy["lon"] = slat, slon
            snapped_markers.append(m_copy)

        all_pts.extend(latlons)
        print(f"Route {r['name']:30s} | vertices={len(latlons):3d} | length={dist_km:5.2f} km | start={r['start_elev_m']}m")
        output_routes.append({
            "id": r["id"],
            "name": r["name"],
            "kecamatan": r["kecamatan"],
            "color": r["color"],
            "distance_km": dist_km,
            "start_elev_m": r["start_elev_m"],
            "elev_gain_m": r["elev_gain_m"],
            "est_up_hr": r["est_up_hr"],
            "est_down_hr": r["est_down_hr"],
            "difficulty": r["difficulty"],
            "terrain": r["terrain"],
            "water_source": r["water_source"],
            "highlights": r["highlights"],
            "hazard_note": r["hazard_note"],
            "markers": snapped_markers,
            "coordinates_latlon": latlons,
        })

    min_lat = min(p[0] for p in all_pts)
    max_lat = max(p[0] for p in all_pts)
    min_lon = min(p[1] for p in all_pts)
    max_lon = max(p[1] for p in all_pts)

    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(
            {
                "summit": {
                    "name": "Puncak Pawitra (Gunung Penanggungan)",
                    "lat": -7.615660,
                    "lon": 112.620057,
                    "elev_m": 1653,
                },
                "mountain_bounds": [[round(min_lat, 5), round(min_lon, 5)], [round(max_lat, 5), round(max_lon, 5)]],
                "routes": output_routes,
            },
            f,
            ensure_ascii=False,
        )
    print(f"\nMountain tight bounds: [[{min_lat:.4f}, {min_lon:.4f}], [{max_lat:.4f}, {max_lon:.4f}]]")
    print(f"Saved 6 official stitched OSM routes -> {OUT_JSON}")


if __name__ == "__main__":
    main()
