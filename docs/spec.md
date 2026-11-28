# 仕様書：らーめん巡礼帖（ramen-app）

- 作成日：2026-11-29
- 作成者：engineer
- 元にした企画書：`docs/proposal.md`
- 元にした画面設計：`docs/design.md`（画面・広告配置の正本）
- 調査：`docs/research.md`

## 1. 技術構成
- 種類：Capacitor 8 のネイティブ Android アプリ（WebView）。同じ `src/` がそのまま Web 版（静的サイト）として動く。
- 使う言語・ライブラリ：HTML + CSS + JavaScript（ES モジュール。フレームワーク・バンドラーなし）。
- データの保存先：端末の中だけ。記録・写真・自分で追加した店・ジャンルの付け直しは **IndexedDB**（`ramen-junreicho`）、絞り込み・現在地を使うかの選択・全画面広告の回数は **localStorage**。サーバーには何も送らない。
- 店舗データ：OpenStreetMap（ODbL）を加工した `src/data/shops.json`（アプリに同梱。地図・リスト・検索はこれだけで動く）。
- 地図の背景：OpenFreeMap の `https://tiles.openfreemap.org/styles/liberty`（キー不要・商用利用可）。OSM 公式タイル（tile.openstreetmap.org）は使わない。
- 対象：minSdk 24 / targetSdk 36、appId `io.github.fullmoonsatoshisudo.ramenjunreicho`、versionCode 1 / versionName 1.0.0。

### 追加ライブラリとその理由
| ライブラリ | 版 | 理由 |
|---|---|---|
| @capacitor/core・android・cli | 8.6.3 | ネイティブ Android アプリにする（前作と同じ構成） |
| @capacitor/app | 8.1.2 | Android の戻るボタン |
| @capacitor/splash-screen | 8.0.2 | 起動時の画面 |
| @capacitor-community/admob | 8.5.0 | AdMob（UMP 同意・バナー・インタースティシャル）。前作と同じ |
| @capacitor/geolocation | 8.2.6 | 現在地（Android の権限の確認・要求を正しく行うため。Web 版は navigator.geolocation） |
| @capacitor/filesystem・@capacitor/share | 8.1.6・8.0.3 | 記録の書き出し。Android の WebView ではファイルのダウンロードができないので、ファイルを作って共有画面（ドライブ・メールなど）に渡す |
| maplibre-gl | 6.20.0 | 地図（ピンの色分け・クラスタ）。npm で入れて `src/vendor/maplibre/` に写し、アプリに同梱する（CDN からは読まない） |
| playwright-core（開発用） | 1.60.0 | Web 版の動作確認（手元の Chrome を操作して画面を撮る）。アプリには入らない |

### ネイティブ広告を入れない判断と理由
design.md では「リストの10件ごとにネイティブ広告（入れられれば）」。今回は **入れず、上部バナーだけ** にした。
1. 使っているプラグイン（@capacitor-community/admob 8.5.0）はネイティブ広告に対応したが、広告は WebView の上に重ねた Android の部品で、
   プラグインの説明書にも「広告の上で始めたスクロールが WebView に届かないことがある」「速いスクロールに遅れてついてくる」とある。
   リストは指でどんどん流す画面なので、スクロールの引っかかりと **誤タップ** の心配が大きい（企画書の「誤タップを起こさないことを最優先」に反する）。
2. 本番のネイティブ広告ユニットは作られていない（CEO の決定：バナーと全画面のみ。`docs/admob-ids.md`）。
3. ダイアログやページを重ねるたびに、ネイティブ広告を手で隠す・戻す処理が必要で、MVP には重い。
→ 入れる場合は、2本目以降でプラグインの動きを実機で確かめてから検討する。

## 2. 機能ごとの仕様

