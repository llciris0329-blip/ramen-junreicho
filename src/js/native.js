// Android アプリ（Capacitor）の中でだけ使う部品。Web 版では読み込まない（app.js がアプリの中のときだけ import する）。
// ・広告（AdMob：@capacitor-community/admob）：同意（UMP）・画面のいちばん上のバナー（ステータスバーのすぐ下）・全画面広告・リワード広告・プライバシー設定
// ・現在地（@capacitor/geolocation）
// ・書き出したファイルの共有（@capacitor/filesystem・@capacitor/share）
// ・Android の戻るボタン
// プラグインは window.Capacitor（アプリが入れる capacitor.js）から使う。
import { adsFor, isTestAds } from '../ads-config.js';
import { createInsetGate } from './ads-policy.js';

const Cap = window.Capacitor;
const reg = name => Cap.registerPlugin(name);
const App = reg('App');
const AdMob = reg('AdMob');
const Geolocation = reg('Geolocation');
const Filesystem = reg('Filesystem');
const Share = reg('Share');
const Camera = reg('Camera');
const Album = reg('Album'); // アプリの中の小さなプラグイン（android/app/.../AlbumPlugin.java）：写真をアルバムに保存する

// ---------- 戻るボタン ----------
export function onBackButton(handler) { App.addListener('backButton', handler); }
export function exitApp() { App.exitApp(); }

// ---------- カメラ ----------
// 撮った写真：{ webPath（アプリの中で読む URL）, path（ファイルの場所。アルバムへの保存に使う） }。やめたときは null。
// 撮影の結果を受け取る仕組み（startActivityForResult）を使う getPhoto で撮る。カメラの間に Android がアプリを終了しても、
// 起動し直したときに appRestoredResult で結果が届く（onRestoredPhoto）
export async function takePhoto() {
  try {
    const p = await Camera.getPhoto({ source: 'CAMERA', resultType: 'uri', quality: 90, width: 2560, height: 2560, correctOrientation: true, saveToGallery: false });
    return p && p.webPath ? { webPath: p.webPath, path: p.path } : null;
  } catch (e) {
    if (!/cancel/i.test(String(e && e.message))) console.warn('カメラ：', e && e.message);
    return null;
  }
}
// アプリが終了・再作成されたあとに届いたカメラの結果を受け取る（App プラグインが、受け取られるまで取っておいてくれる）
export function onRestoredPhoto(handler) {
  App.addListener('appRestoredResult', r => {
    if (r && r.pluginId === 'Camera' && r.methodName === 'getPhoto' && r.success && r.data && r.data.webPath) handler({ webPath: r.data.webPath, path: r.data.path });
  });
}
// 撮った写真をスマホのアルバム（Pictures/らーめん巡礼帖）にも保存する。Android 10 以上は権限なし、9 以下はストレージの書き込み権限
export async function saveToAlbum(path) {
  try { return await Album.saveImage({ path, album: 'らーめん巡礼帖' }); }
  catch (e) { console.warn('アルバムに保存できませんでした：', e && e.message); return { saved: false }; }
}

// ---------- 現在地 ----------
// 位置の権限だけを確かめ、まだなら Android の確認を出す（位置は取らない）。許可されたら true
export async function ensureLocationPermission() {
  try {
    let perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
    return perm.location === 'granted' || perm.coarseLocation === 'granted';
  } catch { return false; }
}
// 断られたとき・取れないときは null（呼び出し側が東京駅を中心にする）
export async function getPosition() {
  try {
    let perm = await Geolocation.checkPermissions();
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') perm = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') return null;
    let p;
    try {
      p = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
    } catch {
      // 基地局・Wi-Fi で位置が取れない端末（GPS だけの端末・エミュレーター）では、GPS でもう一度だけ試す
      p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    }
    return { lat: p.coords.latitude, lon: p.coords.longitude };
  } catch (e) {
    console.warn('現在地を取れませんでした：', e && e.message);
    return null;
  }
}

// ---------- ファイルの共有（書き出し） ----------
// アプリのキャッシュにファイルを作り、Android の共有画面（ドライブに保存・メールで送る など）を出す
export async function shareTextFile(fileName, text) {
  const { uri } = await Filesystem.writeFile({ path: fileName, data: text, directory: 'CACHE', encoding: 'utf8' });
  try {
    await Share.share({ title: fileName, dialogTitle: '書き出したファイルを保存・送信', files: [uri] });
  } catch (e) {
    // 共有画面を閉じただけのときは何もしない
    if (!/cancel/i.test(String(e && e.message))) throw e;
  }
}

