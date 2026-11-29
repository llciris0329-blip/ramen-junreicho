// リリース版を作る前の確認：src/ads-config.js の PRODUCTION_ADS が本番のIDになっているか。
// 使い方：node tools/app/check-release.mjs（問題があれば理由を出して終了コード 1）。
// 同じ確認を android/app/build.gradle の checkProductionAds でも行い、TODO が残っていたら bundleRelease を止める。
import path from 'path';
import { pathToFileURL } from 'url';
import { ROOT } from '../lib/paths.mjs';

export const PUBLISHER_ID = 'pub-3267026111299066';
// 問題の一覧を返す（空なら OK）
export function findAdsProblems(prod, test) {
  const problems = [];
  const pub = PUBLISHER_ID.slice(4);
  const rules = {
    appId: new RegExp(`^ca-app-pub-${pub}~\\d{10}$`),
    banner: new RegExp(`^ca-app-pub-${pub}/\\d{10}$`),
    interstitial: new RegExp(`^ca-app-pub-${pub}/\\d{10}$`),
    rewarded: new RegExp(`^ca-app-pub-${pub}/\\d{10}$`),
    publisherId: new RegExp(`^${PUBLISHER_ID}$`),
  };
  for (const [key, re] of Object.entries(rules)) {
    const v = prod && prod[key];
    if (typeof v !== 'string' || !v) problems.push(`${key} がありません`);
    else if (/TODO/i.test(v)) problems.push(`${key} がまだ仮の値です（${v}）`);
    else if (!re.test(v)) problems.push(`${key} の形が違います（${v}）`);
    else if (test && Object.values(test).includes(v)) problems.push(`${key} がテスト用のIDのままです`);
  }
  if (prod) { const units = ['banner', 'interstitial', 'rewarded'].map(k => prod[k]).filter(Boolean); if (new Set(units).size !== units.length) problems.push('広告ユニットIDが重なっています（banner・interstitial・rewarded は別々のID）'); }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const { PRODUCTION_ADS, TEST_ADS } = await import(pathToFileURL(path.join(ROOT, 'src/ads-config.js')).href);
  const problems = findAdsProblems(PRODUCTION_ADS, TEST_ADS);
  if (problems.length) {
    console.error('リリース版を作れません（src/ads-config.js の PRODUCTION_ADS）：\n- ' + problems.join('\n- '));
    process.exit(1);
  }
  console.log('PRODUCTION_ADS は本番のIDになっています');
}
