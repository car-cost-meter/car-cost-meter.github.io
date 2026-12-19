import type * as MapLibre from 'maplibre-gl';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { componentStyles } from './componentStyles.js';
import { LOCATE_ICON } from './icons.js';
import { priceTiers } from '../domain/fuelStations.js';
import type { Bounds } from '../domain/fuelStations.js';
import { clusterByOverlap } from '../domain/clustering.js';

/** OpenFreeMap vector style — free, keyless, OSM-based. The dark theme is
 *  obtained with a CSS filter on the canvas (see CSS below). */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const VENDOR_DIR = 'vendor/maplibre-gl/';
/** Screen footprint of the widest pin (a price range and its count): two
 *  stations closer than this are grouped instead of overlapping. */
const CLUSTER_WIDTH = 108;
const CLUSTER_HEIGHT = 36;
/** Beyond this zoom a group can't be split further (same forecourt). */
const MAX_SPLIT_ZOOM = 17;
/** Pause after a user move before the list follows the map. */
const MOVE_DEBOUNCE_MS = 300;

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
  display: block; z-index: 1; border: 2px solid var(--card-border);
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
.map-pin .map-count {
  position: absolute; top: -9px; right: -9px; min-width: 16px; height: 16px; box-sizing: border-box;
  padding: 0 3px; border-radius: 8px; background: var(--text-main); color: var(--card-bg);
  font-size: 10px; line-height: 16px; text-align: center;
}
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
  /** Price of the selected fuel; undefined when out of stock. */
  price?: number;
  /** Text shown in the pin (price, already formatted). */
  label: string;
  /** Accessible name of the pin. */
  title: string;
  dimmed: boolean;
  uncertain: boolean;
}

export interface UserPosition { lat: number; lon: number; acc?: number }
export interface MapPadding { top: number; right: number; bottom: number; left: number }

export interface StationsMapOptions {
  recenterLabel: string;
  /** Accessible name of a group of stations. */
  clusterTitle: (count: number, min: string, max: string) => string;
  /** The recenter button was clicked. */
  onRecenter: () => void;
  /** The user moved or zoomed the map: the now visible area. */
  onUserMove: (bounds: Bounds) => void;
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
 * MapLibre map of the searched stations: a price pin per station, grouped
 * with a price range where pins would overlap, plus the user's position,
 * its accuracy halo and a recenter button. The library (~1 MB) is vendored
 * under /vendor/maplibre-gl and imported lazily so it is only fetched when
 * the stations screen opens.
 */
export class StationsMap {
  private ml?: typeof MapLibre;
  private map?: MapLibre.Map;
  /** Cheapest first: the grouping gives priority in this order. */
  private stations: MapStation[] = [];
  private markers: MapLibre.Marker[] = [];
  /** Single-station pins currently drawn. */
  private readonly pins = new Map<number, HTMLElement>();
  /** Pin of a selected station hidden inside a group. */
  private extraPin?: MapLibre.Marker;
  /** Colour class of a price, relative to what is on screen. */
  private tierOf = priceTiers([]);
  private meMarker?: MapLibre.Marker;
  private moveTimer?: ReturnType<typeof setTimeout>;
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
      this.map.keyboard.disableRotation();
      this.map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      this.map.on('click', () => this.opts.onSelect(undefined));
      // Only moves made by the user carry an originalEvent: our own
      // fit/center animations and resizes must not change the list.
      this.map.on('movestart', e => {
        if (e.originalEvent) clearTimeout(this.moveTimer);
      });
      this.map.on('moveend', e => {
        this.render();
        if (!e.originalEvent) return;
        clearTimeout(this.moveTimer);
        this.moveTimer = setTimeout(() => {
          const bounds = this.visibleBounds();
          if (bounds) this.opts.onUserMove(bounds);
        }, MOVE_DEBOUNCE_MS);
      });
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
    btn.addEventListener('click', () => this.opts.onRecenter());
    this.container.appendChild(btn);
  }

