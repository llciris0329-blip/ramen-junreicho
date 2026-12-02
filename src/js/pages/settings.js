// 上に重ねるページ：設定・このアプリについて・非表示にした店・プライバシーポリシー・書き出し／読み込み（docs/design-v2.md 3-8〜3-10）
import { makeBackup, parseBackup } from '../backup.js';
import { blobToDataUrl, dataUrlToBlob } from '../photos.js';
import { state, reloadUserData } from '../state.js';
import { esc, icon, toast, openDialog, openSheet, confirmDialog, busy, dateLong } from '../ui.js';
import * as db from '../db.js';
import { ctx, openPage, row, todayStr } from './core.js';
import { unhideShop } from './shop.js';
import { albumOn } from './record.js';
import { mapDarkOn } from '../map.js';
import { adFreeLeft } from '../reward-ui.js';

const APP_VERSION = '1.0.18';
const CONTACT = 'llciris0329@gmail.com';

// ---------- 設定・このアプリについて（見出し＋行のリスト） ----------
const lastExport = () => { try { return localStorage.getItem('rj.lastExport') || ''; } catch { return ''; } };
export function openSettings() {
  const page = openPage('settings', '設定');
  const render = () => {
    const photos = state.records.flatMap(r => r.photos || []);
    const mb = photos.reduce((n, b) => n + (b.size || 0), 0) / 1048576;
    const meta = state.dataMeta || {};
    const sw = (key, on, label, sub) => `<div class="row sw-row">${icon({ album: 'camera', mapDark: 'map' }[key] || 'soup')}<span class="v">${label}${sub ? `<br><span class="sub">${sub}</span>` : ''}</span><button type="button" class="switch" role="switch" data-switch="${key}" aria-checked="${on}" aria-label="${esc(label)}"></button></div>`;
    const hiddenList = Object.entries(state.hiddenShops).sort((a, b) => b[1].at - a[1].at);
    const privacyRow = ctx.native && ctx.native.privacyOptionsRequired() ? row('shield-check', '', '広告の同意をやり直す', { attrs: 'data-act="privacy-options"', chev: true }) : '';
    // 24時間広告なし（リワード広告。アプリの中だけ。Web 版はもともと広告が無いので出さない）
    const adFreeRow = !ctx.native ? '' : ctx.adFreeNow()
      ? row('ban', '広告なし', `<b>${esc(adFreeLeft())}</b><br><span class="sub">バナーと全画面広告を出していません</span>`)
      : row('ban', '', '広告を24時間消す<br><span class="sub">短い広告を最後まで見ると、24時間バナーと全画面広告が出なくなります</span>', { attrs: 'data-act="ad-free"', chev: true });
    page.body.innerHTML = `
      <section class="section" id="storage"><h2>記録の保存場所</h2><div class="card storage-card">
        <div class="card-row">${icon('smartphone')}<b>${ctx.native ? 'この端末の中（アプリの中）だけ' : 'このブラウザの中だけ'}</b></div>
        <p class="mt8">記録 ${state.records.length} 件・写真 ${photos.length} 枚・約 ${mb < 0.1 && photos.length ? '0.1' : mb.toFixed(1)} MB</p>
        <p class="sub">${ctx.native ? 'アプリを消す・端末を替えると記録も消えます。' : 'ブラウザのデータを消すと記録も消えます。'}機種変更の前に「書き出す」でファイルに保存してください。</p>
        <p class="sub">最後の書き出し：${lastExport() ? esc(dateLong(lastExport())) : '<span class="warn">まだ</span>'}</p>
        <div class="btn-row mt12"><button type="button" class="btn btn-primary" data-act="export">${icon('download')}書き出す</button>
          <button type="button" class="btn btn-outline" data-act="import">${icon('upload')}読み込む</button></div>
        <input type="file" accept="application/json,.json" data-import hidden></div>
        ${ctx.native ? `<div class="rows mt12">${sw('album', albumOn(), '撮った写真をスマホのアルバムにも保存する', 'カメラで撮った写真を Pictures/ラーコレ にも保存します（1.0.17 までに保存した写真は Pictures/らーめん巡礼帖 に残ります）。アプリを消してもアルバムの写真は残ります')}</div>` : ''}</section>
      <section class="section"><h2>表示</h2><div class="rows">
        ${sw('unknown', state.filter.showUnknown !== false, '未判定の店を地図とリストに出す', '名前からジャンルが分からない店')}
        ${sw('mapDark', mapDarkOn(), '地図を暗くする', 'オフのときは、端末がダークモードでも明るい地図です')}
        ${row('palette', 'きせかえ', skinsHtml(), { attrs: 'data-act="skins"', chev: true })}
        ${row('eye-off', '非表示にした店', `${hiddenList.length}店`, { attrs: 'data-act="hidden"', chev: true })}
      </div></section>
      ${privacyRow || adFreeRow ? `<section class="section" id="ads-section"><h2>広告</h2><div class="rows">${adFreeRow}${privacyRow}</div></section>` : ''}
      <section class="section"><h2>このアプリについて</h2><div class="rows">
        ${row('info', '', 'データの出典（OpenStreetMap・地図）', { attrs: 'data-act="sources"', chev: true })}
        ${row('soup', '', 'ジャンルは「目安」です', { attrs: 'data-act="genre-note"', chev: true })}
        ${row('shield-check', '', 'プライバシーポリシー', { attrs: 'data-act="privacy"', chev: true })}
        <a class="row" href="mailto:${CONTACT}" data-external>${icon('mail')}<span class="v">お問い合わせ</span>${icon('chevron-right', 'chev')}</a>
        ${row('smartphone', 'バージョン', `${APP_VERSION}${meta.osmBase ? `<br><span class="sub">お店のデータ：${esc(meta.osmBase.slice(0, 10))}${meta.source === 'remote' ? '（最新版）' : ''}</span>` : ''}`)}
      </div><p class="sub mt12">運営：LLC IRIS</p></section>`;
  };
  page.body.addEventListener('click', async e => {
    // スイッチは行全体を押しても切り替わる（右の丸だけでなく、文字の所も）
    const swRow = e.target.closest('.row.sw-row');
    const swb = e.target.closest('[data-switch]') || (swRow && swRow.querySelector('[data-switch]'));
    if (swb) {
      if (swb.dataset.switch === 'mapDark') {
        const on = !mapDarkOn();
        try { localStorage.setItem('rj.mapDark', on ? 'yes' : 'no'); } catch { /* 保存できない */ }
        ctx.setMapDark(on);
      } else if (swb.dataset.switch === 'album') {
        const on = !albumOn();
        try { localStorage.setItem('rj.saveToAlbum', on ? 'yes' : 'no'); } catch { /* 保存できない */ }
        toast(on ? '撮った写真をアルバムにも保存します' : 'アルバムには保存しません');
      } else {
        state.filter.showUnknown = state.filter.showUnknown === false;
        try { localStorage.setItem('rj.filter', JSON.stringify(state.filter)); } catch { /* 保存できない */ }
        ctx.refreshShops();
      }
      render();
      return;
    }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'export') await busy(act, async () => { await exportData(); render(); });
    if (a === 'import') page.body.querySelector('[data-import]').click();
    if (a === 'privacy-options') ctx.native.showPrivacyOptions();
    if (a === 'ad-free' && await ctx.offerAdFree()) render();
    if (a === 'skins') { await ctx.openSkinSheet(); render(); }
    if (a === 'privacy') openPrivacy();
    if (a === 'hidden') await openHiddenList();
    if (a === 'sources') openDialog({ title: 'データの出典', html: sourcesHtml(), buttons: [{ label: '閉じる', value: true, cls: 'btn-outline' }] });
    if (a === 'genre-note') openDialog({ title: 'ジャンルは「目安」です', html: '<p>お店のジャンルは、チェーン名・店名などから当社が自動で付けた<strong>目安</strong>です。分からないお店は「未判定」になります。</p><p>違うときは、お店の詳細の「ジャンル」の行から自分の画面だけ直せます（複数のジャンルも選べます）。家系の店には、スープの作り方（店炊き・セントラルキッチン）も付けられます。</p>', buttons: [{ label: '閉じる', value: true, cls: 'btn-outline' }] });
  });
  page.body.addEventListener('change', async e => {
    if (!e.target.matches('[data-import]')) return;
    const file = e.target.files[0];
    e.target.value = '';
    if (file && await importData(await file.text())) render();
  });
  page.refresh = render;
  render();
}
// 使っているきせかえと残りの日数（例：「藍（アプリの色）あと12日」）
function skinsHtml() {
  const list = ctx.activeSkinList();
  if (!list.length) return '<span class="muted">使っていません</span>';
  return list.map(s => `${esc(s.label)}<span class="sub">（${esc(s.cat)}）${s.days === Infinity ? 'ずっと' : `あと${s.days}日`}</span>`).join('<br>');
}
// ジャンル付きの店のデータ（ODbL）の置き場所
const DATA_URL = 'https://github.com/llciris0329-blip/ramen-junreicho/blob/main/src/data/shops.json';
function sourcesHtml() {
  const meta = state.dataMeta || {};
  return `<ul class="bullets">
    <li>お店・地名：© <a href="https://www.openstreetmap.org/copyright" data-external>OpenStreetMap contributors</a>（ODbL）。${meta.osmBase ? `データの時点：${esc(meta.osmBase.slice(0, 10))}` : ''}</li>
    <li>お店のデータは週1回 OpenStreetMap から作り直しています。アプリは起動時（通信できるとき、1日1回まで）に最新版を読み込みます。</li>
    <li>ジャンルと都道府県の割り当ては LLC IRIS が加えたもので、ODbL 1.0 で公開しています（<a href="${DATA_URL}" data-external class="break-all">${DATA_URL}</a>）。</li>
    <li>地図：<a href="https://openfreemap.org/" data-external>© OpenFreeMap</a> <a href="https://www.openmaptiles.org/" data-external>© OpenMapTiles</a> © OpenStreetMap contributors。地図の表示に MapLibre GL JS を使っています。</li>
    <li>アイコン：Lucide（ISC License）。</li></ul>`;
}
async function openHiddenList() {
  const list = Object.entries(state.hiddenShops).sort((a, b) => b[1].at - a[1].at);
  const v = await openSheet({
    title: `非表示にした店（${list.length}店）`,
    html: list.length ? `<ul class="settings-list">${list.map(([id, h]) => `<li class="hidden-row switch-row"><span>${esc(h.name)}</span><button type="button" class="btn btn-outline" data-value="${esc(id)}">元に戻す</button></li>`).join('')}</ul>`
      : '<p class="muted">非表示にした店はありません。閉店した店などは、お店の詳細の「この店を非表示にする」で隠せます。</p>',
  });
  if (v) { await unhideShop(v); await openHiddenList(); }
}

