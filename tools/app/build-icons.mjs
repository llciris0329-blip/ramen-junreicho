// 画面で使う線のアイコン（Lucide。ISC ライセンス）を1つの SVG（src/assets/icons.svg）にまとめる。
// 使い方：node tools/app/build-icons.mjs（npm install で入る lucide-static から必要な分だけ写す。CDN からは読まない）
// 画面では <svg class="i"><use href="assets/icons.svg#map"/></svg> のように使う。作った icons.svg は git に入れる。
import fs from 'fs';
import path from 'path';
import { ROOT } from '../lib/paths.mjs';

export const ICONS = [
  'map', 'list', 'soup', 'award', 'settings', 'search', 'sliders-horizontal', 'locate-fixed', 'plus', 'check', 'x', 'arrow-left',
  'image', 'camera', 'images', 'navigation', 'map-pin', 'clock', 'globe', 'store', 'calendar', 'calendar-days', 'smartphone', 'star',
  'medal', 'layout-grid', 'rows-3', 'flame', 'repeat', 'chevron-right', 'chevron-down', 'chevron-left', 'bookmark', 'trash-2', 'pencil', 'info',
  'eye-off', 'circle-help', 'mail', 'shield-check', 'download', 'upload', 'megaphone', 'tag', 'japanese-yen', 'utensils', 'circle-check',
  'sparkles', 'gift', 'palette', 'ban',
];
const dir = path.join(ROOT, 'node_modules/lucide-static/icons');
const symbols = ICONS.map(name => {
  const svg = fs.readFileSync(path.join(dir, `${name}.svg`), 'utf8');
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s*\n\s*/g, '');
  return `<symbol id="${name}" viewBox="0 0 24 24">${inner}</symbol>`;
});
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/lucide-static/package.json'), 'utf8')).version;
const out = `<svg xmlns="http://www.w3.org/2000/svg"><!-- Lucide v${version}（ISC License, https://lucide.dev/license）から必要なアイコンだけ --><defs>${symbols.join('')}</defs></svg>\n`;
fs.writeFileSync(path.join(ROOT, 'src/assets/icons.svg'), out);
fs.copyFileSync(path.join(ROOT, 'node_modules/lucide-static/LICENSE'), path.join(ROOT, 'src/assets/icons-LICENSE.txt'));
console.log(`src/assets/icons.svg（${ICONS.length} 個）を作りました`);
