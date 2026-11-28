// アプリ全体の状態（画面どうしで共有する）
import { GENRE_BY_KEY } from './genres.js';
import { summarize } from './rank.js';
import * as db from './db.js';

export const state = {
  baseShops: [],         // shops.json の店（読み込んだまま）
  shops: [],             // 画面で使う店（自分で追加した店・ジャンルの付け直しを反映したもの）
  shopById: new Map(),
  places: null,          // 地名データ（検索で初めて使うときに読む）
  records: [],
  myShops: [],
  genreFixes: {},        // 店ID → 自分で付け直したジャンル
  summary: summarize([]),
  filter: loadFilter(),  // 地図とリストで共通の絞り込み
  me: null,              // 現在地（使ってよいと言われ、取れたとき）
  dataMeta: null,
};

function loadFilter() {
  try {
    const f = JSON.parse(localStorage.getItem('rj.filter'));
    if (f && Array.isArray(f.genres) && ['all', 'todo', 'done'].includes(f.visit)) return { genres: f.genres.filter(g => GENRE_BY_KEY[g]), visit: f.visit };
  } catch { /* 初めて・読めない */ }
  return { genres: [], visit: 'all' };
}
export function saveFilter() {
  try { localStorage.setItem('rj.filter', JSON.stringify(state.filter)); } catch { /* 保存できない環境 */ }
}

// shops.json の1件 → 画面で使う形
const fromBase = s => ({ id: s.id, name: s.n || '店名不明のラーメン店', lat: s.la, lon: s.lo, guess: s.g, pref: s.p, hours: s.h || '', web: s.w || '', brand: s.b || '', mine: false });

export async function loadShopData() {
  const res = await fetch('data/shops.json');
  if (!res.ok) throw new Error('店のデータを読めませんでした');
  const j = await res.json();
  state.dataMeta = j.meta;
  state.baseShops = j.shops.map(fromBase);
}
export async function loadPlaces() {
  if (state.places) return state.places;
  const res = await fetch('data/places.json');
  state.places = res.ok ? (await res.json()).places.map(([name, lat, lon, kind]) => ({ name, lat, lon, kind })) : [];
  return state.places;
}

// 端末に保存したもの（記録・自分の店・ジャンルの付け直し）を読み直して、画面用のデータを作り直す
export async function reloadUserData() {
  const [records, myShops, fixes] = await Promise.all([db.getAll('records'), db.getAll('myShops'), db.kvGet('genreFixes')]);
  state.records = records.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
  state.myShops = myShops;
  state.genreFixes = fixes || {};
  rebuildShops();
}
export function rebuildShops() {
  const mine = state.myShops.map(s => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, guess: s.genre, pref: s.pref, hours: '', web: '', brand: '', mine: true }));
  state.shops = state.baseShops.concat(mine).map(s => {
    const fixed = state.genreFixes[s.id];
    return { ...s, genre: fixed || s.guess, fixed: !!fixed };
  });
  state.shopById = new Map(state.shops.map(s => [s.id, s]));
  state.summary = summarize(state.records);
  for (const s of state.shops) s.visits = state.summary.shopVisits[s.id] || 0;
}
