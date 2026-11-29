// らーめん巡礼帖：起動・タブ（地図／リスト／わたしのラーメン帳／図鑑）・絞り込み（docs/design-v2.md）
import { GENRES, COLLECTIBLE_GENRES, GENRE_BY_KEY, genreLabel, genreColor, genreTextColor } from './genres.js';
import { PREFECTURES, prefFullName } from './prefectures.js';
import { RANKS, rankFor, badgesFor } from './rank.js';
import { TOKYO_STATION, formatDistance, distanceKm } from './geo.js';
import { filterShops, sortByDistance, searchByName, activeFilterCount, DEFAULT_FILTER } from './filter.js';
import { openStatus, OPEN_LABEL, todayHoursJa, closedAllDay } from './hours.js';
import { bannerWanted } from './ads-policy.js';
import { groupByMonth, groupByShop, calendarMonth, VIEW_MODES, VIEW_LABELS } from './recordviews.js';
import { state, saveFilter, loadShopData, loadPlaces, reloadUserData, checkRemoteShops } from './state.js';
import { esc, icon, toast, genreChip, shopGenreChips, genreDot, genreBadge, starsHtml, openDialog, openSheet, closeTopDialog, setDialogListener, dialogOpen, photoUrl, releasePhotoUrls, dateShort } from './ui.js';
import { createMap } from './map.js';
import { omikujiChance, useOmikuji, rewardOmikuji, fallbackOmikuji, pickOmikuji, OMIKUJI_LUCK, SKINS, SKIN_BY_KEY } from './rewards.js';
import { initRewards, watchReward, adFreeNow, offerAdFree, skinState, chooseSkin, offerSkin } from './reward-ui.js';
import * as pages from './pages.js';

const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const native = isNative ? await import('./native.js') : null;
document.documentElement.classList.toggle('in-app', isNative);

let currentTab = 'map';
let mapView = null;
let listLimit = 50;
let sheetShopId = null;
const $ = sel => document.querySelector(sel);
const ls = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できない */ } } };

// ---------- 広告：いまの画面に合わせて上部バナーを出す／隠す ----------
function topScreen() { return pages.topPageType() || currentTab; }
function updateBanner() {
  if (!native) return;
  native.setBannerWanted(bannerWanted({ screen: topScreen(), dialogOpen: dialogOpen(), native: true, adFree: adFreeNow() }));
}
setDialogListener(updateBanner);

// ---------- 現在地 ----------
async function getPosition() {
  if (native) return native.getPosition();
  if (!navigator.geolocation) return null;
  return new Promise(resolve => navigator.geolocation.getCurrentPosition(
    p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
    () => resolve(null), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }));
}
async function locate({ quiet = false } = {}) {
  const pos = await getPosition();
  if (!pos) { if (!quiet) toast('現在地を取れませんでした。地名や駅名で探せます'); return false; }
  state.me = pos;
  if (mapView) { mapView.setMe(pos); mapView.flyTo(pos, 14); }
  if (currentTab === 'list') renderList();
  return true;
}
const locationChoice = () => ls.get('rj.location', null);
const setLocationChoice = v => ls.set('rj.location', v);
const origin = () => state.me || (mapView ? mapView.center() : TOKYO_STATION);

// 初回だけ：「現在地を使いますか？」の説明カード
async function askLocationOnce() {
  if (locationChoice()) return;
  const v = await openDialog({
    title: '現在地を使いますか？',
    html: `<div class="loc-icon">${icon('map-pin')}</div><p>近くのラーメン店を地図に出すために、いまいる場所を使います。現在地はこの端末の中で使うだけで、どこにも送りません。</p>
      <p class="muted">使わない場合は東京駅のあたりを表示します。地名や駅名で地図を動かせます。</p>`,
    buttons: [{ label: '使わない', value: 'no', cls: 'btn-outline' }, { label: '現在地を使う', value: 'yes', cls: 'btn-primary' }],
  });
  setLocationChoice(v === 'yes' ? 'yes' : 'no');
  if (v !== 'yes') return;
  // Android の権限の確認まではここで待つ（このあと出るかもしれない広告の同意フォームと重ならないように）。位置の取得は待たない
  if (native) await native.ensureLocationPermission();
  locate();
}

// ---------- タブ ----------
const TITLES = { map: 'らーめん巡礼帖', list: '近くのお店', records: 'わたしのラーメン帳', zukan: '制覇図鑑' };
export function showTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.dataset.tab !== tab; });
  document.querySelectorAll('.tabs button').forEach(b => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#appbar-title').textContent = TITLES[tab];
  $('#appbar-mark').hidden = tab !== 'map';
  document.body.classList.toggle('has-fab', tab === 'records');
  if (tab !== 'map') closeSheet();
  if (tab === 'map' && mapView) requestAnimationFrame(() => mapView.resize());
  if (tab === 'list') renderList();
  if (tab === 'records') renderRecords();
  if (tab === 'zukan') renderZukan();
  updateBanner();
}

