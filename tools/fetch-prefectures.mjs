// いまある生データ（data-work/osm-raw-*.json）の店に都道府県を割り当てるための対応表を、Overpass から1回だけ取る。
// 使い方：node tools/fetch-prefectures.mjs → data-work/prefectures-<日付>.json（{ "node/123": "JP-13", ... }）
// 何度も問い合わせないよう、ファイルがあれば取り直さない（--force で取り直す）。
import fs from 'fs';
import path from 'path';
import { overpass, shopsByPrefectureQuery, splitByPrefecture } from './lib/overpass.mjs';
import { ROOT, today } from './lib/paths.mjs';

const out = path.join(ROOT, 'data-work', `prefectures-${today()}.json`);
if (fs.existsSync(out) && !process.argv.includes('--force')) { console.log(`もうあります：${out}`); process.exit(0); }
const json = await overpass(shopsByPrefectureQuery('ids'));
const { prefOf } = splitByPrefecture(json);
const prefs = new Set(Object.values(prefOf));
if (prefs.size !== 47) throw new Error(`都道府県が ${prefs.size} 個しかありません（47 のはず）`);
fs.writeFileSync(out, JSON.stringify({ source: 'OpenStreetMap（Overpass API、admin_level=4）', fetchedAt: new Date().toISOString(), osmBase: json.osm3s?.timestamp_osm_base, prefOf }));
console.log(`${Object.keys(prefOf).length} 件の店に都道府県を割り当てました → ${out}`);
