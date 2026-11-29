// リワード広告（見るかは利用者が選び、最後まで見たときだけごほうび）の決まり。画面や AdMob に依存しない部分だけ（tools/test.mjs で確かめる）。
// ごほうびは3つ（2026-11-30 オーナー承認。docs/spec.md 11章）：
//  1. ラーメンおみくじ：「今日の一杯」を1日1回無料。引き直しは広告を見て1回（広告を用意できないときは、その日1回だけ無料で引き直せる）
//  2. 24時間広告なし：広告を見たら24時間、バナーと全画面広告を出さない
//  3. 図鑑のきせかえ：番付のカードと図鑑の色・特別な称号。広告を見て1つずつ開ける（基本の機能は縛らない）
// Web 版は広告を出さないので、ごほうびは広告なしでそのまま渡す（24時間広告なしのボタンは出さない）。

// ---------- 24時間広告なし ----------
export const AD_FREE_MS = 24 * 60 * 60 * 1000;
// 広告なしの期限（ミリ秒の時刻）。最後まで見たときに呼ぶ。期限内に見直したら、そこから24時間に延ばす（足し算はしない）
export const grantAdFree = now => now + AD_FREE_MS;
export const isAdFree = (until, now) => Number.isFinite(until) && now < until && until - now <= AD_FREE_MS;
// 残り時間の文字（設定に出す）。例：「残り 23時間15分」
export function adFreeLeftText(until, now) {
  if (!isAdFree(until, now)) return '';
  const min = Math.ceil((until - now) / 60000);
  const h = Math.floor(min / 60), m = min % 60;
  return `残り ${h ? `${h}時間` : ''}${m}分`;
}

// ---------- ラーメンおみくじ ----------
// 状態：{ day: 'YYYY-MM-DD', draws: その日に引いた回数, credits: 広告を見て得た引き直しの回数, fallbackUsed: 広告なしの引き直しを使ったか }
export const OMIKUJI_RADIUS_KM = 3;
const fresh = day => ({ day, draws: 0, credits: 0, fallbackUsed: false });
export const omikujiToday = (st, day) => (st && st.day === day ? { ...fresh(day), ...st } : fresh(day));
// いま引けるか。'free'（今日の1回目）・'credit'（広告を見た分）・'none'（広告を見れば引き直せる）
export function omikujiChance(st, day) {
  const s = omikujiToday(st, day);
  if (s.draws === 0) return 'free';
  if (s.credits > 0) return 'credit';
  return 'none';
}
// 1回引いたあとの状態
export function useOmikuji(st, day) {
  const s = omikujiToday(st, day);
  const kind = omikujiChance(s, day);
  if (kind === 'none') return null;
  return { ...s, draws: s.draws + 1, credits: kind === 'credit' ? s.credits - 1 : s.credits };
}
// 広告を最後まで見た：引き直しを1回足す
export const rewardOmikuji = (st, day) => { const s = omikujiToday(st, day); return { ...s, credits: s.credits + 1 }; };
// 広告を用意できなかった：その日1回だけ、無料で引き直しを足す。もう使っていたら null
export function fallbackOmikuji(st, day) {
  const s = omikujiToday(st, day);
  if (s.fallbackUsed) return null;
  return { ...s, credits: s.credits + 1, fallbackUsed: true };
}
// 引く店の候補：まだ行っていない店（非表示・名前なしは除く）。絞り込み中のジャンルがあればそのジャンルの店だけ。
// 近い順に、半径3km 以内（少なければ近い30店）から選ぶ。distance(shop) は km。rand は 0〜1
export function pickOmikuji(shops, { genres = [], visits = {}, distance, exclude = null, rand = Math.random } = {}) {
  const want = genres.filter(g => g !== 'unknown');
  const pool = shops.filter(s => !s.hidden && !s.noname && !visits[s.id] && s.id !== exclude
    && (!genres.length || (s.genres || [s.genre]).some(g => genres.includes(g)) || (!want.length && genres.includes('unknown'))));
  if (!pool.length) return null;
  const withKm = pool.map(s => ({ s, km: distance(s) })).sort((a, b) => a.km - b.km);
  const near = withKm.filter(x => x.km <= OMIKUJI_RADIUS_KM);
  const cand = near.length >= 5 ? near : withKm.slice(0, 30);
  return cand[Math.floor(rand() * cand.length) % cand.length].s;
}
// おみくじのひとこと（当社オリジナル）
export const OMIKUJI_LUCK = ['大吉', '中吉', '小吉', '吉', '末吉'];

// ---------- 図鑑のきせかえ ----------
// key：CSS の class（.skin-<key>）。title：番付のカードに出す特別な称号。基本（default）は最初から使える
export const SKINS = [
  { key: 'default', label: '朱（いつもの）', title: '' },
  { key: 'kin', label: '金の番付', title: '黄金の箸' },
  { key: 'ai', label: '藍染め', title: '藍の暖簾' },
  { key: 'matcha', label: '抹茶', title: '一服の極み' },
  { key: 'sakura', label: '桜', title: '花見の一杯' },
  { key: 'sumi', label: '墨', title: '黒の求道者' },
  { key: 'yuzu', label: '柚子', title: '香りの通' },
];
export const SKIN_BY_KEY = Object.fromEntries(SKINS.map(s => [s.key, s]));
// 状態：{ unlocked: ['kin', ...], selected: 'kin' }
export const normalizeSkins = st => {
  const unlocked = [...new Set((st && Array.isArray(st.unlocked) ? st.unlocked : []).filter(k => SKIN_BY_KEY[k] && k !== 'default'))];
  const sel = st && st.selected;
  return { unlocked, selected: sel === 'default' || unlocked.includes(sel) ? sel : 'default' };
};
export const skinUnlocked = (st, key) => key === 'default' || normalizeSkins(st).unlocked.includes(key);
// 広告を最後まで見た：その1つを開けて、すぐ使う
export const unlockSkin = (st, key) => { const s = normalizeSkins(st); if (!SKIN_BY_KEY[key] || key === 'default') return s; return { unlocked: [...new Set([...s.unlocked, key])], selected: key }; };
export const selectSkin = (st, key) => { const s = normalizeSkins(st); return skinUnlocked(s, key) ? { ...s, selected: key } : s; };
