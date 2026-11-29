// 上に重ねるページ：店の詳細・記録の入力・店選び・店の追加・設定
import { GENRES, genreLabel } from './genres.js';
import { PREFECTURES, prefFullName } from './prefectures.js';
import { distanceKm, formatDistance } from './geo.js';
import { sortByDistance, searchByName } from './filter.js';
import { onRecordSaved, markInterstitialShown, initialInterstitialState, interstitialAllowedNow, INTERSTITIAL_EVERY } from './ads-policy.js';
import { makeBackup, parseBackup, sanitizeShop } from './backup.js';
import { resizePhoto, blobToDataUrl, dataUrlToBlob } from './photos.js';
import { state, reloadUserData, rebuildShops } from './state.js';
import { esc, toast, genreChip, genreDot, starsText, openDialog, confirmDialog, photoUrl, dialogOpen, busy } from './ui.js';
import * as db from './db.js';

const APP_VERSION = '1.0.0';
const CONTACT = 'llciris0329@gmail.com';
let ctx = null; // app.js から受け取る関数（refreshShops・showTab など）
export function init(c) { ctx = c; }

// ---------- ページの積み重ね ----------
const stack = [];
export const topPageType = () => (stack.length ? stack[stack.length - 1].type : null);

function openPage(type, title) {
  const el = document.createElement('div');
  el.className = 'page';
  el.dataset.page = type;
  el.innerHTML = `<header class="page-bar"><button type="button" class="icon-btn" data-page-back aria-label="戻る">←</button>
    <h1 class="page-title">${esc(title)}</h1></header>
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

const newId = prefix => `${prefix}${(crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`)}`;
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- 店 ----------
export function shopSummaryHtml(shop) {
  const guess = !shop.fixed && !shop.mine;
  const lines = [];
  if (shop.pref) lines.push(esc(prefFullName(shop.pref)));
  if (shop.mine) lines.push('自分で追加したお店');
  if (shop.visits) lines.push(`<strong class="visit-badge">✓ ${shop.visits}回 行きました</strong>`);
  return `<h2 class="shop-name">${esc(shop.name)}</h2>
    <div class="genre-line">${genreChip(shop.genre, { guess })}${shop.fixed ? ' <span class="genre-note">（自分で直したジャンル）</span>' : ''}
      ${shop.genre === 'unknown' ? `<button type="button" class="btn btn-small btn-outline" data-action="fix-genre" data-id="${esc(shop.id)}">ジャンルを付ける</button>` : ''}</div>
    <p class="shop-meta">${lines.join('・')}</p>
    ${shop.hours ? `<p class="shop-meta">営業時間（OSM）：${esc(shop.hours)}</p>` : ''}
    ${shop.web ? `<p class="shop-meta">Webサイト：<a href="${esc(shop.web)}" data-external>${esc(shop.web)}</a></p>` : ''}`;
}

export function openShop(id) {
  const shop = state.shopById.get(id);
  if (!shop) return;
  const page = openPage('shop', 'お店の詳細');
  const render = () => {
    const s = state.shopById.get(id);
    if (!s) { closePage(page, { force: true }); return; }
    const mine = state.records.filter(r => r.shopId === id);
    page.body.innerHTML = `${shopSummaryHtml(s)}
      <div class="btn-row" style="margin:16px 0">
        <button type="button" class="btn btn-accent" data-act="record">記録する</button>
        <button type="button" class="btn btn-outline" data-act="route">ルート（地図アプリ）</button>
      </div>
      <h2>このお店の記録</h2>
      ${mine.length ? `<ul class="record-list" style="padding:0">${mine.map(r => `<li><button type="button" class="record-card" data-action="edit-record" data-id="${esc(r.id)}">
        <div class="record-main"><div class="record-sub">${genreChip(r.genre)}<span class="stars">${starsText(r.stars)}</span><span>${esc(r.date)}</span></div>
        ${r.menu ? `<div>${esc(r.menu)}</div>` : ''}</div></button></li>`).join('')}</ul>` : '<p class="muted">まだ記録がありません</p>'}
      <h2>お店の情報</h2>
      <div class="btn-row" style="flex-direction:column">
        <button type="button" class="btn btn-outline" data-act="genre">ジャンルを直す</button>
        ${s.mine ? '<button type="button" class="btn btn-danger" data-act="delete-shop">このお店を削除する</button>'
          : '<button type="button" class="btn btn-outline" data-act="osm">この店の情報が違うとき（OSMで直す方法）</button>'}
      </div>
      <p class="muted" style="font-size:14px">ジャンルは店名などから付けた目安です。データ：© OpenStreetMap contributors（ODbL）</p>`;
  };
  page.body.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const s = state.shopById.get(id);
    if (act.dataset.act === 'record') openRecordEdit({ shopId: id });
    if (act.dataset.act === 'route') ctx.openRoute(s);
    if (act.dataset.act === 'genre' && await fixGenre(s)) render();
    if (act.dataset.act === 'osm') osmHelp(s);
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

// 店カード・店の詳細の「ジャンルを付ける」（app.js から呼ぶ）。直したら開いている店の詳細も描き直す
export async function fixGenreById(id) {
  const shop = state.shopById.get(id);
  if (!shop || !(await fixGenre(shop))) return false;
  for (const p of stack) if (p.refresh) p.refresh();
  return true;
}
async function fixGenre(shop) {
  const html = `<p class="muted">いまの目安：${esc(genreLabel(shop.guess))}</p><div class="genre-pick">
    ${GENRES.map(g => `<button type="button" class="chip-toggle" data-value="${g.key}" aria-pressed="${shop.genre === g.key}">${genreDot(g.key)}${esc(g.label)}</button>`).join('')}</div>`;
  const v = await openDialog({ title: 'ジャンルを直す', html, buttons: [{ label: '目安に戻す', value: '__reset', cls: 'btn-outline' }, { label: 'やめる', value: undefined, cls: 'btn-outline' }] });
  if (v === undefined) return false;
  const fixes = { ...state.genreFixes };
  if (v === '__reset') delete fixes[shop.id]; else fixes[shop.id] = v;
  await db.kvSet('genreFixes', fixes);
  state.genreFixes = fixes;
  rebuildShops();
  ctx.refreshShops();
  toast(v === '__reset' ? 'ジャンルを目安に戻しました' : `ジャンルを「${genreLabel(v)}」にしました`);
  return true;
}

function osmHelp(shop) {
  const [type, num] = [{ n: 'node', w: 'way', r: 'relation' }[shop.id[0]], shop.id.slice(1)];
  const url = `https://www.openstreetmap.org/${type}/${num}`;
  openDialog({
    title: 'お店の情報が違うとき',
    html: `<p>このアプリのお店の情報は、だれでも編集できる地図「OpenStreetMap（OSM）」から週に1回取り込んでいます。</p>
      <ol class="info-list">
        <li>下のリンクから、このお店の OSM のページを開きます。</li>
        <li>OSM のアカウントで「編集」して直すか、アカウントが無ければ地図の「メモ（注記）」で間違いを知らせます。</li>
        <li>直した内容は、次の取り込み（だいたい1週間以内）でアプリに入ります。</li>
      </ol>
      <p><a href="${esc(url)}" data-external>OSM でこのお店を見る</a></p>
      <p class="muted" style="font-size:14px">ジャンルは当社が店名などから付けた目安です。自分の画面だけ直すときは「ジャンルを直す」を使ってください。</p>`,
    buttons: [{ label: '閉じる', value: true, cls: 'btn-outline' }],
  });
}

// ---------- 店選び（記録の前） ----------
export function openShopPick({ onPick } = {}) {
  const page = openPage('shop-pick', 'お店を選ぶ');
  let mode = 'near', query = '';
  const pick = id => {
    closePage(page, { force: true });
    if (onPick) onPick(id); else openRecordEdit({ shopId: id });
  };
  const rowHtml = (s, km) => `<li><button type="button" class="shop-row" data-pick="${esc(s.id)}"><div class="shop-row-main"><div class="shop-row-name">${esc(s.name)}</div>
    <div class="shop-row-sub">${genreChip(s.genre)}<span>${esc([prefFullName(s.pref), km != null ? formatDistance(km) : ''].filter(Boolean).join('・'))}</span></div></div></button></li>`;
  const renderResults = () => {
    const box = page.body.querySelector('[data-results]');
    if (mode === 'near') {
      box.innerHTML = sortByDistance(state.shops, ctx.currentPos()).slice(0, 30).map(({ shop, km }) => rowHtml(shop, km)).join('');
    } else {
      // 地図の検索と同じく、名前の合う店を近い順に（同じ名前のチェーン店が見分けられるよう、都道府県と距離を添える）
      const hits = sortByDistance(searchByName(state.shops, query, s => s.name, 200), ctx.currentPos()).slice(0, 40);
      box.innerHTML = query ? (hits.length ? hits.map(({ shop, km }) => rowHtml(shop, km)).join('') : '<li class="empty">見つかりませんでした</li>') : '';
    }
  };
  const render = () => {
    page.body.innerHTML = `<div class="seg" role="group" aria-label="選び方">
        <button type="button" data-mode="near" aria-pressed="${mode === 'near'}">近くの店</button>
        <button type="button" data-mode="search" aria-pressed="${mode === 'search'}">検索</button>
        <button type="button" data-mode="add" aria-pressed="false">自分で追加</button></div>
      ${mode === 'search' ? `<input class="search" style="width:100%;margin-top:16px" type="search" data-q placeholder="店名で探す" value="${esc(query)}" aria-label="店名で探す">` : ''}
      ${mode === 'near' ? `<p class="muted" style="margin:8px 0 0;font-size:14px">${state.me ? '現在地' : '地図の中心'}から近い順</p>` : ''}
      <ul class="shop-list" style="padding:8px 0" data-results></ul>`;
    const q = page.body.querySelector('[data-q]');
    if (q) { q.addEventListener('input', () => { query = q.value; renderResults(); }); q.focus(); }
    renderResults();
  };
  page.body.addEventListener('click', e => {
    const m = e.target.closest('[data-mode]');
    if (m) {
      if (m.dataset.mode === 'add') {
        openShopAdd({ onDone: id => pick(id) });
        return;
      }
      mode = m.dataset.mode; render(); return;
    }
    const p = e.target.closest('[data-pick]');
    if (p) pick(p.dataset.pick);
  });
  render();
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
  const draft = { name: '', genre: 'unknown', where: state.me ? 'me' : 'center' };
  const posOf = w => (w === 'me' && state.me ? state.me : ctx.currentPos());
  draft.pref = guessPref(posOf(draft.where));
  page.body.innerHTML = `<p class="muted">OSM に無いお店を、自分用に追加できます（この端末の中だけに保存）。</p>
    <div class="field"><label for="add-name">店名</label><input id="add-name" class="input" maxlength="100" autocomplete="off"></div>
    <div class="field"><span class="label">ジャンル</span><div class="genre-pick" data-genres>
      ${GENRES.map(g => `<button type="button" class="chip-toggle" data-genre-pick="${g.key}" aria-pressed="${draft.genre === g.key}">${genreDot(g.key)}${esc(g.label)}</button>`).join('')}</div></div>
    <div class="field"><span class="label">場所</span><div class="seg" role="group" aria-label="場所">
      ${state.me ? `<button type="button" data-where="me" aria-pressed="${draft.where === 'me'}">現在地</button>` : ''}
      <button type="button" data-where="center" aria-pressed="${draft.where === 'center'}">地図の中心</button></div>
      <p class="muted" style="font-size:14px;margin:8px 0 0">「地図の中心」は、地図の画面でいま見ている場所の真ん中です。</p></div>
    <div class="field"><label for="add-pref">都道府県</label><select id="add-pref" class="input">
      <option value="">（選ぶ）</option>${PREFECTURES.map(p => `<option value="${p.code}"${draft.pref === p.code ? ' selected' : ''}>${esc(prefFullName(p.code))}</option>`).join('')}</select></div>
    <button type="button" class="btn btn-accent btn-block" data-save>追加する</button>`;
  page.body.addEventListener('click', async e => {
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

// ---------- 記録の入力（広告なし） ----------
const LEVEL_FIELDS = [
  ['firmness', '麺の硬さ', ['やわらかめ', '普通', 'かため']],
  ['richness', '味の濃さ', ['薄め', '普通', '濃いめ']],
  ['oil', '油の量', ['少なめ', '普通', '多め']],
];
const LEVEL_KEYS = ['low', 'mid', 'high'];
const MAX_PHOTOS = 3;

export function openRecordEdit({ recordId, shopId } = {}) {
  const existing = recordId ? state.records.find(r => r.id === recordId) : null;
  if (recordId && !existing) return;
  const page = openPage('record-edit', existing ? '記録を直す' : '一杯を記録する');
  const draft = existing ? { ...existing, photos: [...(existing.photos || [])] } : {
    id: newId('r-'), shopId: '', shopName: '', pref: null, genre: 'unknown', date: todayStr(), stars: 0,
    firmness: '', richness: '', oil: '', menu: '', memo: '', photos: [], createdAt: Date.now(),
  };
  const setShop = id => {
    const s = state.shopById.get(id);
    if (!s) return;
    draft.shopId = s.id; draft.shopName = s.name; draft.pref = s.pref || null;
    if (!existing || draft.genre === 'unknown') draft.genre = s.genre; // ジャンルの初期値は店の目安
  };
  if (!existing && shopId) setShop(shopId);
  let dirty = false;
  page.beforeClose = async () => !dirty || confirmDialog({ title: '入力をやめますか？', message: '入力した内容は保存されません。', ok: 'やめる', cancel: '入力を続ける', danger: true });

  const shopHtml = () => (draft.shopId || draft.shopName
    ? `<div class="picked-shop"><strong>${esc(draft.shopName)}</strong><button type="button" class="btn btn-small btn-outline" data-pick-shop>変える</button></div>`
    : '<button type="button" class="btn btn-outline btn-block" data-pick-shop>お店を選ぶ</button>');
  const photosHtml = () => {
    const urls = draft.photos.map(photoUrl);
    return `<div class="photo-row">${urls.map((u, i) => `<div class="photo-item"><img src="${u}" alt="写真${i + 1}"><button type="button" data-remove-photo="${i}" aria-label="写真${i + 1}を外す"><span class="x" aria-hidden="true">×</span></button></div>`).join('')}</div>
      ${draft.photos.length < MAX_PHOTOS ? `<div class="btn-row"><button type="button" class="btn btn-outline" data-photo="camera">カメラで撮る</button>
        <button type="button" class="btn btn-outline" data-photo="library">写真から選ぶ</button></div>` : '<p class="muted" style="margin:0">写真は3枚までです</p>'}`;
  };
  page.body.innerHTML = `
    <div class="field"><span class="label">お店</span><div data-shop>${shopHtml()}</div></div>
    <div class="field"><span class="label">写真（3枚まで）</span><div data-photos>${photosHtml()}</div>
      <input type="file" accept="image/*" capture="environment" data-file="camera" hidden>
      <input type="file" accept="image/*" multiple data-file="library" hidden></div>
    <div class="field"><label for="rec-date">日付</label><input id="rec-date" class="input" type="date" value="${esc(draft.date)}" max="${todayStr()}"></div>
    <div class="field"><span class="label">ジャンル</span><div class="genre-pick">
      ${GENRES.map(g => `<button type="button" class="chip-toggle" data-genre-pick="${g.key}" aria-pressed="${draft.genre === g.key}">${genreDot(g.key)}${esc(g.label)}</button>`).join('')}</div></div>
    <div class="field"><span class="label">評価</span><div class="star-input" role="group" aria-label="星の数">
      ${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" class="${draft.stars >= n ? 'on' : ''}" aria-label="星${n}">★</button>`).join('')}</div></div>
    <div class="field"><span class="label">好み</span>
      ${LEVEL_FIELDS.map(([key, label, names]) => `<div class="pref-group"><span class="label">${label}</span><div class="seg" role="group" aria-label="${label}">
        ${names.map((n, i) => `<button type="button" data-level="${key}" data-value="${LEVEL_KEYS[i]}" aria-pressed="${draft[key] === LEVEL_KEYS[i]}">${n}</button>`).join('')}</div></div>`).join('')}
      <p class="muted" style="font-size:14px;margin:0">選んだものをもう一度押すと、選ばない状態に戻ります。</p></div>
    <div class="field"><label for="rec-menu">メニュー名</label><input id="rec-menu" class="input" maxlength="100" value="${esc(draft.menu)}" placeholder="例：特製らーめん"></div>
    <div class="field"><label for="rec-memo">メモ</label><textarea id="rec-memo" class="input" maxlength="2000" placeholder="スープの種類・トッピング・感想など">${esc(draft.memo)}</textarea></div>
    <button type="button" class="btn btn-accent btn-block" data-save>保存する</button>
    ${existing ? '<button type="button" class="btn btn-danger btn-block" style="margin-top:16px" data-delete>この記録を削除する</button>' : ''}`;

  const $p = sel => page.body.querySelector(sel);
  const markDirty = () => { dirty = true; };
  $p('#rec-date').addEventListener('change', e => { draft.date = e.target.value; markDirty(); });
  $p('#rec-menu').addEventListener('input', e => { draft.menu = e.target.value; markDirty(); });
  $p('#rec-memo').addEventListener('input', e => { draft.memo = e.target.value; markDirty(); });
  page.body.querySelectorAll('[data-file]').forEach(input => input.addEventListener('change', async () => {
    const files = [...input.files].slice(0, MAX_PHOTOS - draft.photos.length);
    input.value = '';
    for (const f of files) {
      try { draft.photos.push(await resizePhoto(f)); markDirty(); } catch (e) { toast('写真を読み込めませんでした'); console.warn(e && e.message); }
    }
    $p('[data-photos]').innerHTML = photosHtml();
  }));

  page.body.addEventListener('click', async e => {
    const t = e.target;
    if (t.closest('[data-pick-shop]')) {
      openShopPick({ onPick: id => { setShop(id); markDirty(); $p('[data-shop]').innerHTML = shopHtml(); syncGenre(); } });
      return;
    }
    const ph = t.closest('[data-photo]');
    if (ph) { $p(`[data-file="${ph.dataset.photo}"]`).click(); return; }
    const rm = t.closest('[data-remove-photo]');
    if (rm) { draft.photos.splice(Number(rm.dataset.removePhoto), 1); markDirty(); $p('[data-photos]').innerHTML = photosHtml(); return; }
    const g = t.closest('[data-genre-pick]');
    if (g) { draft.genre = g.dataset.genrePick; markDirty(); syncGenre(); return; }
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
    if (t.closest('[data-save]')) { await busy(t.closest('[data-save]'), save); return; }
    const delBtn = t.closest('[data-delete]');
    if (delBtn) await busy(delBtn, async () => {
      if (!(await confirmDialog({ title: '記録を削除しますか？', message: `${draft.date}「${draft.shopName}」の記録を削除します。元に戻せません。`, ok: '削除する', danger: true }))) return;
      await db.remove('records', draft.id);
      await reloadUserData();
      ctx.refreshShops();
      closePage(page, { force: true });
      toast('記録を削除しました');
    });
  });
  function syncGenre() {
    page.body.querySelectorAll('[data-genre-pick]').forEach(b => b.setAttribute('aria-pressed', b.dataset.genrePick === draft.genre));
  }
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
    await reloadUserData();
    closeAllPages();
    ctx.showTab('records');
    ctx.refreshShops();
    toast('保存しました');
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

// ---------- 設定・このアプリについて ----------
export function openSettings() {
  const page = openPage('settings', '設定・このアプリについて');
  const privacyBtn = ctx.native && ctx.native.privacyOptionsRequired()
    ? '<li><button type="button" class="btn btn-outline btn-block" data-act="privacy-options">広告の同意をやり直す（プライバシー設定）</button></li>' : '';
  const meta = state.dataMeta || {};
  page.body.innerHTML = `
    <h2>記録のバックアップ</h2>
    <p class="muted" style="margin-top:0">記録はこの端末の中だけに保存しています。機種変更のときなどは、ファイルに書き出して、新しい端末で読み込んでください。</p>
    <div class="btn-row"><button type="button" class="btn" data-act="export">書き出す</button>
      <button type="button" class="btn btn-outline" data-act="import">読み込む</button></div>
    <input type="file" accept="application/json,.json" data-import hidden>
    <h2>広告</h2>
    <ul class="settings-list">${privacyBtn}<li>${ctx.native ? 'このアプリは広告（Google AdMob）で運営しています。地図と記録の入力の画面には広告を出しません。' : 'Web 版では広告を出していません。'}</li></ul>
    <h2>データの出典</h2>
    <ul class="info-list">
      <li>お店・地名：© <a href="https://www.openstreetmap.org/copyright" data-external>OpenStreetMap contributors</a>（ODbL）。${meta.osmBase ? `データの時点：${esc(meta.osmBase.slice(0, 10))}` : ''}</li>
      <li>ジャンルと都道府県の割り当ては LLC IRIS が加えたもので、ODbL 1.0 で公開します（公開先は準備中）。</li>
      <li>地図：<a href="https://openfreemap.org/" data-external>© OpenFreeMap</a> <a href="https://www.openmaptiles.org/" data-external>© OpenMapTiles</a> © OpenStreetMap contributors。地図の表示に MapLibre GL JS を使っています。</li>
    </ul>
    <h2>ジャンルについて</h2>
    <p>お店のジャンルは、チェーン名・店名などから当社が自動で付けた<strong>目安</strong>です。分からないお店は「未判定」になります。違うときは、お店の詳細の「ジャンルを直す」で自分の画面だけ直せます。</p>
    <h2>このアプリについて</h2>
    <ul class="settings-list">
      <li><button type="button" class="btn btn-outline btn-block" data-act="privacy">プライバシーポリシー</button></li>
      <li>お問い合わせ：<a href="mailto:${CONTACT}" data-external>${CONTACT}</a></li>
      <li>運営：LLC IRIS</li>
      <li>バージョン：${APP_VERSION}</li>
    </ul>`;
  page.body.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'export') await busy(act, exportData);
    if (act.dataset.act === 'import') page.body.querySelector('[data-import]').click();
    if (act.dataset.act === 'privacy-options') ctx.native.showPrivacyOptions();
    if (act.dataset.act === 'privacy') openPrivacy();
  });
  page.body.querySelector('[data-import]').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importData(await file.text());
  });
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
    const backup = await makeBackup({ records: state.records, myShops: state.myShops, genreFixes: state.genreFixes }, blobToDataUrl);
    const text = JSON.stringify(backup);
    const name = `ramen-junreicho-${todayStr()}.json`;
    if (ctx.native) await ctx.native.shareTextFile(name, text);
    else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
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
          blobs.push(b);
        } catch { badPhotos++; }
      }
      r.photos = blobs;
    }
    await db.putMany('records', data.records);
    await db.putMany('myShops', data.myShops);
    await db.kvSet('genreFixes', { ...state.genreFixes, ...data.genreFixes });
    await reloadUserData();
    ctx.refreshShops();
    toast(`${data.records.length} 件の記録を読み込みました${badPhotos ? `（壊れた写真 ${badPhotos} 枚は読み込みませんでした）` : ''}`, badPhotos ? 4000 : 2200);
    return true;
  } catch (e) {
    console.warn('読み込み：', e && e.message);
    toast('読み込めませんでした');
    return false;
  }
}
