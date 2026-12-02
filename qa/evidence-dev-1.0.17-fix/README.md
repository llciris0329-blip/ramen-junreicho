# 1.0.17 修正（審査8回目 必ず1／QA 20回目 低-1・低-2）のエンジニアの確認

- 端末：エミュレーター emulator-5554（API 36・1080×2400・ジェスチャー）。デバッグ版（テスト広告）`release/ramen-junreicho-1.0.17-18-debug.apk`（SHA-256 28fe3d0c…a1c1）
- 記録のとり方：WebView の中で `--sat`（見えない箱の高さ。ResizeObserver と 50ms ごと）・AdMob への呼び出し（`Capacitor.nativePromise`）・指のイベントを時刻つきで残し、アプリ自身の記録（`adDebug().trace`。デバッグ版だけ）と合わせた。同時に `screenrecord` で録画
- これはエンジニアの確認。QA の確認は別に行うこと

| 確かめたこと | 結果 | ファイル |
|---|---|---|
| 全画面広告を × で閉じる | 閉じてから `--sat` が 24 に戻るまで 716ms。バナーの出し直し（resumeBanner）は戻ってから 1,001ms 後。戻る前の呼び出しは 0 回 | `interstitial-timeline.txt`・`interstitial-close.mp4`・`interstitial-close-contact-4fps.png` |
| 同（1回目のビルド） | 戻るまで 1,633ms（以前の「閉じて1秒」だけなら、ずれている間に出ていた）。出し直しは戻ってから 1,389ms 後 | `interstitial-timeline-run1-firstbuild.txt` |
| リワード広告を最後まで見て × で閉じる | 戻るまで 596ms。出し直しは戻ってから 1,001ms 後 | `rewarded-timeline.txt`・`rewarded-close.mp4`・`rewarded-close-contact-4fps.png` |
| 設定の「←」を指でタップして戻り、すぐ指を置いて約5秒ゆっくりスクロール | pointercancel（348ms）では出さず、指を離した touchend（5,368ms）の 1,002ms 後に出した | `scroll-timeline.txt`・`scroll-finger-held.mp4` |

- 連写（`*-contact-4fps.png`、0.25 秒ごと）：閉じた直後はステータスバーが無く上の帯が上にずれている → ステータスバーが戻って上の帯が下がる → そのあとでバナーがステータスバーの下に出る。バナーが上の帯に重なったコマは無い
- 気になった点：1回目のビルド（記録の仕組みが今より粗い）のリワード広告で、録画側の記録では「戻ってから 662ms で出し直し」に見えた回が1回あった。アプリ自身の記録を足した今のビルドでは、全画面広告・リワード広告とも「戻ってから 1,000ms」で一致した。エミュレーターがとても重かった（画面写真1枚に 1〜10 秒）ので、録画側の記録の遅れと見ているが、QA でもう一度確かめてほしい
- 閉じたときに `SystemBars.show()` を呼ぶ案は、呼ぶ／呼ばないを交互に比べて、戻るまでの時間がどちらも 0.3〜3 秒で確かな差が無かったので入れていない（spec 23章）
