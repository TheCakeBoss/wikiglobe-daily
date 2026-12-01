import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { MAP_STYLES } from './wikiglobe/config';
import { applyRecolour } from './wikiglobe/recolour';
import type { Puzzle } from './game';

maplibregl.setWorkerUrl(workerUrl);

type Pin = Puzzle['pins'][number];
type Theme = 'dark' | 'light';

const STYLES = { dark: 'midnight', light: 'colorful' };
const styleFor = (t: Theme) => MAP_STYLES.find((s) => s.id === STYLES[t])!;

/** Wiki Globe's pins without its cards, which would name the places. */
export class Globe {
  private map: maplibregl.Map;
  private ready: Promise<void>;
  /** Kept so the pins can be put back after a theme change. */
  private data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

  constructor(container: HTMLElement, private theme: Theme) {
    this.map = new maplibregl.Map({
      container,
      style: styleFor(theme).style,
      center: [20, 20],
      zoom: 1,
      attributionControl: { compact: true },
    });
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    if (import.meta.env.DEV) (window as any).__map = this.map;
    // Fires again after setTheme(), which replaces the whole style.
    this.ready = new Promise((resolve) => this.map.on('style.load', () => {
      const { recolour } = styleFor(this.theme);
      if (recolour) {
        applyRecolour(this.map, recolour);
        quietLabels(this.map);
      }
      this.map.setProjection({ type: 'globe' });
      this.map.addSource('pins', { type: 'geojson', data: this.data });
      this.map.addLayer({
        id: 'pins', type: 'circle', source: 'pins',
        paint: {
          'circle-radius': ['+', 5, ['*', ['get', 'w'], 6]],
          'circle-color': '#d9381e',
          'circle-opacity': 0.85,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5,
        },
      });
      this.map.addLayer({
        id: 'pin-names', type: 'symbol', source: 'pins',
        layout: {
          'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 13,
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.9,
          'symbol-sort-key': ['-', 0, ['get', 'w']],
        },
        paint: this.theme === 'dark'
          ? { 'text-color': '#ffc3b5', 'text-halo-color': '#0a1120', 'text-halo-width': 2 }
          : { 'text-color': '#7c1505', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      });
      resolve();
    }));
    new ResizeObserver(() => this.map.resize()).observe(container);
  }

  async setPins(pins: Pin[], max: number, named: boolean) {
    await this.ready;
    this.data = {
      type: 'FeatureCollection',
      features: pins.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { w: p.count / max, name: named ? p.title : '' },
      })),
    };
    // Missing while a new theme loads, which then adds the pins from `data`.
    this.map.getSource<maplibregl.GeoJSONSource>('pins')?.setData(this.data);
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.map.setStyle(styleFor(theme).style, { diff: false });
  }

  /** Shows the side of the globe with the most pins: centred on the pin with the most others around it. */
  async frame(pins: Pin[]) {
    await this.ready;
    const near = (a: Pin) => pins.reduce((sum, b) => sum + Math.max(0, angleCos(a, b)) ** 4, 0);
    const best = pins.reduce((a, b) => (near(b) > near(a) ? b : a));
    // MapLibre's globe grows with the window and with latitude; 2 fits it to a 500 px pane at the equator.
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    this.map.jumpTo({ center: [best.lon, best.lat], zoom: 2 + Math.log2((Math.min(w, h) / 500) * Math.cos((best.lat * Math.PI) / 180)) });
  }

  flyTo(p: Pin) {
    this.map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(this.map.getZoom(), 4), duration: 1600 });
  }
}

/**
 * Makes the dark map's place labels follow the Colourful one's. Its own style shows states, cities and
 * towns at every zoom, in capitals.
 */
function quietLabels(map: maplibregl.Map) {
  const FROM_ZOOM: Record<string, number> = {
    place_city_large: 3, place_city: 3, place_state: 5, place_town: 6, place_suburb: 8, place_other: 8, place_village: 9, place_country_other: 2,
  };
  for (const l of map.getStyle().layers) {
    if (l.type !== 'symbol' || !l.id.startsWith('place_')) continue;
    if (l.id in FROM_ZOOM) map.setLayerZoomRange(l.id, FROM_ZOOM[l.id], l.maxzoom ?? 24);
    map.setLayoutProperty(l.id, 'text-transform', 'none');
    map.setLayoutProperty(l.id, 'text-max-width', 6.25);
    map.setPaintProperty(l.id, 'text-color', '#b3bccb');
  }
  map.setLayoutProperty('place_country_major', 'text-size', ['interpolate', ['linear'], ['zoom'], 1, 9, 4, 17]);
  map.setLayoutProperty('place_country_minor', 'text-size', ['interpolate', ['linear'], ['zoom'], 2, 9, 5, 15]);
  // Smaller countries wait until zoom 2.
  map.setFilter('place_country_minor', ['all', ['==', ['get', 'class'], 'country'], ['has', 'iso_a2'], ['>=', ['get', 'rank'], 2],
    ['any', ['==', ['get', 'rank'], 2], ['>=', ['zoom'], 2]]]);
}

/** Cosine of the angle between two places seen from the Earth's centre. */
function angleCos(a: Pin, b: Pin) {
  const r = Math.PI / 180;
  return Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r);
}
