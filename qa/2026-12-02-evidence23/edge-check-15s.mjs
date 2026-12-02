// 22回目の B・E1〜E6 を 15 秒（SAT_FALLBACK_MS）に合わせて読み直す。時刻は SAT_FALLBACK_MS から作る
import { createInsetGate, SAT_FALLBACK_MS as F } from '../../src/js/ads-policy.js';
const out = [['SAT_FALLBACK_MS', F]];
// B：戻らないまま → ずれ始め(20000)から F ちょうどで adopt、その 1ms 前は待つ
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000);
  out.push(['B 戻らない', g.wait(0, 24, 20000), g.wait(0, 24, 24999), g.wait(0, 24, 25000), g.wait(0, 24, 20000 + F - 1), g.wait(0, 24, 20000 + F)]); }
// 22回目の実測（閉じて 12.88 秒で 24 に戻る）を流す：0.27 秒から 200ms ごとに wait、12.88 秒で 24
{ const g = createInsetGate(); g.note(24, -60000); g.note(0, -30000);
  let adoptAt = null, showAt = null;
  for (let t = 270; t <= 40000; t += 200) { const h = t >= 12880 ? 24 : 0; const r = g.wait(h, 24, t);
    if (r.adopt && adoptAt === null) adoptAt = t; if (r.wait === 0 && showAt === null) { showAt = t; break; } }
  out.push(['22回目の実測 12.88s で戻る', { adoptAt, showAt }]); }
// 戻るのが F より遅い（20 秒）→ F で adopt（この端末では 0 を基準に出る。ここは残る）
{ const g = createInsetGate(); g.note(24, -60000); g.note(0, -30000);
  let adoptAt = null; for (let t = 270; t <= 40000; t += 200) { const h = t >= 20000 ? 24 : 0; const r = g.wait(h, 24, t); if (r.adopt) { adoptAt = t; break; } }
  out.push(['20s で戻る', { adoptAt }]); }
// E2：C のあと 2 回目もずっと戻らない → 2回目から F
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000); g.wait(0, 24, 20000); g.note(24, 20800); g.note(0, 60000);
  out.push(['E2', g.wait(0, 24, 80000), g.wait(0, 24, 80000 + F - 1), g.wait(0, 24, 80000 + F)]); }
// E3：0/10 行き来。最初のずれから F、最後の変化から 1 秒
{ const g = createInsetGate(); g.note(24, 0); let t = 10000; g.note(0, t); g.wait(0, 24, t);
  for (let i = 1; i <= 8; i++) { t += 700; const h = i % 2 ? 10 : 0; g.note(h, t); g.wait(h, 24, t); }
  out.push(['E3', g.wait(0, 24, 10000 + F - 1), g.wait(0, 24, 10000 + F)]); }
// E6：adopt 後に3つ目の値 → 前の時刻が残って待たずに替える（低・既知）
{ const g = createInsetGate(); g.note(24, 0); g.note(0, 1000); g.wait(0, 24, 20000); const ad = g.wait(0, 24, 20000 + F);
  g.note(0, 40000); g.note(48, 60000); out.push(['E6', ad, g.wait(48, 0, 60000), g.wait(48, 0, 61000)]); }
for (const o of out) console.log(JSON.stringify(o));
