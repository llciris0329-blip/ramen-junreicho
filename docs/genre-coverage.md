# ジャンル判定の当たり具合（1.0.4）

- 日付：2026-11-29
- データ：data-work/osm-raw-2026-11-29.json（OpenStreetMap、ODbL）から作った src/data/shops.json（8,998 店）
- 数え方：`node tools/genre-coverage.mjs`（ルールごとの数と、無作為に選んだ 50 店。`--seed` で選び方を変えられる）
- ルールの正本：tools/genre-rules.json（足したのは公知のチェーン名と一般的な言葉だけ。他サイトの文章やデータは写していない）

## 1. 結果

| | 1.0.3 | 1.0.4 |
|---|---:|---:|
| 未判定（全 8,998 店） | 7,462 店（82.9%） | 6,177 店（68.6%） |
| 未判定（地図に出す 8,730 店。名前のない店を除く） | — | 5,909 店（67.7%） |

目標の「未判定 70% 以下」は満たした。ジャンル別：醤油 863・豚骨 728・味噌 286・家系 208・鶏白湯 174・つけ麺 170・二郎系 123・その他 107・担々麺 83・塩 46・煮干し 35。

## 2. 足したもの

- **主なチェーン名**：看板の一杯がはっきりしているものだけ。例：幸楽苑・来来亭・丸源・神座（醤油）、山岡家・ラーメンショップ・花月嵐・スガキヤ・ラーメン横綱（豚骨）、くるまやラーメン・伝丸・どさん子・さんぱち（味噌）、AFURI・山頭火（塩）、大勝軒・三豊麺・つじ田（つけ麺）、ラーメン大桜（家系）、キラメキノトリ（鶏白湯）、桝元（辛い系）
- **ほかのチェーン名を含む店名を先に調べる**：永福町大勝軒（醤油）、成都正宗担々麺 つじ田（担々）、煮干しラーメン山岡家（煮干し）、味噌ラーメン山岡家（味噌）、博多川端どさんこ（豚骨）
- **ご当地ラーメンの名前**（「〇〇ラーメン」「〇〇らーめん」の形だけ。地名だけでは付けない。例：「札幌駅前店」は付けない）：熊本・鹿児島・和歌山・徳島（豚骨）、尾道・旭川・佐野・白河・八王子・富山ブラック・喜多方・支那そば（醤油、弱い言葉）、札幌（味噌、弱い言葉）、函館（塩）
- **10ジャンルの外の麺は「その他」**：油そば・まぜそば・汁なし・ちゃんぽん・皿うどん（弱い言葉。担々など強い言葉があればそちら）
- **ローマ字の店名**：大文字・小文字を区別しない。name:en も見る（Tonkotsu・Tsukemen・Tantan など）
- 強い言葉（家系は最優先）／弱い言葉（中華そば・ご当地名・その他の麺）のしくみはそのまま

## 3. 名前のない店・ローマ字だけの店

- **ローマ字だけの店名**（203 店）：name:ja があれば name:ja を出す（42 店が日本語の名前になった。例：「Izobachi Miso Ramen」）。name が無く name:en だけある店は name:en を出す
- **名前のない店**（268 店。name・name:ja・brand・name:en のどれも無い）：**地図・リスト・検索に出さない**ことにした
  - 理由：名前が無いと検索できず、地図で見つけても「どの店か」が分からないので、行く・記録するの役に立たない。「名前のない店」が並ぶと一覧も見づらい。ほぼ全部（268 店中 268 店）がジャンル未判定でもある
  - ただし、記録した店・「行きたい」にした店は出す（前のデータで記録していても開ける）
  - OSM に名前が足されれば、週1回のデータ更新で自動的に出る

## 4. 目視の確認（無作為に 50 店 × 2 回）

店名から判定した店（OSM の cuisine タグで決まった店を除く）から無作為に選び、店名と判定を見比べた。

- 1回目（seed 1）：はじめ「成都正宗担々麺 つじ田」がつけ麺になっていた（つじ田の担々麺の店）。先に調べる名前に足して直した → 誤り 0 / 50
- 2回目（seed 7）：誤り 0 / 50（「郡山大勝軒」をつけ麺にしているのは、大勝軒の系列の目安として妥当とした）
- 1.0.3 で判定済みの店のうち、足したルールでジャンルが変わった店が 6 店あった。5 店（「煮干しラーメン山岡家」3店・「味噌ラーメン山岡家」・「博多川端どさんこ」）は、先に調べる名前に足して元に戻した。残る 1 店「麺鮮醤油房 周月」は、name:en が「Tsukemen shop」で醤油と食い違うため未判定にした（決めつけない決まりのとおり）

