// 記録の「トッピング」（全ジャンル向け・複数選べる）。並びは画面の順
export const TOPPINGS = ['味玉', 'チャーシュー', '海苔', 'メンマ', 'ねぎ', 'ほうれん草', 'もやし', 'にんにく', '背脂', 'バター', 'コーン', '辛味', 'ライス', '替え玉', '大盛り'];
export const sanitizeToppings = v => (Array.isArray(v) ? TOPPINGS.filter(t => v.includes(t)) : []);
// 価格（円・任意）：0〜10万円の整数。無ければ null
export const sanitizePrice = v => { const n = Math.round(Number(v)); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null; };
export const sanitizeTime = v => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