// ---------- 絞り込み（地図とリストで共通） ----------
const shopSource = () => (state.filter.showHidden ? state.allShops : state.shops);
const filteredShops = () => filterShops(shopSource(), state.filter, state.summary.shopVisits);
// 件数の札・リストの見出しに出す「いまの絞り込み」の言葉
function filterWords() {
  const f = state.filter, w = [];
  if (f.genres.length) w.push(f.genres.filter(g => g !== 'unknown').map(genreLabel).join('・') || '未判定');
  if (f.visit === 'todo') w.push('まだ行ってない店'); if (f.visit === 'done') w.push('行った店');
  if (f.want) w.push('行きたい店'); if (f.openNow) w.push('営業中');
  return w.join('・');
}
function renderFilters() {
  const { genres } = state.filter;
  const chips = [`<button type="button" class="chip-toggle" data-genre="" aria-pressed="${genres.length === 0}">すべて</button>`]
    .concat(GENRES.map(g => `<button type="button" class="chip-toggle" data-genre="${g.key}" aria-pressed="${genres.includes(g.key)}">${genreDot(g.key)}${esc(g.label)}</button>`));
  document.querySelectorAll('[data-chips]').forEach(el => { const left = el.scrollLeft; el.innerHTML = chips.join(''); el.scrollLeft = left; });
  const count = filteredShops().length, n = activeFilterCount(state.filter);
  document.querySelectorAll('[data-filter-badge]').forEach(b => { b.hidden = !n; b.textContent = n; });
  const words = filterWords();
  $('[data-count-pill]').innerHTML = `${icon('store')}<b>${count.toLocaleString()}</b><span>店</span>${words ? `<span class="cp-w">・${esc(words)}</span>` : ''}`;
}
function setGenreChip(key) {
  const set = new Set(state.filter.genres);
  if (!key) set.clear(); else if (set.has(key)) set.delete(key); else set.add(key);
  state.filter.genres = GENRES.map(x => x.key).filter(k => set.has(k));
}
function applyFilter() { saveFilter(); refreshShops(); }

// 絞り込みシート（下から出る）：行った／まだ／行きたい・営業中・ジャンル・未判定・非表示にした店
async function openFilterSheet() {
  const f = { ...DEFAULT_FILTER, ...state.filter, genres: [...state.filter.genres] };
  const sw = (key, label, sub) => `<div class="switch-row"><div class="txt">${label}${sub ? `<small>${sub}</small>` : ''}</div><button type="button" class="switch" role="switch" data-sw="${key}" aria-checked="false" aria-label="${esc(label)}"></button></div>`;
  const html = `
    <p class="sheet-label">行ったかどうか</p>
    <div class="seg" role="group" aria-label="行ったかどうか">${[['all', 'すべて'], ['todo', 'まだ'], ['done', '行った']].map(([k, l]) => `<button type="button" data-visit="${k}">${l}</button>`).join('')}</div>
    ${sw('want', '「行きたい」の店だけ', 'お店の「行きたい」で印を付けた店')}
    ${sw('openNow', '営業中の店だけ', 'OpenStreetMap に営業時間がある店で判断します')}
    <div data-unknown-hours>${sw('includeUnknownHours', '営業時間が分からない店も表示する', '営業時間が登録されていない店（約8割）')}</div>
    <p class="sheet-label">ジャンル</p>
    <div class="chip-wrap">${GENRES.filter(g => g.key !== 'unknown').map(g => `<button type="button" class="chip-toggle" data-fgenre="${g.key}">${genreDot(g.key)}${esc(g.label)}</button>`).join('')}</div>
    ${sw('unknownShow', '未判定の店を表示する', '名前からジャンルが分からない店')}
    ${sw('showHidden', '非表示にした店を表示する', `閉店などで隠した店（${Object.keys(state.hiddenShops).length}店）`)}`;
  const preview = () => filterShops(f.showHidden ? state.allShops : state.shops, f, state.summary.shopVisits).length;
  const v = await openSheet({
    title: '絞り込み', html,
    buttons: [{ label: '解除する', value: 'reset', cls: 'btn-outline' }, { label: '表示する', value: 'apply', cls: 'btn-primary' }],
    onMount: root => {
      const sync = () => {
        root.querySelectorAll('[data-visit]').forEach(b => b.setAttribute('aria-pressed', b.dataset.visit === f.visit));
        root.querySelectorAll('[data-fgenre]').forEach(b => b.setAttribute('aria-pressed', f.genres.includes(b.dataset.fgenre)));
        const unknownOn = f.genres.filter(g => g !== 'unknown').length ? f.genres.includes('unknown') : f.showUnknown;
        const vals = { want: f.want, openNow: f.openNow, includeUnknownHours: f.includeUnknownHours, unknownShow: unknownOn, showHidden: f.showHidden };
        root.querySelectorAll('[data-sw]').forEach(b => b.setAttribute('aria-checked', !!vals[b.dataset.sw]));
        root.querySelector('[data-unknown-hours]').hidden = !f.openNow;
        const apply = root.querySelector('.btn-row [data-index="1"]');
        if (apply) apply.textContent = `${preview().toLocaleString()} 店を表示する`;
      };
      root.addEventListener('click', e => {
        const vb = e.target.closest('[data-visit]'); if (vb) f.visit = vb.dataset.visit;
        const gb = e.target.closest('[data-fgenre]');
        if (gb) { const k = gb.dataset.fgenre; const set = new Set(f.genres); if (set.has(k)) set.delete(k); else set.add(k); f.genres = GENRES.map(x => x.key).filter(x => set.has(x)); }
        const s = e.target.closest('[data-sw]');
        if (s) {
          const k = s.dataset.sw;
          if (k === 'unknownShow') {
            if (f.genres.filter(g => g !== 'unknown').length) { const on = f.genres.includes('unknown'); f.genres = GENRES.map(x => x.key).filter(x => (x === 'unknown' ? !on : f.genres.includes(x))); }
            else f.showUnknown = !f.showUnknown;
          } else f[k] = !f[k];
        }
        sync();
      });
      sync();
    },
  });
  if (v === 'reset') state.filter = { ...DEFAULT_FILTER };
  else if (v === 'apply') state.filter = f;
  else return;
  applyFilter();
}

// 店・記録・絞り込みが変わったとき：地図・リスト・絞り込みの表示を作り直す
export function refreshShops() {
  renderFilters();
  if (mapView) mapView.setShops(filteredShops());
  if (sheetShopId && !$('#shop-sheet').hidden) openShopCard(sheetShopId);
  if (currentTab === 'list') renderList();
  if (currentTab === 'records') renderRecords();
  if (currentTab === 'zukan') renderZukan();
}

