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

// ---------- バナーを「隠れている → 出す」ときの決まり（画面に依存しない部分） ----------
// 指の操作（QA 13回目 新中-1・QA 20回目 低-2）：指が離れていて、最後の操作から BANNER_SHOW_DELAY_MS たってから出す。
// 「指が離れた」と数えるのは、pointerup／touchend で、画面に触れている指が1本も残っていないときだけ。
// スクロールが始まると pointercancel が来るが、指はまだ画面の上にあるので「離れた」とは数えない（時刻だけ更新する）。
// そのあとの touchend（残りの指 0 本）で離れたと知る。touchcancel（着信などで触れた状態が取り消されたとき）も、
// 残りの指が 0 本なら離れたと数える（そうしないと、バナーがずっと出なくなるため）。
// スクロール中は touchmove で時刻を更新する。pointercancel のあと touchend が届かないまま（触った部品が画面から消えると、
// window まで届かないことがある）TOUCH_STALE_MS 何も来なければ、離れたと数える（バナーが出ないままになるのを防ぐ）
export const BANNER_SHOW_DELAY_MS = 1000;
export const TOUCH_STALE_MS = 5000;
export function createTouchTracker() {
  const t = { down: false, at: 0, pointers: new Set() };
  return {
    // type：pointerdown／pointerup／pointercancel／touchstart／touchmove／touchend／touchcancel。touches：touch の残りの指の数
    note(type, { pointerId = 0, touches = 0 } = {}, now = Date.now()) {
      t.at = now;
      if (type === 'pointerdown' || type === 'touchstart') { if (type === 'pointerdown') t.pointers.add(pointerId); t.down = true; }
      else if (type === 'pointerup') { t.pointers.delete(pointerId); if (t.pointers.size === 0) t.down = false; }
      else if (type === 'pointercancel') t.pointers.delete(pointerId); // 指はまだ触れている（スクロール中）。down はそのまま
      else if ((type === 'touchend' || type === 'touchcancel') && touches === 0) { t.pointers.clear(); t.down = false; }
    },
    // あと何ミリ秒待つか（0 なら出してよい）。指が触れている間は 250ms ごとに確かめ直す
    wait(now = Date.now()) {
      // pointer が1本も残っていない（pointercancel のあと touchend 待ち）まま長く何も来ないときは、離れたと数える
      if (t.down && t.pointers.size === 0 && now - t.at >= TOUCH_STALE_MS) t.down = false;
      if (t.down) return 250;
      return Math.max(0, t.at + BANNER_SHOW_DELAY_MS - now);
    },
    get down() { return t.down; },
  };
}

// 上の inset（CSS の --sat＝ステータスバーの高さ）（1.0.17・審査8回目 必ず1／QA 20回目 低-1）
// 全画面広告・リワード広告を閉じた直後は、ステータスバーが消えたままで --sat が 0 になり、上の帯・中身が上にずれる。
// その間にバナーを出すと、ずれた上の帯にバナーが重なる。そこで出すのは：
//   ・--sat が、バナーを置いたときの値（placed）に戻り、そのあと SAT_SETTLE_MS たってから（中身が動いた直後に、そこへ出さない）
//   ・戻らないまま SAT_FALLBACK_MS たったら（その端末では本当にその値のままなど）、いまの値を新しい基準にして出す（adopt）。
//     このときも、値が変わってから SAT_SETTLE_MS たっていること
// 戻るのを待つ間は SAT_POLL_MS ごとに確かめ直す
export const SAT_SETTLE_MS = 1000;
export const SAT_POLL_MS = 200;
// 15秒（QA 22回目 中-1）：重い端末では戻るのに12.9秒かかり、その間ネイティブ側のバナーは元の位置のままだった。5秒で基準を替えると上の帯に重なる
export const SAT_FALLBACK_MS = 15000;
export function createInsetGate() {
  const g = { last: null, changedAt: 0, mismatchSince: 0, placed: null };
  const gate = {
    // いまの --sat を残す。変わっていたら時刻も（最初の1回は「ずっと前から」として扱い、起動時に待たない）
    note(h, now = Date.now()) {
      if (g.last === null) g.last = h;
      else if (Math.abs(h - g.last) >= 0.5) { g.last = h; g.changedAt = now; }
      // 置いたときの値に戻ったら、「ずれ始め」を消す（前のずれの時刻が残ると、次のずれで待たずに基準を替えてしまう。QA 21回目 低-3）
      if (g.placed !== null && g.placed !== undefined && gate.matches(h, g.placed)) g.mismatchSince = 0;
      return h;
    },
    // placed：バナーを置いたときの --sat（まだ置いていなければ null）
    matches: (h, placed) => placed === null || placed === undefined || Math.abs(h - placed) < 1,
    // あと何ミリ秒待つか（wait）と、いまの値を基準にして出すか（adopt）
    wait(h, placed, now = Date.now()) {
      g.placed = placed;
      gate.note(h, now);
      const settle = Math.max(0, g.changedAt + SAT_SETTLE_MS - now);
      if (gate.matches(h, placed)) { g.mismatchSince = 0; return { wait: settle, adopt: false }; }
      if (!g.mismatchSince) g.mismatchSince = now;
      if (now - g.mismatchSince >= SAT_FALLBACK_MS && settle === 0) return { wait: 0, adopt: true }; // 基準を替えたら次から matches になる
      return { wait: Math.max(SAT_POLL_MS, settle), adopt: false };
    },
  };
  return gate;
}
