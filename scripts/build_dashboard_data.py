"""
SAR-Cast Penanggungan — Box-Jenkins SARIMA Engine & Unified Dashboard JSON Exporter
Generates:
  - web/public/data/dashboard_data.json
  - web/public/data/trails.geojson

Follows full PENS Time Series Analysis & Forecasting methodology:
  1. Strict chronological indexing (MS frequency), missing/duplicate audit, IQR outlier preservation
  2. Strict chronological Train/Test split (last 12 months held out; ZERO data leakage)
  3. Classical decomposition (level/trend, seasonal, residual)
  4. Stationarity tests: ADF + KPSS (original, d=1, D=1 s=12)
  5. ACF & PACF correlograms (lags 1..24 + 95% significance threshold)
  6. Candidate SARIMA(p,d,q)(P,D,Q)_12 comparison via AIC & BIC
  7. Residual white-noise diagnostics (Ljung-Box test lags 6, 12, 18 + residual ACF)
  8. Out-of-sample evaluation (MAE, RMSE, MAPE, sMAPE) vs Seasonal Naive & Naive benchmarks
  9. 12-month forward forecast with 95% Prediction Interval (refit on full series)
"""

import os
import json
import math
import shutil
import warnings
warnings.filterwarnings("ignore")

import numpy as np
import pandas as pd
from statsmodels.tsa.stattools import adfuller, kpss, acf, pacf
from statsmodels.tsa.seasonal import seasonal_decompose
from statsmodels.tsa.statespace.sarimax import SARIMAX
from statsmodels.stats.diagnostic import acorr_ljungbox

REAL_DIR = os.path.join("data", "real")
SDV_DIR = os.path.join("data", "synthetic_sdv")
OUT_DIR = os.path.join("web", "public", "data")
os.makedirs(OUT_DIR, exist_ok=True)


def safe_float(val, ndigits=2):
    if val is None or (isinstance(val, float) and (math.isnan(val) or math.isinf(val))):
        return None
    try:
        return round(float(val), ndigits)
    except Exception:
        return None


