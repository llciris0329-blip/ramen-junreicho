// リワード広告（見るかは利用者が選び、最後まで見たときだけごほうび）の決まり。画面や AdMob に依存しない部分だけ（tools/test.mjs で確かめる）。
// ごほうびは3つ（2026-11-30 オーナー承認。docs/spec.md 11章）：
//  1. ラーメンおみくじ：「今日の一杯」を1日1回無料。引き直しは広告を見て1回（広告を用意できないときは、その日1回だけ無料で引き直せる）
//  2. 24時間広告なし：広告を見たら24時間、バナーと全画面広告を出さない
//  3. きせかえ（1.0.9 から）：アプリの色・地図のピン・記録の枠・番付・称号・おみくじの絵柄の6カテゴリ、約30種。広告1回で選んだ1つを30日使える（基本の機能は縛らない）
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

// ---------- きせかえ（1.0.9 から：カテゴリごと・30日） ----------
// リワード広告1回で、選んだ1つが30日使える（使っている間にもう一度見ると、さらに30日のばす）。期限が切れたら自動で元に戻る。
// 1.0.6〜1.0.8 で開けた番付の6種（kin・ai・matcha・sakura・sumi・yuzu）は、開けた人はずっと使える（perm）。
// カテゴリごとに1つずつ同時に使える。どれも当社で作った色・形（他アプリ・実在の神社・キャラクターの画像や絵文字は使わない）
export const SKIN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
export const SKIN_CATEGORIES = [
  { key: 'theme', label: 'アプリの色', note: '上の帯・ボタン・選んだタブの色' },
  { key: 'pin', label: '地図のピン', note: '選んだ店のピンの形' },
  { key: 'frame', label: '記録の枠', note: '記録一覧の写真の枠' },
  { key: 'rank', label: '番付・図鑑', note: '番付のカードの色と図鑑の杯数の色' },
  { key: 'title', label: '称号', note: '番付のカードに付く称号' },
  { key: 'omikuji', label: 'おみくじの絵柄', note: 'おみくじの画面のくじ箱' },
];
// title：番付のカードに出す称号（rank のものは 1.0.6 からの称号。title カテゴリを選んでいればそちらを出す）
export const SKINS = [
  { key: 'default', cat: 'rank', label: '朱（いつもの）', title: '' },
  { key: 'kin', cat: 'rank', label: '金の番付', title: '黄金の箸' },
  { key: 'ai', cat: 'rank', label: '藍染め', title: '藍の暖簾' },
  { key: 'matcha', cat: 'rank', label: '抹茶', title: '一服の極み' },
  { key: 'sakura', cat: 'rank', label: '桜', title: '花見の一杯' },
  { key: 'sumi', cat: 'rank', label: '墨', title: '黒の求道者' },
  { key: 'yuzu', cat: 'rank', label: '柚子', title: '香りの通' },
  { key: 'theme-ai', cat: 'theme', label: '藍' },
  { key: 'theme-matcha', cat: 'theme', label: '抹茶' },
  { key: 'theme-sumi', cat: 'theme', label: '墨' },
  { key: 'theme-budo', cat: 'theme', label: '葡萄' },
  { key: 'theme-kobai', cat: 'theme', label: '紅梅' },
  { key: 'theme-kincha', cat: 'theme', label: '金茶' },
  { key: 'pin-fuda', cat: 'pin', label: '木札' },
  { key: 'pin-chochin', cat: 'pin', label: '提灯' },
  { key: 'pin-hata', cat: 'pin', label: 'のぼり旗' },
  { key: 'pin-donburi', cat: 'pin', label: 'どんぶり' },
  { key: 'pin-hoshi', cat: 'pin', label: '星' },
  { key: 'frame-kin', cat: 'frame', label: '金縁' },
  { key: 'frame-shu', cat: 'frame', label: '朱の二重線' },
  { key: 'frame-take', cat: 'frame', label: '竹' },
  { key: 'frame-ten', cat: 'frame', label: '点線' },
  { key: 'frame-sumi', cat: 'frame', label: '墨の太枠' },
  { key: 'title-tabibito', cat: 'title', label: '称号「麺の旅人」', title: '麺の旅人' },
  { key: 'title-tsu', cat: 'title', label: '称号「スープの通」', title: 'スープの通' },
  { key: 'title-yatai', cat: 'title', label: '称号「屋台の灯」', title: '屋台の灯' },
  { key: 'title-nyukon', cat: 'title', label: '称号「一杯入魂」', title: '一杯入魂' },
  { key: 'title-kaedama', cat: 'title', label: '称号「替え玉名人」', title: '替え玉名人' },
  { key: 'art-kin', cat: 'omikuji', label: '金の箱' },
  { key: 'art-ai', cat: 'omikuji', label: '藍の箱' },
  { key: 'art-shiraki', cat: 'omikuji', label: '白木の箱' },
  { key: 'art-sumi', cat: 'omikuji', label: '墨の箱' },
];
export const SKIN_BY_KEY = Object.fromEntries(SKINS.map(s => [s.key, s]));
export const LEGACY_SKINS = ['kin', 'ai', 'matcha', 'sakura', 'sumi', 'yuzu']; // 1.0.6〜1.0.8 の「ずっと使える」番付
export const skinsOf = cat => SKINS.filter(s => s.cat === cat && s.key !== 'default');
// 状態（v2）：{ v: 2, owned: { key: { perm: true } | { until: ミリ秒, total: もらった日数の合計（ミリ秒） } }, selected: { theme: key, pin: key, ... } }
// 残りは「もらった分の合計」を超えない（端末の日付を戻しても増えない。24時間広告なしと同じ考え方。QA 12回目 低-2）
// 古い形（v1：{ unlocked: [...], selected: 'kin' }）も読む。開けていた番付はずっと使える（perm）
export function normalizeSkins(st) {
  const out = { v: 2, owned: {}, selected: {} };
  if (st && Array.isArray(st.unlocked)) {
    for (const k of st.unlocked) if (LEGACY_SKINS.includes(k)) out.owned[k] = { perm: true };
    if (typeof st.selected === 'string' && out.owned[st.selected]) out.selected.rank = st.selected;
    return out;
  }
  if (st && st.owned && typeof st.owned === 'object') {
    for (const [k, v] of Object.entries(st.owned)) {
      if (!SKIN_BY_KEY[k] || k === 'default' || !v) continue;
      if (v.perm === true && LEGACY_SKINS.includes(k)) out.owned[k] = { perm: true }; // ずっと使えるのは古い6種だけ
      else if (Number.isFinite(v.until)) out.owned[k] = { until: v.until, total: Number.isFinite(v.total) && v.total > 0 ? v.total : SKIN_DAYS * DAY_MS };
    }
  }
  if (st && st.selected && typeof st.selected === 'object') {
    for (const c of SKIN_CATEGORIES) { const k = st.selected[c.key]; if (SKIN_BY_KEY[k] && SKIN_BY_KEY[k].cat === c.key) out.selected[c.key] = k; }
  }
  return out;
}
// 使えるか（ずっと使える／期限内）
// 期限：残りが「もらった分の合計」より長ければ、合計までに縮める
const untilOf = (o, now) => Math.min(o.until, now + o.total);
export function skinActive(st, key, now) {
  if (key === 'default') return true;
  const o = normalizeSkins(st).owned[key];
  return !!o && (o.perm || now < untilOf(o, now));
}
// 残りの日数（ずっと使えるものは Infinity、使えないものは 0）
export function skinDaysLeft(st, key, now) {
  const o = normalizeSkins(st).owned[key];
  if (!o) return 0;
  if (o.perm) return Infinity;
  const until = untilOf(o, now);
  return now < until ? Math.ceil((until - now) / DAY_MS) : 0;
}
// いま使っているもの（カテゴリ → key。選んでいない・期限が切れたものは 'default'＝元の見た目）
export function effectiveSkins(st, now) {
  const s = normalizeSkins(st);
  const out = {};
  for (const c of SKIN_CATEGORIES) { const k = s.selected[c.key]; out[c.key] = k && skinActive(s, k, now) ? k : 'default'; }
  return out;
}
// 広告を最後まで見た：その1つを30日使えるようにして、すぐ使う。期限内なら残りに30日足す。ずっと使えるものはそのまま
export function grantSkin(st, key, now) {
  const s = normalizeSkins(st);
  const sk = SKIN_BY_KEY[key];
  if (!sk || key === 'default') return s;
  const o = s.owned[key];
  if (!(o && o.perm)) {
    const base = o && Number.isFinite(o.until) ? Math.max(now, untilOf(o, now)) : now;
    s.owned[key] = { until: base + SKIN_DAYS * DAY_MS, total: (o && o.total ? o.total : 0) + SKIN_DAYS * DAY_MS };
  }
  s.selected[sk.cat] = key;
  return s;
}
// 選ぶ（使えるものだけ。'default' はそのカテゴリを元に戻す）
export function selectSkin(st, cat, key, now) {
  const s = normalizeSkins(st);
  if (key === 'default') { delete s.selected[cat]; return s; }
  const sk = SKIN_BY_KEY[key];
  if (sk && sk.cat === cat && skinActive(s, key, now)) s.selected[cat] = key;
  return s;
}
// 番付のカードに出す称号：称号のカテゴリを選んでいればそれ、なければ番付のきせかえの称号
export function skinTitle(eff) {
  if (eff.title !== 'default') return SKIN_BY_KEY[eff.title].title;
  return (SKIN_BY_KEY[eff.rank] || {}).title || '';
}
