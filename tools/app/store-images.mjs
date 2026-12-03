// Google Play 用の画像を作る（npm run store:images）。
// ・スマホのスクリーンショット 6 枚：Web 版を 360×560 の画面・倍率3 で撮り、上に説明の帯（240px）を付けて 1080×1920 の PNG にする
// ・フィーチャーグラフィック：1024×500 の PNG を HTML/CSS で作る（のれんの朱赤の地に、アプリのアイコン src/assets/icon-512.png と文字）
//   アイコンは 1.0.18 から Codex の画像生成で作った絵（docs/icon-final/。tools/app/make-icons.py）。そのほかの絵は AI 画像を使わない
// 見本の記録は架空のメニュー名・メモで作り、写真は図形で描いたラーメンの絵（実在の店の写真は使わない）。Web 版なので広告は写らない。
// 出力：store/screenshot-1-map.png 〜 screenshot-6-zukan.png、store/feature-graphic.png（`node tools/app/store-images.mjs --feature` でフィーチャーグラフィックだけ）
// Google Play のアイコン store/icon-512.png は tools/app/make-icons.py が作る
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { chromium } from 'playwright-core';
import { ROOT } from '../lib/paths.mjs';

const OUT = path.join(ROOT, 'store');
const PORT = 8661;
const BASE = `http://localhost:${PORT}/`;
const SHINJUKU = { lat: 35.6905, lon: 139.7005 }; // 新宿駅のあたり（見本の現在地）
const BRAND = '#A8322A', BRAND_DARK = '#8E2A23', ORANGE = '#E8862A', PAPER = '#FFFBF5'; // アプリの色（のれんの朱赤・スープの橙・生成り）
fs.mkdirSync(OUT, { recursive: true });

