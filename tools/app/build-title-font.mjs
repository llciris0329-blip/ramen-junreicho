// 見出し用の書体（Dela Gothic One・SIL OFL 1.1）を、使う字だけに絞って src/assets/fonts/ に作る（1.0.18）。
// 使い方：node tools/app/build-title-font.mjs <DelaGothicOne-Regular.ttf のパス>
//   元の TTF は Google Fonts の公式リポジトリ（https://github.com/google/fonts の ofl/delagothicone/）から取る。
//   リポジトリには入れない（2.5MB あるため）。pyftsubset（Python の fonttools と brotli）を使う。
// 見出しの文字を増やしたら作り直す（npm test が欠けた字を知らせる）。
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { ROOT } from '../lib/paths.mjs';
import { titleChars } from '../lib/title-text.mjs';

const ttf = process.argv[2];
if (!ttf || !fs.existsSync(ttf)) throw new Error('DelaGothicOne-Regular.ttf のパスを指定してください');
const chars = titleChars();
const charsFile = path.join(ROOT, 'tools/app/title-font-chars.txt');
fs.writeFileSync(charsFile, chars + '\n');
const out = path.join(ROOT, 'src/assets/fonts/DelaGothicOne-title.woff2');
execFileSync('pyftsubset', [ttf, `--text-file=${charsFile}`, '--flavor=woff2', `--output-file=${out}`, '--layout-features=*', '--no-hinting', '--desubroutinize'], { stdio: 'inherit' });
console.log(`${path.relative(ROOT, out)}：${fs.statSync(out).size} バイト・${[...chars].length} 字`);
