// 写真を縮小して保存する（長辺 1280px の JPEG）。端末の容量と書き出しファイルの大きさを抑えるため
export const MAX_SIDE = 1280;
export const JPEG_QUALITY = 0.82;

export async function resizePhoto(file) {
  const bitmap = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h);
  if (bitmap.close) bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('写真を変換できませんでした'))), 'image/jpeg', JPEG_QUALITY));
}
// 写真の向き（EXIF）を反映して読む。createImageBitmap が使えなければ <img> で読む
async function loadImage(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 下の方法で読む */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}
export const blobToDataUrl = blob => new Promise((resolve, reject) => {
  const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob);
});
export async function dataUrlToBlob(dataUrl) { return (await fetch(dataUrl)).blob(); }
