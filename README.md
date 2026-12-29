# SAR-Cast Penanggungan

Dashboard publik pantauan cuaca, jalur resmi, dan perencanaan pendakian untuk **Gunung Penanggungan / Pawitra (1.653 mdpl)**, Jawa Timur.

Live demo: https://sar-cast-penanggungan.netlify.app

## Fitur Utama
- **Kondisi Gunung (Mode Pendaki & Posko SAR):** Skor risiko gabungan, pantauan cuaca puncak dan 7 desa basecamp (BMKG), prakiraan 72 jam interaktif, profil elevasi + 9 titik insiden nyata, serta kalender musim pendakian 12 bulan.
- **Jalur, Pos & Puncak:** Peta interaktif 6 jalur resmi pendakian (Via Tamiajeng, Jolotundo, Kedungudi, Kunjorowesi, Sumber Lumpang, dan Genting/Wotanmasjedong) lengkap dengan titik Pos, Camp, Puncak, situs candi, serta pilihan peta Topografi dan Citra Satelit.
- **Hike Planner:** Perencana pendakian berbasis prakiraan 7 hari live dengan kalkulator kebutuhan air, jadwal cuaca per pos, dan daftar perlengkapan dinamis.
- **Data Live:** Menarik data langsung dari Open-Meteo, USGS Earthquake, dan proxy BMKG (`web/netlify/functions/bmkg.mjs`).

## Menjalankan Secara Lokal
```bash
cd web
npm install
npm run dev
```

## Build & Deploy (Netlify)
Konfigurasi build sudah tersedia di `netlify.toml` (base directory `web`, build `npm run build`, publish `dist`, functions `netlify/functions`).