  /** The part of the map not covered by the insets (bottom sheet). */
  visibleBounds(): Bounds | undefined {
    const map = this.map;
    if (!map) return undefined;
    const pad = this.opts.getPadding();
    const { clientWidth, clientHeight } = map.getContainer();
    const a = map.unproject([pad.left, pad.top]);
    const b = map.unproject([clientWidth - pad.right, Math.max(pad.top, clientHeight - pad.bottom)]);
    return {
      west: Math.min(a.lng, b.lng), east: Math.max(a.lng, b.lng),
      south: Math.min(a.lat, b.lat), north: Math.max(a.lat, b.lat)
    };
  }

  /** Replaces the stations and the user marker; `frame` moves the map to
   *  show them all (not wanted when the list follows the map). */
  setData(stations: MapStation[], user: UserPosition | undefined, frame: boolean): void {
    const ml = this.ml;
    const map = this.map;
    if (!ml || !map) return;
    this.stations = stations;
    this.user = user;
    this.meMarker?.remove();
    this.meMarker = undefined;
    if (user) {
      const el = document.createElement('div');
      el.className = 'map-me';
      this.meMarker = new ml.Marker({ element: el }).setLngLat([user.lon, user.lat]).addTo(map);
    }
    this.render();
    this.drawAccuracy();
    if (frame) this.fit();
  }

  /** Draws the pins and groups for the current zoom. Only what is in or
   *  near the view gets a DOM marker — redone after every move. */
  private render(): void {
    const map = this.map;
    if (!map) return;
    for (const marker of this.markers) marker.remove();
    this.markers = [];
    this.pins.clear();
    const view = map.getBounds();
    const marginLat = (view.getNorth() - view.getSouth()) / 2;
    const marginLon = (view.getEast() - view.getWest()) / 2;
    const groups = clusterByOverlap(this.stations, map.getZoom(), CLUSTER_WIDTH, CLUSTER_HEIGHT)
      .filter(([{ lat, lon }]) => lat >= view.getSouth() - marginLat && lat <= view.getNorth() + marginLat
        && lon >= view.getWest() - marginLon && lon <= view.getEast() + marginLon);
    // A pin or group is coloured by its cheapest price: compare those, and
    // only the ones on screen, so that the three colours show up.
    const screen = this.visibleBounds()!;
    this.tierOf = priceTiers(groups.map(g => g[0])
      .filter(s => s.lat >= screen.south && s.lat <= screen.north && s.lon >= screen.west && s.lon <= screen.east)
      .map(s => s.price)
      .filter((p): p is number => p !== undefined));
    for (const group of groups) {
      const { id } = group[0];
      if (group.length === 1) {
        const el = this.pinElement(group[0]);
        this.pins.set(id, el);
        this.addMarker(el, group[0]);
      } else {
        this.addMarker(this.clusterElement(group), group[0]);
      }
    }
    this.renderSelection();
  }

  private addMarker(el: HTMLElement, at: MapStation): void {
    if (!this.ml || !this.map) return;
    this.markers.push(new this.ml.Marker({ element: el, anchor: 'bottom', offset: [0, -4] })
      .setLngLat([at.lon, at.lat]).addTo(this.map));
  }

