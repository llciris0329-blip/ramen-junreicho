// らーめん巡礼帖：起動・タブ（地図／リスト／記録／図鑑）・絞り込み
import { GENRES, COLLECTIBLE_GENRES, GENRE_BY_KEY, genreLabel } from './genres.js';
import { PREFECTURES, prefFullName } from './prefectures.js';
import { rankFor, badgesFor } from './rank.js';
import { TOKYO_STATION, formatDistance, distanceKm } from './geo.js';
import { filterShops, sortByDistance, searchByName } from './filter.js';
import { bannerWanted } from './ads-policy.js';
import { state, saveFilter, loadShopData, loadPlaces, reloadUserData, checkRemoteShops } from './state.js';
import { esc, toast, genreChip, shopGenreChips, genreDot, starsText, openDialog, closeTopDialog, setDialogListener, dialogOpen, photoUrl, releasePhotoUrls } from './ui.js';
import { createMap } from './map.js';
import * as pages from './pages.js';

const isNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const native = isNative ? await import('./native.js') : null;
document.documentElement.classList.toggle('in-app', isNative);

let currentTab = 'map';
let mapView = null;
let listLimit = 50;
const $ = sel => document.querySelector(sel);

// ---------- 広告：いまの画面に合わせて上部バナーを出す／隠す ----------
function topScreen() { return pages.topPageType() || currentTab; }
function updateBanner() {
  if (!native) return;
  native.setBannerWanted(bannerWanted({ screen: topScreen(), dialogOpen: dialogOpen(), native: true }));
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
const locationChoice = () => { try { return localStorage.getItem('rj.location'); } catch { return null; } };
const setLocationChoice = v => { try { localStorage.setItem('rj.location', v); } catch { /* 保存できない */ } };

// 初回だけ：「現在地を使いますか？」の説明カード
async function askLocationOnce() {
  if (locationChoice()) return;
  const v = await openDialog({
    title: '現在地を使いますか？',
    html: `<p>近くのラーメン店を地図に出すために、いまいる場所を使います。現在地はこの端末の中で使うだけで、どこにも送りません。</p>
      <p class="muted">使わない場合は東京駅のあたりを表示します。地名や駅名で地図を動かせます。</p>`,
    buttons: [{ label: '使わない', value: 'no', cls: 'btn-outline' }, { label: '現在地を使う', value: 'yes' }],
  });
  setLocationChoice(v === 'yes' ? 'yes' : 'no');
  if (v !== 'yes') return;
  // Android の権限の確認まではここで待つ（このあと出るかもしれない広告の同意フォームと重ならないように）。位置の取得は待たない
  if (native) await native.ensureLocationPermission();
  locate();
}

// ---------- タブ ----------
export function showTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.dataset.tab !== tab; });
  document.querySelectorAll('.tabs button').forEach(b => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#appbar-title').textContent = { map: 'らーめん巡礼帖', list: '近くのお店', records: '一杯の記録', zukan: '制覇図鑑' }[tab];
  if (tab !== 'map') closeSheet();
  if (tab === 'map' && mapView) requestAnimationFrame(() => mapView.resize());
  if (tab === 'list') renderList();
  if (tab === 'records') renderRecords();
  if (tab === 'zukan') renderZukan();
  updateBanner();
}

