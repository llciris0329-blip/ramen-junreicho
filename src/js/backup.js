// 記録の書き出し・読み込み（JSON）。写真は data URL（base64）にして1つのファイルに入れる。
// 形のチェックはここで行う（tools/test.mjs で確かめる）。
import { GENRE_BY_KEY } from './genres.js';
import { normalizeGenres, normalizeSoup } from './shopdata.js';
import { sanitizeToppings, sanitizePrice, sanitizeTime } from './toppings.js';

export const BACKUP_APP = 'ramen-junreicho';
// 版 2（1.0.1）：ジャンルの付け直しが複数（配列）に。家系のスープの作り方・非表示にした店を追加。
// 版 3（1.0.2）：記録に訪問時刻・トッピング・価格、「行きたい」店を追加。版 1・2 のファイルも読める
export const BACKUP_VERSION = 3;
const LEVELS = ['', 'low', 'mid', 'high'];
const MAX_PHOTOS = 3;

// 記録1件の形を整える（足りない項目は既定値、知らない項目は捨てる）。おかしければ null
export function sanitizeRecord(r) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) return null;
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
  if (!date) return null;
  const stars = Math.min(5, Math.max(0, Math.round(Number(r.stars) || 0)));
  const level = v => (LEVELS.includes(v) ? v : '');
  return {
    id: r.id.slice(0, 64),
    shopId: str(r.shopId, 64),
    shopName: str(r.shopName, 200),
    pref: Number.isInteger(r.pref) && r.pref >= 1 && r.pref <= 47 ? r.pref : null,
    genre: GENRE_BY_KEY[r.genre] ? r.genre : 'unknown',
    date, stars,
    firmness: level(r.firmness), richness: level(r.richness), oil: level(r.oil),
    menu: str(r.menu, 200), memo: str(r.memo, 4000),
    time: sanitizeTime(r.time), toppings: sanitizeToppings(r.toppings), price: sanitizePrice(r.price),
    photos: Array.isArray(r.photos) ? r.photos.slice(0, MAX_PHOTOS) : [],
    createdAt: Number(r.createdAt) || Date.now(),
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}
export function sanitizeShop(s) {
  if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !s.id.startsWith('my-')) return null;
  const lat = Number(s.lat), lon = Number(s.lon);
  if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null;
  return {
    id: s.id.slice(0, 64), name: String(s.name || '').slice(0, 200) || '（名前なし）', lat, lon,
    genre: GENRE_BY_KEY[s.genre] ? s.genre : 'unknown',
    pref: Number.isInteger(s.pref) && s.pref >= 1 && s.pref <= 47 ? s.pref : null,
    createdAt: Number(s.createdAt) || Date.now(),
  };
}

export const isPhotoDataUrl = p => typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(p);

// 書き出し：写真（Blob）は photoToDataUrl で文字にする
export async function makeBackup({ records, myShops, genreFixes, soupStyles = {}, hiddenShops = {}, wantShops = {} }, photoToDataUrl, now = new Date()) {
  const outRecords = [];
  for (const r of records) outRecords.push({ ...r, photos: await Promise.all((r.photos || []).map(photoToDataUrl)) });
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), records: outRecords, myShops, genreFixes, soupStyles, hiddenShops, wantShops };
}

// 読み込み：形を確かめて { records, myShops, genreFixes, skipped } を返す。違うファイルなら例外
export function parseBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('JSON として読めないファイルです'); }
  if (!j || j.app !== BACKUP_APP) throw new Error('ラーコレ（旧名：らーめん巡礼帖）の書き出しファイルではありません');
  if (j.version > BACKUP_VERSION) throw new Error('新しい版のアプリで書き出したファイルです。アプリを更新してください');
  let skipped = 0, badPhotos = 0;
  const records = [];
  for (const r of Array.isArray(j.records) ? j.records : []) {
    const s = sanitizeRecord(r);
    if (!s) { skipped++; continue; }
    // 写真は JPEG/PNG/WebP の base64 だけ。壊れた写真はその写真だけ外して数える（記録は読み込む）
    const ok = s.photos.filter(isPhotoDataUrl);
    badPhotos += s.photos.length - ok.length;
    s.photos = ok;
    records.push(s);
  }
  const myShops = (Array.isArray(j.myShops) ? j.myShops : []).map(sanitizeShop).filter(Boolean);
  const genreFixes = {};
  if (j.genreFixes && typeof j.genreFixes === 'object') {
    // 版 1 は文字1つ、版 2 は配列
    for (const [id, g] of Object.entries(j.genreFixes)) { const v = normalizeGenres(g); if (v) genreFixes[id.slice(0, 64)] = v; }
  }
  const soupStyles = {};
  if (j.soupStyles && typeof j.soupStyles === 'object') for (const [id, v] of Object.entries(j.soupStyles)) if (normalizeSoup(v)) soupStyles[id.slice(0, 64)] = v;
  const hiddenShops = {};
  if (j.hiddenShops && typeof j.hiddenShops === 'object') {
    for (const [id, h] of Object.entries(j.hiddenShops)) if (h && typeof h === 'object') hiddenShops[id.slice(0, 64)] = { name: String(h.name || '').slice(0, 200), at: Number(h.at) || Date.now() };
  }
  const wantShops = {};
  if (j.wantShops && typeof j.wantShops === 'object') for (const [id, at] of Object.entries(j.wantShops)) wantShops[id.slice(0, 64)] = Number(at) || Date.now();
  return { records, myShops, genreFixes, soupStyles, hiddenShops, wantShops, skipped, badPhotos };
}
