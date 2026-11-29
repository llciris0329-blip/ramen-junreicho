// genre-rules.json を使って、OSM の店にジャンルの目安を付ける。
// 調べる順：cuisine タグ → チェーン名（店名・brand に含まれるか）→ 店名のキーワード → 当たらなければ unknown
// キーワードの強さ（dominant・weak）は genre-rules.json と下の説明のとおり
export const GENRE_KEYS = ['iekei', 'shoyu', 'miso', 'shio', 'tonkotsu', 'toripaitan', 'jiro', 'tsukemen', 'niboshi', 'tantan', 'other', 'unknown'];

// 全角英数字を半角に（「ＩＰＰＵＤＯ」なども同じに扱うため）
const normalize = s => String(s || '').replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));

export function classifyGenre(tags, rules) {
  const cuisines = String(tags.cuisine || '').toLowerCase().split(/[;:,]/).map(s => s.trim());
  for (const c of cuisines) if (rules.cuisine[c]) return rules.cuisine[c];
  const names = ['name', 'name:ja', 'brand', 'brand:ja', 'official_name'].map(k => normalize(tags[k])).filter(Boolean);
  const hit = list => names.some(n => list.some(w => n.includes(normalize(w))));
  for (const chain of rules.chains) if (hit(chain.names)) return chain.genre;
  // 店名のキーワード：
  //  ・「家系」（dominant）が当たれば家系（家系は豚骨醤油なので、「豚骨」「醤油」が並んでいても家系）
  //  ・強い言葉で違うジャンルが2つ以上当たったら決めつけない → unknown（例：「博多」と「担々」）
  //  ・弱い言葉（「中華そば」など。weak）は、強い言葉が1つも当たらないときだけ使う（例：「煮干中華そば」は煮干し）
  const matched = rules.keywords.filter(kw => hit(kw.words));
  const dominant = matched.find(kw => kw.dominant);
  if (dominant) return dominant.genre;
  const strong = new Set(matched.filter(kw => !kw.weak).map(kw => kw.genre));
  if (strong.size === 1) return [...strong][0];
  if (strong.size > 1) return 'unknown';
  const weak = new Set(matched.map(kw => kw.genre));
  return weak.size === 1 ? [...weak][0] : 'unknown';
}
