// 店のデータまわりの、画面に依存しない決まり（tools/test.mjs で確かめる）
import { GENRE_BY_KEY } from './genres.js';

// 店のデータの最新版の置き場所（週1回 GitHub Actions が OSM から作り直して置く）。アプリは起動時に1日1回まで読みにいく
export const REMOTE_SHOPS_URL = 'https://raw.githubusercontent.com/llciris0329-blip/ramen-junreicho/main/src/data/shops.json';
export const REMOTE_CHECK_INTERVAL_MS = 24 * 3600 * 1000;

// 最新版として使ってよい形か。bundledCount：アプリに同梱の件数（大きく減っていたら使わない）
export function validateShopsJson(j, bundledCount = 0) {
  if (!j || typeof j !== 'object' || !j.meta || !Array.isArray(j.shops)) return { ok: false, reason: '形が違う' };
  const n = j.shops.length;
  if (j.meta.count !== n) return { ok: false, reason: '件数が合わない' };
  if (n < 1000 || n < bundledCount * 0.8) return { ok: false, reason: `件数が少なすぎる（${n}）` };
  if (typeof j.meta.osmBase !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(j.meta.osmBase)) return { ok: false, reason: 'データの時点が無い' };
  const ids = new Set();
  for (const s of j.shops) {
    if (!s || typeof s.id !== 'string' || !/^[nwr]\d+$/.test(s.id) || ids.has(s.id)) return { ok: false, reason: `店の id がおかしい（${s && s.id}）` };
    ids.add(s.id);
    if (typeof s.n !== 'string' || !(s.la > 20 && s.la < 46 && s.lo > 122 && s.lo < 154)) return { ok: false, reason: `店の名前・位置がおかしい（${s.id}）` };
    if (!GENRE_BY_KEY[s.g] || !(Number.isInteger(s.p) && s.p >= 1 && s.p <= 47)) return { ok: false, reason: `ジャンル・都道府県がおかしい（${s.id}）` };
    if (s.w !== undefined && !/^https?:\/\//.test(s.w)) return { ok: false, reason: `Webサイトがおかしい（${s.id}）` };
  }
  return { ok: true };
}
// a のデータが b より新しいか（OSM のデータの時点で比べる）
export const isNewerData = (a, b) => !!(a && a.osmBase && (!b || !b.osmBase || a.osmBase > b.osmBase));

// 自分で付けたジャンル（1つ以上）。古い形（文字1つ）も読む。未判定はほかと一緒には持たない。何も無ければ null
export function normalizeGenres(v) {
  const list = (Array.isArray(v) ? v : [v]).filter(g => typeof g === 'string' && GENRE_BY_KEY[g]);
  const uniq = [...new Set(list)];
  const known = uniq.filter(g => g !== 'unknown');
  if (known.length) return known;
  return uniq.length ? ['unknown'] : null;
}
// 家系のスープの作り方（自分で付ける）
export const SOUP_STYLES = { tendaki: '店炊き', central: 'セントラルキッチン' };
export const normalizeSoup = v => (SOUP_STYLES[v] ? v : '');
