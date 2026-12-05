import { ComponentType, useEffect, useRef } from 'react';
import { WebView as RNWebView } from 'react-native-webview';

// react-native-webview 14 props intersect iOS/Android/Windows types into `never` under TS 6; the runtime API is fine.
const WebView = RNWebView as unknown as ComponentType<any>;

// 2GIS tiles in Leaflet inside a WebView: works in Expo Go and needs no API key.
export type Marker = { id: number; lat: number; lng: number; color: string; title: string };
type Props = {
  markers?: Marker[];
  center?: { lat: number; lng: number } | null;
  /** Pick mode: tap on the map moves a single pin and reports its position. */
  pick?: { lat: number; lng: number } | null;
  onPick?: (p: { lat: number; lng: number }) => void;
  onMarkerPress?: (id: number) => void;
};

export const ALMATY = { lat: 43.238, lng: 76.889 };

const html = `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#map{height:100%;margin:0}</style></head><body><div id="map"></div><script>
const map = L.map('map', { zoomControl: false }).setView([${ALMATY.lat}, ${ALMATY.lng}], 12);
L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1', { subdomains: '0123', maxZoom: 18, attribution: '© 2ГИС' }).addTo(map);
const send = (m) => window.ReactNativeWebView.postMessage(JSON.stringify(m));
const layer = L.layerGroup().addTo(map);
let pin = null, pickMode = false;
window.setMarkers = (list) => {
  layer.clearLayers();
  list.forEach((m) => L.circleMarker([m.lat, m.lng], { radius: 10, color: '#fff', weight: 2, fillColor: m.color, fillOpacity: 0.95 })
    .addTo(layer).bindTooltip(m.title).on('click', () => send({ type: 'marker', id: m.id })));
};
window.setCenter = (c) => map.setView([c.lat, c.lng], Math.max(map.getZoom(), 13));
window.setPick = (p) => { pickMode = true; if (!p) return; if (pin) pin.setLatLng([p.lat, p.lng]); else pin = L.marker([p.lat, p.lng]).addTo(map); };
map.on('click', (e) => { if (!pickMode) return; window.setPick({ lat: e.latlng.lat, lng: e.latlng.lng }); send({ type: 'pick', lat: e.latlng.lat, lng: e.latlng.lng }); });
send({ type: 'ready' });
</script></body></html>`;

export function MapView({ markers, center, pick, onPick, onMarkerPress }: Props) {
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  const run = (js: string) => ready.current && ref.current?.injectJavaScript(`${js};true;`);
  const sync = () => {
    if (markers) run(`setMarkers(${JSON.stringify(markers)})`);
    if (onPick) run(`setPick(${JSON.stringify(pick ?? null)})`);
    if (center) run(`setCenter(${JSON.stringify(center)})`);
  };

  useEffect(sync, [markers, pick, center]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <WebView
      ref={ref}
      originWhitelist={['*']}
      source={{ html }}
      style={{ flex: 1 }}
      onMessage={(e: { nativeEvent: { data: string } }) => {
        const m = JSON.parse(e.nativeEvent.data);
        if (m.type === 'ready') { ready.current = true; sync(); }
        if (m.type === 'pick') onPick?.({ lat: m.lat, lng: m.lng });
        if (m.type === 'marker') onMarkerPress?.(m.id);
      }}
    />
  );
}