### 機能1：ジャンルで探す地図（タブ「地図」・起動時の画面）
- 何ができるか：店をジャンル色の丸で地図に出す。ズームアウトすると数字の丸（クラスタ、ズーム13以下）。行った店は橙の ✓ を重ねる。ピンを押すと下から店カード（店名・ジャンル（目安）・都道府県・営業時間・Webサイト・「記録する」「ルート」「詳細」）。
- 検索欄：店名・地名（市区町村）・駅名。文字を入れると候補（地名・駅6件＋店6件）。選ぶとそこへ地図が動く（店なら店カードも出す）。地名・駅のデータは `src/data/places.json`（OSM）。ひらがな／カタカナ、全角／半角の違いは同じに扱う。
- 「現在地へ」：現在地を取り、地図を動かして青い点を出す。
- 絞り込み（地図とリストで共通・端末に覚える）：ジャンル（複数選択。「すべて」で解除。家系〜担々麺・その他・未判定の12種）、「すべて／まだ／行った」。件数を表示。
- 出典：右下に「© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors」（押すと OSM の著作権ページ）。
- 初回：①（アプリのみ）広告の同意（UMP。必要な地域だけ）→ ②「現在地を使いますか？」の説明カード。使わない／断られたときは東京駅を中心にし、検索で移動できる。
- 「ルート」：店の緯度経度だけを Google マップの経路 URL に入れて地図アプリで開く（現在地は渡さない）。
- 広告：出さない。
- エラー時：地図の背景が読めない（通信なし）→「地図の背景を読み込めませんでした…（リストと記録は使えます）」。WebGL が使えない端末→リストへ案内。

### 機能1-2：リスト（タブ「リスト」）
- 現在地（無ければ地図の中心）から近い順に50件ずつ（「もっと見る」で50件追加）。各行：店名・ジャンルの丸ラベル・距離・行った回数。
- 行を押す → 店の詳細ページ（店カードの内容＋その店の自分の記録＋「ジャンルを直す」「この店の情報が違うとき（OSMで直す方法）」。自分で追加した店は「削除する」）。
- 一番下：「お店が見つからない？ → 自分で店を追加する」（店名・ジャンル・場所（現在地／地図の中心）・都道府県（近くの店から推定、変えられる））。追加した店は端末の中だけ。
- 「ジャンルを直す」：12種から選ぶ／「目安に戻す」。自分の端末だけに反映。
- 広告：上部バナー（リスト・店の詳細）。

### 機能2：一杯の記録（タブ「記録」）
- 一覧：新しい順のカード（写真・店名・ジャンル・星・日付・メニュー名）。右下「＋ 記録する」→ 店選び（近くの店／検索／自分で追加）→ 入力。
- 入力（広告なし）：写真（最大3枚。「カメラで撮る」「写真から選ぶ」。長辺1280px の JPEG に縮めて保存）、日付（今日が初期値）、ジャンル（店の目安が初期値）、星1〜5（同じ星をもう一度押すと未評価）、好み（麺の硬さ・味の濃さ・油の量：各3段階。もう一度押すと未選択）、メニュー名、メモ。
- 「保存する」→「保存しました」→ 記録の一覧へ。編集・削除（削除は確認ダイアログ）。入力中に戻ると「入力をやめますか？」。
- エラー時：店を選んでいない→「お店を選んでください」。保存に失敗→「保存できませんでした。端末の空き容量を確かめてください」。写真が読めない→「写真を読み込めませんでした」。
- 広告：一覧は上部バナー。新しい記録の保存3回に1回、かつ前回の全画面広告から3分以上たっていれば、「保存しました」を0.6秒見せてから全画面広告（インタースティシャル）。出せなかったとき（通信なし等）は数え直さず、次の保存でまた試す。編集の保存では数えない。