// ---------- 絞り込み（地図とリストで共通） ----------
function renderFilters() {
  const { genres, visit } = state.filter;
  const all = genres.length === 0;
  const chips = [`<button type="button" class="chip-toggle" data-genre="" aria-pressed="${all}">すべて</button>`]
    .concat(GENRES.map(g => `<button type="button" class="chip-toggle" data-genre="${g.key}" aria-pressed="${genres.includes(g.key)}">${genreDot(g.key)}${esc(g.label)}</button>`));
  const seg = [['all', 'すべて'], ['todo', 'まだ'], ['done', '行った']]
    .map(([k, l]) => `<button type="button" data-visit="${k}" aria-pressed="${visit === k}">${l}</button>`).join('');
  const count = filteredShops().length;
  // ジャンルで絞ったとき：ジャンルが付いていない店も多いことを知らせ、一緒に出せるようにする
  // 「未判定」チップが選ばれている＝未判定の店も一緒に表示、と一致させる。押すたびに出す／隠すを切り替える
  let hint = '';
  const others = genres.filter(g => g !== 'unknown');
  if (others.length) {
    const unknown = filterShops(state.shops, { genres: ['unknown'], visit }, state.summary.shopVisits).length;
    if (genres.includes('unknown')) hint = `<button type="button" class="hint-btn" data-toggle-unknown aria-pressed="true">ジャンル未判定の店も表示中です。<u>表示しない</u></button>`;
    else if (unknown) hint = `<button type="button" class="hint-btn" data-toggle-unknown aria-pressed="false">ジャンル未判定の店も ${unknown.toLocaleString()} 店あります（自分で付けられます）。<u>一緒に表示する</u></button>`;
  }
  const html = `<div class="chip-scroll" role="group" aria-label="ジャンルで絞り込む">${chips.join('')}</div>
    <div class="filter-row"><div class="seg" role="group" aria-label="行った・まだで絞り込む">${seg}</div>
    <span class="filter-count">${count.toLocaleString()} 店</span></div>${hint}`;
  document.querySelectorAll('[data-filters]').forEach(el => {
    const scroll = el.querySelector('.chip-scroll');
    const left = scroll ? scroll.scrollLeft : 0; // 押したあとも横の位置を保つ
    el.innerHTML = html;
    el.querySelector('.chip-scroll').scrollLeft = left;
  });
}
function onFilterClick(e) {
  if (e.target.closest('[data-toggle-unknown]')) {
    const on = state.filter.genres.includes('unknown');
    state.filter.genres = GENRES.map(x => x.key).filter(k => (k === 'unknown' ? !on : state.filter.genres.includes(k)));
    saveFilter();
    refreshShops();
    return;
  }
  const g = e.target.closest('[data-genre]');
  const v = e.target.closest('[data-visit]');
  if (!g && !v) return;
  if (g) {
    const key = g.dataset.genre;
    const set = new Set(state.filter.genres);
    if (!key) set.clear(); else if (set.has(key)) set.delete(key); else set.add(key);
    state.filter.genres = GENRES.map(x => x.key).filter(k => set.has(k));
  }
  if (v) state.filter.visit = v.dataset.visit;
  saveFilter();
  refreshShops();
}
const filteredShops = () => filterShops(state.shops, state.filter, state.summary.shopVisits);

// 店・記録・絞り込みが変わったとき：地図・リスト・絞り込みの表示を作り直す
export function refreshShops() {
  renderFilters();
  if (mapView) mapView.setShops(filteredShops());
  if (currentTab === 'list') renderList();
  if (currentTab === 'records') renderRecords();
  if (currentTab === 'zukan') renderZukan();
}

// ---------- 地図 ----------
function initMap() {
  const start = TOKYO_STATION;
  try {
    mapView = createMap($('#map'), {
      center: start, zoom: 14,
      onShopClick: id => openSheet(id),
      onError: () => showMapMessage('地図の背景を読み込めませんでした。通信を確かめてください（リストと記録は使えます）'),
    });
    mapView.setShops(filteredShops());
  } catch (e) {
    console.warn('地図を作れませんでした：', e && e.message);
    showMapMessage('この端末では地図を表示できませんでした。リストから探せます');
  }
}
function showMapMessage(text) {
  const el = $('#map-message');
  el.textContent = text;
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 6000);
}
function openSheet(id) {
  const shop = state.shopById.get(id);
  if (!shop) return;
  const sheet = $('#shop-sheet');
  sheet.innerHTML = `<button type="button" class="icon-btn sheet-close" data-action="close-sheet" aria-label="閉じる">×</button>
    ${pages.shopSummaryHtml(shop)}
    <div class="btn-row" style="margin-top:12px">
      <button type="button" class="btn btn-accent" data-action="record-shop" data-id="${esc(shop.id)}">記録する</button>
      <button type="button" class="btn btn-outline" data-action="route" data-id="${esc(shop.id)}">ルート</button>
      <button type="button" class="btn btn-outline" data-action="shop-detail" data-id="${esc(shop.id)}">詳細</button>
    </div>
    ${shop.mine ? '' : `<button type="button" class="link-btn" data-action="hide-shop" data-id="${esc(shop.id)}">この店を非表示にする（閉店など）</button>`}`;
  sheet.hidden = false;
}
function closeSheet() { const s = $('#shop-sheet'); if (s) s.hidden = true; }

