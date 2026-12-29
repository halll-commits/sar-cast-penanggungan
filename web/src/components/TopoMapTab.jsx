import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import {
  MapContainer,
  TileLayer,
  Pane,
  Polyline,
  Marker,
  CircleMarker,
  Popup,
  Tooltip as LeafletTooltip,
  useMap,
} from 'react-leaflet';
import {
  Layers,
  Mountain,
  Tent,
  Flag,
  Clock,
  Droplets,
  AlertTriangle,
  Activity,
} from 'lucide-react';

const BASEMAPS = {
  dark_topo: {
    label: 'Topografi Dark Basalt',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, SRTM | Kontur: OpenTopoMap (Dark Basalt)',
    tileClass: 'dark-basalt-topo-tiles',
  },
  light_topo: {
    label: 'Topografi Terang',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, SRTM | Style: OpenTopoMap',
    tileClass: '',
  },
  satellite: {
    label: 'Citra Satelit',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery',
    tileClass: '',
  },
};

const DEFAULT_MOUNTAIN_BOUNDS = [
  [-7.6467, 112.593],
  [-7.5896, 112.6469],
];

function CandiIconSvg({ className = 'w-2.5 h-2.5' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2v3" />
      <path d="M9 5h6l1 4H8l1-4Z" />
      <path d="M6 9h12l1 5H5l1-5Z" />
      <path d="M4 14h16v6H4v-6Z" />
      <path d="M10 20v-4h4v4" />
      <path d="M2 20h20" />
    </svg>
  );
}

function createWaypointIcon(type) {
  if (type === 'candi') {
    return L.divIcon({
      className: 'route-pin-icon',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12],
      html: `
        <div style="width:24px;height:24px;border-radius:6px;background:#C89B54;border:1.8px solid #0D1114;box-shadow:0 2px 8px rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;" title="Situs Candi">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0D1114" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2v3"/><path d="M9 5h6l1 4H8l1-4Z"/><path d="M6 9h12l1 5H5l1-5Z"/><path d="M4 14h16v6H4v-6Z"/><path d="M10 20v-4h4v4"/><path d="M2 20h20"/>
          </svg>
        </div>
      `,
    });
  }

  if (type === 'peak') {
    return L.divIcon({
      className: 'route-pin-icon',
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -16],
      html: `
        <div style="width:34px;height:34px;border-radius:999px;background:#F59E0B;border:2.5px solid #0D1114;box-shadow:0 4px 12px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;" title="Puncak">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0D1114" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="m8 3 4 8 5-5 5 15H2L8 3z"/>
          </svg>
        </div>
      `,
    });
  }

  if (type === 'camp') {
    return L.divIcon({
      className: 'route-pin-icon',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -14],
      html: `
        <div style="width:28px;height:28px;border-radius:8px;background:#10B981;border:2px solid #0D1114;box-shadow:0 3px 10px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;" title="Tempat Camp">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0D1114" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/>
          </svg>
        </div>
      `,
    });
  }

  return L.divIcon({
    className: 'route-pin-icon',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -13],
    html: `
      <div style="width:26px;height:26px;border-radius:7px;background:#3B82F6;border:2px solid #0D1114;box-shadow:0 3px 10px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;" title="Pos Pendakian">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>
        </svg>
      </div>
    `,
  });
}

function MapViewportUpdater({ bounds, paddingPx = 22, viewTarget }) {
  const map = useMap();
  useEffect(() => {
    const syncView = () => {
      map.invalidateSize({ animate: false });
      if (viewTarget) {
        map.setView(viewTarget.center, viewTarget.zoom, { animate: true });
      } else if (bounds && bounds.length >= 2) {
        map.fitBounds(bounds, {
          padding: [paddingPx, paddingPx],
          maxZoom: 14.5,
          animate: true,
        });
      }
    };
    syncView();
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 160);
    return () => window.clearTimeout(timer);
  }, [bounds, paddingPx, viewTarget, map]);
  return null;
}

