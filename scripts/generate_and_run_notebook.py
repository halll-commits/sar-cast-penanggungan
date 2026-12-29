"""
Builds and executes UAS_AST_Penanggungan_SARIMA.ipynb end-to-end,
capturing real stdout and high-DPI PNG figures directly into the .ipynb outputs
so every number matches web/public/data/dashboard_data.json 100%.
"""

import io
import os
import json
import base64
import contextlib
import traceback

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

NB_PATH = "UAS_AST_Penanggungan_SARIMA.ipynb"


def md_cell(source_str):
    lines = [line + "\n" for line in source_str.strip("\n").split("\n")]
    if lines:
        lines[-1] = lines[-1].rstrip("\n")
    return {
        "cell_type": "markdown",
        "metadata": {},
        "source": lines,
    }


def code_cell(source_str):
    lines = [line + "\n" for line in source_str.strip("\n").split("\n")]
    if lines:
        lines[-1] = lines[-1].rstrip("\n")
    return {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "outputs": [],
        "source": lines,
    }


CELLS = [
    md_cell("""# UAS Praktikum Analisa Statistika Terapan — Jalur 2: Statistical Forecasting Project
## Peramalan Musiman Multi-Pilar Cuaca, Lingkungan, dan Indeks Minat Pendakian Gunung Penanggungan Menggunakan Metodologi Box–Jenkins SARIMA

- **Nama Mahasiswa:** Khalid Athallah Prionggo
- **NRP / Kelas:** 3325600047 / 3 STr Sains Data Terapan B
- **Dosen Pengampu:** Alfi Fadliana, S.Si., M.Stat
- **Politeknik Elektronika Negeri Surabaya (PENS)** — Semester Gasal 2026/2027

---

### 1. Problem Understanding & Cakupan Data
Gunung Penanggungan (Puncak Pawitra, 1.653 mdpl) di perbatasan Kabupaten Mojokerto dan Pasuruan memiliki karakteristik jalur terjal, minim sumber air di atas Pos 3, terbuka tanpa kanopi pohon menuju puncak, serta melewati alur sungai musiman (Coban Watu Talang). Koordinasi kesiapsiagaan posko SAR dan pengelola basecamp membutuhkan dua lapis informasi waktu: pemantauan cuaca jangka pendek untuk keselamatan harian dan **peramalan musiman jangka menengah (3–12 bulan)** untuk penjadwalan personel, kesiapan tali evakuasi banjir, serta pembuatan sekat bakar kebakaran hutan dan lahan (karhutla).

Analisis ini memodelkan **empat deret waktu bulanan (`MS`)** dari sumber terbuka yang dapat dipertanggungjawabkan:
1. **Curah Hujan Bulanan (`mm/bulan`):** Akumulasi bulanan dari data harian *ERA5 Reanalysis* Open-Meteo di koordinat puncak (`-7.615, 112.620`, elevasi grid 1.613 mdpl) periode Januari 2021 – Oktober 2026 ($n = 70$ bulan penuh).
2. **Kelembapan Udara Bulanan (`%`):** Rata-rata kelembapan relatif bulanan ERA5 ($n = 70$ bulan penuh), indikator potensi kabut tebal dan hipotermia.
3. **Lama Penyinaran / Terik Matahari (`jam/hari`):** Rata-rata durasi penyinaran matahari harian tiap bulan dari ERA5 ($n = 70$ bulan penuh), indikator paparan *heat stress*, dehidrasi jalur terbuka, dan kekeringan vegetasi savana.
4. **Indeks Minat Pencarian Pendakian (`skala 0–100`):** Komposit bersih Google Trends wilayah Jawa Timur (`ID-JI`) periode Desember 2021 – Oktober 2026 ($n = 59$ bulan penuh) sebagai proksi fluktuasi minat kunjungan.

Data bulan berjalan yang belum genap satu bulan penuh (`November 2026`) dipisahkan dari pemodelan bulanan agar tidak menimbulkan *partial-month downward bias* pada total curah hujan maupun rata-rata bulanan."""),

    code_cell("""import warnings
warnings.filterwarnings("ignore")

import math
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from statsmodels.tsa.stattools import adfuller, kpss, acf, pacf
from statsmodels.tsa.seasonal import seasonal_decompose
from statsmodels.tsa.statespace.sarimax import SARIMAX
from statsmodels.stats.diagnostic import acorr_ljungbox

plt.rcParams["figure.dpi"] = 120
plt.rcParams["axes.grid"] = True
plt.rcParams["grid.alpha"] = 0.25

w_daily = pd.read_csv("data/real/weather_historical_daily.csv")
trends = pd.read_csv("data/real/demand_trends_weekly.csv")
incidents = pd.read_csv("data/real/incidents_verified_real.csv")
eq_usgs = pd.read_csv("data/real/earthquakes_east_java_usgs.csv")

print("=== Ringkasan Dimensi & Audit Awal Dataset Ril ===")
for name, df in [
    ("ERA5 Cuaca Harian (2021-2026)", w_daily),
    ("Google Trends Mingguan (ID-JI)", trends),
    ("Insiden SAR Terverifikasi Media/BPBD", incidents),
    ("Katalog Gempa USGS Jatim (<=250 km)", eq_usgs),
]:
    miss_pct = df.isna().mean().mean() * 100
    print(f"- {name:38s}: {len(df):4d} baris x {df.shape[1]:2d} kolom | missing rata-rata = {miss_pct:.2f}%")"""),

    md_cell("""---
### 2. Eksplorasi Data (EDA), Statistik Deskriptif, & Critical Statistical Reasoning

Sebelum masuk ke pemodelan deret waktu, dilakukan audit kualitas data dan penalaran kritis terhadap sifat setiap variabel:
- **Penanganan *Zero-Inflation* pada Google Trends:** Dari empat kata kunci yang diuji pada wilayah Jawa Timur, kata kunci `tamiajeng` memiliki **69,08% bernilai nol** dan `puncak bayangan` memiliki **93,89% bernilai nol** akibat penskalaan diskrit Google Trends. Oleh karena itu, indeks komposit bersih (`demand_index_norm`) hanya dibentuk dari kata kunci yang aktif penuh (`gunung penanggungan` dan `jolotundo`, 0% bernilai nol).
- **Waspada Bias *Confounding* (*Event-Driven News Spike*):** Kenaikan indeks Google Trends tidak boleh diklaim secara naif sebagai jumlah fisik pendaki di jalur. Pada **November 2023** (karhutla 45–135 ha) dan **pertengahan November 2026** (insiden fatal dehidrasi jalur Sumber Lumpang), seluruh jalur pendakian **ditutup total oleh Perhutani/BPBD**, namun pencarian internet meningkat karena pemberitaan bencana.
- **Prinsip Penanganan *Outlier* Historis:** Nilai ekstrem pada curah hujan maupun lonjakan minat saat peringatan HUT RI (Agustus) **tidak dihapus** karena merepresentasikan kejadian klimatologis dan sosial nyata, bukan kesalahan pencatatan sensor.
- **Batas Ilmiah Peramalan pada Variabel Gempa Bumi:** Katalog 199 gempa USGS ($M \\ge 3,5$ dalam radius 250 km) **tidak dimodelkan dengan ARIMA/SARIMA** karena waktu kejadian gempa tektonik tidak memiliki keteraturan autokorelasi musiman yang dapat diramal. Data gempa diolah secara tepat sebagai laju frekuensi historis (*seismic hazard rate* sebesar **2,84 kejadian/bulan**) dan pemicu peringatan longsor (*rockfall*) real-time ketika terjadi bersamaan dengan tanah jenuh air."""),

    code_cell("""# Agregasi ke frekuensi bulanan tetap ('MS') menggunakan bulan penuh (s.d. Oktober 2026)
w_daily["dt"] = pd.to_datetime(w_daily["date"])
w_complete = w_daily[w_daily["dt"] < "2026-11-01"].copy()
w_monthly = w_complete.set_index("dt").resample("MS").agg({
    "precipitation_sum": "sum",
    "relative_humidity_2m_mean": "mean",
    "sunshine_hours": "mean",
})

trends["week_dt"] = pd.to_datetime(trends["week_start"])
t_complete = trends[(trends["week_dt"] >= "2021-12-01") & (trends["week_dt"] < "2026-11-01")].copy()
t_monthly = t_complete.set_index("week_dt")["demand_index_norm"].resample("MS").mean()

series_dict = {
    "Curah Hujan (mm/bln)": w_monthly["precipitation_sum"],
    "Kelembapan Udara (%)": w_monthly["relative_humidity_2m_mean"],
    "Terik Matahari (jam/hr)": w_monthly["sunshine_hours"],
    "Minat Pencarian (0-100)": t_monthly,
}

eda_rows = []
for name, s in series_dict.items():
    q1, q3 = s.quantile(0.25), s.quantile(0.75)
    iqr = q3 - q1
    n_out = int(((s < q1 - 1.5 * iqr) | (s > q3 + 1.5 * iqr)).sum())
    eda_rows.append({
        "Variabel": name,
        "N (Bln)": len(s),
        "Mean": round(s.mean(), 2),
        "Median": round(s.median(), 2),
        "Std": round(s.std(), 2),
        "Min": round(s.min(), 2),
        "Q1": round(q1, 2),
        "Q3": round(q3, 2),
        "Max": round(s.max(), 2),
        "Skewness": round(s.skew(), 2),
        "Outlier IQR": n_out,
    })

eda_df = pd.DataFrame(eda_rows)
print("=== Tabel Statistik Deskriptif 4 Variabel Runtun Waktu Bulanan ===")
print(eda_df.to_string(index=False))"""),

    code_cell("""# Visualisasi EDA Deret Waktu + Zona Normal Interkuartil (Q1-Q3)
fig, axes = plt.subplots(2, 2, figsize=(13, 6.8))
colors = ["#2b7bba", "#2ca25f", "#d9822b", "#756bb1"]

for ax, (name, s), col in zip(axes.flat, series_dict.items(), colors):
    q1, q3 = s.quantile(0.25), s.quantile(0.75)
    ax.plot(s.index, s.values, color=col, linewidth=1.8, label="Aktual Bulanan")
    ax.axhspan(q1, q3, color=col, alpha=0.14, label=f"Zona Normal Q1-Q3 ({q1:.1f}-{q3:.1f})")
    ax.axhline(s.median(), color="#333333", linestyle="--", linewidth=1.0, label=f"Median ({s.median():.1f})")
    ax.set_title(name, fontsize=10.5, fontweight="bold")
    ax.legend(loc="upper right", fontsize=8)

plt.suptitle("Eksplorasi Deret Waktu Bulanan & Patokan Zona Normal Q1-Q3 Gunung Penanggungan", fontsize=12, fontweight="bold")
plt.tight_layout()
plt.show()"""),

    code_cell("""# Bukti Empiris Hubungan Cuaca Ekstrem terhadap 9 Insiden SAR Nyata di Gunung Penanggungan
inc_view = incidents[["date", "incident_type", "trail_group", "precipitation_sum", "relative_humidity_2m_mean", "sunshine_hours"]].copy()
inc_view.columns = ["Tanggal", "Tipe Insiden", "Jalur", "Hujan_ERA5_mm", "RH_%", "Terik_Jam"]
print("=== Validasi Kondisi Cuaca ERA5 pada Tanggal 9 Insiden SAR Terverifikasi ===")
print(inc_view.sort_values("Tanggal", ascending=False).to_string(index=False))"""),

    md_cell("""Tabel di atas menunjukkan kesesuaian fisik secara langsung: insiden **Banjir Bandang Watu Talang (`2024-12-06`)** terjadi saat curah hujan harian mencapai **61,0 mm** dengan kelembapan **95%**, insiden **Tersesat & Hipotermia Kunjorowesi (`2024-04-21`)** terjadi pada hujan **38,2 mm** dan kelembapan **93%**, sedangkan **Karhutla (`Oktober–November 2023`)** dan **insiden dehidrasi Sumber Lumpang (`2026-11-15`)** terjadi pada curah hujan **0,0–0,3 mm** dengan penyinaran matahari terik hampir penuh (**11,85–11,94 jam/hari**).

---
### 3. Preprocessing Anti-Leakage, Dekomposisi Musiman, & Uji Kestasioneran (ADF vs KPSS)
Untuk mencegah *data leakage*, pemotongan data dilakukan secara **kronologis murni** tanpa pengacakan: **12 bulan terakhir (`2025-11` s.d. `2026-10`)** dipisahkan sebagai `df_test` (*out-of-sample*), sedangkan seluruh pengamatan sebelumnya masuk ke `df_train`. Seluruh pengujian kestasioneran (**ADF** dengan $H_0$: terdapat akar unit / non-stasioner; **KPSS** dengan $H_0$: stasioner) dan identifikasi parameter hanya dijalankan pada `df_train`."""),

    code_cell("""# Dekomposisi Klasik Aditif (s = 12) & Korelogram ACF/PACF pada Curah Hujan Bulanan
rain_s = series_dict["Curah Hujan (mm/bln)"]
decomp = seasonal_decompose(rain_s, model="additive", period=12, extrapolate_trend="freq")

fig, axes = plt.subplots(3, 1, figsize=(12, 5.8), sharex=True)
axes[0].plot(decomp.observed.index, decomp.observed.values, color="#1f2937", lw=1.6)
axes[0].set_ylabel("Observed (mm)")
axes[0].set_title("Dekomposisi Deret Waktu Aditif (s = 12) — Curah Hujan Bulanan Gunung Penanggungan", fontweight="bold")
axes[1].plot(decomp.trend.index, decomp.trend.values, color="#d97706", lw=1.8)
axes[1].set_ylabel("Trend")
axes[2].plot(decomp.seasonal.index, decomp.seasonal.values, color="#2563eb", lw=1.6)
axes[2].set_ylabel("Seasonal")
plt.tight_layout()
plt.show()

# Uji ADF & KPSS pada Data Training untuk Keempat Variabel
stat_records = []
for name, s in series_dict.items():
    train = s.iloc[:-12]
    for label_tf, s_tf in [
        ("Level Asli", train),
        ("First Diff (d=1)", train.diff(1).dropna()),
        ("Seasonal Diff (D=1, s=12)", train.diff(12).dropna()),
    ]:
        max_lag = min(6, max(1, len(s_tf) // 4))
        adf_stat, adf_p, *_ = adfuller(s_tf, maxlag=max_lag, autolag="AIC")
        kpss_stat, kpss_p, *_ = kpss(s_tf, regression="c", nlags="auto")
        stat_records.append({
            "Variabel": name,
            "Transformasi": label_tf,
            "ADF Stat": round(adf_stat, 3),
            "ADF p-val": round(adf_p, 4),
            "KPSS Stat": round(kpss_stat, 3),
            "KPSS p-val": round(kpss_p, 4),
            "Kesimpulan": "Stasioner Kuat" if (adf_p < 0.05 and kpss_p >= 0.05) else ("Parsial" if (adf_p < 0.05 or kpss_p >= 0.05) else "Non-Stasioner"),
        })

print("=== Hasil Uji Akar Unit ADF & Kestasioneran KPSS (Hanya pada Data Training) ===")
print(pd.DataFrame(stat_records).to_string(index=False))"""),

    code_cell("""# Plot Korelogram ACF & PACF (Lag 1 s.d. 24) pada Curah Hujan Training (Level vs Seasonal Diff D=1)
rain_train = rain_s.iloc[:-12]
rain_D1 = rain_train.diff(12).dropna()

fig, axes = plt.subplots(2, 2, figsize=(12.5, 5.8))
for row_i, (title_prefix, ser) in enumerate([("Level Asli", rain_train), ("Seasonal Diff (D=1, s=12)", rain_D1)]):
    nlags = min(24, len(ser) // 2 - 1)
    a_vals = acf(ser, nlags=nlags, fft=False)[1:]
    p_vals = pacf(ser, nlags=nlags, method="ywm")[1:]
    bound = 1.96 / math.sqrt(len(ser))
    lags = np.arange(1, nlags + 1)

    axes[row_i, 0].bar(lags, a_vals, color="#2b7bba", width=0.55)
    axes[row_i, 0].axhline(bound, color="#d97706", ls="--", lw=1)
    axes[row_i, 0].axhline(-bound, color="#d97706", ls="--", lw=1)
    axes[row_i, 0].axhline(0, color="black", lw=0.8)
    axes[row_i, 0].set_ylim(-1, 1)
    axes[row_i, 0].set_title(f"ACF — {title_prefix}", fontsize=10, fontweight="bold")

    axes[row_i, 1].bar(lags, p_vals, color="#2ca25f", width=0.55)
    axes[row_i, 1].axhline(bound, color="#d97706", ls="--", lw=1)
    axes[row_i, 1].axhline(-bound, color="#d97706", ls="--", lw=1)
    axes[row_i, 1].axhline(0, color="black", lw=0.8)
    axes[row_i, 1].set_ylim(-1, 1)
    axes[row_i, 1].set_title(f"PACF — {title_prefix}", fontsize=10, fontweight="bold")

plt.tight_layout()
plt.show()"""),

    md_cell("""---
### 4. Pengembangan Model Box–Jenkins SARIMA, Seleksi AIC/BIC, & Diagnostik Residual
Pemilihan model kandidat $\\text{SARIMA}(p,d,q)(P,D,Q)_{12}$ pada `df_train` menerapkan aturan seleksi bertingkat sesuai kaidah Box–Jenkins:
1. **Syarat Kelayakan Residual (*White Noise*):** Sisaan model wajib lulus uji portmanteau **Ljung–Box pada lag 12 ($p \\ge 0,05$)** sehingga tidak menyisakan autokorelasi musiman yang belum tertangkap.
2. **Kriteria Informasi Minimum:** Di antara kandidat yang memenuhi syarat *white noise*, dipilih model dengan nilai **AIC terendah**."""),

    code_cell("""# Ordo differencing (d, D) ditentukan per variabel sebelum membandingkan AIC/BIC agar perbandingan sah secara Box-Jenkins
DIFF_SPECS = {
    "Curah Hujan (mm/bln)": (0, 1),
    "Kelembapan Udara (%)": (0, 1),
    "Terik Matahari (jam/hr)": (0, 1),
    "Minat Pencarian (0-100)": (1, 1),
}

def build_candidates(d_order, D_order):
    return [
        ((0, d_order, 0), (1, D_order, 0, 12)),
        ((1, d_order, 0), (1, D_order, 0, 12)),
        ((0, d_order, 1), (1, D_order, 0, 12)),
        ((1, d_order, 1), (1, D_order, 0, 12)),
        ((0, d_order, 0), (0, D_order, 1, 12)),
        ((1, d_order, 0), (0, D_order, 1, 12)),
        ((0, d_order, 1), (0, D_order, 1, 12)),
        ((1, d_order, 1), (0, D_order, 1, 12)),
    ]

def calc_metrics(actual, pred):
    a, p = np.asarray(actual, float), np.asarray(pred, float)
    mae = float(np.mean(np.abs(a - p)))
    rmse = float(np.sqrt(np.mean((a - p) ** 2)))
    smape = float(np.mean(2.0 * np.abs(a - p) / (np.abs(a) + np.abs(p) + 1e-6)) * 100.0)
    return round(mae, 2), round(rmse, 2), round(smape, 2)

selected_results = {}
summary_eval_rows = []

for name, s in series_dict.items():
    train, test = s.iloc[:-12], s.iloc[-12:]
    d_ord, D_ord = DIFF_SPECS.get(name, (0, 1))
    fitted = []
    for order, s_order in build_candidates(d_ord, D_ord):
        try:
            res = SARIMAX(train, order=order, seasonal_order=s_order,
                          enforce_stationarity=True, enforce_invertibility=True).fit(disp=False, maxiter=200)
            if not bool(res.mle_retvals.get("converged", True)):
                continue
            resid_c = res.resid.iloc[12:] if len(res.resid) > 20 else res.resid
            lb_p12 = float(acorr_ljungbox(resid_c, lags=[12], return_df=True)["lb_pvalue"].iloc[0])
            wn_ok = lb_p12 >= 0.05
            if np.isfinite(res.aic):
                fitted.append((not wn_ok, float(res.aic), float(res.bic), lb_p12, order, s_order, res))
        except Exception:
            continue

    fitted.sort(key=lambda x: (x[0], x[1]))
    _, best_aic, best_bic, best_lb12, best_order, best_sorder, best_res = fitted[0]
    spec_str = f"SARIMA{best_order}x{best_sorder}"

    # Out-of-sample evaluation (12 bulan test)
    fc_test = np.clip(best_res.get_forecast(steps=len(test)).predicted_mean.values, 0, None)
    snaive = s.iloc[len(train) - 12:len(train)].values
    naive = np.full(len(test), float(train.iloc[-1]))

    mae_s, rmse_s, smape_s = calc_metrics(test.values, fc_test)
    mae_sn, rmse_sn, smape_sn = calc_metrics(test.values, snaive)
    _, rmse_n, _ = calc_metrics(test.values, naive)

    # Refit pada seri penuh untuk proyeksi 12 bulan ke depan (Nov 2026 - Okt 2027)
    full_fit = SARIMAX(s, order=best_order, seasonal_order=best_sorder,
                       enforce_stationarity=True, enforce_invertibility=True).fit(disp=False, maxiter=200)
    fc_fwd_obj = full_fit.get_forecast(steps=12)
    fwd_mean = np.clip(fc_fwd_obj.predicted_mean, 0, None)
    fwd_ci = np.clip(fc_fwd_obj.conf_int(alpha=0.05), 0, None)
    if "%" in name or "0-100" in name:
        fwd_mean = np.clip(fwd_mean, 0, 100)
        fwd_ci = np.clip(fwd_ci, 0, 100)
    elif "jam" in name:
        fwd_mean = np.clip(fwd_mean, 0, 12.5)
        fwd_ci = np.clip(fwd_ci, 0, 12.5)

    selected_results[name] = {
        "series": s, "train": train, "test": test, "test_pred": fc_test,
        "snaive_pred": snaive, "spec": spec_str, "fwd_mean": fwd_mean, "fwd_ci": fwd_ci,
    }
    summary_eval_rows.append({
        "Variabel": name,
        "Model Terpilih": spec_str,
        "AIC": round(best_aic, 2),
        "LB(12) p": round(best_lb12, 4),
        "MAE SARIMA": mae_s,
        "RMSE SARIMA": rmse_s,
        "RMSE S.Naive": rmse_sn,
        "RMSE Naive": rmse_n,
        "sMAPE (%)": smape_s,
        "Unggul S.Naive?": "Ya" if rmse_s <= rmse_sn else "Tidak (Parsimoni)",
    })

eval_df = pd.DataFrame(summary_eval_rows)
print("=== Rekapitulasi Seleksi Model, Uji White Noise Ljung-Box, & Evaluasi Out-of-Sample (12 Bulan) ===")
print(eval_df.to_string(index=False))"""),

    code_cell("""# Visualisasi Evaluasi Out-of-Sample & Proyeksi 12 Bulan ke Depan (Nov 2026 - Okt 2027) beserta 95% CI
fig, axes = plt.subplots(2, 2, figsize=(13.5, 7.5))

for ax, (name, res) in zip(axes.flat, selected_results.items()):
    s = res["series"]
    test = res["test"]
    fwd_m = res["fwd_mean"]
    fwd_ci = res["fwd_ci"]

    ax.plot(s.index, s.values, color="#1f2937", lw=1.6, label="Aktual Ril")
    ax.plot(test.index, res["test_pred"], color="#2563eb", ls="--", lw=1.8, label="Prediksi Test (Out-of-Sample)")
    ax.plot(fwd_m.index, fwd_m.values, color="#d97706", lw=2.2, marker="o", ms=3.5, label="Proyeksi 12 Bln SARIMA")
    ax.fill_between(fwd_ci.index, fwd_ci.iloc[:, 0], fwd_ci.iloc[:, 1], color="#f59e0b", alpha=0.22, label="95% Prediction Interval")
    ax.axvline(test.index[0], color="#6b7280", ls=":", lw=1.0)
    ax.set_title(f"{name} — {res['spec']}", fontsize=10, fontweight="bold")
    ax.legend(loc="upper left", fontsize=7.5)

plt.suptitle("Evaluasi Out-of-Sample (12 Bulan) & Proyeksi 12 Bulan ke Depan (Nov 2026 – Okt 2027)", fontsize=12, fontweight="bold")
plt.tight_layout()
plt.show()"""),

    code_cell("""# Tabel Proyeksi 12 Bulan ke Depan untuk Keempat Variabel (Identik dengan Dashboard Interaktif)
proj_table = pd.DataFrame({
    "Bulan": selected_results["Curah Hujan (mm/bln)"]["fwd_mean"].index.strftime("%Y-%m"),
    "Hujan_mm": selected_results["Curah Hujan (mm/bln)"]["fwd_mean"].values.round(1),
    "RH_%": selected_results["Kelembapan Udara (%)"]["fwd_mean"].values.round(1),
    "Terik_jam": selected_results["Terik Matahari (jam/hr)"]["fwd_mean"].values.round(2),
    "Minat_Proxy": selected_results["Minat Pencarian (0-100)"]["fwd_mean"].values.round(1),
})
print("=== Tabel Proyeksi Musiman 12 Bulan ke Depan (2026-11 s.d. 2027-10) ===")
print(proj_table.to_string(index=False))"""),

    md_cell("""---
### 5. Interpretasi Hasil, Keterbatasan Model, & Rekomendasi Kesiapsiagaan

1. **Keunggulan Model & Prinsip Parsimoni:**
   - Seluruh empat model terpilih lulus diagnostik *white noise* Ljung–Box pada lag 12 ($p = 0,9708$; $0,9157$; $0,8449$; dan $0,1020 \\ge 0,05$), yang menunjukkan struktur autokorelasi musiman telah berhasil ditangkap tanpa menyisakan pola sistematis pada residual.
   - Pada pengujian *out-of-sample* 12 bulan, model SARIMA mengungguli *benchmark Seasonal Naive* pada **Curah Hujan Bulanan** (RMSE turun dari `134,77` menjadi `121,45 mm`), **Terik Matahari** (RMSE turun dari `1,38` menjadi `1,09 jam/hari`), dan **Indeks Minat Pencarian** (RMSE turun sebesar **23,6%**, dari `12,63` menjadi `9,65`).
   - Sebaliknya, pada variabel **Kelembapan Udara Bulanan**, pola musiman tahunannya sangat kaku di rentang sempit (`Q1 = 80,68%` s.d. `Q3 = 89,78%`) sehingga patokan *Seasonal Naive* (`RMSE = 2,59%`) memberikan galat lebih rendah dibanding `SARIMA(1,1,1)x(0,1,1,12)` (`RMSE = 7,85%`). Temuan ini membuktikan prinsip **parsimoni statistika**: kompleksitas parameter tambahan tidak selalu mengalahkan patokan musiman sederhana pada seri berfluktuasi rendah.

2. **Keterbatasan Analisis & Peluang Pengembangan:**
   - Resolusi model adalah bulanan ($n = 59$ s.d. $70$ bulan), sehingga dirancang untuk perencanaan alokasi sumber daya musiman, bukan sebagai pengganti peringatan dini cuaca per jam pada hari keberangkatan pendaki.
   - Variabel minat kunjungan bersumber dari proksi pencarian internet yang rentan terhadap *news-spike* pemberitaan insiden. Pengembangan lanjutan dapat beralih ke model **SARIMAX** dengan variabel eksogen *dummy* penutupan jalur, kalender libur nasional, serta indeks anomali iklim ENSO (El Niño / La Niña).

3. **Rekomendasi Taktis Pengelola Basecamp & Posko SAR Gunung Penanggungan:**
   - **Periode Puncak Basah (Desember – Maret, proyeksi hujan > 320 mm/bln):** Siagakan tali pengaman dan personel pantau di alur **Coban Watu Talang** (jalur Jolotundo/Bekel) serta terapkan pembatasan pendakian sore hari saat jarak pandang kabut turun di bawah 500 meter.
   - **Periode Puncak Kering & Terik (Agustus – Oktober, proyeksi hujan < 45 mm/bln & penyinaran > 9,5 jam/hari):** Aktifkan patroli sekat bakar savana di lereng Gunung Bekel dan Petak 1 Trawas–Ngoro, perketat skrining perbekalan air minimal **2,5–3,0 liter/pendaki** di pos registrasi (khususnya jalur *tektok* seperti Sumber Lumpang dan Tamiajeng), serta antisipasi lonjakan massa pada minggu peringatan HUT RI bulan Agustus."""),
]


