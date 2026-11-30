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
// 当社で描いた線のアイコン（Lucide と同じ 24×24・線の太さ2・角は丸）。他アプリや神社のロゴはまねていない
export const CUSTOM_ICONS = {
  // おみくじ箱：六角の筒（正面から見た形）と、上の穴から出た細い棒。筒の中ほどに帯
  omikuji: '<path d="M8 8.5 9.5 7h5L16 8.5V20l-1.5 1.5h-5L8 20z" /><path d="M8 8.5h8" /><path d="M12 7V2.5" /><path d="M10.5 2.5h3" /><path d="M8 13h8" /><path d="M8 16h8" />',
};
const dir = path.join(ROOT, 'node_modules/lucide-static/icons');
const symbols = Object.entries(CUSTOM_ICONS).map(([name, inner]) => `<symbol id="${name}" viewBox="0 0 24 24">${inner}</symbol>`).concat(ICONS.map(name => {
  const svg = fs.readFileSync(path.join(dir, `${name}.svg`), 'utf8');
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s*\n\s*/g, '');
  return `<symbol id="${name}" viewBox="0 0 24 24">${inner}</symbol>`;
}));
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules/lucide-static/package.json'), 'utf8')).version;
const out = `<svg xmlns="http://www.w3.org/2000/svg"><!-- Lucide v${version}（ISC License, https://lucide.dev/license）から必要なアイコンだけ。omikuji は当社で描いたもの --><defs>${symbols.join('')}</defs></svg>\n`;
fs.writeFileSync(path.join(ROOT, 'src/assets/icons.svg'), out);
fs.copyFileSync(path.join(ROOT, 'node_modules/lucide-static/LICENSE'), path.join(ROOT, 'src/assets/icons-LICENSE.txt'));
console.log(`src/assets/icons.svg（${ICONS.length + Object.keys(CUSTOM_ICONS).length} 個）を作りました`);
