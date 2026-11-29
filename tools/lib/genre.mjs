// genre-rules.json を使って、OSM の店にジャンルの目安を付ける。
// 調べる順：cuisine タグ → チェーン名（店名・brand に含まれるか）→ 店名のキーワード → 当たらなければ unknown
// キーワードの強さ（dominant・weak）は genre-rules.json と下の説明のとおり
export const GENRE_KEYS = ['iekei', 'shoyu', 'miso', 'shio', 'tonkotsu', 'toripaitan', 'jiro', 'tsukemen', 'niboshi', 'tantan', 'other', 'unknown'];

// 全角英数字を半角に・英字は小文字に（「ＩＰＰＵＤＯ」「Ippudo」なども同じに扱うため）
const normalize = s => String(s || '').replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).toLowerCase();

export const classifyGenre = (tags, rules) => explainGenre(tags, rules).genre;

// ジャンルと、決め手になったルール（by：'cuisine:ramen'・'chain:幸楽苑'・'word:味噌' など。docs/genre-coverage.md の集計に使う）
export function explainGenre(tags, rules) {
  const cuisines = String(tags.cuisine || '').toLowerCase().split(/[;:,]/).map(s => s.trim());
  for (const c of cuisines) if (rules.cuisine[c]) return { genre: rules.cuisine[c], by: `cuisine:${c}` };
  const names = ['name', 'name:ja', 'name:en', 'brand', 'brand:ja', 'official_name'].map(k => normalize(tags[k])).filter(Boolean);
  const firstHit = list => list.find(w => names.some(n => n.includes(normalize(w))));
  // チェーン名は、すぐあとに別の店名の続き（chainNotFollowedBy）が来ない所で当たったときだけ使う
  const notFollowed = rules.chainNotFollowedBy || {};
  const chainHit = (n, w) => {
    const nw = normalize(w), stops = (notFollowed[w] || []).map(normalize);
    for (let i = n.indexOf(nw); i >= 0; i = n.indexOf(nw, i + 1)) if (!stops.some(x => n.startsWith(x, i + nw.length))) return true;
    return false;
  };
  for (const chain of rules.chains) { const w = chain.names.find(x => names.some(n => chainHit(n, x))); if (w) return { genre: chain.genre, by: `chain:${w}` }; }
  // 店名のキーワード：
  //  ・「家系」（dominant）が当たれば家系（家系は豚骨醤油なので、「豚骨」「醤油」が並んでいても家系）
  //  ・強い言葉で違うジャンルが2つ以上当たったら決めつけない → unknown（例：「博多」と「担々」）
  //  ・弱い言葉（「中華そば」など。weak）は、強い言葉が1つも当たらないときだけ使う（例：「煮干中華そば」は煮干し）
  const matched = rules.keywords.map(kw => ({ kw, w: firstHit(kw.words) })).filter(m => m.w);
  const dominant = matched.find(m => m.kw.dominant);
  if (dominant) return { genre: dominant.kw.genre, by: `word:${dominant.w}` };
  const strong = matched.filter(m => !m.kw.weak);
  const pick = list => {
    const genres = new Set(list.map(m => m.kw.genre));
    if (genres.size === 1) return { genre: list[0].kw.genre, by: `word:${list[0].w}` };
    return { genre: 'unknown', by: 'conflict' };
  };
  if (strong.length) return pick(strong);
  if (matched.length) return pick(matched);
  return { genre: 'unknown', by: '' };
}
