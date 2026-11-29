// 制覇図鑑：番付・統計・ジャンル図鑑・都道府県・バッジ、きせかえ（docs/design-v2.md 3-11、spec.md 11章）
import { COLLECTIBLE_GENRES, GENRE_BY_KEY } from '../genres.js';
import { PREFECTURES, prefFullName } from '../prefectures.js';
import { RANKS, rankFor, badgesFor } from '../rank.js';
import { distanceKm } from '../geo.js';
import { state } from '../state.js';
import { esc, icon, genreBadge, openSheet, photoUrl } from '../ui.js';
import { SKINS, SKIN_BY_KEY } from '../rewards.js';
import { skinState, chooseSkin, offerSkin } from '../reward-ui.js';
import * as pages from '../pages.js';

const $ = sel => document.querySelector(sel);
let ctx = null; // app.js から受け取る関数・値（applyFilter・showTab・isNative）
export function initZukan(c) { ctx = c; }
// ---------- 図鑑 ----------
// 現在地の近く（3km）にある、そのジャンルの店の数（現在地が無いときは null）
function nearCount(key) {
  if (!state.me) return null;
  return state.shops.filter(s => (s.genres || [s.genre]).includes(key) && distanceKm(state.me, s) <= 3).length;
}
const PREF_REGIONS = [['北海道・東北', 1, 7], ['関東', 8, 14], ['中部', 15, 23], ['近畿', 24, 30], ['中国', 31, 35], ['四国', 36, 39], ['九州・沖縄', 40, 47]];
export function renderZukan() {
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
export async function openGenreSheet(key) {
  const g = GENRE_BY_KEY[key];
  const mine = state.records.filter(r => r.genre === key);
  const v = await openSheet({
    title: g.label,
    html: `<div class="card-row genre-sheet-head">${genreBadge(key, { size: 56 })}<p>${esc(g.note)}</p></div>
      ${mine.length ? `<p class="sheet-label">自分の記録（${mine.length}杯）</p><div class="photo-strip">${mine.map(r => `<button type="button" data-value="rec:${esc(r.id)}" aria-label="${esc(r.shopName)}">${r.photos && r.photos[0] instanceof Blob ? `<img src="${photoUrl(r.photos[0])}" alt="">` : icon('soup')}</button>`).join('')}</div>` : '<p class="muted">まだ食べていません。</p>'}`,
    buttons: [{ label: 'このジャンルの店を地図で探す', value: 'map', cls: 'btn-primary', icon: 'map' }],
  });
  if (v === 'map') { state.filter.genres = [key]; ctx.applyFilter(); pages.closeAllPages(); ctx.showTab('map'); }
  else if (v && v.startsWith('rec:')) pages.openRecordDetail(v.slice(4));
}

// ---------- 図鑑のきせかえ ----------
export async function openSkinSheet() {
  const st = skinState();
  const v = await openSheet({
    title: 'きせかえ・称号',
    html: `<p class="sub mb12">番付のカードと図鑑の色が変わり、特別な称号が付きます。${ctx.isNative ? '広告を見て1つずつ開けられます' : '1つずつ開けられます（Web 版は広告なし）'}（記録や図鑑の機能は、きせかえが無くても全部使えます）。</p>
      <div class="skin-list">${SKINS.map(k => {
        const open = k.key === 'default' || st.unlocked.includes(k.key);
        return `<button type="button" class="skin-item skin-${k.key}" data-value="${k.key}" aria-pressed="${st.selected === k.key}"><span class="swatch" aria-hidden="true"></span>
          <span class="txt"><b>${esc(k.label)}</b>${k.title ? `<small>称号「${esc(k.title)}」</small>` : '<small>はじめの色</small>'}</span>
          <span class="state">${st.selected === k.key ? `${icon('check', 's18')}使用中` : open ? '使う' : (ctx.isNative ? `${icon('gift', 's18')}広告を見て開ける` : `${icon('gift', 's18')}開ける`)}</span></button>`;
      }).join('')}</div>`,
  });
  if (!v) return;
  const skin = SKIN_BY_KEY[v];
  if (!skin) return;
  if (skin.key === 'default' || st.unlocked.includes(skin.key)) chooseSkin(skin.key);
  else await offerSkin(skin);
}
