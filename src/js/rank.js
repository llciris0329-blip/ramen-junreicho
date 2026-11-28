// 番付・バッジ・制覇の集計（記録の一覧から計算する。画面に依存しない）
import { COLLECTIBLE_GENRES } from './genres.js';

// 杯数に応じた番付（序ノ口 → 横綱）。min はその番付になる杯数
export const RANKS = [
  { name: '序ノ口', min: 1 }, { name: '序二段', min: 5 }, { name: '三段目', min: 10 }, { name: '幕下', min: 20 },
  { name: '十両', min: 30 }, { name: '前頭', min: 50 }, { name: '小結', min: 75 }, { name: '関脇', min: 100 },
  { name: '大関', min: 150 }, { name: '横綱', min: 200 },
];

// 戻り値：{ rank（まだ0杯なら null）, next（次の番付。横綱なら null）, toNext（次まであと何杯） }
export function rankFor(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  let rank = null, next = RANKS[0];
  for (let i = 0; i < RANKS.length; i++) {
    if (n >= RANKS[i].min) { rank = RANKS[i]; next = RANKS[i + 1] || null; }
  }
  return { rank, next, toNext: next ? next.min - n : 0 };
}

// 記録の一覧 → 集計
export function summarize(records) {
  const genreCounts = {}, prefs = new Set(), shopVisits = {};
  for (const r of records) {
    if (r.genre) genreCounts[r.genre] = (genreCounts[r.genre] || 0) + 1;
    if (r.pref) prefs.add(Number(r.pref));
    if (r.shopId) shopVisits[r.shopId] = (shopVisits[r.shopId] || 0) + 1;
  }
  const genresDone = COLLECTIBLE_GENRES.filter(g => genreCounts[g] > 0);
  return {
    total: records.length, genreCounts, prefs, shopVisits,
    genresDone, allGenres: genresDone.length === COLLECTIBLE_GENRES.length,
    maxSameShop: Math.max(0, ...Object.values(shopVisits)),
  };
}

// バッジ（docs/design.md の 2-4）
export const BADGES = [
  { key: 'first', label: 'はじめての一杯', test: s => s.total >= 1 },
  { key: 'cups10', label: '10杯', test: s => s.total >= 10 },
  { key: 'cups50', label: '50杯', test: s => s.total >= 50 },
  { key: 'cups100', label: '100杯', test: s => s.total >= 100 },
  { key: 'genres5', label: '5ジャンル', test: s => s.genresDone.length >= 5 },
  { key: 'genresAll', label: '全ジャンル制覇', test: s => s.allGenres },
  { key: 'prefs5', label: '5都道府県', test: s => s.prefs.size >= 5 },
  { key: 'sameShop3', label: '同じ店に3回', test: s => s.maxSameShop >= 3 },
];
export const badgesFor = summary => BADGES.map(b => ({ key: b.key, label: b.label, earned: b.test(summary) }));