### 機能3：制覇図鑑と番付（タブ「図鑑」）
- 番付（杯数＝記録の件数）：序ノ口1・序二段5・三段目10・幕下20・十両30・前頭50・小結75・関脇100・大関150・横綱200杯。0杯は「番付外」。次の番付まであと何杯と進み具合の棒。
- ジャンル図鑑：10種（その他・未判定を除く）のカード（色・名前・当社のひとこと・杯数）。食べていないジャンルは灰色。10種すべてで称号「全ジャンル制覇」。
- 都道府県の制覇：47都道府県のタイル型の地図（13列。並びは当社で決めた）。記録した店の都道府県に色。「◯/47」。
- バッジ：はじめての一杯・10杯・50杯・100杯・5ジャンル・全ジャンル制覇・5都道府県・同じ店に3回。
- 広告：上部バナー。

### 機能4：設定・このアプリについて（右上「…」）
- 記録の書き出し（JSON。写真は base64 で同じファイルに入る。アプリでは Android の共有画面、Web ではダウンロード）／読み込み（形を確かめ、件数を出して確認してから。同じ id は上書き）。
- 広告の同意をやり直す（プライバシー設定）：同意の変更が必要な地域のときだけ出す（前作と同じ）。
- データの出典（OSM・ODbL、当社のジャンル付けデータは ODbL で公開予定、地図の出典）、ジャンルは目安であることの説明、プライバシーポリシー（`privacy.html`）、お問い合わせ（llciris0329@gmail.com）、運営 LLC IRIS、バージョン。
- 広告：出さない。

### 広告のまとめ（実装）
| 画面 | 広告 |
|---|---|
| 地図・記録入力・店選び・店の追加・設定・同意・起動直後 | なし |
| リスト・記録一覧・図鑑・店の詳細 | 上部アダプティブバナー（上の帯のすぐ下。中身はバナーの高さ＋8px 下げる） |
| ダイアログを開いている間 | バナーを隠す（ボタンに重ねない） |
| 新しい記録の保存のあと | 全画面（3回に1回・3分以上あける） |
- 判定は `src/js/ads-policy.js`（テストあり）。Web 版では広告を出さない。
- 広告ID：`src/ads-config.js`。デバッグ版は Google 公式のテストID、リリース版は本番ID（`docs/admob-ids.md`）。ビルドの種類ごとの `ads-build.json` で切り替える。`PRODUCTION_ADS` に TODO／形の違う値があると `bundleRelease` を止める（`android/app/build.gradle` の `checkProductionAds`、`tools/app/check-release.mjs`）。
- 同意（UMP）：起動時に確認し、必要なら同意フォーム。フォームを出せなかったときは、確認した時点の `canRequestAds` に従う（同意が無いまま広告を読み込まない）。広告は13歳以上向け（子ども向けの扱いはしない）。
  同意フォームの中身は AdMob の「プライバシーとメッセージ」で本番のアプリIDに作る必要がある（Google のテスト用アプリIDではフォームが出ない）。

## 3. データの形

### 店（`src/data/shops.json`）
```json
{ "meta": { "source": "…", "osmBase": "2026-11-28T20:35:51Z", "builtAt": "2026-11-29", "count": 8998 },
  "shops": [ { "id": "n343379817", "n": "ラーメン山岡家 東雁来店", "la": 43.09157, "lo": 141.41863,
              "g": "unknown", "p": 1, "h": "24/7", "w": "https://…", "b": "ラーメン山岡家" } ] }
```
| 項目 | 型 | 内容 |
|---|---|---|
| id | string | OSM の種類の頭文字（n/w/r）＋番号 |
| n | string | 店名（name → name:ja → brand。branch があれば足す。無ければ空） |
| la / lo | number | 緯度・経度（way は中心） |
| g | string | ジャンルの目安（iekei, shoyu, miso, shio, tonkotsu, toripaitan, jiro, tsukemen, niboshi, tantan, other, unknown） |
| p | number | 都道府県コード 1〜47（OSM の admin_level=4 の区域で割り当て） |
| h / w / b | string（任意） | 営業時間（OSM の opening_hours）・Webサイト（http(s) のみ）・brand |

- ジャンルの決め方（`tools/genre-rules.json`、上から順）：OSM の cuisine（jiro / iekei など）→ チェーン名（店名・brand に含む）→ 店名のキーワード → unknown。確実なものだけ（「〇〇家」だけでは家系にしない、いろいろな味を出すチェーンは入れない）。
- 閉店の印（disused: など）しか無い店は除く。

