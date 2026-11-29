// 上に重ねるページ：店の詳細・記録の詳細・記録の入力・店選び・店の追加・設定（docs/design-v2.md 3-3〜3-10）
import { GENRES, genreLabel } from './genres.js';
import { PREFECTURES, prefFullName } from './prefectures.js';
import { distanceKm, formatDistance } from './geo.js';
import { sortByDistance, searchByName } from './filter.js';
import { onRecordSaved, markInterstitialShown, initialInterstitialState, interstitialAllowedNow, INTERSTITIAL_EVERY } from './ads-policy.js';
import { makeBackup, parseBackup, sanitizeShop } from './backup.js';
import { SOUP_STYLES, normalizeGenres, normalizeSoup } from './shopdata.js';
import { TOPPINGS, sanitizePrice } from './toppings.js';
import { readExifDateTime } from './exif.js';
import { resizePhoto, blobToDataUrl, dataUrlToBlob } from './photos.js';
import { state, reloadUserData, rebuildShops } from './state.js';
import { esc, icon, toast, genreChip, shopGenreChips, genreDot, starsHtml, openDialog, openSheet, confirmDialog, photoUrl, dialogOpen, busy, dateLong, dateShort } from './ui.js';
import * as db from './db.js';

const APP_VERSION = '1.0.3';
const CONTACT = 'llciris0329@gmail.com';
let ctx = null; // app.js から受け取る関数（refreshShops・showTab など）
export function init(c) { ctx = c; }

// ---------- ページの積み重ね ----------
const stack = [];
export const topPageType = () => (stack.length ? stack[stack.length - 1].type : null);

