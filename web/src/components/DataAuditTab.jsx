import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Database, ShieldCheck, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';

export default function DataAuditTab({ data }) {
  const audit = data.quality_audit;
  const sdvInc = audit.sdv_synthesis_reports['incidents_sdv_augmented.csv'];
  const sdvOps = audit.sdv_synthesis_reports['daily_operations_sdv.csv'];

  return (
    <div className="space-y-6 t-panel-enter">
      {/* Header */}
      <section className="field-card p-5">
        <div className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-[#3BA87C]">
          <Database className="w-3.5 h-3.5" /> Transparansi Sumber Data · Real vs SDV 2.2.0
        </div>
        <h2 className="text-xl font-bold mt-1 text-[var(--text-primary)]">
          Audit Kualitas Dataset Riil & Augmentasi Synthetic Data Vault (SDV)
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-3xl">
          Setiap dataset riil diaudit otomatis terhadap kelengkapan, dominasi angka nol, dan ukuran sampel. SDV (<code className="font-mono-num text-[var(--text-primary)]">GaussianCopulaSynthesizer</code>) hanya diterapkan pada data yang jumlahnya sedikit (<code className="font-mono-num">incidents</code> n=9 dan <code className="font-mono-num">daily_operations</code> karena tidak ada log tiket harian terbuka) dan dipisahkan labelnya (<code className="font-mono-num">data_origin</code>).
        </p>
      </section>

      {/* SDV Quality Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="field-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F0B35A]">
              <Sparkles className="w-4 h-4" /> SDV #1 · Augmentasi Insiden (Pisah Kategori)
            </span>
            <span className="font-mono-num text-xl font-bold text-[#66D1A6]">
              {sdvInc.overall_quality_pct}%
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{sdvInc.reason}</p>
          <div className="grid grid-cols-3 gap-2 text-xs font-mono-num pt-2 border-t border-[var(--border-subtle)]">
            <div className="field-card-elevated p-2">
              <div className="text-[10px] text-[var(--text-muted)]">Sampel</div>
              <div className="font-semibold">{sdvInc.source_real_rows} → {sdvInc.synthetic_rows}</div>
            </div>
            <div className="field-card-elevated p-2">
              <div className="text-[10px] text-[var(--text-muted)]">Column Shapes</div>
              <div className="font-semibold text-[#66D1A6]">{sdvInc.properties_pct['Column Shapes']}%</div>
            </div>
            <div className="field-card-elevated p-2">
              <div className="text-[10px] text-[var(--text-muted)]">Pair Trends</div>
              <div className="font-semibold text-[#F0B35A]">{sdvInc.properties_pct['Column Pair Trends']}%</div>
            </div>
          </div>
        </div>

        <div className="field-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4A93C4]">
              <Sparkles className="w-4 h-4" /> SDV #2 · Skenario Operasi Harian
            </span>
            <span className="font-mono-num text-xl font-bold text-[#66D1A6]">
              {sdvOps.overall_quality_pct}%
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{sdvOps.reason}</p>
          <div className="grid grid-cols-3 gap-2 text-xs font-mono-num pt-2 border-t border-[var(--border-subtle)]">
            <div className="field-card-elevated p-2">
              <div className="text-[10px] text-[var(--text-muted)]">Basis Latih</div>
              <div className="font-semibold">{sdvOps.source_real_rows} → {sdvOps.synthetic_rows}</div>
            </div>
            <div className="field-card-elevated p-2">
              <div className="text-[10px] text-[var(--text-muted)]">Column Shapes</div>
              <div className="font-semibold text-[#66D1A6]">{sdvOps.properties_pct['Column Shapes']}%</div>
            </div>
            <div className="field-card-elevated p-2">
              <div className="text-[10px] text-[var(--text-muted)]">Pair Trends</div>
              <div className="font-semibold text-[#66D1A6]">{sdvOps.properties_pct['Column Pair Trends']}%</div>
            </div>
          </div>
        </div>
      </section>

      {/* Audit Table + Real vs SDV Monthly Distribution Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 field-card p-5">
          <h3 className="text-base font-semibold text-[var(--text-primary)] mb-3">
            Hasil Audit Kualitas Seluruh File <code className="font-mono-num text-sm text-[#66D1A6]">data/real/</code>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)] text-left">
                  <th className="py-2 pr-2 font-medium">Dataset Riil</th>
                  <th className="py-2 px-2 font-medium">Baris</th>
                  <th className="py-2 px-2 font-medium">Missing</th>
                  <th className="py-2 pl-2 font-medium text-right">Status Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]/50">
                {audit.real_data_audit.map((r) => (
                  <tr key={r.dataset}>
                    <td className="py-2 pr-2">
                      <div className="font-mono-num text-[11px] text-[var(--text-primary)]">{r.dataset}</div>
                      {r.issues.length > 0 && (
                        <div className="text-[10px] text-[#F0B35A] mt-0.5">{r.issues.join('; ')}</div>
                      )}
                    </td>
                    <td className="py-2 px-2 font-mono-num text-[var(--text-secondary)]">{r.rows}</td>
                    <td className="py-2 px-2 font-mono-num text-[var(--text-secondary)]">{r.missing_pct}%</td>
                    <td className="py-2 pl-2 text-right">
                      {r.verdict === 'PASS_REAL' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#3BA87C]/15 text-[#66D1A6] text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> DATA NYATA (LULUS)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E5952E]/15 text-[#F0B35A] text-[10px] font-semibold">
                          <AlertCircle className="w-3 h-3" /> DITAMBAH SDV
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-6 field-card p-5">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Validasi Distribusi: Riil ERA5 vs SDV 2.2.0 (Curah Hujan Harian Rata-Rata)
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Memastikan data sintetis SDV mengikuti pola musiman hujan bulanan dari data riil 2021–2026.
            </p>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={audit.real_vs_sdv_monthly} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#243038" />
                <XAxis dataKey="month" tick={{ fill: '#8F9CA3', fontSize: 11 }} />
                <YAxis tick={{ fill: '#8F9CA3', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#141A1E', borderColor: '#354148', borderRadius: 8, fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="real_rain_avg" name="Hujan Riil (mm/hari)" fill="#4A93C4" radius={[3, 3, 0, 0]} />
                <Bar dataKey="sdv_rain_avg" name="Hujan SDV (mm/hari)" fill="#E5952E" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Complete 9 Verified Real Incidents Table */}
      <section className="field-card p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-[#E5952E]" />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Arsip 9 Insiden Riil Terverifikasi Gunung Penanggungan (2020–2026) + Bukti Cuaca ERA5
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)] text-left">
                <th className="py-2 pr-2 font-medium">Tanggal</th>
                <th className="py-2 px-2 font-medium">Insiden</th>
                <th className="py-2 px-2 font-medium">Jalur / Lokasi</th>
                <th className="py-2 px-2 font-medium">Hujan ERA5</th>
                <th className="py-2 px-2 font-medium">RH</th>
                <th className="py-2 px-2 font-medium">Terik</th>
                <th className="py-2 pl-2 font-medium">Sumber Media / BPBD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]/50">
              {data.incidents_real.map((inc) => (
                <tr key={inc.id} className="hover:bg-[#1C242A]/50">
                  <td className="py-2.5 pr-2 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">{inc.date}</td>
                  <td className="py-2.5 px-2 font-semibold text-[var(--text-primary)]">{inc.type}</td>
                  <td className="py-2.5 px-2 text-[var(--text-secondary)]">{inc.location}</td>
                  <td className="py-2.5 px-2 font-mono-num whitespace-nowrap text-[#4A93C4]">{inc.rain_mm} mm</td>
                  <td className="py-2.5 px-2 font-mono-num whitespace-nowrap text-[#3BA87C]">{inc.humidity_pct}%</td>
                  <td className="py-2.5 px-2 font-mono-num whitespace-nowrap text-[#E3B63D]">{inc.sunshine_hrs} j</td>
                  <td className="py-2.5 pl-2 text-[var(--text-muted)]">{inc.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