// 検索（店名・地名・駅名）
let suggestTimer = null;
async function updateSuggest() {
  const q = $('#map-search').value.trim();
  const box = $('#map-suggest');
  if (!q) { box.hidden = true; return; }
  const places = await loadPlaces();
  // 同じ名前（チェーン店・同名の駅）が並んでも見分けられるよう、近い順にして都道府県と距離を添える
  const origin = listOrigin().pos;
  const near = (hits, n) => sortByDistance(hits, origin).slice(0, n);
  const shopHits = near(searchByName(state.shops, q, s => s.name, 40), 6);
  // 地名・駅は名前の合い方の順（同じ名前の駅は近い順）、店は近い順
  const found = searchByName(places, q, p => p.name, 30);
  const rankOf = new Map();
  found.forEach((p, i) => { if (!rankOf.has(p.name)) rankOf.set(p.name, i); });
  const placeHits = found.map(p => ({ shop: p, km: distanceKm(origin, p) }))
    .sort((a, b) => rankOf.get(a.shop.name) - rankOf.get(b.shop.name) || a.km - b.km).slice(0, 6);
  const items = placeHits.map(({ shop: p, km }) => ({ kind: p.kind === 's' ? '駅' : '地名', name: p.name, sub: formatDistance(km), lat: p.lat, lon: p.lon, zoom: 14 }))
    .concat(shopHits.map(({ shop: s, km }) => ({ kind: genreLabel(s.genre), name: s.name, sub: [prefFullName(s.pref), formatDistance(km)].filter(Boolean).join('・'), lat: s.lat, lon: s.lon, zoom: 16, id: s.id })));
  box.innerHTML = items.length
    ? items.map((it, i) => `<li><button type="button" data-suggest="${i}"><span class="kind">${esc(it.kind)}</span><span class="sug-name">${esc(it.name)}</span><span class="sug-sub">${esc(it.sub)}</span></button></li>`).join('')
    : '<li class="empty" style="padding:12px">見つかりませんでした</li>';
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
  if (it.id) setTimeout(() => openSheet(it.id), 300);
}

// ---------- リスト ----------
function listOrigin() {
  if (state.me) return { pos: state.me, label: '現在地から近い順' };
  if (mapView) return { pos: mapView.center(), label: '地図の中心から近い順（「現在地へ」で現在地から）' };
  return { pos: TOKYO_STATION, label: '東京駅から近い順' };
}
function renderList() {
  const { pos, label } = listOrigin();
  const sorted = sortByDistance(filteredShops(), pos);
  $('#list-origin').textContent = label;
  const rows = sorted.slice(0, listLimit).map(({ shop, km }) => `<li><button type="button" class="shop-row" data-action="shop-detail" data-id="${esc(shop.id)}">
      <div class="shop-row-main"><div class="shop-row-name">${esc(shop.name)}</div>
        <div class="shop-row-sub">${shopGenreChips(shop)}<span>${formatDistance(km)}</span>${shop.mine ? '<span>自分で追加</span>' : ''}</div></div>
      ${shop.visits ? `<span class="visit-badge">✓ ${shop.visits}回</span>` : ''}
    </button></li>`);
  $('#shop-list').innerHTML = rows.length ? rows.join('') : '<li class="empty">条件に合うお店がありません。絞り込みを変えてみてください</li>';
  $('#list-more').hidden = sorted.length <= listLimit;
}

// ---------- 記録 ----------
function renderRecords() {
  releasePhotoUrls(state.records.flatMap(r => r.photos || []));
  const list = $('#record-list');
  if (!state.records.length) {
    list.innerHTML = '<li class="empty">まだ記録がありません。<br>「＋ 記録する」から、食べた一杯を残しましょう</li>';
    return;
  }
  list.innerHTML = state.records.map(r => {
    let thumb = '<span class="record-thumb" aria-hidden="true">🍜</span>';
    if (r.photos && r.photos[0] instanceof Blob) {
      thumb = `<img class="record-thumb" src="${photoUrl(r.photos[0])}" alt="">`;
    }
    return `<li><button type="button" class="record-card" data-action="edit-record" data-id="${esc(r.id)}">${thumb}
      <div class="record-main"><div class="record-shop">${esc(r.shopName || '（店名なし）')}</div>
      <div class="record-sub">${genreChip(r.genre)}<span class="stars" aria-label="星${r.stars}">${starsText(r.stars)}</span><span>${esc(r.date)}</span></div>
      ${r.menu ? `<div class="muted" style="font-size:14px">${esc(r.menu)}</div>` : ''}</div></button></li>`;
  }).join('');
}

