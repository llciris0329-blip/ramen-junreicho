// 記録一覧の見せ方（写真グリッド・リスト・お店ごと・カレンダー）のための並べ替え。画面に依存しない（tools/test.mjs で確かめる）
export const VIEW_MODES = ['grid', 'list', 'shop', 'calendar'];
export const VIEW_LABELS = { grid: '写真', list: 'リスト', shop: 'お店ごと', calendar: 'カレンダー' };

const byNewest = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '') || (b.createdAt || 0) - (a.createdAt || 0);

// 月ごと（新しい順）：[{ key: '2026-11', label: '2026年11月', records }]
export function groupByMonth(records) {
  const map = new Map();
  for (const r of [...records].sort(byNewest)) {
    const key = (r.date || '').slice(0, 7);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  return [...map].map(([key, list]) => ({ key, label: `${Number(key.slice(0, 4))}年${Number(key.slice(5, 7))}月`, records: list }));
}
// お店ごと（最後に行った日が新しい順）：[{ shopId, shopName, count, last, cover（写真のある最新の記録）, records }]
export function groupByShop(records) {
  const map = new Map();
  for (const r of [...records].sort(byNewest)) {
    const key = r.shopId || `name:${r.shopName}`;
    if (!map.has(key)) map.set(key, { shopId: r.shopId, shopName: r.shopName, count: 0, last: r.date, cover: null, records: [] });
    const g = map.get(key);
    g.count++; g.records.push(r);
    if (!g.cover && r.photos && r.photos.length) g.cover = r;
  }
  return [...map.values()];
}
// 月のカレンダー：週ごとの配列（月曜はじまり）。各日は { date: 'YYYY-MM-DD', day, inMonth, records }
export function calendarMonth(year, month, records) {
  const pad = n => String(n).padStart(2, '0');
  const byDate = new Map();
  for (const r of records) { if (!byDate.has(r.date)) byDate.set(r.date, []); byDate.get(r.date).push(r); }
  const first = new Date(year, month - 1, 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  const weeks = [];
  const d = new Date(start);
  do {
    const week = [];
    for (let i = 0; i < 7; i++) {
      const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      week.push({ date, day: d.getDate(), inMonth: d.getMonth() === month - 1, records: byDate.get(date) || [] });
      d.setDate(d.getDate() + 1);
    }
    weeks.push(week);
  } while (d.getMonth() === month - 1);
  return weeks;
}
