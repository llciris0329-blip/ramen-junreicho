// Web 版の動作確認（Playwright。手元の Google Chrome を使う）。npm run check:web
// 地図 → 絞り込み → ピン → リスト → 店の詳細 → 記録の追加・編集・削除 → 店の追加 → 図鑑 → 書き出し・読み込み → 検索 を操作し、
// 画面を docs/screens/web-*.png に保存する。コンソールのエラー（例外・console.error）が1つでもあれば失敗。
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
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP', acceptDownloads: true,
    permissions: ['geolocation'], geolocation: { latitude: 35.6595, longitude: 139.7005 }, // 渋谷駅のあたり
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`例外：${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`console.error：${m.text()}`); });
  const shot = name => page.screenshot({ path: path.join(OUT, `web-${name}.png`) });
  const toastText = async () => (await page.locator('#toast.show').textContent({ timeout: 3000 }).catch(() => '')) || '';

  // 1. 起動 → 現在地の説明カード → 地図
  await page.goto(BASE);
  await page.getByText('現在地を使いますか？').waitFor({ timeout: 10000 });
  await shot('01-location-card');
  await page.getByRole('button', { name: '現在地を使う' }).click();
  await page.waitForFunction(() => window.__rj.state.me && window.__rj.mapView()?.map.loaded(), null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const shopCount = await page.evaluate(() => window.__rj.state.shops.length);
  check('店のデータを読み込んだ', shopCount > 8000, `${shopCount} 店`);
  const rendered = await page.evaluate(() => window.__rj.mapView().map.queryRenderedFeatures({ layers: ['shop-points', 'clusters'] }).length);
  check('地図に店のピン（またはクラスタ）が出ている', rendered > 0, `${rendered} 個`);
  await shot('02-map');

  // 2. 絞り込み（家系）→ 件数が減る → ピンを押して店カード
  const countText = () => page.locator('#screen-map .filter-count').textContent();
  const before = await countText();
  await page.locator('#screen-map [data-genre="iekei"]').click();
  const after = await countText();
  check('ジャンル「家系」で絞り込める', after !== before, `${before} → ${after}`);
  const hint = await page.locator('#screen-map [data-toggle-unknown]').textContent().catch(() => '');
  check('ジャンルで絞ると「未判定の店も◯店あります」が出る', /ジャンル未判定の店も [\d,]+ 店あります/.test(hint), hint.trim());
  await shot('02b-filter-hint');
  await page.locator('#screen-map [data-toggle-unknown]').click();
  check('「一緒に表示する」で未判定も絞り込みに入る（「未判定」チップも選ばれる）', await page.locator('#screen-map [data-genre="unknown"][aria-pressed="true"]').count() === 1);
  const hintOn = await page.locator('#screen-map [data-toggle-unknown]').textContent();
  check('一緒に表示している間は「表示中です。表示しない」に切り替わる', hintOn.includes('表示中') && hintOn.includes('表示しない'), hintOn.trim());
  await shot('02c-filter-hint-on');
  await page.locator('#screen-map [data-toggle-unknown]').click();
  check('「表示しない」で未判定を外せる（何度でも切り替えられる）', await page.locator('#screen-map [data-genre="unknown"][aria-pressed="true"]').count() === 0 && (await page.locator('#screen-map [data-toggle-unknown]').textContent()).includes('一緒に表示する'));
  await page.locator('#screen-map [data-genre="unknown"]').click();
  check('「未判定」チップを選ぶと案内も「表示中」になる', (await page.locator('#screen-map [data-toggle-unknown]').textContent()).includes('表示中'));
  await page.locator('#screen-map [data-toggle-unknown]').click();
  await page.locator('#screen-map [data-visit="todo"]').click();
  check('「まだ」に切り替えられる', await page.locator('#screen-map [data-visit="todo"][aria-pressed="true"]').count() === 1);
  await page.locator('#screen-map [data-visit="all"]').click();
  await page.locator('#screen-map [data-genre=""]').click();
  await page.waitForTimeout(1500);
  // 画面に出ている店のピンを1つ押す
  const pin = await page.evaluate(() => {
    const mv = window.__rj.mapView();
    mv.map.jumpTo({ zoom: 16 });
    return null;
  });
  await page.waitForTimeout(2000);
  const pt = await page.evaluate(() => {
    const mv = window.__rj.mapView();
    const r = mv.map.getContainer().getBoundingClientRect();
    // 地図の真ん中にいちばん近いピン（上の検索欄・下の出典表示に重ならないもの）
    const mid = { x: r.width / 2, y: r.height / 2 };
    const fs = mv.map.queryRenderedFeatures({ layers: ['shop-points'] })
      .map(f => ({ f, p: mv.map.project(f.geometry.coordinates) }))
      .sort((a, b) => Math.hypot(a.p.x - mid.x, a.p.y - mid.y) - Math.hypot(b.p.x - mid.x, b.p.y - mid.y));
    if (!fs.length) return null;
    const { f, p } = fs[0];
    return { x: r.left + p.x, y: r.top + p.y, id: f.properties.id };
  });
  check('ズームすると店のピンが出る', !!pt, pin);
  if (pt) {
    await page.mouse.click(pt.x, pt.y);
    await page.locator('#shop-sheet:not([hidden])').waitFor({ timeout: 5000 }).catch(() => {});
    check('ピンを押すと店カードが出る', await page.locator('#shop-sheet:not([hidden])').count() === 1);
    await shot('03-shop-card');
    await page.locator('[data-action="close-sheet"]').click();
  }

  // 3. 検索（駅名）で地図が動く
  await page.locator('#map-search').fill('新宿');
  await page.locator('#map-suggest:not([hidden]) [data-suggest]').first().waitFor({ timeout: 5000 });
  await shot('04-search');
  check('検索の候補の店に都道府県と距離が添えてある', /(都|道|府|県)・[\d.]+k?m/.test(await page.locator('#map-suggest').textContent()));
  const c0 = await page.evaluate(() => window.__rj.mapView().center());
  await page.locator('#map-suggest [data-suggest]').first().click();
  await page.waitForTimeout(2500);
  const c1 = await page.evaluate(() => window.__rj.mapView().center());
  check('検索の候補を選ぶと地図が動く', Math.abs(c1.lat - c0.lat) + Math.abs(c1.lon - c0.lon) > 0.01);

  // 4. リスト（現在地から近い順）→ 店の詳細
  await page.locator('.tabs [data-tab="list"]').click();
  await page.locator('#shop-list .shop-row').first().waitFor();
  check('リストが現在地から近い順', (await page.locator('#list-origin').textContent()).includes('現在地'));
  check('リストに店が出る（最初は50件）', await page.locator('#shop-list .shop-row').count() === 50);
  await shot('05-list');
  const firstName = (await page.locator('#shop-list .shop-row-name').first().textContent()).trim();
  await page.locator('#shop-list .shop-row').first().click();
  await page.locator('.page[data-page="shop"]').waitFor();
  check('店の詳細が開く', (await page.locator('.page[data-page="shop"] .shop-name').textContent()).trim() === firstName, firstName);
  await shot('06-shop-detail');

  // 5. 記録の追加（写真つき）
  await page.locator('.page[data-page="shop"] [data-act="record"]').click();
  await page.locator('.page[data-page="record-edit"]').waitFor();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP4z8DwnwEIGBgYGBgYAAAyBgP9yN0X6wAAAABJRU5ErkJggg==', 'base64');
  await page.locator('[data-file="library"]').setInputFiles({ name: 'ramen.png', mimeType: 'image/png', buffer: png });
  await page.locator('.photo-item img').first().waitFor({ timeout: 5000 });
  await page.locator('[data-star="4"]').click();
  await page.locator('[data-level="firmness"][data-value="high"]').click();
  await page.locator('[data-genre-pick="miso"]').click();
  await page.locator('#rec-menu').fill('特製味噌らーめん');
  await page.locator('#rec-memo').fill('<b>エスケープ確認</b> 野菜多め');
  const small = await page.evaluate(() => [...document.querySelectorAll('.page[data-page="record-edit"] button, .page[data-page="record-edit"] input:not([type=file])')]
    .filter(b => b.offsetParent).map(b => ({ t: (b.getAttribute('aria-label') || b.textContent).trim(), h: b.getBoundingClientRect().height })).filter(x => x.h < 44));
  check('記録の入力の押せるもの（ジャンル・3段階・写真の×など）が高さ44px以上', small.length === 0, small.map(x => `${x.t}:${Math.round(x.h)}`).join(' '));
  await shot('07-record-edit');
  await page.locator('#rec-date').fill('2099-12-31');
  await page.locator('#rec-date').dispatchEvent('change');
  await page.locator('[data-save]').click();
  check('未来の日付では保存できない', (await toastText()).includes('今日より後の日付は選べません'));
  await page.waitForTimeout(2400);
  await page.locator('#rec-date').fill(await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }));
  await page.locator('#rec-date').dispatchEvent('change');
  await page.locator('[data-save]').click();
  check('保存すると「保存しました」と出る', (await toastText()).includes('保存しました'));
  await page.locator('#record-list .record-card').first().waitFor();
  check('記録の一覧に出る', await page.locator('#record-list .record-card').count() === 1);
  check('写真が縮小されて保存されている', await page.evaluate(() => window.__rj.state.records[0].photos[0] instanceof Blob && window.__rj.state.records[0].photos[0].type === 'image/jpeg'));
  await shot('08-records');

  // 6. 記録の編集
  await page.locator('#record-list .record-card').first().click();
  await page.locator('#rec-menu').fill('特製味噌らーめん（大盛り）');
  await page.locator('[data-save]').click();
  await page.waitForTimeout(500);
  check('記録を編集できる', (await page.locator('#record-list').textContent()).includes('大盛り'));
  const memo = await page.evaluate(() => window.__rj.state.records[0].memo);
  check('メモの記号はそのまま保存され、画面にタグとして入らない', memo.startsWith('<b>') && await page.locator('#record-list b').count() === 0);

  // 7. 自分で店を追加して記録 → その記録を削除
  await page.locator('#fab-record').click();
  await page.locator('.page[data-page="shop-pick"] [data-pick]').first().waitFor();
  await shot('09-shop-pick');
  await page.locator('[data-mode="search"]').click();
  await page.locator('[data-q]').fill('一蘭');
  await page.waitForTimeout(300);
  const pickSubs = await page.locator('.page[data-page="shop-pick"] .shop-row-sub').allTextContents();
  check('店選びの検索も近い順で、都道府県と距離つき', pickSubs.length > 1 && pickSubs.every(t => /(都|道|府|県)・[\d.]+k?m/.test(t)), pickSubs.slice(0, 3).join(' / '));
  const kms = pickSubs.map(t => { const m = t.match(/([\d.]+)(k?m)$/); return m ? parseFloat(m[1]) * (m[2] === 'km' ? 1000 : 1) : 0; });
  check('店選びの検索結果は近い順', kms.every((v, i) => i === 0 || v >= kms[i - 1]));
  await shot('09b-shop-pick-search');
  await page.locator('[data-mode="add"]').click();
  await page.locator('#add-name').fill('テスト中華そば');
  await page.locator('[data-genre-pick="shoyu"]').click();
  await shot('10-shop-add');
  // 「追加する」を連打しても1件だけ（保存中はボタンを押せない）
  const shopsBefore = await page.evaluate(() => window.__rj.state.myShops.length);
  await page.evaluate(() => { const b = document.querySelector('.page[data-page="shop-add"] [data-save]'); b.click(); b.click(); b.click(); });
  await page.locator('.page[data-page="record-edit"]').waitFor();
  await page.waitForTimeout(500);
  check('「追加する」の連打で店が重複しない', await page.evaluate(n => window.__rj.state.myShops.length === n + 1 && document.querySelectorAll('.page[data-page="record-edit"]').length === 1, shopsBefore));
  check('追加した店が記録の入力に入る', (await page.locator('.picked-shop').textContent()).includes('テスト中華そば'));
  await page.locator('[data-star="3"]').click();
  await page.locator('.page[data-page="record-edit"] [data-save]').click();
  await page.waitForTimeout(500);
  check('2件目を保存できる', await page.locator('#record-list .record-card').count() === 2);
  await page.locator('#record-list .record-card', { hasText: 'テスト中華そば' }).click();
  await page.locator('[data-delete]').click();
  await page.getByRole('dialog').getByRole('button', { name: '削除する' }).click();
  await page.waitForTimeout(500);
  check('削除の前に確認が出て、削除できる', await page.locator('#record-list .record-card').count() === 1);

  // 8. 図鑑
  await page.locator('.tabs [data-tab="zukan"]').click();
  await page.locator('#zukan .rank-name').waitFor();
  check('番付が「序ノ口」', (await page.locator('#zukan .rank-name').textContent()).trim() === '序ノ口');
  check('都道府県のタイルが47個', await page.locator('.pref-tile').count() === 47);
  check('ジャンル図鑑で味噌が開いている', await page.locator('.genre-card:not(.locked)').count() === 1);
  check('バッジ「はじめての一杯」', await page.locator('.badge.earned', { hasText: 'はじめての一杯' }).count() === 1);
  await shot('11-zukan');
  await page.setViewportSize({ width: 360, height: 800 });
  await page.waitForTimeout(300);
  const cut = await page.evaluate(() => [...document.querySelectorAll('.pref-tile')].filter(t => t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1).map(t => t.textContent));
  check('幅360pxでも都道府県の名前が切れない', cut.length === 0, cut.join('・'));
  await page.locator('.pref-map').scrollIntoViewIfNeeded();
  await shot('11b-pref-map-360');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.tabs [data-tab="map"]').click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const s = window.__rj.state.shopById.get(window.__rj.state.records[0].shopId); window.__rj.mapView().map.jumpTo({ center: [s.lon, s.lat], zoom: 17 }); });
  await page.waitForFunction(() => window.__rj.mapView().map.queryRenderedFeatures({ layers: ['shop-visited'] }).length > 0, null, { timeout: 10000 }).catch(() => {});
  const visitedShown = await page.evaluate(() => window.__rj.mapView().map.queryRenderedFeatures({ layers: ['shop-visited'] }).length);
  check('行った店のピンに ✓ が付く', visitedShown > 0);
  await shot('12-map-visited');

  // 9. 設定：書き出し → 記録を消す → 読み込み
  await page.locator('#menu-btn').click();
  await page.locator('.page[data-page="settings"]').waitFor();
  await shot('13-settings');
  await page.evaluate(() => { window.__notReloaded = true; });
  await page.locator('[data-act="privacy"]').click();
  await page.locator('.page[data-page="privacy"] iframe').waitFor();
  await page.waitForTimeout(800);
  const ppText = await page.frameLocator('.page[data-page="privacy"] iframe').locator('main').textContent();
  check('プライバシーポリシーに「下書き」が無く、制定日がある', !ppText.includes('下書き') && ppText.includes('制定日：2026-11-29'));
  await shot('13b-privacy');
  await page.locator('.page[data-page="privacy"] [data-page-back]').click();
  check('プライバシーポリシーから戻ってもアプリを読み直さない', await page.evaluate(() => window.__notReloaded === true && !!document.querySelector('.page[data-page="settings"]')));
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act="export"]').click()]);
  const file = path.join(OUT, '..', 'export-sample.tmp.json');
  await download.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
  check('書き出したファイルに記録と写真が入っている', exported.app === 'ramen-junreicho' && exported.records.length === 1 && /^data:image\/jpeg;base64,/.test(exported.records[0].photos[0]));
  await page.locator('.page[data-page="settings"] [data-page-back]').click();
  await page.locator('.tabs [data-tab="records"]').click();
  await page.locator('#record-list .record-card').first().click();
  await page.locator('[data-delete]').click();
  await page.getByRole('dialog').getByRole('button', { name: '削除する' }).click();
  await page.waitForTimeout(500);
  check('いったん記録を0件にした', await page.evaluate(() => window.__rj.state.records.length === 0));
  await page.locator('#menu-btn').click();
  await page.locator('[data-import]').setInputFiles(file);
  await page.getByRole('dialog').getByRole('button', { name: '読み込む' }).click();
  await page.waitForTimeout(1000);
  check('読み込むと記録（写真つき）が戻る', await page.evaluate(() => window.__rj.state.records.length === 1 && window.__rj.state.records[0].photos[0] instanceof Blob));
  fs.rmSync(file);
  // 写真が1枚だけ壊れている記録：その写真だけ外して、ほかは読み込む
  const broken = { ...exported, records: [{ ...exported.records[0], id: 'r-broken-photo', photos: [exported.records[0].photos[0], 'data:image/jpeg;base64,!!!!'] }] };
  await page.locator('[data-import]').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(broken)) });
  await page.getByRole('dialog').getByRole('button', { name: '読み込む' }).click();
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('壊れた写真'), null, { timeout: 5000 }).catch(() => {});
  const brokenMsg = await page.locator('#toast').textContent();
  check('写真1枚が壊れていても、その写真だけ外して読み込む', brokenMsg.includes('壊れた写真 1 枚') && await page.evaluate(() => (window.__rj.state.records.find(r => r.id === 'r-broken-photo') || {}).photos?.length === 1), brokenMsg);
  await page.waitForTimeout(4200);
  await page.locator('[data-import]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') });
  check('違うファイルは読み込まずに知らせる', (await toastText()).includes('書き出しファイルではありません'));
  await page.locator('.page[data-page="settings"] [data-page-back]').click();

  // 10. ダークモード
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('.tabs [data-tab="records"]').click();
  await page.waitForTimeout(300);
  await shot('14-records-dark');

  // 10b. 起動の速さ（2回目の起動：キャッシュあり）：店の丸が地図に出るまで
  const times = [];
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await page.waitForFunction(() => window.__rj && window.__rj.mapView() && window.__rj.mapView().perf.firstShopsAt, null, { timeout: 20000 });
    times.push(Math.round(await page.evaluate(() => window.__rj.mapView().perf.firstShopsAt)));
  }
  check('起動して3秒以内に店が地図に出る（2回目以降の起動。ページを開いてからの時間）', Math.max(...times) <= 3000, `${times.join('・')} ms`);
  fs.writeFileSync(path.join(OUT, 'web-startup-times.txt'), `Mac の Chrome（Playwright、ヘッドレス）での2回目以降の起動：ページを開いてから店の丸が地図に出るまで ${times.join('・')} ms\n`);

  // 11. 位置情報を断ったとき：東京駅が中心
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', e => errors.push(`例外（2）：${e.message}`));
  p2.on('console', m => { if (m.type() === 'error') errors.push(`console.error（2）：${m.text()}`); });
  await p2.goto(BASE);
  await p2.getByRole('button', { name: '使わない' }).click();
  await p2.waitForTimeout(1500);
  const c2 = await p2.evaluate(() => window.__rj.mapView().center());
  check('現在地を使わないと東京駅が中心', Math.abs(c2.lat - 35.6812) < 0.01 && Math.abs(c2.lon - 139.7671) < 0.01);
  await ctx2.close();

  // 12. 1.0.1 の追加：店のデータの最新版・地図の数字・ジャンル複数・家系のスープ・非表示
  const bundled = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/shops.json'), 'utf8'));
  const newer = { meta: { ...bundled.meta, osmBase: '2099-01-01T00:00:00Z' }, shops: bundled.shops.map((x, i) => (i === 0 ? { ...x, n: '最新データの確認用の店' } : x)) };
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP', acceptDownloads: true, permissions: ['geolocation'], geolocation: { latitude: 35.6905, longitude: 139.7005 } });
  const p3 = await ctx3.newPage();
  p3.on('pageerror', e => errors.push(`例外（3）：${e.message}`));
  p3.on('console', m => { if (m.type() === 'error') errors.push(`console.error（3）：${m.text()}`); });
  let remoteFetches = 0;
  await p3.route(REMOTE_SHOPS_URL, r => { remoteFetches++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(newer) }); });
  await p3.goto(BASE);
  await p3.getByRole('button', { name: '現在地を使う' }).click();
  const remoteOk = await p3.waitForFunction(() => window.__rj.state.dataMeta && window.__rj.state.dataMeta.source === 'remote', null, { timeout: 20000 }).then(() => true).catch(() => false);
  check('起動時に店のデータの最新版を読み、形を確かめて使う', remoteOk && await p3.evaluate(id => window.__rj.state.shopById.get(id).name === '最新データの確認用の店', newer.shops[0].id), `問い合わせ ${remoteFetches} 回`);
  await p3.reload();
  await p3.waitForFunction(() => window.__rj && window.__rj.state.shops.length > 0);
  await p3.waitForTimeout(1500);
  check('次の起動では端末に保存した最新版を使い、1日1回より多くは問い合わせない', remoteFetches === 1 && await p3.evaluate(() => window.__rj.state.dataMeta.source === 'remote'));
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
  const p4 = await ctx4.newPage();
  await p4.route(REMOTE_SHOPS_URL, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ meta: { ...newer.meta, count: 10 }, shops: newer.shops.slice(0, 10) }) }));
  await p4.goto(BASE);
  await p4.waitForFunction(() => window.__rj && window.__rj.state.shops.length > 0);
  await p4.waitForTimeout(2000);
  check('件数が大きく減った最新版は使わず、同梱のデータのまま', await p4.evaluate(() => window.__rj.state.dataMeta.source === 'bundled' && window.__rj.state.baseShops.length > 8000));
  await ctx4.close();

  // 地図を縮小：クラスタの数字が現在地の点より上に描かれる
  await p3.waitForFunction(() => window.__rj.state.me && window.__rj.mapView().perf.firstShopsAt, null, { timeout: 30000 });
  await p3.evaluate(() => { const m = window.__rj.mapView().map; const me = window.__rj.state.me; m.jumpTo({ center: [me.lon, me.lat], zoom: 11.5 }); });
  await p3.waitForTimeout(3000);
  const order = await p3.evaluate(() => window.__rj.mapView().map.getStyle().layers.map(l => l.id).filter(id => ['clusters', 'shop-points', 'me', 'cluster-count', 'shop-visited'].includes(id)));
  check('重なる順：クラスタの円・店の丸 → 現在地 → クラスタの数字', order.join(',') === 'clusters,shop-points,me,cluster-count,shop-visited', order.join(','));
  await p3.screenshot({ path: path.join(OUT, 'web-20-map-zoomout-me.png') });
  await p3.evaluate(() => window.__rj.mapView().map.jumpTo({ zoom: 13 }));
  await p3.waitForTimeout(2500);
  await p3.screenshot({ path: path.join(OUT, 'web-20b-map-zoom13-me.png') });

  // ジャンルを複数付ける（醤油と味噌）→ どちらで絞っても出る
  const target = await p3.evaluate(() => { const me = window.__rj.state.me; return window.__rj.state.shops.filter(x => x.guess === 'iekei').sort((a, b) => Math.hypot(a.lat - me.lat, a.lon - me.lon) - Math.hypot(b.lat - me.lat, b.lon - me.lon))[0].id; });
  await p3.evaluate(async id => (await import('./js/pages.js')).openShop(id), target);
  await p3.locator('.page[data-page="shop"] [data-act="genre"]').click();
  await p3.locator('.dialog [data-pick-genre="shoyu"]').click();
  await p3.locator('.dialog [data-pick-genre="miso"]').click();
  await p3.screenshot({ path: path.join(OUT, 'web-21-genre-multi-dialog.png') });
  await p3.getByRole('dialog').getByRole('button', { name: '保存する' }).click();
  await p3.waitForTimeout(400);
  const g1 = await p3.evaluate(id => window.__rj.state.shopById.get(id).genres, target);
  check('ジャンルを複数付けられる（醤油・味噌）', g1.join(',') === 'shoyu,miso', g1.join(','));
  check('店の詳細のラベルも複数出る', await p3.locator('.page[data-page="shop"] .genre-line .genre-chip').count() === 2);
  const inFilter = await p3.evaluate(async id => { const { filterShops } = await import('./js/filter.js'); const st = window.__rj.state; return ['miso', 'shoyu', 'iekei'].map(g => filterShops(st.shops, { genres: [g], visit: 'all' }, {}).some(x => x.id === id)); }, target);
  check('絞り込みは、付けたジャンルのどれか1つが合えば出る', inFilter.join(',') === 'true,true,false', inFilter.join(','));
  // 家系も付けて、スープの作り方を「店炊き」に
  await p3.locator('.page[data-page="shop"] [data-act="genre"]').click();
  await p3.locator('.dialog [data-pick-genre="iekei"]').click();
  await p3.locator('.dialog [data-pick-genre="miso"]').click();
  await p3.getByRole('dialog').getByRole('button', { name: '保存する' }).click();
  await p3.waitForTimeout(400);
  await p3.locator('.page[data-page="shop"] [data-soup="tendaki"]').click();
  await p3.waitForTimeout(400);
  const labels = await p3.locator('.page[data-page="shop"] .genre-line').textContent();
  check('家系の店に「家系・店炊き」と出る', labels.includes('家系・店炊き') && labels.includes('醤油'), labels.replace(/\s+/g, ' ').trim());
  await p3.screenshot({ path: path.join(OUT, 'web-22-iekei-soup.png') });
  // 非表示にする → 地図・リスト・検索から消える → 設定で元に戻す
  const name = await p3.evaluate(id => window.__rj.state.shopById.get(id).name, target);
  await p3.locator('.page[data-page="shop"] [data-action="hide-shop"]').click();
  await p3.getByRole('dialog').getByRole('button', { name: '非表示にする' }).click();
  await p3.waitForTimeout(500);
  check('店を非表示にすると、地図・リスト・検索に出ない', await p3.evaluate(id => !window.__rj.state.shops.some(x => x.id === id), target) && await p3.locator('.page[data-page="shop"]').count() === 0);
  await p3.locator('#menu-btn').click();
  await p3.locator('.page[data-page="settings"] [data-hidden-list]').waitFor();
  check('設定に「データの保存場所」（件数・写真・容量）が出る', /記録 \d+ 件・写真 \d+ 枚・約 [\d.]+ MB/.test(await p3.locator('.page[data-page="settings"]').textContent()));
  check('設定に「非表示にした店」が出る', (await p3.locator('[data-hidden-list]').textContent()).includes(name));
  await p3.locator('[data-hidden-list]').scrollIntoViewIfNeeded();
  await p3.screenshot({ path: path.join(OUT, 'web-23-hidden-shops.png') });
  const [dl3] = await Promise.all([p3.waitForEvent('download'), p3.locator('[data-act="export"]').click()]);
  const ex3 = JSON.parse(fs.readFileSync(await dl3.path(), 'utf8'));
  check('書き出しにジャンル（複数）・スープ・非表示が入る（版2）', ex3.version === 2 && ex3.genreFixes[target].join(',') === 'iekei,shoyu' && ex3.soupStyles[target] === 'tendaki' && !!ex3.hiddenShops[target], JSON.stringify(ex3.genreFixes[target]));
  await p3.locator(`[data-unhide="${target}"]`).click();
  await p3.waitForTimeout(400);
  check('「元に戻す」で再び表示される', await p3.evaluate(id => window.__rj.state.shops.some(x => x.id === id), target));
  // 記録の入力中にアプリ（ページ）が読み直されても、下書きから入力画面に戻る
  await p3.locator('.page[data-page="settings"] [data-page-back]').click();
  await p3.evaluate(async id => (await import('./js/pages.js')).openRecordEdit({ shopId: id }), target);
  await p3.locator('#rec-menu').fill('下書きの確認用メニュー');
  await p3.locator('[data-star="3"]').click();
  await p3.waitForTimeout(800);
  await p3.reload();
  await p3.locator('.page[data-page="record-edit"]').waitFor({ timeout: 15000 }).catch(() => {});
  check('読み直しても、入力中の記録（下書き）に戻る', await p3.locator('#rec-menu').inputValue().catch(() => '') === '下書きの確認用メニュー' && await p3.locator('[data-star="3"].on').count() === 1);
  await p3.screenshot({ path: path.join(OUT, 'web-24-draft-restored.png') });
  await p3.locator('.page[data-page="record-edit"] [data-page-back]').click();
  await p3.getByRole('dialog').getByRole('button', { name: 'やめる' }).click();
  await p3.waitForTimeout(500);
  await p3.reload();
  await p3.waitForFunction(() => window.__rj && window.__rj.state.shops.length > 0);
  await p3.waitForTimeout(1000);
  check('入力をやめたら下書きは消える', await p3.locator('.page[data-page="record-edit"]').count() === 0);
  await ctx3.close();

  check('コンソールにエラーが無い', errors.length === 0, errors.join(' / '));
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `\n${failed} 件 NG` : '\nすべて OK');
process.exit(failed ? 1 : 0);
