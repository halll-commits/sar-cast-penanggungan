import { useMemo, useState } from 'react';
import { Compass, Droplets, Backpack, Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';

const TRAILS = {
  Tamiajeng: {
    name: 'Via Tamiajeng (Trawas)',
    startElev: 662,
    ascentHours: 4,
    descentHours: 2.5,
    difficulty: 'Menengah · Paling Populer',
    waterNote: 'Hanya di Basecamp / warung awal Pos 1–2; Pos 3 ke atas tidak ada sumber air.',
    stops: [
      { label: 'Basecamp Tamiajeng', elev: 678, offsetHr: 0 },
      { label: 'Pos 2 & Pos 3', elev: 827, offsetHr: 1.5 },
      { label: 'Pos 4 (Hutan Terbuka)', elev: 1075, offsetHr: 2.5 },
      { label: 'Puncak Bayangan', elev: 1237, offsetHr: 3 },
      { label: 'Puncak Pawitra (Summit)', elev: 1653, offsetHr: 4 },
    ],
  },
  Jolotundo: {
    name: 'Via Jolotundo / Seloliman',
    startElev: 477,
    ascentHours: 5.5,
    descentHours: 3.5,
    difficulty: 'Tantangan · Jalur Candi & Gunung Bekel',
    waterNote: 'Waspada alur banjir musiman Watu Talang saat hujan deras sore hari!',
    stops: [
      { label: 'Basecamp Jolotundo', elev: 477, offsetHr: 0 },
      { label: 'Alur Watu Talang', elev: 850, offsetHr: 2 },
      { label: 'Kompleks Candi & Gunung Bekel', elev: 1268, offsetHr: 4 },
      { label: 'Puncak Pawitra (Summit)', elev: 1653, offsetHr: 5.5 },
    ],
  },
  Kedungudi: {
    name: 'Via Kedungudi (Trawas)',
    startElev: 529,
    ascentHours: 5,
    descentHours: 3,
    difficulty: 'Menengah–Berat · Bertemu Jalur Candi',
    waterNote: 'Minim sumber air setelah melewati area ladang warga.',
    stops: [
      { label: 'Basecamp Kedungudi', elev: 529, offsetHr: 0 },
      { label: 'Candi Sinta / Candi Naga', elev: 1148, offsetHr: 3 },
      { label: 'Puncak Pawitra (Summit)', elev: 1653, offsetHr: 5 },
    ],
  },
  Kunjorowesi: {
    name: 'Via Kunjorowesi / Telogo (Ngoro)',
    startElev: 711,
    ascentHours: 4.5,
    descentHours: 3,
    difficulty: 'Terjal · Rawan Kabut & Disorientasi Sore',
    waterNote: 'Tidak ada sumber air di jalur; perhatikan percabangan arah Wonosunyo saat berkabut.',
    stops: [
      { label: 'Basecamp Telogo', elev: 711, offsetHr: 0 },
      { label: 'Lereng Utara / Savana', elev: 1250, offsetHr: 2.5 },
      { label: 'Puncak Pawitra (Summit)', elev: 1653, offsetHr: 4.5 },
    ],
  },
  SumberLumpang: {
    name: 'Via Sumber Lumpang (Trawas)',
    startElev: 690,
    ascentHours: 4.5,
    descentHours: 3,
    difficulty: 'Curam · Risiko dehidrasi & tebing terjal',
    waterNote: 'Jalur terbuka terik tanpa sumber air di atas; wajib cek kondisi fisik & bawa air ekstra.',
    stops: [
      { label: 'Basecamp Sumber Lumpang', elev: 690, offsetHr: 0 },
      { label: 'Punggungan Menuju Latar', elev: 1280, offsetHr: 2.5 },
      { label: 'Latar Pawitra → Puncak', elev: 1653, offsetHr: 4.5 },
    ],
  },
  Genting: {
    name: 'Via Genting (Wotanmasjedong)',
    startElev: 384,
    ascentHours: 5.5,
    descentHours: 3.5,
    difficulty: 'Panjang · Jalur utara penuh candi',
    waterNote: 'Sumber air hanya di permukiman Genting; tanjakan panjang di sisi utara tanpa warung.',
    stops: [
      { label: 'Basecamp & Pos 1 Genting', elev: 384, offsetHr: 0 },
      { label: 'Pos 2 Watu Prasasti', elev: 685, offsetHr: 1.5 },
      { label: 'Pos 3 Candi Tumpak Wolu', elev: 1040, offsetHr: 3 },
      { label: 'Camp Pertemuan Sabuk Utara', elev: 1260, offsetHr: 4 },
      { label: 'Puncak Pawitra (Summit)', elev: 1653, offsetHr: 5.5 },
    ],
  },
};

export default function HikePlannerTab({ data }) {
  const [trailKey, setTrailKey] = useState('Tamiajeng');
  const [hikeMode, setHikeMode] = useState('tektok');
  const [dayIdx, setDayIdx] = useState(0);
  const [startHour, setStartHour] = useState(5);
  const [groupSize, setGroupSize] = useState(4);

  const trail = TRAILS[trailKey];
  const dayOptions = data.daily_forecast_7d;

  const plan = useMemo(() => {
    const startGlobalIdx = Math.min(
      data.hourly_forecast_7d.length - 1,
      dayIdx * 24 + startHour
    );
    const totalDuration =
      hikeMode === 'tektok'
        ? Math.ceil(trail.ascentHours + trail.descentHours)
        : Math.ceil(trail.ascentHours + 14 + trail.descentHours);

    const timeline = trail.stops.map((st) => {
      const wholeHr = Math.floor(st.offsetHr);
      const mins = Math.round((st.offsetHr - wholeHr) * 60);
      const idx = Math.min(
        data.hourly_forecast_7d.length - 1,
        startGlobalIdx + wholeHr
      );
      const wx = data.hourly_forecast_7d[idx];
      // Anchor summit temperature to realistic mountain lapse rate (-0.65°C/100m + summit open-ridge wind chill)
      // Reference base temperature at 678m using diurnal curve, then cool consistently with altitude
      const baseAt678 = wx.temp_c + ((1613 - 678) / 100) * 0.65;
      const windChill = st.elev >= 1200 ? 0.12 * Math.max(0, wx.wind_gust_kmh - 8) : 0;
      const tempElev = +(baseAt678 - ((st.elev - 678) / 100) * 0.65 - windChill - (st.elev >= 1500 ? 2.8 : st.elev >= 1200 ? 1.2 : 0)).toFixed(1);
      return {
        ...st,
        eta: `${wx.day_label} ${String(wx.hour).padStart(2, '0')}:${String(mins).padStart(2, '0')}`,
        tempElev,
        rainMm: wx.precipitation_mm,
        rainProb: wx.rain_prob_pct,
        visM: wx.visibility_m,
        uv: wx.uv_index,
        rh: wx.humidity_pct,
        gust: wx.wind_gust_kmh,
        status: wx.window_status,
        score: wx.hazard_score,
      };
    });

    const maxScore = Math.max(...timeline.map((t) => t.score));
    const maxUv = Math.max(...timeline.map((t) => t.uv));
    const maxRain = Math.max(...timeline.map((t) => t.rainMm));
    const minTemp = Math.min(...timeline.map((t) => t.tempElev));
    const minVis = Math.min(...timeline.map((t) => t.visM));
    const maxGust = Math.max(...timeline.map((t) => t.gust));

    // Water need calculation (liters/person): base + duration + heat/UV penalty
    const baseWater = hikeMode === 'tektok' ? 2.2 : 3.8;
    const heatExtra = maxUv >= 7 ? 0.8 : maxUv >= 4 ? 0.4 : 0;
    const waterPerPerson = +(baseWater + heatExtra + (trail.ascentHours - 4) * 0.25).toFixed(1);

    const checklist = [
      { item: `Air minum minimal ${waterPerPerson} L/orang (+ oralit/elektrolit)`, priority: 'Wajib', reason: 'Pos 3 hingga Puncak Pawitra tidak memiliki sumber air.' },
      { item: 'Peta offline (GPX/OSM) & headlamp + baterai cadangan', priority: 'Wajib', reason: minVis < 1000 ? `Potensi kabut tebal (${minVis}m) di jalur.` : 'Standar keselamatan navigasi.' },
      { item: 'Jas hujan setelan (bukan ponco tipis) & drybag', priority: maxRain > 0.5 ? 'Wajib' : 'Disarankan', reason: maxRain > 0.5 ? `Terdeteksi hujan hingga ${maxRain} mm/jam.` : 'Antisipasi perubahan cuaca cepat lereng gunung.' },
      { item: 'Jaket tahan angin/hangat & selimut darurat', priority: minTemp < 16 || hikeMode === 'camp' ? 'Wajib' : 'Disarankan', reason: `Estimasi suhu minimum ${minTemp}°C, hembusan angin ${maxGust} km/j.` },
      { item: 'Sunscreen SPF 30+, topi rimba, kacamata UV', priority: maxUv >= 6 ? 'Wajib' : 'Disarankan', reason: `Indeks UV riil mencapai ${maxUv} di jalur terbuka tanpa naungan.` },
    ];

    if (trailKey === 'Jolotundo' && maxRain >= 2) {
      checklist.unshift({
        item: 'HINDARI menyeberang Coban Watu Talang saat hujan deras!',
        priority: 'Kritis',
        reason: 'Alur Watu Talang adalah titik banjir bandang (insiden 6 Des 2024).',
      });
    }

    const verdict =
      maxScore >= 55
        ? { label: 'TIDAK DISARANKAN (TUNDA)', color: 'text-danger bg-danger/12 border-danger/35' }
        : maxScore >= 28
          ? { label: 'BERANGKAT DENGAN WASPADA', color: 'text-warn bg-warn/14 border-warn/35' }
          : { label: 'AMAN / IDEAL', color: 'text-safe bg-safe/12 border-safe/35' };

    return { timeline, totalDuration, waterPerPerson, checklist, verdict, maxScore, maxUv, minTemp, minVis };
  }, [trail, hikeMode, dayIdx, startHour, data.hourly_forecast_7d, trailKey]);

  return (
    <div className="space-y-6 t-panel-enter">
      {/* Controls */}
      <section className="field-card p-5 md:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-safe" />
            <h2 className="text-lg font-bold text-ink">
              Rencana Pendakian Gunung Penanggungan
            </h2>
          </div>
          <span className="text-xs text-ink-muted">
            Berdasarkan prakiraan cuaca live 7 hari (6 jalur resmi)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 text-xs">
          <div>
            <label className="block text-ink-muted mb-1.5 font-medium">Pilih jalur pendakian</label>
            <select
              value={trailKey}
              onChange={(e) => setTrailKey(e.target.value)}
              className="w-full rounded-lg surface-inset px-3 py-2 text-ink focus:outline-none focus:border-line-strong"
            >
              {Object.entries(TRAILS).map(([k, t]) => (
                <option key={k} value={k}>{t.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-ink-muted mb-1.5 font-medium">Mode pendakian</label>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'tektok', label: 'Tektok' },
                { id: 'camp', label: 'Camp (1M)' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setHikeMode(m.id)}
                  className={`py-2 rounded-lg border font-semibold cursor-pointer transition-colors ${
                    hikeMode === m.id
                      ? 'bg-safe/14 border-safe/50 text-safe'
                      : 'surface-inset text-ink-secondary hover:text-ink'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-ink-muted mb-1.5 font-medium">Tanggal berangkat</label>
            <select
              value={dayIdx}
              onChange={(e) => setDayIdx(Number(e.target.value))}
              className="w-full rounded-lg surface-inset px-3 py-2 text-ink focus:outline-none focus:border-line-strong"
            >
              {dayOptions.map((d, i) => (
                <option key={d.date} value={i}>
                  {d.day_label} (Hujan {d.rain_sum_mm} mm)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-ink-muted mb-1.5 font-medium">
              Jam start (WIB): <strong className="font-mono-num text-ink">{String(startHour).padStart(2, '0')}:00</strong>
            </label>
            <input
              type="range"
              min={0}
              max={22}
              value={startHour}
              onChange={(e) => setStartHour(Number(e.target.value))}
              className="w-full accent-warn mt-2"
            />
          </div>

          <div>
            <label className="block text-ink-muted mb-1.5 font-medium">
              Jumlah anggota: <strong className="font-mono-num text-ink">{groupSize} orang</strong>
            </label>
            <input
              type="range"
              min={1}
              max={15}
              value={groupSize}
              onChange={(e) => setGroupSize(Number(e.target.value))}
              className="w-full accent-safe mt-2"
            />
          </div>
        </div>
      </section>

      {/* Unified Summary Strip: Verdict + Water Calculator + Extremes */}
      <section className="instrument-strip grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line overflow-hidden">
        <div className="p-5">
          <div className="text-xs font-medium text-ink-muted">Kelayakan rencana</div>
          <div className="mt-2">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${plan.verdict.color}`}>
              {plan.maxScore >= 55 ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {plan.verdict.label}
            </span>
          </div>
          <p className="mt-2.5 text-xs text-ink-secondary">
            {trail.difficulty} — estimasi total {plan.totalDuration} jam PP.
          </p>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-sky">
            <span>Kebutuhan air minum</span>
            <Droplets className="w-4 h-4" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-display text-3xl font-bold tabular-nums text-ink whitespace-nowrap">{plan.waterPerPerson} L</span>
            <span className="text-xs text-ink-muted">/ orang ({(plan.waterPerPerson * groupSize).toFixed(1)} L total tim)</span>
          </div>
          <p className="mt-1.5 text-[11px] text-ink-secondary leading-relaxed">{trail.waterNote}</p>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-ink-muted">Kondisi ekstrem di jadwal ini</div>
          <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs font-mono-num">
            <div>
              <div className="text-[11px] text-ink-muted font-sans">Min suhu</div>
              <div className="text-base font-semibold text-sky mt-0.5">{plan.minTemp}°C</div>
            </div>
            <div>
              <div className="text-[11px] text-ink-muted font-sans">Max UV</div>
              <div className="text-base font-semibold text-sun mt-0.5">UV {plan.maxUv}</div>
            </div>
            <div>
              <div className="text-[11px] text-ink-muted font-sans">Min pandang</div>
              <div className="text-base font-semibold text-ink mt-0.5">
                {plan.minVis >= 1000 ? `${(plan.minVis / 1000).toFixed(1)} km` : `${plan.minVis} m`}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Checkpoint Weather Timeline + Dynamic Gear Checklist (with Tailwind v4 @container) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 field-card p-5 @container">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-warn" />
            <h3 className="text-base font-semibold text-ink">
              Timeline Cuaca per Pos ({trail.name})
            </h3>
          </div>
          <div className="space-y-2.5">
            {plan.timeline.map((step, i) => (
              <div
                key={step.label}
                className="field-card-elevated p-3.5 grid grid-cols-1 @xl:grid-cols-[minmax(0,1fr)_auto] gap-2.5 items-center"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-inset text-warn border border-line shrink-0">
                      {i + 1}
                    </span>
                    <span className="font-semibold text-sm text-ink truncate">{step.label}</span>
                    <span className="font-mono-num text-xs text-ink-muted shrink-0">{step.elev} mdpl</span>
                  </div>
                  <div className="text-xs text-ink-secondary mt-1 font-mono-num">
                    ETA: {step.eta} WIB
                  </div>
                </div>
                <div className="flex items-center justify-between @xl:justify-end gap-2.5 text-xs font-mono-num shrink-0 whitespace-nowrap">
                  <span className="text-sky">{step.tempElev}°C</span>
                  <span className="text-ink-secondary">Hujan {step.rainMm}mm ({step.rainProb}%)</span>
                  <span className="text-safe">RH {step.rh}%</span>
                  <span className="text-sun">UV {step.uv}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      step.status === 'BAHAYA'
                        ? 'bg-danger/15 text-danger'
                        : step.status === 'WASPADA'
                          ? 'bg-warn/15 text-warn'
                          : 'bg-safe/14 text-safe'
                    }`}
                  >
                    {step.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 field-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Backpack className="w-4 h-4 text-safe" />
            <h3 className="text-base font-semibold text-ink">
              Checklist Logistik Dinamis
            </h3>
          </div>
          <div className="space-y-2.5">
            {plan.checklist.map((c) => (
              <div key={c.item} className="field-card-elevated p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-ink">{c.item}</span>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold ${
                      c.priority === 'Kritis'
                        ? 'bg-danger/18 text-danger'
                        : c.priority === 'Wajib'
                          ? 'bg-warn/16 text-warn'
                          : 'bg-safe/14 text-safe'
                    }`}
                  >
                    {c.priority}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-ink-muted">{c.reason}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
