import { useState } from 'react';
import { Copy, Check, ShieldAlert, Compass, CheckCircle2, AlertTriangle } from 'lucide-react';

export default function TopographicHero({ data, mode, theme = 'light', onNavigate }) {
  const [copied, setCopied] = useState(false);
  const { current_status: cs, meta, bmkg_villages } = data;
  const snap = cs.snapshot;
  const tamiajeng = bmkg_villages?.Tamiajeng?.latest;
  const isLight = theme === 'light';

  const isHigh = cs.risk_level === 'SIAGA TINGGI';
  const isMid = cs.risk_level === 'WASPADA';

  const statusMeta = isHigh
    ? {
        label: 'Siaga tinggi',
        note: 'Tunda pendakian hingga cuaca mereda.',
        barClass: 'bg-danger',
        pillClass: 'bg-danger/12 text-danger border-danger/35',
        Icon: ShieldAlert,
      }
    : isMid
      ? {
          label: 'Perlu waspada',
          note: 'Bawa jas hujan, jaket hangat, dan air minimal 2,5 L.',
          barClass: 'bg-warn',
          pillClass: 'bg-warn/14 text-warn border-warn/35',
          Icon: AlertTriangle,
        }
      : {
          label: 'Kondisi aman',
          note: 'Tetap bawa air cukup dan pantau kabut sore.',
          barClass: 'bg-safe',
          pillClass: 'bg-safe/12 text-safe border-safe/35',
          Icon: CheckCircle2,
        };

  const StatusIcon = statusMeta.Icon;

  const riskBand = (score) => {
    const val = Math.round(Number(score) || 0);
    if (val >= 65) return { label: 'Tinggi', cls: 'text-danger', val };
    if (val >= 35) return { label: 'Sedang', cls: 'text-warn', val };
    return { label: 'Rendah', cls: 'text-safe', val };
  };

  const factorItems = [
    { name: 'Hujan & angin', ...riskBand(cs.pillar_scores.cuaca) },
    { name: 'Kabut & dingin', ...riskBand(cs.pillar_scores.kelembapan) },
    { name: 'Terik UV', ...riskBand(cs.pillar_scores.matahari_uv) },
    { name: 'Longsor & gempa', ...riskBand(cs.pillar_scores.gempa_longsor) },
  ];

  const handleCopyBrief = () => {
    const lines = [
      `[SAR-CAST PENANGGUNGAN | ${cs.risk_level}]`,
      `Pembaruan: ${meta.generated_at} | Indeks Risiko: ${cs.overall_risk_score}/100`,
      `• Puncak Pawitra (1.653m): ${snap.summit_temp_c}°C, RH ${snap.humidity_pct}%, Angin ${snap.wind_gust_kmh} km/j, Jarak Pandang ${Math.round(snap.visibility_m)}m, UV ${snap.uv_index}`,
      tamiajeng
        ? `• Basecamp Tamiajeng (BMKG): ${tamiajeng.weather_desc}, ${tamiajeng.temp_c}°C, RH ${tamiajeng.humidity_pct}%`
        : null,
      `• Hujan 24 Jam: ${cs.rain_24h_mm} mm | Risiko Gempa/Longsor: ${cs.compound_rockfall_score}/100`,
      mode === 'sar'
        ? `• Arahan Posko: ${isHigh ? 'Siagakan tim rescue penuh & pantau alur Watu Talang.' : isMid ? 'Siagakan 3-5 personel pos Tamiajeng & pantau debit air.' : 'Patroli standar & cek logistik pendaki di basecamp.'}`
        : `• Arahan Pendaki: ${statusMeta.note}`,
    ]
      .filter(Boolean)
      .join('\n');

    navigator.clipboard?.writeText(lines);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <section className="relative overflow-hidden rounded-2xl border border-line bg-surface lg:bg-inset dark:lg:bg-canvas transition-colors duration-200">
      {/* Bespoke Cartographic Contour Artwork — Desktop (lg+) only so mobile/tablet text never collides */}
      <svg
        className="pointer-events-none hidden lg:block absolute inset-0 h-full w-full"
        viewBox="0 0 1280 340"
        preserveAspectRatio="xMaxYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="pawitraTopoGlow" cx="78%" cy="46%" r="38%">
            <stop offset="0%" stopColor={isLight ? '#187953' : '#4CC294'} stopOpacity={isLight ? '0.14' : '0.16'} />
            <stop offset="55%" stopColor={isLight ? '#C87619' : '#EBA03B'} stopOpacity={isLight ? '0.07' : '0.08'} />
            <stop offset="100%" stopColor={isLight ? '#E9EFEA' : '#12191E'} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="bulletinScrim" x1="0%" y1="0%" x2="68%" y2="0%">
            <stop offset="0%" stopColor={isLight ? '#FFFFFF' : '#161D22'} stopOpacity="0.98" />
            <stop offset="56%" stopColor={isLight ? '#FFFFFF' : '#161D22'} stopOpacity={isLight ? '0.88' : '0.84'} />
            <stop offset="100%" stopColor={isLight ? '#E9EFEA' : '#12191E'} stopOpacity="0" />
          </linearGradient>
        </defs>

        <rect width="1280" height="340" fill={isLight ? '#E9EFEA' : '#12191E'} />
        <rect width="1280" height="340" fill="url(#pawitraTopoGlow)" />

        {/* Subtle Survey Grid */}
        <g stroke={isLight ? '#C6D4CC' : '#223038'} strokeWidth="0.6" opacity={isLight ? '0.65' : '0.5'}>
          {[160, 320, 480, 640, 800, 960, 1120].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="340" />
          ))}
          {[85, 170, 255].map((y) => (
            <line key={y} x1="0" y1={y} x2="1280" y2={y} />
          ))}
        </g>

        {/* Concentric Elevation Contour Rings — Puncak Pawitra (right-center) */}
        <g fill="none" stroke={isLight ? '#9CB0A6' : '#3C5058'} strokeWidth="1" opacity={isLight ? '0.65' : '0.58'}>
          <ellipse cx="980" cy="168" rx="310" ry="188" />
          <ellipse cx="980" cy="168" rx="262" ry="156" />
          <ellipse cx="983" cy="166" rx="216" ry="126" />
          <ellipse cx="986" cy="164" rx="172" ry="98" stroke={isLight ? '#7A998C' : '#4E6B64'} />
          <ellipse cx="989" cy="162" rx="130" ry="74" stroke={isLight ? '#5C8574' : '#5F8275'} />
          <ellipse cx="992" cy="160" rx="90" ry="51" stroke={isLight ? '#3B7861' : '#6F9885'} />
          <ellipse cx="995" cy="158" rx="54" ry="30" stroke={isLight ? '#B86C0E' : '#C88E3F'} strokeWidth="1.2" />
          <ellipse cx="997" cy="156" rx="24" ry="14" stroke={isLight ? '#C87619' : '#EBA03B'} strokeWidth="1.4" opacity="0.95" />
        </g>

        {/* Satellite Peak Contour — Gunung Bekel */}
        <g fill="none" stroke={isLight ? '#9DB0A6' : '#3B4D55'} strokeWidth="0.95" opacity="0.62">
          <ellipse cx="770" cy="198" rx="108" ry="62" />
          <ellipse cx="770" cy="198" rx="68" ry="39" />
          <ellipse cx="770" cy="198" rx="34" ry="20" stroke={isLight ? '#618477' : '#65807A'} />
        </g>

        {/* Ridgeline Elevation Silhouette */}
        <path
          d="M 590 340 L 685 262 L 770 194 L 845 220 L 915 156 L 997 104 L 1076 164 L 1152 232 L 1280 296 L 1280 340 Z"
          fill={isLight ? '#DCE5DF' : '#182228'}
          fillOpacity={isLight ? '0.78' : '0.72'}
          stroke={isLight ? '#187953' : '#4CC294'}
          strokeOpacity="0.45"
          strokeWidth="1.35"
        />

        {/* Summit Trig Crosshair Marker — Pawitra */}
        <g transform="translate(997, 104)" stroke={isLight ? '#B86C0E' : '#EBA03B'} strokeWidth="1.4">
          <polygon points="0,-8 7,5 -7,5" fill={isLight ? '#B86C0E' : '#EBA03B'} fillOpacity="0.22" />
          <circle cx="0" cy="0" r="1.8" fill={isLight ? '#B86C0E' : '#EBA03B'} />
        </g>
        <text
          x="1012"
          y="108"
          fill={isLight ? '#1C2C33' : '#DCE5E9'}
          fontSize="11"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          Pawitra 1.653 m
        </text>
        <text
          x="732"
          y="182"
          fill={isLight ? '#4A5D66' : '#90A3AC'}
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          Bekel 1.268 m
        </text>

        <rect width="1280" height="340" fill="url(#bulletinScrim)" />
      </svg>

      {/* Foreground Asymmetric Editorial Layout */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 md:p-8 items-end">
        <div className="lg:col-span-7 space-y-5">
          {/* Status + Timestamp with clean breathing room */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold ${statusMeta.pillClass}`}>
              <StatusIcon className="w-3.5 h-3.5" />
              {statusMeta.label}
            </span>
            <span className="inline-flex items-center gap-1.5 text-ink-secondary">
              <span>Pembaruan:</span>
              <span className="font-mono-num text-ink font-medium">{meta.generated_at}</span>
            </span>
          </div>

          {/* Primary Headline & Actionable Guidance */}
          <div>
            <h1 className="text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-ink leading-[1.15]">
              {mode === 'sar'
                ? 'Kesiapsiagaan Posko Penanggungan'
                : 'Kondisi Gunung Penanggungan hari ini'}
            </h1>
            <p className="mt-2 text-sm text-ink-secondary max-w-xl leading-relaxed">
              {mode === 'sar'
                ? 'Pantauan cuaca puncak, desa basecamp BMKG, 6 jalur resmi, dan gempa regional untuk koordinasi lapangan.'
                : statusMeta.note}
            </p>
          </div>

          {/* Integrated Risk Score & 4-Factor Strip */}
          <div className="flex flex-wrap items-end gap-x-8 gap-y-4 pt-1">
            <div>
              <div className="text-xs text-ink-muted">Indeks risiko gabungan</div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="font-display text-4xl font-bold tabular-nums text-ink">
                  {cs.overall_risk_score.toFixed(1)}
                </span>
                <span className="font-mono-num text-xs text-ink-muted">/ 100</span>
              </div>
              <div className="mt-2 h-1.5 w-44 rounded-full overflow-hidden bg-line">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${statusMeta.barClass}`}
                  style={{ width: `${Math.min(100, cs.overall_risk_score)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-2.5 text-xs border-l border-line pl-5">
              {factorItems.map((f) => (
                <div key={f.name}>
                  <div className="text-ink-muted whitespace-nowrap">{f.name}</div>
                  <div className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className={`font-semibold text-sm ${f.cls}`}>{f.label}</span>
                    <span className="font-mono-num text-[11px] text-ink-muted">({f.val}/100)</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {mode === 'hiker' && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-safe text-white dark:text-canvas hover:opacity-95 transition-opacity cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                Rencanakan pendakian
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyBrief}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'sar'
                  ? 'bg-warn text-white dark:text-canvas hover:opacity-95'
                  : 'bg-surface text-ink border border-line-strong hover:bg-surface-hover'
              }`}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Ringkasan tersalin' : 'Salin ringkasan WhatsApp'}
            </button>
          </div>
        </div>

        {/* Right Side: Unobstructed Contour View + Quiet Elevation Readout */}
        <div className="lg:col-span-5 flex lg:justify-end items-end">
          <div className="w-full lg:w-auto rounded-xl border border-line bg-surface-2 md:bg-surface/80 dark:md:bg-inset/75 backdrop-blur-sm px-4 py-3 text-xs space-y-1">
            <div className="text-ink-muted">Puncak Pawitra (1.653 mdpl)</div>
            <div className="flex flex-wrap items-center gap-x-2 sm:gap-x-2.5 gap-y-1 font-mono-num text-[13px] sm:text-sm font-semibold text-ink">
              <span className="whitespace-nowrap">{snap.summit_temp_c}°C</span>
              <span className="text-line-strong hidden sm:inline" aria-hidden="true">|</span>
              <span className="whitespace-nowrap">RH {snap.humidity_pct}%</span>
              <span className="text-line-strong hidden sm:inline" aria-hidden="true">|</span>
              <span className="whitespace-nowrap">Angin {snap.wind_gust_kmh} km/j</span>
            </div>
            <div className="text-[11px] text-ink-muted">
              {tamiajeng
                ? `Basecamp Tamiajeng: ${tamiajeng.weather_desc}, ${tamiajeng.temp_c}°C`
                : `Koordinat 7.6157° S, 112.6201° E`}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