// close：'back'（←）｜'x'（×）。action：上の帯の右に置く HTML
function openPage(type, title, { close = 'back', action = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'page';
  el.dataset.page = type;
  el.innerHTML = `<header class="page-bar"><button type="button" class="icon-btn" data-page-back aria-label="${close === 'x' ? '閉じる' : '戻る'}">${icon(close === 'x' ? 'x' : 'arrow-left')}</button>
    <h1 class="page-title">${esc(title)}</h1>${action}</header>
    <div class="page-scroll"><div class="page-body"></div></div>`;
  const page = { type, el, body: el.querySelector('.page-body'), beforeClose: null, cleanup: null };
  el.querySelector('[data-page-back]').addEventListener('click', () => closePage(page));
  document.getElementById('pages').appendChild(el);
  stack.push(page);
  ctx.updateBanner();
  return page;
}
async function closePage(page, { force = false } = {}) {
  if (!force && page.beforeClose && !(await page.beforeClose())) return false;
  const i = stack.indexOf(page);
  if (i < 0) return false;
  stack.splice(i, 1);
  if (page.cleanup) page.cleanup();
  page.el.remove();
  ctx.updateBanner();
  return true;
}
// Android の戻るボタン用。閉じるページがあれば true
export function closeTopPage() {
  const top = stack[stack.length - 1];
  if (!top) return false;
  closePage(top);
  return true;
}
export function closeAllPages() { while (stack.length) closePage(stack[stack.length - 1], { force: true }); }
const refreshOpenPages = () => { for (const p of stack) if (p.refresh) p.refresh(); };

const newId = prefix => `${prefix}${(crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`)}`;
const pad = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const row = (ic, k, v, { attrs = '', chev = false, cls = '' } = {}) => `<${attrs ? 'button type="button"' : 'div'} class="row ${cls}" ${attrs}>${icon(ic)}${k ? `<span class="k">${esc(k)}</span>` : ''}<span class="v">${v}</span>${chev ? icon('chevron-right', 'chev') : ''}</${attrs ? 'button' : 'div'}>`;

// ---------- 店 ----------
export function openShop(id) {
  if (!state.shopById.get(id)) return;
  const page = openPage('shop', 'お店の詳細');
  const render = () => {
    const s = state.shopById.get(id);
    if (!s) { closePage(page, { force: true }); return; }
    const mine = state.records.filter(r => r.shopId === id);
    const km = distanceKm(ctx.currentPos(), s);
    page.body.innerHTML = `${ctx.shopCardHtml(s, { sheet: false })}
      <div class="sheet-actions" style="grid-template-columns:1.5fr 1fr">
        <button type="button" class="btn btn-primary" data-act="record">${icon('plus')}記録する</button>
        <button type="button" class="btn btn-outline" data-act="route">${icon('navigation')}ルート</button></div>
      <section class="section"><h2>このお店の記録<small>${mine.length}杯</small></h2>
        ${mine.length ? `<div class="photo-strip">${mine.map(r => `<button type="button" data-action="record-detail" data-id="${esc(r.id)}" aria-label="${esc(dateShort(r.date))}の記録">${r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="">` : icon('soup')}</button>`).join('')}</div>`
          : `<div class="card empty" style="padding:16px"><p>まだ記録がありません</p><button type="button" class="btn btn-outline" data-act="record">この店の一杯を記録する</button></div>`}</section>
      <section class="section"><h2>お店の情報</h2><div class="rows">
        ${row('clock', '営業時間', s.hours ? `${ctx.openLine(s, { statusOnly: true })}<br><span class="sub">${esc(s.hours)}</span>` : '<span class="muted">営業時間不明</span>')}
        ${s.web ? `<a class="row" href="${esc(s.web)}" data-external>${icon('globe')}<span class="k">Webサイト</span><span class="v">${esc(s.web.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</span>${icon('chevron-right', 'chev')}</a>` : ''}
        ${row('map-pin', '場所', esc([prefFullName(s.pref), `ここから${formatDistance(km)}`].filter(Boolean).join('・')))}
        ${row('soup', 'ジャンル', `${esc((s.genres || [s.genre]).map(genreLabel).join('・'))}${!s.fixed && !s.mine ? '<span class="sub">（目安）</span>' : ''}`, { attrs: 'data-act="genre" aria-label="ジャンルを直す"', chev: true })}
        ${(s.genres || []).includes('iekei') ? `<div class="row" style="flex-wrap:wrap">${icon('flame')}<span class="k">スープ</span><span class="sub">家系の作り方（自分で付ける）</span>
          <div class="seg" role="group" aria-label="スープの作り方" style="width:100%">${Object.entries(SOUP_STYLES).map(([k, l]) => `<button type="button" data-soup="${k}" aria-pressed="${s.soup === k}">${esc(l)}</button>`).join('')}</div></div>` : ''}
        ${row('bookmark', '行きたい', s.want ? '<b style="color:var(--brand-text)">行きたいリストに入っています</b>' : '<span class="muted">入っていません</span>', { attrs: `data-action="toggle-want" data-id="${esc(id)}"`, chev: true })}
      </div></section>
      <section class="section"><h2>そのほか</h2><div class="rows">
        ${s.mine ? '' : row('eye-off', '', s.hidden ? 'この店を表示に戻す' : 'この店を非表示にする（閉店など）', { attrs: s.hidden ? `data-act="unhide"` : `data-action="hide-shop" data-id="${esc(id)}"`, chev: true })}
        ${s.mine ? '' : row('circle-help', '', 'この店の情報が違うとき（OSM で直す方法）', { attrs: 'data-act="osm"', chev: true })}
        ${s.mine ? row('trash-2', '', '自分で追加した店を削除する', { attrs: 'data-act="delete-shop"', chev: true, cls: 'danger' }) : ''}
      </div>
      <p class="sub" style="margin-top:12px">データ：© OpenStreetMap contributors（ODbL）。ジャンルは店名などから付けた目安です。</p></section>`;
  };
  page.body.addEventListener('click', async e => {
    const soupBtn = e.target.closest('[data-soup]');
    if (soupBtn) { await setSoup(id, soupBtn.dataset.soup); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const s = state.shopById.get(id);
    if (act.dataset.act === 'record') openRecordEdit({ shopId: id });
    if (act.dataset.act === 'route') ctx.openRoute(s);
    if (act.dataset.act === 'genre') await fixGenre(s);
    if (act.dataset.act === 'osm') osmHelp(s);
    if (act.dataset.act === 'unhide') await unhideShop(id);
    if (act.dataset.act === 'delete-shop') await busy(act, async () => {
      if (!(await confirmDialog({ title: 'お店を削除しますか？', message: `「${s.name}」を削除します。このお店の記録は消えません。`, ok: '削除する', danger: true }))) return;
      await db.remove('myShops', id);
      await reloadUserData();
      ctx.refreshShops();
      closePage(page, { force: true });
      toast('お店を削除しました');
    });
  });
  page.refresh = render;
  render();
}

// 店カード・店の詳細の「ジャンルを付ける」（app.js から呼ぶ）
export async function fixGenreById(id) {
  const shop = state.shopById.get(id);
  return shop ? fixGenre(shop) : false;
}
async function afterShopChange() { rebuildShops(); ctx.refreshShops(); refreshOpenPages(); }
async function fixGenre(shop) {
  // ジャンルは複数選べる（例：醤油と味噌の両方を出す店）。「未判定」はほかと一緒には選べない
  let picked = new Set(shop.fixed ? shop.genres : []);
  const html = `<p class="muted" style="margin-bottom:12px">いまの目安：${esc(genreLabel(shop.guess))}。この店のジャンルを選んでください（複数可）。</p><div class="chip-wrap">
    ${GENRES.map(g => `<button type="button" class="chip-toggle" data-pick-genre="${g.key}" aria-pressed="${picked.has(g.key)}">${genreDot(g.key)}${esc(g.label)}</button>`).join('')}</div>`;
  const v = await openSheet({
    title: 'ジャンルを付ける・直す', html,
    buttons: [{ label: '目安に戻す', value: '__reset', cls: 'btn-outline' }, { label: '保存する', value: '__save', cls: 'btn-primary' }],
    onMount: root => root.addEventListener('click', e => {
      const b = e.target.closest('[data-pick-genre]');
      if (!b) return;
      const g = b.dataset.pickGenre;
      if (picked.has(g)) picked.delete(g);
      else if (g === 'unknown') picked = new Set(['unknown']);
      else { picked.delete('unknown'); picked.add(g); }
      root.querySelectorAll('[data-pick-genre]').forEach(x => x.setAttribute('aria-pressed', picked.has(x.dataset.pickGenre)));
    }),
  });
  if (v === undefined) return false;
  const genres = v === '__save' ? normalizeGenres([...picked]) : null;
  if (v === '__save' && !genres) { toast('ジャンルを1つ以上選んでください'); return false; }
  const fixes = { ...state.genreFixes };
  if (v === '__reset') delete fixes[shop.id];
  else fixes[shop.id] = GENRES.map(g => g.key).filter(k => genres.includes(k)); // 表の順にそろえる
  await db.kvSet('genreFixes', fixes);
  state.genreFixes = fixes;
  await afterShopChange();
  toast(v === '__reset' ? 'ジャンルを目安に戻しました' : `ジャンルを「${fixes[shop.id].map(genreLabel).join('・')}」にしました`);
  return true;
}
// 家系のスープの作り方（店炊き／セントラルキッチン）。同じものをもう一度選ぶと「不明」に戻す
async function setSoup(id, style) {
  const soups = { ...state.soupStyles };
  if (soups[id] === style) delete soups[id]; else soups[id] = normalizeSoup(style);
  await db.kvSet('soupStyles', soups);
  state.soupStyles = soups;
  await afterShopChange();
  toast(soups[id] ? `スープの作り方を「${SOUP_STYLES[soups[id]]}」にしました` : 'スープの作り方を「不明」に戻しました');
}
// 「行きたい」の印を付ける／外す（地図に朱のしおりの印。絞り込みで「行きたい」の店だけにできる）
export async function toggleWant(id) {
  const shop = state.shopById.get(id);
  if (!shop) return;
  const wants = { ...state.wantShops };
  if (wants[id]) delete wants[id]; else wants[id] = Date.now();
  await db.kvSet('wantShops', wants);
  state.wantShops = wants;
  await afterShopChange();
  toast(wants[id] ? '「行きたい」に入れました' : '「行きたい」から外しました');
}
// 閉店などの店を、この端末の地図・リスト・検索から隠す（設定・絞り込みから元に戻せる）
export async function hideShop(id) {
  const shop = state.shopById.get(id);
  if (!shop) return false;
  const ok = await confirmDialog({ title: 'この店を非表示にしますか？', message: `「${shop.name}」を地図・リスト・検索に出さないようにします（この端末だけ）。記録は消えません。設定の「非表示にした店」から元に戻せます。`, ok: '非表示にする', danger: true });
  if (!ok) return false;
  const hidden = { ...state.hiddenShops, [id]: { name: shop.name, at: Date.now() } };
  await db.kvSet('hiddenShops', hidden);
  state.hiddenShops = hidden;
  await afterShopChange();
  for (const p of [...stack]) if (p.type === 'shop') closePage(p, { force: true });
  toast('非表示にしました（設定から元に戻せます）');
  return true;
}
async function unhideShop(id) {
  const hidden = { ...state.hiddenShops };
  delete hidden[id];
  await db.kvSet('hiddenShops', hidden);
  state.hiddenShops = hidden;
  await afterShopChange();
  toast('元に戻しました');
}

function osmHelp(shop) {
  const [type, num] = [{ n: 'node', w: 'way', r: 'relation' }[shop.id[0]], shop.id.slice(1)];
  const url = `https://www.openstreetmap.org/${type}/${num}`;
  openDialog({
    title: 'お店の情報が違うとき',
    html: `<p>このアプリのお店の情報は、だれでも編集できる地図「OpenStreetMap（OSM）」から週に1回取り込んでいます。</p>
      <ol style="padding-left:20px;margin:0 0 12px">
        <li>下のリンクから、このお店の OSM のページを開きます。</li>
        <li>OSM のアカウントで「編集」して直すか、アカウントが無ければ地図の「メモ（注記）」で間違いを知らせます。</li>
        <li>直した内容は、次の取り込み（だいたい1週間以内）でアプリに入ります（アプリは通信できるとき、1日1回まで最新のデータを読み込みます）。</li>
      </ol>
      <p><a href="${esc(url)}" data-external>OSM でこのお店を見る</a></p>
      <p class="sub">ジャンルは当社が店名などから付けた目安です。自分の画面だけ直すときは「ジャンル」の行から直してください。</p>`,
    buttons: [{ label: '閉じる', value: true, cls: 'btn-outline' }],
  });
}

// ---------- 店選び（記録の前）：検索欄を常に出し、空のときは近くの店 ----------
export function openShopPick({ onPick } = {}) {
  const page = openPage('shop-pick', 'お店を選ぶ');
  let query = '';
  const pick = id => {
    closePage(page, { force: true });
    if (onPick) onPick(id); else openRecordEdit({ shopId: id });
  };
  const attr = 'data-pick';
  const renderResults = () => {
    const box = page.body.querySelector('[data-results]');
    const pos = ctx.currentPos();
    let html;
    if (!query) {
      // 最近行ったお店（3件）＋ 近くのお店
      const recent = [];
      for (const r of state.records) { if (r.shopId && state.shopById.has(r.shopId) && !recent.includes(r.shopId)) recent.push(r.shopId); if (recent.length >= 3) break; }
      html = (recent.length ? `<li class="list-head" style="padding:8px 0">最近行ったお店</li>${recent.map(id => { const s = state.shopById.get(id); return ctx.shopRowHtml(s, distanceKm(pos, s), { attr }); }).join('')}` : '')
        + `<li class="list-head" style="padding:8px 0">${state.me ? '現在地' : '地図の中心'}から近いお店</li>`
        + sortByDistance(state.shops, pos).slice(0, 30).map(({ shop, km }) => ctx.shopRowHtml(shop, km, { attr })).join('');
    } else {
      const hits = sortByDistance(searchByName(state.shops, query, s => s.name, 200), pos).slice(0, 40);
      html = hits.length ? hits.map(({ shop, km }) => ctx.shopRowHtml(shop, km, { attr })).join('')
        : `<li class="empty">${icon('search')}<h3>「${esc(query)}」は見つかりませんでした</h3><p>店名の一部でも探せます</p></li>`;
    }
    box.innerHTML = html;
  };
  page.body.style.padding = '0';
  page.body.innerHTML = `<div class="search-row"><label class="search">${icon('search', 's20')}<input type="search" data-q placeholder="店名で探す" aria-label="店名で探す" autocomplete="off"></label></div>
    <ul class="plain-list" data-results></ul>
    <div class="card" style="margin:16px"><div class="card-row">${icon('store')}<div style="flex:1">見つからないときは</div><button type="button" class="btn btn-outline" data-add>自分で店を追加する</button></div></div>`;
  const q = page.body.querySelector('[data-q]');
  q.addEventListener('input', () => { query = q.value.trim(); renderResults(); });
  page.body.addEventListener('click', e => {
    if (e.target.closest('[data-add]')) { openShopAdd({ onDone: id => pick(id) }); return; }
    const p = e.target.closest('[data-pick]');
    if (p) pick(p.dataset.id);
  });
  renderResults();
}

// ---------- 店の追加（自分用。端末の中だけ） ----------
function guessPref(pos) {
  let best = null, bestKm = Infinity;
  for (const s of state.baseShops) {
    const km = distanceKm(pos, s);
    if (km < bestKm) { bestKm = km; best = s; }
  }
  return best && bestKm < 50 ? best.pref : null;
}
export function openShopAdd({ onDone } = {}) {
  const page = openPage('shop-add', 'お店を追加する');
  const draft = { genre: 'unknown', where: state.me ? 'me' : 'center' };
  const posOf = w => (w === 'me' && state.me ? state.me : ctx.currentPos());
  draft.pref = guessPref(posOf(draft.where));
  page.el.classList.add('has-savebar');
  page.body.innerHTML = `<p class="muted">OpenStreetMap に無いお店を、自分用に追加できます（この端末の中だけに保存）。</p>
    <div class="field" style="margin-top:16px"><label for="add-name">店名</label><input id="add-name" class="input" maxlength="100" autocomplete="off"></div>
    <div class="field"><div class="field-head">ジャンル</div><div class="chip-wrap">
      ${GENRES.map(g => `<button type="button" class="chip-toggle" data-genre-pick="${g.key}" aria-pressed="${draft.genre === g.key}">${genreDot(g.key)}${esc(g.label)}</button>`).join('')}</div></div>
    <div class="field"><div class="field-head">場所<small>「地図の中心」は、地図の画面でいま見ている場所の真ん中です</small></div><div class="seg" role="group" aria-label="場所">
      ${state.me ? `<button type="button" data-where="me" aria-pressed="${draft.where === 'me'}">現在地</button>` : ''}
      <button type="button" data-where="center" aria-pressed="${draft.where === 'center'}">地図の中心</button></div></div>
    <div class="field"><label for="add-pref">都道府県</label><select id="add-pref" class="input">
      <option value="">（選ぶ）</option>${PREFECTURES.map(p => `<option value="${p.code}"${draft.pref === p.code ? ' selected' : ''}>${esc(prefFullName(p.code))}</option>`).join('')}</select></div>
    <div class="savebar"><button type="button" class="btn btn-primary btn-block btn-tall" data-save>${icon('check')}追加する</button></div>`;
  page.el.appendChild(page.body.querySelector('.savebar'));
  page.el.addEventListener('click', async e => {
    const g = e.target.closest('[data-genre-pick]');
    if (g) {
      draft.genre = g.dataset.genrePick;
      page.body.querySelectorAll('[data-genre-pick]').forEach(b => b.setAttribute('aria-pressed', b === g));
    }
    const w = e.target.closest('[data-where]');
    if (w) {
      draft.where = w.dataset.where;
      page.body.querySelectorAll('[data-where]').forEach(b => b.setAttribute('aria-pressed', b === w));
      const guess = guessPref(posOf(draft.where));
      if (guess) page.body.querySelector('#add-pref').value = String(guess);
    }
    const saveBtn = e.target.closest('[data-save]');
    if (saveBtn) await busy(saveBtn, async () => {
      const name = page.body.querySelector('#add-name').value.trim();
      if (!name) { toast('店名を入れてください'); page.body.querySelector('#add-name').focus(); return; }
      const pos = posOf(draft.where);
      const pref = Number(page.body.querySelector('#add-pref').value) || null;
      const shop = sanitizeShop({ id: newId('my-'), name, lat: pos.lat, lon: pos.lon, genre: draft.genre, pref, createdAt: Date.now() });
      await db.put('myShops', shop);
      await reloadUserData();
      ctx.refreshShops();
      closePage(page, { force: true });
      toast('お店を追加しました');
      if (onDone) onDone(shop.id); else openShop(shop.id);
    });
  });
}

// ---------- 記録の詳細（写真を大きく見返す。編集は「編集する」から） ----------
const LEVEL_FIELDS = [
  ['firmness', '麺の硬さ', ['やわらかめ', '普通', 'かため']],
  ['richness', '味の濃さ', ['薄め', '普通', '濃いめ']],
  ['oil', '油の量', ['少なめ', '普通', '多め']],
];
const LEVEL_KEYS = ['low', 'mid', 'high'];
const MAX_PHOTOS = 3;

export function openRecordDetail(id) {
  if (!state.records.find(r => r.id === id)) return;
  const page = openPage('record-detail', '一杯の記録', { action: `<button type="button" class="btn btn-text bar-action" data-edit>${icon('pencil')}編集する</button>` });
  page.el.querySelector('[data-edit]').addEventListener('click', () => openRecordEdit({ recordId: id }));
  const render = () => {
    const r = state.records.find(x => x.id === id);
    if (!r) { closePage(page, { force: true }); return; }
    const shop = state.shopById.get(r.shopId);
    const prefs = LEVEL_FIELDS.filter(([k]) => r[k]);
    page.body.style.padding = '0';
    page.body.innerHTML = `<div class="rd-photos">${r.photos && r.photos.length
      ? `<div class="rd-track" data-track>${r.photos.map((b, i) => `<img src="${photoUrl(b)}" alt="写真${i + 1}">`).join('')}</div>`
      : `<div class="rd-nophoto">${icon('soup')}<span>写真はありません</span><button type="button" class="btn btn-text" data-add-photo>写真を足す</button></div>`}</div>
      ${r.photos && r.photos.length > 1 ? `<div class="rd-dots" data-dots>${r.photos.map((_, i) => `<span class="${i ? '' : 'on'}"></span>`).join('')}</div>` : ''}
      <div class="page-body">
        <button type="button" class="rd-shop" ${shop ? `data-action="shop-detail" data-id="${esc(shop.id)}"` : 'disabled'}>${esc(r.shopName || '（店名なし）')}${shop ? icon('chevron-right') : ''}</button>
        <div class="tags" style="margin-top:4px">${genreChip(r.genre)}<span>${esc(dateLong(r.date))}${r.time ? ` ${esc(r.time)}` : ''}</span></div>
        <div style="margin-top:8px">${starsHtml(r.stars, 'big')}</div>
        ${r.menu ? `<p class="rd-menu">${esc(r.menu)}</p>` : ''}
        ${r.price != null ? `<p class="sub">${r.price.toLocaleString()}円</p>` : ''}
        ${r.toppings && r.toppings.length ? `<section class="section"><h2>トッピング</h2><div class="chip-tags">${r.toppings.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></section>` : ''}
        ${prefs.length ? `<section class="section"><h2>好み</h2>${prefs.map(([k, label, names]) => `<div class="pref-group"><div class="lbl">${label}</div>
          <div class="dial">${names.map((n, i) => `<span class="${r[k] === LEVEL_KEYS[i] ? 'on' : ''}">${n}</span>`).join('')}</div></div>`).join('')}</section>` : ''}
        ${r.memo ? `<section class="section"><h2>メモ</h2><p style="white-space:pre-wrap">${esc(r.memo)}</p></section>` : ''}
        <button type="button" class="btn btn-danger btn-block" style="margin-top:32px" data-delete>${icon('trash-2')}削除する</button>
      </div>`;
    const track = page.body.querySelector('[data-track]');
    if (track) track.addEventListener('scroll', () => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      page.body.querySelectorAll('[data-dots] span').forEach((d, j) => d.classList.toggle('on', i === j));
    });
  };
  page.body.addEventListener('click', async e => {
    if (e.target.closest('[data-add-photo]')) { openRecordEdit({ recordId: id }); return; }
    const del = e.target.closest('[data-delete]');
    if (del) await busy(del, async () => {
      if (!(await confirmDialog({ title: 'この記録を削除しますか？', message: '写真も消え、元に戻せません。', ok: '削除する', danger: true }))) return;
      await db.remove('records', id);
      await reloadUserData();
      ctx.refreshShops();
      closePage(page, { force: true });
      refreshOpenPages();
      toast('記録を削除しました');
    });
  });
  page.refresh = render;
  render();
}

// ---------- 記録の入力（広告なし） ----------
// 記録の入力中の内容は、下書きとして端末に随時保存する（カメラを開いている間に Android がアプリを終了しても、戻ってこられるように）
const DRAFT_KEY = 'recordDraft';
export const loadRecordDraft = () => db.kvGet(DRAFT_KEY).catch(() => null);
const clearRecordDraft = () => db.kvSet(DRAFT_KEY, null).catch(() => {});
let currentEdit = null; // 開いている記録の入力（アプリ再起動後のカメラの結果を渡すため）
export function addPhotoToOpenEdit(photo) { if (currentEdit) return currentEdit.addNativePhoto(photo); return Promise.resolve(false); }
const albumOn = () => { try { return localStorage.getItem('rj.saveToAlbum') !== 'no'; } catch { return true; } };
export const photoNote = () => (ctx.native
  ? `写真はこのアプリの中に保存されます${albumOn() ? '。カメラで撮った写真はアルバムにも保存します（設定で切れます）' : '（アルバムへの保存：オフ）'}`
  : '写真はこのブラウザの中だけに保存されます');

export function openRecordEdit({ recordId, shopId, restore } = {}) {
  const existing = restore ? (restore.existing ? state.records.find(r => r.id === restore.draft.id) || restore.draft : null)
    : recordId ? state.records.find(r => r.id === recordId) : null;
  if (recordId && !existing) return;
  const page = openPage('record-edit', existing ? '記録を直す' : '一杯を記録', { close: 'x' });
  page.el.classList.add('has-savebar');
  const draft = restore ? { ...restore.draft, photos: [...(restore.draft.photos || [])] }
    : existing ? { ...existing, photos: [...(existing.photos || [])], toppings: [...(existing.toppings || [])] } : {
      id: newId('r-'), shopId: '', shopName: '', pref: null, genre: 'unknown', date: todayStr(), time: nowTime(), stars: 0,
      firmness: '', richness: '', oil: '', menu: '', memo: '', photos: [], toppings: [], price: null, createdAt: Date.now(),
    };
  draft.toppings = draft.toppings || [];
  let timeTouched = !!existing; // 自分で日時を変えたら、写真の撮影日時で上書きしない
  let otherGenres = false;
  const setShop = id => {
    const s = state.shopById.get(id);
    if (!s) return;
    draft.shopId = s.id; draft.shopName = s.name; draft.pref = s.pref || null;
    if (!existing || draft.genre === 'unknown') draft.genre = s.genre; // ジャンルの初期値は店の目安
  };
  if (!existing && shopId && !restore) setShop(shopId);
  let dirty = !!restore;
  page.beforeClose = async () => {
    const ok = !dirty || await confirmDialog({ title: '入力をやめますか？', message: '入力した内容は保存されません。', ok: 'やめる', cancel: '入力を続ける', danger: true });
    if (ok) { clearTimeout(draftTimer); clearRecordDraft(); }
    return ok;
  };
  page.cleanup = () => { if (currentEdit && currentEdit.page === page) currentEdit = null; };
  // 下書きを保存する（入力のたびに。少しまとめてから）
  let draftTimer = null;
  const saveDraftNow = () => { clearTimeout(draftTimer); return db.kvSet(DRAFT_KEY, { existing: !!existing, draft: { ...draft, photos: [...draft.photos] }, savedAt: Date.now() }).catch(e => console.warn('下書きを保存できませんでした：', e && e.message)); };
  const saveDraftSoon = () => { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 300); };
  const markDirty = () => { dirty = true; saveDraftSoon(); };
  // 写真の撮影日時（EXIF）があれば、日付・訪問時刻の初期値にする（自分で変えていないとき・新しい記録のときだけ）
  const useExif = async blob => {
    if (timeTouched || existing || draft.photos.length > 1) return;
    try {
      const dt = readExifDateTime(await blob.arrayBuffer());
      if (dt && dt.date <= todayStr()) { draft.date = dt.date; draft.time = dt.time; renderWhen(); }
    } catch { /* 読めない */ }
  };
  const addBlob = async (blob, { exif = true } = {}) => {
    const resized = await resizePhoto(blob);
    draft.photos.push(resized);
    if (exif) await useExif(blob);
    markDirty();
  };
  // 写真（Android のカメラ・アプリ再起動後のカメラの結果）を足す。アルバムにも保存する設定なら保存する
  const addNativePhoto = async photo => {
    if (draft.photos.length >= MAX_PHOTOS) { toast('写真は3枚までです'); return false; }
    try {
      const blob = await (await fetch(photo.webPath)).blob();
      await addBlob(blob);
      renderPhotos();
      await saveDraftNow();
    } catch (e) { toast('写真を読み込めませんでした'); console.warn(e && e.message); return false; }
    if (photo.path && albumOn() && ctx.native) {
      const r = await ctx.native.saveToAlbum(photo.path);
      if (!r.saved) toast('アルバムには保存できませんでした（アプリの中には保存しました）');
    }
    return true;
  };
  currentEdit = { page, addNativePhoto };

  const shop = () => state.shopById.get(draft.shopId);
  const photosHtml = () => {
    const slots = [];
    for (let i = 0; i < MAX_PHOTOS; i++) {
      const b = draft.photos[i];
      if (b) slots.push(`<div class="slot"><img src="${photoUrl(b)}" alt="写真${i + 1}"><button type="button" class="rm" data-remove-photo="${i}" aria-label="写真${i + 1}を外す"><span>${icon('x')}</span></button></div>`);
      else if (i === draft.photos.length) slots.push(`<button type="button" class="slot add" data-add-photo>${icon('camera')}写真を足す</button>`);
      else slots.push('<div class="slot empty"></div>');
    }
    return `<div class="photo-slots">${slots.join('')}</div><p class="photo-note">${icon('smartphone')}<span>${esc(photoNote())}</span></p>`;
  };
  const shopHtml = () => {
    const s = shop();
    return draft.shopId || draft.shopName
      ? `<div class="pick-row">${icon('store')}<div class="main"><div class="name">${esc(draft.shopName)}</div><div class="sub">${esc([prefFullName(draft.pref), s ? `${(s.genres || [s.genre]).map(genreLabel).join('・')}${!s.fixed && !s.mine ? '（目安）' : ''}` : ''].filter(Boolean).join('・'))}</div></div>
        <button type="button" class="btn btn-text" data-pick-shop>変える</button></div>`
      : `<button type="button" class="pick-row" data-pick-shop>${icon('store')}<div class="main"><div class="name">お店を選ぶ</div></div>${icon('chevron-right')}</button>`;
  };
  const genreHtml = () => {
    const s = shop();
    const base = s ? (s.genres || [s.genre]).filter(g => g !== 'unknown') : [];
    const list = otherGenres || !base.length ? GENRES.map(g => g.key) : [...new Set([...base, draft.genre].filter(g => g !== 'unknown'))];
    return `${list.map(k => `<button type="button" class="chip-toggle" data-genre-pick="${k}" aria-pressed="${draft.genre === k}">${genreDot(k)}${esc(genreLabel(k))}</button>`).join('')}
      ${!otherGenres && base.length ? `<button type="button" class="chip-toggle" data-other-genres>ほかのジャンル ${icon('chevron-down', 's18')}</button>` : ''}`;
  };
  page.body.innerHTML = `
    <div class="field"><div class="field-head">写真<small>3枚まで・1枚目が表紙になります</small></div><div data-photos>${photosHtml()}</div>
      <input type="file" accept="image/*" capture="environment" data-file="camera" hidden>
      <input type="file" accept="image/*" multiple data-file="library" hidden></div>
    <div class="field"><div class="field-head">お店</div><div data-shop>${shopHtml()}</div></div>
    <div class="field"><div class="field-head">日付と時刻</div><div class="pick-row">${icon('calendar')}<div class="main" style="display:flex;gap:8px;flex-wrap:wrap">
      <input id="rec-date" type="date" aria-label="日付" value="${esc(draft.date)}" max="${todayStr()}" style="flex:1.4;min-width:150px">
      <input id="rec-time" type="time" aria-label="訪問時刻" value="${esc(draft.time || '')}" style="flex:1;min-width:100px"></div></div>
      <p class="sub" style="margin-top:4px">写真の撮影日時があれば、それを入れます</p></div>
    <div class="field"><div class="field-head">ジャンル<small data-genre-note></small></div><div class="chip-wrap" data-genres>${genreHtml()}</div></div>
    <div class="field"><div class="field-head">評価</div><div class="star-input" role="group" aria-label="星の数">
      ${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" class="${draft.stars >= n ? 'on' : ''}" aria-label="星${n}">${icon('star')}</button>`).join('')}</div>
      <p class="sub">同じ星をもう一度押すと「未評価」に戻ります</p></div>
    <div class="field"><div class="field-head">好み</div>
      ${LEVEL_FIELDS.map(([key, label, names]) => `<div class="pref-group"><div class="lbl">${label}</div><div class="seg" role="group" aria-label="${label}">
        ${names.map((n, i) => `<button type="button" data-level="${key}" data-value="${LEVEL_KEYS[i]}" aria-pressed="${draft[key] === LEVEL_KEYS[i]}">${n}</button>`).join('')}</div></div>`).join('')}
      <p class="sub">もう一度押すと選ばない状態に戻ります</p></div>
    <div class="field"><div class="field-head">トッピング<small>いくつでも</small></div><div class="chip-wrap">
      ${TOPPINGS.map(t => `<button type="button" class="chip-toggle" data-topping="${esc(t)}" aria-pressed="${draft.toppings.includes(t)}">${esc(t)}</button>`).join('')}</div></div>
    <div class="field"><label for="rec-menu">メニュー名</label><input id="rec-menu" class="input" maxlength="100" value="${esc(draft.menu)}" placeholder="例：特製らーめん"></div>
    <div class="field"><label for="rec-price">価格<small class="sub" style="font-weight:500"> 任意</small></label><div class="yen"><input id="rec-price" class="input" type="number" inputmode="numeric" min="0" max="100000" step="10" value="${draft.price ?? ''}" placeholder="例：1000"><span>円</span></div></div>
    <div class="field"><label for="rec-memo">メモ</label><textarea id="rec-memo" class="input" maxlength="2000" placeholder="スープの感想・次に頼みたいものなど">${esc(draft.memo)}</textarea></div>
    ${existing ? `<button type="button" class="btn btn-danger btn-block" style="margin-top:24px" data-delete>${icon('trash-2')}この記録を削除する</button>` : ''}`;
  const bar = document.createElement('div');
  bar.className = 'savebar';
  bar.innerHTML = `<button type="button" class="btn btn-primary btn-block btn-tall" data-save>${icon('check')}保存する</button>`;
  page.el.appendChild(bar);

  const $p = sel => page.body.querySelector(sel);
  const renderPhotos = () => { $p('[data-photos]').innerHTML = photosHtml(); };
  const renderGenres = () => {
    $p('[data-genres]').innerHTML = genreHtml();
    $p('[data-genre-note]').textContent = !otherGenres && shop() && shop().genre !== 'unknown' ? 'お店の目安から選んであります' : '';
  };
  const renderWhen = () => { $p('#rec-date').value = draft.date; $p('#rec-time').value = draft.time || ''; };
  renderGenres();
  $p('#rec-date').addEventListener('change', e => { draft.date = e.target.value; timeTouched = true; markDirty(); });
  $p('#rec-time').addEventListener('change', e => { draft.time = e.target.value; timeTouched = true; markDirty(); });
  $p('#rec-menu').addEventListener('input', e => { draft.menu = e.target.value; markDirty(); });
  $p('#rec-price').addEventListener('input', e => { draft.price = sanitizePrice(e.target.value); markDirty(); });
  $p('#rec-memo').addEventListener('input', e => { draft.memo = e.target.value; markDirty(); });
  page.body.querySelectorAll('[data-file]').forEach(input => input.addEventListener('change', async () => {
    const files = [...input.files].slice(0, MAX_PHOTOS - draft.photos.length);
    input.value = '';
    for (const f of files) {
      try { await addBlob(f); } catch (e) { toast('写真を読み込めませんでした'); console.warn(e && e.message); }
    }
    renderPhotos();
    saveDraftNow();
  }));

  const choosePhotoSource = async () => {
    const v = await openSheet({
      title: '写真を足す',
      html: `<div class="rows"><button type="button" class="row" data-value="camera">${icon('camera')}<span class="v">カメラで撮る</span>${icon('chevron-right', 'chev')}</button>
        <button type="button" class="row" data-value="library">${icon('image')}<span class="v">写真から選ぶ</span>${icon('chevron-right', 'chev')}</button></div>
        <p class="photo-note">${icon('smartphone')}<span>${esc(photoNote())}</span></p>`,
      buttons: [{ label: 'やめる', value: undefined, cls: 'btn-outline' }],
    });
    if (v === 'camera' && ctx.native) {
      // Android：カメラプラグインで撮る。カメラの間にアプリが終了しても、下書きと撮った写真に戻れるよう、先に下書きを保存する
      await saveDraftNow();
      const photo = await ctx.native.takePhoto();
      if (photo) await addNativePhoto(photo);
    } else if (v === 'camera' || v === 'library') { await saveDraftNow(); $p(`[data-file="${v}"]`).click(); }
  };
  const onClick = async e => {
    const t = e.target;
    if (t.closest('[data-pick-shop]')) {
      openShopPick({ onPick: id => { setShop(id); markDirty(); $p('[data-shop]').innerHTML = shopHtml(); otherGenres = false; renderGenres(); } });
      return;
    }
    if (t.closest('[data-add-photo]')) { await choosePhotoSource(); return; }
    const rm = t.closest('[data-remove-photo]');
    if (rm) { draft.photos.splice(Number(rm.dataset.removePhoto), 1); markDirty(); renderPhotos(); return; }
    if (t.closest('[data-other-genres]')) { otherGenres = true; renderGenres(); return; }
    const g = t.closest('[data-genre-pick]');
    if (g) { draft.genre = g.dataset.genrePick; markDirty(); page.body.querySelectorAll('[data-genre-pick]').forEach(b => b.setAttribute('aria-pressed', b.dataset.genrePick === draft.genre)); return; }
    const st = t.closest('[data-star]');
    if (st) {
      const n = Number(st.dataset.star);
      draft.stars = draft.stars === n ? 0 : n; markDirty();
      page.body.querySelectorAll('[data-star]').forEach(b => b.classList.toggle('on', Number(b.dataset.star) <= draft.stars));
      return;
    }
    const lv = t.closest('[data-level]');
    if (lv) {
      const key = lv.dataset.level;
      draft[key] = draft[key] === lv.dataset.value ? '' : lv.dataset.value; markDirty();
      page.body.querySelectorAll(`[data-level="${key}"]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.value === draft[key]));
      return;
    }
    const tp = t.closest('[data-topping]');
    if (tp) {
      const name = tp.dataset.topping;
      draft.toppings = draft.toppings.includes(name) ? draft.toppings.filter(x => x !== name) : TOPPINGS.filter(x => x === name || draft.toppings.includes(x));
      tp.setAttribute('aria-pressed', draft.toppings.includes(name)); markDirty();
      return;
    }
    if (t.closest('[data-save]')) { await busy(t.closest('[data-save]'), save); return; }
    const delBtn = t.closest('[data-delete]');
    if (delBtn) await busy(delBtn, async () => {
      if (!(await confirmDialog({ title: 'この記録を削除しますか？', message: '写真も消え、元に戻せません。', ok: '削除する', danger: true }))) return;
      await db.remove('records', draft.id);
      clearTimeout(draftTimer);
      await clearRecordDraft();
      await reloadUserData();
      ctx.refreshShops();
      closeAllPages();
      ctx.showTab('records');
      toast('記録を削除しました');
    });
  };
  page.el.addEventListener('click', onClick);
  async function save() {
    if (!draft.shopId && !draft.shopName) { toast('お店を選んでください'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) { toast('日付を入れてください'); return; }
    if (draft.date > todayStr()) { toast('今日より後の日付は選べません'); return; }
    draft.menu = draft.menu.trim(); draft.memo = draft.memo.trim();
    draft.updatedAt = Date.now();
    try {
      await db.put('records', { ...draft });
    } catch (e) {
      toast('保存できませんでした。端末の空き容量を確かめてください');
      console.warn(e && e.message);
      return;
    }
    clearTimeout(draftTimer);
    await clearRecordDraft();
    dirty = false;
    await reloadUserData();
    closeAllPages();
    ctx.showTab('records');
    ctx.refreshShops();
    toast('保存しました', 2500, { action: '見る', onAction: () => openRecordDetail(draft.id) });
    if (!existing) afterNewRecord();
  }
}

