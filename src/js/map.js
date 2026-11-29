// 地図（MapLibre GL JS。npm で入れたものを vendor/ に同梱し、CDN からは読まない）。
// 背景は OpenFreeMap の liberty スタイル（キー不要）。OSM 公式のタイルサーバーは使わない。
// 店はジャンル色の丸。ズームアウトしたら数字の丸（クラスタ）にまとめる。行った店には ✓ を重ねる。
import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { GENRES } from './genres.js';

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const FONT = ['Noto Sans Bold']; // liberty スタイルの文字（クラスタの数字に使う。太字）

// ジャンル → 色 の式
const colorExpr = ['match', ['get', 'g'], ...GENRES.flatMap(g => [g.key, g.color]), '#9E9E9E'];

// ✓ の絵（文字のフォントに頼らないよう、キャンバスで描いて地図に登録する）
function checkImage() {
  const s = 40, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.fillStyle = '#E8862A'; x.beginPath(); x.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke();
  x.strokeStyle = '#222'; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(11, 21); x.lineTo(18, 28); x.lineTo(30, 13); x.stroke();
  return x.getImageData(0, 0, s, s);
}

export function createMap(container, { center, zoom = 14, onShopClick, onError }) {
  const map = new maplibregl.Map({
    container, style: STYLE_URL, center: [center.lon, center.lat], zoom,
    attributionControl: false, // 出典は画面の右下（index.html の .map-credit）にまとめて出す
    pitchWithRotate: false, dragRotate: false, maxZoom: 18, minZoom: 4,
  });
  map.touchZoomRotate.disableRotation();
  let pending = null, loaded = false, errorShown = false;

  map.on('error', e => {
    // タイルの読み込み失敗（通信なし）などは1回だけ知らせる
    if (!errorShown && onError) { errorShown = true; onError(e && e.error); }
  });

  // 店の層は、スタイル（地図の設計図）が読めた時点で足す。背景の画像を全部読み終わる 'load' まで待つと、
  // 通信が遅いときに店がなかなか出ないため（成功の基準：起動して3秒以内に店が出る）
  const perf = { createdAt: performance.now(), styleAt: null, firstShopsAt: null };
  map.once('style.load', () => {
    perf.styleAt = performance.now();
    useJapaneseLabels(map);
    map.addImage('visited-check', checkImage(), { pixelRatio: 2 });
    // 丸（circle）と文字・印（symbol）で読み込み元を分ける。文字の層があると、その元の地図片は文字の形（フォント）が
    // 届くまで描けないため、同じ元にすると店の丸の表示がフォント待ちで遅れる
    const clusterOpts = { cluster: true, clusterMaxZoom: 13, clusterRadius: 48 };
    map.addSource('shops', { type: 'geojson', data: pending || emptyFc(), ...clusterOpts });
    map.addSource('shop-labels', { type: 'geojson', data: pending || emptyFc(), ...clusterOpts });
    // 行った印（✓）：行った店だけの小さな元（まとめない）。数字の元と分けて文字の形を待たない。店の丸がまとまらなくなる拡大（14以上）でだけ出す
    map.addSource('shop-marks', { type: 'geojson', data: visitedOnly(pending || emptyFc()) });
    map.addSource('me', { type: 'geojson', data: emptyFc() });
    map.addLayer({
      id: 'clusters', type: 'circle', source: 'shops', filter: ['has', 'point_count'],
      paint: {
        // こげ茶（担々麺の赤と見分けられるように）
        'circle-color': '#5A2A22', 'circle-opacity': 0.9, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
        'circle-radius': ['step', ['get', 'point_count'], 16, 20, 20, 100, 26, 500, 32],
      },
    });
    map.addLayer({
      id: 'cluster-count', type: 'symbol', source: 'shop-labels', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 15, 'text-allow-overlap': true, 'text-ignore-placement': true },
      // 現在地の青い点が重なっても読めるよう、こげ茶の縁取りを付ける
      paint: { 'text-color': '#fff', 'text-halo-color': '#5A2A22', 'text-halo-width': 2 },
    });
    map.addLayer({
      id: 'shop-points', type: 'circle', source: 'shops', filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': colorExpr, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 6, 16, 11],
        'circle-stroke-color': ['case', ['==', ['get', 'g'], 'unknown'], '#555', '#fff'], 'circle-stroke-width': 2,
      },
    }, 'cluster-count'); // 重なる順（下から）：クラスタの円 → 店の丸 → 現在地 → クラスタの数字 → 行った印
    map.addLayer({
      id: 'shop-visited', type: 'symbol', source: 'shop-marks', minzoom: clusterOpts.clusterMaxZoom + 1,
      layout: { 'icon-image': 'visited-check', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 0.9], 'icon-offset': [12, -12], 'icon-allow-overlap': true },
    });
    // 現在地の点は、店の丸・クラスタの円より上、クラスタの数字・行った印より下に描く（数字が隠れないように）
    map.addLayer({
      id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-color': '#2F80ED', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 },
    }, 'cluster-count');
    loaded = true;
    // 店の丸が初めて画面に描かれた時刻を覚える（起動の速さの確認用）
    const watch = () => {
      if (map.queryRenderedFeatures({ layers: ['shop-points', 'clusters'] }).length) { perf.firstShopsAt = performance.now(); map.off('render', watch); }
    };
    map.on('render', watch);
  });

  map.on('click', 'clusters', async e => {
    const f = e.features[0];
    const z = await map.getSource('shops').getClusterExpansionZoom(f.properties.cluster_id);
    map.easeTo({ center: f.geometry.coordinates, zoom: z });
  });
  const pick = e => { const f = e.features && e.features[0]; if (f && onShopClick) onShopClick(f.properties.id); };
  map.on('click', 'shop-points', pick);
  map.on('click', 'shop-visited', pick);
  for (const layer of ['clusters', 'shop-points', 'shop-visited']) {
    map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
  }

  return {
    map,
    // shops：[{ id, lat, lon, genre, visits }]
    setShops(shops) {
      if (shops.length && !perf.shopsSetAt) perf.shopsSetAt = performance.now();
      const fc = { type: 'FeatureCollection', features: shops.map(s => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { id: s.id, g: s.genre, v: s.visits > 0 ? 1 : 0 } })) };
      if (loaded) { map.getSource('shops').setData(fc); map.getSource('shop-labels').setData(fc); map.getSource('shop-marks').setData(visitedOnly(fc)); } else pending = fc;
    },
    setMe(pos) {
      const fc = pos ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [pos.lon, pos.lat] }, properties: {} }] } : emptyFc();
      if (loaded) map.getSource('me').setData(fc); else map.once('style.load', () => setTimeout(() => map.getSource('me').setData(fc)));
    },
    flyTo(pos, z) { map.flyTo({ center: [pos.lon, pos.lat], zoom: z ?? Math.max(map.getZoom(), 14), essential: true }); },
    center() { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; },
    resize() { map.resize(); },
    perf,
  };
}
// 地名の文字を日本語（name:ja → name）にする。道路番号などの name を使わない文字はそのまま
function useJapaneseLabels(map) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    const tf = map.getLayoutProperty(layer.id, 'text-field');
    if (tf && JSON.stringify(tf).includes('name')) {
      map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ja'], ['get', 'name']]);
    }
  }
}
const visitedOnly = fc => ({ type: 'FeatureCollection', features: fc.features.filter(f => f.properties.v === 1) });
const emptyFc = () => ({ type: 'FeatureCollection', features: [] });