// ---------- 広告 ----------
// 使うID：ビルドの種類ごとにアプリに入る ads-build.json（デバッグ版 test／リリース版 production）で選ぶ。読めなければテスト用
let ADS = adsFor('test'), IS_TEST_ADS = true, adsMode = 'test';
async function loadAdsMode() {
  try {
    const r = await fetch('ads-build.json', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); adsMode = j && j.mode === 'production' ? 'production' : 'test'; }
  } catch { /* 無ければテスト用 */ }
  ADS = adsFor(adsMode); IS_TEST_ADS = isTestAds(ADS);
  console.info(`広告：${adsMode === 'production' ? '本番' : 'テスト用'}のID（${ADS.appId.split('~')[0]}）`);
}
export const adsInfo = () => ({ mode: adsMode, banner: ADS.banner, interstitial: ADS.interstitial });

// 動作確認用（デバッグ版＝テスト用IDのときだけ）：同意の画面を「EEA にいる」として出させる。
// エミュレーターの確認スクリプトが localStorage に入れる。リリース版（本番ID）では使わない
function consentDebugOptions() {
  if (adsMode !== 'test') return {};
  try {
    if (localStorage.getItem('rj.debug.consentEEA') === '1') return { debugGeography: 1, testDeviceIdentifiers: JSON.parse(localStorage.getItem('rj.debug.testDevices') || '[]') };
  } catch { /* 読めない */ }
  return {};
}

const GAP = 16; // 押しても閉じない範囲を、バナーの上下にどれだけ広げるか
export const AD_GAP = 12; // バナーと、その下の上の帯（タイトルの帯）の間の、押せないすき間（1.0.17）
// 1.0.17（オーナーの指示）：バナーは全画面で、画面のいちばん上（ステータスバーのすぐ下）。TOP_CENTER・margin 0
const BANNER_POS = { position: 'TOP_CENTER', margin: 0 };
const ads = { init: null, ready: false, want: false, reserveOn: false, failed: false, placed: null, shown: false, created: false, height: 0, privacyRequired: false, fullScreen: false, fullScreenEndAt: 0, placedSat: null, counts: { banner: 0, interstitial: 0 } };
// バナーの場所をあける（style.css の --ad-h・--ad-head）
// バナーの場所は、バナーを出す画面すべてで常にあけておく（1.0.12。QA 14回目）。隠している間・待っている間・読み込む前も、
// 中身の位置は変えない。あけるかどうか（reserveOn）は、app.js がタブを替えたとき・起動時にだけ決め直す（24時間広告なしの開始・終了など）。
//   --ad-h：バナーの高さ
//   --ad-head：上の帯（タイトルの帯）の上にあける高さ（バナー＋すき間 12）。上の帯・中身は、この分だけ下がる。
//              CSS では、バナーを出すページ（店の詳細）とタブの画面だけが使う（--ad-here。ほかのページは 0）
// 高さは、読み込む前は画面の幅から見積もり（アダプティブバナーの高さ）、届いたらその高さ（起動直後に1回だけ変わることがある）
const estimateBannerHeight = () => Math.max(50, Math.min(90, Math.round(window.innerWidth * 50 / 320)));
function applySpace() {
  const on = ads.shown && ads.height > 0;
  const h = ads.height || estimateBannerHeight();
  document.documentElement.style.setProperty('--ad-h', `${ads.reserveOn ? h : 0}px`);
  document.documentElement.style.setProperty('--ad-head', `${ads.reserveOn ? h + AD_GAP : 0}px`);
  document.documentElement.classList.toggle('banner-on', on); // 「広告を24時間消す」を押せるようにする
  document.documentElement.classList.toggle('ad-reserved', !!ads.reserveOn); // その行の場所も、あけている間は取っておく（中身を動かさない）
  window.dispatchEvent(new Event('rj-adspace')); // 地図の大きさを合わせ直す
}
// バナーの場所をあけるか（タブを替えたとき・起動時にだけ呼ぶ）
export function setBannerReserve(on) { ads.reserveOn = !!on; applySpace(); }
export const adsUnavailable = () => ads.failed === true;