誤判定は目視で 5% 未満（100 店中、直したあと 0 店）。ただし「目安」であり、チェーンの店でも看板以外の味を出していることはある（アプリは「目安」と表示し、自分で付け直せる）。

## 5. ルールごとの当たった店の数

| ルール | ジャンル | 店の数 |
|---|---|---:|
| chain:幸楽苑 | shoyu | 242 |
| word:中華そば | shoyu | 175 |
| chain:天下一品 | toripaitan | 164 |
| chain:来来亭 | shoyu | 121 |
| chain:ラーメンショップ | tonkotsu | 116 |
| chain:丸源 | shoyu | 107 |
| chain:山岡家 | tonkotsu | 91 |
| word:家系 | iekei | 85 |
| word:博多 | tonkotsu | 78 |
| chain:魁力屋 | shoyu | 62 |
| chain:くるまやラーメン | miso | 62 |
| chain:一風堂 | tonkotsu | 61 |
| word:味噌 | miso | 58 |
| cuisine:jiro | jiro | 56 |
| word:つけ麺 | tsukemen | 53 |
| chain:花月嵐 | tonkotsu | 48 |
| chain:大勝軒 | tsukemen | 45 |
| word:豚骨 | tonkotsu | 40 |
| word:みそ | miso | 39 |
| chain:一蘭 | tonkotsu | 38 |
| word:長浜 | tonkotsu | 37 |
| word:油そば | other | 37 |
| chain:田所商店 | miso | 37 |
| chain:ずんどう屋 | tonkotsu | 37 |
| chain:ラーメン二郎 | jiro | 36 |
| word:とんこつ | tonkotsu | 29 |
| chain:壱角家 | iekei | 29 |
| chain:喜多方ラーメン | shoyu | 29 |
| word:煮干 | niboshi | 26 |
| chain:神座 | shoyu | 24 |
| word:支那そば | shoyu | 22 |
| chain:スガキヤ | tonkotsu | 19 |
| word:ちゃんぽん | other | 17 |
| chain:武蔵家 | iekei | 17 |
| chain:伝丸 | miso | 17 |
| chain:どさん子 | miso | 16 |
| chain:さんぱち | miso | 15 |
| chain:東京油組総本店 | other | 14 |
| chain:らあめん花月 | tonkotsu | 14 |
| chain:ラーメン横綱 | tonkotsu | 14 |
| chain:暖暮 | tonkotsu | 13 |
| cuisine:tsukemen | tsukemen | 13 |
| word:担々 | tantan | 13 |
| chain:魂心家 | iekei | 13 |
| word:つけめん | tsukemen | 13 |
| chain:蒙古タンメン中本 | tantan | 13 |
| chain:舎鈴 | tsukemen | 13 |
| chain:ラーメン豚山 | jiro | 13 |
| chain:おおぎやラーメン | miso | 13 |
| word:塩らーめん | shio | 12 |
| chain:AFURI | shio | 12 |
| chain:ニュータンタンメン | tantan | 12 |
| word:中華蕎麦 | shoyu | 11 |
| chain:塩元帥 | shio | 11 |
| chain:希望軒 | tonkotsu | 11 |
| word:タンタン | tantan | 11 |
| chain:せい家 | iekei | 11 |
| chain:三豊麺 | tsukemen | 11 |
| word:醤油 | shoyu | 11 |
| word:辛麺 | tantan | 10 |
| chain:田中そば店 | shoyu | 10 |
| chain:町田商店 | iekei | 10 |
| word:久留米 | tonkotsu | 9 |
| chain:ばんから | tonkotsu | 9 |
| chain:元祖油堂 | other | 9 |
| chain:きりん寺 | other | 8 |
| word:尾道ラーメン | shoyu | 8 |
| chain:三田製麺所 | tsukemen | 8 |
| chain:歌志軒 | other | 8 |
| chain:新福菜館 | shoyu | 8 |
| chain:日月堂 | miso | 8 |
| chain:桝元 | tantan | 7 |
| conflict | unknown | 7 |
| chain:桂花ラーメン | tonkotsu | 7 |
| word:徳島ラーメン | tonkotsu | 7 |
| chain:ラーメン大桜 | iekei | 7 |
| chain:博多風龍 | tonkotsu | 7 |
| cuisine:iekei | iekei | 7 |
| chain:第一旭 | shoyu | 7 |
| chain:ジャンクガレッジ | other | 7 |
| word:旭川ラーメン | shoyu | 6 |
| chain:どさんこ | miso | 6 |
| word:札幌ラーメン | miso | 6 |
| word:tantan | tantan | 6 |
| chain:つじ田 | tsukemen | 6 |
| chain:王道家 | iekei | 6 |
| chain:梅光軒 | shoyu | 6 |
| chain:壱八家 | iekei | 6 |
| chain:味千拉麺 | tonkotsu | 5 |
| word:鶏白湯 | toripaitan | 5 |
| word:まぜそば | other | 5 |
| word:熊本ラーメン | tonkotsu | 5 |
| word:にぼし | niboshi | 5 |
| word:札幌らーめん | miso | 5 |
| chain:山頭火 | shio | 5 |
| chain:立川マシマシ | jiro | 5 |
| chain:俺の生きる道 | jiro | 5 |
| chain:キラメキノトリ | toripaitan | 5 |
| chain:河童ラーメン | tonkotsu | 5 |
| cuisine:tonkotsu | tonkotsu | 4 |
| chain:一幸舎 | tonkotsu | 4 |
| chain:一九ラーメン | tonkotsu | 4 |
| word:担担 | tantan | 4 |
| word:支那ソバ | shoyu | 4 |
| word:tsukemen | tsukemen | 4 |
| chain:横濱家 | iekei | 4 |
| word:鹿児島ラーメン | tonkotsu | 3 |
| chain:長浜ナンバーワン | tonkotsu | 3 |
| word:坦々 | tantan | 3 |
| word:尾道らーめん | shoyu | 3 |
| chain:豚山 | jiro | 3 |
| word:塩ラーメン | shio | 3 |
| chain:煮干しラーメン山岡家 | niboshi | 3 |
| word:佐野ラーメン | shoyu | 3 |
| chain:杉田家 | iekei | 3 |
| chain:壱六家 | iekei | 3 |
| chain:大桜 | iekei | 2 |
| chain:博多一幸舎 | tonkotsu | 2 |
| word:和歌山らーめん | tonkotsu | 2 |
| chain:千里眼 | jiro | 2 |
| chain:六厘舎 | tsukemen | 2 |
| chain:用心棒 | jiro | 2 |
| word:tonkotsu | tonkotsu | 2 |
| chain:成都正宗担々麺 | tantan | 2 |
| word:miso ramen | miso | 2 |
| chain:環2家 | iekei | 2 |
| chain:虎と龍 | tonkotsu | 2 |
| cuisine:iekei_ramen | iekei | 2 |
| word:汁なし | other | 1 |
| chain:博多川端どさんこ | tonkotsu | 1 |
| chain:野郎ラーメン | jiro | 1 |
| chain:やすべえ | tsukemen | 1 |
| word:富山ブラック | shoyu | 1 |
| word:函館らーめん | shio | 1 |
| word:坦坦 | tantan | 1 |
| word:塩生姜 | shio | 1 |
| word:函館ラーメン | shio | 1 |
| word:niboshi | niboshi | 1 |
| chain:味噌ラーメン山岡家 | miso | 1 |
| word:中華ソバ | shoyu | 1 |
| cuisine:tantanmen | tantan | 1 |
| word:ツケメン | tsukemen | 1 |
| word:ミソ | miso | 1 |
| chain:吉村家 | iekei | 1 |
| word:白河ラーメン | shoyu | 1 |
| word:mazesoba | other | 1 |