// プライバシーポリシー：アプリの中のページとして重ねて出す（別のページへ移ると、戻ったときにアプリが読み直しになるため）
function openPrivacy() {
  const page = openPage('privacy', 'プライバシーポリシー');
  const frame = document.createElement('iframe');
  frame.className = 'page-frame';
  frame.title = 'プライバシーポリシー';
  frame.src = 'privacy.html?embed=1';
  page.el.querySelector('.page-scroll').replaceWith(frame);
}

async function exportData() {
  try {
    const backup = await makeBackup({ records: state.records, myShops: state.myShops, genreFixes: state.genreFixes, soupStyles: state.soupStyles, hiddenShops: state.hiddenShops, wantShops: state.wantShops }, blobToDataUrl);
    const text = JSON.stringify(backup);
    const name = `rakore-${todayStr()}.json`; // 1.0.18 から（中身の形・app の名前 ramen-junreicho は前と同じ）
    if (ctx.native) await ctx.native.shareTextFile(name, text);
    else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    try { localStorage.setItem('rj.lastExport', todayStr()); } catch { /* 保存できない */ }
    toast(`${state.records.length} 件の記録を書き出しました`);
  } catch (e) {
    console.warn('書き出し：', e && e.message);
    toast('書き出せませんでした');
  }
}

