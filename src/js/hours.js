// OSM の営業時間（opening_hours）を読んで「営業中／準備中／営業時間不明」を出す。
// よく使われる書き方だけに対応する（曜日と時刻・24/7・off・日をまたぐ時刻）。読めない書き方（祝日だけの指定・月・日の出など）は「不明」にする。
// 時刻は端末の時刻（日本で使う前提）。
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']; // 月曜が 0

function normalize(s) {
  return String(s || '')
    .replace(/[：]/g, ':').replace(/[〜～~－–—]/g, '-').replace(/[，、]/g, ',').replace(/[；]/g, ';')
    .replace(/\s+/g, ' ').trim();
}
const toMin = t => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && Number(m[1]) <= 48 ? v : null;
};

// 曜日の指定（Mo-Fr,Sa など）→ 曜日の番号の集合。読めなければ null。PH（祝日）は判断できないので無視する
function parseDays(sel) {
  const out = new Set();
  let onlyPH = true;
  for (const part of sel.split(',')) {
    const p = part.trim();
    if (p === 'PH' || p === 'SH') continue;
    onlyPH = false;
    const r = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(p);
    if (!r) return null;
    const a = DAYS.indexOf(r[1]), b = r[2] ? DAYS.indexOf(r[2]) : a;
    for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; }
  }
  return onlyPH ? 'PH' : out;
}
// 時刻の指定（11:00-15:00,17:00-22:00）→ [[開始分, 終了分]]。終了が開始より前なら翌日まで（+24時間）
function parseTimes(sel) {
  const out = [];
  for (const part of sel.split(',')) {
    const r = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(part.trim());
    if (!r) return null;
    const a = toMin(r[1]); let b = toMin(r[2]);
    if (a === null || b === null) return null;
    if (b <= a) b += 24 * 60;
    out.push([a, b]);
  }
  return out;
}

// 営業時間の文字 → 曜日ごとの営業の時間帯（7日分）。読めなければ null
export function parseOpeningHours(text) {
  const s = normalize(text);
  if (!s) return null;
  if (s === '24/7') return DAYS.map(() => [[0, 24 * 60]]);
  // 対応していない書き方（月・年・日の出・第◯曜日・終わりの無い時刻・コメントなど）は読まない
  if (/\|\||sunrise|sunset|dawn|dusk|week|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\d{4}|"|\[|\+/.test(s)) return null;
  const week = DAYS.map(() => null); // null = まだ決まっていない
  let any = false;
  for (const raw of s.split(';')) {
    const rule = raw.trim();
    if (!rule) continue;
    const m = /^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:\s*,\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)?\s*(.*)$/.exec(rule);
    if (!m) return null;
    const daySel = m[1] ? m[1].replace(/\s/g, '') : '';
    const rest = m[2].trim();
    let days = daySel ? parseDays(daySel) : new Set([0, 1, 2, 3, 4, 5, 6]);
    if (days === null) return null;
    if (days === 'PH') continue; // 祝日だけの決まりは判断できないので使わない
    let intervals;
    if (/^(off|closed)$/i.test(rest)) intervals = [];
    else if (rest === '24/7' || rest === '00:00-24:00') intervals = [[0, 24 * 60]];
    else if (!rest) return null; // 曜日だけで時刻が無い
    else { intervals = parseTimes(rest.replace(/\s/g, '')); if (!intervals) return null; }
    for (const d of days) week[d] = intervals;
    any = true;
  }
  if (!any) return null;
  return week.map(v => v || []); // 書かれていない曜日は休み（OSM の決まり）
}

const cache = new Map(); // 同じ文字を何度も読まないように（絞り込みのたびに全店を調べるため）
function parsedCached(text) {
  if (!text) return null;
  if (!cache.has(text)) cache.set(text, parseOpeningHours(text));
  return cache.get(text);
}
// いまの状態：'open'（営業中）／'closed'（準備中）／'unknown'（営業時間不明）
export function openStatus(text, now = new Date()) {
  const week = parsedCached(text);
  if (!week) return 'unknown';
  const day = (now.getDay() + 6) % 7; // 月曜 0
  const min = now.getHours() * 60 + now.getMinutes();
  if (week[day].some(([a, b]) => min >= a && min < b)) return 'open';
  const prev = (day + 6) % 7; // 前日の深夜営業の続き
  if (week[prev].some(([a, b]) => b > 24 * 60 && min < b - 24 * 60)) return 'open';
  return 'closed';
}
export const OPEN_LABEL = { open: '営業中', closed: '準備中', unknown: '営業時間不明' };
