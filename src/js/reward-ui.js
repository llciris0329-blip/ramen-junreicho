// リワード広告の画面側（決まりは rewards.js）。どれも「利用者がボタンを押して選んだとき」だけ広告を出す。
// 流れ：何がもらえるかを見せる確認 →「広告を見る」→ 最後まで見たら（onRewarded）ごほうび。
// 途中で閉じたらごほうびなし。用意できないときは「今は広告を用意できません」と知らせる（おみくじは1日1回だけ無料で引き直せる）。
// Web 版は広告を出さないので、確認のあとごほうびをそのまま渡す（24時間広告なしのボタンは出さない。もともと広告が無いため）。
import { grantAdFree, isAdFree, adFreeLeftText, normalizeSkins, grantSkin, selectSkin, effectiveSkins, SKIN_DAYS, SKIN_BY_KEY, skinActive } from './rewards.js';
import { openDialog, esc, toast } from './ui.js';

let ctx = null; // { native, updateBanner, onSkinChange }
export function initRewards(c) { ctx = c; }

const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない */ } };

// ---------- 広告を見る ----------
// 戻り値：'rewarded'（ごほうびを渡してよい）／'cancel'（見ないを選んだ）／'dismissed'（途中で閉じた）／'unavailable'／'busy'（ほかの広告の途中）
// 確認の画面で「広告を見る」を押したら、その画面のまま「広告を読み込んでいます…」を出してボタンを押せなくし、
// 広告が終わる（または読み込めない・時間切れ）まで閉じさせない。実行中は新しく始めない（native.js にも全画面の広告の共通の鍵がある）
let running = false;
export const rewardRunning = () => running;
export async function watchReward({ title, gift, ok = '広告を見る' }) {
  if (running) return 'busy';
  running = true;
  try {
    const web = !ctx.native;
    let loading = false;
    const message = web ? `${gift}（Web 版は広告なしでそのまま使えます）` : `短い広告を最後まで見ると、${gift}`;
    const r = await openDialog({
      title,
      html: `<p>${esc(message)}</p><p class="reward-loading" role="status" aria-live="polite" hidden><span class="spinner" aria-hidden="true"></span>広告を読み込んでいます…</p>
        <div class="btn-row"><button type="button" class="btn btn-outline" data-rw="cancel">やめる</button><button type="button" class="btn btn-primary" data-rw="ok">${esc(web ? 'もらう' : ok)}</button></div>`,
      canClose: () => !loading,
      onMount: (root, finish) => {
        root.addEventListener('click', async e => {
          const b = e.target.closest('[data-rw]');
          if (!b || loading) return;
          if (b.dataset.rw === 'cancel') return finish('cancel');
          if (web) return finish('rewarded');
          loading = true;
          root.querySelectorAll('[data-rw]').forEach(x => { x.disabled = true; });
          root.querySelector('.reward-loading').hidden = false;
          let res = 'unavailable';
          try { res = await ctx.native.showRewarded(); } catch { res = 'unavailable'; }
          loading = false;
          finish(res);
        });
      },
    });
    const res = r === undefined ? 'cancel' : r;
    if (res === 'dismissed') toast('広告を最後まで見ると、ごほうびがもらえます');
    if (res === 'busy') toast('ほかの広告の途中です。終わってからもう一度お試しください');
    return res;
  } finally { running = false; }
}

// ---------- 24時間広告なし ----------
export const adFreeUntil = () => Number(read('rj.adFreeUntil', 0)) || 0;
export const adFreeNow = (now = Date.now()) => isAdFree(adFreeUntil(), now);
export const adFreeLeft = (now = Date.now()) => adFreeLeftText(adFreeUntil(), now);
export async function offerAdFree() {
  if (!ctx.native) return false;
  if (adFreeNow()) { toast(`広告なしの時間です（${adFreeLeft()}）`); return false; }
  const r = await watchReward({ title: '広告を24時間消す', gift: 'これから24時間、画面の上のバナーと記録の保存後の全画面広告が出なくなります。' });
  if (r === 'unavailable') toast('今は広告を用意できません。時間をおいて試してください');
  if (r !== 'rewarded') return false;
  write('rj.adFreeUntil', grantAdFree(Date.now()));
  ctx.updateBanner();
  toast('24時間、広告を消しました');
  return true;
}

// ---------- きせかえ（カテゴリごと・30日） ----------
export const skinState = () => normalizeSkins(read('rj.skins', null));
export const currentSkins = (now = Date.now()) => effectiveSkins(skinState(), now);
// 見た目に反映する（html の class：アプリの色・記録の枠。番付・称号・おみくじの絵柄は描くときに、地図のピンは onSkinChange で）
export function applySkins() {
  const eff = currentSkins();
  const html = document.documentElement;
  for (const c of [...html.classList]) if (/^(theme|frame)-/.test(c)) html.classList.remove(c);
  if (eff.theme !== 'default') html.classList.add(eff.theme);
  if (eff.frame !== 'default') html.classList.add(eff.frame);
  return eff;
}
function changed() { write('rj.skins', skinState()); applySkins(); ctx.onSkinChange(); }
export function chooseSkin(cat, key) { write('rj.skins', selectSkin(skinState(), cat, key, Date.now())); changed(); }
// 「」で囲んだ名前（称号はもともと「」付きなので、そのまま）
const quoted = label => (label.includes('「') ? label : `「${label}」`);
export async function offerSkin(skin) {
  const active = skinActive(skinState(), skin.key, Date.now());
  const r = await watchReward({ title: `きせかえ${quoted(skin.label)}`, gift: active ? `${quoted(skin.label)}をさらに${SKIN_DAYS}日使えます。` : `${quoted(skin.label)}を${SKIN_DAYS}日間使えます（期限が来たら元の見た目に戻ります。記録などのデータは変わりません）。`, ok: '広告を見て使う' });
  if (r === 'unavailable') toast('今は広告を用意できません。時間をおいて試してください');
  if (r !== 'rewarded') return false;
  write('rj.skins', grantSkin(skinState(), skin.key, Date.now()));
  changed();
  toast(active ? `${quoted(skin.label)}を${SKIN_DAYS}日のばしました` : `${quoted(skin.label)}を${SKIN_DAYS}日使えます`, 2500, { top: true });
  return true;
}
export const skinLabel = key => (SKIN_BY_KEY[key] || {}).label || '';
