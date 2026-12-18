import type * as MapLibre from 'maplibre-gl';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { componentStyles } from './componentStyles.js';
import { LOCATE_ICON } from './icons.js';

/** OpenFreeMap vector style — free, keyless, OSM-based. The dark theme is
 *  obtained with a CSS filter on the canvas (see CSS below). */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const VENDOR_DIR = 'vendor/maplibre-gl/';

const CSS = `
.stations-map { position: relative; width: 100%; height: 100%; background: var(--color-surface-elevated); }
.stations-map .maplibregl-canvas { outline: none; }
/* Attribution: a notch below MapLibre's 12px, line-height kept so the pill height is unchanged. */
.stations-map .maplibregl-ctrl-attrib { font-size: 10.5px; }
body.dark-theme .stations-map .maplibregl-canvas { filter: invert(1) hue-rotate(180deg) brightness(.92) contrast(.92); }
body.dark-theme .stations-map .maplibregl-ctrl-attrib { background: rgba(21, 28, 40, .8); color: var(--text-muted); }
body.dark-theme .stations-map .maplibregl-ctrl-attrib a { color: var(--text-muted); }
.map-recenter {
  position: absolute; right: 10px; bottom: 34px; z-index: 2;
  width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center;
  background: var(--card-bg); color: var(--text-main);
  border: 1px solid var(--card-border); border-radius: var(--radius-md);
  box-shadow: 0 1px 4px rgba(0, 0, 0, .3); cursor: pointer; padding: 0;
}
.map-recenter:hover { color: var(--accent); }
.map-pin {
  position: relative; display: block; border: 2px solid var(--card-border);
  background: var(--card-bg); color: var(--text-main);
  font: inherit; font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold);
  line-height: 1; padding: 4px 7px; border-radius: var(--radius-pill);
  box-shadow: 0 1px 4px rgba(0, 0, 0, .35); cursor: pointer; white-space: nowrap;
}
.map-pin::after {
  content: ''; position: absolute; left: 50%; top: 100%; width: 8px; height: 8px;
  margin: -5px 0 0 -4px; transform: rotate(45deg);
  background: inherit; border: inherit; border-top: none; border-left: none;
}
.map-pin.t0 { border-color: var(--color-ok); }
.map-pin.t1 { border-color: var(--color-warning); }
.map-pin.t2 { border-color: var(--danger); }
.map-pin.uncertain { border-style: dashed; }
.map-pin.dimmed { opacity: .55; }
.map-pin.sel { background: var(--accent); color: #fff; border-color: var(--accent); opacity: 1; z-index: 3; }
.map-pin.sel::after { background: var(--accent); }
.map-pin:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.map-me {
  width: 16px; height: 16px; border-radius: 50%;
  background: var(--color-info); border: 3px solid #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, .25), 0 1px 4px rgba(0, 0, 0, .4);
}
`;

/** What the map needs to know about one station — already filtered,
 *  formatted and ranked by the view, so the map stays presentation-only. */
export interface MapStation {
  id: number;
  lat: number;
  lon: number;
  /** Text shown in the pin (price, already formatted). */
  label: string;
  /** Accessible name of the pin. */
  title: string;
  /** 0 = among the cheapest, 1 = middle, 2 = among the most expensive. */
  tier: 0 | 1 | 2;
  dimmed: boolean;
  uncertain: boolean;
}

export interface UserPosition { lat: number; lon: number; acc?: number }
export interface MapPadding { top: number; right: number; bottom: number; left: number }

export interface StationsMapOptions {
  recenterLabel: string;
  /** Called when a pin is clicked (id) or the map background is (undefined). */
  onSelect: (id: number | undefined) => void;
  /** Visible-area insets (e.g. the bottom sheet covering the map). */
  getPadding: () => MapPadding;
}

/** GeoJSON circle approximating a geodesic one (accuracy halo). */
function circlePolygon(lat: number, lon: number, radiusM: number): Feature<Polygon> {
  const steps = 64;
  const coords: [number, number][] = [];
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.cos(lat * Math.PI / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    coords.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } };
}

/**
 * MapLibre map of the listed stations: one price pin per station, the
 * user's position with its accuracy halo, and a recenter button. The
 * library (~1 MB) is vendored under /vendor/maplibre-gl and imported
 * lazily so it is only fetched when the stations screen opens.
 */
export class StationsMap {
  private ml?: typeof MapLibre;
  private map?: MapLibre.Map;
  private readonly markers = new Map<number, { marker: MapLibre.Marker; el: HTMLElement; s: MapStation }>();
  private meMarker?: MapLibre.Marker;
  private user?: UserPosition;
  private selectedId?: number;
  private loaded = false;
  private destroyed = false;
  private static cssPromise?: Promise<void>;

  constructor(private readonly container: HTMLElement, private readonly opts: StationsMapOptions) {
    componentStyles('stations-map', CSS);
  }

