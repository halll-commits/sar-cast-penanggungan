import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Map as MapIcon,
  Compass,
  Shield,
  Mountain,
  Sun,
  Moon,
  RefreshCw,
} from 'lucide-react';
import SlidingTabs from './components/SlidingTabs';
import OverviewTab from './components/OverviewTab';
import TopoMapTab from './components/TopoMapTab';
import HikePlannerTab from './components/HikePlannerTab';
import { enrichWithLiveTelemetry } from './utils/liveTelemetry';

const HIKER_NAV_ITEMS = [
  { id: 'overview', label: 'Kondisi Gunung', shortLabel: 'Kondisi', icon: Activity },
  { id: 'map', label: 'Jalur, Pos & Puncak', shortLabel: 'Jalur', icon: MapIcon },
  { id: 'planner', label: 'Hike Planner', shortLabel: 'Planner', icon: Compass },
];

const SAR_NAV_ITEMS = [
  { id: 'overview', label: 'Ikhtisar & Posko', shortLabel: 'Posko', icon: Activity },
  { id: 'map', label: 'Jalur, Pos & Puncak', shortLabel: 'Jalur', icon: MapIcon },
  { id: 'planner', label: 'Hike Planner', shortLabel: 'Planner', icon: Compass },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [mode, setMode] = useState('hiker');
  const [theme, setTheme] = useState('light');
  const [data, setData] = useState(null);
  const [officialRoutes, setOfficialRoutes] = useState(null);
  const [syncingLive, setSyncingLive] = useState(false);
  const [error, setError] = useState(null);
  const baseDataRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const refreshLive = useCallback(async (baseObj) => {
    const src = baseObj || baseDataRef.current;
    if (!src) return;
    setSyncingLive(true);
    try {
      const liveData = await enrichWithLiveTelemetry(src);
      setData(liveData);
    } catch {
      // Fallback gracefully to base snapshot if offline
    } finally {
      setSyncingLive(false);
    }
  }, []);

  useEffect(() => {
    Promise.all([
      fetch('/data/dashboard_data.json').then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status} memuat dashboard_data.json`);
        return r.json();
      }),
      fetch('/data/official_routes.json').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(async ([dashData, routesJson]) => {
        baseDataRef.current = dashData;
        setOfficialRoutes(routesJson);
        setData(dashData);
        await refreshLive(dashData);
      })
      .catch((err) => setError(err.message));
  }, [refreshLive]);

  const navItems = useMemo(
    () => (mode === 'sar' ? SAR_NAV_ITEMS : HIKER_NAV_ITEMS),
    [mode]
  );

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="field-card p-6 max-w-md text-center space-y-2">
          <h1 className="text-lg font-bold text-danger">Gagal memuat data</h1>
          <p className="text-xs text-ink-secondary">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-ink-secondary">
          <Mountain className="w-5 h-5 text-safe animate-pulse" />
          <span>Memuat pantauan cuaca Gunung Penanggungan...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Calm Responsive Top Bar: 2 tidy rows on mobile, 1 unified row on desktop */}
      <header className="sticky top-0 z-40 border-b border-line bg-header backdrop-blur-md">
        <div className="max-w-[1380px] mx-auto px-3.5 sm:px-4 md:px-6 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
          {/* Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-safe/12 border border-safe/30 flex items-center justify-center text-safe">
              <Mountain className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-[15px] tracking-tight text-ink">
              SAR-Cast Penanggungan
            </span>
          </div>

          {/* 3 Public Navigation Tabs — full-width 3-col on mobile (order-3), centered on desktop (lg:order-2) */}
          <div className="order-3 lg:order-2 w-full lg:w-auto flex justify-center">
            <SlidingTabs
              items={navItems}
              activeId={activeTab}
              accent={mode === 'sar' ? 'warn' : 'safe'}
              onChange={(tab) => {
                setActiveTab(tab);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>

          {/* Compact Right Controls (stays on row 1 beside brand on mobile) */}
          <div className="order-2 lg:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg surface-inset text-xs"
              role="group"
              aria-label="Mode tampilan pengguna"
            >
              <button
                type="button"
                onClick={() => setMode('hiker')}
                title="Mode Pendaki: fokus cuaca, jalur, dan rencana naik"
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  mode === 'hiker'
                    ? 'bg-safe text-white dark:text-canvas'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>Pendaki</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('sar')}
                title="Mode Posko SAR: tampilkan protokol siaga & pantauan gempa regional"
                className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  mode === 'sar'
                    ? 'bg-warn text-white dark:text-canvas'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">SAR</span>
                <span className="hidden sm:inline">Posko SAR</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => refreshLive()}
              disabled={syncingLive}
              title="Perbarui data cuaca & gempa sekarang"
              aria-label="Perbarui data cuaca dan gempa sekarang"
              className="inline-flex items-center justify-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-lg surface-inset text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin text-safe' : ''}`} />
              <span className="hidden xl:inline">{syncingLive ? 'Memuat...' : 'Segarkan'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={
                theme === 'dark'
                  ? 'Ganti ke Outdoor Light (terang untuk luar ruangan + peta topografi terang)'
                  : 'Ganti ke Posko Dark (gelap untuk malam hari + peta dark basalt)'
              }
              aria-label={theme === 'dark' ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
              className="inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-lg surface-inset text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer transition-colors"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-sun" />
                  <span className="hidden sm:inline">Terang</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-sky" />
                  <span className="hidden sm:inline">Gelap</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 md:px-6 py-6 md:py-7">
        {activeTab === 'overview' && (
          <OverviewTab
            key="overview"
            data={data}
            mode={mode}
            theme={theme}
            onNavigate={setActiveTab}
          />
        )}
        {activeTab === 'map' && (
          <TopoMapTab
            key="map"
            data={data}
            officialRoutes={officialRoutes}
            mode={mode}
            theme={theme}
          />
        )}
        {activeTab === 'planner' && <HikePlannerTab key="planner" data={data} />}
      </main>

      {/* Clean Public Footer */}
      <footer className="border-t border-line mt-10 py-5 px-4 md:px-6 text-xs text-ink-muted">
        <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            SAR-Cast Penanggungan. Sumber data publik: Open-Meteo, BMKG, USGS Earthquake, dan OpenStreetMap.
          </span>
          <span className="font-mono-num">
            {data.meta.is_live ? `Live ${data.meta.generated_at}` : `Arsip ${data.meta.generated_at}`} — Keputusan akhir pendakian mengacu pada petugas basecamp.
          </span>
        </div>
      </footer>
    </div>
  );
}
