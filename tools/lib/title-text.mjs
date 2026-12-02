// 見出し用の書体（Dela Gothic One）で出す文字を、画面のコードから集める（1.0.18）。
// 書体は必要な字だけに絞って同梱するので、見出しの文字が増えたら tools/app/build-title-font.mjs で作り直す。
// npm test がここで集めた字がすべて書体に入っているかを確かめる。
import fs from 'fs';
import path from 'path';
import { ROOT } from './paths.mjs';

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const quoted = s => [...s.matchAll(/'([^']*)'|`([^`$]*)`/g)].map(m => m[1] ?? m[2]);

// 見出しの文字列（アプリ名・上の帯・重ねるページの題・図鑑の節の見出し・おみくじの見出し）
export function titleStrings() {
  const out = ['ラーコレ'];
  const app = read('src/js/app.js');
  const t = app.match(/const TITLES = \{([^}]*)\}/);
  if (!t) throw new Error('app.js に TITLES がありません');
  out.push(...quoted(t[1]));
  for (const f of ['src/js/pages/settings.js', 'src/js/pages/shop.js', 'src/js/pages/record.js']) {
    for (const m of read(f).matchAll(/openPage\('[^']*',\s*([^{)]*?)(?:,\s*\{|\))/g)) out.push(...quoted(m[1]));
  }
  for (const m of read('src/js/screens/zukan.js').matchAll(/<div class="sec-head"><h2>([^<]+)<\/h2>/g)) out.push(m[1]);
  const o = read('src/js/screens/omikuji.js').match(/<section class="omikuji-card">[\s\S]*?<h2>([^<]+)<\/h2>/);
  if (o) out.push(o[1]);
  return [...new Set(out)];
}

// 書体に入れる字：見出しの字＋ひらがな・カタカナ・英数字・よく使う記号（あとで見出しを足しても欠けにくいように）
export function titleChars() {
  const set = new Set();
  for (const s of titleStrings()) for (const c of s) set.add(c);
  for (let c = 0x20; c <= 0x7e; c++) set.add(String.fromCodePoint(c));
  for (let c = 0x3041; c <= 0x3096; c++) set.add(String.fromCodePoint(c));
  for (let c = 0x30a1; c <= 0x30fc; c++) set.add(String.fromCodePoint(c));
  for (const c of '、。・「」『』（）！？ー〜～＆　０１２３４５６７８９') set.add(c);
  return [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('');
}
