// 週1回の店舗データ更新（GitHub Actions の update-shops.yml から呼ぶ。手元でも実行できる）。
// Overpass へは1回だけ問い合わせる：47都道府県の区域ごとに、中のラーメン店（タグ・中心の座標つき）を返してもらう。
// 結果を data-work/osm-raw-<日付>.json（店）と prefectures-<日付>.json（店 → 都道府県）に保存し、build-shops.mjs で src/data/shops.json を作り直す。
// 件数が前回より大きく減ったとき（Overpass の不調など）は、上書きせずに失敗させる。
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { overpass, shopsByPrefectureQuery, splitByPrefecture } from './lib/overpass.mjs';
import { ROOT, today } from './lib/paths.mjs';

const WORK = path.join(ROOT, 'data-work');
const date = today();
const json = await overpass(shopsByPrefectureQuery('tags center'));
const { elements, prefOf } = splitByPrefecture(json);
const prev = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/shops.json'), 'utf8')).meta.count;
if (elements.length < prev * 0.8) throw new Error(`店の数が前回（${prev}）より大きく減りました（${elements.length}）。Overpass の不調の可能性があるので更新しません`);
fs.writeFileSync(path.join(WORK, `osm-raw-${date}.json`), JSON.stringify({ version: json.version, generator: json.generator, osm3s: json.osm3s, elements }));
fs.writeFileSync(path.join(WORK, `prefectures-${date}.json`), JSON.stringify({ source: 'OpenStreetMap（Overpass API、admin_level=4）', fetchedAt: new Date().toISOString(), osmBase: json.osm3s?.timestamp_osm_base, prefOf }));
console.log(`Overpass：${elements.length} 件（前回 ${prev} 件）`);
execFileSync(process.execPath, [path.join(ROOT, 'tools/build-shops.mjs')], { stdio: 'inherit' });
// 古い生データは2つ前まで残す（リポジトリが大きくなりすぎないように）
for (const prefix of ['osm-raw-', 'prefectures-']) {
  const files = fs.readdirSync(WORK).filter(f => f.startsWith(prefix) && f.endsWith('.json')).sort();
  for (const f of files.slice(0, -2)) fs.rmSync(path.join(WORK, f));
}