// ---------- 図鑑 ----------
function renderZukan() {
  const s = state.summary;
  const { rank, next, toNext } = rankFor(s.total);
  const prevMin = rank ? rank.min : 0;
  const pct = next ? Math.round((s.total - prevMin) / (next.min - prevMin) * 100) : 100;
  const rankHtml = `<section class="card" aria-label="番付">
    <h2>いまの番付</h2>
    <div class="rank-name">${rank ? esc(rank.name) : '番付外'}</div>
    <div>これまで <strong>${s.total}</strong> 杯</div>
    ${next ? `<div class="muted">次の「${esc(next.name)}」まで あと ${toNext} 杯</div><div class="progress" aria-hidden="true"><span style="width:${pct}%"></span></div>` : '<div>最高位です。おめでとうございます！</div>'}
  </section>`;
  const genreCards = COLLECTIBLE_GENRES.map(key => {
    const g = GENRE_BY_KEY[key], n = s.genreCounts[key] || 0;
    return `<div class="genre-card${n ? '' : ' locked'}"><div class="g-name">${genreDot(key)}${esc(g.label)}</div>
      <p class="g-note">${esc(g.note)}</p><div class="g-count">${n ? `${n} 杯` : 'まだ'}</div></div>`;
  }).join('');
  const genreHtml = `<section class="card" aria-label="ジャンル図鑑"><h2>ジャンル図鑑 ${s.genresDone.length}/${COLLECTIBLE_GENRES.length}</h2>
    <div class="genre-grid">${genreCards}</div>
    ${s.allGenres ? '<div class="title-badge">称号：全ジャンル制覇</div>' : '<p class="muted" style="margin:8px 0 0">10ジャンルすべて食べると称号「全ジャンル制覇」</p>'}</section>`;
  const rows = Math.max(...PREFECTURES.map(p => p.y)) + 1;
  const tiles = PREFECTURES.map(p => `<div class="pref-tile${s.prefs.has(p.code) ? ' done' : ''}" style="grid-column:${p.x + 1};grid-row:${p.y + 1}" title="${esc(p.name)}">${esc(p.name)}</div>`).join('');
  const prefHtml = `<section class="card" aria-label="都道府県の制覇"><h2>都道府県の制覇 ${s.prefs.size}/47</h2>
    <div class="pref-map" style="grid-template-rows:repeat(${rows},auto)">${tiles}</div>
    <p class="muted" style="margin:0;font-size:14px">食べた都道府県に色が付きます（記録したお店の場所で数えます）</p></section>`;
  const badges = badgesFor(s).map(b => `<li class="badge${b.earned ? ' earned' : ''}"><span class="b-mark" aria-hidden="true">${b.earned ? '🏅' : '・'}</span>${esc(b.label)}${b.earned ? '' : '<span class="muted">（まだ）</span>'}</li>`).join('');
  const badgeHtml = `<section class="card" aria-label="バッジ"><h2>バッジ</h2><ul class="badge-list">${badges}</ul></section>`;
  $('#zukan').innerHTML = rankHtml + genreHtml + prefHtml + badgeHtml;
}

// ---------- 画面の操作をまとめて受ける ----------
function onClick(e) {
  const tabBtn = e.target.closest('.tabs button[data-tab]');
  if (tabBtn) { pages.closeAllPages(); return showTab(tabBtn.dataset.tab); }
  if (e.target.closest('[data-filters]')) return onFilterClick(e);
  const sug = e.target.closest('[data-suggest]');
  if (sug) return pickSuggest(Number(sug.dataset.suggest));
  const ext = e.target.closest('a[data-external]');
  if (ext) { e.preventDefault(); return openExternal(ext.href); }
  const act = e.target.closest('[data-action]');
  if (!act) return;
  const id = act.dataset.id;
  switch (act.dataset.action) {
    case 'close-sheet': return closeSheet();
    case 'shop-detail': return pages.openShop(id);
    case 'record-shop': return pages.openRecordEdit({ shopId: id });
    case 'route': return openRoute(state.shopById.get(id));
    case 'edit-record': return pages.openRecordEdit({ recordId: id });
    case 'add-shop': return pages.openShopAdd({});
    case 'hide-shop': return pages.hideShop(id).then(ok => { if (ok) closeSheet(); });
    case 'fix-genre': return pages.fixGenreById(id).then(ok => { if (ok && !$('#shop-sheet').hidden) openSheet(id); });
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

// Android の戻るボタン：ダイアログ → 候補 → 重ねたページ → 店カード → 地図タブ → 終了
function onBack() {
  if (closeTopDialog()) return;
  const box = $('#map-suggest');
  if (!box.hidden) { box.hidden = true; return; }
  if (pages.closeTopPage()) return;
  const sheet = $('#shop-sheet');
  if (!sheet.hidden) { sheet.hidden = true; return; }
  if (currentTab !== 'map') { showTab('map'); return; }
  native.exitApp();
}

// ---------- 起動 ----------
async function start() {
  pages.init({ native, isNative, refreshShops, showTab, updateBanner, currentScreen: topScreen, openExternal, openRoute, locate, currentPos: () => state.me || (mapView ? mapView.center() : TOKYO_STATION) });
  document.addEventListener('click', onClick);
  $('#menu-btn').addEventListener('click', () => pages.openSettings());
  $('#locate-btn').addEventListener('click', () => { setLocationChoice('yes'); locate(); });
  $('#fab-record').addEventListener('click', () => pages.openShopPick({}));
  $('#list-more').addEventListener('click', () => { listLimit += 50; renderList(); });
  const search = $('#map-search');
  search.addEventListener('input', () => { clearTimeout(suggestTimer); suggestTimer = setTimeout(updateSuggest, 150); });
  search.addEventListener('focus', () => { loadPlaces(); if (search.value.trim()) updateSuggest(); });
  search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); updateSuggest().then(() => pickSuggest(0)); } });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.map-tools')) $('#map-suggest').hidden = true; });
  if (native) native.onBackButton(onBack);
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