let bannerQueue = Promise.resolve();
// バナーを「隠れている → 出す」ときの共通の決まり（QA 13回目 新中-1）：最後の指の操作から1秒以上たち、指が離れているときだけ出す。
// app.js が setBannerShowGate で「あと何ミリ秒待つか」を返す関数を渡す（0 なら今出してよい）。待つときは、その時間のあとにもう一度確かめる。
// 全画面の広告（全画面広告・リワード広告）を閉じたあとも1秒待つ（閉じるボタンは画面の上の端にあり、バナーの場所に近いため。1.0.17）
let showGate = () => 0;
let gateTimer = null;
export function setBannerShowGate(fn) { showGate = fn; }
// ---------- 上の inset（--sat）を見張る（1.0.17・審査8回目 必ず1／QA 20回目 低-1。決まりは ads-policy.js の createInsetGate） ----------
// 全画面広告・リワード広告を閉じた直後は、Android のステータスバーが 0.3〜3 秒ほど消えたままで、--sat が 0 になり、
// 上の帯・中身が 24dp 上にずれる（広告の全画面表示の名残。エミュレーターで測った。閉じたときに SystemBars.show() を呼んでも
// 確かな差は出なかったので、ずれそのものは防げない）。その間にバナーを出すと、ずれた上の帯にバナーが重なり、すき間が無くなる。そこで
//   ・出し直すのは、--sat がバナーを置いたときの値に戻り、そのあと 1 秒たってから
//   ・出している間に --sat が置いたときの値から変わったら、すぐ隠して、同じ決まりで出し直す
//   ・戻らないまま 5 秒たったら（その端末では本当に 0 のままなど）、いまの値を新しい基準にして出す
// プラグインのバナーの枠は、inset が届くたびに上の margin を「その時の inset の top」で付け直す（BannerExecutor.java の
// setOnApplyWindowInsetsListener）ので、出し直したバナーの上の端は、CSS と同じ「いまの --sat」にそろう（npm test で見張る）
const insetGate = createInsetGate();
// 動作確認用の記録（デバッグ版＝テスト用IDのときだけ。adDebug().trace でエミュレーターから読む）：--sat の変化・待ち・出し入れの時刻
const trace = [];
let tracedSat = null;
const tr = s => { if (adsMode !== 'test') return; trace.push([Date.now(), s]); if (trace.length > 60) trace.shift(); };
const noteSat = () => {
  const h = statusBarHeight();
  if (h !== tracedSat) { tr(`sat=${h}`); tracedSat = h; }
  return insetGate.note(h);
};
// --sat が変わったら（ResizeObserver が見えない箱の高さの変化を知らせる）、出しているバナーを隠すか、待っているバナーを確かめ直す
let satWatcher = null;
function watchStatusBar() {
  if (satWatcher || typeof ResizeObserver !== 'function') return;
  statusBarHeight();
  satWatcher = new ResizeObserver(() => { noteSat(); syncBanner(); });
  satWatcher.observe(satProbe);
}
function syncBanner() {
  bannerQueue = bannerQueue.then(async () => {
    if (!ads.ready) return;
    // 全画面の広告を出している間は、バナーを隠す
    const want = ads.want && !ads.fullScreen;
    // バナーの位置（1.0.17）：画面のいちばん上。AdMob のプラグインは、TOP_CENTER のとき margin に「自分の枠に届いた上の inset
    // （systemBars と displayCutout の top）」を足す（BannerExecutor.java）。その inset は、Capacitor の SystemBars（insetsHandling: css）が
    // 子に渡す値で、CSS の --safe-area-inset-top も同じ値から作られる（SystemBars.java の initWindowInsetsListener：同じ newInsets を返し、
    // injectSafeAreaCSS に渡す。古い WebView（139 以下）では decor に余白を付け、どちらも 0）。上の inset はキーボードでは変わらない。
    // だから margin 0 で、バナーの上の端は CSS の --sat（ステータスバーの下の端）にそろう。補正は要らない（spec 23章）
    const key = `${BANNER_POS.position}:${BANNER_POS.margin}`;
    // 位置を変えるときは、いったん隠してから新しい位置に置き、出し直すのは決まり（1秒・指が離れてから）に従う（QA 16回目）。
    // 1.0.17 では位置は1つだけ（いつも TOP_CENTER・margin 0）なので、起動後に位置が変わることは無い
    if (ads.created && ads.placed !== key) {
      if (ads.shown) { await AdMob.hideBanner(); ads.shown = false; }
      await AdMob.showBanner({ adId: ADS.banner, adSize: 'ADAPTIVE_BANNER', position: BANNER_POS.position, margin: BANNER_POS.margin, isTesting: IS_TEST_ADS });
      ads.placed = key; ads.placedSat = noteSat();
      if (!want) { applySpace(); return; }
    }
    // 出している間に上の inset（--sat）が置いたときの値から変わったら、すぐ隠す（中身とバナーの位置がずれたまま出さない）
    if (want && ads.shown && !insetGate.matches(noteSat(), ads.placedSat)) { tr('hide（ずれた）'); await AdMob.hideBanner(); ads.shown = false; }
    let adopt = false;
    if (want && !ads.shown) {
      const iw = insetGate.wait(noteSat(), ads.placedSat);
      const wait = Math.max(showGate(), ads.fullScreenEndAt + 1000 - Date.now(), iw.wait);
      if (wait > 0) {
        tr(`wait ${wait}`);
        clearTimeout(gateTimer);
        gateTimer = setTimeout(syncBanner, wait);
        applySpace();
        return;
      }
      adopt = iw.adopt;
    }
    if (want && !ads.shown) {
      if (ads.created) {
        // 戻らないまま待ちきったとき：いまの --sat を基準にする（プラグインがいまの inset で margin を付け直しているので、位置はそろう）
        if (adopt) ads.placedSat = noteSat();
        tr(adopt ? 'resume（基準を替えた）' : 'resume');
        await AdMob.resumeBanner();
      } else {
        await AdMob.showBanner({ adId: ADS.banner, adSize: 'ADAPTIVE_BANNER', position: BANNER_POS.position, margin: BANNER_POS.margin, isTesting: IS_TEST_ADS });
        ads.created = true; ads.counts.banner++; ads.placed = key; ads.placedSat = noteSat();
      }
      ads.shown = true;
    } else if (!want && ads.shown) {
      await AdMob.hideBanner();
      ads.shown = false;
    }
    applySpace();
  }).catch(e => console.warn('バナー広告：', e && e.message));
  return bannerQueue;
}
// バナーを出したい（true）・隠したい（false）。広告の準備ができていなければ、できたときに合わせる
// eligible：ダイアログを閉じたら出す画面か（ダイアログの幕の「バナーの場所」を押しても閉じないようにするため）
export function setBannerWanted(want, { eligible = want } = {}) {
  ads.want = !!want; ads.eligible = !!eligible;
  return syncBanner();
}
// 全画面の広告を出す直前（隠し終わるまで待つ）と、閉じたあと
async function fullScreenCoverStart() { ads.fullScreen = true; await syncBanner(); }
function fullScreenCoverEnd() {
  if (!ads.fullScreen) return;
  tr('全画面の広告を閉じた');
  ads.fullScreen = false; ads.fullScreenEndAt = Date.now();
  syncBanner();
}
export const BANNER_GAP = GAP;
// ステータスバーの高さ（CSS の --sat を、見えない小さな箱で測る。プラグインが margin に足す上の inset と同じ値）
let satProbe = null;
function statusBarHeight() {
  if (!satProbe) {
    satProbe = document.createElement('div');
    satProbe.setAttribute('aria-hidden', 'true');
    satProbe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:var(--sat);visibility:hidden;pointer-events:none';
    document.body.appendChild(satProbe);
  }
  return satProbe.getBoundingClientRect().height;
}
// バナーの場所（画面の上からの位置。CSS の px）。まだ作っていない・24時間広告なしのときは null。
// ダイアログ・シートの暗い幕のうち、この範囲を押しても閉じない（閉じた直後にそこへバナーが出るのを防ぐ）
export function bannerZone() {
  if (!ads.created || !ads.height || !ads.eligible) return null;
  // バナーの上の端：ステータスバーの下の端（margin 0）。どの画面でも同じ
  const top = statusBarHeight() + BANNER_POS.margin;
  return { top: top - GAP, bottom: top + ads.height + GAP };
}