// 全画面広告：保存3回に1回・3分以上あける（ads-policy.js）。「保存しました」を0.6秒見せてから
function loadAdState() { try { return JSON.parse(localStorage.getItem('rj.interstitial')) || initialInterstitialState(); } catch { return initialInterstitialState(); } }
function saveAdState(s) { try { localStorage.setItem('rj.interstitial', JSON.stringify(s)); } catch { /* 保存できない */ } }
// 起動時：前回までに保存が2回たまっていれば、全画面広告を先に読み込んでおく
export function preloadInterstitialIfDue() {
  if (ctx.native && loadAdState().saves >= INTERSTITIAL_EVERY - 1) ctx.native.preloadInterstitial();
}
function afterNewRecord() {
  if (!ctx.native) return; // Web 版では広告を出さない
  const { show, state: next } = onRecordSaved(loadAdState(), Date.now());
  saveAdState(next);
  // 次の保存で出すかもしれないときは、今のうちに広告を読み込んでおく
  if (!show && next.saves >= INTERSTITIAL_EVERY - 1) ctx.native.preloadInterstitial();
  if (!show) return;
  const savedAt = Date.now();
  // 表示の直前に、いまが「記録の一覧・ダイアログなし・保存から間もない」かを確かめる（入力などの上には出さない）
  const canShow = () => interstitialAllowedNow({ screen: ctx.currentScreen(), dialogOpen: dialogOpen(), elapsedMs: Date.now() - savedAt });
  setTimeout(async () => {
    // 出すと決めた時点で（表示を頼む前に）回数を0に戻し、時刻を保存する。広告を出したままアプリを終了されても数え直されるように。
    // 出さなかった（skipped／unavailable）ときは数え直さず、次の保存でまた試す
    await ctx.native.showInterstitial(canShow, () => saveAdState(markInterstitialShown(Date.now())));
  }, 600);
}

