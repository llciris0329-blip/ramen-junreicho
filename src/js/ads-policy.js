// 広告を「出す／出さない」の決まり（docs/design.md の「4. 広告のまとめ」）。画面や AdMob に依存しない部分だけ（tools/test.mjs で確かめる）。

// 上部バナーを出す画面。地図・記録の入力・店選び・店の追加・設定・同意・起動直後には出さない
export const BANNER_SCREENS = new Set(['list', 'records', 'zukan', 'shop']);

// いま上部バナーを出してよいか。ダイアログ（確認など）が開いている間は、ボタンに重ならないよう隠す
export function bannerWanted({ screen, dialogOpen = false, native = true }) {
  if (!native) return false; // Web 版では広告を出さない
  if (dialogOpen) return false;
  return BANNER_SCREENS.has(screen);
}

// 全画面広告：記録を保存した3回に1回、かつ前回の全画面広告から3分以上たっているとき
export const INTERSTITIAL_EVERY = 3;
export const INTERSTITIAL_GAP_MS = 3 * 60 * 1000;
export const initialInterstitialState = () => ({ saves: 0, lastShownAt: null });

// 保存した直後に呼ぶ。戻り値の state を保存し、show が true なら広告を出す（出せたら markInterstitialShown）
export function onRecordSaved(state, now) {
  const saves = (Number(state && state.saves) || 0) + 1;
  const lastShownAt = state && Number.isFinite(state.lastShownAt) ? state.lastShownAt : null;
  const gapOk = lastShownAt === null || now - lastShownAt >= INTERSTITIAL_GAP_MS;
  return { show: saves >= INTERSTITIAL_EVERY && gapOk, state: { saves, lastShownAt } };
}
// 全画面広告を出せたとき：数え直し
export const markInterstitialShown = now => ({ saves: 0, lastShownAt: now });
