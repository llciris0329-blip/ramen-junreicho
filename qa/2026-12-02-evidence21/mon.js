if (window.__qa) { window.__qa.log = []; window.__qa.t0 = Date.now(); return 'reset'; }
const q = window.__qa = { log: [], t0: Date.now() };
const L = s => q.log.push([Date.now(), s]);
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:var(--sat);visibility:hidden;pointer-events:none';
document.body.appendChild(probe);
let lastSat = null, lastTop = null, lastShown = null;
const barTop = () => { const bars = [...document.querySelectorAll('.appbar,.page-bar')].filter(e => e.offsetParent !== null || getComputedStyle(e).position==='fixed'); let best=null; for (const e of bars){const r=e.getBoundingClientRect(); if(r.width>0&&r.height>0){ if(best===null||r.top<best) best=r.top; }} return best; };
const tick = () => {
  const s = probe.getBoundingClientRect().height;
  if (s !== lastSat) { L('sat=' + s); lastSat = s; }
  let t = null; try { const a = document.elementFromPoint(200, 0); } catch {}
  const d = window.__rj && window.__rj.adDebug && window.__rj.adDebug();
  if (d && d.bannerShown !== lastShown) { L('bannerShown=' + d.bannerShown + ' sat=' + s); lastShown = d.bannerShown; }
};
new ResizeObserver(tick).observe(probe);
setInterval(tick, 50);
const C = window.Capacitor;
const orig = C.nativePromise.bind(C);
C.nativePromise = (p, m, o) => { if (p === 'AdMob') L(`AdMob.${m} sat=${probe.getBoundingClientRect().height}`); return orig(p, m, o); };
const origCb = C.nativeCallback && C.nativeCallback.bind(C);
for (const ev of ['pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel']) window.addEventListener(ev, e => L(ev + (e.touches ? ' touches=' + e.touches.length : '')), true);
return 'installed';