  /** Loads the library and creates the map; false when it can't run
   *  (script unreachable offline, no WebGL…) — the caller falls back to
   *  the list alone. */
  async init(): Promise<boolean> {
    try {
      const base = new URL(VENDOR_DIR, document.baseURI).href;
      StationsMap.cssPromise ??= new Promise<void>((resolve, reject) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = `${base}maplibre-gl.css`;
        link.onload = () => resolve();
        link.onerror = () => { StationsMap.cssPromise = undefined; link.remove(); reject(new Error('maplibre css')); };
        document.head.appendChild(link);
      });
      const [ml] = await Promise.all([
        import(`${base}maplibre-gl.mjs`) as Promise<typeof MapLibre>,
        StationsMap.cssPromise
      ]);
      if (this.destroyed) return false;
      this.ml = ml;
      this.container.classList.add('stations-map');
      this.map = new ml.Map({
        container: this.container,
        style: STYLE_URL,
        center: [2.35, 46.6], // France, until the first fit
        zoom: 5,
        attributionControl: { compact: true },
        // Pins are DOM; no need for rotation gestures on a price map.
        dragRotate: false,
        pitchWithRotate: false
      });
      this.map.touchZoomRotate.disableRotation();
      this.map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      this.map.on('click', () => this.opts.onSelect(undefined));
      this.map.on('load', () => { this.loaded = true; this.drawAccuracy(); });
      this.addRecenterButton();
      return true;
    } catch (e) {
      console.warn('Stations map unavailable', e);
      this.destroy();
      return false;
    }
  }

  private addRecenterButton(): void {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'map-recenter';
    btn.title = btn.ariaLabel = this.opts.recenterLabel;
    btn.innerHTML = LOCATE_ICON;
    btn.addEventListener('click', () => this.fit());
    this.container.appendChild(btn);
  }

  /** Replaces the pins and the user marker, then frames them all. */
  setData(stations: MapStation[], user: UserPosition | undefined): void {
    const ml = this.ml;
    const map = this.map;
    if (!ml || !map) return;
    for (const { marker } of this.markers.values()) marker.remove();
    this.markers.clear();
    for (const s of stations) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `map-pin t${s.tier}${s.uncertain ? ' uncertain' : ''}${s.dimmed ? ' dimmed' : ''}${s.id === this.selectedId ? ' sel' : ''}`;
      el.textContent = s.label;
      el.title = el.ariaLabel = s.title;
      el.addEventListener('click', ev => { ev.stopPropagation(); this.opts.onSelect(s.id); });
      const marker = new ml.Marker({ element: el, anchor: 'bottom', offset: [0, -4] }).setLngLat([s.lon, s.lat]).addTo(map);
      this.markers.set(s.id, { marker, el, s });
    }
    this.user = user;
    this.meMarker?.remove();
    this.meMarker = undefined;
    if (user) {
      const el = document.createElement('div');
      el.className = 'map-me';
      this.meMarker = new ml.Marker({ element: el }).setLngLat([user.lon, user.lat]).addTo(map);
    }
    this.drawAccuracy();
    this.fit();
  }

  private drawAccuracy(): void {
    const map = this.map;
    if (!map || !this.loaded) return;
    const u = this.user;
    const data: FeatureCollection = {
      type: 'FeatureCollection',
      features: u?.acc ? [circlePolygon(u.lat, u.lon, u.acc)] : []
    };
    const src = map.getSource('me-acc') as MapLibre.GeoJSONSource | undefined;
    if (src) { src.setData(data); return; }
    map.addSource('me-acc', { type: 'geojson', data });
    map.addLayer({ id: 'me-acc-fill', type: 'fill', source: 'me-acc', paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.12 } });
    map.addLayer({ id: 'me-acc-line', type: 'line', source: 'me-acc', paint: { 'line-color': '#3b82f6', 'line-opacity': 0.4, 'line-width': 1 } });
  }

  /** Frames the user and every pin, honouring the covered insets. */
  fit(): void {
    const ml = this.ml;
    const map = this.map;
    if (!ml || !map) return;
    const bounds = new ml.LngLatBounds();
    for (const { s } of this.markers.values()) bounds.extend([s.lon, s.lat]);
    if (this.user) bounds.extend([this.user.lon, this.user.lat]);
    if (bounds.isEmpty()) return;
    const pad = this.opts.getPadding();
    map.fitBounds(bounds, {
      padding: { top: pad.top + 48, right: pad.right + 48, bottom: pad.bottom + 56, left: pad.left + 48 },
      maxZoom: 15,
      duration: 400
    });
  }

  /** Highlights a pin (and optionally centers it). */
  select(id: number | undefined, center: boolean): void {
    if (this.selectedId !== undefined) this.markers.get(this.selectedId)?.el.classList.remove('sel');
    this.selectedId = id;
    if (id === undefined) return;
    const m = this.markers.get(id);
    if (!m) return;
    m.el.classList.add('sel');
    if (center) {
      this.map?.easeTo({ center: [m.s.lon, m.s.lat], padding: this.opts.getPadding(), duration: 400 });
    }
  }

  /** Call after the container changed size (sheet, layout switch). */
  resize(): void {
    this.map?.resize();
  }

  destroy(): void {
    this.destroyed = true;
    for (const { marker } of this.markers.values()) marker.remove();
    this.markers.clear();
    this.meMarker?.remove();
    this.map?.remove();
    this.map = undefined;
    this.container.classList.remove('stations-map');
    this.container.innerHTML = '';
  }
}