// 起動時に1回：同意（UMP）→ 広告の初期化。13歳以上向けのアプリとして扱う（子ども向けの扱いはしない）
// beforeConsentForm：同意フォームを出す前に待つもの（初回の「現在地を使いますか？」と権限の確認が終わるまで。画面が重ならないように）。
// 同意の確認と初期化は裏で進めるので、地図や説明カードはこれを待たない
export function initAds({ beforeConsentForm = () => Promise.resolve() } = {}) {
  if (ads.init) return ads.init;
  ads.init = (async () => {
    await loadAdsMode();
    let canRequest = true;
    try {
      let info = await AdMob.requestConsentInfo(consentDebugOptions());
      canRequest = info.canRequestAds !== false;
      if (info.isConsentFormAvailable && info.status === 'REQUIRED') {
        await beforeConsentForm();
        // 同意フォームを出せなかったとき（通信なし等）は、確認した時点の canRequestAds に従う（同意が無いまま広告を読み込まない）
        try { info = await AdMob.showConsentForm(); } catch (e) { console.warn('広告の同意フォームを出せませんでした：', e && e.message); }
        canRequest = info.canRequestAds !== false;
      }
      // 地域によっては、同意をあとから変えられる入口（プライバシー設定）をアプリに置く必要がある（設定の画面に出す）
      ads.privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
    } catch (e) { console.warn('広告の同意情報を取得できませんでした：', e && e.message); }
    if (!canRequest) { ads.failed = true; return false; }
    await AdMob.initialize({ initializeForTesting: false, tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false });
    AdMob.addListener('bannerAdSizeChanged', s => {
      const h = Math.max(0, Number(s && s.height) || 0);
      if (h > 0) ads.height = h; // 隠したときに届く「高さ0」は無視する（画面がずれないように）
      applySpace();
    });
    AdMob.addListener('bannerAdFailedToLoad', () => { ads.height = 0; applySpace(); });
    ads.ready = true;
    watchStatusBar();
    syncBanner();
    return true;
  })().catch(e => { console.warn('広告を準備できませんでした：', e && e.message); ads.failed = true; return false; });
  return ads.init;
}
// ---------- 全画面の広告（全画面広告・リワード広告）の共通の鍵 ----------
// 読み込み〜表示〜閉じるまでの間は、新しく始めない（二重に読み込む・続けて2本出るのを防ぐ）
let fullScreenBusy = false;
async function withFullScreenLock(busyValue, run) {
  if (fullScreenBusy) return busyValue;
  fullScreenBusy = true;
  try { return await run(); } finally { fullScreenBusy = false; }
}
export const fullScreenAdBusy = () => fullScreenBusy;
export const showInterstitial = (canShow = () => true, onShowing = () => {}) => withFullScreenLock('skipped', () => showInterstitialOnce(canShow, onShowing));
// リワード広告：実行中なら 'busy'
export const showRewarded = () => withFullScreenLock('busy', () => showRewardedOnce());

