#!/bin/zsh
# WebView の開発者ツールのソケットに 9333 をつなぎ直す（アプリを起動し直したら毎回）
adb forward --remove tcp:9333 2>/dev/null
s=$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | tail -1)
adb forward tcp:9333 localabstract:$s && echo $s
