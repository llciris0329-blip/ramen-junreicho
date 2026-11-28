// ジャンルの一覧（図鑑と絞り込みで共通。docs/design.md の「1. ジャンル一覧」が正本）。
// 図鑑のひとことは当社オリジナルの文章。
export const GENRES = [
  { key: 'iekei', label: '家系', color: '#8B4513', note: '豚骨醤油に鶏油、太めのストレート麺。好みを伝えて自分の一杯に' },
  { key: 'shoyu', label: '醤油', color: '#6B3E26', note: '澄んだスープに醤油だれ。中華そばの王道' },
  { key: 'miso', label: '味噌', color: '#C98B2B', note: '味噌だれのコクと香り。寒い日にうれしい' },
  { key: 'shio', label: '塩', color: '#8FA9B8', note: '素材の味がわかる澄んだスープ' },
  { key: 'tonkotsu', label: '豚骨', color: '#D9C8A9', note: '豚骨を炊き出した白いスープ。細麺・替え玉が定番' },
  { key: 'toripaitan', label: '鶏白湯', color: '#E8C35A', note: '鶏を炊き込んだとろりと白いスープ' },
  { key: 'jiro', label: '二郎系', color: '#444444', note: '極太麺、山盛り野菜、にんにく' },
  { key: 'tsukemen', label: 'つけ麺', color: '#2E7D6B', note: '麺をつけ汁にくぐらせて食べる' },
  { key: 'niboshi', label: '煮干し', color: '#5D6D7E', note: '煮干しの香りが立つスープ' },
  { key: 'tantan', label: '担々麺・辛い系', color: '#C0392B', note: 'ごまや辣油、花椒の辛さ' },
  { key: 'other', label: 'その他', color: '#999999', note: '上のどれにも当てはまらない一杯' },
  { key: 'unknown', label: '未判定', color: '#9E9E9E', note: '' },
];
export const GENRE_BY_KEY = Object.fromEntries(GENRES.map(g => [g.key, g]));
// 図鑑で集めるジャンル（その他・未判定を除く10種）
export const COLLECTIBLE_GENRES = GENRES.filter(g => g.key !== 'other' && g.key !== 'unknown').map(g => g.key);
export const genreLabel = key => (GENRE_BY_KEY[key] || GENRE_BY_KEY.unknown).label;
export const genreColor = key => (GENRE_BY_KEY[key] || GENRE_BY_KEY.unknown).color;
// 明るいジャンル色の上では黒い文字にする（文字を読みやすく）
export function genreTextColor(key) {
  const hex = genreColor(key).slice(1);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#222' : '#fff';
}
