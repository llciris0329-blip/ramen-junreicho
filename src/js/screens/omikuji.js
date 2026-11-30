// ラーメンおみくじ（今日の一杯）：下のタブ「おみくじ」の画面。1日1回無料、引き直しはリワード広告（spec.md 11章・14章）
import { distanceKm } from '../geo.js';
import { state } from '../state.js';
import { esc, icon, toast } from '../ui.js';
import { genreLabel } from '../genres.js';
import { omikujiChance, useOmikuji, rewardOmikuji, fallbackOmikuji, pickOmikuji, OMIKUJI_LUCK } from '../rewards.js';
import { watchReward, currentSkins } from '../reward-ui.js';

let ctx = null; // app.js から受け取る関数・値（currentTab・mapView・openShopCard・origin・showTab・locate・isNative）
export function initOmikuji(c) { ctx = c; }
// ---------- ラーメンおみくじ（今日の一杯） ----------
// 近くのまだ行っていない店から1軒。1日1回は無料、引き直しは広告を見て1回（rewards.js）
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const readOmikuji = () => { try { return JSON.parse(localStorage.getItem('rj.omikuji')); } catch { return null; } };
const writeOmikuji = v => { try { localStorage.setItem('rj.omikuji', JSON.stringify(v)); } catch { /* 保存できない */ } };
let lastOmikujiId = null;
const pickOptions = () => ({ genres: state.filter.genres, visits: state.summary.shopVisits, distance: s => distanceKm(ctx.origin(), s), exclude: lastOmikujiId });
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
  const shop = pickOmikuji(state.shops, pickOptions());
  if (!shop) { toast('近くに、まだ行っていない店が見つかりませんでした'); if (ctx.currentTab() === 'omikuji') renderOmikuji(); return; }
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

// ---------- おみくじの画面（タブ） ----------
// 神社のくじ箱の絵（当社で描いたもの。朱と生成り）
const BOX_ART = art => `<svg class="omikuji-art art-${art}" viewBox="0 0 160 170" aria-hidden="true">
  <rect x="74" y="8" width="12" height="52" rx="3" class="stick" />
  <rect x="74" y="8" width="12" height="16" rx="3" class="stick-tip" />
  <path d="M40 58 56 42h48l16 16v86l-16 16H56l-16-16z" class="box" />
  <path d="M40 58h80" class="edge" />
  <rect x="48" y="86" width="64" height="40" rx="4" class="label" />
  <text x="80" y="113" text-anchor="middle" class="label-text">御籤</text>
</svg>`;
export function renderOmikuji() {
  const root = document.getElementById('omikuji');
  if (!root) return;
  const day = todayKey();
  const chance = omikujiChance(readOmikuji(), day);
  const genres = state.filter.genres.filter(g => g !== 'unknown');
  const hasShops = state.shops.length > 0;
  const candidate = hasShops ? pickOmikuji(state.shops, { ...pickOptions(), exclude: null, rand: () => 0 }) : null;
  const notes = [];
  if (!state.me) notes.push(`<div class="notice">${icon('map-pin')}<div><b>現在地を使っていません</b><br>いま地図で見ている場所の近くから選びます。<button type="button" class="btn btn-text" data-omikuji="locate">現在地を使う</button></div></div>`);
  if (hasShops && !candidate) notes.push(`<div class="notice">${icon('info')}<div><b>近くに、まだ行っていない店がありません</b><br>${genres.length ? 'ジャンルの絞り込みを外すか、' : ''}地図で別の場所に動かしてから引いてください。</div></div>`);
  const free = chance === 'free' || chance === 'credit';
  root.innerHTML = `<section class="omikuji-card">
      ${BOX_ART(currentSkins().omikuji)}
      <h2>今日の一杯を占う</h2>
      <p>近くの<b>まだ行っていない店</b>から、今日の一杯を1軒選びます。${genres.length ? `いま絞り込んでいるジャンル（${esc(genres.map(genreLabel).join('・'))}）の店から選びます。` : ''}</p>
      <ul class="omikuji-rules">
        <li>${icon('check', 's18')}1日1回は無料</li>
        <li>${icon('check', 's18')}引き直しは、短い広告を見て1回${ctx.isNative ? '' : '（Web 版は広告なし）'}</li>
        <li>${icon('check', 's18')}引いた店は地図に出ます</li>
      </ul>
      <p class="omikuji-state" data-omikuji-state>${chance === 'free' ? '今日の無料のおみくじが残っています' : chance === 'credit' ? '引き直しが1回できます' : '今日の無料のおみくじは引きました'}</p>
      <button type="button" class="btn btn-primary btn-block btn-tall" id="omikuji-draw" data-action="omikuji" ${hasShops && !candidate ? 'disabled' : ''}>${icon('omikuji')}${free ? 'おみくじを引く' : (ctx.isNative ? '広告を見て引く' : 'もう一度引く')}</button>
    </section>
    ${notes.join('')}`;
  const loc = root.querySelector('[data-omikuji="locate"]');
  if (loc) loc.addEventListener('click', async () => { if (await ctx.locate()) renderOmikuji(); });
}