// ---------- 設定・このアプリについて（見出し＋行のリスト） ----------
const lastExport = () => { try { return localStorage.getItem('rj.lastExport') || ''; } catch { return ''; } };
export function openSettings() {
  const page = openPage('settings', '設定');
  const render = () => {
    const photos = state.records.flatMap(r => r.photos || []);
    const mb = photos.reduce((n, b) => n + (b.size || 0), 0) / 1048576;
    const meta = state.dataMeta || {};
    const sw = (key, on, label, sub) => `<div class="row">${icon(key === 'album' ? 'camera' : 'soup')}<span class="v">${label}${sub ? `<br><span class="sub">${sub}</span>` : ''}</span><button type="button" class="switch" role="switch" data-switch="${key}" aria-checked="${on}" aria-label="${esc(label)}"></button></div>`;
    const hiddenList = Object.entries(state.hiddenShops).sort((a, b) => b[1].at - a[1].at);
    const privacyRow = ctx.native && ctx.native.privacyOptionsRequired() ? row('shield-check', '', '広告の同意をやり直す', { attrs: 'data-act="privacy-options"', chev: true }) : '';
    page.body.innerHTML = `
      <section class="section" id="storage"><h2>記録の保存場所</h2><div class="card storage-card">
        <div class="card-row">${icon('smartphone')}<b>${ctx.native ? 'この端末の中（アプリの中）だけ' : 'このブラウザの中だけ'}</b></div>
        <p style="margin-top:8px">記録 ${state.records.length} 件・写真 ${photos.length} 枚・約 ${mb < 0.1 && photos.length ? '0.1' : mb.toFixed(1)} MB</p>
        <p class="sub">${ctx.native ? 'アプリを消す・端末を替えると記録も消えます。' : 'ブラウザのデータを消すと記録も消えます。'}機種変更の前に「書き出す」でファイルに保存してください。</p>
        <p class="sub">最後の書き出し：${lastExport() ? esc(dateLong(lastExport())) : '<span class="warn">まだ</span>'}</p>
        <div class="btn-row" style="margin-top:12px"><button type="button" class="btn btn-primary" data-act="export">${icon('download')}書き出す</button>
          <button type="button" class="btn btn-outline" data-act="import">${icon('upload')}読み込む</button></div>
        <input type="file" accept="application/json,.json" data-import hidden></div>
        ${ctx.native ? `<div class="rows" style="margin-top:12px">${sw('album', albumOn(), '撮った写真をスマホのアルバムにも保存する', 'カメラで撮った写真を Pictures/らーめん巡礼帖 にも保存します。アプリを消してもアルバムの写真は残ります')}</div>` : ''}</section>
      <section class="section"><h2>表示</h2><div class="rows">
        ${sw('unknown', state.filter.showUnknown !== false, '未判定の店を地図とリストに出す', '名前からジャンルが分からない店')}
        ${row('eye-off', '非表示にした店', `${hiddenList.length}店`, { attrs: 'data-act="hidden"', chev: true })}
      </div></section>
      ${privacyRow ? `<section class="section"><h2>広告</h2><div class="rows">${privacyRow}</div></section>` : ''}
      <section class="section"><h2>このアプリについて</h2><div class="rows">
        ${row('info', '', 'データの出典（OpenStreetMap・地図）', { attrs: 'data-act="sources"', chev: true })}
        ${row('soup', '', 'ジャンルは「目安」です', { attrs: 'data-act="genre-note"', chev: true })}
        ${row('shield-check', '', 'プライバシーポリシー', { attrs: 'data-act="privacy"', chev: true })}
        <a class="row" href="mailto:${CONTACT}" data-external>${icon('mail')}<span class="v">お問い合わせ</span>${icon('chevron-right', 'chev')}</a>
        ${row('smartphone', 'バージョン', `${APP_VERSION}${meta.osmBase ? `<br><span class="sub">お店のデータ：${esc(meta.osmBase.slice(0, 10))}${meta.source === 'remote' ? '（最新版）' : ''}</span>` : ''}`)}
      </div><p class="sub" style="margin-top:12px">運営：LLC IRIS</p></section>`;
  };
  page.body.addEventListener('click', async e => {
    const swb = e.target.closest('[data-switch]');
    if (swb) {
      if (swb.dataset.switch === 'album') {
        const on = !albumOn();
        try { localStorage.setItem('rj.saveToAlbum', on ? 'yes' : 'no'); } catch { /* 保存できない */ }
        toast(on ? '撮った写真をアルバムにも保存します' : 'アルバムには保存しません');
      } else {
        state.filter.showUnknown = state.filter.showUnknown === false;
        try { localStorage.setItem('rj.filter', JSON.stringify(state.filter)); } catch { /* 保存できない */ }
        ctx.refreshShops();
      }
      render();
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'export') await busy(act, async () => { await exportData(); render(); });
    if (a === 'import') page.body.querySelector('[data-import]').click();
    if (a === 'privacy-options') ctx.native.showPrivacyOptions();
    if (a === 'privacy') openPrivacy();
    if (a === 'hidden') await openHiddenList();
    if (a === 'sources') openDialog({ title: 'データの出典', html: sourcesHtml(), buttons: [{ label: '閉じる', value: true, cls: 'btn-outline' }] });
    if (a === 'genre-note') openDialog({ title: 'ジャンルは「目安」です', html: '<p>お店のジャンルは、チェーン名・店名などから当社が自動で付けた<strong>目安</strong>です。分からないお店は「未判定」になります。</p><p>違うときは、お店の詳細の「ジャンル」の行から自分の画面だけ直せます（複数のジャンルも選べます）。家系の店には、スープの作り方（店炊き・セントラルキッチン）も付けられます。</p>', buttons: [{ label: '閉じる', value: true, cls: 'btn-outline' }] });
  });
  page.body.addEventListener('change', async e => {
    if (!e.target.matches('[data-import]')) return;
    const file = e.target.files[0];
    e.target.value = '';
    if (file && await importData(await file.text())) render();
  });
  page.refresh = render;
  render();
}
function sourcesHtml() {
  const meta = state.dataMeta || {};
  return `<ul style="padding-left:20px;margin:0">
    <li>お店・地名：© <a href="https://www.openstreetmap.org/copyright" data-external>OpenStreetMap contributors</a>（ODbL）。${meta.osmBase ? `データの時点：${esc(meta.osmBase.slice(0, 10))}` : ''}</li>
    <li>お店のデータは週1回 OpenStreetMap から作り直しています。アプリは起動時（通信できるとき、1日1回まで）に最新版を読み込みます。</li>
    <li>ジャンルと都道府県の割り当ては LLC IRIS が加えたもので、ODbL 1.0 で公開します。</li>
    <li>地図：<a href="https://openfreemap.org/" data-external>© OpenFreeMap</a> <a href="https://www.openmaptiles.org/" data-external>© OpenMapTiles</a> © OpenStreetMap contributors。地図の表示に MapLibre GL JS を使っています。</li>
    <li>アイコン：Lucide（ISC License）。</li></ul>`;
}
async function openHiddenList() {
  const list = Object.entries(state.hiddenShops).sort((a, b) => b[1].at - a[1].at);
  const v = await openSheet({
    title: `非表示にした店（${list.length}店）`,
    html: list.length ? `<ul class="settings-list">${list.map(([id, h]) => `<li class="hidden-row switch-row"><span>${esc(h.name)}</span><button type="button" class="btn btn-outline" data-value="${esc(id)}">元に戻す</button></li>`).join('')}</ul>`
      : '<p class="muted">非表示にした店はありません。閉店した店などは、お店の詳細の「この店を非表示にする」で隠せます。</p>',
  });
  if (v) { await unhideShop(v); await openHiddenList(); }
}