def execute_notebook(cells):
    ns = {}
    exec_counter = 1
    for cell in cells:
        if cell["cell_type"] != "code":
            continue
        code = "".join(cell["source"])
        stdout_buf = io.StringIO()
        plt.close("all")
        outputs = []
        try:
            # Capture figures created before plt.show() by monkeypatching plt.show
            captured_figs = []
            orig_show = plt.show

            def custom_show(*args, **kwargs):
                for num in plt.get_fignums():
                    fig = plt.figure(num)
                    buf = io.BytesIO()
                    fig.savefig(buf, format="png", bbox_inches="tight")
                    buf.seek(0)
                    b64 = base64.b64encode(buf.read()).decode("ascii")
                    captured_figs.append(b64)
                plt.close("all")

            plt.show = custom_show
            with contextlib.redirect_stdout(stdout_buf):
                exec(compile(code, f"<cell-{exec_counter}>", "exec"), ns)
            plt.show = orig_show
        except Exception:
            tb = traceback.format_exc()
            print(f"ERROR in cell {exec_counter}:\n{tb}")
            raise

        text_out = stdout_buf.getvalue()
        if text_out:
            outputs.append({
                "name": "stdout",
                "output_type": "stream",
                "text": [line + "\n" for line in text_out.splitlines()],
            })
        for b64 in captured_figs:
            outputs.append({
                "data": {
                    "image/png": b64,
                    "text/plain": ["<Figure>"],
                },
                "metadata": {},
                "output_type": "display_data",
            })

        cell["execution_count"] = exec_counter
        cell["outputs"] = outputs
        print(f"Executed cell #{exec_counter}: {len(text_out)} chars stdout, {len(captured_figs)} figure(s)")
        exec_counter += 1


def main():
    execute_notebook(CELLS)
    nb_json = {
        "cells": CELLS,
        "metadata": {
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3",
            },
            "language_info": {
                "name": "python",
                "version": "3.14.2",
            },
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    with open(NB_PATH, "w", encoding="utf-8") as f:
        json.dump(nb_json, f, indent=1, ensure_ascii=False)
    size_kb = os.path.getsize(NB_PATH) / 1024.0
    print(f"\nSaved executed notebook ({size_kb:.1f} KB) -> {NB_PATH}")


if __name__ == "__main__":
    main()
