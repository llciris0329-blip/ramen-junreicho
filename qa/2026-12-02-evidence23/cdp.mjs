// 使い方: node cdp.mjs '<JS 式>'  （WebView の開発者ツールにつないで式を評価する）
import { chromium } from '../../node_modules/playwright-core/index.mjs';
const b = await chromium.connectOverCDP('http://localhost:9333');
const p = b.contexts().flatMap(c => c.pages()).find(x => /localhost/.test(x.url()));
const r = await p.evaluate(process.argv[2]);
console.log(typeof r === 'string' ? r : JSON.stringify(r));
await b.close().catch(() => {});
process.exit(0);