## 6. 無作為に選んだ 50 店（1回目・seed 1）

| # | 店名 | 判定 | 決め手 |
|---:|---|---|---|
| 1 | 魁力屋 | shoyu | chain:魁力屋 |
| 2 | らあめん花月 | tonkotsu | chain:らあめん花月 |
| 3 | 大勝軒 | tsukemen | chain:大勝軒 |
| 4 | AFURI | shio | chain:AFURI |
| 5 | 成都正宗担々麺 つじ田 | tantan | chain:成都正宗担々麺 |
| 6 | とろこく味噌らーめん みそや源兵衛 西多賀店 | miso | word:味噌 |
| 7 | 天下一品 | toripaitan | chain:天下一品 |
| 8 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 9 | 中華そばやまさ | shoyu | word:中華そば |
| 10 | 函館らーめん しお貫 | shio | word:函館らーめん |
| 11 | どうとんぼり神座 | shoyu | chain:神座 |
| 12 | 油そば研究所アブラボ | other | word:油そば |
| 13 | 博多屋台つぼちゃん | tonkotsu | word:博多 |
| 14 | 白鷺 | shoyu | word:中華そば |
| 15 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 16 | ラーメン魁力屋 | shoyu | chain:魁力屋 |
| 17 | 横浜家系ラーメン 瑞穂大和家 | iekei | word:家系 |
| 18 | 天下一品 | toripaitan | chain:天下一品 |
| 19 | 九州ラーメン博多っ子 | tonkotsu | word:博多 |
| 20 | さんぱち | miso | chain:さんぱち |
| 21 | 焼きあご煮干しらぁめん 碧猫 | niboshi | word:煮干 |
| 22 | ラー麺ずんどう屋 | tonkotsu | chain:ずんどう屋 |
| 23 | 塩らーめん嵐家 | shio | word:塩らーめん |
| 24 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 25 | ちゃんぽん専門店CAVOLO | other | word:ちゃんぽん |
| 26 | 来来亭 | shoyu | chain:来来亭 |
| 27 | 横浜家系ラーメン天来家 | iekei | word:家系 |
| 28 | 博多ラーメンはかたや | tonkotsu | word:博多 |
| 29 | 家系 あってりラーメン | iekei | word:家系 |
| 30 | 中華そば まるたま | shoyu | word:中華そば |
| 31 | 丸源ラーメン | shoyu | chain:丸源 |
| 32 | 中華そば正善 | shoyu | word:中華そば |
| 33 | 麺場 田所商店 佐倉店 | miso | chain:田所商店 |
| 34 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 35 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 36 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 37 | 来来亭 | shoyu | chain:来来亭 |
| 38 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 39 | ラーメン山岡家 | tonkotsu | chain:山岡家 |
| 40 | 大勝軒 | tsukemen | chain:大勝軒 |
| 41 | つけ麺屋　司郎 | tsukemen | word:つけ麺 |
| 42 | AFURI | shio | chain:AFURI |
| 43 | とんこつ道 | tonkotsu | word:とんこつ |
| 44 | ラーメンさんぱち | miso | chain:さんぱち |
| 45 | ラーメン山岡家 | tonkotsu | chain:山岡家 |
| 46 | 丸源ラーメン | shoyu | chain:丸源 |
| 47 | 中華そば 錦 | shoyu | word:中華そば |
| 48 | 中華そば 陽気 | shoyu | word:中華そば |
| 49 | 博多金龍 | tonkotsu | word:博多 |
| 50 | 中華そば 甲斐 | shoyu | word:中華そば |