// ---------- 地図 ----------
function initMap() {
  try {
    mapView = createMap($('#map'), {
      center: TOKYO_STATION, zoom: 14,
      onShopClick: id => openShopCard(id),
      onError: () => showMapMessage(),
    });
    mapView.setShops(filteredShops());
  } catch (e) {
    console.warn('地図を作れませんでした：', e && e.message);
    showMapMessage('この端末では地図を表示できませんでした');
  }
}
function showMapMessage(title = '地図の背景を読み込めませんでした') {
  const el = $('#map-message');
  el.innerHTML = `<h3>${esc(title)}</h3><p class="muted">リストと記録は使えます</p><button type="button" class="btn btn-outline" data-goto-tab="list">リストを見る</button>`;
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 8000);
}
// 店の営業時間の行（営業中／準備中／営業時間不明）
export function openLine(shop, { statusOnly = false } = {}) {
  const st = openStatus(shop.hours);
  // 定休日は「本日定休」だけ（「準備中」と「今日 定休」を並べない。準備中は開店前・休憩中の意味に読めるため）
  if (st === 'closed' && closedAllDay(shop.hours)) return '<span class="open-closed">本日定休</span>';
  if (statusOnly) return `<span class="open-${st}">${OPEN_LABEL[st]}</span>`;
  // 日本語で今日の営業時間を出す（読めない書き方は出さない。店の詳しい画面で OSM の文字を見られる）
  const hours = st !== 'unknown' ? esc(todayHoursJa(shop.hours) || '') : '';
  return `<span class="open-${st}">${OPEN_LABEL[st]}</span>${hours && st !== 'unknown' ? ` ${hours}` : ''}`;
}
function visitedLine(shop) {
  if (!shop.visits) return '';
  const last = state.records.filter(r => r.shopId === shop.id).map(r => r.date).sort().pop();
  return `<div class="visited-line"><span class="ck-dot">${icon('check')}</span>${shop.visits}回行った${last ? `（最後 ${dateShort(last)}）` : ''}</div>`;
}
export function shopCardHtml(shop, { sheet = true } = {}) {
  const km = distanceKm(origin(), shop);
  return `${sheet ? '<div class="handle" aria-hidden="true"></div>' : ''}
    <div class="sheet-top"><h2 class="shop-name">${esc(shop.name)}</h2>
      <button type="button" class="icon-btn want-btn" data-action="toggle-want" data-id="${esc(shop.id)}" aria-pressed="${shop.want}" aria-label="行きたい">${icon('bookmark')}</button>
      ${sheet ? `<button type="button" class="icon-btn sheet-close" data-action="close-sheet" aria-label="閉じる">${icon('x')}</button>` : ''}</div>
    <div class="tags mt6">${shopGenreChips(shop, { guess: !shop.fixed && !shop.mine })}
      ${shop.genre === 'unknown' ? `<button type="button" class="btn btn-text" data-action="fix-genre" data-id="${esc(shop.id)}">ジャンルを付ける</button>` : ''}</div>
    <div class="meta"><span>${icon('map-pin')}${esc([prefFullName(shop.pref), formatDistance(km)].filter(Boolean).join('・'))}</span><span>${icon('clock')}${openLine(shop)}</span>
      ${shop.want ? `<span class="want-label">${icon('bookmark')}行きたい</span>` : ''}</div>
    ${visitedLine(shop)}`;
}
function openShopCard(id) {
  const shop = state.shopById.get(id);
  if (!shop) return;
  sheetShopId = id;
  const sheet = $('#shop-sheet');
  sheet.innerHTML = `${shopCardHtml(shop)}
    <div class="sheet-actions">
      <button type="button" class="btn btn-primary" data-action="record-shop" data-id="${esc(shop.id)}">${icon('plus')}記録する</button>
      <button type="button" class="btn btn-outline" data-action="route" data-id="${esc(shop.id)}">${icon('navigation')}ルート</button>
      <button type="button" class="btn btn-outline" data-action="shop-detail" data-id="${esc(shop.id)}">詳しく</button>
    </div>
    ${id === lastOmikujiId ? `<div class="omikuji-again"><button type="button" class="btn btn-text" data-action="omikuji">${icon('sparkles')}おみくじで別の店を引く</button></div>` : ''}`;
  sheet.hidden = false;
  if (mapView) mapView.setSelected(shop);
}
function closeSheet() { const s = $('#shop-sheet'); if (s) s.hidden = true; sheetShopId = null; if (mapView) mapView.setSelected(null); }

// 検索（店名・地名・駅名）
let suggestTimer = null;
async function updateSuggest() {
  const q = $('#map-search').value.trim();
  const box = $('#map-suggest');
  if (!q) { box.hidden = true; return; }
  const places = await loadPlaces();
  // 同じ名前（チェーン店・同名の駅）が並んでも見分けられるよう、近い順にして都道府県と距離を添える
  const pos = origin();
  const shopHits = sortByDistance(searchByName(state.shops, q, s => s.name, 40), pos).slice(0, 6);
  // 地名・駅は名前の合い方の順（同じ名前の駅は近い順）、店は近い順
  const found = searchByName(places, q, p => p.name, 30);
  const rankOf = new Map();
  found.forEach((p, i) => { if (!rankOf.has(p.name)) rankOf.set(p.name, i); });
  const placeHits = found.map(p => ({ shop: p, km: distanceKm(pos, p) }))
    .sort((a, b) => rankOf.get(a.shop.name) - rankOf.get(b.shop.name) || a.km - b.km).slice(0, 6);
  const items = placeHits.map(({ shop: p, km }) => ({ kind: p.kind === 's' ? '駅' : '地名', name: p.name, sub: formatDistance(km), lat: p.lat, lon: p.lon, zoom: 14 }))
    .concat(shopHits.map(({ shop: s, km }) => ({ kind: genreLabel(s.genre), name: s.name, sub: [prefFullName(s.pref), formatDistance(km)].filter(Boolean).join('・'), lat: s.lat, lon: s.lon, zoom: 16, id: s.id })));
  box.innerHTML = items.length
    ? items.map((it, i) => `<li><button type="button" data-suggest="${i}"><span class="kind">${esc(it.kind)}</span><span class="sug-name">${esc(it.name)}</span><span class="sug-sub">${esc(it.sub)}</span></button></li>`).join('')
    : `<li class="empty"><h3>「${esc(q)}」は見つかりませんでした</h3><p>店名の一部や、駅名・地名でも探せます</p><button type="button" class="btn btn-outline" data-action="add-shop">自分で店を追加する</button></li>`;
  box._items = items;
  box.hidden = false;
}
function pickSuggest(i) {
  const box = $('#map-suggest');
  const it = box._items && box._items[i];
  if (!it) return;
  box.hidden = true;
  $('#map-search').blur();
  if (mapView) mapView.flyTo(it, it.zoom);
  if (it.id) setTimeout(() => openShopCard(it.id), 300);
}