// ---------- リワード広告（見たらごほうび） ----------
// 利用者が「広告を見る」を選んだときだけ呼ぶ。読み込んでから出す（先に読み込んでおかない。見るかどうかは利用者が決めるため）。
// 戻り値：'rewarded'（最後まで見た＝onRewarded が届いた）／'dismissed'（途中で閉じた）／'unavailable'（通信なし・在庫なし・同意なしなど）
// ごほうびは 'rewarded' のときだけ渡す（AdMob のポリシー）
async function showRewardedOnce() {
  if (!(await withTimeout(initAds(), 8000).catch(() => false))) return 'unavailable';
  try { await withTimeout(AdMob.prepareRewardVideoAd({ adId: ADS.rewarded, isTesting: IS_TEST_ADS }), 15000); }
  catch (e) { console.warn('リワード広告を読み込めませんでした：', e && e.message); return 'unavailable'; }
  return new Promise(resolve => {
    let rewarded = false, finished = false;
    const handles = [];
    const finish = v => { if (finished) return; finished = true; fullScreenCoverEnd(); handles.forEach(h => h.then(x => x.remove()).catch(() => {})); resolve(v); };
    handles.push(AdMob.addListener('onRewardedVideoAdReward', () => { rewarded = true; }));
    handles.push(AdMob.addListener('onRewardedVideoAdDismissed', () => finish(rewarded ? 'rewarded' : 'dismissed')));
    handles.push(AdMob.addListener('onRewardedVideoAdFailedToShow', () => finish('unavailable')));
    Promise.all(handles)
      .then(() => fullScreenCoverStart())
      .then(() => AdMob.showRewardVideoAd())
      .then(item => { if (item && item.type !== undefined) rewarded = true; ads.counts.rewarded = (ads.counts.rewarded || 0) + 1; })
      .catch(e => {
        // ごほうびの前に閉じたとき、プラグインは表示の呼び出しを「キャンセル」として失敗させる
        if (e && (e.code === 'REWARDED_AD_CANCELLED' || /dismissed/i.test(String(e.message)))) { finish(rewarded ? 'rewarded' : 'dismissed'); return; }
        console.warn('リワード広告を出せませんでした：', e && e.message); finish('unavailable');
      });
  });
}