  private pinElement(s: MapStation): HTMLButtonElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `map-pin t${this.tierOf(s.price)}${s.uncertain ? ' uncertain' : ''}${s.dimmed ? ' dimmed' : ''}`;
    el.textContent = s.label;
    el.title = el.ariaLabel = s.title;
    el.addEventListener('click', ev => { ev.stopPropagation(); this.opts.onSelect(s.id); });
    return el;
  }

  /** A group sits on its cheapest station, takes its colour and shows the
   *  price range and the number of stations; a click zooms onto it. */
  private clusterElement(group: MapStation[]): HTMLButtonElement {
    const cheapest = group[0];
    const priced = group.filter(s => s.price !== undefined);
    const max = priced.length > 0 ? priced[priced.length - 1].label : cheapest.label;
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `map-pin cluster t${this.tierOf(cheapest.price)}${group.every(s => s.dimmed) ? ' dimmed' : ''}`;
    el.textContent = max === cheapest.label ? max : `${cheapest.label} – ${max}`;
    const count = document.createElement('span');
    count.className = 'map-count';
    count.textContent = String(group.length);
    el.appendChild(count);
    el.title = el.ariaLabel = this.opts.clusterTitle(group.length, cheapest.label, max);
    el.addEventListener('click', ev => {
      ev.stopPropagation();
      const ml = this.ml;
      const map = this.map;
      if (!ml || !map) return;
      if (map.getZoom() >= MAX_SPLIT_ZOOM) { this.opts.onSelect(cheapest.id); return; }
      const bounds = new ml.LngLatBounds();
      for (const s of group) bounds.extend([s.lon, s.lat]);
      // The originalEvent makes this a user move: the list follows.
      map.fitBounds(bounds, { padding: this.framePadding(), maxZoom: MAX_SPLIT_ZOOM, duration: 400 }, { originalEvent: ev });
    });
    return el;
  }

  /** Highlights the selected pin, adding one on top when it is grouped. */
  private renderSelection(): void {
    this.extraPin?.remove();
    this.extraPin = undefined;
    for (const [id, el] of this.pins) el.classList.toggle('sel', id === this.selectedId);
    if (this.selectedId === undefined || this.pins.has(this.selectedId) || !this.ml || !this.map) return;
    const s = this.stations.find(st => st.id === this.selectedId);
    if (!s) return;
    const el = this.pinElement(s);
    el.classList.add('sel');
    this.extraPin = new this.ml.Marker({ element: el, anchor: 'bottom', offset: [0, -4] })
      .setLngLat([s.lon, s.lat]).addTo(this.map);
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

  /** Margins for framing, kept proportionate so a short map (landscape
   *  phone, open sheet) still has room for its content. */
  private framePadding(): MapPadding {
    const inset = this.opts.getPadding();
    const { clientWidth, clientHeight } = this.map!.getContainer();
    const bottom = Math.min(inset.bottom, clientHeight * 0.7);
    const visible = clientHeight - bottom;
    const side = Math.min(56, clientWidth / 8);
    return {
      top: Math.min(48, visible / 4),
      bottom: bottom + Math.min(32, visible / 8),
      left: inset.left + side,
      right: inset.right + side
    };
  }

  /** Frames the user and every station, honouring the covered insets. */
  fit(): void {
    const ml = this.ml;
    const map = this.map;
    if (!ml || !map) return;
    const bounds = new ml.LngLatBounds();
    for (const s of this.stations) bounds.extend([s.lon, s.lat]);
    if (this.user) bounds.extend([this.user.lon, this.user.lat]);
    if (bounds.isEmpty()) return;
    clearTimeout(this.moveTimer); // a pending user move must not undo this
    map.fitBounds(bounds, { padding: this.framePadding(), maxZoom: 15, duration: 400 });
  }

  /** Highlights a station (and optionally centers it). */
  select(id: number | undefined, center: boolean): void {
    this.selectedId = id;
    this.renderSelection();
    if (id === undefined || !center) return;
    const s = this.stations.find(st => st.id === id);
    if (!s) return;
    // `offset`, not `padding`: MapLibre would keep the padding afterwards.
    this.map?.easeTo({ center: [s.lon, s.lat], offset: [0, -this.opts.getPadding().bottom / 2], duration: 400 });
  }

  /** Call after the container changed size (sheet, layout switch). */
  resize(): void {
    this.map?.resize();
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.moveTimer);
    for (const marker of this.markers) marker.remove();
    this.markers = [];
    this.pins.clear();
    this.extraPin?.remove();
    this.meMarker?.remove();
    this.map?.remove();
    this.map = undefined;
    this.container.classList.remove('stations-map');
    this.container.innerHTML = '';
  }
}
