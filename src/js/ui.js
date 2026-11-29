// 画面の小さな部品：文字のエスケープ・お知らせ（トースト）・確認ダイアログ・ジャンルの丸ラベル
import { genreColor, genreLabel, genreTextColor } from './genres.js';
import { SOUP_STYLES } from './shopdata.js';

// ユーザーの入力や店名などは、必ずこれを通してから画面に入れる
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let toastTimer = null;
export function toast(message, ms = 2200) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function genreChip(key, { guess = false, suffix = '' } = {}) {
  const cls = key === 'unknown' ? ' unknown' : '';
  const style = key === 'unknown' ? '' : ` style="background:${genreColor(key)};color:${genreTextColor(key)}"`;
  return `<span class="genre-chip${cls}"${style}>${esc(genreLabel(key))}${suffix ? `・${esc(suffix)}` : ''}</span>${guess ? '<span class="genre-note">（目安）</span>' : ''}`;
}
// 店のジャンルの丸ラベル（複数のことがある）。家系でスープの作り方が付いていれば「家系・店炊き」
export function shopGenreChips(shop, { guess = false } = {}) {
  const genres = shop.genres || [shop.genre];
  return genres.map((g, i) => genreChip(g, { guess: guess && i === genres.length - 1, suffix: g === 'iekei' && shop.soup ? SOUP_STYLES[shop.soup] : '' })).join(' ');
}
export const genreDot = key => `<span class="dot${key === 'unknown' ? ' unknown' : ''}" style="background:${genreColor(key)}"></span>`;
export const starsText = n => (n > 0 ? '★'.repeat(n) + '☆'.repeat(5 - n) : '未評価');

// ---------- ダイアログ ----------
// 開いている間は上部バナーを隠す（ボタンに重ならないように）。onChange で app.js に知らせる
const dialogStack = [];
let onDialogChange = () => {};
export const setDialogListener = f => { onDialogChange = f; };
export const dialogOpen = () => dialogStack.length > 0;

// html：ダイアログの中身。buttons：[{ label, value, cls }]。中の [data-value] を押すとその値で閉じる
export function openDialog({ title, html = '', buttons = [], onMount }) {
  return new Promise(resolve => {
    const root = document.getElementById('dialog-root');
    const back = document.createElement('div');
    back.className = 'dialog-backdrop';
    back.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <h2>${esc(title)}</h2>${html}
      ${buttons.length ? `<div class="btn-row">${buttons.map((b, i) => `<button type="button" class="btn ${b.cls || ''}" data-index="${i}">${esc(b.label)}</button>`).join('')}</div>` : ''}
    </div>`;
    const entry = { close: v => finish(v) };
    const finish = value => {
      if (!back.isConnected) return;
      back.remove();
      dialogStack.splice(dialogStack.indexOf(entry), 1);
      onDialogChange();
      resolve(value);
    };
    back.addEventListener('click', e => {
      if (e.target === back) return finish(undefined); // 外側を押したら閉じる
      const btn = e.target.closest('[data-index]');
      if (btn) return finish(buttons[Number(btn.dataset.index)].value);
      const v = e.target.closest('[data-value]');
      if (v) finish(v.dataset.value);
    });
    root.appendChild(back);
    dialogStack.push(entry);
    onDialogChange();
    if (onMount) onMount(back, finish);
    const first = back.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  });
}
// いちばん上のダイアログを閉じる（Android の戻るボタン）。閉じたら true
export function closeTopDialog() {
  const top = dialogStack[dialogStack.length - 1];
  if (!top) return false;
  top.close(undefined);
  return true;
}
export function confirmDialog({ title, message, ok = 'OK', cancel = 'やめる', danger = false }) {
  return openDialog({
    title, html: `<p>${esc(message)}</p>`,
    buttons: [{ label: cancel, value: false, cls: 'btn-outline' }, { label: ok, value: true, cls: danger ? 'btn-danger' : '' }],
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
