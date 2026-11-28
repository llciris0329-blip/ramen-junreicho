import path from 'path';
import { fileURLToPath } from 'url';
// プロジェクトのルート（tools/lib/ の2つ上）
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// 日本時間の今日（YYYY-MM-DD）
export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
