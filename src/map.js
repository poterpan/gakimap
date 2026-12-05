import { Map as GLMap, Marker, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(workerUrl);

const NIGHT = { land: '#1A1917', water: '#0E1418', green: '#1C211A', building: '#201F1C', road: '#2B2925', roadMajor: '#3A3731', roadCase: '#131210', rail: '#2F2D28', label: '#8D877B', roadLabel: '#5F5B53', waterLabel: '#3E5560' };
const DOTS = {
  lala: { color: '#FFD23F', stroke: '#131210', r: 6.5, sw: 2 },
  want: { color: '#131210', stroke: '#FFD23F', r: 5, sw: 2.2 },
  crowd: { color: '#F4EFE3', stroke: '#131210', r: 3.4, sw: 1, opacity: 0.75 },
};
const ORDER = ['crowd', 'want', 'lala'];

// OpenFreeMap's positron, recoloured so the basemap belongs to the page.
async function nightStyle() {
  const style = await (await fetch('https://tiles.openfreemap.org/styles/positron')).json();
  const t = NIGHT;
  style.layers = style.layers.filter((l) => !/shield|airport|aeroway|country|state|ice|glacier/.test(l.id));
  for (const l of style.layers) {
    l.paint ||= {};
    const id = l.id;
    if (l.type === 'background') l.paint['background-color'] = t.land;
    else if (l.type === 'fill') {
      l.paint['fill-color'] = /water/.test(id) ? t.water : /park|wood/.test(id) ? t.green : /building/.test(id) ? t.building : t.land;
      if (/building/.test(id)) l.paint['fill-outline-color'] = t.building;
    } else if (l.type === 'line') {
      l.paint['line-color'] = /water/.test(id) ? t.water : /rail|boundary/.test(id) ? t.rail : /casing/.test(id) ? t.roadCase : /major|motorway/.test(id) ? t.roadMajor : t.road;
    } else if (l.type === 'symbol') {
      l.layout['text-field'] = ['coalesce', ['get', 'name:zh-Hant'], ['get', 'name:zh'], ['get', 'name']];
      l.paint['text-color'] = /water/.test(id) ? t.waterLabel : /highway/.test(id) ? t.roadLabel : t.label;
      l.paint['text-halo-color'] = /water/.test(id) ? t.water : t.land;
      l.paint['text-halo-width'] = 1.2;
    }
  }
  return style;
}

export async function makeMap(container, venues, { center, zoom, onPick }) {
  const map = new GLMap({ container, style: await nightStyle(), center, zoom, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 18, minZoom: 5 });
  map.touchZoomRotate.disableRotation();
  await new Promise((r) => map.on('load', r));
  map.addSource('v', {
    type: 'geojson', promoteId: 'id',
    data: { type: 'FeatureCollection', features: venues.map((v) => ({ type: 'Feature', properties: { id: v.id, g: v.group, name: v.name }, geometry: { type: 'Point', coordinates: [v.lng, v.lat] } })) },
  });
  const on = (r) => ['case', ['boolean', ['feature-state', 'on'], false], r * 1.9, r];
  const zr = (r) => ['interpolate', ['linear'], ['zoom'], 8, on(r * 0.45), 13, on(r), 17, on(r * 1.7)];
  for (const g of ORDER) {
    const d = DOTS[g];
    map.addLayer({
      id: `v-${g}`, type: 'circle', source: 'v', filter: ['==', ['get', 'g'], g],
      paint: { 'circle-radius': zr(d.r), 'circle-color': d.color, 'circle-stroke-color': d.stroke, 'circle-stroke-width': d.sw, 'circle-opacity': d.opacity ?? 1 },
    });
    map.on('click', `v-${g}`, (e) => onPick(e.features[0].properties.id));
    map.on('mouseenter', `v-${g}`, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', `v-${g}`, () => (map.getCanvas().style.cursor = ''));
  }
  map.addLayer({
    id: 'v-name', type: 'symbol', source: 'v', minzoom: 13.5, filter: ['==', ['get', 'g'], 'lala'],
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-max-width': 7, 'text-optional': true },
    paint: { 'text-color': '#F4EFE3', 'text-halo-color': NIGHT.land, 'text-halo-width': 1.6 },
  });

  let cur = null, me = null;
  map.select = (id) => {
    if (cur) map.setFeatureState({ source: 'v', id: cur }, { on: false });
    cur = id || null;
    if (cur) map.setFeatureState({ source: 'v', id: cur }, { on: true });
  };
  map.showGroups = (set) => { for (const g of ORDER) map.setLayoutProperty(`v-${g}`, 'visibility', set.has(g) ? 'visible' : 'none'); };
  map.setUser = (lngLat) => {
    if (!me) { const el = document.createElement('div'); el.className = 'me'; me = new Marker({ element: el }); }
    me.setLngLat(lngLat).addTo(map);
  };
  return map;
}
