// わたしのラーメン帳（記録一覧）：写真・リスト・お店ごと・カレンダーの4つの見せ方（docs/design-v2.md 3-4）
import { genreColor } from '../genres.js';
import { groupByMonth, groupByShop, calendarMonth, VIEW_MODES, VIEW_LABELS } from '../recordviews.js';
import { state } from '../state.js';
import { esc, icon, genreChip, starsHtml, openSheet, photoUrl, releasePhotoUrls, dateShort } from '../ui.js';
import * as pages from '../pages.js';

const $ = sel => document.querySelector(sel);
const ls = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できない */ } } };
// ---------- わたしのラーメン帳（記録一覧） ----------
let calYM = null; // カレンダーで見ている月 [年, 月]
const viewMode = () => { const v = ls.get('rj.recordsView', 'grid'); return VIEW_MODES.includes(v) ? v : 'grid'; };
function photoBox(r, { count = true, tag = true } = {}) {
  const photo = r && r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="" loading="lazy">`
    : `<div class="noimg" style="color:${genreColor(r.genre)}">${icon('soup')}<span class="ink">${esc(r.menu || '写真なし')}</span></div>`;
  return `<div class="rec-photo">${photo}${tag ? genreChip(r.genre) : ''}${count && r.photos && r.photos.length > 1 ? `<span class="count">${icon('images')}${r.photos.length}</span>` : ''}</div>`;
}
const recWhen = r => `${dateShort(r.date)}${r.time ? ` ${r.time}` : ''}`;
export function renderRecords() {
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
export async function openCalendarDay(date) {
  const list = state.records.filter(r => r.date === date);
  if (list.length === 1) return pages.openRecordDetail(list[0].id);
  const v = await openSheet({ title: `${dateShort(date)}の記録`, html: `<div class="rec-rows flush">${list.map(r => `<button type="button" class="rec-row" data-value="${esc(r.id)}">${photoBox(r, { count: false, tag: false })}<div class="main"><div class="name">${esc(r.shopName)}</div><div class="line2">${genreChip(r.genre)}${starsHtml(r.stars)}</div></div></button>`).join('')}</div>` });
  if (v) pages.openRecordDetail(v);
}

// カレンダーの月を送る（delta：-1 前の月／+1 次の月）
export function shiftCalendar(delta) {
  let [y, m] = calYM; m += delta;
  if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
  calYM = [y, m];
  renderRecords();
}
