// ラーメンおみくじ（今日の一杯）：地図の丸ボタン。1日1回無料、引き直しはリワード広告（spec.md 11章）
import { distanceKm } from '../geo.js';
import { state } from '../state.js';
import { toast } from '../ui.js';
import { omikujiChance, useOmikuji, rewardOmikuji, fallbackOmikuji, pickOmikuji, OMIKUJI_LUCK } from '../rewards.js';
import { watchReward } from '../reward-ui.js';

let ctx = null; // app.js から受け取る関数（currentTab・mapView・openShopCard・origin・showTab）
export function initOmikuji(c) { ctx = c; }
// ---------- ラーメンおみくじ（今日の一杯） ----------
// 近くのまだ行っていない店から1軒。1日1回は無料、引き直しは広告を見て1回（rewards.js）
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const readOmikuji = () => { try { return JSON.parse(localStorage.getItem('rj.omikuji')); } catch { return null; } };
const writeOmikuji = v => { try { localStorage.setItem('rj.omikuji', JSON.stringify(v)); } catch { /* 保存できない */ } };
let lastOmikujiId = null;
export async function openOmikuji() {
  const day = todayKey();
  let st = readOmikuji(), note = '';
  if (omikujiChance(st, day) === 'none') {
    const r = await watchReward({ title: 'おみくじを引き直す', gift: '「今日の一杯」をもう1回引けます。', ok: '広告を見て引き直す' });
    if (r !== 'rewarded' && r !== 'unavailable') return; // やめた・途中で閉じた・ほかの広告の途中
    if (r === 'unavailable') {
      const fb = fallbackOmikuji(st, day);
      if (!fb) { toast('今は広告を用意できません。また明日引いてください'); return; }
      note = '今は広告を用意できないので、今日は1回だけ無料で引き直しました。';
      st = fb;
    } else st = rewardOmikuji(st, day);
    writeOmikuji(st);
  }
  const shop = pickOmikuji(state.shops, { genres: state.filter.genres, visits: state.summary.shopVisits, distance: s => distanceKm(ctx.origin(), s), exclude: lastOmikujiId });
  if (!shop) { toast('近くに、まだ行っていない店が見つかりませんでした'); return; }
  writeOmikuji(useOmikuji(st, day));
  lastOmikujiId = shop.id;
  const luck = OMIKUJI_LUCK[Math.floor(Math.random() * OMIKUJI_LUCK.length)];
  if (ctx.currentTab() !== 'map') ctx.showTab('map');
  if (ctx.mapView()) ctx.mapView().flyTo(shop, Math.max(15, ctx.mapView().map.getZoom()));
  ctx.openShopCard(shop.id);
  toast(`${note}おみくじ ${luck}：今日の一杯は「${shop.name}」`, note ? 5000 : 4000);
}

// この店カードがおみくじで出した店か（カードの中に「別の店を引く」を出す）
export const isOmikujiShop = id => id === lastOmikujiId;
