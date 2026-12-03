#!/bin/zsh
# 使い方: ./shot.sh <名前>  エミュレーターの画面を <名前>.png（原寸）に保存し、確認用に縮小版を作業用フォルダへ
adb exec-out screencap -p > "$1.png"
python3 -c "from PIL import Image;Image.open('$1.png').resize((432,960)).save('/private/tmp/claude-501/-Volumes-Untitled/1e452ad0-c39f-4cfa-8ae1-e44b9f3c1312/scratchpad/s.png')"