let importing = false;
export async function importData(text) {
  if (importing) return false; // 読み込み中にもう一度選ばれたときは何もしない
  importing = true;
  try { return await importDataOnce(text); } finally { importing = false; }
}
async function importDataOnce(text) {
  let data;
  try { data = parseBackup(text); } catch (e) { toast(e.message); return false; }
  const ok = await confirmDialog({
    title: '記録を読み込みますか？',
    message: `記録 ${data.records.length} 件・追加したお店 ${data.myShops.length} 件を読み込みます。同じ記録は、ファイルの内容で上書きされます。${data.skipped ? `（形が正しくない ${data.skipped} 件は読み込みません）` : ''}`,
    ok: '読み込む',
  });
  if (!ok) return false;
  try {
    // 写真は1枚ずつ確かめる。壊れた写真はその写真だけ外し、あとで枚数を知らせる（ほかは読み込む）
    let badPhotos = data.badPhotos || 0;
    for (const r of data.records) {
      const blobs = [];
      for (const p of r.photos) {
        try {
          const b = await dataUrlToBlob(p);
          if (!b.size) throw new Error('空の写真');
          // 画像として開けるか確かめる（base64 として正しくても画像でないものは外す）
          const bmp = await createImageBitmap(b);
          if (bmp.close) bmp.close();
          blobs.push(b);
        } catch { badPhotos++; }
      }
      r.photos = blobs;
    }
    await db.putMany('records', data.records);
    await db.putMany('myShops', data.myShops);
    await db.kvSet('genreFixes', { ...state.genreFixes, ...data.genreFixes });
    await db.kvSet('soupStyles', { ...state.soupStyles, ...data.soupStyles });
    await db.kvSet('hiddenShops', { ...state.hiddenShops, ...data.hiddenShops });
    await db.kvSet('wantShops', { ...state.wantShops, ...data.wantShops });
    await reloadUserData();
    ctx.refreshShops();
    toast(`${data.records.length} 件の記録を読み込みました${badPhotos ? `（壊れた写真 ${badPhotos} 枚は読み込みませんでした）` : ''}`, badPhotos ? 4000 : 2500);
    return true;
  } catch (e) {
    console.warn('読み込み：', e && e.message);
    toast('読み込めませんでした');
    return false;
  }
}
