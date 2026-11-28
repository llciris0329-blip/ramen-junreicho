// 地名で地図を動かすための地名データ（市区町村の代表点と駅）を、Overpass から1回だけ取る。
// 使い方：node tools/fetch-places.mjs → data-work/places-raw-<日付>.json（ファイルがあれば取り直さない。--force で取り直す）
// アプリ用の小さい形（src/data/places.json）は build-shops.mjs が作る。
import fs from 'fs';
import path from 'path';
import { overpass } from './lib/overpass.mjs';
import { ROOT, today } from './lib/paths.mjs';

const out = path.join(ROOT, 'data-work', `places-raw-${today()}.json`);
if (fs.existsSync(out) && !process.argv.includes('--force')) { console.log(`もうあります：${out}`); process.exit(0); }
const query = `[out:json][timeout:300];
area["ISO3166-1"="JP"]["admin_level"="2"]->.jp;
(
  node["place"~"^(city|town|village)$"]["name"](area.jp);
  node["railway"="station"]["name"](area.jp);
);
out body qt;`;
const json = await overpass(query);
fs.writeFileSync(out, JSON.stringify(json));
console.log(`${json.elements.length} 件 → ${out}`);