const TRANSPARENT_TILE =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export default function TopoMapTab({ data, officialRoutes, mode = 'sar', theme = 'dark' }) {
  const [mapLayer, setMapLayer] = useState('topo');
  const [selectedRouteId, setSelectedRouteId] = useState('all');

  // Optional secondary hazard/heritage layers
  const [showRealIncidents, setShowRealIncidents] = useState(false);
  const [showCandi, setShowCandi] = useState(false);
  const [showSdvHeatmap, setShowSdvHeatmap] = useState(false);
  const [showEarthquakes, setShowEarthquakes] = useState(false);
  const [regionalView, setRegionalView] = useState(null);

  // Sync topographic basemap automatically with global theme (Outdoor Light <-> Topografi Terang, Posko Dark <-> Dark Basalt)
  const activeBasemapKey =
    mapLayer === 'satellite'
      ? 'satellite'
      : theme === 'light'
        ? 'light_topo'
        : 'dark_topo';
  const activeBasemap = BASEMAPS[activeBasemapKey];

  // Ensure SAR-only overlays (SDV & USGS Earthquakes) turn off automatically in Hiker mode
  useEffect(() => {
    if (mode !== 'sar') {
      if (showSdvHeatmap) setShowSdvHeatmap(false);
      if (showEarthquakes) {
        setShowEarthquakes(false);
        setRegionalView(null);
      }
    }
  }, [mode, showSdvHeatmap, showEarthquakes]);

  const routes = officialRoutes?.routes || [];
  const mountainBounds = officialRoutes?.mountain_bounds || DEFAULT_MOUNTAIN_BOUNDS;
  const summitInfo = officialRoutes?.summit || {
    name: 'Puncak Pawitra (Gunung Penanggungan)',
    lat: -7.61566,
    lon: 112.620057,
    elev_m: 1653,
  };

  const activeRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || null,
    [routes, selectedRouteId]
  );

  const icons = useMemo(
    () => ({
      pos: createWaypointIcon('pos'),
      camp: createWaypointIcon('camp'),
      peak: createWaypointIcon('peak'),
      candi: createWaypointIcon('candi'),
    }),
    []
  );

  const candiPois = useMemo(
    () => (showCandi ? data.pois.filter((p) => p.category === 'historic_candi') : []),
    [data.pois, showCandi]
  );

  // Tight bounds for 'all' (mountain foot-to-peak fills ~75-80% viewport) vs selected route bounds
  const targetBounds = useMemo(() => {
    if (activeRoute && activeRoute.coordinates_latlon?.length) {
      return activeRoute.coordinates_latlon;
    }
    return mountainBounds;
  }, [activeRoute, mountainBounds]);

  const handleSelectRoute = (routeId) => {
    setRegionalView(null);
    setSelectedRouteId(routeId);
  };

  // Mode-aware optional layers (100% real data; Gempa Jatim USGS only shown in Mode Posko SAR)
  const overlayButtons = useMemo(() => {
    const items = [
      { key: 'inc', label: '9 Titik Insiden Nyata', state: showRealIncidents, set: setShowRealIncidents, dot: '#DC4C3E' },
      { key: 'candi', label: 'Situs Candi', state: showCandi, set: setShowCandi, dot: '#C89B54', isCandi: true },
    ];
    if (mode === 'sar') {
      items.push({
        key: 'eq',
        label: 'Gempa Jatim (USGS)',
        state: showEarthquakes,
        set: setShowEarthquakes,
        dot: '#4A93C4',
      });
    }
    return items;
  }, [mode, showRealIncidents, showCandi, showEarthquakes]);

  return (
    <div className="space-y-3.5 t-panel-enter">
      {/* COMPACT CONTROL BAR: 6-ROUTE PILL BUTTONS (DOUBLES AS COLOR LEGEND) + BASEMAP SWITCHER */}
      <section className="field-card p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => handleSelectRoute('all')}
            className={`px-3 py-1.5 rounded-full border font-semibold cursor-pointer transition-colors ${
              selectedRouteId === 'all'
                ? 'bg-ink text-canvas border-ink'
                : 'surface-inset text-ink-secondary hover:text-ink'
            }`}
          >
            Semua 6 Jalur
          </button>
          {routes.map((r) => {
            const active = selectedRouteId === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSelectRoute(r.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-medium cursor-pointer transition-all ${
                  active
                    ? mode === 'sar'
                      ? 'bg-surface-2 border-warn/60 text-ink ring-1 ring-warn/50 font-semibold'
                      : 'bg-surface-2 border-safe/60 text-ink ring-1 ring-safe/50 font-semibold'
                    : 'surface-inset text-ink-secondary hover:text-ink'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: r.color, boxShadow: '0 0 6px rgba(0,0,0,0.4)' }}
                />
                {r.name}
              </button>
            );
          })}
        </div>

        {/* Unified Basemap Switcher (Topografi auto-syncs with Outdoor Light / Posko Dark) */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <span className="inline-flex items-center gap-1 text-xs text-ink-muted mr-0.5">
            <Layers className={`w-3.5 h-3.5 ${mode === 'sar' ? 'text-warn' : 'text-safe'}`} /> Peta:
          </span>
          <button
            type="button"
            onClick={() => setMapLayer('topo')}
            title="Peta kontur topografi (otomatis menyesuaikan tema Terang/Gelap)"
            className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
              mapLayer === 'topo'
                ? mode === 'sar'
                  ? 'bg-warn/15 border-warn/50 text-warn font-semibold'
                  : 'bg-safe/14 border-safe/50 text-safe font-semibold'
                : 'surface-inset text-ink-secondary hover:text-ink'
            }`}
          >
            Topografi
          </button>
          <button
            type="button"
            onClick={() => setMapLayer('satellite')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
              mapLayer === 'satellite'
                ? mode === 'sar'
                  ? 'bg-warn/15 border-warn/50 text-warn font-semibold'
                  : 'bg-safe/14 border-safe/50 text-safe font-semibold'
                : 'surface-inset text-ink-secondary hover:text-ink'
            }`}
          >
            Citra Satelit
          </button>
        </div>
      </section>

      {/* MAIN MAP + ROUTE / COMPARISON INSPECTOR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-2">
          {/* Icon Legend (waypoints only) + Mode-Aware Optional Overlay Toggles (no duplicate Situs Candi) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
            <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-4 rounded bg-pin-pos inline-flex items-center justify-center text-white">
                  <Flag className="w-2.5 h-2.5" />
                </span>
                Pos Pendakian
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-4 rounded bg-pin-camp inline-flex items-center justify-center text-slate-950">
                  <Tent className="w-2.5 h-2.5" />
                </span>
                Tempat Camp
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-4 rounded-full bg-pin-peak inline-flex items-center justify-center text-slate-950">
                  <Mountain className="w-2.5 h-2.5" />
                </span>
                Puncak
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[var(--text-muted)]">Lapisan Tambahan:</span>
              {overlayButtons.map((ov) => (
                <button
                  key={ov.key}
                  type="button"
                  onClick={() => {
                    const next = !ov.state;
                    ov.set(next);
                    if (ov.key === 'eq') {
                      if (next) {
                        setSelectedRouteId('all');
                        setRegionalView({ center: [-7.95, 112.62], zoom: 8.25 });
                      } else {
                        setRegionalView(null);
                      }
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border cursor-pointer ${
                    ov.state
                      ? 'bg-[var(--bg-surface-2)] border-[var(--border-strong)] text-[var(--text-primary)] font-semibold'
                      : 'surface-inset text-[var(--text-muted)]'
                  }`}
                >
                  {ov.isCandi ? (
                    <span
                      className="w-3.5 h-3.5 rounded-[4px] inline-flex items-center justify-center"
                      style={{
                        backgroundColor: ov.state ? '#C89B54' : 'transparent',
                        color: ov.state ? '#0D1114' : '#8F9CA3',
                      }}
                    >
                      <CandiIconSvg className="w-2.5 h-2.5" />
                    </span>
                  ) : (
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: ov.state ? ov.dot : '#64748B' }}
                    />
                  )}
                  {ov.label}
                </button>
              ))}
            </div>
          </div>

          {/* Leaflet Map Container — scrollWheelZoom disabled to avoid scroll trap */}
          <div className="h-[520px] sm:h-[575px] w-full rounded-xl overflow-hidden border border-line relative">
            <MapContainer
              bounds={mountainBounds}
              boundsOptions={{ padding: [20, 20] }}
              zoomSnap={0.25}
              zoomDelta={0.5}
              maxZoom={17}
              className="h-full w-full"
              scrollWheelZoom={false}
            >
              <MapViewportUpdater
                bounds={targetBounds}
                paddingPx={activeRoute ? 36 : 18}
                viewTarget={regionalView}
              />

              {/* Reliable OSM fallback underlay so throttled OpenTopoMap tiles never leave grey blanks */}
              {mapLayer === 'topo' && (
                <TileLayer
                  key={`osm-underlay-${theme}`}
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  attribution="&copy; OpenStreetMap contributors"
                  maxNativeZoom={18}
                  maxZoom={17}
                  zIndex={1}
                  className={activeBasemap.tileClass}
                />
              )}

              <TileLayer
                key={activeBasemapKey}
                url={activeBasemap.url}
                attribution={activeBasemap.attribution}
                maxNativeZoom={mapLayer === 'topo' ? 14 : 17}
                maxZoom={17}
                zIndex={2}
                errorTileUrl={TRANSPARENT_TILE}
                className={activeBasemap.tileClass}
              />

              {/* Dedicated Leaflet Panes guarantee dark casings ALWAYS stay underneath colored route strokes */}
              <Pane name="route-casings" style={{ zIndex: 410 }}>
                {routes.map((route) => {
                  const isSelected = selectedRouteId === route.id;
                  const isAll = selectedRouteId === 'all';
                  const dimmed = !isAll && !isSelected;

                  return (
                    <Polyline
                      key={`casing-${route.id}`}
                      positions={route.coordinates_latlon}
                      pathOptions={{
                        color: '#06090C',
                        weight: isSelected ? 12 : isAll ? 9.5 : 0,
                        opacity: dimmed ? 0 : isSelected ? 0.94 : 0.88,
                        lineCap: 'round',
                        lineJoin: 'round',
                      }}
                      eventHandlers={{
                        click: () => handleSelectRoute(route.id),
                      }}
                    />
                  );
                })}
              </Pane>

              <Pane name="route-strokes" style={{ zIndex: 420 }}>
                {routes
                  .filter((r) => r.id !== selectedRouteId)
                  .map((route) => {
                    const isAll = selectedRouteId === 'all';
                    return (
                      <Polyline
                        key={`stroke-${route.id}`}
                        positions={route.coordinates_latlon}
                        pathOptions={{
                          color: route.color,
                          weight: isAll ? 5.5 : 2.5,
                          opacity: isAll ? 1.0 : 0.2,
                          lineCap: 'round',
                          lineJoin: 'round',
                        }}
                        eventHandlers={{
                          click: () => handleSelectRoute(route.id),
                        }}
                      >
                        <LeafletTooltip sticky>
                          <div className="text-xs font-semibold">
                            {route.name} · {route.distance_km} km (Klik untuk fokus rute)
                          </div>
                        </LeafletTooltip>
                      </Polyline>
                    );
                  })}
              </Pane>

              <Pane name="route-selected" style={{ zIndex: 430 }}>
                {activeRoute && (
                  <Polyline
                    key={`selected-${activeRoute.id}`}
                    positions={activeRoute.coordinates_latlon}
                    pathOptions={{
                      color: activeRoute.color,
                      weight: 7,
                      opacity: 1.0,
                      lineCap: 'round',
                      lineJoin: 'round',
                    }}
                  >
                    <LeafletTooltip sticky>
                      <div className="text-xs font-semibold">
                        {activeRoute.name} · {activeRoute.distance_km} km (Aktif)
                      </div>
                    </LeafletTooltip>
                  </Polyline>
                )}
              </Pane>

              {/* DEFAULT MODE ("all"): Show ONLY 1 Puncak Pawitra icon */}
              {selectedRouteId === 'all' && (
                <Marker
                  position={[summitInfo.lat, summitInfo.lon]}
                  icon={icons.peak}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <div className="font-semibold text-sm text-warn">{summitInfo.name}</div>
                      <div>Ketinggian Puncak Utama: <strong>{summitInfo.elev_m} mdpl</strong></div>
                      <div className="text-ink-muted">
                        Klik salah satu jalur untuk memunculkan titik Pos &amp; Tempat Camp jalur tersebut.
                      </div>
                    </div>
                  </Popup>
                </Marker>
              )}

              {/* SELECTED ROUTE MODE: Show Pos, Camp, and Peak icons ONLY for the chosen route */}
              {activeRoute &&
                activeRoute.markers.map((m) => (
                  <Marker
                    key={`${activeRoute.id}-${m.name}`}
                    position={[m.lat, m.lon]}
                    icon={icons[m.type] || icons.pos}
                  >
                    <Popup>
                      <div className="text-xs space-y-1 max-w-[220px]">
                        <div className="text-[10px] font-bold text-warn">
                          {m.type === 'peak' ? 'Puncak' : m.type === 'camp' ? 'Tempat Camp' : 'Pos Pendakian'} · {activeRoute.name}
                        </div>
                        <div className="font-semibold text-sm">{m.name}</div>
                        <div>Elevasi: <strong>{m.elev_m} mdpl</strong></div>
                        <div className="text-ink-muted">{m.desc}</div>
                      </div>
                    </Popup>
                  </Marker>
                ))}

              {/* Optional Overlay: Ancient Candi Sites with custom Candi icons */}
              {candiPois.map((p) => (
                <Marker
                  key={p.id}
                  position={[p.lat, p.lon]}
                  icon={icons.candi}
                >
                  <Popup>
                    <div className="text-xs space-y-0.5">
                      <div className="text-[10px] font-bold text-candi">
                        Situs Candi · Pawitra
                      </div>
                      <div className="font-semibold text-sm">{p.name}</div>
                      <div>Elevasi: <strong>{p.elev_m ?? '-'} mdpl</strong></div>
                    </div>
                  </Popup>
                </Marker>
              ))}

              {/* Optional Overlay: SDV Synthetic Density (Posko SAR mode only) */}
              {mode === 'sar' &&
                showSdvHeatmap &&
                data.incidents_sdv.map((inc) => (
                  <CircleMarker
                    key={inc.id}
                    center={[inc.lat, inc.lon]}
                    radius={6}
                    pathOptions={{
                      color: 'transparent',
                      fillColor: inc.category === 'Karhutla' ? '#E5952E' : '#DC4C3E',
                      fillOpacity: 0.18,
                    }}
                  />
                ))}

              {/* Optional Overlay: 9 Verified Real Incident Blackspots */}
              {showRealIncidents &&
                data.incidents_real.map((inc) => (
                  <CircleMarker
                    key={inc.id}
                    center={[inc.lat, inc.lon]}
                    radius={7.5}
                    pathOptions={{
                      color: '#FFFFFF',
                      weight: 2,
                      fillColor: '#DC4C3E',
                      fillOpacity: 0.95,
                    }}
                  >
                    <Popup>
                      <div className="text-xs space-y-1 max-w-[230px]">
                        <div className="font-semibold text-danger">
                          [Insiden Nyata] {inc.date} · {inc.type}
                        </div>
                        <div><strong>Lokasi:</strong> {inc.location} ({inc.trail})</div>
                        <div><strong>Bukti ERA5:</strong> Hujan {inc.rain_mm}mm · RH {inc.humidity_pct}% · Terik {inc.sunshine_hrs}j</div>
                        <div className="text-ink-muted text-[11px]">{inc.source}</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                ))}

              {/* Optional Overlay: Regional USGS Earthquakes (Posko SAR mode only) */}
              {mode === 'sar' &&
                showEarthquakes &&
                data.earthquakes.usgs_historical.slice(0, 120).map((eq) => (
                  <CircleMarker
                    key={eq.id}
                    center={[eq.lat, eq.lon]}
                    radius={Math.max(4, (eq.magnitude - 3) * 4.5)}
                    pathOptions={{
                      color: '#4A93C4',
                      weight: 1,
                      fillColor: eq.magnitude >= 5 ? '#DC4C3E' : '#4A93C4',
                      fillOpacity: 0.35,
                    }}
                  >
                    <Popup>
                      <div className="text-xs space-y-1">
                        <div className="font-semibold">Gempa M {eq.magnitude} · {eq.date}</div>
                        <div>Kedalaman: {eq.depth_km} km · Jarak: <strong>{eq.distance_km} km</strong></div>
                        <div className="text-ink-muted">{eq.place}</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                ))}
            </MapContainer>
          </div>
        </div>

        {/* RIGHT PANEL: ALL-ROUTES COMPARISON MATRIX vs SINGLE FOCUSED ROUTE CARD */}
        <div className="lg:col-span-4">
          {!activeRoute ? (
            <div className="field-card p-4 space-y-3 h-full">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Perbedaan Karakteristik 6 Jalur Resmi
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Klik salah satu kartu rute (atau garis di peta) untuk memunculkan ikon Pos, Camp, &amp; detail jalurnya.
                </p>
              </div>

              <div className="space-y-2.5 max-h-[530px] overflow-y-auto pr-1">
                {routes.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => handleSelectRoute(r.id)}
                    className="w-full text-left field-card-elevated p-3 space-y-1.5 t-card-interactive cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: r.color }}
                        />
                        {r.name}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-warn">
                        {r.distance_km} km
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono-num text-[var(--text-secondary)]">
                      <span>Start {r.start_elev_m}m (+{r.elev_gain_m}m)</span>
                      <span>·</span>
                      <span>Naik {r.est_up_hr}</span>
                    </div>

                    <div className="text-[11px] text-[var(--text-muted)] leading-snug">
                      <strong className="text-[var(--text-secondary)]">{r.difficulty}:</strong> {r.highlights}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="field-card p-4 space-y-3.5 h-full">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: activeRoute.color }}
                    />
                    {activeRoute.kecamatan}
                  </span>
                  <h3 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                    {activeRoute.name}
                  </h3>
                  <div className="text-xs font-medium text-warn">{activeRoute.difficulty}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectRoute('all')}
                  className="px-2.5 py-1 rounded-md text-xs surface-inset text-ink-secondary hover:text-ink cursor-pointer"
                >
                  Semua Rute
                </button>
              </div>

              {/* Route Key Metrics */}
              <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
                <div className="field-card-elevated p-2.5">
                  <div className="text-[10px] font-sans text-ink-muted">Panjang GPS</div>
                  <div className="font-semibold text-sm text-ink">{activeRoute.distance_km} km</div>
                </div>
                <div className="field-card-elevated p-2.5">
                  <div className="text-[10px] font-sans text-ink-muted">Ketinggian & Tanjakan</div>
                  <div className="font-semibold text-sm text-safe">{activeRoute.start_elev_m}m (+{activeRoute.elev_gain_m}m)</div>
                </div>
                <div className="field-card-elevated p-2.5">
                  <div className="text-[10px] font-sans text-ink-muted">Durasi Naik</div>
                  <div className="font-semibold text-sm text-warn">{activeRoute.est_up_hr}</div>
                </div>
              </div>

              {/* Terrain, Water, Hazard */}
              <div className="space-y-2 text-xs leading-relaxed">
                <div className="field-card-elevated p-2.5">
                  <div className="font-semibold text-ink flex items-center gap-1.5 mb-0.5">
                    <Activity className="w-3.5 h-3.5 text-sky" /> Karakter Medan &amp; Keunikan
                  </div>
                  <p className="text-ink-secondary">{activeRoute.terrain}</p>
                </div>

                <div className="field-card-elevated p-2.5">
                  <div className="font-semibold text-ink flex items-center gap-1.5 mb-0.5">
                    <Droplets className="w-3.5 h-3.5 text-safe" /> Ketersediaan Sumber Air
                  </div>
                  <p className="text-ink-secondary">{activeRoute.water_source}</p>
                </div>

                <div className="field-card-elevated p-2.5 border-l-2 border-l-danger">
                  <div className="font-semibold text-danger flex items-center gap-1.5 mb-0.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Catatan Risiko Rute Ini
                  </div>
                  <p className="text-ink-secondary">{activeRoute.hazard_note}</p>
                </div>
              </div>

              {/* Ordered Waypoint List (Pos -> Camp -> Peak) */}
              <div className="pt-2 border-t border-line">
                <div className="text-xs font-semibold text-ink-secondary mb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-warn" /> Urutan Pos, Camp, &amp; Puncak ({activeRoute.markers.length} Titik)
                </div>
                <div className="space-y-1.5 max-h-[185px] overflow-y-auto pr-1">
                  {activeRoute.markers.map((m) => {
                    const badge =
                      m.type === 'peak'
                        ? 'bg-warn/16 text-warn'
                        : m.type === 'camp'
                          ? 'bg-safe/16 text-safe'
                          : 'bg-sky/16 text-sky';
                    const typeLbl = m.type === 'peak' ? 'Puncak' : m.type === 'camp' ? 'Camp' : 'Pos';

                    return (
                      <div
                        key={m.name}
                        className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-md surface-inset"
                      >
                        <div className="truncate pr-2">
                          <span className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-semibold mr-1.5 ${badge}`}>
                            {typeLbl}
                          </span>
                          <span className="font-medium text-[var(--text-primary)]">{m.name}</span>
                        </div>
                        <span className="font-mono-num text-[11px] text-[var(--text-secondary)] shrink-0">
                          {m.elev_m}m
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
