// 画面の小さな部品：文字のエスケープ・アイコン・お知らせ（トースト）・確認ダイアログ・下から出るシート・ジャンルのタグ
import { genreColor, genreLabel, genreTextColor } from './genres.js';
import { SOUP_STYLES } from './shopdata.js';

// ユーザーの入力や店名などは、必ずこれを通してから画面に入れる
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 線のアイコン（Lucide。src/assets/icons.svg）。絵文字は使わない
export const icon = (name, cls = '') => `<svg class="i${cls ? ` ${cls}` : ''}" aria-hidden="true" focusable="false"><use href="assets/icons.svg#${name}"/></svg>`;

// ---------- お知らせ（トースト）：ふだんは下のタブの上に出す（押せる部品があれば、その上） ----------
let toastTimer = null;
// お知らせは、押せる部品（店カード・保存の帯・「記録する」ボタン・下から出るシート）に重ねない（1.0.7 全体の決まり）。
// 画面の下に出ている部品のうち、いちばん上の端より上に出す
const TOAST_AVOID = '#shop-sheet, .savebar, .fab, .bsheet';
const TOAST_GAP = 8;
let toastObserver = null;
// ダイアログ・シートを開いたら、出ているお知らせは消す（ダイアログの文やボタンに重ねない）
export function hideToast() {
  const el = document.getElementById('toast');
  if (!el) return;
  el.classList.remove('show');
  clearTimeout(toastTimer);
  if (toastObserver) { toastObserver.disconnect(); toastObserver = null; }
}
function placeToast(el) {
  if (el.classList.contains('at-top')) { el.style.bottom = ''; return; }
  const vh = window.innerHeight;
  let top = vh;
  for (const e of document.querySelectorAll(TOAST_AVOID)) {
    if (e.hidden || !e.offsetParent && getComputedStyle(e).position !== 'fixed') continue;
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < vh / 2 || r.top >= vh) continue; // 見えていない・画面の上の方のものは除く
    top = Math.min(top, r.top);
  }
  // 下に避けるものが無ければ、CSS の位置（下のタブの上）のまま
  el.style.bottom = top < vh ? `${Math.round(vh - top + TOAST_GAP)}px` : '';
}
// top：上の帯のすぐ下に出す（画面の中身が押せる部品で埋まっていて、下に出すと重なるとき。例：図鑑でのきせかえの受け取り）
export function toast(message, ms = 2500, { action, onAction, top = false } = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = `${icon('circle-check')}<span class="toast-text">${esc(message)}</span>${action ? `<button type="button" class="toast-action">${esc(action)}</button>` : ''}`;
  if (action) el.querySelector('.toast-action').addEventListener('click', () => { el.classList.remove('show'); onAction && onAction(); });
  el.classList.toggle('at-top', top);
  placeToast(el);
  // ダイアログ・シートを開いている間のお知らせは、ダイアログより下（暗い幕の下）に出す
  el.classList.toggle('under-dialog', dialogStack.length > 0);
  el.classList.add('show');
  // 店カードの中身を作り直した直後など、高さが変わる途中で置いたときのために、次の描画でも置き直す
  requestAnimationFrame(() => placeToast(el));
  setTimeout(() => placeToast(el), 200);
  // 出している間に店カードなどの高さが変わったら（中身の読み込みなど）、置き直す
  if (typeof ResizeObserver === 'function') {
    if (toastObserver) toastObserver.disconnect();
    toastObserver = new ResizeObserver(() => placeToast(el));
    document.querySelectorAll(TOAST_AVOID).forEach(e => toastObserver.observe(e));
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.classList.remove('show'); if (toastObserver) { toastObserver.disconnect(); toastObserver = null; } }, ms);
}

// ---------- ジャンルのタグ ----------
export function genreChip(key, { guess = false, suffix = '' } = {}) {
  const cls = key === 'unknown' ? ' unknown' : '';
  const style = key === 'unknown' ? '' : ` style="background:${genreColor(key)};color:${genreTextColor(key)}"`;
  return `<span class="tag${cls}"${style}>${esc(genreLabel(key))}</span>${suffix ? `<span class="tag outline">${esc(suffix)}</span>` : ''}${guess ? '<span class="meyasu">目安</span>' : ''}`;
}
// 店のジャンル（複数のことがある）。max を超えたら「+n」。家系でスープの作り方が付いていれば枠だけのタグで添える
export function shopGenreChips(shop, { guess = false, max = 2 } = {}) {
  const genres = shop.genres || [shop.genre];
  const shown = genres.slice(0, max).map(g => genreChip(g)).join('');
  const more = genres.length > max ? `<span class="tag outline">+${genres.length - max}</span>` : '';
  const soup = genres.includes('iekei') && shop.soup ? `<span class="tag outline">${esc(SOUP_STYLES[shop.soup])}</span>` : '';
  return `${shown}${more}${guess && !genres.includes('unknown') ? '<span class="meyasu">目安</span>' : ''}${soup}`;
}
export const genreDot = key => `<span class="dot${key === 'unknown' ? ' unknown' : ''}" style="background:${key === 'unknown' ? 'transparent' : genreColor(key)}"></span>`;
// ジャンル色の丸に丼のアイコン（リストの行・図鑑のカード）。未判定は点線の丸
export function genreBadge(key, { size = 40, done = true } = {}) {
  if (key === 'unknown' || !done) return `<span class="g-badge g-empty" style="--s:${size}px">${icon('soup')}</span>`;
  return `<span class="g-badge" style="--s:${size}px;background:${genreColor(key)};color:${genreTextColor(key)}">${icon('soup')}</span>`;
}
// 星（橙）：n 個塗り、残りは灰色
export const starsHtml = (n, cls = '') => (n > 0
  ? `<span class="stars ${cls}" aria-label="星${n}">${[1, 2, 3, 4, 5].map(i => icon('star', i <= n ? 'fill' : 'off')).join('')}</span>`
  : '<span class="muted">未評価</span>');