// 確認用（エミュレーターでの確認で使う）
export const adDebug = () => ({ mode: adsMode, ready: ads.ready, bannerShown: ads.shown, bannerHeight: ads.height, placedSat: ads.placedSat, sat: statusBarHeight(), trace: trace.slice(), ...ads.counts });

export const privacyOptionsRequired = () => ads.privacyRequired;
export async function showPrivacyOptions() {
  try { await AdMob.showPrivacyOptionsForm(); } catch (e) { console.warn('広告のプライバシー設定を開けませんでした：', e && e.message); }
}

// 時間切れで先に諦めたあとに、元の呼び出しが失敗しても「処理されないエラー」にならないよう、元の方にも catch を付ける
const withTimeout = (p, ms) => { p.catch(() => {}); return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); };
// 全画面広告は、出しそうな保存の1回前に先に読み込んでおく（保存の直後にすぐ出せるように。
// 読み込みを待っている間に利用者が次の操作を始めると、出せなくなるため）
const inter = { ready: false, loading: null };
export function preloadInterstitial() {
  if (inter.ready || inter.loading) return inter.loading || Promise.resolve(true);
  inter.loading = (async () => {
    if (!(await withTimeout(initAds(), 8000).catch(() => false))) return false;
    try {
      await withTimeout(AdMob.prepareInterstitial({ adId: ADS.interstitial, isTesting: IS_TEST_ADS }), 30000);
      inter.ready = true;
    } catch (e) { console.warn('全画面広告を読み込めませんでした：', e && e.message); }
    return inter.ready;
  })().finally(() => { inter.loading = null; });
  return inter.loading;
}

// 全画面広告を出す。戻り値：'shown'（出した）／'skipped'（いまは出してよい画面ではない）／'unavailable'（通信なし・在庫なしなど）
// 先に読み込めていないときは待たずに出さない（読み込みだけ始めて、次の保存で使う）。保存のあと長く待たせないため
// canShow：表示の直前に呼ぶ関数。false なら出さない（入力などを始めていたとき）
// onShowing：出すと決めた直後（表示を頼む前）に呼ぶ関数。回数のリセットを先に保存するため
//   （広告を出したままアプリを終了されると、閉じたときの処理が動かないので）
async function showInterstitialOnce(canShow, onShowing) {
  if (!canShow()) return 'skipped'; // 読み込んだ広告はそのまま次の機会に使う
  if (!inter.ready) { preloadInterstitial(); return 'unavailable'; }
  return new Promise(resolve => {
    let finished = false;
    const handles = [];
    const finish = v => { if (finished) return; finished = true; fullScreenCoverEnd(); handles.forEach(h => h.then(x => x.remove()).catch(() => {})); resolve(v); };
    handles.push(AdMob.addListener('interstitialAdDismissed', () => finish('shown')));
    handles.push(AdMob.addListener('interstitialAdFailedToShow', () => { inter.ready = false; finish('unavailable'); }));
    Promise.all(handles).then(() => {
      // 待ち受けの登録の間に画面が変わったときも出さない
      if (!canShow()) { finish('skipped'); return undefined; }
      inter.ready = false; // 一度出した広告は使えない
      onShowing();
      return fullScreenCoverStart().then(() => AdMob.showInterstitial()).then(() => { ads.counts.interstitial++; });
    }).catch(e => { console.warn('全画面広告を出せませんでした：', e && e.message); finish('unavailable'); });
  });
}
