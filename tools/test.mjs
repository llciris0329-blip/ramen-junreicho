// テスト（npm test）。画面に依存しない部分を確かめる：
// ジャンル判定・番付とバッジ・広告の出す/出さないと間隔・データの形・広告IDの確認（TODO の検出）・書き出し/読み込み・絞り込み
import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import { ROOT } from './lib/paths.mjs';
import { classifyGenre } from './lib/genre.mjs';
import { buildShops, buildPlaces, shopName } from './build-shops.mjs';
import { findAdsProblems } from './app/check-release.mjs';
import { GENRES, GENRE_BY_KEY, COLLECTIBLE_GENRES } from '../src/js/genres.js';
import { PREFECTURES } from '../src/js/prefectures.js';
import { RANKS, rankFor, summarize, badgesFor, badgesForDisplay, BADGES } from '../src/js/rank.js';
import { bannerWanted, onRecordSaved, markInterstitialShown, initialInterstitialState, INTERSTITIAL_GAP_MS, interstitialAllowedNow, INTERSTITIAL_MAX_DELAY_MS, createInsetGate, createTouchTracker, SAT_SETTLE_MS, SAT_POLL_MS, SAT_FALLBACK_MS, BANNER_SHOW_DELAY_MS, TOUCH_STALE_MS } from '../src/js/ads-policy.js';
import { TEST_ADS, PRODUCTION_ADS, adsFor, isTestAds } from '../src/ads-config.js';
import { parseBackup, makeBackup, sanitizeRecord } from '../src/js/backup.js';
import { filterShops, sortByDistance, searchByName, normalizeText, activeFilterCount, DEFAULT_FILTER } from '../src/js/filter.js';
import { validateShopsJson, isNewerData, normalizeGenres, normalizeSoup, REMOTE_SHOPS_URL } from '../src/js/shopdata.js';
import { openStatus, parseOpeningHours, formatHoursJa, todayHoursJa, closedAllDay } from '../src/js/hours.js';
import { readExifDateTime } from '../src/js/exif.js';
import { groupByMonth, groupByShop, calendarMonth, VIEW_MODES } from '../src/js/recordviews.js';
import { TOPPINGS, sanitizePrice } from '../src/js/toppings.js';
import { distanceKm, formatDistance } from '../src/js/geo.js';
import * as rw from '../src/js/rewards.js';

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`OK  ${name}`); }
  catch (e) { failed++; console.log(`NG  ${name}\n    ${e.message}`); }
}
const readJson = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const rules = readJson('tools/genre-rules.json');