## 7. 無作為に選んだ 50 店（2回目・seed 7）

| # | 店名 | 判定 | 決め手 |
|---:|---|---|---|
| 1 | 一風堂 | tonkotsu | chain:一風堂 |
| 2 | 博多一合 | tonkotsu | word:博多 |
| 3 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 4 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 5 | ラーメンショップ | tonkotsu | chain:ラーメンショップ |
| 6 | 壱角家 | iekei | chain:壱角家 |
| 7 | くるまやラーメン | miso | chain:くるまやラーメン |
| 8 | 郡山大勝軒 | tsukemen | chain:大勝軒 |
| 9 | ラーメンショップ KANTOチェーン野間店 | tonkotsu | chain:ラーメンショップ |
| 10 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 11 | 喜多方ラーメン 坂内 | shoyu | chain:喜多方ラーメン |
| 12 | 一風堂 | tonkotsu | chain:一風堂 |
| 13 | らぁめん花月嵐 | tonkotsu | chain:花月嵐 |
| 14 | 長浜らぁめん 小太郎 | tonkotsu | word:長浜 |
| 15 | 丸源ラーメン | shoyu | chain:丸源 |
| 16 | 中華そば さくら | shoyu | word:中華そば |
| 17 | 来来亭 | shoyu | chain:来来亭 |
| 18 | 伝丸 | miso | chain:伝丸 |
| 19 | ラーメン山岡家 | tonkotsu | chain:山岡家 |
| 20 | 元祖ニュータンタンメン本舗 | tantan | chain:ニュータンタンメン |
| 21 | 伝丸 さがみ野店 | miso | chain:伝丸 |
| 22 | ラーメンショップ 高鍋本店 | tonkotsu | chain:ラーメンショップ |
| 23 | ラーメン魁力屋 | shoyu | chain:魁力屋 |
| 24 | 来来亭 | shoyu | chain:来来亭 |
| 25 | 味噌ラーメン | miso | word:味噌 |
| 26 | 煮干し中華蕎麦 舞 〜Mau〜 | niboshi | word:煮干 |
| 27 | 熊本ラーメン専門店 黒亭 力合店 | tonkotsu | word:熊本ラーメン |
| 28 | 横浜家系ラーメン 大原家 | iekei | word:家系 |
| 29 | 博多ラーメン　長浜や | tonkotsu | word:博多 |
| 30 | 一幸舎 | tonkotsu | chain:一幸舎 |
| 31 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 32 | ラーメン 壱六家 | iekei | chain:壱六家 |
| 33 | 喜多方ラーメン坂内 | shoyu | chain:喜多方ラーメン |
| 34 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 35 | 幸楽苑加須店 | shoyu | chain:幸楽苑 |
| 36 | 来来亭 | shoyu | chain:来来亭 |
| 37 | ラーメン二郎 | jiro | chain:ラーメン二郎 |
| 38 | ラーメン山岡家 | tonkotsu | chain:山岡家 |
| 39 | 横浜ラーメン武蔵家 | iekei | chain:武蔵家 |
| 40 | 幸楽苑 | shoyu | chain:幸楽苑 |
| 41 | 天下一品 | toripaitan | chain:天下一品 |
| 42 | 天下一品 | toripaitan | chain:天下一品 |
| 43 | ラーメン環2家 | iekei | chain:環2家 |
| 44 | 一風堂 | tonkotsu | chain:一風堂 |
| 45 | ラーメン豚山 | jiro | chain:ラーメン豚山 |
| 46 | 塩元帥 | shio | chain:塩元帥 |
| 47 | 三田製麺所 阿佐ヶ谷店 | tsukemen | chain:三田製麺所 |
| 48 | 第一旭 | shoyu | chain:第一旭 |
| 49 | 家系ラーメン 頂㐂家 | iekei | word:家系 |
| 50 | 近江ちゃんぽん | other | word:ちゃんぽん |

