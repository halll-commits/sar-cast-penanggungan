import { useMemo, useState } from 'react';
import {
  CloudRain,
  Droplets,
  Sun,
  Activity,
  ShieldCheck,
  AlertTriangle,
  Thermometer,
  Mountain,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  ComposedChart,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Line,
} from 'recharts';
import TopographicHero from './TopographicHero';

export default function OverviewTab({ data, mode, theme = 'dark', onNavigate }) {
  const villageNames = Object.keys(data.bmkg_villages || {});
  const [selectedVillage, setSelectedVillage] = useState(
    villageNames.includes('Tamiajeng') ? 'Tamiajeng' : villageNames[0] || ''
  );
  const [selectedHourIdx, setSelectedHourIdx] = useState(null);

  const cs = data.current_status;
  const snap = cs.snapshot;
  const activeVillage = data.bmkg_villages?.[selectedVillage];

  // First 72 hours grouped into 3 days for Summit Weather Window Heatmap
  const heatmapDays = useMemo(() => {
    const first72 = data.hourly_forecast_7d.slice(0, 72);
    const map = new Map();
    first72.forEach((rec, idx) => {
      if (!map.has(rec.date)) {
        map.set(rec.date, { date: rec.date, label: rec.day_label, hours: [] });
      }
      map.get(rec.date).hours.push({ ...rec, globalIdx: idx });
    });
    return Array.from(map.values());
  }, [data.hourly_forecast_7d]);

  const inspectedHour =
    selectedHourIdx !== null ? data.hourly_forecast_7d[selectedHourIdx] : snap;

  // Next 24h solar UV + humidity trend
  const next24 = useMemo(
    () =>
      data.hourly_forecast_7d.slice(0, 24).map((h) => ({
        hour: `${String(h.hour).padStart(2, '0')}:00`,
        uv: h.uv_index,
        uvClear: h.uv_clear_sky,
        rh: h.humidity_pct,
      })),
    [data.hourly_forecast_7d]
  );

  // Elevation profile enriched with scatter marker height where real incidents occurred
  const elevProfileData = useMemo(
    () =>
      (data.elevation_profile || []).map((pt) => ({
        ...pt,
        incidentElev: pt.inc_count > 0 ? pt.elev_m : null,
      })),
    [data.elevation_profile]
  );

  const eqLatestJatim =
    data.earthquakes.bmkg_felt_live.find((e) => e.is_east_java) ||
    data.earthquakes.bmkg_felt_live[0];

  const cellColor = (status) => {
    if (status === 'BAHAYA') return 'bg-danger/85 hover:bg-danger text-white';
    if (status === 'WASPADA') return 'bg-warn/85 hover:bg-warn text-white dark:text-canvas';
    return 'bg-safe/80 hover:bg-safe text-white dark:text-canvas';
  };

  return (
    <div className="space-y-7 t-panel-enter">
      <TopographicHero data={data} mode={mode} theme={theme} onNavigate={onNavigate} />

      {/* UNIFIED 4-METRIC FIELD INSTRUMENT STRIP */}
      <section aria-label="Ringkasan kondisi Gunung Penanggungan">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-ink">
            Kondisi puncak dan lereng saat ini
          </h2>
          <span className="text-xs text-ink-muted">
            Sumber: Open-Meteo (1.613 mdpl), BMKG Desa, dan USGS
          </span>
        </div>

        <div className="instrument-strip grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 xl:divide-x divide-line overflow-hidden">
          {/* Cuaca & Angin */}
          <div className="p-5 flex flex-col justify-between gap-4 sm:border-r xl:border-r-0 sm:border-b xl:border-b-0 border-line">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-medium text-sky">
                  Cuaca &amp; angin
                </span>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-display text-3xl font-bold tabular-nums text-ink">
                    {snap.summit_temp_c}°C
                  </span>
                  <span className="text-xs text-ink-muted">Puncak Pawitra</span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-sky/12 text-sky">
                <CloudRain className="w-4 h-4" />
              </div>
            </div>
            <div className="space-y-1.5 text-xs pt-3 border-t border-line/70">
              <div className="flex justify-between text-ink-secondary">
                <span>Hembusan angin</span>
                <strong className="font-mono-num text-ink">{snap.wind_gust_kmh} km/j</strong>
              </div>
              <div className="flex justify-between text-ink-secondary">
                <span>Jarak pandang</span>
                <strong className="font-mono-num text-ink">
                  {snap.visibility_m >= 1000 ? `${(snap.visibility_m / 1000).toFixed(1)} km` : `${snap.visibility_m} m`}
                </strong>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Hujan 24 jam</span>
                <span className="font-mono-num text-ink">{cs.rain_24h_mm} mm ({snap.rain_prob_pct}%)</span>
              </div>
            </div>
          </div>

          {/* Kelembapan & Jalur */}
          <div className="p-5 flex flex-col justify-between gap-4 sm:border-b xl:border-b-0 border-line">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-medium text-safe">
                  Kelembapan &amp; jalur
                </span>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-display text-3xl font-bold tabular-nums text-ink">
                    {snap.humidity_pct}%
                  </span>
                  <span className="text-xs text-ink-muted">
                    {snap.humidity_pct >= 90 ? 'Lembap / kabut' : snap.humidity_pct < 65 ? 'Kering' : 'Normal'}
                  </span>
                </div>
              </div>
              <div className="p-2 rounded-lg bg-safe/12 text-safe">
                <Droplets className="w-4 h-4" />
              </div>
            </div>
            <div className="space-y-1.5 text-xs pt-3 border-t border-line/70">
              <div className="flex justify-between text-ink-secondary">
                <span>Kelembapan tanah</span>
                <span className="font-mono-num font-semibold text-ink">
                  {(snap.soil_moisture * 100).toFixed(1)}% vol
                </span>
              </div>
              <div className="flex justify-between text-ink-muted">
                <span>Permukaan jalur</span>
                <span className="text-ink font-medium">
                  {snap.soil_moisture >= 0.35 ? 'Tanah basah / licin' : snap.soil_moisture >= 0.22 ? 'Lembap sedang' : 'Kering berdebu'}
                </span>
              </div>
            </div>
          </div>

          {/* Sinar Matahari & UV */}
          {(() => {
            const uvPeak = Number(data.daily_forecast_7d[0]?.uv_max ?? snap.uv_index ?? 0);
            const uvLevel =
              uvPeak >= 11
                ? 'Ekstrem'
                : uvPeak >= 8
                  ? 'Sangat tinggi'
                  : uvPeak >= 6
                    ? 'Tinggi'
                    : uvPeak >= 3
                      ? 'Sedang'
                      : 'Rendah';
            return (
              <div className="p-5 flex flex-col justify-between gap-4 sm:border-r xl:border-r-0 border-line">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-xs font-medium text-sun">
                      Sinar matahari &amp; UV
                    </span>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="font-display text-3xl font-bold tabular-nums text-ink">
                        UV {uvPeak}
                      </span>
                      <span className="text-xs text-ink-muted">{uvLevel} · puncak hari ini</span>
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-sun/14 text-sun">
                    <Sun className="w-4 h-4" />
                  </div>
                </div>
                <div className="space-y-1.5 text-xs pt-3 border-t border-line/70">
                  <div className="flex justify-between text-ink-secondary">
                    <span>UV saat ini / cerah</span>
                    <span className="font-mono-num font-semibold text-ink">
                      {snap.uv_index} / {snap.uv_clear_sky}
                    </span>
                  </div>
                  <div className="flex justify-between text-ink-muted">
                    <span>Suhu terasa &amp; awan</span>
                    <span className="font-mono-num text-ink">
                      {snap.feels_like_c}°C ({snap.cloud_cover_pct}% awan)
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Gempa & Longsor */}
          {(() => {
            const rockScore = Math.round(cs.compound_rockfall_score);
            const rockLevel =
              rockScore >= 65
                ? { label: 'Tinggi', cls: 'text-danger' }
                : rockScore >= 35
                  ? { label: 'Sedang', cls: 'text-warn' }
                  : { label: 'Rendah', cls: 'text-safe' };
            return (
              <div className="p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-xs font-medium text-warn">
                      Potensi longsor &amp; gempa
                    </span>
                    <div className="mt-1.5 flex items-baseline gap-1.5">
                      <span className="font-display text-3xl font-bold tabular-nums text-ink">
                        {rockScore}
                      </span>
                      <span className="font-mono-num text-xs text-ink-muted">/100</span>
                      <span className={`text-xs font-semibold ${rockLevel.cls}`}>
                        ({rockLevel.label})
                      </span>
                    </div>
                  </div>
                  <div
                    className={`p-2 rounded-lg ${
                      cs.nearby_felt_eq_alert
                        ? 'bg-danger/15 text-danger'
                        : 'bg-warn/12 text-warn'
                    }`}
                  >
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
                <div className="space-y-1.5 text-xs pt-3 border-t border-line/70">
                  <div className="flex justify-between text-ink-secondary">
                    <span>Gempa dekat BMKG</span>
                    <span className={`font-semibold ${cs.nearby_felt_eq_alert ? 'text-danger' : 'text-safe'}`}>
                      {cs.nearby_felt_eq_alert ? 'Peringatan aktif' : 'Aman'}
                    </span>
                  </div>
                  <div
                    className="flex justify-between gap-2 text-ink-muted"
                    title="Total gempa M ≥ 3,5 dalam radius 250 km dari Gunung Penanggungan (USGS 2021–2026)"
                  >
                    <span className="whitespace-nowrap">Riwayat 2021–2026</span>
                    <span className="font-mono-num text-ink whitespace-nowrap">
                      {data.earthquakes.usgs_stats.total_2021_2026}x ({data.earthquakes.usgs_stats.avg_per_month}/bln)
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </section>

      {/* 3-ZONE ELEVATION HAZARD MATRIX + ELEVATION PROFILE OVERLAID WITH 9 REAL INCIDENTS */}
      {data.elevation_zones && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: 3 Elevation Hazard Zones (Avalanche Canada / Mountain-Forecast style) */}
          <div className="lg:col-span-5 field-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                  <Mountain className="w-4 h-4 text-warn" />
                  Risiko Berdasarkan Zona Elevasi
                </h3>
                <p className="text-xs text-ink-muted">
                  Karakteristik bahaya Penanggungan berbeda tajam antara kaki, lereng alur air, dan puncak terbuka.
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {[...data.elevation_zones].reverse().map((z) => {
                const high = z.risk_score >= 60;
                const mid = z.risk_score >= 35;
                const pill = high
                  ? 'bg-danger/15 text-danger border-danger/35'
                  : mid
                    ? 'bg-warn/15 text-warn border-warn/35'
                    : 'bg-safe/14 text-safe border-safe/35';

                return (
                  <div key={z.zone_id} className="field-card-elevated p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {z.name}
                      </span>
                      <span className={`px-2 py-0.5 rounded border font-mono-num text-[10px] font-semibold shrink-0 ${pill}`}>
                        Skor {z.risk_score} · {z.temp_est_c}°C
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-secondary">
                      <strong>Bahaya Utama:</strong> {z.primary_hazard}
                    </p>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[10px] text-ink-muted pt-0.5 leading-snug">
                      <span>{z.landmarks}</span>
                      <span className="font-mono-num shrink-0 text-danger">
                        {z.incidents_count} insiden riil
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Elevation Profile Curve + 9 Verified Real Incident Overlay (AllTrails/CalTopo style) */}
          <div className="lg:col-span-7 field-card p-5 flex flex-col justify-between">
            <div className="mb-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Grafik Ketinggian Jalur & Sebaran 9 Titik Insiden Nyata (550m → 1.653m)
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Titik merah menandai ketinggian lokasi insiden SAR nyata (8 dari 9 insiden terjadi di atas 850 mdpl saat vegetasi terbuka / melewati alur air).
              </p>
            </div>

            <div className="h-[245px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={elevProfileData} margin={{ top: 12, right: 20, left: 26, bottom: 10 }}>
                  <defs>
                    <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#E5952E" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#3BA87C" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis
                    dataKey="checkpoint"
                    tick={{ fill: 'var(--chart-axis)', fontSize: 10 }}
                    interval={0}
                    angle={-12}
                    textAnchor="end"
                    height={48}
                  />
                  <YAxis
                    domain={[400, 1750]}
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    unit="m"
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0].payload;
                      return (
                        <div
                          className="p-2.5 rounded-lg border text-xs space-y-1 max-w-[260px]"
                          style={{
                            backgroundColor: 'var(--tooltip-bg)',
                            borderColor: 'var(--tooltip-border)',
                          }}
                        >
                          <div className="font-semibold text-[var(--text-primary)]">
                            {d.checkpoint} ({d.elev_m} mdpl · KM {d.km})
                          </div>
                          <div className="text-[var(--text-muted)]">{d.zone}</div>
                          {d.inc_label ? (
                            <div className="text-danger font-medium pt-1 border-t border-line">
                              ⚠ {d.inc_label}
                            </div>
                          ) : (
                            <div className="text-safe">✓ Tidak ada catatan insiden fatal</div>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="elev_m"
                    name="Elevasi Jalur"
                    stroke="#E5952E"
                    strokeWidth={2.2}
                    fill="url(#elevFill)"
                  />
                  <Scatter
                    dataKey="incidentElev"
                    name="Titik Rawan Insiden Riil"
                    fill="#DC4C3E"
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* 72-HOUR SUMMIT WEATHER WINDOW HEATMAP + LIVE INSPECTOR */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 field-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Jendela Waktu Aman Mendaki (Summit Weather Window · 72 Jam)
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Klik sel jam untuk melihat detail hujan, kabut (jarak pandang), angin, kelembapan, & UV riil.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-safe/80" /> Ideal
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-warn/85" /> Waspada
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-danger/90" /> Bahaya
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[640px] space-y-2">
              <div className="grid grid-cols-[88px_repeat(24,minmax(0,1fr))] gap-1 text-[10px] font-mono-num text-[var(--text-muted)]">
                <span>Hari / Jam</span>
                {Array.from({ length: 24 }, (_, h) => (
                  <span key={h} className="text-center">
                    {String(h).padStart(2, '0')}
                  </span>
                ))}
              </div>
              {heatmapDays.map((day) => (
                <div
                  key={day.date}
                  className="grid grid-cols-[88px_repeat(24,minmax(0,1fr))] gap-1 items-center"
                >
                  <span className="text-xs font-medium text-[var(--text-secondary)] truncate pr-1">
                    {day.label}
                  </span>
                  {day.hours.map((h) => {
                    const isSelected = selectedHourIdx === h.globalIdx;
                    return (
                      <button
                        key={h.datetime}
                        type="button"
                        onClick={() => setSelectedHourIdx(h.globalIdx)}
                        aria-label={`${day.label} pukul ${String(h.hour).padStart(2, '0')}:00 WIB, skor risiko ${Math.round(h.hazard_score)}, status ${h.window_status}`}
                        aria-pressed={isSelected}
                        title={`${day.label} ${String(h.hour).padStart(2, '0')}:00 · Skor ${h.hazard_score} (${h.window_status})`}
                        className={`h-7 rounded-[4px] font-mono-num text-[10px] font-semibold transition-transform cursor-pointer ${cellColor(h.window_status)} ${
                          isSelected ? 'ring-2 ring-[var(--text-primary)] scale-110 z-10' : ''
                        }`}
                      >
                        {Math.round(h.hazard_score)}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Inspected Hour Detail Strip */}
          <div className="mt-4 pt-3.5 border-t border-line grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <div>
              <div className="text-ink-muted">Slot Dipilih</div>
              <div className="font-mono-num font-semibold text-ink">
                {inspectedHour.day_label} · {String(inspectedHour.hour).padStart(2, '0')}:00
              </div>
            </div>
            <div>
              <div className="text-ink-muted">Hujan & Peluang</div>
              <div className="font-mono-num font-semibold text-sky">
                {inspectedHour.precipitation_mm} mm ({inspectedHour.rain_prob_pct}%)
              </div>
            </div>
            <div>
              <div className="text-ink-muted">Kelembapan</div>
              <div className="font-mono-num font-semibold text-safe">
                {inspectedHour.humidity_pct}% · Soil {(inspectedHour.soil_moisture * 100).toFixed(0)}%
              </div>
            </div>
            <div>
              <div className="text-ink-muted">Jarak Pandang</div>
              <div className="font-mono-num font-semibold text-ink">
                {inspectedHour.visibility_m >= 1000
                  ? `${(inspectedHour.visibility_m / 1000).toFixed(1)} km`
                  : `${inspectedHour.visibility_m} m (Kabut)`}
              </div>
            </div>
            <div>
              <div className="text-ink-muted">Hembusan Angin</div>
              <div className="font-mono-num font-semibold text-ink">
                {inspectedHour.wind_gust_kmh} km/j
              </div>
            </div>
            <div>
              <div className="text-ink-muted">UV & Suhu Puncak</div>
              <div className="font-mono-num font-semibold text-sun">
                UV {inspectedHour.uv_index} · {inspectedHour.summit_temp_c}°C
              </div>
            </div>
          </div>
        </div>

        {/* Right: BMKG Official Live Basecamp Village Selector */}
        <div className="lg:col-span-4 field-card p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-semibold text-ink">
                Cuaca Resmi BMKG per Desa Basecamp
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5 mb-4">
              {villageNames.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setSelectedVillage(v)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    selectedVillage === v
                      ? 'bg-warn/15 border-warn/50 text-warn font-semibold'
                      : 'surface-inset text-ink-secondary hover:text-ink'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>

            {activeVillage && (
              <div className="space-y-3">
                <div className="field-card-elevated p-3.5 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-mono-num text-ink-muted">
                      ADM4 {activeVillage.adm4} · Desa {selectedVillage}
                    </div>
                    <div className="text-lg font-semibold text-ink mt-0.5">
                      {activeVillage.latest.weather_desc}
                    </div>
                    <div className="text-xs text-ink-secondary mt-0.5">
                      RH {activeVillage.latest.humidity_pct}% · Angin {activeVillage.latest.wind_speed_kmh} km/j ({activeVillage.latest.wind_dir})
                    </div>
                  </div>
                  <div className="font-mono-num text-3xl font-semibold text-sky">
                    {activeVillage.latest.temp_c}°C
                  </div>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {activeVillage.slots.slice(0, 6).map((slot) => (
                    <div
                      key={slot.datetime}
                      className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-md surface-inset"
                    >
                      <span className="font-mono-num text-[var(--text-muted)]">
                        {slot.datetime.slice(5, 16)}
                      </span>
                      <span className="text-[var(--text-primary)] truncate max-w-[120px]">
                        {slot.weather_desc}
                      </span>
                      <span className="font-mono-num text-[var(--text-secondary)]">
                        {slot.temp_c}°C · {slot.humidity_pct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] flex items-center justify-between">
            <span>Gempa Dirasakan BMKG Terbaru:</span>
            <span className="font-mono-num text-[var(--text-secondary)]">
              {eqLatestJatim ? `M${eqLatestJatim.magnitude} (${eqLatestJatim.distance_km} km)` : 'N/A'}
            </span>
          </div>
        </div>
      </section>

      {/* 24H UV & HUMIDITY CURVE + ELEVATION PROFILE PER POS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 field-card p-5">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Grafik Terik Matahari (UV Aktual vs Langit Cerah) & Kelembapan 24 Jam
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Indeks UV riil memperhitungkan tutupan awan aktual dibandingkan kondisi langit cerah.
            </p>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={next24} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="uvGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#E3B63D" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#E3B63D" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="hour" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} interval={3} />
                <YAxis yAxisId="uv" tick={{ fill: '#E3B63D', fontSize: 11 }} domain={[0, 14]} />
                <YAxis yAxisId="rh" orientation="right" tick={{ fill: '#3BA87C', fontSize: 11 }} domain={[30, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--tooltip-bg)',
                    borderColor: 'var(--tooltip-border)',
                    borderRadius: 8,
                    fontSize: 12,
                  }}
                />
                <Area
                  yAxisId="uv"
                  type="monotone"
                  dataKey="uvClear"
                  name="UV Langit Cerah"
                  stroke="#8D8256"
                  strokeDasharray="4 4"
                  fill="none"
                />
                <Area
                  yAxisId="uv"
                  type="monotone"
                  dataKey="uv"
                  name="UV Riil (Berawan)"
                  stroke="#E3B63D"
                  strokeWidth={2}
                  fill="url(#uvGrad)"
                />
                <Line
                  yAxisId="rh"
                  type="monotone"
                  dataKey="rh"
                  name="Kelembapan (%)"
                  stroke="#3BA87C"
                  strokeWidth={2}
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Altitude Checkpoint Table */}
        <div className="lg:col-span-6 field-card p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                Tabel Ketinggian & Perkiraan Suhu per Pos
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Data ketinggian OpenStreetMap · penurunan −0,65°C tiap naik 100m + efek angin puncak.
              </p>
            </div>
            <Thermometer className="w-4 h-4 text-warn" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-line text-ink-muted text-left">
                  <th className="py-2 pr-2 font-medium">Pos / Titik</th>
                  <th className="py-2 px-2 font-medium">Elevasi</th>
                  <th className="py-2 px-2 font-medium">Terasa</th>
                  <th className="py-2 px-2 font-medium">Angin</th>
                  <th className="py-2 px-2 font-medium">Air</th>
                  <th className="py-2 pl-2 font-medium text-right">Hipotermia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {data.altitude_stations.map((st) => (
                  <tr key={st.name} className="hover:bg-surface-hover/60">
                    <td className="py-2 pr-2 font-medium text-ink">{st.name}</td>
                    <td className="py-2 px-2 font-mono-num text-ink-secondary">{st.elev_m}m</td>
                    <td className="py-2 px-2 font-mono-num text-sky font-semibold">{st.feels_like_c}°C</td>
                    <td className="py-2 px-2 font-mono-num text-ink-secondary">{st.wind_gust_kmh} km/j</td>
                    <td className="py-2 px-2 text-ink-muted">{st.water}</td>
                    <td className="py-2 pl-2 text-right">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          st.hypothermia_risk === 'Tinggi'
                            ? 'bg-danger/16 text-danger'
                            : st.hypothermia_risk === 'Sedang'
                              ? 'bg-warn/16 text-warn'
                              : 'bg-safe/14 text-safe'
                        }`}
                      >
                        {st.hypothermia_risk}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* MODE-AWARE TACTICAL ACTION STRIP */}
      <section className="field-card p-5">
        <div className="flex items-center gap-2 mb-3">
          {mode === 'sar' ? (
            <AlertTriangle className="w-4 h-4 text-warn" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-safe" />
          )}
          <h3 className="text-base font-semibold text-ink">
            {mode === 'sar'
              ? 'Protokol kesiapsiagaan lapangan (Posko SAR)'
              : 'Panduan keselamatan praktis untuk pendaki'}
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
          {mode === 'sar' ? (
            <>
              <div className="field-card-elevated p-3.5">
                <div className="font-semibold text-warn mb-1">Penempatan Petugas & Titik Rawan Insiden</div>
                <p className="text-ink-secondary">
                  Prioritaskan pemantauan di <strong>Coban Watu Talang</strong> (jalur Jolotundo/Bekel) saat hujan &gt;25 mm dan <strong>Latar Pawitra / Sumber Lumpang</strong> saat indeks terik tinggi (&gt;10 jam penyinaran).
                </p>
              </div>
              <div className="field-card-elevated p-3.5">
                <div className="font-semibold text-sky mb-1">Koordinasi Cuaca & Cek Perlengkapan Basecamp</div>
                <p className="text-ink-secondary">
                  Sinkronkan peringatan BMKG Desa <strong>Tamiajeng, Seloliman, Kedungudi</strong>. Wajibkan cek logistik air minimal 2L untuk pendaki <em>tektok</em> guna mencegah dehidrasi ekstrem.
                </p>
              </div>
              <div className="field-card-elevated p-3.5">
                <div className="font-semibold text-safe mb-1">Waspada Gempa Saat Tanah Basah</div>
                <p className="text-ink-secondary">
                  Kelembapan tanah saat ini <strong className="font-mono-num">{(snap.soil_moisture * 100).toFixed(1)}%</strong>. Jika muncul gempa M ≥ 4,0 dalam 180 km, segera keluarkan imbauan waspada longsor dan batu jatuh selama 48 jam.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="field-card-elevated p-3.5">
                <div className="font-semibold text-sun mb-1">Manajemen Air & Paparan Terik</div>
                <p className="text-ink-secondary">
                  Dari Pos 3 hingga Puncak Pawitra <strong>tidak ada naungan pohon dan tidak ada sumber air</strong>. Bawa minimal 2–3 liter air (elektrolit) + topi/sunscreen saat UV ≥ 7.
                </p>
              </div>
              <div className="field-card-elevated p-3.5">
                <div className="font-semibold text-sky mb-1">Antisipasi Kabut & Hipotermia</div>
                <p className="text-ink-secondary">
                  Kelembapan puncak di atas 90% cepat menurunkan suhu tubuh saat berangin. Siapkan jas hujan, <em>emergency blanket</em>, dan gunakan peta offline sebelum kabut sore turun.
                </p>
              </div>
              <div className="field-card-elevated p-3.5">
                <div className="font-semibold text-danger mb-1">Aturan Watu Talang & Jalur Curam</div>
                <p className="text-ink-secondary">
                  Jangan memaksakan menyeberangi alur <strong>Watu Talang</strong> saat hujan lebat di puncak. Pastikan waktu turun sebelum gelap dan lapor keluar di pos registrasi.
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 12-MONTH SEASONAL HIKING GUIDE */}
      {Array.isArray(data.seasonal_calendar) && data.seasonal_calendar.length > 0 && (
        <section className="field-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-base font-semibold text-ink flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-safe" />
                Kalender Musim Pendakian Penanggungan (Rata-Rata Iklim 5 Tahun)
              </h3>
              <p className="text-xs text-ink-muted">
                Panduan memilih bulan terbaik mendaki: puncak musim hujan &amp; banjir (Nov–Mar), musim relatif ideal (Mei–Jun), hingga puncak kemarau &amp; terik (Jul–Okt).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5">
            {data.seasonal_calendar.map((m) => {
              const badgeColor =
                m.dominant_hazard === 'Banjir & Longsor'
                  ? 'border-danger/35 bg-danger/12 text-danger'
                  : m.dominant_hazard === 'Karhutla & Dehidrasi'
                    ? 'border-warn/35 bg-warn/12 text-warn'
                    : m.dominant_hazard === 'Kabut & Hipotermia'
                      ? 'border-sky/35 bg-sky/12 text-sky'
                      : 'border-safe/35 bg-safe/12 text-safe';
              return (
                <div key={m.month} className="field-card-elevated p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-[var(--text-primary)]">{m.month}</span>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{m.avg_rain_mm}mm</span>
                  </div>
                  <div className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${badgeColor}`}>
                    {m.dominant_hazard}
                  </div>
                  <div className="text-[11px] font-mono-num text-[var(--text-secondary)] space-y-0.5 pt-1">
                    <div className="flex justify-between">
                      <span>Terik</span>
                      <span>{m.avg_sunshine_hrs}j/hr</span>
                    </div>
                    <div className="flex justify-between">
                      <span>RH</span>
                      <span>{m.avg_humidity_pct}%</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Kering</span>
                      <span>{m.avg_max_dry_streak} hr</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