// プライバシーポリシー：アプリの中のページとして重ねて出す（別のページへ移ると、戻ったときにアプリが読み直しになるため）
function openPrivacy() {
  const page = openPage('privacy', 'プライバシーポリシー');
  const frame = document.createElement('iframe');
  frame.className = 'page-frame';
  frame.title = 'プライバシーポリシー';
  frame.src = 'privacy.html?embed=1';
  page.el.querySelector('.page-scroll').replaceWith(frame);
}

async function exportData() {
  try {
    const backup = await makeBackup({ records: state.records, myShops: state.myShops, genreFixes: state.genreFixes, soupStyles: state.soupStyles, hiddenShops: state.hiddenShops, wantShops: state.wantShops }, blobToDataUrl);
    const text = JSON.stringify(backup);
    const name = `ramen-junreicho-${todayStr()}.json`;
    if (ctx.native) await ctx.native.shareTextFile(name, text);
    else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    try { localStorage.setItem('rj.lastExport', todayStr()); } catch { /* 保存できない */ }
    toast(`${state.records.length} 件の記録を書き出しました`);
  } catch (e) {
    console.warn('書き出し：', e && e.message);
    toast('書き出せませんでした');
  }
}

let importing = false;
export async function importData(text) {
  if (importing) return false; // 読み込み中にもう一度選ばれたときは何もしない
  importing = true;
  try { return await importDataOnce(text); } finally { importing = false; }
}
async function importDataOnce(text) {
  let data;
  try { data = parseBackup(text); } catch (e) { toast(e.message); return false; }
  const ok = await confirmDialog({
    title: '記録を読み込みますか？',
    message: `記録 ${data.records.length} 件・追加したお店 ${data.myShops.length} 件を読み込みます。同じ記録は、ファイルの内容で上書きされます。${data.skipped ? `（形が正しくない ${data.skipped} 件は読み込みません）` : ''}`,
    ok: '読み込む',
  });
  if (!ok) return false;
  try {
    // 写真は1枚ずつ確かめる。壊れた写真はその写真だけ外し、あとで枚数を知らせる（ほかは読み込む）
    let badPhotos = data.badPhotos || 0;
    for (const r of data.records) {
      const blobs = [];
      for (const p of r.photos) {
        try {
          const b = await dataUrlToBlob(p);
          if (!b.size) throw new Error('空の写真');
          // 画像として開けるか確かめる（base64 として正しくても画像でないものは外す）
          const bmp = await createImageBitmap(b);
          if (bmp.close) bmp.close();
          blobs.push(b);
        } catch { badPhotos++; }
      }
      r.photos = blobs;
    }
    await db.putMany('records', data.records);
    await db.putMany('myShops', data.myShops);
    await db.kvSet('genreFixes', { ...state.genreFixes, ...data.genreFixes });
    await db.kvSet('soupStyles', { ...state.soupStyles, ...data.soupStyles });
    await db.kvSet('hiddenShops', { ...state.hiddenShops, ...data.hiddenShops });
    await db.kvSet('wantShops', { ...state.wantShops, ...data.wantShops });
    await reloadUserData();
    ctx.refreshShops();
    toast(`${data.records.length} 件の記録を読み込みました${badPhotos ? `（壊れた写真 ${badPhotos} 枚は読み込みませんでした）` : ''}`, badPhotos ? 4000 : 2500);
    return true;
  } catch (e) {
    console.warn('読み込み：', e && e.message);
    toast('読み込めませんでした');
    return false;
  }
}