// ---------- ダイアログ・下から出るシート ----------
// 開いている間はバナーを隠す（ボタンに重ならないように）。onChange で app.js に知らせる
const dialogStack = [];
let onDialogChange = () => {};
export const setDialogListener = f => { onDialogChange = f; };
export const dialogOpen = () => dialogStack.length > 0;

// 暗い幕を押して閉じるとき、この関数が true を返す位置（バナーの場所）では閉じない（app.js が渡す）
let backdropGuard = () => false;
export function setBackdropGuard(fn) { backdropGuard = fn; }
// canClose：閉じてよいか（広告を読み込んでいる間などは、外側・×・戻るボタンで閉じさせない）
function openLayer({ title, html = '', buttons = [], onMount, sheet = false, canClose = () => true }) {
  return new Promise(resolve => {
    hideToast();
    const root = document.getElementById('dialog-root');
    const back = document.createElement('div');
    back.className = sheet ? 'sheet-backdrop' : 'dialog-backdrop';
    back.innerHTML = `<div class="${sheet ? 'bsheet' : 'dialog'}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      ${sheet ? `<div class="handle" aria-hidden="true"></div><div class="bsheet-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="閉じる">${icon('x')}</button></div>` : `<h2>${esc(title)}</h2>`}
      <div class="layer-body">${html}</div>
      ${buttons.length ? `<div class="btn-row">${buttons.map((b, i) => `<button type="button" class="btn ${b.cls || 'btn-outline'}" data-index="${i}">${b.icon ? icon(b.icon) : ''}${esc(b.label)}</button>`).join('')}</div>` : ''}
    </div>`;
    const entry = { close: v => { if (canClose()) finish(v); } };
    const finish = value => {
      if (!back.isConnected) return;
      back.remove();
      dialogStack.splice(dialogStack.indexOf(entry), 1);
      onDialogChange();
      resolve(value);
    };
    back.addEventListener('click', e => {
      if (e.target === back && backdropGuard(e.clientY)) return; // バナーの場所の幕は、押しても何も起きない
      if (e.target === back || e.target.closest('[data-close]')) { if (canClose()) finish(undefined); return; } // 外側・× を押したら閉じる
      const btn = e.target.closest('[data-index]');
      if (btn) return finish(buttons[Number(btn.dataset.index)].value);
      const v = e.target.closest('[data-value]');
      if (v) finish(v.dataset.value);
    });
    root.appendChild(back);
    dialogStack.push(entry);
    onDialogChange();
    if (onMount) onMount(back, finish);
    const first = back.querySelector(sheet ? '[data-close]' : 'button');
    if (first) first.focus({ preventScroll: true });
  });
}
// html：中身。buttons：[{ label, value, cls, icon }]。中の [data-value] を押すとその値で閉じる
export const openDialog = opts => openLayer({ ...opts, sheet: false });
export const openSheet = opts => openLayer({ ...opts, sheet: true });
// いちばん上のダイアログ・シートを閉じる（Android の戻るボタン）。閉じたら true
export function closeTopDialog() {
  const top = dialogStack[dialogStack.length - 1];
  if (!top) return false;
  top.close(undefined);
  return true;
}
export function confirmDialog({ title, message, ok = 'OK', cancel = 'やめる', danger = false }) {
  return openDialog({
    title, html: `<p>${esc(message)}</p>`,
    buttons: [{ label: cancel, value: false, cls: 'btn-outline' }, { label: ok, value: true, cls: danger ? 'btn-danger-solid' : 'btn-primary' }],
  }).then(v => v === true);
}

// ---------- 写真の表示用 URL ----------
// 同じ写真（Blob）には同じ URL を使い回す（描き直しのたびに作り直すと、読み込み中の画像が消えてエラーになるため）。
// 使わなくなった写真の URL は、少し待ってから解放する
const photoUrls = new Map();
export function photoUrl(blob) {
  let u = photoUrls.get(blob);
  if (!u) { u = URL.createObjectURL(blob); photoUrls.set(blob, u); }
  return u;
}
export function releasePhotoUrls(liveBlobs) {
  const live = new Set(liveBlobs);
  setTimeout(() => {
    for (const [b, u] of photoUrls) if (!live.has(b)) { URL.revokeObjectURL(u); photoUrls.delete(b); }
  }, 3000);
}

// ---------- 保存ボタンの連打を防ぐ ----------
// 処理が終わるまでボタンを押せなくする（連打で同じものが2件できないように）。すでに処理中なら何もしない
export async function busy(button, fn) {
  if (!button || button.disabled || button.dataset.busy) return undefined;
  button.disabled = true;
  button.dataset.busy = '1';
  try { return await fn(); }
  finally { button.disabled = false; delete button.dataset.busy; }
}

// 日付の見せ方：「2026年11月29日（日）」・「11月29日」
const WD = ['日', '月', '火', '水', '木', '金', '土'];
export function dateLong(ymd) {
  const [y, m, d] = (ymd || '').split('-').map(Number);
  if (!y) return '';
  return `${y}年${m}月${d}日（${WD[new Date(y, m - 1, d).getDay()]}）`;
}
export const dateShort = ymd => { const [, m, d] = (ymd || '').split('-').map(Number); return m ? `${m}月${d}日` : ''; };
