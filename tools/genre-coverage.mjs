// ジャンル判定の当たり具合を数える（docs/genre-coverage.md 用）。
// 使い方：node tools/genre-coverage.mjs [data-work/osm-raw-*.json] [--sample 50] [--seed 1]
// ルールごとの当たった店の数と、無作為に選んだ店（判定できた店）の一覧を出す。
import fs from 'node:fs';
import path from 'node:path';
import { explainGenre } from './lib/genre.mjs';
import { shopName } from './build-shops.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const rawFile = args.find(a => a.endsWith('.json')) || path.join(ROOT, 'data-work', fs.readdirSync(path.join(ROOT, 'data-work')).filter(f => /^osm-raw-.*\.json$/.test(f)).sort().pop());
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/genre-rules.json'), 'utf8'));
const shops = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/shops.json'), 'utf8')).shops;
const ids = new Set(shops.map(s => s.id));
const els = JSON.parse(fs.readFileSync(rawFile, 'utf8')).elements.filter(e => ids.has(`${e.type[0]}${e.id}`));

const byRule = new Map();
const decided = [];
const followed = new Map(); // チェーン名のあとに文字が続く店（別の店かもしれない。chainNotFollowedBy を決めるため）
let unknown = 0, noname = 0;
for (const e of els) {
  const t = e.tags || {};
  const r = explainGenre(t, rules);
  if (!shopName(t)) noname++;
  if (r.genre === 'unknown') { unknown++; if (r.by) byRule.set(r.by, (byRule.get(r.by) || 0) + 1); continue; }
  if (r.by.startsWith('chain:')) {
    const w = r.by.slice(6).toLowerCase();
    const n = [t.name, t['name:ja'], t.brand].map(x => String(x || '').toLowerCase()).find(x => x.includes(w));
    const next = n ? n.slice(n.indexOf(w) + w.length) : '';
    if (next && !/^[\s　(（]/.test(next) && !/店$/.test(next)) { if (!followed.has(r.by)) followed.set(r.by, new Set()); followed.get(r.by).add(n); }
  }
  const key = `${r.by}→${r.genre}`;
  byRule.set(key, (byRule.get(key) || 0) + 1);
  decided.push({ name: shopName(t), genre: r.genre, by: r.by });
}
console.log(`店 ${els.length}・未判定 ${unknown}（${(unknown / els.length * 100).toFixed(1)}%）・名前のない店 ${noname}`);
console.log('\n| ルール | ジャンル | 店の数 |\n|---|---|---:|');
for (const [k, n] of [...byRule].sort((a, b) => b[1] - a[1])) {
  const [rule, genre = 'unknown'] = k.split('→');
  console.log(`| ${rule} | ${genre} | ${n} |`);
}
console.log('\nチェーン名のあとに文字が続く店（「〇〇店」で終わる支店名は除く。別の店なら genre-rules.json の chainNotFollowedBy に足す）\n\n| ルール | 店名 |\n|---|---|');
for (const [k, set] of followed) console.log(`| ${k} | ${[...set].join(' / ')} |`);
// 決まった並びで無作為に選ぶ（同じ seed なら同じ店）
let seed = Number(opt('--seed', 1));
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const n = Number(opt('--sample', 50));
const pool = decided.filter(d => !d.by.startsWith('cuisine:'));
const sample = [];
while (sample.length < n && pool.length) sample.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
console.log(`\n無作為に選んだ ${sample.length} 店（店名から判定した店だけ）\n\n| # | 店名 | 判定 | 決め手 |\n|---:|---|---|---|`);
sample.forEach((d, i) => console.log(`| ${i + 1} | ${d.name} | ${d.genre} | ${d.by} |`));