const server = spawn(process.execPath, [path.join(ROOT, 'tools/app/serve.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// ---------- 見本の記録 ----------
// 記録はすべて「自分で追加した店」（架空の店名）に付ける。実在の店に架空の評価が付いて見えないように（2026-11-29 CEO の指示）。
// 店名は OSM のデータとWeb検索で同じ名前の店が見つからないことを確かめた。地図・リストに写る OSM の店はそのまま
// 地方の店も少し混ぜる（都道府県の制覇）
const near = (dLat, dLon) => ({ lat: SHINJUKU.lat + dLat, lon: SHINJUKU.lon + dLon });
const SAMPLES = [
  { name: 'らーめん 月見坂家', pref: 13, genre: 'iekei', pos: near(0.0042, 0.0031), menu: '特製らーめん 中盛り', memo: '海苔3枚にほうれん草。ライスと一緒に', stars: 5, firmness: 'high', richness: 'high', oil: 'mid', daysAgo: 1 },
  { name: '味噌らーめん ゆきあかり亭', pref: 13, genre: 'miso', pos: near(-0.0021, 0.0064), menu: '濃厚味噌らーめん', memo: '生姜を少し溶かすと味が変わって楽しい', stars: 4, firmness: 'mid', richness: 'high', oil: 'mid', daysAgo: 4 },
  { name: 'とんこつ 波千鳥', pref: 13, genre: 'tonkotsu', pos: near(0.0063, -0.0018), menu: 'とんこつ 替え玉つき', memo: '細麺かため。紅しょうがとごまを追加', stars: 4, firmness: 'high', richness: 'mid', oil: 'low', daysAgo: 8 },
  { name: 'つけ麺 やまびこ亭', pref: 13, genre: 'tsukemen', pos: near(-0.0048, -0.0035), menu: '魚介つけ麺 並', memo: '最後はスープ割りで', stars: 4, firmness: 'high', richness: 'high', oil: '', daysAgo: 13 },
  { name: 'ラーメン ぶたまる山', pref: 13, genre: 'jiro', pos: near(0.0081, 0.0052), menu: '小ラーメン 野菜マシ', memo: '量が多いのでお腹をすかせて行く', stars: 3, firmness: 'high', richness: 'high', oil: 'high', daysAgo: 19 },
  { name: '塩そば 風見鶏堂', pref: 13, genre: 'shio', pos: near(-0.0012, 0.0098), menu: '鶏塩そば', memo: 'すっきりした澄んだスープ', stars: 5, firmness: 'mid', richness: 'low', oil: 'low', daysAgo: 26 },
  { name: 'みそ処 しらかば坂', pref: 1, genre: 'miso', pos: { lat: 43.0618, lon: 141.3545 }, menu: '札幌みそラーメン', memo: '旅行先で。寒い日にぴったり', stars: 5, firmness: 'mid', richness: 'high', oil: 'high', daysAgo: 40 },
  { name: '博多らーめん 星凪', pref: 40, genre: 'tonkotsu', pos: { lat: 33.5902, lon: 130.4207 }, menu: 'ラーメン バリカタ', memo: '出張の帰りに', stars: 4, firmness: 'high', richness: 'mid', oil: 'mid', daysAgo: 55 },
  { name: '中華そば 一番星堂', pref: 27, genre: 'shoyu', pos: { lat: 34.7025, lon: 135.4959 }, menu: '中華そば', memo: '昔ながらの醤油味', stars: 4, firmness: 'mid', richness: 'mid', oil: 'low', daysAgo: 70 },
];
// ④の記録の入力で使う店（記録は保存しない）
const EDIT_SHOP = { id: 'my-sample-edit', name: '鶏白湯そば こはく灯', lat: SHINJUKU.lat - 0.0057, lon: SHINJUKU.lon + 0.0022, genre: 'toripaitan', pref: 13, createdAt: Date.now() };
const dateAgo = n => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ブラウザの中でラーメンの絵（図形）を描いて JPEG の data URL にする
const DRAW_RAMEN = `(opts) => {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 960;
  const x = c.getContext('2d');
  x.fillStyle = '#B98A5E'; x.fillRect(0, 0, 1280, 960);                       // テーブル
  for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#B3845A' : '#BE9064'; x.fillRect(0, i * 80, 1280, 80); }
  x.fillStyle = '#7A2E1C'; x.beginPath(); x.arc(640, 480, 420, 0, Math.PI * 2); x.fill();   // どんぶりのふち
  x.fillStyle = '#FFF8EE'; x.beginPath(); x.arc(640, 480, 395, 0, Math.PI * 2); x.fill();
  x.fillStyle = opts.broth; x.beginPath(); x.arc(640, 480, 360, 0, Math.PI * 2); x.fill();    // スープ
  x.strokeStyle = '#F3D27A'; x.lineWidth = 14; x.lineCap = 'round';                            // 麺
  for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(380 + i * 18, 640 - i * 6); x.bezierCurveTo(470 + i * 20, 520, 520 + i * 14, 700, 640 + i * 16, 600); x.stroke(); }
  x.fillStyle = '#C98B5A'; x.beginPath(); x.ellipse(800, 380, 130, 100, 0.3, 0, Math.PI * 2); x.fill();  // チャーシュー
  x.fillStyle = '#E9B98C'; x.beginPath(); x.ellipse(800, 380, 95, 68, 0.3, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#FFFFFF'; x.beginPath(); x.ellipse(520, 330, 85, 70, 0, 0, Math.PI * 2); x.fill();      // たまご
  x.fillStyle = '#F0A21E'; x.beginPath(); x.arc(520, 330, 40, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1F2A1F'; x.fillRect(880, 520, 120, 190);                                       // のり
  x.fillStyle = '#5DAA4B'; for (let i = 0; i < 26; i++) { x.beginPath(); x.arc(600 + (i * 37) % 200, 220 + (i * 53) % 120, 14, 0, Math.PI * 2); x.fill(); } // ねぎ
  return c.toDataURL('image/jpeg', 0.85);
}`;
const BROTH = { iekei: '#C9925A', miso: '#C98B2B', tonkotsu: '#EADBC0', tsukemen: '#7A4A26', jiro: '#A9744A', shio: '#EBD9A8', shoyu: '#8A4F2A' };

async function seed(page) {
  const records = [], myShops = [EDIT_SHOP];
  for (const [i, s] of SAMPLES.entries()) {
    const shop = { id: `my-sample-${i + 1}`, n: s.name, p: s.pref };
    myShops.push({ id: shop.id, name: s.name, lat: s.pos.lat, lon: s.pos.lon, genre: s.genre, pref: s.pref, createdAt: Date.now() - s.daysAgo * 864e5 });
    const photo = await page.evaluate(`(${DRAW_RAMEN})(${JSON.stringify({ broth: BROTH[s.genre] })})`);
    records.push({
      id: `r-sample-${i + 1}`, shopId: shop.id, shopName: shop.n, pref: shop.p, genre: s.genre, date: dateAgo(s.daysAgo), stars: s.stars,
      firmness: s.firmness, richness: s.richness, oil: s.oil, menu: s.menu, memo: s.memo, photos: i < 6 ? [photo] : [],
      time: ['12:10', '19:45', '13:05', '20:30', '11:40', '18:15', '12:50', '21:10', '13:30'][i], toppings: [['味玉', '海苔'], ['バター', 'コーン'], ['替え玉'], ['味玉'], ['にんにく', '背脂'], ['チャーシュー'], [], ['ねぎ'], ['メンマ']][i], price: [1050, 980, 900, 1000, 950, 1100, 1000, 800, 850][i],
      createdAt: Date.now() - s.daysAgo * 864e5, updatedAt: Date.now() - s.daysAgo * 864e5,
    });
  }
  // アプリの読み込み処理（写真の検査つき）と同じ形で端末の保存先に入れる
  await page.evaluate(async ({ recs, mine }) => {
    const db = await import('./js/db.js');
    const blobs = await Promise.all(recs.map(async r => ({ ...r, photos: await Promise.all(r.photos.map(p => fetch(p).then(x => x.blob()))) })));
    await db.putMany('records', blobs);
    await db.putMany('myShops', mine);
    localStorage.setItem('rj.location', 'yes');
    localStorage.setItem('rj.storageNoticeClosed', '1'); // 保存場所のお知らせカードは閉じた状態で撮る
    localStorage.setItem('rj.filter', JSON.stringify({ genres: [], visit: 'all' }));
  }, { recs: records, mine: myShops });
}

// ---------- スクリーンショット ----------
// --feature を付けるとフィーチャーグラフィックだけ作り直す（スクリーンショットにはアプリのアイコンが写らないので、アイコンを替えたときはこれで足りる）
if (!process.argv.includes('--feature')) {
const ctx = await browser.newContext({
  viewport: { width: 360, height: 560 }, deviceScaleFactor: 3, locale: 'ja-JP', colorScheme: 'light',
  permissions: ['geolocation'], geolocation: { latitude: SHINJUKU.lat, longitude: SHINJUKU.lon },
});
const page = await ctx.newPage();
await page.goto(BASE);
await page.waitForFunction(() => window.__rj && window.__rj.state.shops.length > 0);
await seed(page);
await page.reload();
await page.waitForFunction(() => window.__rj.state.records.length > 0 && window.__rj.state.me && window.__rj.mapView()?.map.loaded(), null, { timeout: 30000 });
const mapIdle = () => page.evaluate(() => new Promise(r => { const m = window.__rj.mapView().map; if (m.loaded() && !m.isMoving()) setTimeout(r, 1500); else m.once('idle', () => setTimeout(r, 1500)); }));

const shots = [];
const capture = async (name, caption) => {
  const file = path.join(OUT, `.raw-${name}.png`);
  await page.screenshot({ path: file });
  shots.push({ name, caption, file });
};

// ① 地図：新宿のあたり
await page.evaluate(p => window.__rj.mapView().map.jumpTo({ center: [p.lon + 0.0025, p.lat + 0.0005], zoom: 14.6 }), SHINJUKU);
await mapIdle();
await capture('1-map', '近くのラーメン店を地図で');

// ② ジャンルで絞った地図（家系・味噌・豚骨・二郎系・つけ麺）
for (const g of ['iekei', 'miso', 'tonkotsu', 'jiro', 'tsukemen']) await page.locator(`#screen-map [data-chips] [data-genre="${g}"]`).click();
await page.evaluate(() => {
  window.__rj.mapView().map.jumpTo({ center: [139.7010, 35.6935], zoom: 14.1 }); // 新宿駅〜歌舞伎町（絞ったジャンルの店が多いところ）
  document.querySelector('#screen-map [data-chips]').scrollLeft = 0; // 選んだチップ（家系から）が見えるように
});
await mapIdle();
await capture('2-filter', 'ジャンルで絞り込める');
await page.locator('#screen-map [data-chips] [data-genre=""]').click();

// ③ リスト（現在地から近い順）
await page.locator('.tabs [data-tab="list"]').click();
await page.locator('#shop-list .shop-row').first().waitFor();
await page.waitForTimeout(500);
await capture('3-list', '近い順のリストで探す');

// ④ 記録の入力（見本の写真・星・好み・メニュー名）
await page.evaluate(async id => (await import('./js/pages.js')).openRecordEdit({ shopId: id }), EDIT_SHOP.id);
await page.locator('.page[data-page="record-edit"]').waitFor();
const photoB64 = (await page.evaluate(`(${DRAW_RAMEN})({ broth: '#D9A35C' })`)).split(',')[1];
await page.locator('[data-file="library"]').setInputFiles({ name: 'ramen.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photoB64, 'base64') });
await page.locator('.slot img').first().waitFor();
await page.locator('[data-genre-pick="toripaitan"]').click();
for (const t of ['味玉', 'チャーシュー', '海苔']) await page.locator(`[data-topping="${t}"]`).click();
await page.locator('#rec-price').fill('1100');
await page.locator('[data-star="5"]').click();
await page.locator('#rec-menu').fill('鶏白湯そば 味玉トッピング');
await page.locator('#rec-memo').fill('とろりとしたスープ。次は限定も食べたい');
await page.locator('[data-level="firmness"][data-value="mid"]').click();
await page.locator('[data-level="richness"][data-value="high"]').click();
await page.evaluate(() => {
  document.querySelector('.page[data-page="record-edit"] .page-scroll').scrollTop = 0;
  // Web 版で撮るので、写真の注意書きをアプリ（Android）での文言にそろえる
  const note = document.querySelector('.photo-note span');
  if (note) note.textContent = '写真はこのアプリの中に保存されます。カメラで撮った写真はアルバムにも保存します（設定で切れます）';
});
await page.waitForTimeout(500);
await capture('4-record-edit', '食べた一杯をかんたん記録');
// 入力は保存しない（見本の記録の件数を変えない）
await page.evaluate(() => document.querySelectorAll('.page').forEach(p => p.remove()));

// ⑤ 記録一覧
await page.locator('.tabs [data-tab="records"]').click();
await page.locator('#records .rec-tile').first().waitFor();
await page.waitForTimeout(800);
await capture('5-records', '写真つきで振り返る');

// ⑥ 図鑑（番付・ジャンル図鑑）
await page.locator('.tabs [data-tab="zukan"]').click();
await page.locator('#zukan .rank-card').waitFor();
await page.evaluate(() => { document.querySelector('#screen-zukan').scrollTop = 0; });
await page.waitForTimeout(500);
await capture('6-zukan', '番付と図鑑で全国制覇');

// ---------- 帯を付けて 1080×1920 にする ----------
const comp = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
for (const s of shots) {
  const img = fs.readFileSync(s.file).toString('base64');
  await comp.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; width: 1080px; height: 1920px; background: ${BRAND}; font-family: system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif; overflow: hidden; }
    .band { height: 240px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 76px; font-weight: 800; letter-spacing: 2px; }
    .band span { border-bottom: 10px solid ${ORANGE}; padding-bottom: 6px; }
    img { display: block; width: 1080px; height: 1680px; }
  </style></head><body><div class="band"><span>${s.caption}</span></div><img src="data:image/png;base64,${img}"></body></html>`);
  await comp.waitForTimeout(200);
  await comp.screenshot({ path: path.join(OUT, `screenshot-${s.name}.png`) });
  fs.rmSync(s.file);
  console.log(`store/screenshot-${s.name}.png（${s.caption}）`);
}
}

// ---------- フィーチャーグラフィック 1024×500 ----------
const icon = fs.readFileSync(path.join(ROOT, 'src/assets/icon-512.png')).toString('base64');
// 1.0.18：アプリ名は見出し用の書体（Dela Gothic One・同梱）で書く
const titleFont = fs.readFileSync(path.join(ROOT, 'src/assets/fonts/DelaGothicOne-title.woff2')).toString('base64');
const fg = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
await fg.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: "Dela Gothic One"; src: url(data:font/woff2;base64,${titleFont}) format("woff2"); }
  body { margin: 0; width: 1024px; height: 500px; overflow: hidden; background: ${BRAND}; font-family: system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif; color: #fff; position: relative; }
  .noren { position: absolute; top: 0; left: 0; right: 0; height: 36px; display: flex; gap: 6px; padding: 0 24px; }
  .noren div { flex: 1; background: ${BRAND_DARK}; border: 3px solid ${ORANGE}; border-top: 0; border-radius: 0 0 10px 10px; }
  .wrap { position: absolute; inset: 36px 0 0 0; display: flex; align-items: center; gap: 44px; padding: 0 64px; }
  img { width: 220px; height: 220px; border-radius: 44px; border: 5px solid #FFFBF5; box-shadow: 0 10px 30px rgba(0,0,0,.35); flex: none; }
  h1 { margin: 0; font-family: "Dela Gothic One", sans-serif; font-size: 84px; white-space: nowrap; font-weight: 400; letter-spacing: 4px; line-height: 1.1; }
  p { margin: 20px 0 0; font-size: 34px; font-weight: 700; line-height: 1.45; color: ${PAPER}; }
  p b { color: #FFD9A0; }
  .chips { display: flex; gap: 10px; margin-top: 22px; flex-wrap: wrap; }
  .chips span { font-size: 22px; font-weight: 700; padding: 4px 14px; border-radius: 20px; color: #222; }
</style></head><body>
  <div class="noren"><div></div><div></div><div></div><div></div><div></div></div>
  <div class="wrap">
    <img src="data:image/png;base64,${icon}" alt="">
    <div>
      <h1>ラーコレ</h1>
      <p>家系も味噌も鶏白湯も。<br><b>全国ラーメン制覇</b>を記録しよう</p>
      <div class="chips">
        <span style="background:#8B4513;color:#fff">家系</span><span style="background:#C98B2B">味噌</span><span style="background:#E8C35A">鶏白湯</span>
        <span style="background:#D9C8A9">豚骨</span><span style="background:#8FA9B8">塩</span><span style="background:#2E7D6B;color:#fff">つけ麺</span>
      </div>
    </div>
  </div>
</body></html>`);
await fg.evaluate(() => document.fonts.ready);
await fg.waitForTimeout(300);
await fg.screenshot({ path: path.join(OUT, 'feature-graphic.png') });
console.log('store/feature-graphic.png（1024×500）');

await browser.close();
server.kill();
