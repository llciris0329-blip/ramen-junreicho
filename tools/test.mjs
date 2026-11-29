// テスト（npm test）。画面に依存しない部分を確かめる：
// ジャンル判定・番付とバッジ・広告の出す/出さないと間隔・データの形・広告IDの確認（TODO の検出）・書き出し/読み込み・絞り込み
import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import { ROOT } from './lib/paths.mjs';
import { classifyGenre } from './lib/genre.mjs';
import { buildShops, buildPlaces } from './build-shops.mjs';
import { findAdsProblems } from './app/check-release.mjs';
import { GENRES, GENRE_BY_KEY, COLLECTIBLE_GENRES } from '../src/js/genres.js';
import { PREFECTURES } from '../src/js/prefectures.js';
import { RANKS, rankFor, summarize, badgesFor } from '../src/js/rank.js';
import { bannerWanted, onRecordSaved, markInterstitialShown, initialInterstitialState, INTERSTITIAL_GAP_MS, interstitialAllowedNow, INTERSTITIAL_MAX_DELAY_MS } from '../src/js/ads-policy.js';
import { TEST_ADS, PRODUCTION_ADS, adsFor, isTestAds } from '../src/ads-config.js';
import { parseBackup, makeBackup, sanitizeRecord } from '../src/js/backup.js';
import { filterShops, sortByDistance, searchByName, normalizeText } from '../src/js/filter.js';
import { validateShopsJson, isNewerData, normalizeGenres, normalizeSoup, REMOTE_SHOPS_URL } from '../src/js/shopdata.js';
import { distanceKm, formatDistance } from '../src/js/geo.js';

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
  assert.equal(g('ラーメン山岡家'), 'unknown', 'いろいろな見方があるチェーンは入れない');
  assert.equal(g('塩田屋'), 'unknown', '「塩」だけでは塩にしない');
  assert.equal(g(''), 'unknown');
});
await test('ジャンル判定：OSM の cuisine タグ', () => {
  assert.equal(classifyGenre({ name: 'X', cuisine: 'ramen;jiro' }, rules), 'jiro');
  assert.equal(classifyGenre({ name: '味噌屋', cuisine: 'ramen;iekei' }, rules), 'iekei', 'cuisine を先に使う');
  assert.equal(classifyGenre({ name: 'X', cuisine: 'ramen;iekei_ramen' }, rules), 'iekei');
  assert.equal(classifyGenre({ name: 'X', cuisine: 'noodle;ramen' }, rules), 'unknown');
});
await test('genre-rules.json のジャンルはすべて design.md のキー', () => {
  const keys = [...Object.entries(rules.cuisine).filter(([k]) => !k.startsWith('_')).map(([, v]) => v), ...rules.chains.map(c => c.genre), ...rules.keywords.map(k => k.genre)];
  for (const k of keys) assert.ok(GENRE_BY_KEY[k] && k !== 'unknown' && k !== 'other', k);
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
  const all = summarize(COLLECTIBLE_GENRES.map((g, i) => rec(i, g, 13, `s${i}`)));
  assert.ok(all.allGenres);
  assert.ok(badgesFor(all).find(b => b.key === 'genresAll').earned);
  assert.equal(badgesFor(summarize([])).filter(b => b.earned).length, 0);
});

// ---------- 広告の出す／出さない ----------
await test('上部バナー：出す画面・出さない画面', () => {
  for (const screen of ['list', 'records', 'zukan', 'shop']) assert.equal(bannerWanted({ screen }), true, screen);
  for (const screen of ['map', 'record-edit', 'shop-pick', 'shop-add', 'settings', 'consent', null]) assert.equal(bannerWanted({ screen }), false, String(screen));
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
await test('pages.js：全画面広告は表示の直前に画面を確かめ、出すと決めた時点で数え直す', () => {
  const t = fs.readFileSync(path.join(ROOT, 'src/js/pages.js'), 'utf8');
  assert.match(t, /showInterstitial\(canShow,/);
  assert.match(t, /showInterstitial\(canShow, \(\) => saveAdState\(markInterstitialShown/, '出すと決めた時点で回数を0に戻して保存する');
  const n0 = fs.readFileSync(path.join(ROOT, 'src/js/native.js'), 'utf8');
  assert.ok(n0.indexOf('onShowing();') < n0.indexOf('return AdMob.showInterstitial()') && n0.indexOf('onShowing();') > 0, '表示を頼む前に onShowing を呼ぶ');
  const n = fs.readFileSync(path.join(ROOT, 'src/js/native.js'), 'utf8');
  assert.ok((n.match(/if \(!canShow\(\)\)/g) || []).length >= 3, '読み込みの前・読み込みのあと・表示の直前で確かめる');
});

// ---------- 広告ID ----------
await test('TEST_ADS は Google 公式のテストID', () => {
  assert.equal(TEST_ADS.appId, 'ca-app-pub-3940256099942544~3347511713');
  assert.equal(TEST_ADS.banner, 'ca-app-pub-3940256099942544/9214589741');
  assert.equal(TEST_ADS.interstitial, 'ca-app-pub-3940256099942544/1033173712');
  assert.equal(adsFor('test'), TEST_ADS);
  assert.equal(adsFor('anything'), TEST_ADS, '分からなければテスト用');
  assert.equal(adsFor('production'), PRODUCTION_ADS);
  assert.ok(isTestAds(TEST_ADS) && !isTestAds(PRODUCTION_ADS));
});
await test('PRODUCTION_ADS の TODO を検出する（リリースを止める仕組み）', () => {
  const todo = { appId: 'TODO_APP_ID', banner: 'TODO_BANNER', interstitial: 'TODO_INTERSTITIAL', publisherId: 'pub-3267026111299066' };
  assert.equal(findAdsProblems(todo, TEST_ADS).length, 3);
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, banner: TEST_ADS.banner }, TEST_ADS).length > 0, 'テストIDが混ざっていたら止める');
  assert.ok(findAdsProblems({ ...PRODUCTION_ADS, appId: 'ca-app-pub-1111111111111111~1234567890' }, TEST_ADS).length > 0, '別のパブリッシャーなら止める');
  const ok = { appId: 'ca-app-pub-3267026111299066~1234567890', banner: 'ca-app-pub-3267026111299066/1234567890', interstitial: 'ca-app-pub-3267026111299066/2234567890', publisherId: 'pub-3267026111299066' };
  assert.deepEqual(findAdsProblems(ok, TEST_ADS), []);
  const now = findAdsProblems(PRODUCTION_ADS, TEST_ADS);
  console.log(`    いまの PRODUCTION_ADS：${now.length ? `仮の値あり（リリース版は作れません：${now.join('、')}）` : '本番のID（リリース版を作れます）'}`);
});
await test('android/app/build.gradle に TODO でリリースを止める確認がある', () => {
  const g = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8');
  assert.match(g, /checkProductionAds/);
  assert.match(g, /preReleaseBuild/);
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

await test('書き出し 版2：ジャンル複数・スープの作り方・非表示にした店', async () => {
  const b = await makeBackup({ records: [], myShops: [], genreFixes: { n1: ['shoyu', 'miso'] }, soupStyles: { n2: 'tendaki', n3: 'xx' }, hiddenShops: { n4: { name: '閉店した店', at: 5 } } }, async () => '');
  assert.equal(b.version, 2);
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

console.log(`\n${passed} OK / ${failed} NG`);
process.exit(failed ? 1 : 0);
