// 1.0.18：見出しの書体（Dela Gothic One）とアプリ名「ラーコレ」の確認（Playwright。手元の Google Chrome を使う）。
// 360px 幅で、下のタブの各画面と重ねるページの題が1行に収まるか・書体が読み込まれたかを、明るい／ダークで確かめる。
// 地図・リスト・おみくじ・設定を docs/screens/rakore-*.png に撮る。node tools/app/title-check.mjs
import path from 'path';
import { spawn } from 'child_process';
import { chromium } from 'playwright-core';
import { ROOT } from '../lib/paths.mjs';

const OUT = path.join(ROOT, 'docs/screens');
const PORT = 8654, BASE = `http://localhost:${PORT}/`;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/app/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'OK' : 'NG'}  ${name}${extra ? `（${extra}）` : ''}`); if (!ok) failed++; };
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 760 }, deviceScaleFactor: 2, locale: 'ja-JP', colorScheme: scheme,
      permissions: ['geolocation'], geolocation: { latitude: 35.6595, longitude: 139.7005 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE);
    await page.getByText('現在地を使いますか？').waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: '現在地を使う' }).click();
    await page.waitForFunction(() => window.__rj.state.me && window.__rj.mapView()?.perf.firstShopsAt, null, { timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    check(`${scheme}：書体 Dela Gothic One を読み込んだ`, await page.evaluate(() => document.fonts.check('20px "Dela Gothic One"', 'ラーコレ')));
    check(`${scheme}：題は「ラーコレ」・<title> も`, await page.evaluate(() => document.querySelector('#appbar-title').textContent === 'ラーコレ' && document.title === 'ラーコレ'));
    check(`${scheme}：題の書体`, /Dela Gothic One/.test(await page.evaluate(() => getComputedStyle(document.querySelector('.appbar-title')).fontFamily)));
    check(`${scheme}：本文はシステムの書体のまま`, !/Dela/.test(await page.evaluate(() => getComputedStyle(document.body).fontFamily)));
    const fits = sel => page.evaluate(s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), cut: e.scrollWidth > e.clientWidth + 1, h: Math.round(r.height), right: Math.round(r.right) }; }, sel);
    const headerH = await page.evaluate(() => Math.round(document.querySelector('.appbar').getBoundingClientRect().height));
    for (const tab of ['map', 'list', 'records', 'zukan', 'omikuji']) {
      await page.locator(`.tabs button[data-tab="${tab}"]`).click();
      await page.waitForTimeout(tab === 'map' ? 1500 : 700);
      const f = await fits('.appbar-title');
      check(`${scheme}：360px・${tab} の題「${f.t}」が1行に収まる`, !f.cut && f.right <= 360, JSON.stringify(f));
      check(`${scheme}：${tab} の上の帯の高さは変わらない`, await page.evaluate(() => Math.round(document.querySelector('.appbar').getBoundingClientRect().height)) === headerH);
      if (tab === 'zukan') check(`${scheme}：図鑑の見出しがはみ出さない`, await page.evaluate(() => [...document.querySelectorAll('.sec-head h2')].every(h => h.scrollWidth <= h.clientWidth + 1 && h.getBoundingClientRect().right <= 360)));
      if (scheme === 'light' && ['map', 'list', 'omikuji'].includes(tab)) await page.screenshot({ path: path.join(OUT, `rakore-${tab}.png`) });
      if (scheme === 'dark' && tab === 'map') await page.screenshot({ path: path.join(OUT, 'rakore-map-dark.png') });
    }
    await page.locator('#menu-btn').click();
    await page.locator('.page[data-page="settings"]').waitFor();
    await page.waitForTimeout(500);
    const s = await fits('.page[data-page="settings"] .page-title');
    check(`${scheme}：設定の題が1行に収まる`, !s.cut, JSON.stringify(s));
    await page.screenshot({ path: path.join(OUT, scheme === 'light' ? 'rakore-settings.png' : 'rakore-settings-dark.png') });
    // いちばん長いページの題（お店を追加する・プライバシーポリシー）も
    for (const [type, title] of [['shop-add', 'お店を追加する'], ['privacy', 'プライバシーポリシー']]) {
      const r = await page.evaluate(([ty, ti]) => { const h = document.querySelector('.page[data-page="settings"] .page-title'); const old = h.textContent; h.textContent = ti; const x = { ty, cut: h.scrollWidth > h.clientWidth + 1, w: h.scrollWidth, room: h.clientWidth }; h.textContent = old; return x; }, [type, title]);
      check(`${scheme}：題「${title}」も1行に収まる`, !r.cut, JSON.stringify(r));
    }
    check(`${scheme}：例外が出ない`, errors.length === 0, errors.join(' / '));
    await ctx.close();
  }
} finally { await browser.close(); server.kill(); }
console.log(failed ? `\n${failed} NG` : '\nすべて OK');
process.exit(failed ? 1 : 0);
