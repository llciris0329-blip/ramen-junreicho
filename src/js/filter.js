// 店の絞り込み（地図とリストで共通）と検索
import { distanceKm } from './geo.js';
import { openStatus } from './hours.js';

// 絞り込みの初期値。genres：選んだジャンル（空ならすべて）／visit：'all'｜'todo'（まだ）｜'done'（行った）／
// want：「行きたい」の店だけ／openNow：営業中の店だけ（includeUnknownHours：営業時間が分からない店も出す）／
// showUnknown：ジャンルで絞っていないときに未判定の店も出す／showHidden：非表示にした店も出す
export const DEFAULT_FILTER = { genres: [], visit: 'all', want: false, openNow: false, includeUnknownHours: false, showUnknown: true, showHidden: false };

// shops：[{ id, genre, genres, hours, want }]。visits：店ID → 行った回数
export function filterShops(shops, filter, visits, { now = new Date() } = {}) {
  const f = { ...DEFAULT_FILTER, ...filter };
  const genres = new Set(f.genres || []);
  return shops.filter(s => {
    const gs = s.genres || [s.genre];
    // 店のジャンルは複数のことがある（自分で付けたとき）。どれか1つが合えば表示する
    if (genres.size) { if (!gs.some(g => genres.has(g))) return false; }
    else if (!f.showUnknown && gs.length === 1 && gs[0] === 'unknown') return false;
    const n = visits[s.id] || 0;
    if (f.visit === 'todo' && n > 0) return false;
    if (f.visit === 'done' && n === 0) return false;
    if (f.want && !s.want) return false;
    if (f.openNow) {
      const st = openStatus(s.hours, now);
      if (st === 'closed' || (st === 'unknown' && !f.includeUnknownHours)) return false;
    }
    return true;
  });
}
// 絞り込みシートで変えている項目の数（絞り込みボタンの右上の数）
export function activeFilterCount(filter) {
  const f = { ...DEFAULT_FILTER, ...filter };
  return (f.visit !== 'all') + f.want + f.openNow + f.showHidden + !f.showUnknown;
}

// 近い順に並べる（origin：{lat, lon}）。距離 km を付けて返す
export function sortByDistance(shops, origin) {
  return shops.map(s => ({ shop: s, km: distanceKm(origin, s) })).sort((a, b) => a.km - b.km);
}

// 検索用に文字をそろえる（全角英数→半角、カタカナ→ひらがな、空白を除く、小文字）
export function normalizeText(s) {
  return String(s || '')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s　]+/g, '').toLowerCase();
}
// 名前に q を含むものを、前方一致を先にして最大 limit 件
export function searchByName(items, q, nameOf, limit = 8) {
  const nq = normalizeText(q);
  if (!nq) return [];
  const starts = [], contains = [];
  for (const it of items) {
    const n = normalizeText(nameOf(it));
    if (n.startsWith(nq)) starts.push(it); else if (n.includes(nq)) contains.push(it);
    if (starts.length >= limit) break;
  }
  // 前方一致は短い名前を先に（「新宿」で「新宿駅」を「新宿三丁目駅」より先に）
  starts.sort((a, b) => String(nameOf(a)).length - String(nameOf(b)).length);
  return starts.concat(contains).slice(0, limit);
}
