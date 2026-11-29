// 上に重ねるページ：記録の詳細・記録の入力（下書き・写真・トッピング）・保存後の全画面広告（docs/design-v2.md 3-4・3-5）
import { GENRES, genreLabel } from '../genres.js';
import { prefFullName } from '../prefectures.js';
import { onRecordSaved, markInterstitialShown, initialInterstitialState, interstitialAllowedNow, INTERSTITIAL_EVERY } from '../ads-policy.js';
import { TOPPINGS, sanitizePrice } from '../toppings.js';
import { readExifDateTime } from '../exif.js';
import { resizePhoto } from '../photos.js';
import { state, reloadUserData } from '../state.js';
import { esc, icon, toast, genreChip, genreDot, starsHtml, openSheet, confirmDialog, photoUrl, dialogOpen, busy, dateLong } from '../ui.js';
import * as db from '../db.js';
import { closeAllPages, closePage, ctx, newId, nowTime, openPage, refreshOpenPages, row, todayStr } from './core.js';
import { openShopPick } from './shop.js';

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
        <div class="tags mt4">${genreChip(r.genre)}<span>${esc(dateLong(r.date))}${r.time ? ` ${esc(r.time)}` : ''}</span></div>
        <div class="mt8">${starsHtml(r.stars, 'big')}</div>
        ${r.menu ? `<p class="rd-menu">${esc(r.menu)}</p>` : ''}
        ${r.price != null ? `<p class="sub">${r.price.toLocaleString()}円</p>` : ''}
        ${r.toppings && r.toppings.length ? `<section class="section"><h2>トッピング</h2><div class="chip-tags">${r.toppings.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div></section>` : ''}
        ${prefs.length ? `<section class="section"><h2>好み</h2>${prefs.map(([k, label, names]) => `<div class="pref-group"><div class="lbl">${label}</div>
          <div class="dial">${names.map((n, i) => `<span class="${r[k] === LEVEL_KEYS[i] ? 'on' : ''}">${n}</span>`).join('')}</div></div>`).join('')}</section>` : ''}
        ${r.memo ? `<section class="section"><h2>メモ</h2><p class="pre-wrap">${esc(r.memo)}</p></section>` : ''}
        <button type="button" class="btn btn-danger btn-block mt32" data-delete>${icon('trash-2')}削除する</button>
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
export const albumOn = () => { try { return localStorage.getItem('rj.saveToAlbum') !== 'no'; } catch { return true; } };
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
    <div class="field"><div class="field-head">日付と時刻</div><div class="dt-row">
      <input id="rec-date" type="date" aria-label="日付" value="${esc(draft.date)}" max="${todayStr()}" class="input dt-date">
      <input id="rec-time" type="time" aria-label="訪問時刻" value="${esc(draft.time || '')}" class="input dt-time"></div>
      <p class="sub mt4">写真の撮影日時があれば、それを入れます</p></div>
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
    <div class="field"><label for="rec-price">価格<small class="sub opt"> 任意</small></label><div class="yen"><input id="rec-price" class="input" type="number" inputmode="numeric" min="0" max="100000" step="10" value="${draft.price ?? ''}" placeholder="例：1000" aria-describedby="rec-price-err"><span>円</span></div>
      <p class="field-error" id="rec-price-err" role="alert" hidden>0〜100,000 円の数字で入れてください</p></div>
    <div class="field"><label for="rec-memo">メモ</label><textarea id="rec-memo" class="input" maxlength="2000" placeholder="スープの感想・次に頼みたいものなど">${esc(draft.memo)}</textarea></div>
    ${existing ? `<button type="button" class="btn btn-danger btn-block mt24" data-delete>${icon('trash-2')}この記録を削除する</button>` : ''}`;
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
  // 価格：負の数・大きすぎる数・数字以外は、黙って空にせず、その場で知らせる（保存もしない）
  const priceInvalid = () => { const el = $p('#rec-price'); return el.validity.badInput || (el.value !== '' && sanitizePrice(el.value) === null); };
  const showPriceError = () => { const bad = priceInvalid(); $p('#rec-price-err').hidden = !bad; $p('#rec-price').classList.toggle('invalid', bad); return bad; };
  $p('#rec-price').addEventListener('input', e => { draft.price = sanitizePrice(e.target.value); showPriceError(); markDirty(); });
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
    if (showPriceError()) { toast('価格を直してください'); $p('#rec-price').focus(); return; }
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

// 全画面広告：保存3回に1回・3分以上あける（ads-policy.js）。「保存しました」を0.6秒見せてから。
// 先に読み込めているときだけ出す（読み込みを待たない）
function loadAdState() { try { return JSON.parse(localStorage.getItem('rj.interstitial')) || initialInterstitialState(); } catch { return initialInterstitialState(); } }
function saveAdState(s) { try { localStorage.setItem('rj.interstitial', JSON.stringify(s)); } catch { /* 保存できない */ } }
// 起動時：前回までに保存が2回たまっていれば、全画面広告を先に読み込んでおく
export function preloadInterstitialIfDue() {
  if (ctx.native && loadAdState().saves >= INTERSTITIAL_EVERY - 1) ctx.native.preloadInterstitial();
}
function afterNewRecord() {
  if (!ctx.native) return; // Web 版では広告を出さない
  if (ctx.adFreeNow()) return; // リワード広告を見た「24時間広告なし」の間は出さない（回数も数えない）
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
