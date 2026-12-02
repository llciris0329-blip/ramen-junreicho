// 広告（AdMob）の設定。Android アプリの中だけで使う（Web 版では広告を出さない）。
// ★ IDを変えるときは、このファイルだけを書きかえる。
// どちらのIDを使うかは、ビルドの種類で決まる：
//   ・デバッグ版（debug.apk）…… TEST_ADS（Google 公式のテスト用ID。自分の本番広告を押してしまう事故を防ぐ）
//   ・リリース版（AAB）………… PRODUCTION_ADS（AdMob の本番ID。docs/admob-ids.md）
// しくみ：android/app/src/debug|release/assets/public/ads-build.json（{"mode":"test"|"production"}）がビルドの種類ごとに
//   アプリに入り、js/native.js がそれを読んでIDを選ぶ（読めなければ安全のためテスト用）。
//   アプリIDは android/app/build.gradle がこのファイルから読み、ビルドの種類ごとに AndroidManifest に入れる。
// 本番IDがまだ無いときは 'TODO_' で始まる仮の値にしておく。そのままではリリース版（bundleRelease）は作れない
//   （android/app/build.gradle の checkProductionAds と tools/app/check-release.mjs が止める）。デバッグ版は作れる。
export const TEST_ADS = {
  appId: 'ca-app-pub-3940256099942544~3347511713',        // Google のテスト用アプリID（Android）
  banner: 'ca-app-pub-3940256099942544/9214589741',       // テスト用 アダプティブバナー
  interstitial: 'ca-app-pub-3940256099942544/1033173712', // テスト用 インタースティシャル（全画面）
  rewarded: 'ca-app-pub-3940256099942544/5224354917',     // テスト用 リワード（見たらごほうび。おみくじの引き直し・24時間広告なし・きせかえ）
  publisherId: 'pub-3940256099942544',
};
export const PRODUCTION_ADS = {
  appId: 'ca-app-pub-3267026111299066~6252308800',        // アプリID「らーめん巡礼帖（Android）」（AdMob の管理画面での名前。アプリ名は 1.0.18 から「ラーコレ」）。「~」を含む
  banner: 'ca-app-pub-3267026111299066/5454232457',       // バナー「巡礼帖_バナー_画面上部」
  interstitial: 'ca-app-pub-3267026111299066/6311038617', // 全画面「巡礼帖_全画面_記録保存後」
  rewarded: 'ca-app-pub-3267026111299066/8387159736',     // リワード（報酬設定 1 / Reward。中身はアプリ側で決める。docs/admob-ids.md）。空ならリリース版は作れない
  publisherId: 'pub-3267026111299066',
};
// ビルドの種類（ads-build.json の mode）→ 使うID。'production' のときだけ本番
export const adsFor = mode => (mode === 'production' ? PRODUCTION_ADS : TEST_ADS);
export const isTestAds = ads => ads.appId === TEST_ADS.appId;
