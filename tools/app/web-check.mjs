// Web 版の動作確認（Playwright。手元の Google Chrome を使う）。npm run check:web
// v2 の画面（docs/design-v2.md）と 1.0.2 の機能を一通り操作して、画面を docs/screens/web-3x-*.png に保存する。
// コンソールのエラー（例外・console.error）が1つでもあれば失敗。
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { chromium } from 'playwright-core';
import { ROOT } from '../lib/paths.mjs';
import { REMOTE_SHOPS_URL } from '../../src/js/shopdata.js';

const OUT = path.join(ROOT, 'docs/screens');
const PORT = 8653;
const BASE = `http://localhost:${PORT}/`;
fs.mkdirSync(OUT, { recursive: true });
const server = spawn(process.execPath, [path.join(ROOT, 'tools/app/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK' : 'NG'}  ${name}${extra ? `（${extra}）` : ''}`); if (!ok) failed++; };
const errors = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const watch = (p, tag = '') => {
  p.on('pageerror', e => errors.push(`例外${tag}：${e.message}`));
  p.on('console', m => { if (m.type() === 'error') errors.push(`console.error${tag}：${m.text()}`); });
};
// 写真の撮影日時（EXIF）入りの JPEG を作る（ブラウザで描いた JPEG の先頭に APP1 を差し込む）
function withExif(jpeg, dt) {
  const u16 = v => [v & 255, v >> 8], u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
  const s = `${dt}\0`;
  const tiff = [0x49, 0x49, ...u16(42), ...u32(8), ...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0),
    ...u16(1), ...u16(0x9003), ...u16(2), ...u32(s.length), ...u32(44), ...u32(0), ...[...s].map(c => c.charCodeAt(0))];
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xFF, 0xE1, (app1.length + 2) >> 8, (app1.length + 2) & 255, ...app1]), jpeg.subarray(2)]);
}
// 押せるものが 44px 以上か（見えているものだけ）
const smallTargets = (p, scope) => p.evaluate(sel => [...document.querySelectorAll(`${sel} button, ${sel} input:not([type=file]), ${sel} a`)]
  .filter(b => b.offsetParent && b.getBoundingClientRect().width > 0)
  .map(b => ({ t: (b.getAttribute('aria-label') || b.textContent || b.type).trim().slice(0, 12), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) }))
  .filter(x => x.h < 44 || x.w < 44), scope);

try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP', acceptDownloads: true,
    permissions: ['geolocation'], geolocation: { latitude: 35.6595, longitude: 139.7005 }, // 渋谷駅のあたり
  });
  const page = await ctx.newPage();
  watch(page);
  const shot = name => page.screenshot({ path: path.join(OUT, `web-${name}.png`) });
  const toastText = async () => (await page.locator('#toast.show').textContent({ timeout: 3000 }).catch(() => '')) || '';
  const count = async () => Number(((await page.locator('[data-count-pill] b').textContent()) || '0').replace(/,/g, ''));
  const st = (expr, arg) => page.evaluate(expr, arg);

  // 1. 起動 → 現在地の説明カード → 地図
  await page.goto(BASE);
  await page.getByText('現在地を使いますか？').waitFor({ timeout: 10000 });
  await shot('30-location-card');
  await page.getByRole('button', { name: '現在地を使う' }).click();
  await page.waitForFunction(() => window.__rj.state.me && window.__rj.mapView()?.perf.firstShopsAt, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  check('店のデータを読み込んだ', await st(() => window.__rj.state.shops.length) > 8000);
  check('地図に店のピン（またはクラスタ）が出る', await st(() => window.__rj.mapView().map.queryRenderedFeatures({ layers: ['shop-points', 'clusters'] }).length) > 0);
  check('件数の札が地図の上に浮いている', (await count()) > 8000);
  check('画面に絵文字が無い（タブ・ボタン）', await st(() => !/[\u{1F300}-\u{1FAFF}]/u.test(document.body.innerText)));
  check('上の帯は朱（紺が残っていない）', await st(() => getComputedStyle(document.querySelector('.appbar')).backgroundColor) === 'rgb(168, 50, 42)');
  await shot('31-map');

  // 2. ジャンルのチップ・未判定の札・絞り込みシート
  const all = await count();
  await page.locator('[data-chips] [data-genre="iekei"]').first().click();
  const iekei = await count();
  check('チップ「家系」で絞り込める', iekei < all && iekei > 0, `${all} → ${iekei}`);
  // 1.0.6：「未判定の店も◯店あります」の案内は出さない（未判定は「未判定」チップと絞り込みシートで出す）
  check('ジャンルで絞っても「未判定の店も◯店」の案内は出ない（地図・リスト）', await page.locator('[data-toggle-unknown], [data-hint], .hint-pill').count() === 0 && !(await page.locator('body').textContent()).includes('未判定の店も'));
  await page.locator('[data-chips] [data-genre="unknown"]').first().click();
  check('「未判定」チップで未判定の店も一緒に出せる', (await count()) > iekei && await st(() => window.__rj.state.filter.genres.join(',')) === 'iekei,unknown');
  await shot('32-map-genre');
  await page.locator('[data-chips] [data-genre="unknown"]').first().click();
  for (const g of ['miso', 'tonkotsu', 'jiro', 'tsukemen']) await page.locator(`[data-chips] [data-genre="${g}"]`).first().click();
  const pillH = await st(() => document.querySelector('[data-count-pill]').getBoundingClientRect().height);
  check('ジャンルを5つ選んでも件数の札は1行（長いときは省略）', pillH <= 40, `${pillH}px`);
  await page.locator('[data-chips] [data-genre=""]').first().click();
  await page.locator('#screen-map .filter-btn').click();
  await page.locator('.bsheet').waitFor();
  await page.locator('.bsheet [data-visit="todo"]').click();
  await page.locator('.bsheet [data-sw="openNow"]').click();
  await page.waitForTimeout(200);
  await shot('33-filter-sheet');
  const sheetSmall = await smallTargets(page, '.bsheet');
  check('絞り込みシートの押せるものが44px以上', sheetSmall.length === 0, JSON.stringify(sheetSmall));
  const applyLabel = await page.locator('.bsheet .btn-row [data-index="1"]').textContent();
  await page.locator('.bsheet .btn-row [data-index="1"]').click();
  const openCount = await count();
  check('「営業中の店だけ」で絞れる（件数がシートの表示と同じ）', openCount > 0 && openCount < all && applyLabel.includes(openCount.toLocaleString()), `${openCount}・${applyLabel}`);
  check('絞り込みボタンに絞っている数が出る', (await page.locator('#screen-map [data-filter-badge]').textContent()) === '2');
  await page.locator('#screen-map .filter-btn').click();
  await page.locator('.bsheet .btn-row [data-index="0"]').click();
  check('「解除する」で元に戻る', (await count()) === all);

  // 3. ピンを押す → 店カード（行きたい）
  check('まとまりの丸と数字は拡大（14以上）では描かない（数字だけ残らない）', await st(() => { const m = window.__rj.mapView().map; return m.getLayer('cluster-count').maxzoom === 14 && m.getLayer('clusters').maxzoom === 14; }));
  await st(() => window.__rj.mapView().map.jumpTo({ zoom: 16 }));
  await page.waitForTimeout(2500);
  const pt = await st(() => {
    const mv = window.__rj.mapView();
    const r = mv.map.getContainer().getBoundingClientRect();
    const mid = { x: r.width / 2, y: r.height * 0.45 };
    const fs = mv.map.queryRenderedFeatures({ layers: ['shop-points'] }).map(f => ({ f, p: mv.map.project(f.geometry.coordinates) }))
      .filter(x => x.p.y > 90).sort((a, b) => Math.hypot(a.p.x - mid.x, a.p.y - mid.y) - Math.hypot(b.p.x - mid.x, b.p.y - mid.y));
    return fs.length ? { x: r.left + fs[0].p.x, y: r.top + fs[0].p.y, id: fs[0].f.properties.id } : null;
  });
  check('ズームすると店のピンが出る', !!pt);
  await page.mouse.click(pt.x, pt.y);
  await page.locator('#shop-sheet:not([hidden])').waitFor({ timeout: 5000 });
  await page.waitForTimeout(500);
  check('店カードに「記録する」（主）・ルート・詳しく', await page.locator('#shop-sheet .sheet-actions .btn').count() === 3);
  check('選んだ店がしずく形のピンになる', await page.waitForFunction(() => window.__rj.mapView().map.queryRenderedFeatures({ layers: ['selected-pin'] }).length === 1, null, { timeout: 15000 }).then(() => true).catch(() => false));
  check('店カードに営業時間の状態が出る', /営業中|準備中|営業時間不明|本日定休/.test(await page.locator('#shop-sheet .meta').textContent()));
  // 1.0.4：営業時間は日本語（今日の分）。しおりのボタンの真ん中と店名の1行目がそろう
  const cardMeta = await page.locator('#shop-sheet .meta').textContent();
  check('店カードの営業時間は日本語（「今日 11:00〜」など）', !/営業中|準備中/.test(cardMeta) || /今日 (\d|定休|24時間)/.test(cardMeta), cardMeta.trim());
  const wantAlign = await st(() => { const b = document.querySelector('#shop-sheet .want-btn').getBoundingClientRect(), n = document.querySelector('#shop-sheet .shop-name'), r = n.getBoundingClientRect(), cs = getComputedStyle(n); return Math.round(Math.abs((b.top + b.height / 2) - (r.top + parseFloat(cs.paddingTop) + parseFloat(cs.lineHeight) / 2))); });
  check('しおりのボタンと店名の1行目の高さがそろう', wantAlign <= 3, `${wantAlign}px ずれ`);
  const closedLine = await st(async () => { const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']; const { openLine } = await import('./js/app.js'); return openLine({ hours: `00:00-24:00; ${days[new Date().getDay()]} off` }); });
  check('定休日の店カードは「本日定休」だけ（「準備中」「今日 定休」を並べない）', closedLine.includes('本日定休') && !closedLine.includes('準備中') && !closedLine.includes('今日'), closedLine);
  check('名前のない店は地図・リストに出さない', await st(() => !window.__rj.state.shops.some(s => s.noname && !s.visits && !s.want)));
  const cardSmall = await smallTargets(page, '#shop-sheet');
  check('店カードの押せるものが44px以上', cardSmall.length === 0, JSON.stringify(cardSmall));
  pt.id = await page.locator('#shop-sheet [data-action="toggle-want"]').getAttribute('data-id'); // 重なったピンでは押した店と違うことがあるので、カードの店で確かめる
  await page.locator('#shop-sheet [data-action="toggle-want"]').click();
  await page.waitForTimeout(500);
  check('「行きたい」に入れられる', await st(id => !!window.__rj.state.wantShops[id], pt.id));
  await shot('34-shop-card');
  await page.locator('#screen-map .filter-btn').click();
  await page.locator('.bsheet [data-sw="want"]').click();
  await page.locator('.bsheet .btn-row [data-index="1"]').click();
  check('絞り込み「行きたいの店だけ」', (await count()) === 1);
  await page.locator('#screen-map .filter-btn').click();
  await page.locator('.bsheet .btn-row [data-index="0"]').click();
  await page.locator('#shop-sheet [data-action="close-sheet"]').click();

  // 4. 検索（駅名）
  await page.locator('#map-search').fill('新宿');
  await page.locator('#map-suggest:not([hidden]) [data-suggest]').first().waitFor({ timeout: 5000 });
  check('検索の候補の店に都道府県と距離', /(都|道|府|県)・[\d.]+k?m/.test(await page.locator('#map-suggest').textContent()));
  const c0 = await st(() => window.__rj.mapView().center());
  await page.locator('#map-suggest [data-suggest]').first().click();
  await page.waitForFunction(c => { const n = window.__rj.mapView().center(); return Math.abs(n.lat - c.lat) + Math.abs(n.lon - c.lon) > 0.01; }, c0, { timeout: 15000 }).catch(() => {});
  const c1 = await st(() => window.__rj.mapView().center());
  check('候補を選ぶと地図が動く', Math.abs(c1.lat - c0.lat) + Math.abs(c1.lon - c0.lon) > 0.01);

  // 5. リスト
  await page.locator('.tabs [data-tab="list"]').click();
  await page.locator('#shop-list .shop-row').first().waitFor();
  check('リスト：現在地から近い順に50件', (await page.locator('#list-origin').textContent()).includes('現在地') && await page.locator('#shop-list .shop-row').count() === 50);
  await page.locator('#list-search').fill('一蘭');
  await page.waitForFunction(() => document.querySelectorAll('#shop-list .shop-row').length < 50, null, { timeout: 5000 }).catch(() => {});
  const ichiran = await page.locator('#shop-list .shop-row-name').allTextContents();
  check('リストの検索で店名をしぼれる', ichiran.length > 0 && ichiran.every(t => t.includes('一蘭')), `${ichiran.length}件`);
  await page.locator('#list-search').fill('');
  await page.waitForTimeout(500);
  await shot('35-list');

  // 6. 店の詳細：ジャンル複数・家系のスープ・非表示
  await page.locator('#shop-list .shop-row').first().click();
  await page.locator('.page[data-page="shop"]').waitFor();
  const shopId = await page.locator('.page[data-page="shop"] [data-action="toggle-want"]').first().getAttribute('data-id');
  await page.locator('.page[data-page="shop"] [data-act="genre"]').click();
  for (const g of ['iekei', 'shoyu']) await page.locator(`.bsheet [data-pick-genre="${g}"]`).click();
  await page.locator('.bsheet .btn-row [data-index="1"]').click();
  await page.waitForTimeout(300);
  await page.locator('.page[data-page="shop"] [data-soup="tendaki"]').click();
  await page.waitForTimeout(300);
  check('ジャンルを複数（家系・醤油）付け、家系に「店炊き」', (await page.locator('.page[data-page="shop"] .tags').first().textContent()).includes('店炊き') && (await st(id => window.__rj.state.shopById.get(id).genres.join(','), shopId)) === 'iekei,shoyu');
  await shot('36-shop-detail');
  const hoursShop = await st(() => window.__rj.state.shops.find(s => s.hours && /^Mo-Su \d/.test(s.hours)).id);
  await page.evaluate(async id => (await import('./js/pages.js')).openShop(id), hoursShop);
  await page.waitForTimeout(300);
  const hoursRow = await page.locator('.page[data-page="shop"]').last().locator('.row', { hasText: '営業時間' }).textContent();
  const hoursText = await st(id => window.__rj.state.shopById.get(id).hours, hoursShop);
  check('店の詳細の営業時間は日本語で1回だけ出る（OSM の書き方は出さない）', /月〜日 \d{1,2}:\d{2}〜/.test(hoursRow) && !hoursRow.includes(hoursText) && hoursRow.split('〜日').length === 2, hoursRow.trim());
  await page.locator('.page[data-page="shop"]').last().locator('[data-page-back]').click();
  // 読めない書き方の営業時間は、OSM の文字を出さず「お店の情報をご確認ください」
  const oddShop = await st(async () => { const { parseOpeningHours } = await import('./js/hours.js'); const s = window.__rj.state.shops.find(x => x.hours && !parseOpeningHours(x.hours)); return s && { id: s.id, hours: s.hours }; });
  await page.evaluate(async id => (await import('./js/pages.js')).openShop(id), oddShop.id);
  await page.waitForTimeout(300);
  const oddRow = await page.locator('.page[data-page="shop"]').last().locator('.row', { hasText: '営業時間' }).textContent();
  check('読めない営業時間は原文を出さず「お店の情報をご確認ください」', oddRow.includes('お店の情報をご確認ください') && !oddRow.includes(oddShop.hours), oddRow.trim());
  await page.locator('.page[data-page="shop"]').last().locator('[data-page-back]').click();
  const detailSmall = await smallTargets(page, '.page[data-page="shop"]');
  check('店の詳細の押せるものが44px以上', detailSmall.length === 0, JSON.stringify(detailSmall));

  // 7. 記録の入力（写真の撮影日時・トッピング・価格）
  await page.locator('.page[data-page="shop"] [data-act="record"]').first().click();
  await page.locator('.page[data-page="record-edit"]').waitFor();
  check('ジャンルはお店の目安だけ＋「ほかのジャンル」', await page.locator('.page[data-page="record-edit"] [data-genre-pick]').count() === 2 && await page.locator('[data-other-genres]').count() === 1);
  const jpeg = Buffer.from((await st(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const x = c.getContext('2d'); x.fillStyle = '#c88a3a'; x.fillRect(0, 0, 400, 300); return c.toDataURL('image/jpeg', 0.8); })).split(',')[1], 'base64');
  await page.locator('[data-add-photo]').click();
  await page.locator('.bsheet').waitFor();
  await shot('37-photo-source');
  await page.locator('.bsheet .btn-row [data-index="0"]').click();
  await page.locator('[data-file="library"]').setInputFiles({ name: 'ramen.jpg', mimeType: 'image/jpeg', buffer: withExif(jpeg, '2026:11:28 12:34:56') });
  await page.locator('.slot img').first().waitFor({ timeout: 5000 });
  check('写真の撮影日時が日付・時刻に入る', (await page.locator('#rec-date').inputValue()) === '2026-11-28' && (await page.locator('#rec-time').inputValue()) === '12:34');
  check('日付・時刻の欄にアプリのアイコンを重ねない（アイコンは入力欄のもの1つ）', await page.locator('.dt-row svg').count() === 0);
  await page.locator('[data-star="4"]').click();
  await page.locator('[data-level="firmness"][data-value="high"]').click();
  for (const t of ['味玉', '海苔', 'ライス']) await page.locator(`[data-topping="${t}"]`).click();
  await page.locator('#rec-price').fill('-500');
  check('価格に負の数を入れるとその場で知らせる', await page.locator('#rec-price-err').isVisible());
  await page.locator('[data-save]').click();
  await page.waitForTimeout(500);
  const saveGap = await st(() => { const t = document.querySelector('#toast.show'); return Math.round(document.querySelector('.savebar').getBoundingClientRect().top - (t.offsetTop + t.offsetHeight)); });
  check('お知らせは「保存する」の帯に重ならない', saveGap >= 0, `${saveGap}px`);
  await page.locator('#rec-price').fill('');
  await page.locator('#rec-price').pressSequentially('1e9');
  check('価格に大きすぎる数を入れてもその場で知らせる', await page.locator('#rec-price-err').isVisible());
  await page.locator('#rec-price').fill('');
  await page.locator('#rec-price').fill('1050');
  check('正しい価格なら知らせは消える', !(await page.locator('#rec-price-err').isVisible()));
  await page.locator('#rec-menu').fill('特製らーめん');
  await page.locator('#rec-memo').fill('<b>エスケープ確認</b> 海苔多め');
  check('写真の注意書き（アプリ内に保存）', (await page.locator('.photo-note').first().textContent()).includes('保存されます'));
  const editSmall = await smallTargets(page, '.page[data-page="record-edit"]');
  check('記録の入力の押せるものが44px以上', editSmall.length === 0, JSON.stringify(editSmall));
  await shot('37-record-edit');
  await page.locator('[data-save]').click();
  const savedToast = await page.waitForFunction(() => { const t = document.querySelector('#toast.show'); return t && t.textContent.includes('保存しました') && t.textContent; }, null, { timeout: 5000 }).then(h => h.jsonValue()).catch(() => toastText());
  check('保存すると「保存しました」＋「見る」', savedToast.includes('保存しました') && await page.locator('#toast .toast-action').count() === 1, savedToast);
  await page.locator('#records .rec-tile').first().waitFor();
  const saved = await st(() => window.__rj.state.records[0]);
  check('訪問時刻・トッピング・価格が保存される', saved.time === '12:34' && saved.toppings.join(',') === '味玉,海苔,ライス' && saved.price === 1050);
  await page.waitForTimeout(2600);
  await shot('38-records-grid');

  // 8. 記録の詳細 → 編集
  await page.locator('#records .rec-tile').first().click();
  await page.locator('.page[data-page="record-detail"]').waitFor();
  const detail = await page.locator('.page[data-page="record-detail"]').textContent();
  check('記録の詳細に写真・好み・トッピング・価格・メモ', detail.includes('味玉') && detail.includes('1,050円') && detail.includes('かため') && await page.locator('.rd-track img').count() === 1);
  check('メモのタグは文字のまま（画面に入らない）', await page.locator('.page[data-page="record-detail"] b').count() === 0);
  await shot('39-record-detail');
  await page.locator('.page[data-page="record-detail"] [data-edit]').click();
  await page.locator('#rec-menu').fill('特製らーめん（大盛り）');
  await page.locator('.page[data-page="record-edit"] [data-save]').click();
  await page.waitForTimeout(500);
  check('記録を直せる', (await st(() => window.__rj.state.records[0].menu)) === '特製らーめん（大盛り）');

  // 9. 2件目：店選び（検索）→ 自分で店を追加 → 写真なし
  await page.waitForTimeout(2600);
  await page.locator('#fab-record').click();
  await page.locator('.page[data-page="shop-pick"] [data-pick]').first().waitFor();
  await page.locator('.page[data-page="shop-pick"] [data-q]').fill('一蘭');
  await page.waitForTimeout(300);
  check('店選びは検索欄が常にあり、近い順・都道府県と距離つき', (await page.locator('.page[data-page="shop-pick"] .shop-row-sub').first().textContent()).includes('都'));
  await shot('40-shop-pick');
  await page.locator('.page[data-page="shop-pick"] [data-add]').click();
  await page.locator('#add-name').fill('テスト中華そば');
  await page.locator('.page[data-page="shop-add"] [data-genre-pick="shoyu"]').click();
  await page.evaluate(() => { const b = document.querySelector('.page[data-page="shop-add"] [data-save]'); b.click(); b.click(); });
  await page.locator('.page[data-page="record-edit"]').waitFor();
  await page.waitForTimeout(300);
  check('「追加する」の連打で店が重複しない', (await st(() => window.__rj.state.myShops.length)) === 1);
  await page.locator('[data-star="3"]').click();
  await page.locator('.page[data-page="record-edit"] [data-save]').click();
  await page.waitForTimeout(800);
  check('写真が無い記録は丼のアイコン（暗い四角にしない）', await page.locator('#records .rec-photo .noimg').count() >= 1);

  // 10. 見せ方：リスト・お店ごと・カレンダー
  await page.locator('[data-view="list"]').click();
  check('見せ方「リスト」', await page.locator('#records .rec-row').count() === 2);
  check('合計の段の「◯ ジャンル」が単語の途中で折り返さない', await st(() => [...document.querySelectorAll('.rec-summary .detail span')].every(s => s.getClientRects().length === 1)));
  await shot('41-records-list');
  await page.locator('[data-view="shop"]').click();
  check('見せ方「お店ごと」（回数・最後の日）', (await page.locator('#records').textContent()).includes('1回') && await page.locator('#records .rec-row').count() === 2);
  await shot('42-records-shop');
  await page.locator('[data-view="calendar"]').click();
  check('見せ方「カレンダー」', await page.locator('#records .cal-day.has').count() >= 1);
  await shot('43-records-calendar');
  const calGap = await st(() => { window.scrollTo(0, document.body.scrollHeight); const sc = document.querySelector('#screen-records'); if (sc) sc.scrollTop = sc.scrollHeight; const days = document.querySelectorAll('#records .cal-day'); const last = days[days.length - 1].getBoundingClientRect(); return Math.round(document.querySelector('#fab-record').getBoundingClientRect().top - last.bottom); });
  check('カレンダーの最後の行が「記録する」ボタンに隠れない', calGap >= 8, `${calGap}px`);
  await page.locator('#records .cal-day.has').first().click();
  await page.waitForTimeout(400);
  check('カレンダーの日を押すと記録が開く', await page.locator('.page[data-page="record-detail"], .bsheet').count() >= 1);
  await page.keyboard.press('Escape');
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  await page.locator('[data-view="grid"]').click();

  // 11. 図鑑：番付・統計・店数・ジャンルのシート → 地図で探す
  await page.locator('.tabs [data-tab="zukan"]').click();
  await page.locator('#zukan .rank-card').waitFor();
  const zk = await page.locator('#zukan').textContent();
  check('番付「序ノ口」・店数・バッジ（店数のバッジを含む）', zk.includes('序ノ口') && zk.includes('10店制覇') && await page.locator('.badge.earned').count() >= 1);
  check('都道府県のタイル47個・行った店の多い都道府県', await page.locator('.pref-tile').count() === 47 && await page.locator('.pref-top li').count() >= 1);
  const tiles = await page.locator('.pref-tile').allTextContents();
  check('都道府県のタイルは正しい略し方（神奈川・和歌山・鹿児島）', ['神奈川', '和歌山', '鹿児島', '北海道'].every(n => tiles.includes(n)) && !tiles.some(t => ['神奈', '和歌', '鹿児'].includes(t)));
  const regionBreak = await st(() => [...document.querySelectorAll('.pref-region .rname')].every(el => {
    // 「・」の前後の語の中では折り返さない（同じ語の文字は同じ行）
    const text = el.textContent, node = el.firstChild && el.firstChild.nodeType === 3 ? el : el;
    const tops = []; const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT); let t, i = 0;
    while ((t = walker.nextNode())) for (let k = 0; k < t.length; k++) { const r = document.createRange(); r.setStart(t, k); r.setEnd(t, k + 1); tops.push([text[i++], Math.round(r.getBoundingClientRect().top)]); }
    return text.split('・').every((w, wi, arr) => { const start = arr.slice(0, wi).join('・').length + (wi ? 1 : 0); const ys = tops.slice(start, start + w.length).map(x => x[1]); return new Set(ys).size <= 1; });
  }));
  check('地方の名前は「・」の所でだけ折り返す（「九州・沖／縄」にならない）', regionBreak);
  const tileTight = await st(() => [...document.querySelectorAll('.pref-tile')].filter(t => t.scrollWidth > t.clientWidth || t.clientWidth - t.scrollWidth < 0).length);
  check('都道府県のタイルの文字が枠からはみ出さない', tileTight === 0);
  const nearLine = await st(() => { const g = document.querySelector('.genre-card .gnear'); if (!g) return true; return g.getBoundingClientRect().top >= g.parentElement.getBoundingClientRect().top + 8; });
  check('ジャンル図鑑のカードは「まだ」と「近くに◯店」の2行', nearLine);
  await shot('44-zukan');
  const prefFit = await st(() => { const c = document.querySelector('#z-pref .card'); return c.scrollWidth <= c.clientWidth + 1 && [...document.querySelectorAll('.pref-tile')].every(t => { const r = t.getBoundingClientRect(), cr = c.getBoundingClientRect(); return r.right <= cr.right + 1 && r.left >= cr.left - 1; }); });
  check('都道府県のタイルが枠の中に全部入る（横スクロールなし）', prefFit);
  const statOver = await st(() => [...document.querySelectorAll('.stat')].filter(c => c.scrollWidth > c.clientWidth + 1).length);
  check('図鑑の統計カードの見出しが枠からはみ出さない', statOver === 0, `${statOver}枚`);
  for (const w of [375, 412]) {
    await page.setViewportSize({ width: w, height: 812 });
    await page.waitForTimeout(200);
    check(`幅${w}pxでも都道府県のタイルが枠に入る`, await st(() => { const c = document.querySelector('#z-pref .card'); return c.scrollWidth <= c.clientWidth + 1; }));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-genre-card="miso"]').click();
  await page.locator('.bsheet').waitFor();
  await shot('45-genre-sheet');
  await page.locator('.bsheet .btn-row [data-index="0"]').click();
  await page.waitForTimeout(800);
  check('ジャンルのシートから「このジャンルの店を地図で探す」', await page.locator('#screen-map:not([hidden])').count() === 1 && (await st(() => window.__rj.state.filter.genres.join(','))) === 'miso');
  await page.locator('[data-chips] [data-genre=""]').first().click();

  // 12. 店を非表示 → 設定の一覧から元に戻す
  await st(id => window.__rj.showTab('list'), null);
  await page.locator('#shop-list .shop-row').nth(1).click();
  const hideId = await page.locator('.page[data-page="shop"] [data-action="hide-shop"]').getAttribute('data-id');
  await page.locator('.page[data-page="shop"] [data-action="hide-shop"]').click();
  await page.getByRole('dialog').getByRole('button', { name: '非表示にする' }).click();
  await page.waitForTimeout(400);
  check('非表示にした店は出ない', await st(id => !window.__rj.state.shops.some(s => s.id === id), hideId));

  // 13. 設定：保存場所・書き出し（版3）・読み込み・非表示の一覧・プライバシーポリシー
  await page.locator('#menu-btn').click();
  await page.locator('.page[data-page="settings"]').waitFor();
  check('設定の先頭に「記録の保存場所」（件数・写真・容量・最後の書き出し）', /記録 2 件・写真 1 枚・約 [\d.]+ MB/.test(await page.locator('#storage').textContent()) && (await page.locator('#storage').textContent()).includes('まだ'));
  await shot('46-settings');
  await page.locator('.page[data-page="settings"] [data-act="sources"]').click();
  check('データの出典にジャンル付きデータの置き場所（GitHub）', (await page.getByRole('dialog').textContent()).includes('github.com/llciris0329-blip/ramen-junreicho/blob/main/src/data/shops.json'));
  await page.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="export"]').click()]);
  const exported = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  check('書き出しは版3（行きたい・トッピング・価格・時刻・スープ・非表示）', exported.version === 3 && !!exported.wantShops[pt.id] && exported.records.some(r => r.toppings.length === 3 && r.price === 1050 && r.time === '12:34') && exported.soupStyles[shopId] === 'tendaki' && !!exported.hiddenShops[hideId]);
  await page.locator('[data-act="hidden"]').click();
  await page.locator('.bsheet').waitFor();
  await page.locator(`.bsheet [data-value="${hideId}"]`).click();
  await page.waitForTimeout(500);
  check('「非表示にした店」から元に戻せる', await st(id => window.__rj.state.shops.some(s => s.id === id), hideId));
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelectorAll('.sheet-backdrop').forEach(b => b.click()));
  await page.waitForTimeout(300);
  // 記録を全部消して読み込む
  await page.evaluate(async () => { const db = await import('./js/db.js'); for (const r of window.__rj.state.records) await db.remove('records', r.id); });
  await page.reload();
  await page.waitForFunction(() => window.__rj && window.__rj.state.shops.length > 0);
  await page.locator('#menu-btn').click();
  await page.locator('[data-import]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
  await page.getByRole('dialog').getByRole('button', { name: '読み込む' }).click();
  await page.waitForTimeout(1200);
  check('読み込むと記録（写真・新しい項目つき）と行きたい店が戻る', await st(() => window.__rj.state.records.length === 2 && window.__rj.state.records.some(r => r.photos[0] instanceof Blob && r.price === 1050)) && await st(id => !!window.__rj.state.wantShops[id], pt.id));
  const v1 = { app: 'ramen-junreicho', version: 1, records: [{ id: 'old-1', date: '2025-01-02', genre: 'miso', shopName: '古い形の店', photos: [] }], genreFixes: { [shopId]: 'miso' } };
  await page.locator('[data-import]').setInputFiles({ name: 'v1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1)) });
  await page.getByRole('dialog').getByRole('button', { name: '読み込む' }).click();
  await page.waitForTimeout(800);
  const notImage = { app: 'ramen-junreicho', version: 3, records: [{ id: 'bad-img', date: '2026-11-01', genre: 'miso', shopName: '画像の確認', photos: ['data:image/png;base64,AAAA', exported.records.find(r => r.photos.length).photos[0]] }] };
  await page.locator('[data-import]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(notImage)) });
  await page.getByRole('dialog').getByRole('button', { name: '読み込む' }).click();
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('壊れた写真'), null, { timeout: 5000 }).catch(() => {});
  check('画像にならない写真は外して知らせる', await st(() => (window.__rj.state.records.find(r => r.id === 'bad-img') || {}).photos?.length === 1) && (await page.locator('#toast').textContent()).includes('壊れた写真 1 枚'));
  check('古い版（版1）のファイルも読める', await st(() => window.__rj.state.records.some(r => r.id === 'old-1' && r.toppings.length === 0 && r.time === '')));
  await page.locator('[data-act="privacy"]').click();
  await page.locator('.page[data-page="privacy"] iframe').waitFor();
  await page.waitForTimeout(800);
  const pp = await page.frameLocator('.page[data-page="privacy"] iframe').locator('main').textContent();
  check('プライバシーポリシーに撮影日時・トッピング等の記載', pp.includes('撮影日時') && pp.includes('トッピング'));
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());

  // 14. 下書き：入力中に読み直しても戻る
  const anyShop = await st(() => window.__rj.state.shops[0].id);
  await page.evaluate(async id => (await import('./js/pages.js')).openRecordEdit({ shopId: id }), anyShop);
  await page.locator('#rec-menu').fill('下書きの確認');
  await page.waitForTimeout(800);
  await page.reload();
  await page.locator('.page[data-page="record-edit"]').waitFor({ timeout: 15000 }).catch(() => {});
  check('読み直しても入力中の記録（下書き）に戻る', (await page.locator('#rec-menu').inputValue().catch(() => '')) === '下書きの確認');
  await page.locator('.page[data-page="record-edit"] [data-page-back]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'やめる' }).click();

  // 15. 空の状態・ダークモード
  await page.emulateMedia({ colorScheme: 'dark' });
  // ダークモードで朱の文字（選んだタブ・件数・文字ボタン・削除ボタン）のコントラストが 4.5 以上
  const lum = c => { const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  await page.locator('.tabs [data-tab="map"]').click();
  await page.waitForTimeout(300);
  const darkColors = await st(() => {
    const bgOf = el => { while (el) { const c = getComputedStyle(el).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; el = el.parentElement; } return getComputedStyle(document.body).backgroundColor; };
    return [['選んだタブ', '.tabs [aria-current="page"]'], ['件数の数字', '[data-count-pill] b']].map(([n, sel]) => { const e = document.querySelector(sel); return [n, getComputedStyle(e).color, bgOf(e)]; });
  });
  for (const [n, fg, bg] of darkColors) check(`ダークモード：${n}の文字のコントラストが4.5以上`, ratio(fg, bg) >= 4.5, ratio(fg, bg).toFixed(2));
  await page.locator('.tabs [data-tab="records"]').click();
  await page.waitForTimeout(400);
  await shot('47-records-dark');
  await page.locator('.tabs [data-tab="zukan"]').click();
  await page.waitForTimeout(300);
  await shot('48-zukan-dark');
  // 1.0.6：端末がダークモードでも地図は明るい（liberty）。設定の「地図を暗くする」をオンにしたときだけ dark
  await page.reload();
  await page.waitForFunction(() => window.__rj && window.__rj.mapView() && window.__rj.mapView().perf.firstShopsAt, null, { timeout: 30000 });
  const creditSum = () => st(() => getComputedStyle(document.querySelector('.map-credit')).backgroundColor.match(/\d+/g).slice(0, 3).map(Number).reduce((a, b) => a + b, 0));
  check('端末がダークモードでも地図は明るい地図（liberty）・出典の帯も明るい', await st(() => window.__rj.mapView().styleUrl().endsWith('/styles/liberty') && !performance.getEntriesByType('resource').some(e => e.name.endsWith('/styles/dark'))) && (await creditSum()) > 600);
  await page.waitForTimeout(1000);
  await shot('49-map-darkmode-light-map');
  await page.locator('#menu-btn').click();
  const darkSw = page.locator('.page[data-page="settings"] [data-switch="mapDark"]');
  check('設定に「地図を暗くする」（初期オフ）', (await darkSw.getAttribute('aria-checked')) === 'false');
  // 1.0.8：スイッチは行の文字を押しても切り替わる
  await page.locator('.page[data-page="settings"] .row.sw-row', { hasText: '地図を暗くする' }).locator('.v').click();
  check('設定のスイッチは行の文字を押しても切り替わる', (await page.locator('.page[data-page="settings"] [data-switch="mapDark"]').getAttribute('aria-checked')) === 'true');
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  const darkOn = await page.waitForFunction(() => { const v = window.__rj.mapView(); return v.styleUrl().endsWith('/styles/dark') && v.map.isStyleLoaded() && !!v.map.getLayer('shop-points') && v.map.querySourceFeatures('shops').length > 0; }, null, { timeout: 20000 }).then(() => true).catch(() => false);
  check('「地図を暗くする」をオンにすると dark スタイル（店の層も残る）・出典の帯も暗い', darkOn && (await creditSum()) < 200 && (await page.locator('.map-credit').textContent()).includes('OpenStreetMap'));
  await page.waitForTimeout(1000);
  await shot('50-map-dark-setting');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(500);
  check('オンのときは端末がライトでも暗い地図のまま', await st(() => window.__rj.mapView().styleUrl().endsWith('/styles/dark')));
  await page.reload();
  await page.waitForFunction(() => window.__rj && window.__rj.mapView() && window.__rj.mapView().perf.firstShopsAt, null, { timeout: 30000 });
  check('「地図を暗くする」は読み直しても覚えている', await st(() => window.__rj.mapView().styleUrl().endsWith('/styles/dark')));
  await page.locator('#menu-btn').click();
  await page.locator('.page[data-page="settings"] [data-switch="mapDark"]').click();
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  check('オフに戻すと明るい地図', await page.waitForFunction(() => window.__rj.mapView().styleUrl().endsWith('/styles/liberty') && window.__rj.mapView().map.isStyleLoaded(), null, { timeout: 20000 }).then(() => true).catch(() => false));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });

  // Web 版のブラウザの「戻る」：アプリの中の前の画面に戻る（アプリの外に出ない）
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  await st(() => window.__rj.showTab('records'));
  await page.evaluate(async id => (await import('./js/pages.js')).openShop(id), await st(() => window.__rj.state.shops[0].id));
  await page.waitForTimeout(300);
  await page.goBack();
  await page.waitForTimeout(500);
  const back1 = await st(() => ({ url: location.href, pages: document.querySelectorAll('.page').length, records: !document.querySelector('#screen-records').hidden }));
  await page.goBack();
  await page.waitForTimeout(500);
  const back2 = await st(() => ({ url: location.href, map: !document.querySelector('#screen-map').hidden }));
  check('Web 版のブラウザの「戻る」で、重ねたページ → 地図タブの順に戻る（アプリの外に出ない）', back1.url.startsWith(BASE) && back1.pages === 0 && back1.records && back2.url.startsWith(BASE) && back2.map, JSON.stringify([back1, back2]));

  // 17. リワード広告のごほうび（Web 版：広告なしでそのまま渡す。24時間広告なしは出さない）
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  await st(() => { localStorage.removeItem('rj.omikuji'); localStorage.removeItem('rj.skins'); window.__rj.showTab('map'); });
  // 1.0.9：おみくじは下のタブの5つ目。5つのタブはどれも44px以上で、文字が切れない
  for (const w of [320, 375]) {
    await page.setViewportSize({ width: w, height: 812 });
    await page.waitForTimeout(200);
    const tabs = await st(() => [...document.querySelectorAll('.tabs button')].map(b => ({ w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), cut: b.scrollWidth > b.clientWidth + 1, t: b.textContent.trim() })));
    check(`幅${w}px：下のタブは5つ（おみくじが一番右）・どれも44px以上・文字が切れない`, tabs.length === 5 && tabs[4].t === 'おみくじ' && tabs.every(t => t.w >= 44 && t.h >= 44 && !t.cut), JSON.stringify(tabs));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.tabs [data-tab="omikuji"]').click();
  const omScreen = await page.locator('#omikuji').textContent();
  check('おみくじの画面：説明（まだ行っていない店・1日1回無料・引き直しは広告）とくじ箱の絵と「おみくじを引く」', omScreen.includes('まだ行っていない店') && omScreen.includes('1日1回は無料') && omScreen.includes('引き直し') && await page.locator('#omikuji .omikuji-art').count() === 1 && (await page.locator('#omikuji-draw').textContent()).includes('おみくじを引く'));
  check('地図の上の丸いおみくじボタンは無い', await page.locator('#omikuji-btn, .fab-omikuji').count() === 0);
  await shot('53-omikuji-screen');
  // 出たお知らせを覚えておく（重い環境では、確かめる前に消えることがあるため）
  await st(() => { window.__toastLog = []; new MutationObserver(() => { const t = document.querySelector('#toast'); if (t.classList.contains('show')) window.__toastLog.push(t.textContent); }).observe(document.querySelector('#toast'), { attributes: true, childList: true, subtree: true }); });
  await page.locator('#omikuji-draw').click();
  await page.locator('#shop-sheet:not([hidden])').waitFor({ timeout: 5000 });
  // 位置は、店カードを出したままもう一度お知らせを出して測る（同じ置き方）
  await st(async () => { const { toast } = await import('./js/ui.js'); toast('おみくじのお知らせの位置の確認', 4000); });
  await page.locator('#toast.show').waitFor({ timeout: 5000 });
  await page.waitForTimeout(300); // お知らせが出る動き（下から少し上がる）が終わってから測る
  const toastPos = await st(() => { const t = document.querySelector('#toast'), sh = document.querySelector('#shop-sheet'); return { gap: Math.round(sh.getBoundingClientRect().top - (t.offsetTop + t.offsetHeight)) /* 出る動き（transform）を除いた位置 */, vh: innerHeight, bottom: t.style.bottom, tr: getComputedStyle(t).transform, text: t.textContent }; });
  check('おみくじのお知らせは店カード（のボタン）に重ならない', toastPos.gap >= 0, JSON.stringify(toastPos));
  const om1 = await st(() => { const id = document.querySelector('#shop-sheet [data-action="toggle-want"]').dataset.id; const s = window.__rj.state.shopById.get(id); return { id, visited: !!s.visits, hidden: s.hidden, noname: s.noname }; });
  check('おみくじ：1回目は無料で、まだ行っていない店の店カードが出る', !om1.visited && !om1.hidden && !om1.noname && (await st(() => window.__toastLog.join('|'))).includes('今日の一杯'));
  await shot('51-omikuji');
  check('おみくじの店カードの中に「別の店を引く」', await page.locator('#shop-sheet .omikuji-again [data-action="omikuji"]').count() === 1);
  await page.locator('#shop-sheet .omikuji-again [data-action="omikuji"]').click();
  const omDlg = page.getByRole('dialog');
  check('おみくじ：引き直しは、何がもらえるかを見せてから選ぶ', (await omDlg.textContent()).includes('もう1回引けます'));
  // 1.0.8：ダイアログを開いたら、出ていたお知らせは消える（ダイアログの文やボタンに重ならない）
  await page.waitForTimeout(300);
  check('ダイアログを開くとお知らせは消える（ダイアログに重ならない）', await st(() => !document.querySelector('#toast').classList.contains('show')));
  await st(async () => { const { toast } = await import('./js/ui.js'); toast('ダイアログの途中のお知らせの確認'); });
  check('ダイアログを開いている間のお知らせは、暗い幕の下に出る', await st(() => { const t = document.querySelector('#toast'); return t.classList.contains('under-dialog') && Number(getComputedStyle(t).zIndex) < Number(getComputedStyle(document.querySelector('.dialog-backdrop')).zIndex); }));
  await omDlg.getByRole('button', { name: 'もらう' }).click();
  await page.waitForTimeout(600);
  const om2 = await st(() => document.querySelector('#shop-sheet [data-action="toggle-want"]').dataset.id);
  check('おみくじ：引き直すと別の店', om2 !== om1.id);
  await page.locator('#shop-sheet [data-action="close-sheet"]').click();
  await st(() => window.__rj.showTab('zukan'));
  await page.locator('[data-action="skins"]').click();
  const skinSheet = page.locator('.bsheet');
  check('きせかえ：6カテゴリ・約30種と使い方（30日）が出る（Web 版は「広告を見て」と出さない）', (await skinSheet.locator('.skin-cat').count()) === 6 && (await skinSheet.locator('.skin-item').count()) >= 34 && (await skinSheet.textContent()).includes('30日使う') && !(await skinSheet.textContent()).includes('広告を見て'));
  const skinSmall = await smallTargets(page, '.bsheet');
  check('きせかえの一覧の押せるものが44px以上', skinSmall.length === 0, JSON.stringify(skinSmall));
  await skinSheet.locator('[data-value="rank:kin"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'もらう' }).click();
  await page.waitForTimeout(500);
  check('きせかえ：番付のカードの色と称号が変わる', await page.locator('#zukan .rank-card.skin-kin .skin-title').count() === 1 && (await page.locator('#zukan .rank-card').textContent()).includes('黄金の箸'));
  await page.locator('[data-action="skins"]').click();
  await page.locator('.bsheet [data-value="theme:theme-ai"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'もらう' }).click();
  await page.waitForTimeout(300);
  check('きせかえ：アプリの色（藍）と、ほかの種類も同時に使える', await st(() => document.documentElement.classList.contains('theme-ai') && getComputedStyle(document.querySelector('.appbar')).backgroundColor === 'rgb(45, 79, 124)') && await page.locator('#zukan .rank-card.skin-kin').count() === 1);
  await page.locator('[data-action="skins"]').click();
  await page.locator('.bsheet [data-value="title:title-yatai"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'もらう' }).click();
  await page.waitForTimeout(300);
  check('きせかえ：称号を選ぶと番付のカードの称号が変わる', (await page.locator('#zukan .rank-card').textContent()).includes('屋台の灯'));
  const skinToast = await st(() => { const t = document.querySelector('#toast'), r = document.querySelector('#zukan .rank-card').getBoundingClientRect(); const tb = t.offsetTop + t.offsetHeight; return { atTop: t.classList.contains('at-top'), inCard: t.offsetTop >= r.top - 1 && tb <= r.bottom + 1, overButtons: [...document.querySelectorAll('#zukan button, .tabs button')].some(b => { const q = b.getBoundingClientRect(); return q.bottom > t.offsetTop && q.top < tb && q.width; }) }; });
  check('きせかえのお知らせは図鑑の押せる部品（カード・ボタン）に重ならない（番付のカードの上）', skinToast.atTop && !skinToast.overButtons, JSON.stringify(skinToast));
  await shot('52-zukan-skin');
  await page.locator('[data-action="skins"]').click();
  check('きせかえ：使っているものに「使用中・あと30日」', (await page.locator('.bsheet [data-value="theme:theme-ai"]').textContent()).includes('あと30日'));
  await page.locator('.bsheet [data-close]').click();
  await page.locator('#menu-btn').click();
  check('設定に使っているきせかえと残りの日数', /藍.*あと30日/.test(await page.locator('.page[data-page="settings"] [data-act="skins"]').textContent()));
  await page.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  // 期限が切れたら元に戻る（30日あとの時刻にする）
  await st(() => { const st = JSON.parse(localStorage.getItem('rj.skins')); for (const k of Object.keys(st.owned)) st.owned[k].until = Date.now() - 1000; localStorage.setItem('rj.skins', JSON.stringify(st)); window.__rj.showTab('zukan'); });
  check('きせかえ：期限が切れたら自動で元の見た目に戻る（記録は変わらない）', await st(() => !document.documentElement.classList.contains('theme-ai') && !!document.querySelector('#zukan .rank-card.skin-default') && window.__rj.state.records.length > 0));
  await page.locator('[data-action="skins"]').click();
  await page.locator('.bsheet [data-value="rank:default"]').click();
  await page.waitForTimeout(300);
  check('きせかえ：いつでも元に戻せる', await page.locator('#zukan .rank-card.skin-default').count() === 1);
  check('Web 版には「広告を24時間消す」を出さない（もともと広告が無い）', !(await page.locator('.adfree-row').first().isVisible()));
  await st(() => { localStorage.removeItem('rj.skins'); window.__rj.showTab('map'); });

  // 18. アプリの中（Capacitor をまねる）：リワード広告の流れ
  const ctxN = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
  const mockInit = () => {
    const listeners = {};
    window.__mock = { reward: 'rewarded', calls: [] };
    const fire = (ev, data) => (listeners[ev] || []).forEach(f => f(data));
    const admob = {
      requestConsentInfo: async () => ({ canRequestAds: true, status: 'NOT_REQUIRED', isConsentFormAvailable: false }),
      initialize: async () => {}, showBanner: async o => { window.__mock.calls.push(['showBanner', o.margin, Date.now(), o.position]); setTimeout(() => fire('bannerAdSizeChanged', { height: 60 }), 50); },
      hideBanner: async () => { window.__mock.calls.push(['hideBanner', null, Date.now()]); }, resumeBanner: async () => { window.__mock.calls.push(['resumeBanner', null, Date.now()]); },
      prepareInterstitial: async () => ({}),
      showInterstitial: async () => { window.__mock.calls.push(['showInterstitial', null, Date.now()]); setTimeout(() => fire('interstitialAdDismissed'), 30); return {}; },
      prepareRewardVideoAd: async o => { window.__mock.calls.push(['prepareReward', o.adId]); if (window.__mock.delay) await new Promise(r => setTimeout(r, window.__mock.delay)); if (window.__mock.reward === 'unavailable') throw new Error('no fill'); return {}; },
      showRewardVideoAd: async () => {
        window.__mock.calls.push(['showReward']);
        if (window.__mock.reward === 'rewarded') { fire('onRewardedVideoAdReward', { type: 'Reward', amount: 1 }); setTimeout(() => fire('onRewardedVideoAdDismissed'), 30); return { type: 'Reward', amount: 1 }; }
        setTimeout(() => fire('onRewardedVideoAdDismissed'), 30);
        const e = new Error('Rewarded ad dismissed before earning a reward.'); e.code = 'REWARDED_AD_CANCELLED'; throw e;
      },
    };
    const plugin = name => new Proxy(name === 'AdMob' ? admob : {}, { get: (t, k) => {
      if (k === 'addListener') return async (ev, f) => { (listeners[ev] = listeners[ev] || []).push(f); return { remove: async () => { listeners[ev] = (listeners[ev] || []).filter(x => x !== f); } }; };
      if (k in t) return t[k];
      if (k === 'then') return undefined;
      return async () => ({});
    } });
    window.Capacitor = { isNativePlatform: () => true, registerPlugin: plugin, getPlatform: () => 'android' };
    // 出たトーストを順に覚える（続けて出ると前のものが上書きされるため）
    window.__toasts = [];
    document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => { const t = document.getElementById('toast'); if (t && t.textContent) window.__toasts.push(t.textContent); }).observe(document.getElementById('toast'), { childList: true, subtree: true, characterData: true }));
  };
  await ctxN.addInitScript(mockInit);
  const pn = await ctxN.newPage(); watch(pn, '（アプリをまねる）');
  await pn.route('**/ads-build.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"mode":"test"}' }));
  await pn.goto(BASE);
  await pn.getByRole('button', { name: '使わない' }).click();
  await pn.waitForFunction(() => window.__rj && window.__rj.mapView() && window.__rj.mapView().perf.firstShopsAt, null, { timeout: 30000 });
  // 1.0.17（オーナーの指示）：バナーは画面のいちばん上（TOP_CENTER・margin 0。ステータスバーの高さはプラグインが足す）。上の帯との間に 12px
  await pn.waitForFunction(() => document.documentElement.classList.contains('banner-on'), null, { timeout: 10000 });
  // バナーの本当の位置：プラグインが足す上の inset（__mock.statusP。Capacitor が CSS と同じ値を渡す）＋ margin
  const bannerBox = () => pn.evaluate(() => {
    const c = window.__mock.calls.filter(x => x[0] === 'showBanner').pop();
    const top = (window.__mock.statusP || 0) + c[1];
    const bar = [...document.querySelectorAll('.page .page-bar')].pop() || document.querySelector('#appbar');
    return { position: c[3], margin: c[1], top, bottom: top + 60, headerTop: Math.round(bar.getBoundingClientRect().bottom - 56) };
  });
  const mapAd = await bannerBox();
  check('アプリ：バナーは画面のいちばん上・上の帯との間に 12px の押せないすき間（TOP_CENTER・margin 0）', mapAd.position === 'TOP_CENTER' && mapAd.margin === 0 && Math.abs(mapAd.headerTop - mapAd.bottom - 12) <= 1, JSON.stringify(mapAd));
  check('アプリ：地図・検索欄・下のタブはバナーの下（上の帯より下）、タブは普通の位置', await pn.evaluate(b => { const r = s => document.querySelector(s).getBoundingClientRect(); return r('#screen-map .search-row').top >= b + 12 + 56 - 1 && r('.mapwrap').top >= b && Math.round(r('.tabs').bottom) === innerHeight && Math.round(r('.tabs').top) === innerHeight - 68; }, mapAd.bottom));
  check('アプリ：上の帯の設定ボタンはバナーから 12px 以上はなれている', await pn.evaluate(b => document.querySelector('#menu-btn').getBoundingClientRect().top >= b + 12, mapAd.bottom));
  await pn.screenshot({ path: path.join(OUT, 'web-54-map-banner-mock.png') });
  // 1.0.10（QA 12回目 中-1）：どの操作のあとも、地図は動かず、バナーが新しく出たり消えたりしない（指を置いていた場所にバナーが現れない）
  const bannerCalls = () => pn.evaluate(() => window.__mock.calls.filter(c => /Banner/.test(c[0])).length);
  const wrapTop = () => pn.evaluate(() => Math.round(document.querySelector('.mapwrap').getBoundingClientRect().top));
  const top0 = await wrapTop(), calls0 = await bannerCalls();
  await pn.locator('#map-search').fill('一蘭');
  await pn.locator('#map-suggest:not([hidden]) button').first().waitFor({ timeout: 10000 });
  const sug = await pn.evaluate(() => Math.round(document.querySelector('#map-suggest').getBoundingClientRect().bottom));
  const sugTop = await pn.evaluate(() => Math.round(document.querySelector('#map-suggest').getBoundingClientRect().top));
  check('アプリ：検索の候補はバナーに重ならない（バナーの下 12px より下）', sugTop >= mapAd.bottom + 12, `候補の上 ${sugTop}px（下 ${sug}px）・バナーの下 ${mapAd.bottom}px`);
  check('アプリ：候補を出してもバナーはそのまま・地図は動かない', (await bannerCalls()) === calls0 && (await wrapTop()) === top0);
  await pn.locator('#map-suggest button').nth(0).click();
  await pn.waitForTimeout(800);
  check('アプリ：店カードはバナーに重ならない（下のタブの上）', await pn.evaluate(b => { const sh = document.querySelector('#shop-sheet'); const r = sh.getBoundingClientRect(); return sh.hidden || (r.top >= b + 12 && Math.round(r.bottom) <= Math.round(document.querySelector('.tabs').getBoundingClientRect().top) + 1); }, mapAd.bottom));
  check('アプリ：候補を押して店カード・地図の移動のあとも、バナーの出し入れが起きない・地図は動かない', (await bannerCalls()) === calls0 && (await wrapTop()) === top0, JSON.stringify(await pn.evaluate(() => window.__mock.calls.slice(-4))));
  await pn.evaluate(() => { document.querySelector('#shop-sheet').hidden = false; });
  await pn.waitForTimeout(300);
  await pn.evaluate(() => { document.querySelector('#shop-sheet').hidden = true; });
  await pn.waitForTimeout(500);
  check('アプリ：店カードを出し入れしても、バナーの出し入れが起きない・地図は動かない', (await bannerCalls()) === calls0 && (await wrapTop()) === top0);
  await pn.locator('#screen-map .filter-btn').click();
  await pn.locator('.bsheet').waitFor();
  await pn.waitForTimeout(300);
  check('アプリ：絞り込みシートの間はバナーを隠すが、地図の場所はあけたまま（動かない）', !(await pn.evaluate(() => document.documentElement.classList.contains('banner-on'))) && (await wrapTop()) === top0);
  await pn.locator('.bsheet [data-close]').click();
  await pn.waitForFunction(() => document.documentElement.classList.contains('banner-on'), null, { timeout: 5000 }).catch(() => {});
  check('アプリ：シートを閉じたらバナーは同じ場所に戻る（地図は動かない）', (await wrapTop()) === top0 && (await pn.evaluate(() => document.documentElement.classList.contains('banner-on'))));
  await pn.evaluate(() => window.__rj.showTab('list'));
  await pn.waitForFunction(() => document.documentElement.classList.contains('banner-on'), null, { timeout: 10000 });
  check('アプリ：リストでもバナーは画面のいちばん上（同じ位置・出し直しなし）', await pn.evaluate(() => { const c = window.__mock.calls.filter(x => x[0] === 'showBanner'); return c.length === 1 && c[0][1] === 0 && c[0][3] === 'TOP_CENTER'; }));
  check('アプリ：「広告を24時間消す」はバナーから、すき間 12＋上の帯の分はなれている', await pn.evaluate(b => document.querySelector('#screen-list .adfree-mini').getBoundingClientRect().top >= b + 12 + 56, (await bannerBox()).bottom));
  check('アプリ：バナーが出ている画面に「広告を24時間消す」が出る', await pn.locator('#screen-list .adfree-mini').isVisible());
  await pn.locator('#screen-list .adfree-mini').click();
  check('アプリ：見る前に何がもらえるかを見せる', (await pn.getByRole('dialog').textContent()).includes('24時間'));
  await pn.evaluate(() => { window.__mock.reward = 'dismissed'; window.__mock.delay = 5000; });
  await pn.getByRole('dialog').getByRole('button', { name: '広告を見る' }).click();
  await pn.waitForTimeout(300);
  const loadingUi = await pn.evaluate(() => { const d = document.querySelector('[role="dialog"]'); return { text: !d.querySelector('.reward-loading').hidden && d.textContent.includes('広告を読み込んでいます'), disabled: [...d.querySelectorAll('[data-rw]')].every(b => b.disabled) }; });
  check('アプリ：「広告を見る」を押すと「広告を読み込んでいます…」が出てボタンを押せなくなる', loadingUi.text && loadingUi.disabled, JSON.stringify(loadingUi));
  // 読み込み中に外側を押す・戻る・ほかの広告の入口を押しても、二重に始めない
  await pn.mouse.click(5, 5);
  await pn.evaluate(() => { document.querySelector('#screen-list .adfree-mini').click(); });
  await pn.waitForTimeout(200);
  check('アプリ：読み込み中は閉じられず、二重に始めない', await pn.evaluate(() => document.querySelectorAll('[role="dialog"]').length === 1 && window.__mock.calls.filter(c => c[0] === 'prepareReward').length === 1));
  await pn.evaluate(() => { window.__mock.delay = 0; });
  check('アプリ：広告が終わると確認の画面は閉じる', await pn.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 0, null, { timeout: 10000 }).then(() => true).catch(() => false));
  await pn.waitForFunction(() => document.documentElement.classList.contains('banner-on'), null, { timeout: 10000 }).catch(() => {});
  check('アプリ：途中で閉じたらごほうびなし', await pn.evaluate(() => !localStorage.getItem('rj.adFreeUntil') && document.documentElement.classList.contains('banner-on')));
  await pn.evaluate(() => { window.__mock.reward = 'rewarded'; });
  await pn.locator('#screen-list .adfree-mini').click();
  await pn.getByRole('dialog').getByRole('button', { name: '広告を見る' }).click();
  // 確認の画面を開いている間はバナーを隠すので、画面が閉じて（広告が終わって）から確かめる
  await pn.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length === 0, null, { timeout: 10000 }).catch(() => {});
  await pn.waitForTimeout(500);
  const adFreeState = await pn.evaluate(() => ({ bannerOn: document.documentElement.classList.contains('banner-on'), left: JSON.parse(localStorage.getItem('rj.adFreeUntil')) - Date.now(), calls: window.__mock.calls, dialogs: document.querySelectorAll('[role="dialog"]').length }));
  check('アプリ：最後まで見たら24時間バナーを出さない（テスト用のリワードID）', !adFreeState.bannerOn && adFreeState.left > 23.9 * 3600e3 && adFreeState.calls.some(c => c[0] === 'prepareReward' && c[1] === 'ca-app-pub-3940256099942544/5224354917'), JSON.stringify(adFreeState));
  await pn.locator('#menu-btn').click();
  check('アプリ：設定に広告なしの残り時間', /残り 2[34]時間\d+分|残り 24時間0分/.test(await pn.locator('#ads-section').textContent()));
  await pn.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  await pn.evaluate(() => { localStorage.removeItem('rj.adFreeUntil'); window.__rj.showTab('map'); localStorage.removeItem('rj.omikuji'); window.__mock.reward = 'unavailable'; });
  await pn.waitForFunction(() => document.documentElement.classList.contains('banner-on'), null, { timeout: 5000 }).catch(() => {});
  const omCalls0 = await bannerCalls();
  await pn.locator('.tabs [data-tab="omikuji"]').click();
  await pn.waitForTimeout(1500);
  check('アプリ：地図 → おみくじ：同じ位置なので、タブを替えてもバナーの出し入れが起きない', (await bannerCalls()) === omCalls0 && (await pn.evaluate(() => document.documentElement.classList.contains('banner-on'))));
  const omAd = await bannerBox();
  const omBtn = await pn.evaluate(() => document.querySelector('#omikuji-draw').getBoundingClientRect().top);
  check('アプリ：1.0.17：おみくじの画面にもバナー（いちばん上）。「おみくじを引く」ボタンはバナーからすき間 12＋上の帯＋くじ箱の絵の分はなれている', (await pn.evaluate(() => document.documentElement.classList.contains('banner-on'))) && Math.abs(omAd.headerTop - omAd.bottom - 12) <= 1 && omBtn >= omAd.bottom + 12 + 56 + 120, JSON.stringify({ ...omAd, omBtn }));
  await pn.screenshot({ path: path.join(OUT, 'web-56-omikuji-banner-mock.png') });
  check('アプリ：現在地を使っていないときは、その案内を出す', (await pn.locator('#omikuji').textContent()).includes('現在地を使っていません'));
  await pn.locator('#omikuji-draw').click();
  await pn.locator('#shop-sheet:not([hidden])').waitFor({ timeout: 5000 });
  await pn.locator('#shop-sheet [data-action="close-sheet"]').click();
  await pn.locator('.tabs [data-tab="omikuji"]').click();
  check('アプリ：無料を使ったあとは「広告を見て引く」', (await pn.locator('#omikuji-draw').textContent()).includes('広告を見て引く'));
  await pn.locator('#omikuji-draw').click();
  await pn.getByRole('dialog').getByRole('button', { name: '広告を見て引き直す' }).click();
  await pn.waitForTimeout(800);
  const omUn = await pn.evaluate(() => ({ toasts: window.__toasts.join('｜'), st: JSON.parse(localStorage.getItem('rj.omikuji')) }));
  check('アプリ：広告を用意できないときは「今は広告を用意できません」で、1回だけ無料で引き直せる', omUn.toasts.includes('今は広告を用意できないので、今日は1回だけ無料で引き直しました') && omUn.st.draws === 2 && omUn.st.fallbackUsed, JSON.stringify(omUn));
  await pn.waitForTimeout(3000);
  await pn.locator('#shop-sheet [data-action="close-sheet"]').click();
  await pn.locator('.tabs [data-tab="omikuji"]').click();
  check('アプリ：無料を使ったあとは「広告を見て引く」', (await pn.locator('#omikuji-draw').textContent()).includes('広告を見て引く'));
  await pn.locator('#omikuji-draw').click();
  await pn.getByRole('dialog').getByRole('button', { name: '広告を見て引き直す' }).click();
  await pn.waitForTimeout(500);
  check('アプリ：無料の引き直しは1日1回だけ', (await pn.evaluate(() => window.__toasts.join('｜'))).includes('また明日') && JSON.parse(await pn.evaluate(() => localStorage.getItem('rj.omikuji'))).draws === 2);
  // 1.0.11（QA 13回目 新中-1）：どのダイアログ・シートでも、①バナーの場所の幕を押しても何も起きない ②閉じる操作から1秒以内にバナーが出ない
  const layerCheck = async (name, open) => {
    await open();
    await pn.locator('#dialog-root > div').last().waitFor({ timeout: 8000 });
    await pn.waitForTimeout(300);
    const zone = await pn.evaluate(async () => { const n = await import('./js/native.js'); return n.bannerZone(); });
    const before = await pn.evaluate(() => window.__mock.calls.length);
    // バナーの場所のうち、幕が見えている所（シートの外）を押す。シートが覆っている所は押さない
    const zy = zone && await pn.evaluate(z => { for (let y = Math.round(z.top); y <= z.bottom; y += 4) { const el = document.elementFromPoint(5, y); if (el && /backdrop/.test(el.className)) return y; } return null; }, zone);
    if (zone && zy === null) check(`アプリ：${name}：バナーの場所はシートが覆う（押せる幕が無い）`, true);
    else if (zone) {
      await pn.mouse.click(5, zy);
      await pn.waitForTimeout(400);
      check(`アプリ：${name}：バナーの場所の幕を押しても閉じない・何も起きない`, (await pn.evaluate(() => document.querySelectorAll('#dialog-root > div').length)) === 1 && (await pn.evaluate(n => window.__mock.calls.length === n, before)));
    } else check(`アプリ：${name}：バナーの場所がわかる`, false, 'bannerZone が null');
    const closedAt = await pn.evaluate(() => Date.now()); // 画面の時計で測る
    await pn.mouse.click(5, zone ? Math.round(zone.bottom) + 8 : 120); // 幕の、バナーの場所でない所（バナーの場所のすぐ下）を押して閉じる
    await pn.waitForFunction(() => document.querySelectorAll('#dialog-root > div').length === 0, null, { timeout: 5000 });
    await pn.waitForTimeout(700);
    const early = await pn.evaluate(t => window.__mock.calls.filter(c => /showBanner|resumeBanner/.test(c[0]) && c[2] >= t && c[2] < t + 950), closedAt);
    await pn.waitForTimeout(1200);
    const shownLater = await pn.evaluate(() => document.documentElement.classList.contains('banner-on'));
    check(`アプリ：${name}：閉じる操作から1秒以内にバナーが出ない（1秒あとには出る）`, early.length === 0 && shownLater, JSON.stringify(early));
  };
  await pn.evaluate(async () => { (await import('./js/pages.js')).closeAllPages(); window.__rj.showTab('map'); localStorage.removeItem('rj.adFreeUntil'); window.__rj.showTab('list'); window.__rj.showTab('map'); });
  await pn.waitForTimeout(1500);
  await layerCheck('絞り込みシート（地図）', () => pn.locator('#screen-map .filter-btn').click());
  const unknownId = await pn.evaluate(() => window.__rj.state.shops.find(s => s.genre === 'unknown').id);
  await layerCheck('ジャンルを付けるシート（地図の店カード）', async () => { await pn.evaluate(async id => { (await import('./js/pages.js')).fixGenreById(id); }, unknownId); });
  await pn.evaluate(() => window.__rj.showTab('zukan'));
  await pn.waitForTimeout(1500);
  await layerCheck('きせかえのシート（図鑑）', () => pn.locator('[data-action="skins"]').click());
  await pn.evaluate(() => window.__rj.showTab('list'));
  await pn.waitForTimeout(1500);
  await layerCheck('絞り込みシート（リスト）', () => pn.locator('#screen-list .filter-btn').click());
  await layerCheck('確認のダイアログ（広告を24時間消す）', () => pn.locator('#screen-list .adfree-mini').click());
  // 1.0.12（QA 14回目）：バナーを出す画面すべてで、タブの切り替え・シート/ダイアログを閉じる・保存して戻る、のどの直後でも、0〜1.6秒の間に中身の位置が動かない
  const stable = async (name, sel, action) => {
    await pn.evaluate(s2 => {
      window.__pos = [];
      const t0 = performance.now();
      const tick = () => { const el = document.querySelector(s2); if (el && el.offsetParent !== null) { const r = el.getBoundingClientRect(); if (r.height) { window.__pos.push(Math.round(r.top * 10) / 10); (window.__posDbg = window.__posDbg || []).push([Math.round(r.top), getComputedStyle(document.documentElement).getPropertyValue('--ad-map'), getComputedStyle(document.documentElement).getPropertyValue('--ad-top'), document.documentElement.className]); } } if (performance.now() - t0 < 1900) setTimeout(tick, 40); };
      tick();
    }, sel);
    await action();
    await pn.waitForTimeout(1900);
    const pos = await pn.evaluate(() => window.__pos);
    const after = pos.slice(Math.max(0, pos.length - 38)); // 動作のあと（最後の約1.6秒）
    check(`アプリ：${name}：0〜1.6秒の間に中身の位置が動かない`, after.length > 5 && Math.max(...after) === Math.min(...after), `${Math.min(...after)}〜${Math.max(...after)}px（${after.length}回）` + (Math.max(...after) !== Math.min(...after) ? JSON.stringify(await pn.evaluate(() => [...new Set((window.__posDbg || []).map(x => JSON.stringify(x)))].slice(-4))) : ''));
    await pn.evaluate(() => { window.__posDbg = []; });
  };
  await pn.evaluate(async () => { (await import('./js/pages.js')).closeAllPages(); window.__rj.showTab('map'); });
  await pn.waitForTimeout(1500);
  for (const [tab, sel] of [['list', '#screen-list .search-row'], ['records', '#records > *'], ['zukan', '#zukan .rank-card'], ['omikuji', '#omikuji-draw'], ['map', '.mapwrap']]) {
    await stable(`タブ「${tab}」に替えた直後`, sel, () => pn.locator(`.tabs [data-tab="${tab}"]`).click());
  }
  await stable('地図：絞り込みシートを閉じた直後', '.mapwrap', async () => { await pn.locator('#screen-map .filter-btn').click(); await pn.locator('.bsheet').waitFor(); await pn.waitForTimeout(300); await pn.locator('.bsheet [data-close]').click(); });
  await pn.locator('.tabs [data-tab="list"]').click();
  await pn.waitForTimeout(1500);
  await stable('リスト：絞り込みシートを閉じた直後', '#screen-list .search-row', async () => { await pn.locator('#screen-list .filter-btn').click(); await pn.locator('.bsheet').waitFor(); await pn.waitForTimeout(300); const y = await pn.evaluate(async () => { const z = (await import('./js/native.js')).bannerZone(); return Math.round(((z ? z.bottom : 0) + document.querySelector('.bsheet').getBoundingClientRect().top) / 2); }); await pn.mouse.click(5, y); }); // 幕の、バナーの場所とシートの間を押して閉じる
  await pn.locator('.tabs [data-tab="zukan"]').click();
  await pn.waitForTimeout(1500);
  await stable('図鑑：きせかえのシートを閉じた直後', '#zukan .rank-card', async () => { await pn.locator('[data-action="skins"]').click(); await pn.locator('.bsheet').waitFor(); await pn.waitForTimeout(300); await pn.locator('.bsheet [data-close]').click(); });
  const sid = await pn.evaluate(() => window.__rj.state.shops[1].id);
  await pn.evaluate(async id => (await import('./js/pages.js')).openShop(id), sid);
  await pn.waitForTimeout(1500);
  await stable('店の詳細：確認のダイアログを閉じた直後', '.page[data-page="shop"] .page-body', async () => { await pn.locator('.page[data-page="shop"] [data-action="hide-shop"]').click(); await pn.getByRole('dialog').waitFor(); await pn.waitForTimeout(300); await pn.getByRole('dialog').getByRole('button', { name: 'やめる' }).click(); });
  await pn.evaluate(async () => (await import('./js/pages.js')).closeAllPages());
  await pn.locator('.tabs [data-tab="records"]').click();
  await pn.waitForTimeout(1500);
  // 記録が0件のときは「最初の一杯を記録しよう」（上の余白 32px）が、保存のあとは記録の一覧に入れかわるので、中身ではなく画面のいちばん上の「広告を24時間消す」の行で測る
  await stable('記録一覧：記録を保存して戻った直後', '#screen-records .adfree-row', async () => {
    await pn.evaluate(async id => (await import('./js/pages.js')).openRecordEdit({ shopId: id }), sid);
    await pn.locator('.page[data-page="record-edit"] [data-star="3"]').click();
    await pn.locator('[data-save]').click();
    await pn.locator('.page[data-page="record-edit"]').waitFor({ state: 'detached', timeout: 8000 });
  });
  await ctxN.close();
  // 1.0.17：ステータスバー・ナビゲーションバーの高さを変えても（inset を模擬）、バナーは画面のいちばん上・上の帯との間 12px
  // [CSS のナビゲーションバー, CSS のステータスバー, プラグインが足す上の inset, 画面の高さ, 場面]。Capacitor の SystemBars は、CSS の値とプラグインに渡す
  // inset を同じ値から作るので（spec 22章・23章）、上の inset は CSS とプラグインで同じになる。古い WebView（139 以下）は decor に余白を付けて、
  // どちらも 0（画面が低くなる）。上の inset はキーボードでは変わらない
  for (const [nav, status, statusP, vh, scene] of [[0, 0, 0, 844, 'システムバーなし'], [48, 24, 24, 844, '新しい WebView・3ボタン'], [24, 40, 40, 844, '新しい WebView・ジェスチャー（パンチホール）'], [0, 0, 0, 772, '古い WebView・3ボタン（decor に余白）'], [0, 0, 0, 804, '古い WebView・ジェスチャー']]) {
    const ctxI = await browser.newContext({ viewport: { width: 390, height: vh }, locale: 'ja-JP' });
    await ctxI.addInitScript(mockInit);
    await ctxI.addInitScript(p => { window.__mock.statusP = p; }, statusP);
    await ctxI.addInitScript(([b, t]) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--safe-area-inset-bottom', `${b}px`); document.documentElement.style.setProperty('--safe-area-inset-top', `${t}px`); }); }, [nav, status]);
    const pi = await ctxI.newPage(); watch(pi, `（inset ${nav}/${status}）`);
    await pi.route('**/ads-build.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"mode":"test"}' }));
    await pi.goto(BASE);
    await pi.getByRole('button', { name: '使わない' }).click();
    await pi.waitForFunction(() => document.documentElement.classList.contains('banner-on'), null, { timeout: 15000 }).catch(() => {});
    // バナーの本当の位置（プラグインが足す上の inset ＋ margin）と、画面の部品の位置
    const measure = () => pi.evaluate(async () => {
      const c = window.__mock.calls.filter(x => x[0] === 'showBanner').pop();
      const top = window.__mock.statusP + c[1], bottom = top + 60;
      const bar = [...document.querySelectorAll('.page .page-bar')].pop() || document.querySelector('#appbar');
      const hb = bar.getBoundingClientRect();
      const tabs = document.querySelector('.tabs').getBoundingClientRect();
      const z = (await import('./js/native.js')).bannerZone();
      const vis = [...document.querySelectorAll('button, a, input')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden'; });
      const overlap = vis.filter(e => { const r = e.getBoundingClientRect(); return r.top < bottom + 12 && r.bottom > top - 12; }).map(e => e.id || e.className || e.tagName);
      return { pos: c[3], margin: c[1], top, bottom, gap: Math.round(hb.bottom - 56 - bottom), tabsTop: Math.round(tabs.top), tabsBottom: Math.round(tabs.bottom), sab: getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-bottom').trim(), zoneOk: !!z && Math.abs(z.top - (top - 16)) <= 1 && Math.abs(z.bottom - (bottom + 16)) <= 1, overlap, showCount: window.__mock.calls.filter(x => x[0] === 'showBanner').length };
    });
    for (const tab of ['map', 'list', 'records', 'zukan', 'omikuji']) {
      await pi.evaluate(t => window.__rj.showTab(t), tab);
      await pi.waitForTimeout(1500);
      const r = await measure();
      check(`${scene}（ステータスバー CSS ${status}・プラグイン ${statusP}）：${tab}：バナーは最上部・上の帯との間 12px・押せる部品はバナー±12px に無い・タブは普通の位置`, r.pos === 'TOP_CENTER' && r.top === statusP && Math.abs(r.gap - 12) <= 1 && r.overlap.length === 0 && r.tabsBottom === vh && r.tabsTop === vh - 68 - nav, JSON.stringify(r));
      check(`${scene}：${tab}：押しても閉じない範囲＝実際のバナーの位置±16px`, r.zoneOk, JSON.stringify(r));
      if (nav === 48) await pi.screenshot({ path: path.join(OUT, `web-55-banner-top-${tab}.png`) });
    }
    // 店の詳細（タブの無いページ）：同じ位置（出し直しなし）・ページの上の帯との間 12px
    await pi.evaluate(async () => { const id = window.__rj.state.shops[2].id; (await import('./js/pages.js')).openShop(id); });
    await pi.waitForTimeout(2000);
    const shopZ = await measure();
    check(`${scene}：店の詳細：バナーは同じ位置（出し直しなし）・ページの上の帯との間 12px・押せる部品が近くに無い・押しても閉じない範囲もそこ`, shopZ.showCount === 1 && Math.abs(shopZ.gap - 12) <= 1 && shopZ.overlap.length === 0 && shopZ.zoneOk, JSON.stringify(shopZ));
    if (nav === 48) await pi.screenshot({ path: path.join(OUT, 'web-55-banner-top-shop.png') });
    // バナーを出さないページ（記録の入力）：場所をあけない（上の帯はステータスバーのすぐ下）
    await pi.evaluate(async () => { const id = window.__rj.state.shops[2].id; (await import('./js/pages.js')).openRecordEdit({ shopId: id }); });
    await pi.waitForTimeout(800);
    const edit = await pi.evaluate(() => { const bar = [...document.querySelectorAll('.page .page-bar')].pop().getBoundingClientRect(); return { barTop: Math.round(bar.bottom - 56), banner: document.documentElement.classList.contains('banner-on') }; });
    check(`${scene}：記録の入力：バナーを出さず、場所もあけない`, edit.barTop === status && !edit.banner, JSON.stringify(edit));
    await ctxI.close();
  }

  // 16. 店のデータの最新版・起動の速さ・現在地を断る
  const bundled = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/shops.json'), 'utf8'));
  const newer = { meta: { ...bundled.meta, osmBase: '2099-01-01T00:00:00Z' }, shops: bundled.shops.map((x, i) => (i === 0 ? { ...x, n: '最新データの確認用の店' } : x)) };
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
  const p3 = await ctx3.newPage(); watch(p3, '（3）');
  await p3.route(REMOTE_SHOPS_URL, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(newer) }));
  await p3.goto(BASE);
  await p3.getByRole('button', { name: '使わない' }).click();
  const remoteOk = await p3.waitForFunction(() => window.__rj.state.dataMeta && window.__rj.state.dataMeta.source === 'remote', null, { timeout: 20000 }).then(() => true).catch(() => false);
  check('起動時に店のデータの最新版を読み、形を確かめて使う', remoteOk);
  const c2 = await p3.evaluate(() => window.__rj.mapView().center());
  check('現在地を使わないと東京駅が中心', Math.abs(c2.lat - 35.6812) < 0.01 && Math.abs(c2.lon - 139.7671) < 0.01);
  await ctx3.close();
  const times = [];
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await page.waitForFunction(() => window.__rj && window.__rj.mapView() && window.__rj.mapView().perf.firstShopsAt, null, { timeout: 30000 });
    times.push(Math.round(await page.evaluate(() => window.__rj.mapView().perf.firstShopsAt)));
  }
  fs.writeFileSync(path.join(OUT, 'web-startup-times.txt'), `Mac の Chrome（Playwright、ヘッドレス）での2回目以降の起動：ページを開いてから店の丸が地図に出るまで ${times.join('・')} ms\n`);
  check('起動して3秒以内に店が地図に出る（2回目以降）', Math.max(...times) <= 3000, `${times.join('・')} ms`);

  check('コンソールにエラーが無い', errors.length === 0, errors.join(' / '));
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `\n${failed} 件 NG` : '\nすべて OK');
process.exit(failed ? 1 : 0);