// ---------- ジャンル判定 ----------
await test('ジャンル判定：チェーン名', () => {
  const g = tags => classifyGenre(tags, rules);
  assert.equal(g({ name: 'ラーメン二郎 三田本店' }), 'jiro');
  assert.equal(g({ name: '天下一品 新宿店' }), 'toripaitan');
  assert.equal(g({ name: '一蘭 渋谷店' }), 'tonkotsu');
  assert.equal(g({ name: '博多一風堂', brand: '一風堂' }), 'tonkotsu');
  assert.equal(g({ name: '町田商店 港北店' }), 'iekei');
  assert.equal(g({ name: 'らーめん武蔵家' }), 'iekei');
  assert.equal(g({ name: '麺場 田所商店' }), 'miso');
  assert.equal(g({ name: '蒙古タンメン中本 目黒' }), 'tantan');
  assert.equal(g({ name: 'ラーメン', brand: '一蘭' }), 'tonkotsu', 'brand でも判定する');
});
await test('ジャンル判定：店名のキーワード', () => {
  const g = name => classifyGenre({ name }, rules);
  assert.equal(g('札幌味噌ラーメン 三好'), 'miso');
  assert.equal(g('みそ熊'), 'miso');
  assert.equal(g('つけ麺 大将'), 'tsukemen');
  assert.equal(g('煮干しらーめん 玉五郎'), 'niboshi');
  assert.equal(g('にぼし屋'), 'niboshi');
  assert.equal(g('担々麺 ごまる'), 'tantan');
  assert.equal(g('坦々麺専門店'), 'tantan');
  assert.equal(g('鶏白湯ラーメン 大葉'), 'toripaitan');
  assert.equal(g('旭川塩らーめん すがわら'), 'shio');
  assert.equal(g('横浜家系ラーメン 中野家'), 'iekei', '「家系」を含む');
  assert.equal(g('博多豚骨らーめん'), 'tonkotsu');
  assert.equal(g('熟成醤油ラーメン'), 'shoyu');
  assert.equal(g('博多ラーメン 一双'), 'tonkotsu', '「博多」は豚骨');
  assert.equal(g('長浜屋台'), 'tonkotsu', '「長浜」は豚骨');
  assert.equal(g('久留米 大砲'), 'tonkotsu', '「久留米」は豚骨');
  assert.equal(g('煮干中華そば 鈴蘭'), 'niboshi', '「中華そば」は弱い言葉。煮干しを優先');
  assert.equal(g('並木家 横浜家系醤油豚骨ラーメン'), 'iekei', '「家系」は強く扱う');
  assert.equal(g('博多担々麺 有吉商店'), 'unknown', '強い言葉どうし（博多・担々）がぶつかるときは決めつけない');
  assert.equal(g('丸星中華そばセンター 久留米'), 'tonkotsu', '久留米を優先');
  assert.equal(g('博多あご出汁中華そば 六味亭'), 'tonkotsu', '博多を優先（目安）');
  assert.equal(g('豚骨醤油 三輪'), 'unknown', '豚骨と醤油（強い言葉どうし）');
  assert.equal(g('中華そば 青空'), 'shoyu', 'ほかの言葉が無ければ「中華そば」は醤油');
  assert.equal(g('煮干しラーメン にぼし屋'), 'niboshi', '同じジャンルの言葉が2つなら、そのジャンル');
  assert.equal(classifyGenre({ name: '博多中華そば', brand: '一蘭' }, rules), 'tonkotsu', 'チェーン名で決まるものはそのまま');
  assert.equal(classifyGenre({ name: '味噌つけ麺', cuisine: 'ramen;tsukemen' }, rules), 'tsukemen', 'OSM のタグで決まるものはそのまま');
  assert.equal(g('ラーメン魁力屋 新宿店'), 'shoyu');
  assert.equal(g('博多一幸舎'), 'tonkotsu');
  assert.equal(g('長浜塩元帥'), 'shio', 'チェーン名を先に見る');
});
await test('ジャンル判定：「〇〇家」だけでは家系にしない・分からなければ未判定', () => {
  const g = name => classifyGenre({ name }, rules);
  assert.equal(g('ラーメン 田中家'), 'unknown');
  assert.equal(g('らーめん 山田家'), 'unknown');
  assert.equal(g('らーめん 青空'), 'unknown');
  assert.equal(g('塩田屋'), 'unknown', '「塩」だけでは塩にしない');
  assert.equal(g(''), 'unknown');
});
await test('ジャンル判定（1.0.4）：主なチェーン・ご当地ラーメン・その他の麺・ローマ字', () => {
  const g = (name, extra = {}) => classifyGenre({ name, ...extra }, rules);
  assert.equal(g('幸楽苑 加須店'), 'shoyu');
  assert.equal(g('ラーメン山岡家'), 'tonkotsu');
  assert.equal(g('煮干しラーメン山岡家'), 'niboshi', 'ほかのチェーン名を含む名前は先に調べる');
  assert.equal(g('味噌ラーメン山岡家 すすきの店'), 'miso');
  assert.equal(g('くるまやラーメン'), 'miso');
  assert.equal(g('永福町大勝軒'), 'shoyu');
  assert.equal(g('郡山大勝軒'), 'tsukemen');
  assert.equal(g('成都正宗担々麺 つじ田'), 'tantan');
  assert.equal(g('札幌ラーメン どさん子'), 'miso');
  assert.equal(g('尾道ラーメン 喰海'), 'shoyu');
  assert.equal(g('ラーメン 札幌駅前店'), 'unknown', '地名だけでは付けない');
  assert.equal(g('元祖油堂'), 'other');
  assert.equal(g('汁なし担々麺 X'), 'tantan', '「汁なし」（その他・弱い）より担々を使う');
  assert.equal(g('油そば 中華そば X'), 'unknown', '弱い言葉どうしで違うジャンル → 未判定');
  assert.equal(g('Afuri'), 'shio', 'ローマ字は大文字・小文字を区別しない');
  // QA7 低2：チェーン名のすぐあとに別の店名が続くときは、そのチェーンにしない（chainNotFollowedBy）
  assert.equal(g('らあめん花月園'), 'unknown');
  assert.equal(g('らあめん花月嵐 笹塚店'), 'tonkotsu');
  assert.equal(g('らあめん花月'), 'tonkotsu');
  assert.equal(g('丸源商店'), 'unknown');
  assert.equal(g('丸源ラーメン 今治店'), 'shoyu');
  assert.equal(g('横濱家系ラーメン 勝鬨家'), 'iekei', '「横濱家」ではなく「家系」で当たる');
  assert.equal(g('X', { 'name:en': 'Tonkotsu Ramen X' }), 'tonkotsu', 'name:en も見る');
});
await test('店名：ローマ字だけの name より name:ja を使う・名前が無ければ name:en', () => {
  assert.equal(shopName({ name: 'Izobachi Miso Ramen', 'name:ja': 'いそばち味噌らーめん' }), 'いそばち味噌らーめん');
  assert.equal(shopName({ name: 'AFURI' }), 'AFURI');
  assert.equal(shopName({ name: '一蘭', 'name:ja': '一蘭 X' }), '一蘭');
  assert.equal(shopName({ 'name:en': 'Marumaro' }), 'Marumaro');
  assert.equal(shopName({ cuisine: 'ramen' }), '');
});
await test('ジャンル判定：OSM の cuisine タグ', () => {
  assert.equal(classifyGenre({ name: 'X', cuisine: 'ramen;jiro' }, rules), 'jiro');
  assert.equal(classifyGenre({ name: '味噌屋', cuisine: 'ramen;iekei' }, rules), 'iekei', 'cuisine を先に使う');
  assert.equal(classifyGenre({ name: 'X', cuisine: 'ramen;iekei_ramen' }, rules), 'iekei');
  assert.equal(classifyGenre({ name: 'X', cuisine: 'noodle;ramen' }, rules), 'unknown');
});
await test('genre-rules.json のジャンルはすべて design.md のキー', () => {
  const keys = [...Object.entries(rules.cuisine).filter(([k]) => !k.startsWith('_')).map(([, v]) => v), ...rules.chains.map(c => c.genre), ...rules.keywords.map(k => k.genre)];
  // other（その他）は油そば・ちゃんぽんなど10ジャンルの外の麺に使う（1.0.4）
  for (const k of keys) assert.ok(GENRE_BY_KEY[k] && k !== 'unknown', k);
});
await test('ジャンル一覧：12種（その他・未判定を含む）、図鑑は10種', () => {
  assert.deepEqual(GENRES.map(g => g.key), ['iekei', 'shoyu', 'miso', 'shio', 'tonkotsu', 'toripaitan', 'jiro', 'tsukemen', 'niboshi', 'tantan', 'other', 'unknown']);
  assert.equal(COLLECTIBLE_GENRES.length, 10);
  for (const g of GENRES) assert.match(g.color, /^#[0-9A-F]{6}$/i);
});

// ---------- 番付・バッジ ----------
await test('番付：杯数の境目', () => {
  assert.equal(rankFor(0).rank, null);
  assert.equal(rankFor(0).next.name, '序ノ口');
  assert.equal(rankFor(1).rank.name, '序ノ口');
  assert.equal(rankFor(4).toNext, 1);
  assert.equal(rankFor(5).rank.name, '序二段');
  assert.equal(rankFor(199).rank.name, '大関');
  assert.equal(rankFor(200).rank.name, '横綱');
  assert.equal(rankFor(999).next, null);
  assert.deepEqual(RANKS.map(r => r.name), ['序ノ口', '序二段', '三段目', '幕下', '十両', '前頭', '小結', '関脇', '大関', '横綱']);
  for (let i = 1; i < RANKS.length; i++) assert.ok(RANKS[i].min > RANKS[i - 1].min);
});
await test('集計とバッジ', () => {
  const rec = (i, genre, pref, shopId) => ({ id: `r${i}`, genre, pref, shopId, date: '2026-11-29' });
  const records = [rec(1, 'miso', 13, 'a'), rec(2, 'miso', 13, 'a'), rec(3, 'shio', 1, 'a'), rec(4, 'iekei', 14, 'b'), rec(5, 'jiro', 11, 'c'), rec(6, 'tantan', 27, 'd'), rec(7, 'other', 40, 'e')];
  const s = summarize(records);
  assert.equal(s.total, 7);
  assert.equal(s.genresDone.length, 5, 'その他は数えない');
  assert.equal(s.prefs.size, 6);
  assert.equal(s.maxSameShop, 3);
  const earned = badgesFor(s).filter(b => b.earned).map(b => b.key);
  assert.deepEqual(earned, ['first', 'genres5', 'prefs5', 'sameShop3']);
  assert.equal(s.shopCount, 5, '行った店の数（店数の制覇）');
  assert.deepEqual(s.prefShopCounts, { 13: 1, 14: 1, 11: 1, 27: 1, 40: 1 }, '同じ店は最初に行った都道府県で1回だけ数える');
  const many = summarize(Array.from({ length: 12 }, (_, i) => rec(i, 'miso', 13, `shop${i}`)));
  assert.equal(many.prefShopCounts[13], 12);
  const b2 = badgesFor(many);
  assert.ok(b2.find(b => b.key === 'shops10').earned, '10店制覇');
  assert.equal(b2.find(b => b.key === 'shops50').left, 'あと38店');
  const all = summarize(COLLECTIBLE_GENRES.map((g, i) => rec(i, g, 13, `s${i}`)));
  assert.ok(all.allGenres);
  assert.ok(badgesFor(all).find(b => b.key === 'genresAll').earned);
  assert.equal(badgesFor(summarize([])).filter(b => b.earned).length, 0);
});

// ---------- 広告の出す／出さない ----------
await test('バナー：出す画面・出さない画面', () => {
  // 1.0.17（オーナーの指示）：おみくじの画面にも出す
  for (const screen of ['map', 'list', 'records', 'zukan', 'omikuji', 'shop']) assert.equal(bannerWanted({ screen }), true, screen);
  // 1.0.9：地図にもバナー。ただし店カード・検索の候補が出ている間は隠す（地図の操作部品に重ねない）
  assert.equal(bannerWanted({ screen: 'map', dialogOpen: true }), false, '絞り込みシートなどの間は隠す（場所はあけたまま）');
  assert.equal(bannerWanted({ screen: 'map', adFree: true }), false, '24時間広告なしの間は出さない');
  for (const screen of ['record-edit', 'shop-pick', 'shop-add', 'settings', 'consent', null]) assert.equal(bannerWanted({ screen }), false, String(screen));
  assert.equal(bannerWanted({ screen: 'list', dialogOpen: true }), false, 'ダイアログ中は隠す');
  assert.equal(bannerWanted({ screen: 'list', native: false }), false, 'Web 版では出さない');
});
await test('全画面広告：保存3回に1回、3分以上あける', () => {
  let st = initialInterstitialState(), t = 1_000_000;
  const save = () => { const r = onRecordSaved(st, t); st = r.state; return r.show; };
  assert.equal(save(), false); assert.equal(save(), false);
  assert.equal(save(), true, '3回目で出す');
  st = markInterstitialShown(t);
  t += 10_000;
  assert.equal(save(), false); assert.equal(save(), false);
  assert.equal(save(), false, '3回目でも前回から3分たっていなければ出さない');
  t += INTERSTITIAL_GAP_MS;
  assert.equal(save(), true, '3分たったあとの保存で出す');
  st = markInterstitialShown(t);
  assert.deepEqual(st, { saves: 0, lastShownAt: t });
  // 広告が出せなかったとき（markInterstitialShown を呼ばない）は、次の保存でまた試す
  st = { saves: 2, lastShownAt: null };
  assert.equal(onRecordSaved(st, t).show, true);
  assert.equal(onRecordSaved({ saves: 3, lastShownAt: null }, t).show, true);
  assert.equal(onRecordSaved(null, t).show, false, '壊れた状態でも落ちない');
});

await test('全画面広告：出す直前に、いまの画面が「記録の一覧」でなければ出さない', () => {
  assert.equal(interstitialAllowedNow({ screen: 'records', elapsedMs: 1500 }), true, '保存直後の記録の一覧');
  for (const screen of ['record-edit', 'shop-pick', 'shop-add', 'map', 'list', 'zukan', 'shop', 'settings', 'privacy', null]) {
    assert.equal(interstitialAllowedNow({ screen, elapsedMs: 1500 }), false, `${screen} では出さない`);
  }
  assert.equal(interstitialAllowedNow({ screen: 'records', dialogOpen: true, elapsedMs: 1500 }), false, 'ダイアログ中は出さない');
  assert.equal(interstitialAllowedNow({ screen: 'records', elapsedMs: INTERSTITIAL_MAX_DELAY_MS + 1 }), false, '読み込みに時間がかかったら出さない');
  // 出さなかったときは数え直さないので、次の保存でまた試す
  const st = onRecordSaved({ saves: 2, lastShownAt: null }, 0).state;
  assert.equal(onRecordSaved(st, 1000).show, true);
});
await test('pages/record.js：全画面広告は表示の直前に画面を確かめ、出すと決めた時点で数え直す', () => {
  const t = fs.readFileSync(path.join(ROOT, 'src/js/pages/record.js'), 'utf8');
  assert.match(t, /showInterstitial\(canShow,/);
  assert.match(t, /showInterstitial\(canShow, \(\) => saveAdState\(markInterstitialShown/, '出すと決めた時点で回数を0に戻して保存する');
  const n0 = fs.readFileSync(path.join(ROOT, 'src/js/native.js'), 'utf8');
  assert.ok(n0.indexOf('onShowing();') < n0.indexOf('AdMob.showInterstitial()') && n0.indexOf('onShowing();') > 0, '表示を頼む前に onShowing を呼ぶ');
  const n = fs.readFileSync(path.join(ROOT, 'src/js/native.js'), 'utf8');
  assert.ok((n.match(/if \(!canShow\(\)\)/g) || []).length >= 2, '最初と表示の直前で確かめる');
  // 1.0.4：先に読み込めていなければ待たずに出さない（保存のあと長く待たせない）
  const fn = n.slice(n.indexOf('async function showInterstitialOnce'));
  assert.match(fn.slice(0, 400), /if \(!inter\.ready\) \{ preloadInterstitial\(\); return 'unavailable'; \}/);
  assert.ok(INTERSTITIAL_MAX_DELAY_MS <= 1600, '保存から1.6秒以内');
  assert.match(n, /const GAP = (1[6-9]|[2-9]\d);/, 'バナーの下のすき間は16px以上');
});

// ---------- 広告ID ----------
await test('TEST_ADS は Google 公式のテストID', () => {
  assert.equal(TEST_ADS.appId, 'ca-app-pub-3940256099942544~3347511713');
  assert.equal(TEST_ADS.banner, 'ca-app-pub-3940256099942544/9214589741');
  assert.equal(TEST_ADS.interstitial, 'ca-app-pub-3940256099942544/1033173712');
  assert.equal(TEST_ADS.rewarded, 'ca-app-pub-3940256099942544/5224354917', 'Google のテスト用リワードID');
  assert.equal(adsFor('test'), TEST_ADS);
  assert.equal(adsFor('anything'), TEST_ADS, '分からなければテスト用');
  assert.equal(adsFor('production'), PRODUCTION_ADS);
  assert.ok(isTestAds(TEST_ADS) && !isTestAds(PRODUCTION_ADS));
});
await test('PRODUCTION_ADS の TODO を検出する（リリースを止める仕組み）', () => {
  const todo = { appId: 'TODO_APP_ID', banner: 'TODO_BANNER', interstitial: 'TODO_INTERSTITIAL', rewarded: '', publisherId: 'pub-3267026111299066' };
  assert.equal(findAdsProblems(todo, TEST_ADS).length, 4);
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, rewarded: '' }, TEST_ADS).some(p => p.startsWith('rewarded')), 'リワードの本番IDが空ならリリース版を作らない');
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, rewarded: TEST_ADS.rewarded }, TEST_ADS).length > 0);
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, rewarded: PRODUCTION_ADS.banner }, TEST_ADS).length > 0, '同じユニットIDの使い回しは止める');
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, banner: TEST_ADS.banner }, TEST_ADS).length > 0, 'テストIDが混ざっていたら止める');
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, appId: 'ca-app-pub-1111111111111111~1234567890' }, TEST_ADS).length > 0, '別のパブリッシャーなら止める');
  const ok = { appId: 'ca-app-pub-3267026111299066~1234567890', banner: 'ca-app-pub-3267026111299066/1234567890', interstitial: 'ca-app-pub-3267026111299066/2234567890', rewarded: 'ca-app-pub-3267026111299066/3234567890', publisherId: 'pub-3267026111299066' };
  assert.deepEqual(findAdsProblems(ok, TEST_ADS), []);
  const now = findAdsProblems(PRODUCTION_ADS, TEST_ADS);
  console.log(`    いまの PRODUCTION_ADS：${now.length ? `仮の値あり（リリース版は作れません：${now.join('、')}）` : '本番のID（リリース版を作れます）'}`);
});
await test('android/app/build.gradle に TODO でリリースを止める確認がある', () => {
  const g = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
  assert.match(g, /checkProductionAds/);
  assert.match(g, /preReleaseBuild/);
  assert.match(g, /rewarded: \/ca-app-pub-\$\{publisher\}/, 'リワードの本番IDも確かめる');
});

