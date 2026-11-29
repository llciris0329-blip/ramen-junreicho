// 上に重ねるページ：ページの積み重ね（開く・閉じる・戻る）と、各ページで使う小さな道具
import { esc, icon } from '../ui.js';

export let ctx = null; // app.js から受け取る関数（refreshShops・showTab など）
export function init(c) { ctx = c; }

// ---------- ページの積み重ね ----------
const stack = [];
export const topPageType = () => (stack.length ? stack[stack.length - 1].type : null);

// close：'back'（←）｜'x'（×）。action：上の帯の右に置く HTML
export function openPage(type, title, { close = 'back', action = '' } = {}) {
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
export async function closePage(page, { force = false } = {}) {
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
// 同じ種類のページをすべて閉じる（店を非表示にしたとき、開いている店の詳細を閉じる）
export function closePagesOfType(type) { for (const p of [...stack]) if (p.type === type) closePage(p, { force: true }); }
export function closeAllPages() { while (stack.length) closePage(stack[stack.length - 1], { force: true }); }
export const refreshOpenPages = () => { for (const p of stack) if (p.refresh) p.refresh(); };

export const newId = prefix => `${prefix}${(crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`)}`;
const pad = n => String(n).padStart(2, '0');
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const row = (ic, k, v, { attrs = '', chev = false, cls = '' } = {}) => `<${attrs ? 'button type="button"' : 'div'} class="row ${cls}" ${attrs}>${icon(ic)}${k ? `<span class="k">${esc(k)}</span>` : ''}<span class="v">${v}</span>${chev ? icon('chevron-right', 'chev') : ''}</${attrs ? 'button' : 'div'}>`;
