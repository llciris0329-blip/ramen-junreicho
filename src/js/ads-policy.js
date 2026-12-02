// 広告を「出す／出さない」の決まり（docs/design.md の「4. 広告のまとめ」）。画面や AdMob に依存しない部分だけ（tools/test.mjs で確かめる）。

// バナー（1.0.17 から画面のいちばん上・上の帯の上）を出す画面。記録の入力・店選び・店の追加・設定・同意・起動直後には出さない
// 1.0.9（オーナーの要望）：地図にも出す。場所は常にあけておく（地図を動かさない）。
// 店カード・検索の候補はバナーに重ならない所に出すので、そのまま出しておく（出し入れで誤タップを誘わない。1.0.10）
// 1.0.17（オーナーの指示）：おみくじの画面にも出す。リワード広告の「広告を見て引く」ボタンとは、すき間 12＋上の帯＋くじ箱の絵の分、離れている
export const BANNER_SCREENS = new Set(['map', 'list', 'records', 'zukan', 'omikuji', 'shop']);

// いまバナーを出してよいか。ダイアログ（確認など）が開いている間は、ボタンに重ならないよう隠す
// adFree：リワード広告を見て「24時間広告なし」の間（rewards.js）
export function bannerWanted({ screen, dialogOpen = false, native = true, adFree = false }) {
  if (!native) return false; // Web 版では広告を出さない
  if (adFree) return false;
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

// 全画面広告を「いま」出してよいか。広告の読み込みには時間がかかるので、出す直前にもう一度確かめる。
// 出してよいのは、保存直後の区切りの画面（記録の一覧）にいて、ページ（入力・店選びなど）やダイアログを開いていないときだけ。
// 保存から時間がたちすぎたとき（読み込みが遅い）も出さない（利用者が次の操作を始めている見込みが高いため）。
export const INTERSTITIAL_MAX_DELAY_MS = 1500; // 保存から1.5秒まで（「保存しました」を0.6秒見せてから、1秒以内に出す）
export function interstitialAllowedNow({ screen, dialogOpen = false, elapsedMs = 0 }) {
  return screen === 'records' && !dialogOpen && elapsedMs <= INTERSTITIAL_MAX_DELAY_MS;
}
