// 店舗の生データ（OSM）→ アプリ用の小さいデータ（src/data/shops.json）と地名データ（src/data/places.json）を作る。
// 使い方：node tools/build-shops.mjs
// 入力（data-work/ の中で日付がいちばん新しいもの）：
//   osm-raw-<日付>.json ……… Overpass の結果（店）
//   prefectures-<日付>.json … 店ID → 都道府県（OSM の admin_level=4 の区域。fetch-prefectures.mjs / update-osm.mjs が作る）
//   places-raw-<日付>.json … 市区町村の代表点と駅（fetch-places.mjs が作る。無ければ places.json は作り直さない）
// 出力の形は docs/spec.md の「3. データの形」。
import fs from 'fs';
import path from 'path';
import { ROOT } from './lib/paths.mjs';
import { classifyGenre } from './lib/genre.mjs';

const WORK = path.join(ROOT, 'data-work');
const latest = prefix => {
  const files = fs.readdirSync(WORK).filter(f => f.startsWith(prefix) && /\d{4}-\d{2}-\d{2}\.json$/.test(f) && !f.startsWith('._')).sort();
  return files.length ? path.join(WORK, files[files.length - 1]) : null;
};
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const round = (v, d = 5) => Math.round(v * 10 ** d) / 10 ** d;

// 店として使わないもの：閉店（disused:/was: だけで amenity が無い）
const isClosed = t => !t.amenity && Object.keys(t).some(k => /^(disused|was|abandoned):(amenity|shop)$/.test(k));
// Webサイトは http(s) のものだけ（アプリで開くときに安全なように）
const safeUrl = u => (/^https?:\/\/[^\s]+$/i.test(u || '') ? u : undefined);

// 店名：name がローマ字だけで name:ja があれば name:ja を使う。name が無ければ name:ja → brand → name:en
const ASCII_ONLY = /^[\x00-\x7f]+$/;
export function shopName(t) {
  if (t.name && ASCII_ONLY.test(t.name) && t['name:ja']) return t['name:ja'];
  return t.name || t['name:ja'] || t.brand || t['name:en'] || '';
}

export function buildShops(raw, prefOf, rules) {
  const shops = [];
  let skippedClosed = 0, skippedNoPref = 0;
  for (const e of raw.elements) {
    const t = e.tags || {};
    if (isClosed(t)) { skippedClosed++; continue; }
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || lon == null) continue;
    const pref = prefOf[`${e.type}/${e.id}`];
    if (!pref) { skippedNoPref++; continue; }
    const shop = {
      id: `${e.type[0]}${e.id}`,                  // n123（node）・w123（way）・r123（relation）
      n: shopName(t),                              // 店名（無いときは空。アプリは名前のない店を出さない）
      la: round(lat), lo: round(lon),
      g: classifyGenre(t, rules),
      p: Number(pref.slice(3)),                    // 都道府県コード 1〜47
    };
    if (t.branch && shop.n && !shop.n.includes(t.branch)) shop.n += ` ${t.branch}`;
    if (t.opening_hours) shop.h = t.opening_hours;
    const web = safeUrl(t.website || t['contact:website'] || t.url);
    if (web) shop.w = web;
    if (t.brand) shop.b = t.brand;
    shops.push(shop);
  }
  shops.sort((a, b) => a.id.localeCompare(b.id));
  return { shops, skippedClosed, skippedNoPref };
}

export function buildPlaces(raw) {
  const seen = new Set(), places = [];
  for (const e of raw.elements) {
    const t = e.tags || {};
    const isStation = t.railway === 'station';
    const name = isStation ? `${t.name.replace(/駅$/, '')}駅` : t.name;
    const key = `${name}|${round(e.lat, 1)}|${round(e.lon, 1)}`; // 同じ駅の重複（路線ごとの点）をまとめる
    if (seen.has(key)) continue;
    seen.add(key);
    places.push([name, round(e.lat, 4), round(e.lon, 4), isStation ? 's' : 'c']);
  }
  places.sort((a, b) => a[3].localeCompare(b[3]) || a[0].localeCompare(b[0], 'ja'));
  return places;
}

// コマンドとして実行したときだけ書き出す（tools/test.mjs から関数を使うため）
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const rawFile = latest('osm-raw-'), prefFile = latest('prefectures-');
  if (!rawFile || !prefFile) throw new Error('data-work/ に osm-raw-*.json と prefectures-*.json が必要です');
  const raw = readJson(rawFile), pref = readJson(prefFile);
  const rules = readJson(path.join(ROOT, 'tools/genre-rules.json'));
  const { shops, skippedClosed, skippedNoPref } = buildShops(raw, pref.prefOf, rules);
  const meta = {
    source: 'OpenStreetMap contributors（ODbL 1.0）。ジャンルはLLC IRISが店名などから付けた目安',
    osmBase: raw.osm3s?.timestamp_osm_base || null,
    builtAt: new Date().toISOString().slice(0, 10),
    count: shops.length,
  };
  fs.writeFileSync(path.join(ROOT, 'src/data/shops.json'), JSON.stringify({ meta, shops }));
  const counts = {};
  for (const s of shops) counts[s.g] = (counts[s.g] || 0) + 1;
  console.log(`入力：${path.basename(rawFile)}（${raw.elements.length} 件）・${path.basename(prefFile)}`);
  console.log(`shops.json：${shops.length} 件（閉店で除外 ${skippedClosed}、都道府県が分からず除外 ${skippedNoPref}）`);
  console.log('ジャンル別：', Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('、'));
  console.log(`未判定の割合：${((counts.unknown || 0) / shops.length * 100).toFixed(1)}%`);
  const placesFile = latest('places-raw-');
  if (placesFile) {
    const places = buildPlaces(readJson(placesFile));
    fs.writeFileSync(path.join(ROOT, 'src/data/places.json'), JSON.stringify({ meta: { source: 'OpenStreetMap contributors（ODbL 1.0）', file: path.basename(placesFile) }, places }));
    console.log(`places.json：${places.length} 件`);
  }
}