// ---------- リスト ----------
function listOrigin() {
  if (state.me) return { pos: state.me, label: '現在地から近い順' };
  if (mapView) return { pos: mapView.center(), label: '地図の中心から近い順' };
  return { pos: TOKYO_STATION, label: '東京駅から近い順' };
}
export function shopRowHtml(shop, km, { attr = 'data-action="shop-detail"' } = {}) {
  const gs = shop.genres || [shop.genre];
  const badge = `${genreBadge(gs[0], { size: 40 })}`.replace('</span>', `${shop.visits ? `<span class="ck">${icon('check')}</span>` : ''}</span>`);
  return `<li><button type="button" class="shop-row" ${attr} data-id="${esc(shop.id)}">${badge}
    <div class="shop-row-main"><div class="shop-row-name">${shop.want ? `${icon('bookmark', 's18')} ` : ''}${esc(shop.name)}</div>
      <div class="shop-row-sub">${esc([gs.map(genreLabel).join('・'), prefFullName(shop.pref), shop.mine ? '自分で追加' : ''].filter(Boolean).join('・'))}</div></div>
    <div class="shop-row-right">${km != null ? `<div class="dist">${formatDistance(km)}</div>` : ''}${shop.visits ? `<div class="cnt">${shop.visits}回</div>` : ''}</div>
  </button></li>`;
}
function renderList() {
  const { pos, label } = listOrigin();
  const q = $('#list-search').value.trim();
  const base = q ? searchByName(filteredShops(), q, s => s.name, 100000) : filteredShops();
  const sorted = sortByDistance(base, pos);
  $('#list-origin').textContent = `${label}・${sorted.length.toLocaleString()} 店${filterWords() ? `（${filterWords()}）` : ''}`;
  $('#shop-list').innerHTML = sorted.length ? sorted.slice(0, listLimit).map(({ shop, km }) => shopRowHtml(shop, km)).join('')
    : `<li class="empty">${icon('search')}<h3>条件に合うお店がありません</h3><p>ジャンルや「まだ／行った」を変えてみてください</p><button type="button" class="btn btn-outline" data-action="reset-filter">絞り込みを解除する</button></li>`;
  $('#list-more').hidden = sorted.length <= listLimit;
}

