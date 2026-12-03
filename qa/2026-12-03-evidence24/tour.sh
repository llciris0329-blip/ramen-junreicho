#!/bin/zsh
# 使い方: ./tour.sh <接頭辞>  タブ5つ・設定・プライバシーポリシー・店の詳細・記録の詳細・記録を直す・店を選ぶ・店を追加 を開いて、写真と題の調べを残す
P=$1
summ() { python3 -c "import json,sys;d=json.loads(sys.stdin.read());print(d['label'],d['w'],'font',d['fontLoaded'],[(t['text'],t['ff'][:6],t['missing'],'OVER' if t['overflow'] else 'ok',t['h']) for t in d['titles']][-1:])"; }
for t in 地図 リスト 記録 図鑑 おみくじ; do ./jsclick.sh "^$t\$" >/dev/null; sleep 3; ./shot.sh $P-tab-$t; node titles.mjs $P-tab-$t | summ; done
./jsclick.sh '^設定$' >/dev/null; sleep 3; ./shot.sh $P-settings; node titles.mjs $P-settings | summ
./jsclick.sh '^プライバシーポリシー$' >/dev/null; sleep 4; ./shot.sh $P-privacy; node titles.mjs $P-privacy | summ
adb shell input keyevent KEYCODE_BACK; sleep 1.5; adb shell input keyevent KEYCODE_BACK; sleep 1.5
./jsclick.sh '^記録$' >/dev/null; sleep 2
node cdp.mjs '(()=>{const e=[...document.querySelectorAll(".screen:not([hidden]) [data-rec], .rec-card, .rec-tile, [data-record]")].find(e=>e.getClientRects().length);if(!e)return "none";e.click();return "ok"})()'
sleep 3; ./shot.sh $P-record-detail; node titles.mjs $P-record-detail | summ
./jsclick.sh '編集する' >/dev/null; sleep 3; ./shot.sh $P-record-fix; node titles.mjs $P-record-fix | summ
./jsclick.sh '^変える$' >/dev/null; sleep 3; ./shot.sh $P-shop-pick; node titles.mjs $P-shop-pick | summ
./jsclick.sh '自分で店を追加する' >/dev/null; sleep 3; ./shot.sh $P-shop-add; node titles.mjs $P-shop-add | summ
for i in 1 2 3 4; do adb shell input keyevent KEYCODE_BACK; sleep 1.5; done
