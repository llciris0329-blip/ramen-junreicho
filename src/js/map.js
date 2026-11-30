// 地図（MapLibre GL JS。npm で入れたものを vendor/ に同梱し、CDN からは読まない）。
// 背景は OpenFreeMap の liberty スタイル（キー不要。ダークモードのときは dark スタイル）。OSM 公式のタイルサーバーは使わない。
// 店はジャンル色の丸（未判定は白い丸に灰色のふち）。ズームアウトしたら朱の数字の丸（クラスタ）にまとめる。
// 行った店は橙のふち＋✓、「行きたい」店は朱のしおりの印。選んだ店はしずく形の大きいピン（docs/design-v2.md 3-1）。
import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { GENRES } from './genres.js';

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const STYLE_URL_DARK = 'https://tiles.openfreemap.org/styles/dark';
// 地図は端末がダークモードでも明るい地図が基本。設定の「地図を暗くする」がオンのときだけ dark スタイル（1.0.6 オーナーの実機確認から）。
// 出典はどちらも同じ（index.html の .map-credit。色は地図の明暗に合わせる）
export const mapDarkOn = () => { try { return localStorage.getItem('rj.mapDark') === 'yes'; } catch { return false; } };
const styleFor = dark => (dark ? STYLE_URL_DARK : STYLE_URL);
const markDark = dark => document.documentElement.classList.toggle('map-dark', dark);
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
// 「行きたい」の印（朱のしおり）
function wantImage() {
  const s = 40, c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.fillStyle = '#A8322A'; x.strokeStyle = '#fff'; x.lineWidth = 3; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(10, 4); x.lineTo(30, 4); x.lineTo(30, 36); x.lineTo(20, 28); x.lineTo(10, 36); x.closePath(); x.fill(); x.stroke();
  return x.getImageData(0, 0, s, s);
}
// 選んだ店のピン（ジャンル色）。形はきせかえ（rewards.js の pin カテゴリ）で変わる。どの形も同じ大きさ（56×72）で、下の端が店の位置
const PIN_SHAPES = {
  // しずく（いつもの）
  default: x => { x.beginPath(); x.arc(28, 26, 22, Math.PI * 0.85, Math.PI * 2.15); x.lineTo(28, 68); x.closePath(); },
  // 木札：角の丸い札の下に三角
  'pin-fuda': x => { x.beginPath(); x.moveTo(10, 8); x.lineTo(46, 8); x.lineTo(46, 46); x.lineTo(34, 46); x.lineTo(28, 68); x.lineTo(22, 46); x.lineTo(10, 46); x.closePath(); },
  // 提灯：横長の楕円に上下の枠と、下の細い軸
  'pin-chochin': x => { x.beginPath(); x.ellipse(28, 30, 20, 22, 0, 0, Math.PI * 2); x.moveTo(26, 52); x.lineTo(26, 68); x.lineTo(30, 68); x.lineTo(30, 52); x.closePath(); },
  // のぼり旗：細い竿と縦長の旗
  'pin-hata': x => { x.beginPath(); x.moveTo(24, 68); x.lineTo(24, 4); x.lineTo(48, 4); x.lineTo(48, 44); x.lineTo(30, 44); x.lineTo(30, 68); x.closePath(); },
  // どんぶり：半円の器と高台
  'pin-donburi': x => { x.beginPath(); x.moveTo(6, 24); x.lineTo(50, 24); x.arc(28, 24, 22, 0, Math.PI); x.closePath(); x.moveTo(22, 46); x.lineTo(34, 46); x.lineTo(28, 68); x.closePath(); },
  // 星：五つの角と下の三角
  'pin-hoshi': x => { x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 10 : 24, a = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(28 + r * Math.cos(a), 28 + r * Math.sin(a)); } x.closePath(); x.moveTo(23, 46); x.lineTo(33, 46); x.lineTo(28, 68); x.closePath(); },
};
function pinImage(color, style = 'default') {
  const w = 56, h = 72, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = color; x.strokeStyle = '#fff'; x.lineWidth = 4; x.lineJoin = 'round';
  (PIN_SHAPES[style] || PIN_SHAPES.default)(x); x.fill(); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(w / 2, style === 'pin-donburi' ? 34 : 26, 7, 0, Math.PI * 2); x.fill();
  return x.getImageData(0, 0, w, h);
}
export const PIN_STYLES = Object.keys(PIN_SHAPES);

