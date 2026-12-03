#!/bin/zsh
# 使い方: ./jsclick.sh <文字（正規表現）>  見えているボタン・リンクを JS の click() で押す（画面の外にあってもよい）
node cdp.mjs "(()=>{const b=[...document.querySelectorAll('button,a,[role=button]')].filter(b=>b.getClientRects().length&&new RegExp('$1').test((b.textContent.trim()||b.getAttribute('aria-label')||''))).pop();if(!b)return 'none';b.click();return 'clicked'})()"