## 8. チェーン名のあとに別の店名が続く店（QA 7回目の低2・2026-11-29）

「らあめん花月園」が「らあめん花月」（花月嵐の旧名）に当たって豚骨になっていた。チェーン名のすぐあとに続く文字で別の店を除く仕組み（genre-rules.json の chainNotFollowedBy）を足した。

- 洗い出し：genre-coverage.mjs で、チェーン名のあとに文字が続く店（「〇〇店」で終わる支店名・空白やかっこで区切られたものは除く）を全部出して見た
- 別の店として除いたもの：「らあめん花月」＋「園」（らあめん花月園）、「丸源」＋「商店」（丸源商店）、「横濱家」＋「系」（横濱家系ラーメン〇〇家。チェーンの横濱家ではない。「家系」の言葉で家系のまま）
- そのままにしたもの：下の表の店は、同じチェーンの支店・系列（王道家直系、ニュータンタンメン本舗、喜多方ラーメン〇〇、大勝軒〇〇、ラーメンショップ〇〇など）か、チェーン名に「ラーメン」が続くだけのもの
- この変更で未判定は 2 店増えた（6,175 → 6,177。68.6% のまま）

チェーン名のあとに文字が続く店（「〇〇店」で終わる支店名は除く。別の店なら genre-rules.json の chainNotFollowedBy に足す）

| ルール | 店名 |
|---|---|
| chain:丸源 | 丸源ラーメン |
| chain:ラーメンショップ | ラーメンショップ桑山 / うまいやばいラーメンショップ八峯 / ラーメンショップ○化 / ラーメンショップr150 / ラーメンショップ椿 / ラーメンショップ下瀬谷 / ラーメンショップ大和 / ラーメンショップ練間 / ラーメンショップ太郎 / 新ラーメンショップ～本部～ / ラーメンショップ弘前 |
| chain:どさんこ | どさんこ大将 / どさんこラーメン |
| chain:天下一品 | 天下一品ラーメン |
| chain:壱角家 | 横浜家系壱角家ラーメン |
| chain:喜多方ラーメン | 喜多方ラーメン坂内 / 喜多方ラーメン高蔵 / 喜多方ラーメン来夢 / 喜多方ラーメン上海 / 喜多方ラーメン大安食堂 |
| chain:どさん子 | どさん子大将 / 札幌ラーメン どさん子娘 / どさん子ラーメン |
| chain:AFURI | afuri辛紅 新宿サブナード |
| chain:王道家 | 王道家直系 / 王道家直系 我道家 / 王道家直伝 との丸家 / 家系ラーメン 王道家直系 環家 |
| chain:ニュータンタンメン | 元祖ニュータンタンメン本舗 / ニュータンタンメン本舗 / ニュータンタンメンきんけ |
| chain:河童ラーメン | 河童ラーメン本舗 |
| chain:大勝軒 | 大勝軒てつ / 大勝軒まるいち |
| chain:俺の生きる道 | 俺の生きる道w |
| chain:東京油組総本店 | 東京油組総本店大宮組 |
| chain:蒙古タンメン中本 | 蒙古タンメン中本川越 |