### 地名（`src/data/places.json`）
`{ "places": [ ["新宿駅", 35.6896, 139.7006, "s"], ["札幌市", 43.06, 141.35, "c"] ] }`（s＝駅、c＝市区町村）

### 記録（IndexedDB `records`）
| 項目 | 型 | 内容 |
|---|---|---|
| id | string | `r-` ＋ UUID |
| shopId / shopName / pref | string / string / number\|null | 店の id・名前・都道府県（保存した時点の写し。店が消えても記録は残る） |
| genre | string | ジャンルキー |
| date | string | YYYY-MM-DD |
| stars | number | 0（未評価）〜5 |
| firmness / richness / oil | string | '' / 'low' / 'mid' / 'high' |
| menu / memo | string | メニュー名（100字まで）・メモ（2000字まで） |
| photos | Blob[] | JPEG、最大3枚（書き出しファイルでは data URL） |
| createdAt / updatedAt | number | ミリ秒 |

### 自分で追加した店（IndexedDB `myShops`）
`{ id: "my-<UUID>", name, lat, lon, genre, pref, createdAt }`

### そのほか
- IndexedDB `kv`：`genreFixes`（店 id → ジャンルキー）
- localStorage：`rj.filter`（絞り込み）、`rj.location`（現在地を使うか yes/no）、`rj.interstitial`（`{ saves, lastShownAt }`）
- 書き出しファイル：`{ app: "ramen-junreicho", version: 1, exportedAt, records, myShops, genreFixes }`

## 4. ファイル構成
```
projects/ramen-app/
├── package.json / capacitor.config.json / .gitignore
├── src/
│   ├── README.md              … 起動方法・ビルド方法
│   ├── index.html / privacy.html（プライバシーポリシーの下書き）
│   ├── ads-config.js          … 広告ID（テスト／本番）
│   ├── css/style.css
│   ├── js/
│   │   ├── app.js             … 起動・タブ（地図・リスト・記録・図鑑）・絞り込み
│   │   ├── pages.js           … 重ねるページ（店の詳細・記録の入力・店選び・店の追加・設定・書き出し/読み込み）
│   │   ├── map.js             … MapLibre の地図
│   │   ├── native.js          … Android だけ（広告・同意・現在地・共有・戻るボタン）
│   │   ├── state.js / db.js   … 状態・IndexedDB
│   │   ├── genres.js / prefectures.js / rank.js / ads-policy.js / filter.js / geo.js / backup.js / photos.js / ui.js
│   ├── data/shops.json・places.json・README.md（ODbL）
│   ├── assets/（アイコン）
│   └── vendor/maplibre/（npm install で写す。git に入れない）
├── tools/
│   ├── test.mjs               … npm test
│   ├── genre-rules.json / build-shops.mjs / update-osm.mjs / fetch-prefectures.mjs / fetch-places.mjs / lib/
│   └── app/                   … build-web・serve・copy-vendor・check-release・web-check・emulator-check・アイコン
├── android/                   … Capacitor の Android プロジェクト
├── data-work/                 … OSM の生データ（ODbL）
├── .github/workflows/         … android.yml（ビルド）・update-shops.yml（週1回のデータ更新）
├── docs/（企画書・調査・画面設計・仕様書・admob-ids.md・screens/）
└── release/                   … できた APK・AAB のコピー
```

## 5. やらないこと
- ネイティブ広告（理由は 1 章）・リワード広告・起動時広告。
- アカウント・クラウド同期・SNS 共有・口コミ。記録は端末の中だけ。
- 営業中の店だけの表示、好み診断、ご当地ラーメン図鑑、家系の系譜図（企画書の「将来」）。
- OSM への自動の書き込み（直し方を案内するだけ）。
- 地図のオフライン表示（背景はネットから読む。店のデータは同梱）。
