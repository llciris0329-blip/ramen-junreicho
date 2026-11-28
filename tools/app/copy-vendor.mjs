// npm で入れた MapLibre GL JS を src/vendor/maplibre/ に写す（npm install のあとに自動で動く）。
// アプリにも Web 版にも同梱して、CDN からは読まない。src/vendor/ は git に入れない（npm install で作り直せるため）。
import fs from 'fs';
import path from 'path';
import { ROOT } from '../lib/paths.mjs';

const from = path.join(ROOT, 'node_modules/maplibre-gl');
const to = path.join(ROOT, 'src/vendor/maplibre');
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to, { recursive: true });
// maplibre-gl.mjs は同じフォルダの maplibre-gl-worker.mjs を読み込む
for (const f of ['dist/maplibre-gl.mjs', 'dist/maplibre-gl-worker.mjs', 'dist/maplibre-gl.css', 'LICENSE.txt']) {
  fs.copyFileSync(path.join(from, f), path.join(to, path.basename(f)));
}
const version = JSON.parse(fs.readFileSync(path.join(from, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(to, 'VERSION.txt'), `maplibre-gl ${version}（BSD-3-Clause。LICENSE.txt）\n`);
console.log(`src/vendor/maplibre/ に MapLibre GL JS ${version} を写しました`);
