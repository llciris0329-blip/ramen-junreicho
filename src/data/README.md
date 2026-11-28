# 店舗データ・地名データについて（ライセンス）

このフォルダの `shops.json`（ラーメン店）と `places.json`（市区町村の代表点・駅）は、
**OpenStreetMap** のデータをもとに LLC IRIS が加工したデータベースです。

- 元のデータ：© OpenStreetMap contributors（https://www.openstreetmap.org/copyright ）
- ライセンス：**Open Database License（ODbL）1.0**（https://opendatacommons.org/licenses/odbl/1-0/ ）
- このデータベース（加工したもの）も ODbL 1.0 で公開します。使うときは「© OpenStreetMap contributors」の表示と、ODbL であることの明記をお願いします。

## LLC IRIS が加えたもの
- 各店の **ジャンルの目安**（`g`）：チェーン名・店名のキーワード・OSM の cuisine タグから自動で付けたもの（規則は `tools/genre-rules.json`）。正確さは保証しません。分からない店は `unknown`（未判定）。
- 各店の **都道府県**（`p`）：OSM の行政区域（admin_level=4）に含まれるかで割り当てたもの。
- 閉店の印（disused: など）しか無い店は除いています。

## 作り方
`tools/build-shops.mjs`（`data-work/` の生データから作る）。週1回の更新は `tools/update-osm.mjs`。
