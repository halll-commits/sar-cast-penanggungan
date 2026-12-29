"""
Proxy Demand Puller — Gunung Penanggungan
Menarik data minat pencarian (Google Trends) sebagai proxy jumlah pendaki,
digabung dengan fitur kalender (weekend, hari libur nasional).

Install dulu:
    pip install pytrends pandas holidays

Catatan:
- Nilai Trends 0-100 itu RELATIF terhadap titik puncak dalam rentang waktu yang diminta,
  bukan angka pendaki absolut. Perlakukan sebagai "indeks minat", bukan ground truth.
- Kalau Google Trends rate-limit (429), tunggu beberapa menit lalu run ulang.
"""

# pip install pandas pytrends holidays
import time
import pandas as pd
from pytrends.request import TrendReq
import holidays

# ---- Konfigurasi ----
KEYWORDS = ["pendakian penanggungan", "gunung penanggungan", "tiket penanggungan"]
GEO = "ID-JI"          # Jawa Timur
TIMEFRAME = "today 5-y"  # 5 tahun terakhir, resolusi mingguan otomatis dari Google
OUTPUT_PATH = "penanggungan_demand_proxy.csv"


def pull_trends(keywords, geo, timeframe):
    import random
    from pytrends.exceptions import TooManyRequestsError

    requests_args = {
        'headers': {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
    }

    max_retries = 5
    for attempt in range(max_retries):
        try:
            print(f"Menghubungi Google Trends (Percobaan {attempt + 1}/{max_retries})...")
            pytrends = TrendReq(hl="id-ID", tz=420, requests_args=requests_args)
            pytrends.build_payload(keywords, cat=0, timeframe=timeframe, geo=geo, gprop="")
            df = pytrends.interest_over_time()

            if df.empty:
                raise RuntimeError("Tidak ada data — cek keyword atau geo, atau kena rate limit.")

            if "isPartial" in df.columns:
                df = df.drop(columns=["isPartial"])

            df = df.reset_index().rename(columns={"date": "week_start"})
            return df
        except TooManyRequestsError as e:
            if attempt == max_retries - 1:
                print("Gagal setelah percobaan maksimal karena rate limit.")
                raise e
            wait_time = (30 * (attempt + 1)) + random.uniform(5, 15)
            print(f"Terkena rate limit (429). Menunggu {wait_time:.1f} detik sebelum mencoba lagi...")
            time.sleep(wait_time)


def add_calendar_features(df):
    id_holidays = holidays.Indonesia(years=range(df["week_start"].dt.year.min(),
                                                   df["week_start"].dt.year.max() + 1))

    df["is_weekend_start"] = df["week_start"].dt.dayofweek >= 5

    # cek apakah ada hari libur nasional dalam minggu tsb (week_start s/d +6 hari)
    def week_has_holiday(start_date):
        return any((start_date + pd.Timedelta(days=i)) in id_holidays for i in range(7))

    df["has_holiday_in_week"] = df["week_start"].apply(week_has_holiday)
    df["month"] = df["week_start"].dt.month

    # flag musim liburan sekolah kasar (Juni-Juli, Desember-awal Januari)
    df["is_school_holiday_season"] = df["month"].isin([6, 7, 12])

    return df


if __name__ == "__main__":
    print("Menarik data Google Trends...")
    trends_df = pull_trends(KEYWORDS, GEO, TIMEFRAME)
    time.sleep(1)

    print("Menambahkan fitur kalender...")
    final_df = add_calendar_features(trends_df)

    final_df.to_csv(OUTPUT_PATH, index=False)
    print(f"Selesai. Data tersimpan di {OUTPUT_PATH}")
    print(final_df.head(10))
