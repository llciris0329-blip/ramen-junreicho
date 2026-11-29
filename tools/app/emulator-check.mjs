// エミュレーターでデバッグ APK を操作して、画面を撮り、動きを確かめる。
// 使い方：エミュレーターを起動して APK を入れてから node tools/app/emulator-check.mjs <出力フォルダ>
// ・同意（UMP。デバッグ版だけ「EEA にいる」として出させる）→ 現在地の説明 → 地図 → リスト（テストバナー）
//   → 記録を3回保存（3回目のあとにテストの全画面広告）→ 記録の一覧
// ・タップは adb、WebView の中は Chrome の開発者ツールの仕組み（CDP）で読む・押す
// 結果：<出力フォルダ>/emulator-NN-*.png と emulator-summary.txt
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const OUT = process.argv[2] || 'docs/screens';
const PKG = 'io.github.fullmoonsatoshisudo.ramenjunreicho';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 120000 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lines = [];
let failed = 0, shotNo = 0;
const note = s => { console.log(s); lines.push(s); };
const check = (name, ok, extra = '') => { note(`${ok ? 'OK' : 'NG'}  ${name}${extra ? `（${extra}）` : ''}`); if (!ok) failed++; };
fs.mkdirSync(OUT, { recursive: true });
const shot = name => {
  const f = path.join(OUT, `emulator-${String(++shotNo).padStart(2, '0')}-${name}.png`);
  try { fs.writeFileSync(f, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20, timeout: 60000 })); note(`画面：${path.basename(f)}`); }
  catch { note(`画面を撮れませんでした：${path.basename(f)}`); }
};
// アプリを起動する。重いエミュレーターでは、pm clear の直後などに「Activity が無い」と一時的に言われるので、少し待ってやり直す
async function startApp() {
  for (let i = 0; i < 12; i++) {
    try { adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`); return; }
    catch (e) { if (i === 11) throw e; await sleep(5000); }
  }
}
const topActivity = () => { try { return (adb('shell', 'dumpsys', 'activity', 'activities').match(/(?:topResumedActivity|mResumedActivity)[^\n]*/) || [''])[0]; } catch { return ''; } };
// 画面の部品（uiautomator）から、文字や説明が合うものの中心を探す
function findNode(re) {
  try {
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
    const xml = adb('shell', 'cat', '/sdcard/ui.xml');
    for (const m of xml.matchAll(/<node [^>]*>/g)) {
      const n = m[0];
      const text = (n.match(/ text="([^"]*)"/) || [])[1] || '';
      const desc = (n.match(/ content-desc="([^"]*)"/) || [])[1] || '';
      const rid = (n.match(/ resource-id="([^"]*)"/) || [])[1] || '';
      if (!re.test(text) && !re.test(desc) && !re.test(rid)) continue;
      const b = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (b) return { x: (+b[1] + +b[3]) >> 1, y: (+b[2] + +b[4]) >> 1, text: text || desc };
    }
  } catch { /* 読めない */ }
  return null;
}

// ---------- WebView（CDP） ----------
let ws, msgId = 0;
const pending = new Map(), jsErrors = [];
async function connect() {
  try { ws?.close(); } catch { /* 閉じている */ }
  for (let i = 0; i < 60; i++) {
    try {
      const pid = adb('shell', 'pidof', PKG).trim().split(/\s+/)[0];
      const sock = (adb('shell', 'cat', '/proc/net/unix').match(new RegExp(`@(webview_devtools_remote_${pid})`)) || [])[1] || `webview_devtools_remote_${pid}`;
      adb('forward', 'tcp:9333', `localabstract:${sock}`);
      const list = await (await fetch('http://127.0.0.1:9333/json', { signal: AbortSignal.timeout(5000) })).json();
      const page = list.find(p => p.type === 'page' && /localhost/.test(p.url));
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error('WebSocket が開きません')), 10000); });
        ws.onclose = () => { for (const [, f] of pending) f({ closed: true }); pending.clear(); };
        ws.onmessage = ev => {
          const m = JSON.parse(ev.data);
          if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
          if (m.method === 'Runtime.exceptionThrown') jsErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
          if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') jsErrors.push(m.params.args.map(a => a.value ?? a.description ?? '').join(' '));
        };
        await cdp('Runtime.enable');
        return page.url;
      }
    } catch { /* まだ用意できていない */ }
    await sleep(1000);
  }
  throw new Error('WebView に接続できませんでした');
}
const cdp = (method, params = {}) => new Promise((res, rej) => {
  if (!ws || ws.readyState !== 1) return rej(new Error('WebView との接続が切れました'));
  const id = ++msgId;
  const timer = setTimeout(() => { pending.delete(id); rej(new Error(`応答がありません：${method}`)); }, 20000);
  pending.set(id, m => { clearTimeout(timer); m.closed ? rej(new Error('WebView との接続が切れました')) : res(m); });
  ws.send(JSON.stringify({ id, method, params }));
});
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'JS の評価に失敗');
  return r.result?.result?.value;
}
async function waitFor(expr, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await js(expr)) return true; } catch { /* 描画の途中 */ } await sleep(500); }
  return false;
}
const click = sel => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);

// ---------- 操作 ----------
try {
  note(`端末：Android ${adb('shell', 'getprop', 'ro.build.version.release').trim()}（API ${adb('shell', 'getprop', 'ro.build.version.sdk').trim()}）`);
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1'); // 「応答していません」のダイアログで画面がふさがれないように
  try { adb('shell', 'cmd', 'location', 'set-location-enabled', 'true'); } catch { /* 古い版 */ }
  adb('shell', 'pm', 'clear', PKG);
  adb('shell', 'pm', 'grant', PKG, 'android.permission.ACCESS_FINE_LOCATION');
  adb('shell', 'pm', 'grant', PKG, 'android.permission.ACCESS_COARSE_LOCATION');
  try { adb('emu', 'geo', 'fix', '139.7005', '35.6595'); } catch { /* 位置を入れられない */ }
  adb('logcat', '-c');
  const launchedAt = Date.now();
  await startApp();
  await connect();
  const ONLY_CAMERA = process.env.EMU_ONLY === 'camera'; // カメラの確認だけ（エミュレーターが不安定なとき用）
  if (ONLY_CAMERA) {
    await waitFor('window.__rj && window.__rj.state.shops.length > 0', 90000);
    await js("localStorage.setItem('rj.location', 'no'); [...document.querySelectorAll('.dialog button')].forEach(b => { if (b.textContent.includes('使わない')) b.click(); }); true");
  } else {
  // 初回の「現在地を使いますか？」は、広告の準備（同意の確認・初期化）を待たずに出る
  const cardShown = await waitFor("document.body.innerText.includes('現在地を使いますか')", 60000);
  const cardMs = Date.now() - launchedAt;
  const adsReadyAtCard = await js('!!(window.__rj.adDebug() && window.__rj.adDebug().ready)');
  check('初回の「現在地を使いますか？」が広告の準備を待たずに出る', cardShown, `起動の操作から約 ${cardMs}ms・その時点で広告の準備は${adsReadyAtCard ? '済み' : 'まだ'}`);
  // 環境変数 EMU_CONSENT_EEA=1 のとき：同意の画面を「EEA にいる」として出させる（デバッグ版だけ有効）。
  // Google のテスト用アプリIDには同意のメッセージが登録されていないため、フォームは出せずに広告が止まる（2026-11-29 に確認）。
  // 本番のアプリIDで AdMob の「プライバシーとメッセージ」を作ってから確かめる
  if (process.env.EMU_CONSENT_EEA === '1') {
    await waitFor('!!window.__rj');
    await js("localStorage.setItem('rj.debug.consentEEA', '1'); location.reload(); true");
    await sleep(3000);
    await connect();
  }

  // 1. 同意（UMP）
  let consent = null;
  for (let i = 0; i < 20 && !consent; i++) { consent = findNode(/^(Consent|同意する|Accept all|すべて同意)$/i); if (!consent) await sleep(1500); }
  if (consent) {
    shot('consent');
    adb('shell', 'input', 'tap', String(consent.x), String(consent.y));
    check('広告の同意（UMP）の画面が出て、同意できた', true, consent.text);
    await sleep(3000);
  } else {
    shot('no-consent');
    note('同意の画面は出ませんでした（この地域・端末では不要と判定された）');
  }
  check('広告の準備ができた（テスト用ID）', await waitFor('window.__rj.adDebug() && window.__rj.adDebug().ready', 30000), JSON.stringify(await js('window.__rj.adDebug()')));
  check('広告のIDはテスト用（デバッグ版）', (await js('window.__rj.adDebug().mode')) === 'test');

  // 2. 現在地の説明 → 地図
  check('現在地の説明カードが出たまま', await waitFor("document.body.innerText.includes('現在地を使いますか')", 20000));
  shot('location-card');
  try { adb('emu', 'geo', 'fix', '139.7005', '35.6595'); } catch { /* 位置を入れられない */ }
  await js("[...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes('現在地を使う')).click(); true");
  const located = await waitFor('!!window.__rj.state.me', 40000);
  check('現在地が取れた', located);
  await waitFor("window.__rj.mapView() && window.__rj.mapView().map.loaded()", 30000);
  await sleep(5000);
  const pins = await js("window.__rj.mapView().map.queryRenderedFeatures({ layers: ['shop-points', 'clusters'] }).length");
  check('地図に店のピンが出る', pins > 0, `${pins} 個`);
  check('地図の画面ではバナーを出さない', !(await js('window.__rj.adDebug().bannerShown')));
  shot('map');
  // 縮小したとき：クラスタの数字が現在地の点に隠れない（重なる順：店の丸 → 現在地 → 数字）
  await js("(() => { const m = window.__rj.mapView().map; const me = window.__rj.state.me; m.jumpTo({ center: [me.lon, me.lat], zoom: 11.5 }); return true; })()");
  await sleep(6000);
  shot('map-zoomout');
  await js("(() => { const m = window.__rj.mapView().map; const me = window.__rj.state.me; m.jumpTo({ center: [me.lon, me.lat], zoom: 14 }); return true; })()");

  // 3. リスト（上部にテストバナー）
  await click('.tabs [data-tab="list"]');
  const banner = await waitFor('window.__rj.adDebug().bannerShown && window.__rj.adDebug().bannerHeight > 0', 90000); // エミュレーターは遅いので長めに待つ
  await sleep(3000);
  check('リストの上部にテストバナーが出る', banner, JSON.stringify(await js('window.__rj.adDebug()')));
  const space = await js("getComputedStyle(document.documentElement).getPropertyValue('--ad-top')");
  check('バナーの高さぶん画面の中身が下がる', parseFloat(space) > 0, `--ad-top ${space}`);
  shot('list-banner');
  // スクロールしても中身がバナーの下にもぐらない：スクロールする範囲そのものがバナーの下から始まる
  await js("document.querySelector('#screen-list').scrollTop = 600; true");
  await sleep(1000);
  const scrollTop = await js("(() => { const r = document.querySelector('#screen-list').getBoundingClientRect(); const h = document.querySelector('#appbar').getBoundingClientRect(); return Math.round(r.top - h.bottom); })()");
  check('リストをスクロールしても中身がバナーの下にもぐらない', scrollTop >= parseFloat(space) - 1, `スクロール範囲の上端は上の帯から ${scrollTop}px 下（バナー ${space}）`);
  shot('list-scrolled');

  // 4. 記録を保存 → 3回目の直後にすぐ次の入力を始めると、全画面広告は入力画面の上に出ない（出さずに次の機会へ）
  //    → 4回目を保存して記録の一覧にいると、そこで全画面広告が出る
  const openRecordFromList = async i => {
    await click('.tabs [data-tab="list"]');
    await waitFor("document.querySelector('#shop-list .shop-row')");
    await click(`#shop-list li:nth-child(${i}) .shop-row`);
    await waitFor(".page[data-page='shop'] [data-act='record'] ? true : false");
    await click(".page[data-page='shop'] [data-act='record']");
    await waitFor("document.querySelector('.page[data-page=\"record-edit\"]')");
  };
  const fillAndSave = async () => {
    await click('[data-star="4"]');
    await js("document.querySelector('#rec-menu').value = 'らーめん'; document.querySelector('#rec-menu').dispatchEvent(new Event('input', { bubbles: true })); true");
    await click('.page[data-page="record-edit"] [data-save]');
  };
  const waitAd = async sec => { for (let i = 0; i < sec; i++) { if (/AdActivity/.test(topActivity())) return true; await sleep(1000); } return false; };
  for (let i = 1; i <= 2; i++) {
    await openRecordFromList(i);
    check(`記録の入力ではバナーを出さない（${i}回目）`, await waitFor('!window.__rj.adDebug().bannerShown', 5000));
    if (i === 1) shot('record-edit');
    await fillAndSave();
    await sleep(2500);
    check(`${i}回目の保存のあとは全画面広告を出さない`, !/AdActivity/.test(topActivity()));
  }
  // 3回目：保存してすぐ「＋ 記録する」→ 店を選んで入力を始める
  await openRecordFromList(3);
  // 保存が終わって記録の一覧に戻った瞬間（全画面広告を出す 0.6秒より前）に「＋ 記録する」を押す
  const fabClicked = js(`new Promise(res => { const t = setInterval(() => {
    if (!document.querySelector('.page') && !document.querySelector('#screen-records').hidden) { clearInterval(t); document.querySelector('#fab-record').click(); res(true); }
  }, 20); setTimeout(() => { clearInterval(t); res(false); }, 15000); })`);
  await fillAndSave();
  check('保存の直後に「＋ 記録する」を押せた', await fabClicked);
  await waitFor("document.querySelector('.page[data-page=\"shop-pick\"] [data-pick]')", 10000);
  await js("document.querySelector('.page[data-page=\"shop-pick\"] [data-pick]').click(); true");
  await waitFor("document.querySelector('.page[data-page=\"record-edit\"]')", 10000);
  const adOverEdit = await waitAd(20);
  check('3回目の保存の直後に入力を始めると、入力画面の上に全画面広告を出さない', !adOverEdit, topActivity().trim());
  shot('record-edit-no-ad');
  // 4回目：入力を保存 → 記録の一覧で全画面広告
  await fillAndSave();
  const interstitial = await waitAd(25);
  check('次の保存のあと、記録の一覧で全画面広告が出る', interstitial, topActivity().trim());
  await sleep(4000);
  shot('interstitial');
  // 全画面広告を出した時点で、回数は0に戻り、時刻が保存されている（閉じる前に）
  const adState = JSON.parse(await js("localStorage.getItem('rj.interstitial')") || '{}');
  check('全画面広告を出した時点で回数が0に戻り、時刻が保存される', adState.saves === 0 && adState.lastShownAt > 0, JSON.stringify(adState));
  // 広告を閉じずにアプリを終了 → 起動し直しても回数は0のまま
  adb('shell', 'am', 'force-stop', PKG);
  await sleep(2000);
  await startApp();
  await connect();
  await waitFor('window.__rj && window.__rj.state.records.length > 0', 60000);
  const adState2 = JSON.parse(await js("localStorage.getItem('rj.interstitial')") || '{}');
  check('広告を出したままアプリを終了しても、回数は0のまま', adState2.saves === 0 && adState2.lastShownAt === adState.lastShownAt, JSON.stringify(adState2));
  await click('.tabs [data-tab="records"]');
  check('起動し直すとアプリの画面に戻る', !/AdActivity/.test(topActivity()));
  await sleep(2000);
  check('記録が4件ある', (await js('window.__rj.state.records.length')) === 4);
  check('記録の一覧の上部にバナーが出る', await waitFor('window.__rj.adDebug().bannerShown', 15000));
  shot('records');
  await click('.tabs [data-tab="zukan"]');
  await sleep(2500);
  shot('zukan');

  // 5. 起動の速さ：アプリを閉じて起動し直し、店の丸が地図に出るまで（現在地は「使う」になっている）
  const startTimes = [];
  for (let i = 0; i < 2; i++) {
    adb('shell', 'am', 'force-stop', PKG);
    await sleep(2000);
    const t0 = Date.now();
    await startApp();
    await connect();
    await waitFor('window.__rj && window.__rj.mapView() && window.__rj.mapView().perf.firstShopsAt', 60000);
    const wall = Date.now() - t0;
    const inPage = Math.round(await js('window.__rj.mapView().perf.firstShopsAt'));
    startTimes.push(`起動の操作から ${wall}ms（ページ内では ${inPage}ms）`);
  }
  note(`起動して店の丸が地図に出るまで：${startTimes.join(' ／ ')}（エミュレーターは実機より遅い。CDP の確認の間隔は0.5秒）`);
  shot('restart-map');

  }

  // 6b. カメラ：「アクティビティを保持しない」をオンにして、カメラの間にアプリが終了しても、入力中の記録と撮った写真に戻る
  adb('shell', 'settings', 'put', 'global', 'always_finish_activities', '1');
  try {
    await js(`(async () => { const st = window.__rj.state; const id = st.shops[0].id; (await import('./js/pages.js')).openRecordEdit({ shopId: id }); return true; })()`);
    await waitFor("document.querySelector('.page[data-page=\"record-edit\"]')", 10000);
    await js("document.querySelector('#rec-menu').value = 'カメラの確認'; document.querySelector('#rec-menu').dispatchEvent(new Event('input', { bubbles: true })); true");
    await sleep(1500);
    await click('[data-add-photo]');
    await waitFor("document.querySelector('.bsheet [data-value=\"camera\"]')", 10000);
    await click('.bsheet [data-value="camera"]');
    await sleep(8000);
    shot('camera-app');
    let shutter = null;
    for (let i = 0; i < 10 && !shutter; i++) { shutter = findNode(/shutter|シャッター|撮影/i); if (!shutter) await sleep(1500); }
    if (shutter) adb('shell', 'input', 'tap', String(shutter.x), String(shutter.y)); else adb('shell', 'input', 'keyevent', '27');
    await sleep(5000);
    let done = null;
    for (let i = 0; i < 10 && !done; i++) { done = findNode(/done|^OK$|完了|確定|保存/i); if (!done) await sleep(1500); }
    if (done) adb('shell', 'input', 'tap', String(done.x), String(done.y));
    note(`カメラ：シャッター ${shutter ? shutter.text || 'あり' : 'キーで代用'}・完了 ${done ? done.text || 'あり' : '見つからない'}`);
    await sleep(6000);
    await connect();
    const back = await waitFor("document.querySelector('.page[data-page=\"record-edit\"]') && document.querySelector('#rec-menu').value === 'カメラの確認' && document.querySelectorAll('.photo-item img').length === 1", 40000);
    check('「アクティビティを保持しない」でも、撮影後に入力中の記録と写真に戻る', back, await js("JSON.stringify({ page: !!document.querySelector('.page[data-page=\"record-edit\"]'), menu: (document.querySelector('#rec-menu') || {}).value, photos: document.querySelectorAll('.photo-item img').length })"));
    shot('camera-restored');
    await sleep(3000);
    const media = adb('shell', 'content', 'query', '--uri', 'content://media/external/images/media', '--projection', 'relative_path:_display_name');
    check('撮った写真がアルバム（Pictures/らーめん巡礼帖）にも保存される', /Pictures\/らーめん巡礼帖/.test(media), (media.match(/[^\n]*らーめん巡礼帖[^\n]*/) || ['見つからない'])[0].trim());
    // 入力をやめる（下書きを消す）
    await js("document.querySelector('.page[data-page=\"record-edit\"] [data-page-back]').click(); true");
    await sleep(1000);
    await js("[...document.querySelectorAll('.dialog button')].find(b => b.textContent.includes('やめる')).click(); true");
    await sleep(1000);
  } finally {
    adb('shell', 'settings', 'put', 'global', 'always_finish_activities', '0');
  }

  // 6. ダークモード：端末をダークにして起動し直すと、アプリも暗くなる
  adb('shell', 'cmd', 'uimode', 'night', 'yes');
  adb('shell', 'am', 'force-stop', PKG);
  await sleep(2000);
  await startApp();
  await connect();
  await waitFor('!!window.__rj', 30000);
  await sleep(4000);
  const dark = await js("matchMedia('(prefers-color-scheme: dark)').matches && getComputedStyle(document.body).backgroundColor");
  check('端末がダークモードならアプリも暗くなる', dark === 'rgb(20, 24, 31)', String(dark));
  await click('.tabs [data-tab="records"]');
  await sleep(2500);
  shot('dark-records');
  adb('shell', 'cmd', 'uimode', 'night', 'no');

  // 5. エラー
  const log = adb('logcat', '-d', '-v', 'brief');
  // このアプリのプロセスのクラッシュだけを数える（uiautomator など別のプロセスは除く）
  const pid = adb('shell', 'pidof', PKG).trim();
  const crash = log.split('\n').filter(l => /AndroidRuntime/.test(l) && l.includes(`Process: ${PKG}`));
  check('クラッシュが無い', crash.length === 0, crash.slice(0, 3).join(' / '));
  // Capacitor 本体の既知のエラー（読み込み直後に余白の値を入れようとして失敗する。画面に影響なし。前作と同じ扱い）は除く
  const errs = jsErrors.filter(e => !/Error injecting safe area CSS/.test(e));
  check('JS のエラーが無い', errs.length === 0, errs.slice(0, 5).join(' / '));
  if (!pid) note('（アプリのプロセスが見つかりません）');
} catch (e) {
  check('操作を最後まで進められた', false, e.message);
}
fs.writeFileSync(path.join(OUT, 'emulator-summary.txt'), lines.join('\n') + `\n\n${failed ? `${failed} 件 NG` : 'すべて OK'}\n`);
try { ws?.close(); } catch { /* 閉じている */ }
console.log(failed ? `\n${failed} 件 NG` : '\nすべて OK');
process.exit(failed ? 1 : 0);
