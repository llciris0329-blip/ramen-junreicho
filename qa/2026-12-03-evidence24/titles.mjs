// 使い方: node titles.mjs <ラベル>  見えている題（Dela Gothic One を使う所）の書体・欠けた字・はみ出しを調べる
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import fs from 'fs';
const cmap = new Set([...fs.readFileSync(new URL('./font-cmap.txt', import.meta.url), 'utf8')]);
const b = await chromium.connectOverCDP('http://localhost:9333');
const p = b.contexts().flatMap(c => c.pages()).find(x => /localhost/.test(x.url()));
const r = await p.evaluate(() => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const els = [...document.querySelectorAll('.appbar-title, .page-title, .sec-head h2, .omikuji-card h2')].filter(vis);
  const body = getComputedStyle(document.querySelector('p, .muted, li, button') || document.body).fontFamily;
  return { w: innerWidth, dark: document.documentElement.dataset.theme || matchMedia('(prefers-color-scheme: dark)').matches, fontLoaded: document.fonts.check('20px "Dela Gothic One"'), fontsStatus: [...document.fonts].filter(f => f.family.includes('Dela')).map(f => f.status),
    body, titles: els.map(e => ({ cls: e.className || e.tagName, text: e.textContent.trim(), ff: getComputedStyle(e).fontFamily.split(',')[0], fw: getComputedStyle(e).fontWeight, sw: e.scrollWidth, cw: e.clientWidth, h: Math.round(e.getBoundingClientRect().height) })) };
});
for (const t of r.titles) { t.missing = [...t.text].filter(c => !cmap.has(c) && c.trim()).join(''); t.overflow = t.sw > t.cw + 1; }
const out = { label: process.argv[2], ...r };
console.log(JSON.stringify(out));
fs.appendFileSync(new URL('./titles-emulator.jsonl', import.meta.url), JSON.stringify(out) + '\n');
await b.close().catch(() => {}); process.exit(0);
