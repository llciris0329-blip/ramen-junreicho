// genre-rules.json を使って、OSM の店にジャンルの目安を付ける。
// 調べる順：cuisine タグ → チェーン名（店名・brand に含まれるか）→ 店名のキーワード → 当たらなければ unknown
// キーワードは、当たったジャンルが1つだけのときに使う（2つ以上なら unknown。2026-11-29 CEO の判断）
export const GENRE_KEYS = ['iekei', 'shoyu', 'miso', 'shio', 'tonkotsu', 'toripaitan', 'jiro', 'tsukemen', 'niboshi', 'tantan', 'other', 'unknown'];

// 全角英数字を半角に（「ＩＰＰＵＤＯ」なども同じに扱うため）
const normalize = s => String(s || '').replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));

export function classifyGenre(tags, rules) {
  const cuisines = String(tags.cuisine || '').toLowerCase().split(/[;:,]/).map(s => s.trim());
  for (const c of cuisines) if (rules.cuisine[c]) return rules.cuisine[c];
  const names = ['name', 'name:ja', 'brand', 'brand:ja', 'official_name'].map(k => normalize(tags[k])).filter(Boolean);
  const hit = list => names.some(n => list.some(w => n.includes(normalize(w))));
  for (const chain of rules.chains) if (hit(chain.names)) return chain.genre;
  // 店名のキーワード：違うジャンルの言葉が2つ以上当たったら決めつけない（例：「久留米」と「中華そば」）→ unknown
  const hits = new Set(rules.keywords.filter(kw => hit(kw.words)).map(kw => kw.genre));
  return hits.size === 1 ? [...hits][0] : 'unknown';
}
