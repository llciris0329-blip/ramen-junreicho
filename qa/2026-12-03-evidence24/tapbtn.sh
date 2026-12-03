#!/bin/zsh
# 使い方: ./tapbtn.sh <ボタンの文字（正規表現）>  見えているボタンを WebView で探して、その中心を adb で押す
xy=$(node cdp.mjs "(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&new RegExp('$1').test(b.textContent.trim())).pop();if(!b)return 'none';const r=b.getBoundingClientRect();return Math.round((r.x+r.width/2)*devicePixelRatio)+' '+Math.round((r.y+r.height/2)*devicePixelRatio)})()")
echo "$1 -> $xy"; [ "$xy" = none ] && exit 1; adb shell input tap ${=xy}