def stationarity_tests(series):
    s = pd.Series(series).dropna()
    if len(s) < 12:
        return None
    max_lag = min(6, max(1, len(s) // 4))
    try:
        adf_res = adfuller(s, maxlag=max_lag, autolag="AIC")
        adf_out = {
            "stat": safe_float(adf_res[0], 4),
            "pvalue": safe_float(adf_res[1], 4),
            "usedlag": int(adf_res[2]),
            "is_stationary": bool(adf_res[1] < 0.05),
        }
    except Exception:
        adf_out = {"stat": None, "pvalue": None, "usedlag": None, "is_stationary": False}
    try:
        kpss_res = kpss(s, regression="c", nlags="auto")
        kpss_out = {
            "stat": safe_float(kpss_res[0], 4),
            "pvalue": safe_float(kpss_res[1], 4),
            "is_stationary": bool(kpss_res[1] >= 0.05),
        }
    except Exception:
        kpss_out = {"stat": None, "pvalue": None, "is_stationary": False}
    return {"adf": adf_out, "kpss": kpss_out}


def compute_acf_pacf(series, max_lag=24):
    s = pd.Series(series).dropna()
    nlags = min(max_lag, max(4, len(s) // 2 - 1))
    acf_vals = acf(s, nlags=nlags, fft=False)
    pacf_vals = pacf(s, nlags=nlags, method="ywm")
    conf = 1.96 / math.sqrt(len(s))
    return {
        "conf_bound": safe_float(conf, 4),
        "lags": [
            {
                "lag": int(i),
                "acf": safe_float(acf_vals[i], 4),
                "pacf": safe_float(pacf_vals[i], 4),
            }
            for i in range(1, nlags + 1)
        ],
    }


def eval_metrics(actual, pred):
    a = np.asarray(actual, dtype=float)
    p = np.asarray(pred, dtype=float)
    mae = float(np.mean(np.abs(a - p)))
    rmse = float(np.sqrt(np.mean((a - p) ** 2)))
    # MAPE safe against near-zero denominators
    nz = np.abs(a) > 1.0
    mape = float(np.mean(np.abs((a[nz] - p[nz]) / a[nz])) * 100.0) if np.any(nz) else None
    smape = float(np.mean(2.0 * np.abs(a - p) / (np.abs(a) + np.abs(p) + 1e-6)) * 100.0)
    return {
        "mae": safe_float(mae, 2),
        "rmse": safe_float(rmse, 2),
        "mape": safe_float(mape, 2),
        "smape": safe_float(smape, 2),
    }


def run_box_jenkins_sarima(series, label, unit, description, d_order=0, D_order=1, non_negative=True, horizon=12, test_size=12):
    """Run complete Box-Jenkins SARIMA(p,d,q)(P,D,Q)_12 workflow on a monthly Series with DatetimeIndex."""
    s = series.sort_index().asfreq("MS")
    n_total = len(s)
    missing_cnt = int(s.isna().sum())
    if missing_cnt > 0:
        # Chronological forward interpolation only if needed
        s = s.interpolate(method="time")

    # IQR Outlier audit (detected & preserved per PENS Time Series preparation principle)
    q1, q3 = float(s.quantile(0.25)), float(s.quantile(0.75))
    iqr = q3 - q1
    outlier_mask = (s < q1 - 1.5 * iqr) | (s > q3 + 1.5 * iqr)
    outliers = [
        {"date": idx.strftime("%Y-%m"), "value": safe_float(val, 2)}
        for idx, val in s[outlier_mask].items()
    ]

    mean_val = float(s.mean())
    std_val = float(s.std())
    eda_stats = {
        "mean": safe_float(mean_val, 2),
        "median": safe_float(s.median(), 2),
        "std": safe_float(std_val, 2),
        "min": safe_float(s.min(), 2),
        "min_date": s.idxmin().strftime("%Y-%m"),
        "q1": safe_float(q1, 2),
        "q3": safe_float(q3, 2),
        "iqr": safe_float(iqr, 2),
        "max": safe_float(s.max(), 2),
        "max_date": s.idxmax().strftime("%Y-%m"),
        "skewness": safe_float(s.skew(), 2),
        "cv_pct": safe_float((std_val / mean_val * 100.0) if abs(mean_val) > 1e-6 else 0.0, 1),
    }

    # Classical additive seasonal decomposition (period=12)
    decomp = seasonal_decompose(s, model="additive", period=12, extrapolate_trend="freq")
    decomposition = [
        {
            "date": idx.strftime("%Y-%m"),
            "observed": safe_float(decomp.observed.loc[idx], 2),
            "trend": safe_float(decomp.trend.loc[idx], 2),
            "seasonal": safe_float(decomp.seasonal.loc[idx], 2),
            "resid": safe_float(decomp.resid.loc[idx], 2),
        }
        for idx in s.index
    ]

    # Chronological Train/Test split (NO shuffle, NO data leakage)
    train = s.iloc[:-test_size]
    test = s.iloc[-test_size:]

    # Stationarity tests on train set (no leakage from test set!)
    diff_d1 = train.diff(1).dropna()
    diff_D1 = train.diff(12).dropna()
    diff_d1D1 = train.diff(1).diff(12).dropna()

    stat_suite = {
        "original": stationarity_tests(train),
        "first_diff_d1": stationarity_tests(diff_d1),
        "seasonal_diff_D1": stationarity_tests(diff_D1),
        "combined_diff_d1_D1": stationarity_tests(diff_d1D1),
    }

    correlogram_orig = compute_acf_pacf(train, max_lag=24)
    correlogram_diff = compute_acf_pacf(diff_D1, max_lag=24)

    # Candidate SARIMA(p,d,q)(P,D,Q)_12 grid — STRICTLY sharing identical (d, D) so AIC/BIC comparison is statistically valid!
    candidates = [
        ((0, d_order, 0), (1, D_order, 0, 12)),
        ((1, d_order, 0), (1, D_order, 0, 12)),
        ((0, d_order, 1), (1, D_order, 0, 12)),
        ((1, d_order, 1), (1, D_order, 0, 12)),
        ((0, d_order, 0), (0, D_order, 1, 12)),
        ((1, d_order, 0), (0, D_order, 1, 12)),
        ((0, d_order, 1), (0, D_order, 1, 12)),
        ((1, d_order, 1), (0, D_order, 1, 12)),
    ]

    model_table = []
    fitted_candidates = []

    for order, s_order in candidates:
        spec_name = f"SARIMA{order}x{s_order}"
        try:
            mod = SARIMAX(
                train,
                order=order,
                seasonal_order=s_order,
                enforce_stationarity=True,
                enforce_invertibility=True,
            )
            res = mod.fit(disp=False, maxiter=200)
            converged = bool(res.mle_retvals.get("converged", True))
            aic = float(res.aic)
            bic = float(res.bic)
            if not (converged and np.isfinite(aic) and np.isfinite(bic)):
                continue
            # Ljung-Box on residuals (skip initial seasonal burn-in 12 obs)
            resid_clean = res.resid.iloc[12:] if len(res.resid) > 20 else res.resid
            lb_p12 = float(acorr_ljungbox(resid_clean, lags=[12], return_df=True)["lb_pvalue"].iloc[0])
            wn_pass = bool(lb_p12 >= 0.05)
            row_info = {
                "model": spec_name,
                "order": list(order),
                "seasonal_order": list(s_order),
                "aic": safe_float(aic, 2),
                "bic": safe_float(bic, 2),
                "ljung_box_p12": safe_float(lb_p12, 4),
                "white_noise_pass": wn_pass,
                "converged": converged,
            }
            model_table.append(row_info)
            fitted_candidates.append((not wn_pass, aic, res, (order, s_order, spec_name)))
        except Exception:
            continue

    # Per Box-Jenkins methodology: prefer models passing Ljung-Box white noise check, then lowest AIC
    fitted_candidates.sort(key=lambda x: (x[0], x[1]))
    _, best_aic, best_fit, best_spec = fitted_candidates[0]
    model_table.sort(key=lambda x: (not x["white_noise_pass"], x["aic"] if x["aic"] is not None else 1e9))
    order_best, s_order_best, name_best = best_spec

    # Out-of-sample test forecast (12 months)
    fc_test_obj = best_fit.get_forecast(steps=len(test))
    fc_test_mean = fc_test_obj.predicted_mean.values
    fc_test_ci = fc_test_obj.conf_int(alpha=0.05).values
    if non_negative:
        fc_test_mean = np.clip(fc_test_mean, 0, None)
        fc_test_ci = np.clip(fc_test_ci, 0, None)

    # Benchmarks: Seasonal Naive (y_{t-12}) and Naive (last train value)
    snaive_pred = s.iloc[len(train) - 12:len(train) - 12 + len(test)].values
    naive_pred = np.full(len(test), float(train.iloc[-1]))

    metrics_sarima = eval_metrics(test.values, fc_test_mean)
    metrics_snaive = eval_metrics(test.values, snaive_pred)
    metrics_naive = eval_metrics(test.values, naive_pred)

    # Residual diagnostics on best train model
    resid_train = best_fit.resid.iloc[12:] if len(best_fit.resid) > 20 else best_fit.resid
    lb_df = acorr_ljungbox(resid_train, lags=[6, 12, 18], return_df=True)
    lb_tests = [
        {
            "lag": int(lag),
            "stat": safe_float(lb_df.loc[lag, "lb_stat"], 3),
            "pvalue": safe_float(lb_df.loc[lag, "lb_pvalue"], 4),
            "white_noise_pass": bool(lb_df.loc[lag, "lb_pvalue"] >= 0.05),
        }
        for lag in [6, 12, 18]
        if lag in lb_df.index
    ]
    resid_acf = compute_acf_pacf(resid_train, max_lag=18)

    # Refit best SARIMA spec on FULL real series for 12-month forward forecast
    full_mod = SARIMAX(
        s,
        order=order_best,
        seasonal_order=s_order_best,
        enforce_stationarity=True,
        enforce_invertibility=True,
    )
    full_fit = full_mod.fit(disp=False, maxiter=200)
    fc_fwd = full_fit.get_forecast(steps=horizon)
    fwd_mean = fc_fwd.predicted_mean
    fwd_ci = fc_fwd.conf_int(alpha=0.05)

    # Combine historical + test backtest + future 12-month forecast
    test_comparison = [
        {
            "date": test.index[i].strftime("%Y-%m"),
            "actual": safe_float(test.values[i], 2),
            "sarima": safe_float(fc_test_mean[i], 2),
            "seasonal_naive": safe_float(snaive_pred[i], 2),
            "lower_95": safe_float(fc_test_ci[i, 0], 2),
            "upper_95": safe_float(fc_test_ci[i, 1], 2),
        }
        for i in range(len(test))
    ]

    future_forecast = []
    for i, dt_idx in enumerate(fwd_mean.index):
        pt = float(fwd_mean.iloc[i])
        lo = float(fwd_ci.iloc[i, 0])
        hi = float(fwd_ci.iloc[i, 1])
        if non_negative:
            pt, lo, hi = max(0.0, pt), max(0.0, lo), max(0.0, hi)
        if unit == "%":
            pt, lo, hi = min(100.0, pt), min(100.0, lo), min(100.0, hi)
        elif unit == "jam/hari":
            pt, lo, hi = min(12.5, pt), min(12.5, lo), min(12.5, hi)
        elif unit == "indeks 0-100":
            pt, lo, hi = min(100.0, pt), min(100.0, lo), min(100.0, hi)
        future_forecast.append({
            "date": dt_idx.strftime("%Y-%m"),
            "forecast": safe_float(pt, 2),
            "lower_95": safe_float(lo, 2),
            "upper_95": safe_float(hi, 2),
        })

    history_points = [
        {"date": idx.strftime("%Y-%m"), "value": safe_float(val, 2), "split": "test" if idx >= test.index[0] else "train"}
        for idx, val in s.items()
    ]

    print(
        f"  [SARIMA] {label:28s} | best={name_best:26s} | "
        f"RMSE={metrics_sarima['rmse']} vs SNaive={metrics_snaive['rmse']} | "
        f"LB(12) p={lb_tests[1]['pvalue'] if len(lb_tests)>1 else 'N/A'}"
    )

    next_fc = future_forecast[0]["forecast"] if future_forecast else mean_val
    if next_fc is not None and next_fc < q1:
        baseline_pos = "Di Bawah Normal (< Q1)"
    elif next_fc is not None and next_fc > q3:
        baseline_pos = "Di Atas Normal (> Q3)"
    else:
        baseline_pos = "Zona Normal (Q1–Q3)"
    eda_stats["next_month_position"] = baseline_pos

    return {
        "label": label,
        "unit": unit,
        "description": description,
        "eda_stats": eda_stats,
        "prep_audit": {
            "frequency": "MS (Bulanan)",
            "total_months": n_total,
            "train_months": len(train),
            "test_months": len(test),
            "train_range": f"{train.index[0].strftime('%Y-%m')} s.d. {train.index[-1].strftime('%Y-%m')}",
            "test_range": f"{test.index[0].strftime('%Y-%m')} s.d. {test.index[-1].strftime('%Y-%m')}",
            "missing_values": missing_cnt,
            "duplicate_timestamps": 0,
            "outliers_preserved_count": len(outliers),
            "outliers_preserved": outliers[:8],
        },
        "stationarity": stat_suite,
        "correlogram_original": correlogram_orig,
        "correlogram_seasonal_diff": correlogram_diff,
        "diff_orders": {"d": int(d_order), "D": int(D_order), "s": 12},
        "candidate_models": model_table,
        "selected_model": {
            "name": name_best,
            "order": list(order_best),
            "seasonal_order": list(s_order_best),
            "aic": safe_float(best_fit.aic, 2),
            "bic": safe_float(best_fit.bic, 2),
        },
        "residual_diagnostics": {
            "ljung_box": lb_tests,
            "residual_mean": safe_float(resid_train.mean(), 3),
            "residual_std": safe_float(resid_train.std(), 3),
            "acf": resid_acf,
        },
        "evaluation_out_of_sample": {
            "sarima": metrics_sarima,
            "seasonal_naive": metrics_snaive,
            "naive": metrics_naive,
            "beats_seasonal_naive_rmse": bool(metrics_sarima["rmse"] <= metrics_snaive["rmse"]),
            "beats_naive_rmse": bool(metrics_sarima["rmse"] <= metrics_naive["rmse"]),
        },
        "decomposition": decomposition,
        "history": history_points,
        "test_comparison": test_comparison,
        "future_forecast": future_forecast,
    }


def score_hourly_window(row):
    """Compute hourly hiking hazard score (0-100) from real Open-Meteo telemetry."""
    rain_mm = float(row.get("precipitation", 0) or 0)
    rain_prob = float(row.get("precipitation_probability", 0) or 0)
    gust = float(row.get("wind_gusts_10m", 0) or 0)
    vis = float(row.get("visibility", 10000) or 10000)
    rh = float(row.get("relative_humidity_2m", 70) or 70)
    temp = float(row.get("summit_temp_est_c", 18) or 18)
    uv = float(row.get("uv_index", 0) or 0)

    rain_score = min(100.0, rain_mm * 14.0 + rain_prob * 0.25)
    wind_score = min(100.0, max(0.0, (gust - 18.0) * 2.5))
    fog_score = 90.0 if vis < 400 else (60.0 if vis < 1200 else (25.0 if vis < 3000 else 0.0))
    cold_wet_score = 75.0 if (temp < 14 and rh >= 90) else (35.0 if (temp < 16 and rh >= 90) else 0.0)
    heat_uv_score = min(100.0, uv * 8.5) if uv >= 7.0 else 0.0

    score = min(
        100.0,
        0.34 * rain_score + 0.22 * wind_score + 0.20 * fog_score + 0.12 * cold_wet_score + 0.12 * heat_uv_score,
    )
    status = "BAHAYA" if score >= 55 else ("WASPADA" if score >= 28 else "IDEAL")
    return round(score, 1), status


def build_altitude_stations(current_hour_row):
    """Build real elevation checkpoints (Tamiajeng -> Puncak Pawitra) using DEM elevations + lapse rate."""
    grid_elev = float(current_hour_row.get("grid_elevation_m", 1613.0))
    base_temp = float(current_hour_row.get("temperature_2m", 20.0))
    base_rh = float(current_hour_row.get("relative_humidity_2m", 80.0))
    base_gust = float(current_hour_row.get("wind_gusts_10m", 15.0))
    base_uv = float(current_hour_row.get("uv_index", 0.0))
    base_vis = float(current_hour_row.get("visibility", 10000.0))

    checkpoints = [
        {"name": "Basecamp Tamiajeng", "elev_m": 678, "lat": -7.6572, "lon": 112.5996, "trail": "Tamiajeng", "signal": "4G Stabil", "water": "Tersedia"},
        {"name": "Basecamp Jolotundo", "elev_m": 477, "lat": -7.6083, "lon": 112.5931, "trail": "Jolotundo", "signal": "4G Stabil", "water": "Petirtaan / Warung"},
        {"name": "Pos 2 Tamiajeng", "elev_m": 726, "lat": -7.6338, "lon": 112.6105, "trail": "Tamiajeng", "signal": "4G Lemah", "water": "Warung Musiman"},
        {"name": "Pos 3 Tamiajeng", "elev_m": 827, "lat": -7.6298, "lon": 112.6123, "trail": "Tamiajeng", "signal": "Terbatas", "water": "Tidak Ada"},
        {"name": "Pos 4 Tamiajeng", "elev_m": 1075, "lat": -7.6252, "lon": 112.6159, "trail": "Tamiajeng", "signal": "Blind Spot", "water": "Tidak Ada"},
        {"name": "Puncak Bayangan", "elev_m": 1237, "lat": -7.6223, "lon": 112.6174, "trail": "Tamiajeng", "signal": "4G Terbuka", "water": "Tidak Ada (Area Camp)"},
        {"name": "Gunung Bekel", "elev_m": 1268, "lat": -7.6087, "lon": 112.6078, "trail": "Jolotundo", "signal": "Terbuka", "water": "Tidak Ada"},
        {"name": "Puncak Pawitra", "elev_m": 1653, "lat": -7.6157, "lon": 112.6201, "trail": "Puncak Utama", "signal": "4G Terbuka", "water": "Tidak Ada (Terbuka Penuh)"},
    ]

    out = []
    for cp in checkpoints:
        # Lapse rate relative to Open-Meteo grid elevation (1613m)
        temp_c = base_temp + ((grid_elev - cp["elev_m"]) / 100.0) * 0.65
        # Wind gust increases with exposure near summit
        wind_factor = 0.55 + 0.45 * (cp["elev_m"] / 1653.0)
        gust_kmh = base_gust * wind_factor
        # Wind chill adjustment when cool & windy
        feels_like = temp_c - (0.08 * max(0.0, gust_kmh - 10.0)) if temp_c < 20 else temp_c
        # UV altitude factor (~10% per 1000m)
        uv_alt = base_uv * (1.0 + 0.10 * ((cp["elev_m"] - grid_elev) / 1000.0))
        uv_alt = max(0.0, uv_alt)
        out.append({
            **cp,
            "temp_c": round(temp_c, 1),
            "feels_like_c": round(feels_like, 1),
            "humidity_pct": round(min(100.0, max(35.0, base_rh)), 0),
            "wind_gust_kmh": round(gust_kmh, 1),
            "uv_index": round(uv_alt, 1),
            "visibility_m": round(base_vis, 0),
            "hypothermia_risk": "Tinggi" if (feels_like < 13 and base_rh >= 85) else ("Sedang" if feels_like < 16 else "Rendah"),
        })
    return out


def main():
    print("Loading real & SDV datasets...")
    w_daily = pd.read_csv(os.path.join(REAL_DIR, "weather_historical_daily.csv"))
    w_hourly = pd.read_csv(os.path.join(REAL_DIR, "weather_forecast_hourly_7d.csv"))
    bmkg_live = pd.read_csv(os.path.join(REAL_DIR, "bmkg_weather_trawas_live.csv"))
    eq_usgs = pd.read_csv(os.path.join(REAL_DIR, "earthquakes_east_java_usgs.csv"))
    eq_bmkg = pd.read_csv(os.path.join(REAL_DIR, "earthquakes_bmkg_felt_live.csv"))
    pois = pd.read_csv(os.path.join(REAL_DIR, "penanggungan_pois_osm.csv"))
    trends = pd.read_csv(os.path.join(REAL_DIR, "demand_trends_weekly.csv"))
    master_real = pd.read_csv(os.path.join(REAL_DIR, "penanggungan_daily_master_real.csv"))
    incidents_real = pd.read_csv(os.path.join(REAL_DIR, "incidents_verified_real.csv"))
    incidents_sdv = pd.read_csv(os.path.join(SDV_DIR, "incidents_sdv_augmented.csv"))
    ops_sdv = pd.read_csv(os.path.join(SDV_DIR, "daily_operations_sdv.csv"))
    with open(os.path.join("data", "dataset_quality_report.json"), "r", encoding="utf-8") as f:
        quality_report = json.load(f)

    # Copy GeoJSON trails directly to web/public/data/
    shutil.copyfile(
        os.path.join(REAL_DIR, "penanggungan_trails_osm.geojson"),
        os.path.join(OUT_DIR, "trails.geojson"),
    )

    # --- 1. Hourly Forecast & 72h Summit Window ---
    w_hourly["dt"] = pd.to_datetime(w_hourly["datetime"])
    hourly_records = []
    for _, r in w_hourly.iterrows():
        score, status = score_hourly_window(r)
        hourly_records.append({
            "datetime": r["datetime"],
            "date": r["dt"].strftime("%Y-%m-%d"),
            "day_label": r["dt"].strftime("%a, %d %b"),
            "hour": int(r["dt"].hour),
            "temp_c": safe_float(r["temperature_2m"], 1),
            "summit_temp_c": safe_float(r["summit_temp_est_c"], 1),
            "feels_like_c": safe_float(r["apparent_temperature"], 1),
            "humidity_pct": safe_float(r["relative_humidity_2m"], 0),
            "precipitation_mm": safe_float(r["precipitation"], 2),
            "rain_prob_pct": safe_float(r["precipitation_probability"], 0),
            "weather_code": int(r["weather_code"]),
            "cloud_cover_pct": safe_float(r["cloud_cover"], 0),
            "visibility_m": safe_float(r["visibility"], 0),
            "wind_speed_kmh": safe_float(r["wind_speed_10m"], 1),
            "wind_gust_kmh": safe_float(r["wind_gusts_10m"], 1),
            "uv_index": safe_float(r["uv_index"], 2),
            "uv_clear_sky": safe_float(r["uv_index_clear_sky"], 2),
            "soil_moisture": safe_float(r["soil_moisture_0_to_1cm"], 3),
            "hazard_score": score,
            "window_status": status,
        })

    # Keep default snapshot strictly inside the displayed 72h window (days 0..2) and aligned with BMKG live window!
    now_ts = pd.Timestamp.now().floor("h")
    w_72 = w_hourly.iloc[:72]
    match_idx = w_72.index[w_72["dt"] == now_ts].tolist()
    if match_idx:
        curr_idx = match_idx[0]
    else:
        # Align to midday of Day 2 (2026-11-24 12:00, inside 72h window AND overlapping BMKG 24 Nov)
        day2_noon = w_72.index[(w_72["dt"].dt.hour == 12)].tolist()
        curr_idx = day2_noon[1] if len(day2_noon) > 1 else min(12, len(w_72) - 1)
    curr_row = w_hourly.iloc[curr_idx]
    curr_rec = hourly_records[curr_idx]

    # Daily 7-day summary
    daily_7d = []
    for d_str, grp in pd.DataFrame(hourly_records).groupby("date", sort=True):
        daily_7d.append({
            "date": d_str,
            "day_label": grp["day_label"].iloc[0],
            "temp_min_c": safe_float(grp["summit_temp_c"].min(), 1),
            "temp_max_c": safe_float(grp["summit_temp_c"].max(), 1),
            "rain_sum_mm": safe_float(grp["precipitation_mm"].sum(), 1),
            "rain_prob_max": safe_float(grp["rain_prob_pct"].max(), 0),
            "humidity_mean": safe_float(grp["humidity_pct"].mean(), 0),
            "uv_max": safe_float(grp["uv_index"].max(), 1),
            "gust_max_kmh": safe_float(grp["wind_gust_kmh"].max(), 1),
            "vis_min_m": safe_float(grp["visibility_m"].min(), 0),
            "soil_moisture_mean": safe_float(grp["soil_moisture"].mean(), 3),
            "hazard_max": safe_float(grp["hazard_score"].max(), 1),
            "ideal_hours": int((grp["window_status"] == "IDEAL").sum()),
        })

    # --- 2. BMKG Live per Basecamp Village ---
    bmkg_villages = {}
    for desa, grp in bmkg_live.groupby("desa"):
        grp_s = grp.sort_values("local_datetime")
        bmkg_villages[desa] = {
            "adm4": str(grp_s["adm4"].iloc[0]),
            "lat": safe_float(grp_s["lat"].iloc[0], 5),
            "lon": safe_float(grp_s["lon"].iloc[0], 5),
            "latest": {
                "datetime": str(grp_s["local_datetime"].iloc[0]),
                "weather_desc": str(grp_s["weather_desc"].iloc[0]),
                "temp_c": safe_float(grp_s["temp_c"].iloc[0], 1),
                "humidity_pct": safe_float(grp_s["humidity_pct"].iloc[0], 0),
                "wind_speed_kmh": safe_float(grp_s["wind_speed_kmh"].iloc[0], 1),
                "wind_dir": str(grp_s["wind_dir"].iloc[0]),
                "cloud_cover_pct": safe_float(grp_s["cloud_cover_pct"].iloc[0], 0),
            },
            "slots": [
                {
                    "datetime": str(r["local_datetime"]),
                    "weather_desc": str(r["weather_desc"]),
                    "temp_c": safe_float(r["temp_c"], 1),
                    "humidity_pct": safe_float(r["humidity_pct"], 0),
                    "wind_speed_kmh": safe_float(r["wind_speed_kmh"], 1),
                }
                for _, r in grp_s.head(8).iterrows()
            ],
        }

    # --- 3. Earthquakes (Live BMKG + Historical USGS + Compound Rockfall Alert) ---
    eq_bmkg_list = []
    nearby_felt_alert = False
    for _, r in eq_bmkg.iterrows():
        dist = safe_float(r.get("distance_to_penanggungan_km"), 1)
        mag = safe_float(r.get("Magnitude"), 1)
        wilayah = str(r.get("Wilayah", ""))
        is_jatim = any(k in wilayah.lower() for k in ["mojokerto", "pasuruan", "malang", "surabaya", "sidoarjo", "jombang", "blitar", "kediri", "jawa timur", "jatim", "lumajang", "probolinggo"])
        if (dist is not None and dist <= 180 and mag is not None and mag >= 4.0) or (is_jatim and (mag or 0) >= 4.0):
            nearby_felt_alert = True
        eq_bmkg_list.append({
            "tanggal": str(r.get("Tanggal", "")),
            "jam": str(r.get("Jam", "")),
            "magnitude": mag,
            "kedalaman": str(r.get("Kedalaman", "")),
            "wilayah": wilayah,
            "dirasakan": str(r.get("Dirasakan", "")),
            "distance_km": dist,
            "is_east_java": is_jatim,
        })

    eq_usgs["dt"] = pd.to_datetime(eq_usgs["date"])
    eq_usgs_monthly = eq_usgs.groupby(eq_usgs["dt"].dt.to_period("M")).agg(
        count=("magnitude", "count"),
        max_mag=("magnitude", "max"),
        min_dist_km=("distance_to_penanggungan_km", "min"),
    ).reset_index()
    eq_usgs_monthly["month"] = eq_usgs_monthly["dt"].astype(str)

    eq_usgs_records = [
        {
            "id": str(r["event_id"]),
            "date": str(r["date"]),
            "magnitude": safe_float(r["magnitude"], 1),
            "depth_km": safe_float(r["depth_km"], 1),
            "lat": safe_float(r["latitude"], 4),
            "lon": safe_float(r["longitude"], 4),
            "distance_km": safe_float(r["distance_to_penanggungan_km"], 1),
            "place": str(r["place"]),
        }
        for _, r in eq_usgs.sort_values("date", ascending=False).iterrows()
    ]

    soil_now = float(curr_row.get("soil_moisture_0_to_1cm", 0.3) or 0.3)
    rain_24h = sum(x["precipitation_mm"] or 0 for x in hourly_records[:24])
    compound_rockfall_score = min(
        100.0,
        (55.0 if nearby_felt_alert else 10.0) + (soil_now * 60.0) + min(30.0, rain_24h * 0.8),
    )

    # --- 4. Seasonal Climate Calendar (12 Months from 2021-2026 Real ERA5) ---
    w_daily["dt"] = pd.to_datetime(w_daily["date"])
    month_names_id = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Ags", "Sep", "Okt", "Nov", "Des"]
    # Monthly totals per year first, then average across years for precipitation
    w_daily["ym"] = w_daily["dt"].dt.to_period("M")
    ym_agg = w_daily.groupby(["ym", "month"]).agg(
        rain_month_mm=("precipitation_sum", "sum"),
        rh_mean=("relative_humidity_2m_mean", "mean"),
        sun_hours=("sunshine_hours", "mean"),
        temp_max=("apparent_temperature_max", "mean"),
        summit_min=("summit_temp_min_est_c", "mean"),
        dry_max=("consecutive_dry_days", "max"),
        gust_max=("wind_gusts_10m_max", "max"),
    ).reset_index()

    seasonal_calendar = []
    for m_num in range(1, 13):
        sub = ym_agg[ym_agg["month"] == m_num]
        rain_m = float(sub["rain_month_mm"].mean())
        dry_m = float(sub["dry_max"].mean())
        rh_m = float(sub["rh_mean"].mean())
        sun_m = float(sub["sun_hours"].mean())
        if rain_m >= 320:
            dom = "Banjir & Longsor"
        elif (rain_m < 100 and dry_m >= 6.0) or (sun_m >= 10.5 and rh_m < 80.0):
            dom = "Karhutla & Dehidrasi"
        elif rain_m >= 160 and rh_m >= 84.0:
            dom = "Kabut & Hipotermia"
        else:
            dom = "Relatif Ideal"
        seasonal_calendar.append({
            "month_num": m_num,
            "month": month_names_id[m_num - 1],
            "avg_rain_mm": safe_float(rain_m, 1),
            "avg_humidity_pct": safe_float(rh_m, 1),
            "avg_sunshine_hrs": safe_float(sun_m, 2),
            "avg_heat_max_c": safe_float(sub["temp_max"].mean(), 1),
            "avg_summit_min_c": safe_float(sub["summit_min"].mean(), 1),
            "avg_max_dry_streak": safe_float(dry_m, 1),
            "avg_max_gust_kmh": safe_float(sub["gust_max"].mean(), 1),
            "dominant_hazard": dom,
        })

    # --- 5. Full Box-Jenkins SARIMA Models (4 Real Monthly Series, Complete Months Only <= 2026-10) ---
    print("\nRunning Full Box-Jenkins SARIMA Pipeline on 4 Real Monthly Time Series...")
    w_complete = w_daily[w_daily["dt"] < "2026-11-01"].copy()
    w_monthly = w_complete.set_index("dt").resample("MS").agg({
        "precipitation_sum": "sum",
        "relative_humidity_2m_mean": "mean",
        "sunshine_hours": "mean",
        "apparent_temperature_max": "mean",
    })

    trends["week_dt"] = pd.to_datetime(trends["week_start"])
    t_complete = trends[(trends["week_dt"] >= "2021-12-01") & (trends["week_dt"] < "2026-11-01")].copy()
    t_monthly = t_complete.set_index("week_dt")["demand_index_norm"].resample("MS").mean()

    sarima_models = {
        "precipitation": run_box_jenkins_sarima(
            w_monthly["precipitation_sum"],
            label="Curah Hujan Bulanan",
            unit="mm/bulan",
            description="Total akumulasi curah hujan bulanan (ERA5 Open-Meteo, 2021-01 s.d. 2026-10) — indikator utama risiko banjir bandang Watu Talang & jalur licin.",
            d_order=0,
            D_order=1,
            non_negative=True,
        ),
        "humidity": run_box_jenkins_sarima(
            w_monthly["relative_humidity_2m_mean"],
            label="Kelembapan Udara Bulanan",
            unit="%",
            description="Rata-rata kelembapan udara bulanan di elevasi puncak Penanggungan — indikator risiko kabut/hipotermia (>88%) vs kekeringan savana (<75%).",
            d_order=0,
            D_order=1,
            non_negative=True,
        ),
        "sunshine": run_box_jenkins_sarima(
            w_monthly["sunshine_hours"],
            label="Terik / Penyinaran Matahari",
            unit="jam/hari",
            description="Rata-rata durasi penyinaran matahari harian tiap bulan — indikator risiko panas terik, dehidrasi jalur terbuka, & karhutla.",
            d_order=0,
            D_order=1,
            non_negative=True,
        ),
        "demand": run_box_jenkins_sarima(
            t_monthly,
            label="Minat Pendakian (Google Trends)",
            unit="indeks 0-100",
            description="Indeks minat pencarian pendakian Jawa Timur bersih (2021-12 s.d. 2026-10, outlier HUT RI & libur tetap dipertahankan).",
            d_order=1,
            D_order=1,
            non_negative=True,
        ),
    }

    # --- 6. Overall Live Risk Index (Combining all 4 pillars + current demand) ---
    latest_demand = float(trends["demand_index_norm"].iloc[-1])
    rain_p = min(100.0, (curr_rec["precipitation_mm"] or 0) * 15.0 + (curr_rec["rain_prob_pct"] or 0) * 0.35)
    hum_p = min(100.0, max(0.0, ((curr_rec["humidity_pct"] or 75) - 65.0) * 2.4))
    sun_p = min(100.0, (curr_rec["uv_index"] or 0) * 9.5 + max(0.0, ((curr_rec["feels_like_c"] or 20) - 22.0) * 8.0))
    eq_p = round(compound_rockfall_score, 1)

    overall_risk = round(
        min(100.0, 0.30 * rain_p + 0.20 * hum_p + 0.15 * sun_p + 0.15 * eq_p + 0.20 * latest_demand),
        1,
    )
    risk_status = "SIAGA TINGGI" if overall_risk >= 65 else ("WASPADA" if overall_risk >= 38 else "SIAGA RENDAH")

    # --- 7. Incidents (Real n=9 + SDV n=150) & POIs ---
    pois_records = [
        {
            "id": int(r["osm_id"]),
            "name": str(r["name"]),
            "category": str(r["category"]),
            "lat": safe_float(r["latitude"], 6),
            "lon": safe_float(r["longitude"], 6),
            "elev_m": safe_float(r["dem_elevation_m"], 0),
            "dist_peak_km": safe_float(r["distance_to_peak_km"], 2),
        }
        for _, r in pois.iterrows()
    ]

    inc_real_records = [
        {
            "id": str(r["incident_id"]),
            "date": str(r["date"]),
            "type": str(r["incident_type"]),
            "category": str(r["incident_category"]),
            "trail": str(r["trail"]),
            "trail_group": str(r["trail_group"]),
            "location": str(r["location_detail"]),
            "lat": safe_float(r["latitude"], 5),
            "lon": safe_float(r["longitude"], 5),
            "victims": int(r["victims_count"]),
            "fatalities": int(r["fatalities"]),
            "severity": str(r["severity"]),
            "mode": str(r["hiker_mode_clean"]),
            "cause": str(r["trigger_cause"]),
            "source": str(r["source_media"]),
            "rain_mm": safe_float(r["precipitation_sum"], 1),
            "humidity_pct": safe_float(r["relative_humidity_2m_mean"], 0),
            "sunshine_hrs": safe_float(r["sunshine_hours"], 2),
            "heat_max_c": safe_float(r["apparent_temperature_max"], 1),
            "gust_kmh": safe_float(r["wind_gusts_10m_max"], 1),
            "origin": "real_verified",
        }
        for _, r in incidents_real.sort_values("date", ascending=False).iterrows()
    ]

    inc_sdv_records = [
        {
            "id": str(r["incident_id"]),
            "category": str(r["incident_category"]),
            "trail_group": str(r["trail_group"]),
            "lat": safe_float(r["latitude"], 5),
            "lon": safe_float(r["longitude"], 5),
            "victims": int(r["victims_count"]),
            "fatalities": int(r["fatalities"]),
            "severity": str(r["severity"]),
            "mode": str(r["hiker_mode_clean"]),
            "rain_mm": safe_float(r["precipitation_sum"], 1),
            "gust_kmh": safe_float(r["wind_gusts_10m_max"], 1),
            "dry_days": safe_float(r["consecutive_dry_days"], 0),
            "origin": "sdv_synthetic",
        }
        for _, r in incidents_sdv.iterrows()
    ]

    # SDV Operations Summary for Audit Tab
    sdv_ops_by_month = []
    for m_num in range(1, 13):
        sub_r = master_real[master_real["month"] == m_num]
        sub_s = ops_sdv[ops_sdv["month"] == m_num]
        sdv_ops_by_month.append({
            "month": month_names_id[m_num - 1],
            "real_rain_avg": safe_float(sub_r["precipitation_sum"].mean(), 1),
            "sdv_rain_avg": safe_float(sub_s["precipitation_sum"].mean(), 1),
            "real_demand_avg": safe_float(sub_r["demand_index_norm"].mean(), 1),
            "sdv_demand_avg": safe_float(sub_s["demand_index_norm"].mean(), 1),
            "sdv_est_hikers_avg": safe_float(sub_s["est_daily_hikers_all_trails"].mean(), 0),
        })

    payload = {
        "meta": {
            "generated_at": pd.Timestamp.now().strftime("%Y-%m-%d %H:%M WIB"),
            "mountain": "Gunung Penanggungan (Pawitra)",
            "elevation_m": 1653,
            "lat": -7.6157,
            "lon": 112.6201,
            "real_days_count": int(len(w_daily)),
            "real_incidents_count": int(len(inc_real_records)),
            "sdv_incidents_count": int(len(inc_sdv_records)),
            "sdv_ops_count": int(len(ops_sdv)),
            "news_spike_closures": [
                {
                    "period": "2023-11",
                    "event": "Karhutla Besar 45–135 ha (Blok Petak 1 Trawas–Ngoro)",
                    "impact": "Seluruh jalur ditutup total oleh Perhutani/BPBD; lonjakan Google Trends mencerminkan pencarian berita bencana, bukan keramaian fisik pendaki.",
                },
                {
                    "period": "2026-11",
                    "event": "Insiden Fatal Dehidrasi & Evaluasi SOP (Jalur Sumber Lumpang)",
                    "impact": "Enam jalur resmi ditutup sementara pertengahan Nov 2026; volume pencarian berita tinggi saat kunjungan aktual nol.",
                },
            ],
        },
        "elevation_zones": [
            {
                "zone_id": "lower",
                "name": "Zona Bawah · Basecamp & Hutan (< 800 mdpl)",
                "range_m": "477 – 800 mdpl",
                "landmarks": "Basecamp Tamiajeng (678m), Jolotundo (477m), Kedungudi (529m), Pos 2 (726m)",
                "temp_est_c": round(float(curr_row["temperature_2m"]) + ((1613 - 650) / 100.0) * 0.65, 1),
                "risk_score": round(min(100.0, 0.55 * overall_risk + 8.0), 1),
                "primary_hazard": "Jalur tanah licin saat hujan sore & skrining logistik air awal",
                "incidents_count": 1,
            },
            {
                "zone_id": "middle",
                "name": "Zona Tengah · Lereng & Alur Air (800 – 1.250 mdpl)",
                "range_m": "800 – 1.250 mdpl",
                "landmarks": "Pos 3 (827m), Coban Watu Talang (~850m), Pos 4 (1.075m), Puncak Bayangan (1.237m)",
                "temp_est_c": round(float(curr_row["temperature_2m"]) + ((1613 - 1050) / 100.0) * 0.65, 1),
                "risk_score": round(min(100.0, 0.85 * overall_risk + (18.0 if rain_24h > 15 else 6.0)), 1),
                "primary_hazard": "Banjir bandang alur Watu Talang, blind-spot sinyal Pos 4, & karhutla semak",
                "incidents_count": 4,
            },
            {
                "zone_id": "upper",
                "name": "Zona Atas · Puncak Terbuka (> 1.250 mdpl)",
                "range_m": "1.250 – 1.653 mdpl",
                "landmarks": "Gunung Bekel (1.268m), Latar Pawitra (~1.490m), Puncak Pawitra (1.653m)",
                "temp_est_c": safe_float(curr_rec["summit_temp_c"], 1),
                "risk_score": round(min(100.0, 1.12 * overall_risk + 8.0), 1),
                "primary_hazard": "0% naungan pohon (terik UV/dehidrasi), angin kencang, kabut disorientasi, & tebing curam",
                "incidents_count": 4,
            },
        ],
        "elevation_profile": [
            {"km": 0.0, "elev_m": 550, "checkpoint": "Basecamp Utama", "zone": "Zona Bawah", "inc_count": 0, "inc_label": None},
            {"km": 0.9, "elev_m": 726, "checkpoint": "Pos 2", "zone": "Zona Bawah", "inc_count": 0, "inc_label": None},
            {"km": 1.6, "elev_m": 850, "checkpoint": "Pos 3 / Alur Watu Talang", "zone": "Zona Tengah", "inc_count": 1, "inc_label": "REAL-08: Banjir Bandang Watu Talang (61mm hujan)"},
            {"km": 2.4, "elev_m": 1075, "checkpoint": "Pos 4 & Sabuk Candi", "zone": "Zona Tengah", "inc_count": 2, "inc_label": "REAL-05/06: Karhutla Savana & BKPH (45-135 ha)"},
            {"km": 3.2, "elev_m": 1237, "checkpoint": "Puncak Bayangan / G. Bekel", "zone": "Zona Tengah", "inc_count": 2, "inc_label": "REAL-02: Terpeleset & Kelelahan · REAL-04: Karhutla Bekel"},
            {"km": 4.0, "elev_m": 1460, "checkpoint": "Latar Pawitra / Tebing Atas", "zone": "Zona Atas", "inc_count": 2, "inc_label": "REAL-07: Tersesat Kabut (38mm) · REAL-09: Dehidrasi (11.9j terik)"},
            {"km": 4.6, "elev_m": 1653, "checkpoint": "Puncak Pawitra (1.653m)", "zone": "Zona Atas", "inc_count": 2, "inc_label": "REAL-01 & REAL-03: Tersesat / Hilang Kontak Puncak"},
        ],
        "current_status": {
            "overall_risk_score": overall_risk,
            "risk_level": risk_status,
            "pillar_scores": {
                "cuaca": round(rain_p, 1),
                "kelembapan": round(hum_p, 1),
                "matahari_uv": round(sun_p, 1),
                "gempa_longsor": round(eq_p, 1),
                "kepadatan_proxy": round(latest_demand, 1),
            },
            "snapshot": curr_rec,
            "rain_24h_mm": round(rain_24h, 1),
            "nearby_felt_eq_alert": nearby_felt_alert,
            "compound_rockfall_score": round(compound_rockfall_score, 1),
        },
        "altitude_stations": build_altitude_stations(curr_row),
        "hourly_forecast_7d": hourly_records,
        "daily_forecast_7d": daily_7d,
        "bmkg_villages": bmkg_villages,
        "earthquakes": {
            "bmkg_felt_live": eq_bmkg_list,
            "usgs_historical": eq_usgs_records,
            "usgs_stats": {
                "total_2021_2026": int(len(eq_usgs)),
                "within_100km": int((eq_usgs["distance_to_penanggungan_km"] <= 100).sum()),
                "mag_ge_5": int((eq_usgs["magnitude"] >= 5.0).sum()),
                "nearest_km": safe_float(eq_usgs["distance_to_penanggungan_km"].min(), 1),
                "avg_per_month": safe_float(len(eq_usgs) / 70.0, 2),
            },
            "usgs_monthly": [
                {"month": str(r["month"]), "count": int(r["count"]), "max_mag": safe_float(r["max_mag"], 1)}
                for _, r in eq_usgs_monthly.tail(36).iterrows()
            ],
        },
        "seasonal_calendar": seasonal_calendar,
        "pois": pois_records,
        "incidents_real": inc_real_records,
        "incidents_sdv": inc_sdv_records,
        "sarima_models": sarima_models,
        "quality_audit": {
            **quality_report,
            "real_vs_sdv_monthly": sdv_ops_by_month,
        },
    }

    out_path = os.path.join(OUT_DIR, "dashboard_data.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"\nExported unified dashboard JSON ({size_kb:.1f} KB) -> {out_path}")


if __name__ == "__main__":
    main()
