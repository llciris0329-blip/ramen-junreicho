#!/bin/zsh
# 使い方: ./close-and-watch.sh <名前> <×のx> <×のy> [秒]
# × を押して、そのあと約 N 秒、画面写真を撮り続ける（ファイル名は × を押してからのミリ秒）。最後にアプリの記録（adDebug）を保存
L=$1; X=$2; Y=$3; N=${4:-25}
mkdir -p $L
off=$(node cdp.mjs 'Date.now()'); h0=$(python3 -c 'import time;print(int(time.time()*1000))'); echo "emu_minus_host_ms $((off-h0))" > $L/clock.txt
t0=$(python3 -c 'import time;print(int(time.time()*1000))'); adb shell input tap $X $Y
echo "host_close_ms $t0" >> $L/clock.txt
while true; do now=$(python3 -c 'import time;print(int(time.time()*1000))'); d=$((now-t0)); [ $d -gt $((N*1000)) ] && break
  adb exec-out screencap -p > $L/$(printf %05d $d).png; done
node cdp.mjs 'JSON.stringify(__rj.adDebug())' > $L/trace.json
