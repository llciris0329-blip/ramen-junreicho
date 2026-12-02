import { createInsetGate, SAT_FALLBACK_MS, SAT_SETTLE_MS } from '../../src/js/ads-policy.js';
const out = [];
// E1: 本当にずっと 0 のまま（戻らない）→ 5 秒で基準替え（直したあとも）
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  out.push(['E1 戻らない', g.wait(0, 24, 20000), g.wait(0, 24, 24999), g.wait(0, 24, 25000)]); }
// E2: C のあと、2回目もずっと戻らない → 2回目から数えて 5 秒で基準替え
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000); g.wait(0, 24, 20000); g.note(24, 20800); g.note(0, 60000);
  out.push(['E2 C→戻らない', g.wait(0, 24, 80000), g.wait(0, 24, 84999), g.wait(0, 24, 85000)]); }
// E3: 合わない値どうし（0 と 10）で行き来 → ずれ始めは消えない。最後の変化から 1 秒＋最初のずれから 5 秒で基準替え
{ const g = createInsetGate(); g.note(24, 0);
  const r = []; let t = 10000; g.note(0, t); r.push(g.wait(0, 24, t));
  for (let i = 1; i <= 8; i++) { t += 700; const h = i % 2 ? 10 : 0; g.note(h, t); r.push([t, g.wait(h, 24, t)]); }
  r.push([t + 999, g.wait(0, 24, t + 999)]); r.push([t + 1000, g.wait(0, 24, t + 1000)]);
  out.push(['E3 0/10 行き来', ...r]); }
// E4: placed が null（まだ置いていない）→ いつも待ちなし・adopt なし。note は placed=null のとき何もしない
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  out.push(['E4 placed null', g.wait(0, null, 1500), g.wait(0, null, 3000), g.wait(24, undefined, 3100)]); }
// E5: 置いた値に戻って、すぐまたずれる（1回の待ちの中で 24→0）→ 数え直し
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  const a = g.wait(0, 24, 20000); g.note(24, 23000); g.note(0, 23500);
  out.push(['E5 戻ってまたずれ', a, g.wait(0, 24, 24600), g.wait(0, 24, 28499), g.wait(0, 24, 28500)]); }
// E6（残り）：基準を替えた（adopt）あと、mismatchSince は消えない。次に wait が呼ばれる前の note は古い placed（24）で比べる。
// 次の広告を閉じた直後の値が、古い基準(24)でも新しい基準(0)でもない値（例 48）だと、前の時刻が残って待たずに替える
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  g.wait(0, 24, 20000); const ad = g.wait(0, 24, 25000); // adopt → アプリは placedSat=0 にする
  g.note(0, 26000); g.note(48, 60000);                  // 次の広告を閉じた直後 48
  out.push(['E6 adopt 後に3つ目の値', ad, g.wait(48, 0, 60000), g.wait(48, 0, 61000)]); }
for (const o of out) console.log(JSON.stringify(o));
