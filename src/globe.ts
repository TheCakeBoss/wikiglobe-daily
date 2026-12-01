import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { DEFAULT_MAP_STYLE, MAP_STYLES } from './wikiglobe/config';
import type { Puzzle } from './game';

maplibregl.setWorkerUrl(workerUrl);

type Pin = Puzzle['pins'][number];

/** Wiki Globe's pins without its cards, which would name the places. */
export class Globe {
  private map: maplibregl.Map;
  private ready: Promise<void>;

  constructor(container: HTMLElement) {
    this.map = new maplibregl.Map({
      container,
      style: MAP_STYLES.find((s) => s.id === DEFAULT_MAP_STYLE)!.style,
      center: [20, 20],
      zoom: 1,
      attributionControl: { compact: true },
    });
    this.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    if (import.meta.env.DEV) (window as any).__map = this.map;
    this.ready = new Promise((resolve) => this.map.once('style.load', () => {
      this.map.setProjection({ type: 'globe' });
      this.map.addSource('pins', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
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
        paint: { 'text-color': '#7c1505', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      });
      resolve();
    }));
    new ResizeObserver(() => this.map.resize()).observe(container);
  }

  async setPins(pins: Pin[], sized: boolean, named: boolean) {
    await this.ready;
    this.map.getSource<maplibregl.GeoJSONSource>('pins')!.setData({
      type: 'FeatureCollection',
      features: pins.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { w: sized ? p.w : 0.2, name: named ? p.title : '' },
      })),
    });
  }

  /** Shows the side of the globe with the most pins: the pin that has the most others within a hemisphere's reach. */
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

/** Cosine of the angle between two places seen from the Earth's centre. */
function angleCos(a: Pin, b: Pin) {
  const r = Math.PI / 180;
  return Math.sin(a.lat * r) * Math.sin(b.lat * r) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r);
}
