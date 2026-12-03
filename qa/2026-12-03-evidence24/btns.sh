#!/bin/zsh
# 見えているボタン・リンクの文字を並べる
node cdp.mjs '[...document.querySelectorAll("button,a,[role=button]")].filter(b=>b.getClientRects().length).map(b=>(b.textContent.trim()||b.getAttribute("aria-label")||"").slice(0,25)).join(" / ")'