export function createMap(container, { center, zoom = 14, onShopClick, onError, pinStyle = 'default' }) {
  const map = new maplibregl.Map({
    container, style: styleFor(mapDarkOn()), center: [center.lon, center.lat], zoom,
    attributionControl: false, // 出典は画面の右下（index.html の .map-credit）にまとめて出す
    pitchWithRotate: false, dragRotate: false, maxZoom: 18, minZoom: 4,
  });
  map.touchZoomRotate.disableRotation();
  let loaded = false, errorShown = false;
  // 店・選んだ店・現在地のデータ。地図のスタイルを切り替えると足した層が消えるので、覚えておいて足し直す
  const data = { shops: null, selected: emptyFc(), me: emptyFc() };

  map.on('error', e => {
    // タイルの読み込み失敗（通信なし）などは1回だけ知らせる
    if (!errorShown && onError) { errorShown = true; onError(e && e.error); }
  });

  // 店の層は、スタイル（地図の設計図）が読めた時点で足す。背景の画像を全部読み終わる 'load' まで待つと、
  // 通信が遅いときに店がなかなか出ないため（成功の基準：起動して3秒以内に店が出る）
  const perf = { createdAt: performance.now(), styleAt: null, firstShopsAt: null };
  // スタイルが読めるたびに（最初と、明暗を切り替えたとき）店の層を足す
  map.on('style.load', () => {
    if (perf.styleAt === null) perf.styleAt = performance.now();
    useJapaneseLabels(map);
    const addImage = (id, img) => { if (!map.hasImage(id)) map.addImage(id, img(), { pixelRatio: 2 }); };
    addImage('visited-check', checkImage);
    addImage('want-mark', wantImage);
    for (const g of GENRES) addImage(`pin-${g.key}`, () => pinImage(g.key === 'unknown' ? '#6B5D54' : g.color, pinStyle));
    // 丸（circle）と文字・印（symbol）で読み込み元を分ける。文字の層があると、その元の地図片は文字の形（フォント）が
    // 届くまで描けないため、同じ元にすると店の丸の表示がフォント待ちで遅れる
    const clusterOpts = { cluster: true, clusterMaxZoom: 13, clusterRadius: 48 };
    map.addSource('shops', { type: 'geojson', data: data.shops || emptyFc(), ...clusterOpts });
    map.addSource('shop-labels', { type: 'geojson', data: data.shops || emptyFc(), ...clusterOpts });
    // 行った印（✓）：行った店だけの小さな元（まとめない）。数字の元と分けて文字の形を待たない。店の丸がまとまらなくなる拡大（14以上）でだけ出す
    map.addSource('shop-marks', { type: 'geojson', data: marksOnly(data.shops || emptyFc()) });
    map.addSource('selected', { type: 'geojson', data: data.selected });
    map.addSource('me', { type: 'geojson', data: data.me });
    map.addLayer({
      // まとまりの丸と数字は、まとまりが無くなる拡大（14以上）では描かない（数字だけが少し残るのを防ぐ）
      id: 'clusters', type: 'circle', source: 'shops', filter: ['has', 'point_count'], maxzoom: clusterOpts.clusterMaxZoom + 1,
      paint: {
        'circle-color': '#A8322A', 'circle-opacity': 0.9, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
        'circle-radius': ['step', ['get', 'point_count'], 16, 20, 20, 100, 26, 500, 32],
      },
    });
    map.addLayer({
      id: 'cluster-count', type: 'symbol', source: 'shop-labels', filter: ['has', 'point_count'], maxzoom: clusterOpts.clusterMaxZoom + 1,
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 15, 'text-allow-overlap': true, 'text-ignore-placement': true },
      // 現在地の青い点が重なっても読めるよう、朱の縁取りを付ける
      paint: { 'text-color': '#fff', 'text-halo-color': '#8E2A23', 'text-halo-width': 2 },
    });
    map.addLayer({
      id: 'shop-points', type: 'circle', source: 'shops', filter: ['!', ['has', 'point_count']],
      paint: {
        // 未判定は白い丸に灰色のふち（地図が灰色だらけに見えないように）。行った店は橙の太いふち
        'circle-color': ['case', ['==', ['get', 'g'], 'unknown'], '#FFFFFF', colorExpr],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 6, 16, 9],
        'circle-stroke-color': ['case', ['==', ['get', 'v'], 1], '#E8862A', ['==', ['get', 'g'], 'unknown'], '#9A8E85', '#FFFFFF'],
        'circle-stroke-width': ['case', ['==', ['get', 'v'], 1], 3.5, 2.5],
      },
    }, 'cluster-count'); // 重なる順（下から）：クラスタの円 → 店の丸 → 現在地 → クラスタの数字 → 行った印
    map.addLayer({
      id: 'shop-visited', type: 'symbol', source: 'shop-marks', minzoom: clusterOpts.clusterMaxZoom + 1,
      layout: {
        'icon-image': ['case', ['==', ['get', 'v'], 1], 'visited-check', 'want-mark'],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.55, 16, 0.8], 'icon-offset': [12, -12], 'icon-allow-overlap': true,
      },
    });
    map.addLayer({
      id: 'selected-pin', type: 'symbol', source: 'selected',
      layout: { 'icon-image': ['concat', 'pin-', ['get', 'g']], 'icon-anchor': 'bottom', 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    });
    // 現在地の点は、店の丸・クラスタの円より上、クラスタの数字・行った印より下に描く（数字が隠れないように）
    map.addLayer({
      id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-color': '#2F80ED', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 },
    }, 'cluster-count');
    loaded = true;
    if (perf.firstShopsAt) return;
    // 店の丸が初めて画面に描かれた時刻を覚える（起動の速さの確認用）
    const watch = () => {
      if (map.queryRenderedFeatures({ layers: ['shop-points', 'clusters'] }).length) { perf.firstShopsAt = performance.now(); map.off('render', watch); }
    };
    map.on('render', watch);
  });

  // 「地図を暗くする」の切り替え（店の層は style.load で足し直す）
  let styleUrl = styleFor(mapDarkOn());
  markDark(mapDarkOn());
  const setDark = dark => {
    markDark(dark);
    const next = styleFor(dark);
    if (next === styleUrl) return;
    styleUrl = next;
    loaded = false;
    map.setStyle(next, { diff: false });
  };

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
      const fc = { type: 'FeatureCollection', features: shops.map(s => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] }, properties: { id: s.id, g: s.genre, v: s.visits > 0 ? 1 : 0, w: s.want ? 1 : 0 } })) };
      data.shops = fc;
      if (loaded) { map.getSource('shops').setData(fc); map.getSource('shop-labels').setData(fc); map.getSource('shop-marks').setData(marksOnly(fc)); }
    },
    // 選んだ店（店カードを出している店）をしずく形のピンで示す。null で消す
    setSelected(shop) {
      const fc = shop ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [shop.lon, shop.lat] }, properties: { g: shop.genre } }] } : emptyFc();
      data.selected = fc;
      if (loaded) map.getSource('selected').setData(fc);
    },
    setMe(pos) {
      const fc = pos ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [pos.lon, pos.lat] }, properties: {} }] } : emptyFc();
      data.me = fc;
      if (loaded) map.getSource('me').setData(fc); // 読み込み前なら style.load で data.me を使う
    },
    flyTo(pos, z) { map.flyTo({ center: [pos.lon, pos.lat], zoom: z ?? Math.max(map.getZoom(), 14), essential: true }); },
    center() { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; },
    resize() { map.resize(); },
    styleUrl: () => styleUrl,
    setDark,
    // きせかえ：選んだ店のピンの形を替える（同じ大きさの絵に差し替える）
    setPinStyle(style) {
      if (style === pinStyle) return;
      pinStyle = style;
      if (!loaded) return;
      for (const g of GENRES) map.updateImage(`pin-${g.key}`, pinImage(g.key === 'unknown' ? '#6B5D54' : g.color, pinStyle));
    },
    pinStyle: () => pinStyle,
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
const marksOnly = fc => ({ type: 'FeatureCollection', features: fc.features.filter(f => f.properties.v === 1 || f.properties.w === 1) });
const emptyFc = () => ({ type: 'FeatureCollection', features: [] });