// ---------- わたしのラーメン帳（記録一覧） ----------
let calYM = null; // カレンダーで見ている月 [年, 月]
const viewMode = () => { const v = ls.get('rj.recordsView', 'grid'); return VIEW_MODES.includes(v) ? v : 'grid'; };
function photoBox(r, { count = true, tag = true } = {}) {
  const photo = r && r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="" loading="lazy">`
    : `<div class="noimg" style="color:${genreColor(r.genre)}">${icon('soup')}<span class="ink">${esc(r.menu || '写真なし')}</span></div>`;
  return `<div class="rec-photo">${photo}${tag ? genreChip(r.genre) : ''}${count && r.photos && r.photos.length > 1 ? `<span class="count">${icon('images')}${r.photos.length}</span>` : ''}</div>`;
}
const recWhen = r => `${dateShort(r.date)}${r.time ? ` ${r.time}` : ''}`;
function renderRecords() {
  releasePhotoUrls(state.records.flatMap(r => r.photos || []));
  const root = $('#records');
  const recs = state.records, s = state.summary;
  if (!recs.length) {
    root.innerHTML = `<div class="empty mt32">${icon('soup')}<h3>最初の一杯を記録しよう</h3><p>写真・好み・点数を残すと、あなたのラーメン帳ができていきます</p>
      <button type="button" class="btn btn-primary" data-action="new-record">${icon('plus')}記録する</button><button type="button" class="btn btn-text" data-goto-tab="map">近くのお店を探す</button></div>`;
    return;
  }
  const mode = viewMode();
  const head = `<div class="rec-summary"><div class="big">${s.total}<small>杯</small></div>
    <div class="detail"><span>${s.shopCount} 店</span>・<span>${s.genresDone.length} ジャンル</span>・<span>${s.prefs.size} 都道府県</span></div></div>
    <div class="view-switch" role="group" aria-label="並べ方">${VIEW_MODES.map(m => `<button type="button" data-view="${m}" aria-pressed="${m === mode}">${VIEW_LABELS[m]}</button>`).join('')}</div>`;
  const notice = ls.get('rj.storageNoticeClosed', '') ? '' : `<div class="card notice">${icon('smartphone')}<div class="txt">記録と写真は<b>この端末の中だけ</b>に保存されています。機種変更の前に書き出してください。<br>
    <button type="button" class="btn btn-text" data-action="open-settings">保存場所とバックアップ ›</button></div>
    <button type="button" class="icon-btn" data-action="close-notice" aria-label="閉じる">${icon('x')}</button></div>`;
  let body = '';
  if (mode === 'grid' || mode === 'list') {
    body = groupByMonth(recs).map(g => `<h2 class="month-head">${esc(g.label)}<small>${g.records.length}杯</small></h2>
      ${mode === 'grid'
        ? `<div class="rec-grid">${g.records.map(r => `<button type="button" class="rec-tile" data-action="record-detail" data-id="${esc(r.id)}">${photoBox(r)}
            <div class="name">${esc(r.shopName || '（店名なし）')}</div><div class="when">${esc(recWhen(r))}${r.stars ? ` ${icon('star', 'fill')}${r.stars}` : ' 未評価'}</div></button>`).join('')}</div>`
        : `<div class="rec-rows">${g.records.map(r => `<button type="button" class="rec-row" data-action="record-detail" data-id="${esc(r.id)}">${photoBox(r, { count: false, tag: false })}
            <div class="main"><div class="name">${esc(r.shopName || '（店名なし）')}</div><div class="line2">${genreChip(r.genre)}${starsHtml(r.stars)}<span>${esc(recWhen(r))}</span></div>
            ${r.menu ? `<div class="sub">${esc(r.menu)}</div>` : ''}</div></button>`).join('')}</div>`}`).join('');
  } else if (mode === 'shop') {
    body = `<h2 class="month-head">お店ごと<small>${s.shopCount}店</small></h2><div class="rec-rows">${groupByShop(recs).map(g => {
      const r = g.cover || g.records[0];
      return `<button type="button" class="rec-row" ${g.shopId && state.shopById.has(g.shopId) ? `data-action="shop-detail" data-id="${esc(g.shopId)}"` : `data-action="record-detail" data-id="${esc(g.records[0].id)}"`}>${photoBox(r, { count: false, tag: false })}
        <div class="main"><div class="name">${esc(g.shopName || '（店名なし）')}</div><div class="line2"><span class="count-accent">${g.count}回</span><span>最後 ${esc(dateShort(g.last))}</span></div></div></button>`;
    }).join('')}</div>`;
  } else {
    if (!calYM) { const d = (recs[0].date || '').split('-').map(Number); calYM = d[0] ? [d[0], d[1]] : [new Date().getFullYear(), new Date().getMonth() + 1]; }
    const [y, m] = calYM;
    const weeks = calendarMonth(y, m, recs);
    const monthCount = recs.filter(r => r.date.startsWith(`${y}-${String(m).padStart(2, '0')}`)).length;
    body = `<div class="cal"><div class="cal-head"><button type="button" class="icon-btn" data-cal="-1" aria-label="前の月">${icon('chevron-left')}</button>
      <h3>${y}年${m}月 <small class="sub">${monthCount}杯</small></h3><button type="button" class="icon-btn" data-cal="1" aria-label="次の月">${icon('chevron-right')}</button></div>
      <div class="cal-grid">${['月', '火', '水', '木', '金', '土', '日'].map(w => `<div class="cal-wd">${w}</div>`).join('')}
      ${weeks.flat().map(d => {
        const r = d.records[0];
        const inner = r ? (r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="">` : `<span class="bowl">${icon('soup')}</span>`) : '';
        return `<button type="button" class="cal-day${d.inMonth ? '' : ' out'}${r ? ' has' : ''}" ${r ? `data-cal-day="${d.date}"` : 'tabindex="-1"'} aria-label="${d.date}${r ? ` ${d.records.length}杯` : ''}"><span class="d">${d.day}</span>${inner}${d.records.length > 1 ? `<span class="n">${d.records.length}</span>` : ''}</button>`;
      }).join('')}</div></div>`;
  }
  root.innerHTML = head + notice + body;
}
async function openCalendarDay(date) {
  const list = state.records.filter(r => r.date === date);
  if (list.length === 1) return pages.openRecordDetail(list[0].id);
  const v = await openSheet({ title: `${dateShort(date)}の記録`, html: `<div class="rec-rows flush">${list.map(r => `<button type="button" class="rec-row" data-value="${esc(r.id)}">${photoBox(r, { count: false, tag: false })}<div class="main"><div class="name">${esc(r.shopName)}</div><div class="line2">${genreChip(r.genre)}${starsHtml(r.stars)}</div></div></button>`).join('')}</div>` });
  if (v) pages.openRecordDetail(v);
}

// ---------- 図鑑 ----------
// 現在地の近く（3km）にある、そのジャンルの店の数（現在地が無いときは null）
function nearCount(key) {
  if (!state.me) return null;
  return state.shops.filter(s => (s.genres || [s.genre]).includes(key) && distanceKm(state.me, s) <= 3).length;
}
const PREF_REGIONS = [['北海道・東北', 1, 7], ['関東', 8, 14], ['中部', 15, 23], ['近畿', 24, 30], ['中国', 31, 35], ['四国', 36, 39], ['九州・沖縄', 40, 47]];
function renderZukan() {
  const s = state.summary;
  const { rank, next, toNext } = rankFor(s.total);
  const prevMin = rank ? rank.min : 0;
  const pct = next ? Math.round((s.total - prevMin) / (next.min - prevMin) * 100) : 100;
  const idx = rank ? RANKS.indexOf(rank) : -1;
  const badges = badgesFor(s);
  const skin = SKIN_BY_KEY[skinState().selected] || SKINS[0];
  const rankHtml = `<section class="rank-card skin-${skin.key}" aria-label="番付">${skin.title ? `<div class="skin-title">${icon('sparkles', 's18')}${esc(skin.title)}</div>` : ''}<div class="row"><div><div class="lbl">いまの番付</div><div class="rank">${rank ? esc(rank.name) : '番付外'}</div></div>
      <div class="cups">これまで<br><b>${s.total}</b> 杯・<b>${s.shopCount}</b> 店</div></div>
    <div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
    <div class="next">${next ? `次の「${esc(next.name)}」まで あと ${toNext} 杯` : '最高位です。おめでとうございます！'}</div>
    <div class="steps" aria-hidden="true">${RANKS.map((r, i) => `<span class="${i < idx ? 'done' : i === idx ? 'now' : ''}"></span>`).join('')}</div>
    ${s.total ? '' : `<p class="mt8">1杯記録すると「序ノ口」です</p><button type="button" class="btn" data-action="new-record">${icon('plus')}記録する</button>`}</section>`;
  const stat = (k, ic, v, of, target) => `<button type="button" class="stat" data-scroll="${target}"><div class="k">${icon(ic)}${k}</div><div class="v">${v}${of ? `<small>/${of}</small>` : ''}</div></button>`;
  const statsHtml = `<div class="stats">${stat('ジャンル', 'soup', s.genresDone.length, COLLECTIBLE_GENRES.length, 'z-genre')}${stat('都道府県', 'map-pin', s.prefs.size, 47, 'z-pref')}
    ${stat('店', 'store', s.shopCount, '', 'z-pref')}${stat('バッジ', 'medal', badges.filter(b => b.earned).length, badges.length, 'z-badge')}</div>`;
  const left = COLLECTIBLE_GENRES.length - s.genresDone.length;
  const genreCards = COLLECTIBLE_GENRES.map(key => {
    const g = GENRE_BY_KEY[key], n = s.genreCounts[key] || 0, near = n ? null : nearCount(key);
    return `<button type="button" class="genre-card${n ? '' : ' locked'}" data-genre-card="${key}">${genreBadge(key, { size: 44, done: n > 0 })}
      <div><div class="gname">${esc(g.label)}</div><div class="gcount">${n ? `${n}杯` : `まだ${near != null ? `<span class="gnear">近くに${near}店</span>` : ''}`}</div></div></button>`;
  }).join('');
  const genreHtml = `<section id="z-genre" aria-label="ジャンル図鑑"><div class="sec-head"><h2>ジャンル図鑑</h2><span class="note${left ? '' : ' done'}">${left ? `あと${left}つで「全ジャンル制覇」` : '全ジャンル制覇！'}</span></div>
    <div class="genre-grid">${genreCards}</div></section>`;
  // 地方ごとに並べる（13列のタイル地図は 375px の幅に入らないため）
  const regions = PREF_REGIONS.map(([name, from, to]) => `<div class="pref-region"><span class="rname">${name.replace('・', '・<wbr>')}</span><div class="tiles">${PREFECTURES.filter(p => p.code >= from && p.code <= to)
    .map(p => `<div class="pref-tile${s.prefs.has(p.code) ? ' done' : ''}" title="${esc(prefFullName(p.code))}${s.prefShopCounts[p.code] ? ` ${s.prefShopCounts[p.code]}店` : ''}">${esc(p.name)}</div>`).join('')}</div></div>`).join('');
  const top = Object.entries(s.prefShopCounts).sort((a, b) => b[1] - a[1] || (s.prefCups[b[0]] || 0) - (s.prefCups[a[0]] || 0)).slice(0, 5);
  const prefHtml = `<section id="z-pref" aria-label="都道府県の制覇"><div class="sec-head"><h2>都道府県の制覇</h2><span class="note">${s.prefs.size}/47・${s.shopCount}店</span></div>
    <div class="card pad12"><div class="pref-regions">${regions}</div>
    ${top.length ? `<ul class="pref-top">${top.map(([code, n]) => `<li><span>${esc(prefFullName(Number(code)))}</span><span><b>${n}</b>店（${s.prefCups[code] || 0}杯）</span></li>`).join('')}</ul>` : '<p class="sub">記録したお店の場所で数えます</p>'}</div></section>`;
  const badgeHtml = `<section id="z-badge" aria-label="バッジ"><div class="sec-head"><h2>バッジ</h2><span class="note">${badges.filter(b => b.earned).length}/${badges.length}</span></div>
    <ul class="badge-grid">${badges.map(b => `<li class="badge${b.earned ? ' earned' : ''}"><span class="b-ic">${icon(b.icon)}</span><span class="b-name">${esc(b.label)}</span><span class="b-left">${b.earned ? '取った！' : esc(b.left)}</span></li>`).join('')}</ul></section>`;
  // きせかえ（広告を見て1つずつ開ける。基本の機能は縛らない）
  const skinBtn = `<div class="skin-row"><button type="button" class="btn btn-text" data-action="skins">${icon('palette')}きせかえ・称号</button></div>`;
  $('#zukan').className = `wrap skin-${skin.key}`;
  $('#zukan').innerHTML = rankHtml + skinBtn + statsHtml + genreHtml + prefHtml + badgeHtml;
}
// ジャンルのシート：ひとこと・自分の記録・このジャンルの店を地図で探す
async function openGenreSheet(key) {
  const g = GENRE_BY_KEY[key];
  const mine = state.records.filter(r => r.genre === key);
  const v = await openSheet({
    title: g.label,
    html: `<div class="card-row genre-sheet-head">${genreBadge(key, { size: 56 })}<p>${esc(g.note)}</p></div>
      ${mine.length ? `<p class="sheet-label">自分の記録（${mine.length}杯）</p><div class="photo-strip">${mine.map(r => `<button type="button" data-value="rec:${esc(r.id)}" aria-label="${esc(r.shopName)}">${r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="">` : icon('soup')}</button>`).join('')}</div>` : '<p class="muted">まだ食べていません。</p>'}`,
    buttons: [{ label: 'このジャンルの店を地図で探す', value: 'map', cls: 'btn-primary', icon: 'map' }],
  });
  if (v === 'map') { state.filter.genres = [key]; applyFilter(); pages.closeAllPages(); showTab('map'); }
  else if (v && v.startsWith('rec:')) pages.openRecordDetail(v.slice(4));
}

// ---------- 画面の操作をまとめて受ける ----------
async function onClick(e) {
  const tabBtn = e.target.closest('.tabs button[data-tab], [data-goto-tab]');
  if (tabBtn) { pages.closeAllPages(); return showTab(tabBtn.dataset.tab || tabBtn.dataset.gotoTab); }
  if (e.target.closest('[data-open-filter]')) return openFilterSheet();
  const chip = e.target.closest('[data-chips] [data-genre]');
  if (chip) { setGenreChip(chip.dataset.genre); return applyFilter(); }
  const sug = e.target.closest('[data-suggest]');
  if (sug) return pickSuggest(Number(sug.dataset.suggest));
  const ext = e.target.closest('a[data-external]');
  if (ext) { e.preventDefault(); return openExternal(ext.href); }
  const view = e.target.closest('[data-view]');
  if (view) { ls.set('rj.recordsView', view.dataset.view); return renderRecords(); }
  const cal = e.target.closest('[data-cal]');
  if (cal) { let [y, m] = calYM; m += Number(cal.dataset.cal); if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } calYM = [y, m]; return renderRecords(); }
  const day = e.target.closest('[data-cal-day]');
  if (day) return openCalendarDay(day.dataset.calDay);
  const gc = e.target.closest('[data-genre-card]');
  if (gc) return openGenreSheet(gc.dataset.genreCard);
  const sc = e.target.closest('[data-scroll]');
  if (sc) { const t = document.getElementById(sc.dataset.scroll); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return undefined; }
  const act = e.target.closest('[data-action]');
  if (!act) return undefined;
  const id = act.dataset.id;
  switch (act.dataset.action) {
    case 'close-sheet': return closeSheet();
    case 'shop-detail': return pages.openShop(id);
    case 'record-shop': return pages.openRecordEdit({ shopId: id });
    case 'new-record': return pages.openShopPick({});
    case 'omikuji': return openOmikuji();
    case 'ad-free': return offerAdFree();
    case 'skins': return openSkinSheet();
    case 'route': return openRoute(state.shopById.get(id));
    case 'record-detail': return pages.openRecordDetail(id);
    case 'add-shop': $('#map-suggest').hidden = true; return pages.openShopAdd({});
    case 'hide-shop': return pages.hideShop(id).then(ok => { if (ok) closeSheet(); });
    case 'fix-genre': return pages.fixGenreById(id);
    case 'toggle-want': return pages.toggleWant(id);
    case 'reset-filter': state.filter = { ...DEFAULT_FILTER }; return applyFilter();
    case 'open-settings': return pages.openSettings();
    case 'close-notice': ls.set('rj.storageNoticeClosed', '1'); return renderRecords();
    default: return undefined;
  }
}

// 外のページ・アプリで開く（Android では Capacitor がブラウザ・地図アプリに渡す）
export function openExternal(url) {
  if (!/^(https?:|mailto:)/.test(url)) return;
  if (native) window.location.href = url; else window.open(url, '_blank', 'noopener');
}
// ルート：店の位置だけを Google マップに渡す（現在地は送らない。経路の出発地は地図アプリ側で決まる）
export function openRoute(shop) {
  if (!shop) return;
  openExternal(`https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lon}`);
}

// ---------- ラーメンおみくじ（今日の一杯） ----------
// 近くのまだ行っていない店から1軒。1日1回は無料、引き直しは広告を見て1回（rewards.js）
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const readOmikuji = () => { try { return JSON.parse(localStorage.getItem('rj.omikuji')); } catch { return null; } };
const writeOmikuji = v => { try { localStorage.setItem('rj.omikuji', JSON.stringify(v)); } catch { /* 保存できない */ } };
let lastOmikujiId = null;
async function openOmikuji() {
  const day = todayKey();
  let st = readOmikuji(), note = '';
  if (omikujiChance(st, day) === 'none') {
    const r = await watchReward({ title: 'おみくじを引き直す', gift: '「今日の一杯」をもう1回引けます。', ok: '広告を見て引き直す' });
    if (r === 'cancel' || r === 'dismissed') return;
    if (r === 'unavailable') {
      const fb = fallbackOmikuji(st, day);
      if (!fb) { toast('今は広告を用意できません。また明日引いてください'); return; }
      note = '今は広告を用意できないので、今日は1回だけ無料で引き直しました。';
      st = fb;
    } else st = rewardOmikuji(st, day);
    writeOmikuji(st);
  }
  const shop = pickOmikuji(state.shops, { genres: state.filter.genres, visits: state.summary.shopVisits, distance: s => distanceKm(origin(), s), exclude: lastOmikujiId });
  if (!shop) { toast('近くに、まだ行っていない店が見つかりませんでした'); return; }
  writeOmikuji(useOmikuji(st, day));
  lastOmikujiId = shop.id;
  const luck = OMIKUJI_LUCK[Math.floor(Math.random() * OMIKUJI_LUCK.length)];
  if (currentTab !== 'map') showTab('map');
  if (mapView) mapView.flyTo(shop, Math.max(15, mapView.map.getZoom()));
  openShopCard(shop.id);
  toast(`${note}おみくじ ${luck}：今日の一杯は「${shop.name}」`, note ? 5000 : 4000);
}

// ---------- 図鑑のきせかえ ----------
async function openSkinSheet() {
  const st = skinState();
  const v = await openSheet({
    title: 'きせかえ・称号',
    html: `<p class="sub mb12">番付のカードと図鑑の色が変わり、特別な称号が付きます。広告を見て1つずつ開けられます（記録や図鑑の機能は、きせかえが無くても全部使えます）。</p>
      <div class="skin-list">${SKINS.map(k => {
        const open = k.key === 'default' || st.unlocked.includes(k.key);
        return `<button type="button" class="skin-item skin-${k.key}" data-value="${k.key}" aria-pressed="${st.selected === k.key}"><span class="swatch" aria-hidden="true"></span>
          <span class="txt"><b>${esc(k.label)}</b>${k.title ? `<small>称号「${esc(k.title)}」</small>` : '<small>はじめの色</small>'}</span>
          <span class="state">${st.selected === k.key ? `${icon('check', 's18')}使用中` : open ? '使う' : `${icon('gift', 's18')}広告を見て開ける`}</span></button>`;
      }).join('')}</div>`,
  });
  if (!v) return;
  const skin = SKIN_BY_KEY[v];
  if (!skin) return;
  if (skin.key === 'default' || st.unlocked.includes(skin.key)) chooseSkin(skin.key);
  else await offerSkin(skin);
}

// 戻る：ダイアログ・シート → 候補 → 重ねたページ → 店カード → 地図タブ の順に1つ閉じる。閉じるものが無ければ false
function goBackInApp() {
  if (closeTopDialog()) return true;
  const box = $('#map-suggest');
  if (!box.hidden) { box.hidden = true; return true; }
  if (pages.closeTopPage()) return true;
  const sheet = $('#shop-sheet');
  if (!sheet.hidden) { closeSheet(); return true; }
  if (currentTab !== 'map') { showTab('map'); return true; }
  return false;
}
// Android の戻るボタン：アプリの中で戻れなければ終了
function onBack() { if (!goBackInApp()) native.exitApp(); }
// Web 版のブラウザの「戻る」：履歴に1つ印を積んでおき、戻るが押されたらアプリの中で戻って印を積み直す。
// アプリの中で戻るものが無ければ、そのままブラウザで前のページへ
function setupWebBack() {
  const mark = () => history.pushState({ rj: 'back' }, '');
  if (!(history.state && history.state.rj === 'back')) mark();
  window.addEventListener('popstate', () => {
    if (goBackInApp()) mark(); else history.back();
  });
}

// ---------- 起動 ----------
async function start() {
  initRewards({ native, updateBanner, onSkinChange: () => { if (currentTab === 'zukan') renderZukan(); } });
  pages.init({ adFreeNow, offerAdFree, setMapDark: dark => { if (mapView) mapView.setDark(dark); }, native, isNative, refreshShops, showTab, updateBanner, currentScreen: topScreen, openExternal, openRoute, locate, currentPos: origin, shopCardHtml, shopRowHtml, openLine });
  document.addEventListener('click', onClick);
  $('#menu-btn').addEventListener('click', () => pages.openSettings());
  $('#locate-btn').addEventListener('click', () => { setLocationChoice('yes'); locate(); });
  $('#fab-record').addEventListener('click', () => pages.openShopPick({}));
  $('#list-more').addEventListener('click', () => { listLimit += 50; renderList(); });
  let listTimer = null;
  $('#list-search').addEventListener('input', () => { clearTimeout(listTimer); listTimer = setTimeout(() => { listLimit = 50; renderList(); }, 200); });
  const search = $('#map-search');
  search.addEventListener('input', () => { clearTimeout(suggestTimer); suggestTimer = setTimeout(updateSuggest, 150); });
  search.addEventListener('focus', () => { loadPlaces(); if (search.value.trim()) updateSuggest(); });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); updateSuggest().then(() => pickSuggest(0)); } });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.search-row')) $('#map-suggest').hidden = true; });
  if (native) native.onBackButton(onBack); else setupWebBack();
  // プライバシーポリシー（アプリの中の枠）からの「このリンクを開いて」
  window.addEventListener('message', e => {
    if (e.origin === location.origin && e.data && typeof e.data.rjOpenExternal === 'string') openExternal(e.data.rjOpenExternal);
  });

  // 地図（スタイルの読み込み）と店のデータの読み込みを同時に始める（起動して3秒以内に店を出すため）
  initMap();
  showTab('map');
  const dataReady = loadShopData()
    .catch(e => { toast('お店のデータを読み込めませんでした'); console.warn(e && e.message); })
    .then(() => reloadUserData())
    .then(() => refreshShops());
  // 店のデータの最新版（週1回 OSM から作り直したもの）を、起動時に1日1回まで裏で確かめる。新しければ切り替える
  // 地図の画像の読み込みと通信を取り合わないよう、少し待ってから
  dataReady.then(() => new Promise(r => setTimeout(r, 6000))).then(() => checkRemoteShops())
    .then(updated => { if (updated) { refreshShops(); toast('お店のデータを最新にしました'); } });
  // 2回目以降の起動で「現在地を使う」なら、広告の準備を待たずに現在地を取りにいく
  if (locationChoice() === 'yes') locate({ quiet: true });
  // 初回は「現在地を使いますか？」をすぐ出す（広告の準備は待たない。地図の画面にはもともと広告を出さない）
  const cardDone = locationChoice() ? Promise.resolve() : askLocationOnce();
  // 広告の同意（UMP。必要な地域だけ）と初期化は裏で進める。同意フォームは説明カードと権限の確認が終わってから出す
  const adsReady = native ? native.initAds({ beforeConsentForm: () => cardDone }) : Promise.resolve();
  // 入力中の記録の下書きがあれば、入力画面に戻す（カメラの間に Android がアプリを終了したときなど）。
  // そのあとに届くカメラの結果（appRestoredResult）は、その入力画面の写真に足す
  await dataReady;
  const saved = await pages.loadRecordDraft();
  if (saved && saved.draft) { pages.openRecordEdit({ restore: saved }); toast('入力中の記録を戻しました'); }
  if (native) native.onRestoredPhoto(photo => pages.addPhotoToOpenEdit(photo));
  await Promise.all([cardDone, adsReady]);
  pages.preloadInterstitialIfDue();
}
start().catch(e => console.warn('起動できませんでした：', e && e.message));

// 動作確認用（Playwright・エミュレーターの確認スクリプトが状態を読む）
window.__rj = { state, adDebug: () => (native ? native.adDebug() : null), showTab, mapView: () => mapView };
