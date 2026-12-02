# ラーコレ（旧名：らーめん巡礼帖）：起動方法・ビルド方法

全ジャンルのラーメン店を地図で探し、食べた一杯を記録するアプリ。Capacitor のネイティブ Android アプリで、同じコードが Web 版としても動く。
仕様は `docs/spec.md`、画面設計は `docs/design.md`。

## 必要なもの
- Node.js 22 以上（この Mac では v26）
- Android をビルドするとき：Android SDK（`~/Library/Android/sdk`）と **JDK 21**（Capacitor 8 が Java 21 でコンパイルするため）。
  この Mac では Android Studio に入っている JDK 21 を使う：
  `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`
  （`/usr/bin/java` は 17 で古い。Homebrew の openjdk 25 は Gradle 8.14 が対応していない）
- 動作確認（Web）：Google Chrome（Playwright が使う）

## はじめに（1回だけ）
```sh
cd projects/ramen-app
npm install        # 部品を入れる。終わると MapLibre GL JS が src/vendor/maplibre/ に写される
```

## Web 版を開く
```sh
npm run serve      # → http://localhost:8642/ をブラウザで開く
```
- `src/` をそのまま配る静的サイト。ビルドは不要（`src/vendor/` だけは `npm install` で作られる）。
- Web 版では広告を出さない。現在地は localhost なら使える。

## テスト
```sh
npm test           # ジャンル判定・番付・広告の出す/出さない・データの形・広告IDの TODO 検出 など（tools/test.mjs）
npm run check:web  # Web 版を Chrome で一通り操作して docs/screens/web-*.png を作る（tools/app/web-check.mjs）
```

## Android アプリを作る
```sh
npm run sync       # src/ → www/ → android/ に写す（tools/app/build-web.mjs と cap sync）
cd android
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export RJ_BUILD_DIR="$HOME/.cache/ramen-junreicho/build"   # ★外付けディスクのときは必ず（下の注意）
./gradlew assembleDebug bundleRelease
```
- できるもの（`RJ_BUILD_DIR` を決めたとき。決めなければ `android/app/build/` の下）
  - `$RJ_BUILD_DIR/app/outputs/apk/debug/app-debug.apk` … デバッグ版（デバッグ署名。広告は **Google のテストID**）
  - `$RJ_BUILD_DIR/app/outputs/bundle/release/app-release.aab` … リリース版（**署名なし**。広告は **本番ID**）
- 配る用のコピーは `release/ramen-junreicho-<versionName>-<versionCode>-debug.apk` と `…-release-unsigned.aab`。
- **外付けディスクの注意**：macOS で外付けディスクに build/ を作ると、ビルド中に `._` で始まるファイルができて失敗する
  （`'…/._drawable' is not a directory`）。`RJ_BUILD_DIR` で内蔵ディスクに作業フォルダを移す（android/build.gradle）。
- リリース版の署名は CEO が手元の本番の鍵で行う（鍵はリポジトリに置かない）。
  例：`jarsigner -keystore <本番の鍵> app-release.aab <別名>`（または Play App Signing のアップロード鍵）。
- 版の番号は `android/app/build.gradle` の `versionCode`・`versionName`。

### 広告のIDの切り替え
- `src/ads-config.js` の `TEST_ADS`（Google 公式のテストID）と `PRODUCTION_ADS`（本番ID。`docs/admob-ids.md`）。
- デバッグ版は `android/app/src/debug/assets/public/ads-build.json`（`{"mode":"test"}`）、
  リリース版は `…/release/…`（`{"mode":"production"}`）がアプリに入り、`src/js/native.js` が読んで選ぶ。
  AdMob のアプリID（AndroidManifest）は `android/app/build.gradle` が `ads-config.js` から読んで入れる。
- `PRODUCTION_ADS` に `TODO` で始まる仮の値やおかしな値があると、`bundleRelease` が `checkProductionAds` で止まる
  （デバッグ版は作れる）。`node tools/app/check-release.mjs` でも確かめられる。

### 店のデータの更新
- 週1回（月曜 3:30）GitHub Actions の「店舗データの更新（週1回）」が OSM から作り直して main にコミットする（手動でも実行できる）。
- インストール済みのアプリは、起動して少したってから（通信できるとき・1日1回まで）
  `https://raw.githubusercontent.com/llciris0329-blip/ramen-junreicho/main/src/data/shops.json` を読み、形と件数を確かめて新しければ使う。

### エミュレーターで確かめる
```sh
~/Library/Android/sdk/emulator/emulator -avd Medium_Phone_API_36.1 &
adb install -r "$RJ_BUILD_DIR/app/outputs/apk/debug/app-debug.apk"
node tools/app/emulator-check.mjs docs/screens   # 同意→地図→リスト（テストバナー）→記録保存（テスト全画面広告）→カメラ（アクティビティを保持しない）→ダークモード を操作して撮る
```

## アイコン
- 画面のアイコンは Lucide（ISC License）。`node tools/app/build-icons.mjs` で必要な分だけ `src/assets/icons.svg` にまとめる（npm で入る lucide-static から写す。CDN からは読まない）。

## 店舗データの作り方
```sh
node tools/fetch-prefectures.mjs  # 店 → 都道府県の対応（Overpass に1回。data-work/ にあれば取り直さない）
node tools/fetch-places.mjs       # 地名検索用の市区町村・駅（Overpass に1回。同上）
npm run build:shops               # data-work/ → src/data/shops.json・places.json
node tools/update-osm.mjs         # 週1回の更新（Overpass に1回。GitHub Actions の update-shops.yml から動く）
```
- ジャンル付けの規則は `tools/genre-rules.json`（確実なものだけ。分からなければ unknown）。
- データは OpenStreetMap（ODbL）。ライセンスは `src/data/README.md`。

## フォルダ
```
src/                  … アプリの画面（Web 版はこのまま公開できる）
  index.html / privacy.html / ads-config.js / css/ / js/ / data/ / assets/ / vendor/（npm install で作る）
tools/                … データ作り・テスト・ビルドの道具
android/              … Capacitor の Android プロジェクト
data-work/            … OSM の生データ（ODbL）
.github/workflows/    … android.yml（ビルド）・update-shops.yml（週1回のデータ更新）
```
