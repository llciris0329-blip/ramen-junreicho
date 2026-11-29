// 上に重ねるページ：店の詳細・ジャンルの付け直し・行きたい・非表示・店選び・店の追加（docs/design-v2.md 3-3・3-6・3-7）
import { GENRES, genreLabel } from '../genres.js';
import { PREFECTURES, prefFullName } from '../prefectures.js';
import { distanceKm, formatDistance } from '../geo.js';
import { sortByDistance, searchByName } from '../filter.js';
import { sanitizeShop } from '../backup.js';
import { SOUP_STYLES, normalizeGenres, normalizeSoup } from '../shopdata.js';
import { state, reloadUserData, rebuildShops } from '../state.js';
import { esc, icon, toast, genreDot, openDialog, openSheet, confirmDialog, photoUrl, busy, dateShort } from '../ui.js';
import * as db from '../db.js';
import { formatHoursJa } from '../hours.js';
import { closePage, closePagesOfType, ctx, newId, openPage, refreshOpenPages, row } from './core.js';
import { openRecordEdit } from './record.js';

// ---------- 店 ----------
// 営業時間を日本語で、曜日のまとまりごとに1行。読めない書き方は OSM の文字を出さず、店の情報を見てもらう
const HOURS_UNKNOWN = '<span class="muted">営業時間はお店の情報をご確認ください</span>';
const hoursHtml = (s, statusHtml) => { const ja = s.hours && formatHoursJa(s.hours); return ja ? `${statusHtml}<br>${ja.split('／').map(esc).join('<br>')}` : HOURS_UNKNOWN; };
export function openShop(id) {
  if (!state.shopById.get(id)) return;
  const page = openPage('shop', 'お店の詳細');
  const render = () => {
    const s = state.shopById.get(id);
    if (!s) { closePage(page, { force: true }); return; }
    const mine = state.records.filter(r => r.shopId === id);
    const km = distanceKm(ctx.currentPos(), s);
    page.body.innerHTML = `${ctx.shopCardHtml(s, { sheet: false })}
      <div class="sheet-actions wide-first">
        <button type="button" class="btn btn-primary" data-act="record">${icon('plus')}記録する</button>
        <button type="button" class="btn btn-outline" data-act="route">${icon('navigation')}ルート</button></div>
      <section class="section"><h2>このお店の記録<small>${mine.length}杯</small></h2>
        ${mine.length ? `<div class="photo-strip">${mine.map(r => `<button type="button" data-action="record-detail" data-id="${esc(r.id)}" aria-label="${esc(dateShort(r.date))}の記録">${r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="">` : icon('soup')}</button>`).join('')}</div>`
          : `<div class="card empty pad16"><p>まだ記録がありません</p><button type="button" class="btn btn-outline" data-act="record">この店の一杯を記録する</button></div>`}</section>
      <section class="section"><h2>お店の情報</h2><div class="rows">
        ${row('clock', '営業時間', hoursHtml(s, ctx.openLine(s, { statusOnly: true })))}
        ${s.web ? `<a class="row" href="${esc(s.web)}" data-external>${icon('globe')}<span class="k">Webサイト</span><span class="v">${esc(s.web.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</span>${icon('chevron-right', 'chev')}</a>` : ''}
        ${row('map-pin', '場所', esc([prefFullName(s.pref), `ここから${formatDistance(km)}`].filter(Boolean).join('・')))}
        ${row('soup', 'ジャンル', `${esc((s.genres || [s.genre]).map(genreLabel).join('・'))}${!s.fixed && !s.mine ? '<span class="sub">（目安）</span>' : ''}`, { attrs: 'data-act="genre" aria-label="ジャンルを直す"', chev: true })}
        ${(s.genres || []).includes('iekei') ? `<div class="row wrap">${icon('flame')}<span class="k">スープ</span><span class="sub">家系の作り方（自分で付ける）</span>
          <div class="seg full" role="group" aria-label="スープの作り方">${Object.entries(SOUP_STYLES).map(([k, l]) => `<button type="button" data-soup="${k}" aria-pressed="${s.soup === k}">${esc(l)}</button>`).join('')}</div></div>` : ''}
        ${row('bookmark', '行きたい', s.want ? '<b class="want-label">行きたいリストに入っています</b>' : '<span class="muted">入っていません</span>', { attrs: `data-action="toggle-want" data-id="${esc(id)}"`, chev: true })}
      </div></section>
      <section class="section"><h2>そのほか</h2><div class="rows">
        ${s.mine ? '' : row('eye-off', '', s.hidden ? 'この店を表示に戻す' : 'この店を非表示にする（閉店など）', { attrs: s.hidden ? `data-act="unhide"` : `data-action="hide-shop" data-id="${esc(id)}"`, chev: true })}
        ${s.mine ? '' : row('circle-help', '', 'この店の情報が違うとき（OSM で直す方法）', { attrs: 'data-act="osm"', chev: true })}
        ${s.mine ? row('trash-2', '', '自分で追加した店を削除する', { attrs: 'data-act="delete-shop"', chev: true, cls: 'danger' }) : ''}
      </div>
      <p class="sub mt12">データ：© OpenStreetMap contributors（ODbL）。ジャンルは店名などから付けた目安です。</p></section>`;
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
  const html = `<p class="muted mb12">いまの目安：${esc(genreLabel(shop.guess))}。この店のジャンルを選んでください（複数可）。</p><div class="chip-wrap">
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
  closePagesOfType('shop');
  toast('非表示にしました（設定から元に戻せます）');
  return true;
}
export async function unhideShop(id) {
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
      <ol class="bullets mb12">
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
      html = (recent.length ? `<li class="list-head pick-head">最近行ったお店</li>${recent.map(id => { const s = state.shopById.get(id); return ctx.shopRowHtml(s, distanceKm(pos, s), { attr }); }).join('')}` : '')
        + `<li class="list-head pick-head">${state.me ? '現在地' : '地図の中心'}から近いお店</li>`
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
    <div class="card m16"><div class="card-row">${icon('store')}<div class="grow">見つからないときは</div><button type="button" class="btn btn-outline" data-add>自分で店を追加する</button></div></div>`;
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
    <div class="field mt16"><label for="add-name">店名</label><input id="add-name" class="input" maxlength="100" autocomplete="off"></div>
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
