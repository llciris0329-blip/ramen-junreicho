// リワード広告の画面側（決まりは rewards.js）。どれも「利用者がボタンを押して選んだとき」だけ広告を出す。
// 流れ：何がもらえるかを見せる確認 →「広告を見る」→ 最後まで見たら（onRewarded）ごほうび。
// 途中で閉じたらごほうびなし。用意できないときは「今は広告を用意できません」と知らせる（おみくじは1日1回だけ無料で引き直せる）。
// Web 版は広告を出さないので、確認のあとごほうびをそのまま渡す（24時間広告なしのボタンは出さない。もともと広告が無いため）。
import { grantAdFree, isAdFree, adFreeLeftText, normalizeSkins, unlockSkin, selectSkin } from './rewards.js';
import { confirmDialog, toast } from './ui.js';

let ctx = null; // { native, updateBanner, onSkinChange }
export function initRewards(c) { ctx = c; }

const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない */ } };

// ---------- 広告を見る ----------
// 戻り値：'rewarded'（ごほうびを渡してよい）／'cancel'（見ないを選んだ）／'dismissed'（途中で閉じた）／'unavailable'
export async function watchReward({ title, gift, ok = '広告を見る' }) {
  const web = !ctx.native;
  const yes = await confirmDialog({ title, message: web ? `${gift}（Web 版は広告なしでそのまま使えます）` : `短い広告を最後まで見ると、${gift}`, ok: web ? 'もらう' : ok, cancel: 'やめる' });
  if (!yes) return 'cancel';
  if (web) return 'rewarded';
  const r = await ctx.native.showRewarded();
  if (r === 'dismissed') toast('広告を最後まで見ると、ごほうびがもらえます');
  return r;
}

// ---------- 24時間広告なし ----------
export const adFreeUntil = () => Number(read('rj.adFreeUntil', 0)) || 0;
export const adFreeNow = (now = Date.now()) => isAdFree(adFreeUntil(), now);
export const adFreeLeft = (now = Date.now()) => adFreeLeftText(adFreeUntil(), now);
export async function offerAdFree() {
  if (!ctx.native) return false;
  if (adFreeNow()) { toast(`広告なしの時間です（${adFreeLeft()}）`); return false; }
  const r = await watchReward({ title: '広告を24時間消す', gift: 'これから24時間、上のバナーと記録の保存後の全画面広告が出なくなります。' });
  if (r === 'unavailable') toast('今は広告を用意できません。時間をおいて試してください');
  if (r !== 'rewarded') return false;
  write('rj.adFreeUntil', grantAdFree(Date.now()));
  ctx.updateBanner();
  toast('24時間、広告を消しました');
  return true;
}

// ---------- 図鑑のきせかえ ----------
export const skinState = () => normalizeSkins(read('rj.skins', null));
export function chooseSkin(key) { write('rj.skins', selectSkin(skinState(), key)); ctx.onSkinChange(); }
export async function offerSkin(skin) {
  const r = await watchReward({ title: `きせかえ「${skin.label}」`, gift: `図鑑の番付と色が「${skin.label}」になり、称号「${skin.title}」が付きます。いつでも元に戻せます。`, ok: '広告を見て開ける' });
  if (r === 'unavailable') toast('今は広告を用意できません。時間をおいて試してください');
  if (r !== 'rewarded') return false;
  write('rj.skins', unlockSkin(skinState(), skin.key));
  ctx.onSkinChange();
  toast(`「${skin.label}」を開けました`);
  return true;
}
