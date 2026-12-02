import { createInsetGate, createTouchTracker } from '/Volumes/Untitled/ai-app-company/projects/ramen-app/src/js/ads-policy.js';
const out = [];
// A: 通常（閉じて sat=0、1.5s で 24 に戻る）
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000); // 広告の表示中に 0
  const r1 = g.wait(0, 24, 20000); const r2 = g.wait(24, 24, 21500); const r3 = g.wait(24, 24, 22500);
  out.push(['A 通常', r1, r2, r3]); }
// B: 戻らないまま 5 秒
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  out.push(['B 5秒で基準替え', g.wait(0, 24, 20000), g.wait(0, 24, 24900), g.wait(0, 24, 25000)]); }
// C: 前回のずれ（待ちの途中でバナー不要になり、wait が一致の値で呼ばれないまま）→ 次の広告
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  const a = g.wait(0, 24, 20000);     // 1回目の広告を閉じた直後（ずれ。mismatchSince=20000）
  g.note(24, 20800);                  // そのあと 24 に戻ったが、ダイアログ等で want=false のため wait は呼ばれない（note だけ）
  g.note(0, 60000);                   // 2回目の全画面広告（表示中に 0）
  const b = g.wait(0, 24, 80000);     // 2回目を閉じた直後
  out.push(['C 前回の mismatchSince が残る', a, b]); }
// D: 指を置いたままのスクロール
{ const t = createTouchTracker(); t.note('pointerdown', { pointerId: 1 }, 0); t.note('touchstart', { touches: 1 }, 0); t.note('pointercancel', { pointerId: 1 }, 300);
  const w1 = t.wait(1300); t.note('touchmove', { touches: 1 }, 2000); const w2 = t.wait(4000); const w3 = t.wait(5400); const w4 = t.wait(7100);
  t.note('touchend', { touches: 0 }, 8000); out.push(['D scroll', w1, w2, w3, w4, t.wait(8500), t.wait(9000)]); }
for (const o of out) console.log(JSON.stringify(o));
