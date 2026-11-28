// Overpass API への問い合わせ（控えめに使う）。
// ・User-Agent はアプリ名だけ（個人情報を入れない）
// ・問い合わせの間は最低 GAP_MS あける（同じプロセスの中で続けて呼んだとき）
// ・失敗したら1回だけ、時間をおいてやり直す（何度も叩かない）
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const USER_AGENT = 'ramen-junreicho';
const GAP_MS = 15000;
let lastAt = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function overpass(query, { url = OVERPASS_URL, timeoutMs = 400000 } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = lastAt + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastAt = Date.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`Overpass が ${res.status} を返しました`);
      const json = await res.json();
      if (json.remark && /error|timed out/i.test(json.remark)) throw new Error(`Overpass の注意：${json.remark}`);
      return json;
    } catch (e) {
      if (attempt === 1) throw e;
      console.warn(`Overpass の問い合わせに失敗。60秒後に1回だけやり直します：${e.message}`);
      await sleep(60000);
    }
  }
}

// 47都道府県（OSM の admin_level=4、ISO3166-2 が JP-01〜JP-47）ごとに、中のラーメン店を返す問い合わせ。
// out の種類：'ids'（店のIDだけ。都道府県の割り当てに使う）／'tags center'（店の中身も。週1回の更新に使う）
// 結果は「都道府県の area（tags）→ その中の店…」の順に並ぶ
export const shopsByPrefectureQuery = out => `[out:json][timeout:600];
area["admin_level"="4"]["ISO3166-2"~"^JP-[0-9]{2}$"]->.prefs;
foreach.prefs->.a(
  .a out tags;
  nwr["cuisine"~"ramen"](area.a);
  out ${out};
);`;

// 上の問い合わせの結果を「店の要素の一覧」と「店ID → 都道府県コード（JP-13 など）」に分ける
export function splitByPrefecture(json) {
  const elements = [], prefOf = {};
  let current = null;
  for (const e of json.elements) {
    if (e.type === 'area') { current = e.tags && e.tags['ISO3166-2']; continue; }
    const key = `${e.type}/${e.id}`;
    if (!current || prefOf[key]) continue; // 県境の店が2つの県に出たときは最初の県
    prefOf[key] = current;
    elements.push(e);
  }
  return { elements, prefOf };
}
