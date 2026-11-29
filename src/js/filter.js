// 店の絞り込み（地図とリストで共通）と検索
import { distanceKm } from './geo.js';

// filter：{ genres: ジャンルキーの配列（空ならすべて）, visit: 'all' | 'todo'（まだ） | 'done'（行った） }
export function filterShops(shops, filter, visits) {
  const genres = new Set(filter.genres || []);
  return shops.filter(s => {
    // 店のジャンルは複数のことがある（自分で付けたとき）。どれか1つが合えば表示する
    if (genres.size && !(s.genres || [s.genre]).some(g => genres.has(g))) return false;
    const n = visits[s.id] || 0;
    if (filter.visit === 'todo' && n > 0) return false;
    if (filter.visit === 'done' && n === 0) return false;
    return true;
  });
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
