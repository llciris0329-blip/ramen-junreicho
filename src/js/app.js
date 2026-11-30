// らーめん巡礼帖：起動・タブ（地図／リスト／わたしのラーメン帳／図鑑）・絞り込み（docs/design-v2.md）
import { GENRES, genreLabel } from './genres.js';
import { prefFullName } from './prefectures.js';
import { TOKYO_STATION, formatDistance, distanceKm } from './geo.js';
import { filterShops, sortByDistance, searchByName, activeFilterCount, DEFAULT_FILTER } from './filter.js';
import { openStatus, OPEN_LABEL, todayHoursJa, closedAllDay } from './hours.js';
import { bannerWanted } from './ads-policy.js';
import { state, saveFilter, loadShopData, loadPlaces, reloadUserData, checkRemoteShops } from './state.js';
import { setBackdropGuard, esc, icon, toast, shopGenreChips, genreDot, genreBadge, openDialog, openSheet, closeTopDialog, setDialogListener, dialogOpen, dateShort } from './ui.js';
import { createMap } from './map.js';
import { initRewards, adFreeNow, offerAdFree, applySkins } from './reward-ui.js';
import * as pages from './pages.js';
import { renderRecords, openCalendarDay, shiftCalendar } from './screens/records.js';
import { renderZukan, openGenreSheet, initZukan } from './screens/zukan.js';
import { openSkinSheet, initSkins, activeSkinList } from './screens/skins.js';
import { openOmikuji, isOmikujiShop, initOmikuji, renderOmikuji } from './screens/omikuji.js';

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
let adFreeView = false; // いまの画面で「広告なし」として扱うか（タブを替えたとき・起動時に決め直す）
// 指の操作：最後に触った時刻と、いま触れているか（バナーを出し直してよいかの判断に使う）
const touch = { down: false, at: 0 };
const BANNER_SHOW_DELAY_MS = 1000;
for (const [ev, down] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) {
  window.addEventListener(ev, () => { touch.down = down; touch.at = Date.now(); }, true);
}
// バナーを出し直すまで、あと何ミリ秒待つか（0 なら出してよい）。指が触れている間・最後の操作から1秒たつまでは出さない
export function bannerShowWait(now = Date.now()) {
  if (touch.down) return 250;
  return Math.max(0, touch.at + BANNER_SHOW_DELAY_MS - now);
}
function updateBanner() {
  if (!native) return;
  const screen = topScreen();
  // 地図：バナーは検索欄とジャンルの段の下に、すき間をあけて置き、場所は常にあけておく（地図を動かさない）。
  // 店カードは地図の下、検索の候補はバナーの下から出すので重ならず、バナーはそのまま。ダイアログ・シートの間だけ隠す（場所はあけたまま）
  // 24時間広告なしが切れても、その場ではバナーを出さない（次にタブを替えたとき・次の起動から。QA 13回目 低-1）
  if (adFreeNow()) adFreeView = true;
  const adFree = adFreeView;
  const offset = screen === 'map' ? mapBannerOffset() : 0;
  const eligible = bannerWanted({ screen, native: true, adFree });
  native.setBannerWanted(bannerWanted({ screen, dialogOpen: dialogOpen(), native: true, adFree }), { offset, eligible });
}
function mapBannerOffset() {
  const head = document.querySelector('.appbar'), chips = document.querySelector('#screen-map [data-chips]');
  if (!head || !chips) return 0;
  return chips.getBoundingClientRect().bottom - head.getBoundingClientRect().bottom + native.BANNER_GAP;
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
const TITLES = { map: 'らーめん巡礼帖', list: '近くのお店', records: 'わたしのラーメン帳', zukan: '制覇図鑑', omikuji: 'ラーメンおみくじ' };
export function showTab(tab) {
  currentTab = tab;
  adFreeView = adFreeNow();
  // バナーの場所をあけるかは、タブを替えたとき（と起動時）にだけ決め直す。ほかの操作では中身の位置を変えない
  if (native) native.setBannerReserve(!adFreeView && !native.adsUnavailable());
  // きせかえの期限が切れていたら元に戻す（タブを替えるたびに確かめる）
  const eff = applySkins();
  if (mapView) mapView.setPinStyle(eff.pin);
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
  if (tab === 'omikuji') renderOmikuji();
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
  if (currentTab === 'omikuji') renderOmikuji();
}

// ---------- 地図 ----------
function initMap() {
  try {
    mapView = createMap($('#map'), {
      center: TOKYO_STATION, zoom: 14,
      onShopClick: id => openShopCard(id),
      onError: () => showMapMessage(),
      pinStyle: applySkins().pin,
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
    ${isOmikujiShop(id) ? `<div class="omikuji-again"><button type="button" class="btn btn-text" data-action="omikuji">${icon('sparkles')}おみくじで別の店を引く</button></div>` : ''}`;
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
  // 地図のバナーの場所をあけているときは、候補をバナーの下（地図の上の端）から出す（バナーに重ねない）
  const adMap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ad-map')) || 0;
  box.style.top = adMap ? `${Math.round($('.mapwrap').getBoundingClientRect().top - $('#screen-map .search-row').getBoundingClientRect().top)}px` : '';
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
  if (cal) return shiftCalendar(Number(cal.dataset.cal));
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

// きせかえを変えたとき：見た目を描き直す
function onSkinChange() {
  const eff = applySkins();
  if (mapView) mapView.setPinStyle(eff.pin);
  // 図鑑はいちばん上（番付のカード）を見せる。受け取りのお知らせは上の帯の下に出し、番付のカード（押す所が無い）の上に重ねる
  if (currentTab === 'zukan') { renderZukan(); $('#screen-zukan').scrollTop = 0; }
  if (currentTab === 'records') renderRecords();
  if (currentTab === 'omikuji') renderOmikuji();
  pages.refreshOpenPages();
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
  initZukan({ applyFilter, showTab, isNative });
  initSkins({ isNative });
  initOmikuji({ currentTab: () => currentTab, mapView: () => mapView, openShopCard, origin, showTab, locate: () => { setLocationChoice('yes'); return locate(); }, isNative });
  initRewards({ native, updateBanner, onSkinChange });
  applySkins();
  pages.init({ openSkinSheet, activeSkinList, adFreeNow, offerAdFree, setMapDark: dark => { if (mapView) mapView.setDark(dark); }, native, isNative, refreshShops, showTab, updateBanner, currentScreen: topScreen, openExternal, openRoute, locate, currentPos: origin, shopCardHtml, shopRowHtml, openLine });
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
  if (native) {
    native.setBannerShowGate(() => bannerShowWait());
    // ダイアログ・シートの暗い幕のうち、バナーの場所は押しても閉じない（閉じた直後に、押した所へバナーが出るのを防ぐ）
    setBackdropGuard(y => { const z = native.bannerZone(); return !!z && y >= z.top && y <= z.bottom; });
  }
  if (native) {
    // バナーの分だけ地図が縮んだら、地図を合わせ直す
    window.addEventListener('rj-adspace', () => { if (mapView) requestAnimationFrame(() => mapView.resize()); });
  }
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