// ---------- データの形 ----------
await test('src/data/shops.json の形', () => {
  const { meta, shops } = readJson('src/data/shops.json');
  assert.equal(meta.count, shops.length);
  assert.ok(shops.length > 8000, `${shops.length} 件`);
  const ids = new Set();
  for (const s of shops) {
    assert.match(s.id, /^[nwr]\d+$/);
    assert.ok(!ids.has(s.id), `id の重複 ${s.id}`); ids.add(s.id);
    assert.equal(typeof s.n, 'string');
    assert.ok(s.la > 20 && s.la < 46 && s.lo > 122 && s.lo < 154, `日本の外 ${s.id}`);
    assert.ok(GENRE_BY_KEY[s.g], `ジャンル ${s.g}`);
    assert.ok(Number.isInteger(s.p) && s.p >= 1 && s.p <= 47, `都道府県 ${s.p}`);
    if (s.w !== undefined) assert.match(s.w, /^https?:\/\//);
    for (const k of Object.keys(s)) assert.ok(['id', 'n', 'la', 'lo', 'g', 'p', 'h', 'w', 'b'].includes(k), `知らない項目 ${k}`);
  }
  assert.equal(new Set(shops.map(s => s.p)).size, 47, '47都道府県すべてに店がある');
});
await test('src/data/places.json の形', () => {
  const { places } = readJson('src/data/places.json');
  assert.ok(places.length > 5000);
  for (const [name, lat, lon, kind] of places) {
    assert.ok(typeof name === 'string' && name.length > 0);
    assert.ok(lat > 20 && lat < 46 && lon > 122 && lon < 154);
    assert.ok(kind === 's' || kind === 'c');
  }
  assert.ok(places.some(p => p[0] === '東京駅'));
});
await test('src/data に ODbL の説明がある', () => {
  const t = fs.readFileSync(path.join(ROOT, 'src/data/README.md'), 'utf8');
  assert.match(t, /ODbL/); assert.match(t, /OpenStreetMap contributors/);
});
await test('build-shops：閉店の除外・支店名・URL の確認・都道府県', () => {
  const raw = { elements: [
    { type: 'node', id: 1, lat: 35.6, lon: 139.7, tags: { amenity: 'restaurant', cuisine: 'ramen', name: '天下一品', branch: '新宿店', website: 'https://example.com/', opening_hours: 'Mo-Su 11:00-23:00' } },
    { type: 'way', id: 2, center: { lat: 35.6, lon: 139.7 }, tags: { cuisine: 'ramen', name: 'X', website: 'javascript:alert(1)' } },
    { type: 'node', id: 3, lat: 35.6, lon: 139.7, tags: { 'disused:amenity': 'restaurant', cuisine: 'ramen', name: '閉店' } },
    { type: 'node', id: 4, lat: 35.6, lon: 139.7, tags: { amenity: 'restaurant', cuisine: 'ramen', name: '県が不明' } },
  ] };
  const { shops, skippedClosed, skippedNoPref } = buildShops(raw, { 'node/1': 'JP-13', 'way/2': 'JP-13', 'node/3': 'JP-13' }, rules);
  assert.equal(shops.length, 2); assert.equal(skippedClosed, 1); assert.equal(skippedNoPref, 1);
  assert.deepEqual(shops[0], { id: 'n1', n: '天下一品 新宿店', la: 35.6, lo: 139.7, g: 'toripaitan', p: 13, h: 'Mo-Su 11:00-23:00', w: 'https://example.com/' });
  assert.equal(shops[1].w, undefined, 'http(s) 以外の URL は入れない');
  const places = buildPlaces({ elements: [{ lat: 35.68, lon: 139.76, tags: { railway: 'station', name: '東京' } }, { lat: 35.681, lon: 139.761, tags: { railway: 'station', name: '東京' } }, { lat: 43, lon: 141, tags: { place: 'city', name: '札幌市' } }] });
  assert.equal(places.length, 2, '同じ駅はまとめる');
  assert.ok(places.some(p => p[0] === '東京駅' && p[3] === 's'));
});
await test('都道府県：47個・コードと位置が重ならない', () => {
  assert.equal(PREFECTURES.length, 47);
  assert.deepEqual(PREFECTURES.map(p => p.code), Array.from({ length: 47 }, (_, i) => i + 1));
  assert.equal(new Set(PREFECTURES.map(p => `${p.x},${p.y}`)).size, 47);
  for (const p of PREFECTURES) assert.ok(p.x >= 0 && p.x < 13 && p.y >= 0);
});

// ---------- 書き出し・読み込み ----------
await test('書き出し → 読み込み（写真つき）', async () => {
  const blob = { fake: 'photo' };
  const records = [{ id: 'r-1', shopId: 'n1', shopName: '天下一品', pref: 13, genre: 'toripaitan', date: '2026-11-29', stars: 4, firmness: 'high', richness: '', oil: 'low', menu: 'こってり', memo: 'メモ', photos: [blob], createdAt: 1, updatedAt: 2 }];
  const backup = await makeBackup({ records, myShops: [{ id: 'my-1', name: '自分の店', lat: 35, lon: 139, genre: 'shoyu', pref: 13, createdAt: 1 }], genreFixes: { n1: 'miso' } }, async () => 'data:image/jpeg;base64,AAAA');
  const back = parseBackup(JSON.stringify(backup));
  assert.equal(back.records.length, 1);
  assert.deepEqual(back.records[0].photos, ['data:image/jpeg;base64,AAAA']);
  assert.equal(back.records[0].menu, 'こってり');
  assert.equal(back.myShops[0].name, '自分の店');
  assert.deepEqual(back.genreFixes, { n1: ['miso'] }, '版1の形（文字1つ）も配列にして読む');
});
await test('読み込み：違うファイル・壊れた記録・危ない写真を断る', () => {
  assert.throws(() => parseBackup('not json'), /JSON/);
  assert.throws(() => parseBackup('{"app":"other"}'), /書き出しファイルではありません/);
  assert.throws(() => parseBackup('{"app":"ramen-junreicho","version":99}'), /新しい版/);
  const r = parseBackup(JSON.stringify({ app: 'ramen-junreicho', version: 1, records: [
    { id: 'ok', date: '2026-11-29', genre: 'zzz', stars: 9, photos: ['data:image/jpeg;base64,AA', 'javascript:alert(1)', 'data:text/html;base64,AA'] },
    { id: 'bad-date', date: '昨日' }, null,
  ], myShops: [{ id: 'x', lat: 0, lon: 0 }, { id: 'my-2', lat: 999, lon: 0 }], genreFixes: { n1: 'nope', n2: 'jiro' } }));
  assert.equal(r.records.length, 1); assert.equal(r.skipped, 2);
  assert.equal(r.records[0].genre, 'unknown'); assert.equal(r.records[0].stars, 5);
  assert.deepEqual(r.records[0].photos, ['data:image/jpeg;base64,AA']);
  assert.equal(r.badPhotos, 2, '外した写真の枚数を数える');
  const r2 = parseBackup(JSON.stringify({ app: 'ramen-junreicho', version: 1, records: [{ id: 'x', date: '2026-11-29', photos: ['data:image/jpeg;base64,!!!!', 'data:image/png;base64,iVBO'] }] }));
  assert.equal(r2.records.length, 1, '壊れた写真があっても記録は読み込む');
  assert.deepEqual(r2.records[0].photos, ['data:image/png;base64,iVBO']);
  assert.equal(r.myShops.length, 0);
  assert.deepEqual(r.genreFixes, { n2: ['jiro'] });
  assert.equal(sanitizeRecord({ id: 'a', date: '2026-01-01', photos: [1, 2, 3, 4] }).photos.length, 3, '写真は3枚まで');
});

await test('書き出し（版3）：ジャンル複数・スープの作り方・非表示にした店', async () => {
  const b = await makeBackup({ records: [], myShops: [], genreFixes: { n1: ['shoyu', 'miso'] }, soupStyles: { n2: 'tendaki', n3: 'xx' }, hiddenShops: { n4: { name: '閉店した店', at: 5 } } }, async () => '');
  assert.equal(b.version, 3);
  const r = parseBackup(JSON.stringify(b));
  assert.deepEqual(r.genreFixes, { n1: ['shoyu', 'miso'] });
  assert.deepEqual(r.soupStyles, { n2: 'tendaki' }, '知らない値は捨てる');
  assert.deepEqual(r.hiddenShops, { n4: { name: '閉店した店', at: 5 } });
  const old = parseBackup(JSON.stringify({ app: 'ramen-junreicho', version: 1, records: [], genreFixes: { n9: 'iekei' } }));
  assert.deepEqual(old.genreFixes, { n9: ['iekei'] });
  assert.deepEqual(old.soupStyles, {});
});
await test('店のジャンル（複数）の正規化', () => {
  assert.deepEqual(normalizeGenres('miso'), ['miso']);
  assert.deepEqual(normalizeGenres(['shoyu', 'miso', 'shoyu']), ['shoyu', 'miso']);
  assert.deepEqual(normalizeGenres(['unknown', 'miso']), ['miso'], '未判定はほかと一緒に持たない');
  assert.deepEqual(normalizeGenres(['unknown']), ['unknown']);
  assert.equal(normalizeGenres(['xx']), null);
  assert.equal(normalizeGenres(null), null);
  assert.equal(normalizeSoup('central'), 'central');
  assert.equal(normalizeSoup('x'), '');
});
await test('店のデータの最新版：形と件数を確かめる', () => {
  const j = readJson('src/data/shops.json');
  assert.deepEqual(validateShopsJson(j, j.shops.length), { ok: true });
  assert.equal(validateShopsJson({ meta: { ...j.meta }, shops: j.shops.slice(0, 5000) }, j.shops.length).ok, false, '件数が合わない');
  assert.equal(validateShopsJson({ meta: { ...j.meta, count: 5000 }, shops: j.shops.slice(0, 5000) }, j.shops.length).ok, false, '大きく減ったら使わない');
  assert.equal(validateShopsJson({ meta: { ...j.meta }, shops: [...j.shops.slice(1), { ...j.shops[0], g: 'xx' }] }, j.shops.length).ok, false, '知らないジャンル');
  assert.equal(validateShopsJson({ meta: { ...j.meta }, shops: [...j.shops.slice(1), { ...j.shops[0], w: 'javascript:x' }] }, j.shops.length).ok, false, '危ない URL');
  assert.equal(validateShopsJson('<html>', 9000).ok, false);
  assert.equal(isNewerData({ osmBase: '2026-12-06T00:00:00Z' }, { osmBase: '2026-11-28T20:35:51Z' }), true);
  assert.equal(isNewerData({ osmBase: '2026-11-28T20:35:51Z' }, { osmBase: '2026-11-28T20:35:51Z' }), false, '同じ時点なら切り替えない');
  assert.match(REMOTE_SHOPS_URL, /^https:\/\/raw\.githubusercontent\.com\/llciris0329-blip\/ramen-junreicho\/main\/src\/data\/shops\.json$/);
});

await test('営業時間：営業中／準備中／不明', () => {
  const at = (dow, h, m = 0) => new Date(2026, 10, 30 + dow, h, m); // 2026-11-30 は月曜
  assert.equal(openStatus('Mo-Su 11:00-23:00', at(0, 12)), 'open');
  assert.equal(openStatus('Mo-Su 11:00-23:00', at(0, 23)), 'closed', '終わりの時刻ちょうどは閉店');
  assert.equal(openStatus('Mo-Fr 11:00-15:00,17:00-22:00; Sa,Su 11:00-21:00', at(0, 16)), 'closed', '中休み');
  assert.equal(openStatus('Mo-Fr 11:00-15:00,17:00-22:00; Sa,Su 11:00-21:00', at(5, 20)), 'open', '土曜');
  assert.equal(openStatus('Mo-Sa 18:00-02:00', at(1, 1)), 'open', '月曜の深夜営業の続き（火曜1時）');
  assert.equal(openStatus('Mo-Sa 18:00-02:00', at(0, 1)), 'closed', '日曜は休みなので月曜1時は閉店');
  assert.equal(openStatus('24/7', at(3, 3)), 'open');
  assert.equal(openStatus('Mo-Su 11:00-20:00; Tu off', at(1, 12)), 'closed', 'あとの決まりが勝つ');
  assert.equal(openStatus('11:00-14:00', at(5, 13)), 'open', '曜日なしは毎日');
  assert.equal(openStatus('Mo-Fr 11:00～22:00', at(2, 21)), 'open', '全角の～も読む');
  assert.equal(openStatus('Mo,We-Su 11:00-15:00', at(1, 12)), 'closed', '書かれていない曜日は休み');
  for (const t of ['', 'PH off', 'Jan-Mar Mo 10:00-12:00', '11:30+; Mo off', 'Mo-Fr', 'sunrise-sunset', 'Su[1,3] off']) assert.equal(openStatus(t, at(0, 12)), 'unknown', t);
  assert.ok(parseOpeningHours('Mo-Sa 11:00-15:00'));
});
await test('営業時間（1.0.4）：「,」でつないだ足し算の決まり・日本語の表示', () => {
  const at = (dow, h, m = 0) => new Date(2026, 10, 30 + dow, h, m); // 2026-11-30 は月曜
  const t = 'Mo-Sa 11:30-14:30, Mo-Sa 18:00-21:00';
  assert.equal(openStatus(t, at(0, 12)), 'open');
  assert.equal(openStatus(t, at(0, 19)), 'open', '「,」のあとの決まりは前の決まりに足す');
  assert.equal(openStatus(t, at(0, 16)), 'closed');
  assert.equal(openStatus(t, at(6, 12)), 'closed', '日曜は書かれていない');
  assert.equal(openStatus('Mo-Fr 11:00-14:00, Sa 11:00-15:00', at(5, 14, 30)), 'open');
  assert.equal(openStatus('Mo,We-Sa 11:00-14:00,17:00-21:00', at(2, 18)), 'open', '曜日の並び・時刻の並びの「,」はこれまでどおり');
  assert.equal(formatHoursJa('Mo-Su 11:00-22:30'), '月〜日 11:00〜22:30');
  assert.equal(formatHoursJa('Mo,We-Sa 11:00-14:00,17:00-21:00'), '月・水〜土 11:00〜14:00、17:00〜21:00／火・日 定休');
  assert.equal(formatHoursJa(t), '月〜土 11:30〜14:30、18:00〜21:00／日 定休');
  assert.equal(formatHoursJa('Mo-Fr 11:00-15:00; Sa,Su 11:00-21:00; Tu off'), '月・水〜金 11:00〜15:00／土・日 11:00〜21:00／火 定休');
  assert.equal(formatHoursJa('Mo-Sa 18:00-02:00'), '月〜土 18:00〜翌2:00／日 定休');
  assert.equal(formatHoursJa('24/7'), '月〜日 24時間');
  assert.equal(formatHoursJa('PH off'), null, '読めない書き方は null（OSM の文字をそのまま出す）');
  assert.equal(todayHoursJa(t, at(0, 9)), '今日 11:30〜14:30、18:00〜21:00');
  assert.equal(todayHoursJa(t, at(6, 9)), '今日 定休');
  // QA7 低1：定休日は「本日定休」の1つだけにするための判定
  assert.equal(closedAllDay('11:00-22:00; Su off', at(6, 12)), true, '日曜は定休');
  assert.equal(closedAllDay('11:00-22:00; Su off', at(0, 9)), false, '月曜の開店前は定休ではない（準備中）');
  assert.equal(closedAllDay('Mo-Sa 18:00-02:00', at(6, 1)), false, '日曜1時は土曜の深夜営業の続き（営業中）');
  assert.equal(closedAllDay('Mo-Sa 18:00-02:00', at(6, 12)), true);
  assert.equal(closedAllDay('PH off', at(6, 12)), false, '読めない書き方は定休にしない');
});
await test('画面のコードに決まった見た目の style="" を書かない（ジャンル色など値で変わるものだけ）', () => {
  const files = ['src/index.html', ...fs.readdirSync(path.join(ROOT, 'src/js')).filter(f => f.endsWith('.js')).map(f => `src/js/${f}`), ...fs.readdirSync(path.join(ROOT, 'src/js/pages')).filter(f => f.endsWith('.js') && !f.startsWith('._')).map(f => `src/js/pages/${f}`), ...fs.readdirSync(path.join(ROOT, 'src/js/screens')).filter(f => f.endsWith('.js') && !f.startsWith('._')).map(f => `src/js/screens/${f}`)];
  const bad = [];
  for (const f of files) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/style="([^"]*)"/g)) if (!m[1].includes('${')) bad.push(`${f}: ${m[0]}`);
  assert.deepEqual(bad, []);
});
await test('pages.js は画面ごとのファイルに分けた（pages/）', () => {
  for (const f of ['core', 'shop', 'record', 'settings']) assert.ok(fs.existsSync(path.join(ROOT, `src/js/pages/${f}.js`)), f);
  assert.ok(fs.readFileSync(path.join(ROOT, 'src/js/pages.js'), 'utf8').split('\n').length < 20);
});
await test('1.0.5：データの置き場所の URL・Web の戻る・._ ファイルの掃除', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  assert.match(read('src/js/pages/settings.js'), /https:\/\/github\.com\/llciris0329-blip\/ramen-junreicho\/blob\/main\/src\/data\/shops\.json/);
  assert.match(read('src/js/app.js'), /addEventListener\('popstate'/);
  assert.match(read('.gitignore'), /^\._\*$/m);
  assert.match(read('tools/app/build-web.mjs'), /removeDotUnderscore\(src\)/);
  assert.ok(!/esc\(text\)/.test(read('src/js/pages/shop.js')), '読めない営業時間の原文は出さない');
});
await test('1.0.6：地図は基本明るい（設定でオンのときだけ dark）・未判定の案内をやめた', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const map = read('src/js/map.js');
  assert.ok(!/prefers-color-scheme/.test(map), '地図は端末の明暗で選ばない');
  assert.match(map, /localStorage\.getItem\('rj\.mapDark'\) === 'yes'/, '初期はオフ（明示的に yes のときだけ暗い）');
  assert.match(read('src/js/pages/settings.js'), /sw\('mapDark', mapDarkOn\(\), '地図を暗くする'/);
  const css = read('src/css/style.css');
  assert.match(css, /html\.map-dark \.map-credit/, '出典の帯は地図の明暗に合わせる');
  assert.ok(!/prefers-color-scheme: dark\) \{ \.map-credit/.test(css));
  for (const f of ['src/js/app.js', 'src/index.html']) assert.ok(!/data-hint|data-toggle-unknown|未判定の店も/.test(read(f)), f);
});
await test('リワード：24時間広告なし（最後まで見たときだけ・延長は足し算しない）', () => {
  const now = Date.UTC(2026, 10, 30, 3, 0);
  const until = rw.grantAdFree(now);
  assert.equal(until - now, 24 * 3600 * 1000);
  assert.ok(rw.isAdFree(until, now + 23 * 3600 * 1000));
  assert.ok(!rw.isAdFree(until, until), 'ちょうど24時間で終わる');
  assert.ok(!rw.isAdFree(now + 48 * 3600 * 1000, now), '24時間より長い期限（書き換えなど）は認めない');
  assert.ok(!rw.isAdFree(NaN, now) && !rw.isAdFree(0, now));
  assert.equal(rw.adFreeLeftText(until, now + 45 * 60 * 1000), '残り 23時間15分');
  assert.equal(rw.adFreeLeftText(until, until - 60000), '残り 1分');
  assert.equal(bannerWanted({ screen: 'list', adFree: true }), false, '広告なしの間はバナーを出さない');
  assert.equal(bannerWanted({ screen: 'list', adFree: false }), true);
  const rec = fs.readFileSync(path.join(ROOT, 'src/js/pages/record.js'), 'utf8');
  assert.match(rec, /if \(ctx\.adFreeNow\(\)\) return;/, '広告なしの間は全画面広告も出さない');
});
await test('リワード：おみくじは1日1回無料・引き直しは広告1回・用意できないときは1日1回だけ無料', () => {
  const d = '2026-11-30';
  let st = null;
  assert.equal(rw.omikujiChance(st, d), 'free');
  st = rw.useOmikuji(st, d);
  assert.equal(rw.omikujiChance(st, d), 'none', '2回目は広告を見てから');
  assert.equal(rw.useOmikuji(st, d), null);
  st = rw.rewardOmikuji(st, d);
  assert.equal(rw.omikujiChance(st, d), 'credit');
  st = rw.useOmikuji(st, d);
  assert.equal(rw.omikujiChance(st, d), 'none', '広告1回で引き直し1回');
  const fb = rw.fallbackOmikuji(st, d);
  assert.equal(rw.omikujiChance(fb, d), 'credit', '広告を用意できないときは無料で1回');
  assert.equal(rw.fallbackOmikuji(rw.useOmikuji(fb, d), d), null, '無料の引き直しは1日1回だけ');
  assert.equal(rw.omikujiChance(st, '2026-12-01'), 'free', '日が変われば無料に戻る');
});
await test('リワード：おみくじの店（まだ行っていない・非表示と名前なしを除く・ジャンルの絞り込みを守る・近い店から）', () => {
  const shop = (id, km, extra = {}) => ({ id, km, genre: 'shoyu', genres: ['shoyu'], ...extra });
  const shops = [shop('a', 0.5), shop('b', 1, { genre: 'miso', genres: ['miso'] }), shop('c', 0.2, { hidden: true }), shop('d', 0.3, { noname: true }), shop('e', 0.4), shop('far', 50)];
  const pick = (opt = {}) => rw.pickOmikuji(shops, { distance: s => s.km, rand: () => 0, ...opt });
  for (let i = 0; i < 20; i++) { const p = rw.pickOmikuji(shops, { distance: s => s.km, visits: { e: 1 } }); assert.ok(!['c', 'd', 'e'].includes(p.id), p.id); }
  assert.equal(pick({ genres: ['miso'] }).id, 'b', 'ジャンルの絞り込みを守る');
  assert.equal(pick({ visits: { a: 1, b: 1, e: 1, far: 1 } }), null, '候補が無ければ null');
  assert.equal(pick({ exclude: 'e' }).id, 'a', '引き直しでは前の店を避ける');
  assert.equal(pick().id, 'e', '近い順');
});
await test('きせかえ（1.0.9）：6カテゴリ約30種・広告1回で30日・使用中は30日のばす・期限で元に戻る・古い6種はずっと', () => {
  const D = 24 * 3600 * 1000, now = Date.UTC(2026, 11, 1);
  assert.ok(rw.SKINS.filter(k => k.key !== 'default').length >= 28 && rw.SKINS.length <= 36, `${rw.SKINS.length}種類`);
  for (const c of rw.SKIN_CATEGORIES) assert.ok(rw.skinsOf(c.key).length >= 4, c.key);
  let st = rw.normalizeSkins(null);
  assert.equal(rw.effectiveSkins(st, now).theme, 'default');
  assert.equal(rw.selectSkin(st, 'theme', 'theme-ai', now).selected.theme, undefined, '使えないものは選べない');
  st = rw.grantSkin(st, 'theme-ai', now);
  assert.equal(rw.effectiveSkins(st, now).theme, 'theme-ai', '見たらすぐ使う');
  assert.equal(rw.skinDaysLeft(st, 'theme-ai', now), 30);
  st = rw.grantSkin(st, 'theme-ai', now + 10 * D);
  assert.equal(rw.skinDaysLeft(st, 'theme-ai', now + 10 * D), 50, '使っている間に見ると、残り20日＋30日');
  st = rw.grantSkin(st, 'pin-fuda', now);
  const eff = rw.effectiveSkins(st, now);
  assert.ok(eff.theme === 'theme-ai' && eff.pin === 'pin-fuda', 'カテゴリごとに1つずつ同時に使える');
  assert.equal(rw.effectiveSkins(st, now + 61 * D).theme, 'default', '期限が切れたら元に戻る');
  assert.equal(rw.effectiveSkins(st, now + 61 * D).pin, 'default');
  // 古い形（1.0.6〜1.0.8：番付6種を「ずっと」）
  const old = rw.normalizeSkins({ unlocked: ['kin', 'zzz'], selected: 'kin' });
  assert.deepEqual(old.owned, { kin: { perm: true } });
  assert.equal(rw.effectiveSkins(old, now + 9999 * D).rank, 'kin', '開けていた人はずっと使える');
  assert.equal(rw.skinDaysLeft(old, 'kin', now), Infinity);
  assert.equal(rw.skinDaysLeft(rw.grantSkin(old, 'kin', now), 'kin', now), Infinity, 'ずっと使えるものはそのまま');
  assert.equal(rw.skinDaysLeft(rw.grantSkin(rw.normalizeSkins(null), 'ai', now), 'ai', now), 30, '新しく開ける番付は30日');
  // 書き換えた状態は認めない
  const bad = rw.normalizeSkins({ v: 2, owned: { 'theme-ai': { perm: true }, nope: { until: now + D }, 'pin-hata': { until: 'x' } }, selected: { theme: 'pin-fuda', rank: 'kin' } });
  assert.deepEqual(bad.owned, {}, '新しいものの「ずっと」・知らないもの・おかしな期限は外す');
  assert.deepEqual(bad.selected, { rank: 'kin' }, 'カテゴリの違うものは選べない');
  assert.equal(rw.effectiveSkins(bad, now).rank, 'default', '使えないものは元の見た目');
  // 称号：称号のカテゴリを選べばそれ、なければ番付の称号
  assert.equal(rw.skinTitle({ title: 'default', rank: 'kin' }), '黄金の箸');
  assert.equal(rw.skinTitle({ title: 'title-yatai', rank: 'kin' }), '屋台の灯');
  assert.equal(rw.skinTitle({ title: 'default', rank: 'default' }), '');
});
await test('きせかえ（全種）：文字のコントラスト4.5以上（番付カード・アプリの色テーマのライト/ダーク・おみくじの札）', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/css/style.css'), 'utf8');
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const mix = (h, to, a) => `#${[1, 3, 5].map(i => Math.round(to * a + parseInt(h.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('')}`;
  // 番付のカード
  const cards = [...css.matchAll(/\.rank-card(?:\.skin-(\w+))? \{[^}]*linear-gradient\(135deg, (#[0-9A-Fa-f]{6}), (#[0-9A-Fa-f]{6})\)/g)];
  for (const s of rw.skinsOf('rank')) assert.ok(cards.some(m => m[1] === s.key), `${s.key} の色が CSS にある`);
  for (const [, key = 'default', c1, c2] of cards) for (const c of [c1, c2]) {
    assert.ok(ratio('#FFFFFF', c) >= 4.5, `${key} ${c}`);
    assert.ok(ratio(mix(c, 255, 0.9), c) >= 4.5, `${key} ${c}：薄めの文字`);
    assert.ok(ratio('#FFFFFF', mix(c, 0, 0.22)) >= 4.5, `${key} ${c}：称号の札`);
  }
  // アプリの色テーマ：白い文字（上の帯・ボタン）と、地の上の色の文字
  const BG = { light: ['#FFFBF5', '#FFFFFF', '#F6F0E8'], dark: ['#1A1412', '#241B18', '#2E2420'] };
  const darkPart = css.slice(css.indexOf('@media (prefers-color-scheme: dark) {\n  html.theme-'));
  for (const t of rw.skinsOf('theme')) for (const [mode, text] of [['light', css], ['dark', darkPart]]) {
    const m = new RegExp(`html\\.${t.key} \\{ --brand: (#\\w+); --brand-strong: (#\\w+); --brand-tint: (#\\w+); --brand-text: (#\\w+); --appbar: (#\\w+); \\}`).exec(text);
    assert.ok(m, `${t.key}（${mode}）の色が CSS にある`);
    const [, brand, strong, tint, txt, appbar] = m;
    for (const c of [brand, strong, appbar]) assert.ok(ratio('#FFFFFF', c) >= 4.5, `${t.key}（${mode}）白い文字と ${c}：${ratio('#FFFFFF', c).toFixed(2)}`);
    for (const bg of [...BG[mode], tint]) assert.ok(ratio(txt, bg) >= 4.5, `${t.key}（${mode}）文字 ${txt} と地 ${bg}：${ratio(txt, bg).toFixed(2)}`);
  }
  // おみくじの絵柄：札の文字（--brand-strong）と札の地。どのテーマでも読める
  const strongs = ['#8E2A23', ...[...css.matchAll(/--brand-strong: (#\w{6});/g)].map(m => m[1])];
  for (const c of strongs) assert.ok(ratio(c, '#FFF8EC') >= 4.5, `おみくじの札 ${c}`);
  for (const s of rw.skinsOf('omikuji')) assert.match(css, new RegExp(`\\.omikuji-art\\.${s.key} \\.box`), s.key);
  for (const s of rw.skinsOf('frame')) assert.match(css, new RegExp(`html\\.${s.key} \\.rec-photo`), s.key);
  const map = fs.readFileSync(path.join(ROOT, 'src/js/map.js'), 'utf8');
  for (const s of rw.skinsOf('pin')) assert.ok(map.includes(`'${s.key}':`), `ピンの形 ${s.key}`);
});
await test('1.0.8：ダイアログを開いたらお知らせを消す・リワードの読み込み中の表示と二重起動の防止', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const ui = read('src/js/ui.js');
  assert.match(ui, /return new Promise\(resolve => \{\n\s*hideToast\(\);/, 'ダイアログ・シートを開いたらお知らせを消す');
  assert.match(ui, /classList\.toggle\('under-dialog', dialogStack\.length > 0\)/, 'ダイアログ中のお知らせは幕の下');
  assert.match(read('src/css/style.css'), /#toast\.under-dialog \{ z-index: 55; \}/);
  const rw2 = read('src/js/reward-ui.js');
  assert.match(rw2, /広告を読み込んでいます…/);
  assert.match(rw2, /x\.disabled = true/, '読み込み中はボタンを押せない');
  assert.match(rw2, /canClose: \(\) => !loading/, '読み込み中は閉じさせない');
  assert.match(rw2, /if \(running\) return 'busy';/, '実行中は新しく始めない');
  const n = read('src/js/native.js');
  assert.match(n, /export const showInterstitial = \(canShow = \(\) => true, onShowing = \(\) => \{\}\) => withFullScreenLock\('skipped'/);
  assert.match(n, /export const showRewarded = \(\) => withFullScreenLock\('busy'/, '全画面広告とリワードは共通の鍵');
  assert.match(read('src/js/screens/omikuji.js'), /if \(r !== 'rewarded' && r !== 'unavailable'\) return;/, 'ほかの広告の途中なら、無料の引き直しも使わない');
});
await test('1.0.14（QA 16回目）→ 1.0.17：位置を変えるときは隠してから・バナーの位置の文言', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const n = read('src/js/native.js');
  assert.match(n, /if \(ads\.created && ads\.placed !== key\) \{\n\s*if \(ads\.shown\) \{ await AdMob\.hideBanner\(\); ads\.shown = false; \}/, '位置を変える前に隠す');
  // 1.0.17：バナーは画面の上。「下のバナー」「タブのすぐ上」の言葉を残さない
  for (const f of ['src/js/reward-ui.js', 'src/js/ads-policy.js', 'src/js/ui.js', 'src/js/app.js', 'src/js/native.js', 'src/index.html', 'src/css/style.css']) assert.ok(!/下のバナー|下部バナー|タブのすぐ上/.test(read(f)), f);
  assert.match(read('src/js/reward-ui.js'), /画面の上のバナー/);
});
await test('1.0.17（オーナーの指示）：全画面でバナーは最上部（ステータスバーのすぐ下・上の帯の上）・すき間 12・おみくじにも', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const n = read('src/js/native.js'), app = read('src/js/app.js'), css = read('src/css/style.css');
  assert.match(n, /const BANNER_POS = \{ position: 'TOP_CENTER', margin: 0 \};/, 'TOP_CENTER・margin 0');
  assert.ok(!/BOTTOM_CENTER/.test(n), '下には置かない');
  assert.equal((n.match(/position: BANNER_POS\.position, margin: BANNER_POS\.margin/g) || []).length, 2);
  assert.match(n, /export const AD_GAP = 12;/);
  assert.match(n, /setProperty\('--ad-head', `\$\{ads\.reserveOn \? h \+ AD_GAP : 0\}px`\)/, '上の帯の上に「バナー＋すき間 12」をあける');
  assert.match(n, /setProperty\('--ad-h', `\$\{ads\.reserveOn \? h : 0\}px`\)/);
  assert.ok(!/--ad-bottom|--ad-top|--ad-map/.test(n + app + css), '下・地図の中のバナーの場所は使わない');
  // CSS：上から ステータスバー → バナーの場所（--ad-here）→ 上の帯 → 中身。下のタブは普通の位置
  assert.match(css, /--ad-here: var\(--ad-head\);/);
  assert.match(css, /\.appbar, \.page-bar \{\n\s*position: fixed; top: 0; left: 0; right: 0; z-index: 20;\n\s*height: calc\(var\(--header-h\) \+ var\(--sat\) \+ var\(--ad-here\)\); padding: calc\(var\(--sat\) \+ var\(--ad-here\)\) 4px 0 16px;/);
  assert.match(css, /\.appbar::before, \.page-bar::before \{[^}]*top: var\(--sat\); height: var\(--ad-here\);[^}]*pointer-events: none;/, 'バナーの場所は押しても何も起きない');
  assert.match(css, /main \{ position: fixed; top: calc\(var\(--header-h\) \+ var\(--sat\) \+ var\(--ad-here\)\); bottom: calc\(var\(--tab-h\) \+ var\(--sab\)\);/);
  assert.match(css, /\.page-scroll \{ position: absolute; left: 0; right: 0; bottom: 0; top: calc\(var\(--header-h\) \+ var\(--sat\) \+ var\(--ad-here\)\);/);
  assert.match(css, /\.page:not\(\[data-page="shop"\]\) \{ --ad-here: 0px; \}/, 'バナーを出さないページはあけない（店の詳細だけあける）');
  assert.match(css, /\.fab \{[^}]*bottom: calc\(var\(--tab-h\) \+ var\(--sab\) \+ 16px\);/);
  assert.match(css, /#toast \{[^}]*bottom: calc\(var\(--tab-h\) \+ var\(--sab\) \+ 12px\);/);
  assert.match(css, /#toast\.at-top \{ top: calc\(var\(--header-h\) \+ var\(--sat\) \+ var\(--ad-here\) \+ 12px\);/, '上に出すお知らせは上の帯の下（バナーに重ねない）');
  // 押しても閉じない範囲：ステータスバーの下の端（--sat）からバナーの高さ。上下に 16px
  assert.match(n, /const top = statusBarHeight\(\) \+ BANNER_POS\.margin;\n\s*return \{ top: top - GAP, bottom: top \+ ads\.height \+ GAP \};/);
  assert.match(n, /height:var\(--sat\)/, 'ステータスバーの高さは CSS の --sat で測る（プラグインが足す値と同じ元）');
  // 全画面の広告の間はバナーを隠し、閉じてから1秒は出さない
  assert.match(n, /const want = ads\.want && !ads\.fullScreen;/);
  assert.match(n, /const wait = Math\.max\(showGate\(\), ads\.fullScreenEndAt \+ 1000 - Date\.now\(\), iw\.wait\);/);
  assert.match(n, /\.then\(\(\) => fullScreenCoverStart\(\)\)\n\s*\.then\(\(\) => AdMob\.showRewardVideoAd\(\)\)/, 'リワード広告の前に隠す');
  assert.match(n, /fullScreenCoverStart\(\)\.then\(\(\) => AdMob\.showInterstitial\(\)\)/, '全画面広告の前に隠す');
  assert.equal((n.match(/finished = true; fullScreenCoverEnd\(\);/g) || []).length, 2, '閉じたら戻す');
  // 前提の確かめ（spec 23章）：AdMob は TOP のとき margin に「枠に届いた systemBars|displayCutout の top」を足す。
  // その値は Capacitor の SystemBars が子に渡す newInsets の top で、CSS の --safe-area-inset-top も同じ newInsets から作る
  const ad = read('node_modules/@capacitor-community/admob/android/src/main/java/com/getcapacitor/community/admob/banner/BannerExecutor.java');
  assert.match(ad, /Insets safeArea = compat\.getInsets\(WindowInsetsCompat\.Type\.systemBars\(\) \| WindowInsetsCompat\.Type\.displayCutout\(\)\);/, 'AdMob が読む inset の種類が変わったら、確かめ直す');
  assert.match(ad, /mAdViewLayoutParams\.setMargins\(margins\[0\], margins\[1\] \+ safeArea\.top, margins\[2\], margins\[3\]\);/, 'AdMob が上に足す高さの作りが変わったら、確かめ直す');
  assert.match(ad, /case "TOP_CENTER":\n\s*mAdViewLayoutParams\.gravity = Gravity\.TOP;/);
  const sb = read('node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/plugin/SystemBars.java');
  assert.equal((sb.match(/injectSafeAreaCSS\(newInsets\);\s*return newInsets;/g) || []).length, 2, 'SystemBars の作りが変わったら、バナーの位置の前提を確かめ直す');
  assert.match(sb, /Insets\.of\(\n\s*systemBarsInsets\.left,\n\s*systemBarsInsets\.top,/, '新しい WebView：子にも CSS にも、そのままの top を渡す');
  assert.match(sb, /v\.setPadding\(\n\s*systemBarsInsets\.left,\n\s*systemBarsInsets\.top,/, '古い WebView：decor に上の余白を付け、子・CSS は 0');
  assert.match(sb, /document\.documentElement\.style\.setProperty\("--safe-area-inset-top", "%dpx"\);/);
  assert.match(css, /--sat: var\(--safe-area-inset-top, env\(safe-area-inset-top, 0px\)\);/);
  // 「広告を24時間消す」は上の帯の下（リスト・記録一覧・図鑑の上の端）。バナーとの間に、すき間 12＋上の帯
  const html = read('src/index.html');
  assert.equal((html.match(/class="adfree-row"/g) || []).length, 3);
});
await test('バナー：前のずれの時刻が残っても、次のずれで待たずに出さない（QA 21回目 低-3）', () => {
  const g = createInsetGate();
  const t0 = 200000;
  g.note(24, t0 - 60000);
  g.wait(0, 24, t0); // 1回目のずれ（ここでバナーが要らなくなり、wait は呼ばれなくなる）
  g.note(24, t0 + 2000); // ステータスバーが戻る
  g.note(0, t0 + 2000 + SAT_FALLBACK_MS + 5000); // 次の広告を閉じた直後：また 0
  const r = g.wait(0, 24, t0 + 2000 + SAT_FALLBACK_MS + 5000 + SAT_SETTLE_MS);
  assert.equal(r.adopt, false, '新しいずれは、そこから数え直す');
  assert.ok(r.wait > 0);
});
await test('1.0.17（審査8回目 必ず1・QA 20回目 低-1）：全画面の広告を閉じたあと、--sat がバナーを置いたときの値に戻ってから1秒たつまで出さない', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  // 決まり（ads-policy.js）：閉じた直後 --sat が 0 → 1.34 秒後に 24 に戻る（QA 20回目のリワード広告）
  const g = createInsetGate();
  const t0 = 100000;
  g.note(24, t0 - 60000); // 起動時から 24
  assert.deepEqual(g.wait(24, 24, t0 - 30000), { wait: 0, adopt: false }, 'ずれていなければ待たない（起動時にも待たない）');
  // 閉じた直後：0（置いたときは 24）→ 待つ
  let r = g.wait(0, 24, t0);
  assert.equal(r.adopt, false); assert.ok(r.wait >= SAT_POLL_MS, 'ずれている間は確かめ直す');
  r = g.wait(0, 24, t0 + 1000);
  assert.ok(r.wait > 0, '閉じてから1秒たっても、ずれていれば出さない');
  // 1.34 秒で戻る → そこから1秒は待つ
  r = g.wait(24, 24, t0 + 1340);
  assert.equal(r.wait, SAT_SETTLE_MS, '戻った直後は、中身が動いたばかりなので1秒待つ');
  r = g.wait(24, 24, t0 + 1340 + 600);
  assert.equal(r.wait, 400);
  assert.deepEqual(g.wait(24, 24, t0 + 2340), { wait: 0, adopt: false }, '戻って1秒たったら出してよい');
  // 3 秒かかる端末（エミュレーターで測った最長）でも、戻るまでは出さない
  const g2 = createInsetGate();
  g2.note(24, 0);
  for (let t = 1000; t < 3000; t += 200) assert.ok(g2.wait(0, 24, t).wait > 0, `${t}ms：まだずれている`);
  assert.equal(g2.wait(24, 24, 3000).wait, SAT_SETTLE_MS);
  // 戻らない（その端末では本当に 0 のまま）：SAT_FALLBACK_MS たったら、いまの値を基準にして出す（それまでは出さない）
  const g3 = createInsetGate();
  g3.note(24, 0);
  g3.wait(0, 24, 1000); // 1000ms で 0 になったのを知る
  assert.ok(g3.wait(0, 24, 1000 + SAT_FALLBACK_MS - 1).wait > 0, 'まだ待つ');
  assert.deepEqual(g3.wait(0, 24, 1000 + SAT_FALLBACK_MS), { wait: 0, adopt: true }, '戻らなければ、いまの値を基準にする');
  assert.deepEqual(g3.wait(0, 24, 1000 + SAT_FALLBACK_MS + 500), { wait: 0, adopt: true }, 'ほかの決まり（指）で待たされても、続けて基準を替えられる');
  assert.deepEqual(g3.wait(0, 0, 1000 + SAT_FALLBACK_MS + 600), { wait: 0, adopt: false }, '基準を替えたあとは、ずれていない');
  // 揺れ続けるときは、待ちきっても値が落ち着いてから1秒たつまで出さない
  const g4 = createInsetGate();
  g4.note(24, 0);
  g4.wait(0, 24, 100);
  g4.wait(10, 24, SAT_FALLBACK_MS + 50);
  assert.ok(g4.wait(10, 24, SAT_FALLBACK_MS + 500).wait > 0, '変わって1秒たつまでは出さない');
  assert.equal(g4.wait(10, 24, SAT_FALLBACK_MS + 1050).adopt, true);
  assert.equal(g.matches(23.6, 24), true, '1px 未満の差は同じとみなす（CSS は整数に切り捨て）');
  assert.ok(SAT_FALLBACK_MS >= 13000, 'エミュレーターで測った最長（QA 22回目 12.9 秒）より長く待つ');
  // native.js：つなぎ方
  const n = read('src/js/native.js');
  assert.match(n, /import \{ createInsetGate \} from '\.\/ads-policy\.js';/);
  assert.match(n, /satWatcher = new ResizeObserver\(\(\) => \{ noteSat\(\); syncBanner\(\); \}\);/, '--sat が変わったら確かめ直す');
  assert.match(n, /if \(want && ads\.shown && !insetGate\.matches\(noteSat\(\), ads\.placedSat\)\) \{ tr\('hide（ずれた）'\); await AdMob\.hideBanner\(\); ads\.shown = false; \}/, '出している間にずれたら、すぐ隠す');
  assert.equal((n.match(/ads\.placedSat = noteSat\(\);/g) || []).length, 3, 'バナーを置いたとき（2か所）と、基準を替えたときに --sat を残す');
  assert.ok(n.indexOf('if (adopt) ads.placedSat = noteSat();') < n.indexOf('await AdMob.resumeBanner()'));
  assert.match(n, /ads\.ready = true;\n\s*watchStatusBar\(\);/);
  // 前提：プラグインのバナーの枠は、inset が届くたびに上の margin を付け直す（基準を替えて出したときに位置がそろう理由）
  const ad = read('node_modules/@capacitor-community/admob/android/src/main/java/com/getcapacitor/community/admob/banner/BannerExecutor.java');
  assert.match(ad, /mAdViewLayout\.setOnApplyWindowInsetsListener\(\(v, insets\) -> \{/, 'バナーの枠が inset を受け取り直す作りが変わったら、確かめ直す');
});
await test('1.0.17（QA 20回目 低-2）：スクロールの開始（pointercancel）は「指が離れた」と数えない', () => {
  // QA の記録：pointerdown 0ms → pointercancel 309ms → （指は触れたまま）→ touchend 4,001ms
  const t = createTouchTracker();
  t.note('pointerdown', { pointerId: 1 }, 0);
  t.note('touchstart', { touches: 1 }, 5);
  t.note('pointercancel', { pointerId: 1 }, 309);
  assert.equal(t.wait(1311), 250, '1,311ms：指はまだ触れているので出さない（以前はここで出ていた）');
  t.note('touchmove', { touches: 1 }, 3000);
  assert.equal(t.wait(3900), 250);
  t.note('touchend', { touches: 0 }, 4001);
  assert.equal(t.wait(4500), 501, '指が離れてから1秒は待つ');
  assert.equal(t.wait(5001), 0);
  // ふつうのタップ
  const u = createTouchTracker();
  u.note('pointerdown', { pointerId: 7 }, 0); u.note('touchstart', { touches: 1 }, 1);
  u.note('pointerup', { pointerId: 7 }, 80);
  assert.equal(u.wait(500), BANNER_SHOW_DELAY_MS - 420, 'pointerup で離れたと数える');
  u.note('touchend', { touches: 0 }, 82);
  assert.equal(u.wait(1082), 0);
  // 2本の指：1本離しても、まだ触れている
  const m = createTouchTracker();
  m.note('pointerdown', { pointerId: 1 }, 0); m.note('pointerdown', { pointerId: 2 }, 10);
  m.note('pointerup', { pointerId: 1 }, 100);
  assert.equal(m.wait(5000), 250, '残りの指があるうちは出さない');
  m.note('pointerup', { pointerId: 2 }, 200);
  assert.equal(m.wait(1200), 0);
  // touchend が届かないまま（触った部品が消えたなど）：pointercancel のあと TOUCH_STALE_MS 何も来なければ離れたと数える
  const s = createTouchTracker();
  s.note('pointerdown', { pointerId: 3 }, 0); s.note('pointercancel', { pointerId: 3 }, 300);
  assert.equal(s.wait(300 + TOUCH_STALE_MS - 1), 250);
  assert.equal(s.wait(300 + TOUCH_STALE_MS), 0, 'バナーが出ないままにならない');
  // 指を置いたまま止めている（pointerdown だけ）は、長くても出さない
  const h = createTouchTracker();
  h.note('pointerdown', { pointerId: 4 }, 0);
  assert.equal(h.wait(60000), 250);
  // touchcancel（着信など）も、残りの指が 0 本なら離れたと数える
  const c = createTouchTracker();
  c.note('pointerdown', { pointerId: 5 }, 0); c.note('pointercancel', { pointerId: 5 }, 50); c.note('touchcancel', { touches: 0 }, 60);
  assert.equal(c.wait(1060), 0);
  const app = fs.readFileSync(path.join(ROOT, 'src/js/app.js'), 'utf8');
  assert.match(app, /for \(const ev of \['pointerdown', 'pointerup', 'pointercancel'\]\)/);
  assert.match(app, /for \(const ev of \['touchstart', 'touchmove', 'touchend', 'touchcancel'\]\) \{\n\s*window\.addEventListener\(ev, e => touch\.note\(ev, \{ touches: e\.touches \? e\.touches\.length : 0 \}\), \{ capture: true, passive: true \}\);/);
  assert.ok(!/\['pointercancel', false\]/.test(app), '以前の「pointercancel＝離れた」に戻さない');
});
await test('1.0.11（QA 13回目）：バナーを出し直すのは指の操作から1秒後・幕のバナーの場所は押しても閉じない・広告なしが切れてもその場で出さない', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const n = read('src/js/native.js'), app = read('src/js/app.js'), ui = read('src/js/ui.js');
  assert.match(n, /if \(want && !ads\.shown\) \{\n\s*const iw = insetGate\.wait\(noteSat\(\), ads\.placedSat\);\n\s*const wait = Math\.max\(showGate\(\), /, '出す前に必ず共通の決まりを通す');
  assert.equal((n.match(/AdMob\.resumeBanner\(\)|AdMob\.showBanner\(/g) || []).length, 3, 'バナーを出す呼び出しは syncBanner の中だけ');
  assert.ok(n.indexOf('const wait = Math.max(showGate()') < n.indexOf('await AdMob.resumeBanner()'), '決まりを通してから出す');
  assert.match(read('src/js/ads-policy.js'), /export const BANNER_SHOW_DELAY_MS = 1000;/);
  assert.match(read('src/js/ads-policy.js'), /if \(t\.down\) return 250;/, '指が触れている間は出さない');
  assert.match(app, /export const bannerShowWait = \(now = Date\.now\(\)\) => touch\.wait\(now\);/);
  assert.match(ui, /if \(e\.target === back && backdropGuard\(e\.clientY\)\) return;/, 'バナーの場所の幕は押しても何も起きない');
  assert.match(app, /adFreeView = adFreeNow\(\);/, 'タブを替えたときに広告なしを決め直す');
  assert.match(app, /if \(adFreeNow\(\)\) adFreeView = true;/, '広告なしを始めたら、すぐ隠す（切れたときだけ次のタブまで待つ）');
});
await test('1.0.10（QA 12回目）：地図のバナーの場所はあけたまま・きせかえの残りは合計を超えない・都道府県のタイルの文字', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const n = read('src/js/native.js');
  // 1.0.12：バナーを出す画面すべてで、場所は常にあけたまま（隠している・待っている・読み込む前も）。1.0.17 からは画面の上（上の 1.0.17 のテスト）
  assert.ok(!/reg\('Insets'\)/.test(n) && !fs.existsSync(path.join(ROOT, 'android/app/src/main/java/io/github/fullmoonsatoshisudo/ramenjunreicho/InsetsPlugin.java')), '1.0.16 で消した補正は戻さない');
  assert.match(read('src/js/app.js'), /native\.setBannerReserve\(!adFreeView && !native\.adsUnavailable\(\)\)/, 'あけるかはタブを替えたとき・起動時にだけ決める');
  assert.equal((read('src/js/app.js').match(/setBannerReserve\(/g) || []).length, 1, 'ほかの所では決め直さない');
  assert.ok(!/MutationObserver\(updateBanner\)/.test(read('src/js/app.js')), '店カード・候補の出し入れでバナーを出し入れしない');
  assert.equal(bannerWanted({ screen: 'map' }), true, '店カードがあっても地図のバナーは出したまま（重ならない配置）');
  // きせかえの残り：端末の日付を戻しても、もらった分の合計を超えない
  const D = 24 * 3600 * 1000, t = Date.UTC(2026, 11, 1);
  let st = rw.grantSkin(null, 'theme-ai', t);
  assert.equal(rw.skinDaysLeft(st, 'theme-ai', t - 365 * D), 30, '1年戻しても あと30日まで');
  st = rw.grantSkin(st, 'theme-ai', t + 5 * D);
  assert.equal(rw.skinDaysLeft(st, 'theme-ai', t + 5 * D), 55);
  assert.equal(rw.skinDaysLeft(st, 'theme-ai', t - 365 * D), 60, '2回もらったら合計60日まで');
  assert.equal(rw.skinDaysLeft(rw.normalizeSkins({ v: 2, owned: { 'pin-hata': { until: t + 400 * D } }, selected: {} }), 'pin-hata', t), 30, '合計の無い古い形は30日まで');
  // 都道府県のタイル（行った所）の文字
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const css = read('src/css/style.css');
  const m = /\.pref-tile\.done \{ background: var\(--accent\); color: (#\w{6});/.exec(css);
  assert.ok(m && ratio(m[1], '#E8862A') >= 4.5, m && ratio(m[1], '#E8862A').toFixed(2));
  assert.match(read('src/js/reward-ui.js'), /\{ top: true \}/, 'きせかえのお知らせは上の帯の下（図鑑のカードに重ねない）');
});
await test('1.0.9：バッジの上限（杯数は65,700杯まで・店は10,000店まで）・まだの段は畳む・番付は変えない', () => {
  const keys = BADGES.map(b => b.key);
  for (const v of [500, 1000, 3000, 5000, 10000, 20000, 30000, 50000, 65700]) assert.ok(keys.includes(`cups${v}`), `cups${v}`);
  for (const v of [200, 300, 500, 1000, 2000, 3000, 5000, 10000]) assert.ok(keys.includes(`shops${v}`), `shops${v}`);
  assert.equal(BADGES.find(b => b.key === 'cups65700').label, '生涯三食らーめん');
  assert.equal(new Set(keys).size, keys.length, 'key は重ならない');
  const sum = { total: 120, shopCount: 60, genresDone: [], prefs: new Set(), maxSameShop: 0, allGenres: false };
  const d = badgesForDisplay(sum);
  const cups = d.shown.filter(b => b.group === 'cups');
  assert.deepEqual(cups.map(b => b.key), ['cups10', 'cups50', 'cups100', 'cups500'], '取ったもの＋次の1つ');
  assert.equal(cups[3].left, 'あと380杯');
  assert.equal(d.folded.cups.length, 8, 'その先は畳む');
  assert.equal(d.folded.cups[7].left, 'あと65,580杯', '大きい数は3桁ごとに区切る');
  assert.deepEqual(d.shown.filter(b => b.group === 'shops').map(b => b.key), ['shops10', 'shops50', 'shops100']);
  assert.equal(d.shown.length + Object.values(d.folded).flat().length, BADGES.length, '全部どこかに出る');
  assert.equal(RANKS[RANKS.length - 1].name, '横綱');
  assert.equal(rankFor(RANKS[RANKS.length - 1].min).rank.name, '横綱', '横綱の条件は変えない');
});
await test('1.0.9：おみくじは下のタブの5つ目・自作のくじ箱のアイコン（1.0.17 からバナーも出す）', () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const html = read('src/index.html');
  const tabs = [...html.matchAll(/<button type="button" data-tab="(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(tabs, ['map', 'list', 'records', 'zukan', 'omikuji']);
  assert.ok(!/omikuji-btn|fab-omikuji/.test(html + read('src/css/style.css')), '地図の上の丸いボタンはやめた');
  assert.match(read('src/assets/icons.svg'), /<symbol id="omikuji" viewBox="0 0 24 24">/);
  assert.match(read('src/css/style.css'), /grid-template-columns: repeat\(5, 1fr\)/);
  assert.equal(bannerWanted({ screen: 'omikuji' }), true, '1.0.17（オーナーの指示）：おみくじの画面にもバナー');
  assert.match(read('docs/design.md'), /おみくじ/, '広告のまとめの表に書く');
});
await test('お知らせ（トースト）は押せる部品に重ねない', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'src/js/ui.js'), 'utf8');
  assert.match(ui, /const TOAST_AVOID = '#shop-sheet, \.savebar, \.fab, \.bsheet';/);
  assert.match(ui, /placeToast\(el\);/);
});
await test('リワード：ごほうびは最後まで見たとき（onRewarded）だけ・用意できないときの知らせ', () => {
  const n = fs.readFileSync(path.join(ROOT, 'src/js/native.js'), 'utf8');
  assert.match(n, /'onRewardedVideoAdReward', \(\) => \{ rewarded = true; \}/);
  assert.match(n, /finish\(rewarded \? 'rewarded' : 'dismissed'\)/);
  const ui = fs.readFileSync(path.join(ROOT, 'src/js/reward-ui.js'), 'utf8');
  assert.match(ui, /openDialog\(\{\s*title,\s*html: `<p>\$\{esc\(message\)\}<\/p>/, '見る前に何がもらえるかを見せて、見るかを選んでもらう');
  assert.match(ui, /if \(r !== 'rewarded'\) return false;/);
  assert.match(ui + fs.readFileSync(path.join(ROOT, 'src/js/app.js'), 'utf8'), /今は広告を用意できません/);
});
await test('写真の撮影日時（EXIF）を読む', () => {
  // 最小の JPEG：SOI + APP1(Exif, TIFF II, IFD0 に ExifIFD へのポインタ、ExifIFD に DateTimeOriginal)
  const dt = '2026:11:28 12:34:56\0';
  const tiff = [];
  const u16 = v => [v & 255, v >> 8], u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24];
  tiff.push(0x49, 0x49, ...u16(42), ...u32(8));                       // 0：ヘッダ
  tiff.push(...u16(1), ...u16(0x8769), ...u16(4), ...u32(1), ...u32(26), ...u32(0)); // 8：IFD0（1件）→ ExifIFD は 26
  tiff.push(...u16(1), ...u16(0x9003), ...u16(2), ...u32(dt.length), ...u32(44), ...u32(0)); // 26：ExifIFD → 文字は 44
  for (const ch of dt) tiff.push(ch.charCodeAt(0));
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const bytes = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, ...[(app1.length + 2) >> 8, (app1.length + 2) & 255], ...app1, 0xFF, 0xD9]);
  assert.deepEqual(readExifDateTime(bytes.buffer), { date: '2026-11-28', time: '12:34' });
  assert.equal(readExifDateTime(new Uint8Array([0x89, 0x50, 0x4E, 0x47]).buffer), null, 'PNG');
  assert.equal(readExifDateTime(new Uint8Array([0xFF, 0xD8, 0xFF, 0xDA, 0, 2]).buffer), null, 'EXIF なし');
});
await test('記録一覧の見せ方：月ごと・お店ごと・カレンダー', () => {
  const r = (id, date, shopId, photos = []) => ({ id, date, shopId, shopName: shopId, photos, createdAt: 0 });
  const recs = [r('a', '2026-11-28', 's1'), r('b', '2026-11-03', 's1', ['p']), r('c', '2026-10-31', 's2'), r('d', '2026-11-28', 's3')];
  const months = groupByMonth(recs);
  assert.deepEqual(months.map(m => [m.label, m.records.length]), [['2026年11月', 3], ['2026年10月', 1]]);
  const shops = groupByShop(recs);
  assert.deepEqual(shops.map(g => [g.shopId, g.count, g.last]), [['s1', 2, '2026-11-28'], ['s3', 1, '2026-11-28'], ['s2', 1, '2026-10-31']]);
  assert.equal(shops[0].cover.id, 'b', '写真のある記録を表紙に');
  const weeks = calendarMonth(2026, 11, recs);
  assert.equal(weeks[0][0].date, '2026-10-26', '月曜はじまり');
  assert.equal(weeks.flat().find(d => d.date === '2026-11-28').records.length, 2);
  assert.ok(weeks.every(w => w.length === 7));
  assert.equal(weeks.flat().filter(d => d.inMonth).length, 30);
  assert.deepEqual(VIEW_MODES, ['grid', 'list', 'shop', 'calendar']);
});
await test('記録の新しい項目：訪問時刻・トッピング・価格（形を整える）', () => {
  const s = sanitizeRecord({ id: 'x', date: '2026-11-29', time: '12:05', toppings: ['味玉', '謎', 'ライス', '味玉'], price: '980' });
  assert.equal(s.time, '12:05'); assert.deepEqual(s.toppings, ['味玉', 'ライス']); assert.equal(s.price, 980);
  const t = sanitizeRecord({ id: 'y', date: '2026-11-29', time: '25:00', toppings: 'x', price: -5 });
  assert.equal(t.time, ''); assert.deepEqual(t.toppings, []); assert.equal(t.price, null);
  assert.equal(sanitizePrice(''), null); assert.equal(sanitizePrice(0), 0);
  assert.ok(TOPPINGS.length >= 10);
});
await test('書き出し（版3）：行きたい店・新しい項目。版1・2も読める', async () => {
  const b = await makeBackup({ records: [{ id: 'r', date: '2026-11-29', time: '19:00', toppings: ['海苔'], price: 1100, photos: [] }], myShops: [], genreFixes: {}, wantShops: { n5: 123 } }, async () => '');
  const r = parseBackup(JSON.stringify(b));
  assert.deepEqual(r.wantShops, { n5: 123 });
  assert.equal(r.records[0].time, '19:00'); assert.deepEqual(r.records[0].toppings, ['海苔']); assert.equal(r.records[0].price, 1100);
  const v2 = parseBackup(JSON.stringify({ app: 'ramen-junreicho', version: 2, records: [{ id: 'o', date: '2026-11-01' }] }));
  assert.equal(v2.records[0].time, ''); assert.deepEqual(v2.records[0].toppings, []); assert.equal(v2.records[0].price, null); assert.deepEqual(v2.wantShops, {});
});
await test('絞り込み：行きたい・営業中・未判定・件数の数え方', () => {
  const now = new Date(2026, 10, 30, 12, 0); // 月曜の昼
  const shops = [
    { id: 'a', genre: 'miso', genres: ['miso'], hours: 'Mo-Su 11:00-15:00', want: true },
    { id: 'b', genre: 'miso', genres: ['miso'], hours: 'Mo-Su 18:00-22:00' },
    { id: 'c', genre: 'unknown', genres: ['unknown'], hours: '' },
  ];
  const ids = f => filterShops(shops, f, {}, { now }).map(s => s.id).join(',');
  assert.equal(ids({ want: true }), 'a');
  assert.equal(ids({ openNow: true }), 'a', '営業中だけ（不明は出さない）');
  assert.equal(ids({ openNow: true, includeUnknownHours: true }), 'a,c', '営業時間が分からない店も出す');
  assert.equal(ids({ showUnknown: false }), 'a,b', '未判定を出さない');
  assert.equal(ids({ genres: ['miso'] }), 'a,b');
  assert.equal(activeFilterCount({ ...DEFAULT_FILTER }), 0);
  assert.equal(activeFilterCount({ ...DEFAULT_FILTER, visit: 'todo', want: true, openNow: true }), 3);
});

// ---------- 絞り込み・検索・距離 ----------
await test('絞り込み：ジャンル・行った／まだ', () => {
  const shops = [{ id: 'a', genre: 'miso' }, { id: 'b', genre: 'shio' }, { id: 'c', genre: 'miso' }];
  const visits = { a: 2 };
  assert.equal(filterShops(shops, { genres: [], visit: 'all' }, visits).length, 3);
  assert.deepEqual(filterShops(shops, { genres: ['miso'], visit: 'all' }, visits).map(s => s.id), ['a', 'c']);
  assert.deepEqual(filterShops(shops, { genres: ['miso'], visit: 'todo' }, visits).map(s => s.id), ['c']);
  assert.deepEqual(filterShops(shops, { genres: [], visit: 'done' }, visits).map(s => s.id), ['a']);
  assert.deepEqual(filterShops(shops, { genres: ['miso', 'shio'], visit: 'all' }, visits).length, 3);
  const multi = [{ id: 'm', genre: 'shoyu', genres: ['shoyu', 'miso'] }, { id: 'n', genre: 'shio', genres: ['shio'] }];
  assert.deepEqual(filterShops(multi, { genres: ['miso'], visit: 'all' }, {}).map(s => s.id), ['m'], '複数のジャンルのどれかが合えば表示');
});
await test('検索：カタカナ/ひらがな・全角/半角をそろえる・前方一致が先', () => {
  assert.equal(normalizeText('ラーメン　ＡＢＣ'), 'らーめんabc');
  const items = [{ n: '新宿三丁目駅' }, { n: '西新宿駅' }, { n: '新宿駅' }];
  assert.deepEqual(searchByName(items, 'しんじゅく', x => x.n), []);
  assert.deepEqual(searchByName(items, '新宿', x => x.n).map(x => x.n), ['新宿駅', '新宿三丁目駅', '西新宿駅']);
  assert.deepEqual(searchByName([{ n: 'ラーメン二郎' }], 'らーめん', x => x.n).length, 1);
});
await test('距離', () => {
  const km = distanceKm({ lat: 35.681236, lon: 139.767125 }, { lat: 35.6595, lon: 139.7005 }); // 東京駅 → 渋谷駅
  assert.ok(km > 6 && km < 7, `${km}`);
  assert.equal(formatDistance(0.123), '120m');
  assert.equal(formatDistance(3.25), '3.3km');
  const sorted = sortByDistance([{ id: 'far', lat: 43, lon: 141 }, { id: 'near', lat: 35.68, lon: 139.77 }], { lat: 35.68, lon: 139.76 });
  assert.equal(sorted[0].shop.id, 'near');
});

// ---------- そのほか ----------
await test('コードに秘密情報・CDN の読み込みが無い', () => {
  const files = [];
  const walk = d => { for (const f of fs.readdirSync(d)) { if (f.startsWith('._') || f === 'vendor' || f === 'data') continue; const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(js|html|css)$/.test(f)) files.push(p); } };
  walk(path.join(ROOT, 'src'));
  for (const f of files) {
    const t = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(t, /<script[^>]+src="https?:/, `${f} が外部のスクリプトを読んでいる`);
    assert.doesNotMatch(t, /tile\.openstreetmap\.org/, `${f} が OSM 公式タイルを使っている`);
    assert.doesNotMatch(t, /AIza[0-9A-Za-z_-]{20,}/, `${f} に API キーらしきもの`);
  }
});

await test('デザイン v2：紺の色・絵文字が画面のコードに残っていない／アイコンは同梱', () => {
  const files = ['src/index.html', 'src/css/style.css', 'src/privacy.html', ...fs.readdirSync(path.join(ROOT, 'src/js')).filter(f => f.endsWith('.js') && !f.startsWith('._')).map(f => `src/js/${f}`), ...fs.readdirSync(path.join(ROOT, 'src/js/pages')).filter(f => f.endsWith('.js') && !f.startsWith('._')).map(f => `src/js/pages/${f}`), ...fs.readdirSync(path.join(ROOT, 'src/js/screens')).filter(f => f.endsWith('.js') && !f.startsWith('._')).map(f => `src/js/screens/${f}`)];
  for (const f of files) {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(t, /1F3A5F|1E3A5F/i, `${f} に紺が残っている`);
    if (f !== 'src/privacy.html') assert.doesNotMatch(t, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/u, `${f} に絵文字がある`);
  }
  const icons = fs.readFileSync(path.join(ROOT, 'src/assets/icons.svg'), 'utf8');
  for (const id of ['map', 'list', 'soup', 'award', 'settings', 'bookmark', 'clock', 'star']) assert.match(icons, new RegExp(`<symbol id="${id}"`), id);
  assert.ok(fs.existsSync(path.join(ROOT, 'src/assets/icons-LICENSE.txt')));
});

await test('1.0.18（オーナーの決定）：アプリ名は「ラーコレ」・見出しは Dela Gothic One（同梱・必要な字がそろっている）', async () => {
  const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
  // 利用者に見える所に旧名を残さない（旧名の併記「旧名：らーめん巡礼帖」と、前の写真の保存先の説明だけは残す）
  const visible = ['src/index.html', 'src/privacy.html', 'src/js/app.js', 'src/js/native.js', 'src/js/backup.js', 'src/js/pages/settings.js', 'android/app/src/main/res/values/strings.xml', 'capacitor.config.json', 'tools/app/store-images.mjs'];
  for (const f of visible) {
    const t = read(f).replace(/旧名[：「]らーめん巡礼帖/g, '').replace(/Pictures\/らーめん巡礼帖/g, '');
    assert.doesNotMatch(t, /らーめん巡礼帖|巡礼帖/, `${f} に旧名が残っている`);
  }
  assert.match(read('android/app/src/main/res/values/strings.xml'), /<string name="app_name">ラーコレ<\/string>/);
  assert.match(read('src/index.html'), /<title>ラーコレ<\/title>/);
  assert.match(read('src/js/app.js'), /map: 'ラーコレ'/);
  assert.match(read('src/privacy.html'), /改定日：2026-12-03/);
  // 変えないもの：パッケージ名・保存の名前（記録を引き継ぐ）・書き出しファイルの中の app
  assert.match(read('capacitor.config.json'), /"appId": "io\.github\.fullmoonsatoshisudo\.ramenjunreicho"/);
  assert.match(read('src/js/db.js'), /DB_NAME = 'ramen-junreicho'/);
  assert.match(read('src/js/backup.js'), /BACKUP_APP = 'ramen-junreicho'/);
  assert.match(read('src/js/pages/settings.js'), /`rakore-\$\{todayStr\(\)\}\.json`/);
  // 書体：同梱・OFL・swap・見出しだけ（本文の body はシステムの書体）
  const css = read('src/css/style.css');
  assert.match(css, /@font-face \{[^}]*font-family: "Dela Gothic One";[^}]*DelaGothicOne-title\.woff2[^}]*font-display: swap;/);
  assert.match(css, /\.appbar-title, \.page-title, \.sec-head h2, \.omikuji-card h2 \{\s*font-family: "Dela Gothic One"/);
  assert.doesNotMatch(css.match(/\nbody \{[^}]*\}/)[0], /Dela/);
  assert.match(read('src/assets/fonts/DelaGothicOne-OFL.txt'), /SIL Open Font License, Version 1\.1/);
  const woff = fs.readFileSync(path.join(ROOT, 'src/assets/fonts/DelaGothicOne-title.woff2'));
  assert.equal(woff.subarray(0, 4).toString('latin1'), 'wOF2');
  assert.ok(woff.length < 200 * 1024, `書体が大きすぎる（${woff.length} バイト）`);
  // 見出しの字がすべて、絞った書体に入っている（足りなければ tools/app/build-title-font.mjs で作り直す）
  const { titleStrings, titleChars } = await import('./lib/title-text.mjs');
  const have = new Set(read('tools/app/title-font-chars.txt').trim());
  assert.ok(titleStrings().includes('ラーコレ') && titleStrings().includes('設定') && titleStrings().includes('制覇図鑑'));
  const missing = [...titleChars()].filter(c => c !== ' ' && !have.has(c));
  assert.deepEqual(missing, [], `書体に無い見出しの字：${missing.join('')}`);
});

console.log(`\n${passed} OK / ${failed} NG`);
process.exit(failed ? 1 : 0);
