// きせかえ（1.0.9 から）：6カテゴリ・約30種。広告1回で選んだ1つを30日使える。カテゴリごとに1つずつ同時に使える（spec.md 15章）
import { esc, icon, openSheet, confirmDialog } from '../ui.js';
import { SKIN_CATEGORIES, skinsOf, skinActive, skinDaysLeft, SKIN_BY_KEY, SKIN_DAYS } from '../rewards.js';
import { skinState, currentSkins, chooseSkin, offerSkin } from '../reward-ui.js';

let ctx = null; // app.js から受け取る値（isNative）
export function initSkins(c) { ctx = c; }

const daysText = d => (d === Infinity ? 'ずっと使えます' : `あと${d}日`);
// 使っているきせかえの一覧（設定に出す）。例：「藍（アプリの色）あと12日」
export function activeSkinList(now = Date.now()) {
  const st = skinState(), eff = currentSkins(now);
  return SKIN_CATEGORIES.filter(c => eff[c.key] !== 'default').map(c => ({ cat: c.label, label: SKIN_BY_KEY[eff[c.key]].label, days: skinDaysLeft(st, eff[c.key], now) }));
}
export async function openSkinSheet() {
  const now = Date.now(), st = skinState(), eff = currentSkins(now);
  const item = (cat, k) => {
    const isDefault = k.key === 'default';
    const active = isDefault || skinActive(st, k.key, now);
    const using = eff[cat] === k.key;
    const days = isDefault ? 0 : skinDaysLeft(st, k.key, now);
    const stateHtml = using ? `${icon('check', 's18')}使用中${isDefault ? '' : `・${daysText(days)}`}`
      : active ? `使う${isDefault ? '' : `・${daysText(days)}`}`
        : `${icon('gift', 's18')}${ctx.isNative ? `広告を見て${SKIN_DAYS}日使う` : `${SKIN_DAYS}日使う`}`;
    return `<button type="button" class="skin-item skin-${k.key}" data-value="${cat}:${k.key}" aria-pressed="${using}"><span class="swatch" aria-hidden="true"></span>
      <span class="txt"><b>${esc(k.label)}</b>${k.title && cat === 'rank' ? `<small>称号「${esc(k.title)}」</small>` : ''}</span><span class="state">${stateHtml}</span></button>`;
  };
  const sections = SKIN_CATEGORIES.map(c => `<h3 class="skin-cat">${esc(c.label)}<small>${esc(c.note)}</small></h3>
    <div class="skin-list">${item(c.key, { key: 'default', label: c.key === 'rank' ? '朱（いつもの）' : 'いつもの' })}${skinsOf(c.key).map(k => item(c.key, k)).join('')}</div>`).join('');
  const v = await openSheet({
    title: 'きせかえ',
    html: `<p class="sub mb12">${ctx.isNative ? `短い広告を1回見ると、選んだ1つを${SKIN_DAYS}日使えます（使っている間にもう一度見ると、さらに${SKIN_DAYS}日のばせます）` : `選んだ1つを${SKIN_DAYS}日使えます（Web 版は広告なし）`}。期限が来たら元の見た目に戻ります。種類ごとに1つずつ、同時に使えます。記録や図鑑の機能は、きせかえが無くても全部使えます。</p>${sections}`,
  });
  if (!v) return;
  const [cat, key] = v.split(':');
  const skin = SKIN_BY_KEY[key];
  if (key === 'default') return chooseSkin(cat, 'default');
  if (!skin || skin.cat !== cat) return;
  if (eff[cat] === key && skinDaysLeft(st, key, now) !== Infinity) {
    // 使っているものをもう一度押した：のばすか聞く
    if (await confirmDialog({ title: `「${skin.label}」をのばす`, message: `いま ${daysText(skinDaysLeft(st, key, now))}です。${ctx.isNative ? '短い広告を見ると' : ''}さらに${SKIN_DAYS}日のばせます。`, ok: ctx.isNative ? '広告を見る画面へ' : 'のばす' })) await offerSkin(skin);
    return;
  }
  if (skinActive(st, key, now)) chooseSkin(cat, key);
  else await offerSkin(skin);
}
