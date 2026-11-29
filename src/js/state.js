// アプリ全体の状態（画面どうしで共有する）
import { GENRE_BY_KEY } from './genres.js';
import { summarize } from './rank.js';
import * as db from './db.js';
import { DEFAULT_FILTER } from './filter.js';
import { REMOTE_SHOPS_URL, REMOTE_CHECK_INTERVAL_MS, validateShopsJson, isNewerData, normalizeGenres, normalizeSoup } from './shopdata.js';

export const state = {
  baseShops: [],         // shops.json の店（読み込んだまま）
  shops: [],             // 画面で使う店（自分で追加した店・ジャンルの付け直しを反映し、非表示にした店を除いたもの）
  shopById: new Map(),   // 非表示にした店も含む
  bundledCount: 0,       // アプリに同梱の店の数
  places: null,          // 地名データ（検索で初めて使うときに読む）
  records: [],
  myShops: [],
  genreFixes: {},        // 店ID → 自分で付け直したジャンル（配列。複数可）
  soupStyles: {},        // 店ID → 家系のスープの作り方（tendaki｜central）
  hiddenShops: {},       // 店ID → { name, at }（閉店などで自分で非表示にした店）
  wantShops: {},         // 店ID → 登録した時刻（「行きたい」店）
  allShops: [],          // 非表示にした店も含めた全部
  summary: summarize([]),
  filter: loadFilter(),  // 地図とリストで共通の絞り込み
  me: null,              // 現在地（使ってよいと言われ、取れたとき）
  dataMeta: null,
};

function loadFilter() {
  try {
    const f = JSON.parse(localStorage.getItem('rj.filter'));
    if (f && Array.isArray(f.genres) && ['all', 'todo', 'done'].includes(f.visit)) {
      const out = { ...DEFAULT_FILTER, genres: f.genres.filter(g => GENRE_BY_KEY[g]), visit: f.visit };
      for (const k of ['want', 'openNow', 'includeUnknownHours', 'showUnknown', 'showHidden']) if (typeof f[k] === 'boolean') out[k] = f[k];
      return out;
    }
  } catch { /* 初めて・読めない */ }
  return { ...DEFAULT_FILTER };
}
export function saveFilter() {
  try { localStorage.setItem('rj.filter', JSON.stringify(state.filter)); } catch { /* 保存できない環境 */ }
}

// shops.json の1件 → 画面で使う形
const fromBase = s => ({ id: s.id, name: s.n || '名前のない店', noname: !s.n, lat: s.la, lon: s.lo, guess: s.g, pref: s.p, hours: s.h || '', web: s.w || '', brand: s.b || '', mine: false });

function useShopData(j, source) {
  state.dataMeta = { ...j.meta, source };
  state.baseShops = j.shops.map(fromBase);
}
// 同梱の shops.json と、端末に保存した最新版（あれば）のうち、新しい方を使う
export async function loadShopData() {
  const [res, cached] = await Promise.all([fetch('data/shops.json'), db.kvGet('remoteShops').catch(() => null)]);
  if (!res.ok) throw new Error('店のデータを読めませんでした');
  const j = await res.json();
  state.bundledCount = j.shops.length;
  if (cached && isNewerData(cached.meta, j.meta) && validateShopsJson(cached, j.shops.length).ok) useShopData(cached, 'remote');
  else useShopData(j, 'bundled');
}
// 起動時：ネットにつながっていれば（1日1回まで）最新版を読み、形と件数を確かめて、新しければ端末に保存して使う。
// だめなときは今のデータのまま。戻り値：最新版に切り替えたら true
export async function checkRemoteShops({ now = Date.now(), force = false } = {}) {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    const last = Number(localStorage.getItem('rj.remoteCheckedAt')) || 0;
    if (!force && now - last < REMOTE_CHECK_INTERVAL_MS) return false;
    localStorage.setItem('rj.remoteCheckedAt', String(now));
    const res = await fetch(REMOTE_SHOPS_URL, { cache: 'no-cache' });
    if (!res.ok) return false;
    const j = await res.json();
    const v = validateShopsJson(j, state.bundledCount);
    if (!v.ok) { console.warn('最新の店のデータを使いません：', v.reason); return false; }
    if (!isNewerData(j.meta, state.dataMeta)) return false;
    await db.kvSet('remoteShops', j);
    useShopData(j, 'remote');
    rebuildShops();
    return true;
  } catch (e) {
    console.warn('最新の店のデータを読めませんでした：', e && e.message);
    return false;
  }
}
export async function loadPlaces() {
  if (state.places) return state.places;
  const res = await fetch('data/places.json');
  state.places = res.ok ? (await res.json()).places.map(([name, lat, lon, kind]) => ({ name, lat, lon, kind })) : [];
  return state.places;
}

// 端末に保存したもの（記録・自分の店・ジャンルの付け直し）を読み直して、画面用のデータを作り直す
export async function reloadUserData() {
  const [records, myShops, fixes, soups, hidden, wants] = await Promise.all([db.getAll('records'), db.getAll('myShops'), db.kvGet('genreFixes'), db.kvGet('soupStyles'), db.kvGet('hiddenShops'), db.kvGet('wantShops')]);
  state.records = records.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
  state.myShops = myShops;
  // 古い形（店ID → ジャンルの文字1つ）も読めるように、配列にそろえる
  state.genreFixes = {};
  for (const [id, v] of Object.entries(fixes || {})) { const g = normalizeGenres(v); if (g) state.genreFixes[id] = g; }
  state.soupStyles = soups || {};
  state.hiddenShops = hidden || {};
  state.wantShops = wants || {};
  rebuildShops();
}
export function rebuildShops() {
  const mine = state.myShops.map(s => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, guess: s.genre, pref: s.pref, hours: '', web: '', brand: '', mine: true }));
  const all = state.baseShops.concat(mine).map(s => {
    const fixed = state.genreFixes[s.id];
    const genres = fixed || [s.guess];
    // genre：地図のピンの色・記録のジャンルの初期値に使う1つ目。genres：店のジャンル（複数のことがある）
    return { ...s, genres, genre: genres[0], fixed: !!fixed, soup: genres.includes('iekei') ? normalizeSoup(state.soupStyles[s.id]) : '', hidden: !!state.hiddenShops[s.id], want: !!state.wantShops[s.id] };
  });
  state.shopById = new Map(all.map(s => [s.id, s]));
  state.summary = summarize(state.records);
  for (const s of all) s.visits = state.summary.shopVisits[s.id] || 0;
  // 名前のない店（OSM に名前が無い。約270店）は地図・リスト・検索に出さない。
  // 名前が無いと、検索できず、現地で見つけても同じ店か分からないため（docs/genre-coverage.md）。
  // ただし、記録した店・行きたいにした店は出す（記録の店はいつでも開ける）
  state.allShops = all.filter(s => !s.noname || s.visits || s.want);
  state.shops = state.allShops.filter(s => !s.hidden);
}
