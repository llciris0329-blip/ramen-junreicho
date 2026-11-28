// 距離の計算と表示
export const TOKYO_STATION = { lat: 35.681236, lon: 139.767125 }; // 現在地を使わないときの地図の中心

// 2点間の距離（km）。ハバーサインの式
export function distanceKm(a, b) {
  const R = 6371, rad = d => d * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10}m`;
  if (km < 10) return `${km.toFixed(1)}km`;
  return `${Math.round(km)}km`;
}
