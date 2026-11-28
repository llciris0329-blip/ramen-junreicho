// Android アプリ（Capacitor）に入れる画面のファイルを www/ に用意する（npm run build:web。www/ は git に入れない）。
// src/ をそのまま写し、アプリでは使わないもの（README.md、外付けディスクが作る ._ ファイル）は除く。
// アプリの中では Capacitor の部品（capacitor.js）を読み込むよう、index.html と privacy.html に1行足す。
import fs from 'fs';
import path from 'path';
import { ROOT } from '../lib/paths.mjs';

const src = path.join(ROOT, 'src'), www = path.join(ROOT, 'www');
if (!fs.existsSync(path.join(src, 'vendor/maplibre/maplibre-gl.mjs'))) throw new Error('src/vendor/maplibre がありません（npm install を実行してください）');
const skip = f => { const b = path.basename(f); return b.startsWith('._') || b === '.DS_Store' || path.relative(src, f) === 'README.md'; };
fs.rmSync(www, { recursive: true, force: true });
fs.cpSync(src, www, { recursive: true, filter: f => !skip(f) });
fs.copyFileSync(path.join(ROOT, 'node_modules/@capacitor/core/dist/capacitor.js'), path.join(www, 'capacitor.js'));
for (const page of ['index.html', 'privacy.html']) {
  const f = path.join(www, page);
  const html = fs.readFileSync(f, 'utf8');
  if (!html.includes('</head>')) throw new Error(`${page} に </head> がありません`);
  fs.writeFileSync(f, html.replace('</head>', '<script src="capacitor.js"></script>\n</head>'));
}
console.log('www/ を作りました');
