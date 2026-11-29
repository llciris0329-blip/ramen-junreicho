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
  const genreCounts = {}, prefs = new Set(), shopVisits = {}, prefShops = {}, prefCups = {};
  for (const r of records) {
    if (r.genre) genreCounts[r.genre] = (genreCounts[r.genre] || 0) + 1;
    if (r.pref) { prefs.add(Number(r.pref)); prefCups[r.pref] = (prefCups[r.pref] || 0) + 1; }
    const shopKey = r.shopId || (r.shopName ? `name:${r.shopName}` : '');
    if (shopKey) {
      if (!shopVisits[shopKey] && r.pref) (prefShops[r.pref] = prefShops[r.pref] || new Set()).add(shopKey);
      shopVisits[shopKey] = (shopVisits[shopKey] || 0) + 1;
    }
  }
  const genresDone = COLLECTIBLE_GENRES.filter(g => genreCounts[g] > 0);
  return {
    total: records.length, genreCounts, prefs, shopVisits,
    genresDone, allGenres: genresDone.length === COLLECTIBLE_GENRES.length,
    maxSameShop: Math.max(0, ...Object.values(shopVisits)),
    shopCount: Object.keys(shopVisits).length, // 行った店の数（店数の制覇）
    prefShopCounts: Object.fromEntries(Object.entries(prefShops).map(([p, set]) => [p, set.size])), // 都道府県ごとの行った店の数
    prefCups,
  };
}

// バッジ（docs/design.md の 2-4）
// left：あと少しの目安（まだのとき「あと◯杯」などと出す）
export const BADGES = [
  { key: 'first', label: 'はじめての一杯', icon: 'soup', test: s => s.total >= 1, left: s => `あと${1 - s.total}杯` },
  { key: 'cups10', label: '10杯', icon: 'flame', test: s => s.total >= 10, left: s => `あと${10 - s.total}杯` },
  { key: 'cups50', label: '50杯', icon: 'flame', test: s => s.total >= 50, left: s => `あと${50 - s.total}杯` },
  { key: 'cups100', label: '100杯', icon: 'flame', test: s => s.total >= 100, left: s => `あと${100 - s.total}杯` },
  { key: 'shops10', label: '10店制覇', icon: 'store', test: s => s.shopCount >= 10, left: s => `あと${10 - s.shopCount}店` },
  { key: 'shops50', label: '50店制覇', icon: 'store', test: s => s.shopCount >= 50, left: s => `あと${50 - s.shopCount}店` },
  { key: 'shops100', label: '100店制覇', icon: 'store', test: s => s.shopCount >= 100, left: s => `あと${100 - s.shopCount}店` },
  { key: 'genres5', label: '5ジャンル', icon: 'medal', test: s => s.genresDone.length >= 5, left: s => `あと${5 - s.genresDone.length}ジャンル` },
  { key: 'genresAll', label: '全ジャンル制覇', icon: 'award', test: s => s.allGenres, left: s => `あと${COLLECTIBLE_GENRES.length - s.genresDone.length}ジャンル` },
  { key: 'prefs5', label: '5都道府県', icon: 'map', test: s => s.prefs.size >= 5, left: s => `あと${5 - s.prefs.size}都道府県` },
  { key: 'sameShop3', label: '同じ店に3回', icon: 'repeat', test: s => s.maxSameShop >= 3, left: s => `あと${3 - s.maxSameShop}回` },
];
export const badgesFor = summary => BADGES.map(b => { const earned = b.test(summary); return { key: b.key, label: b.label, icon: b.icon, earned, left: earned ? '' : b.left(summary) }; });
