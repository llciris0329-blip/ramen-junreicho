// 写真（JPEG）の撮影日時（EXIF の DateTimeOriginal）を読む。記録の「日付・訪問時刻」の初期値に使う。
// 読めないとき（PNG・EXIF なし・壊れている）は null。外部のライブラリは使わず、必要な所だけ読む
export function readExifDateTime(buffer) {
  try {
    const v = new DataView(buffer);
    if (v.getUint16(0) !== 0xFFD8) return null; // JPEG ではない
    let off = 2;
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off);
      const len = v.getUint16(off + 2);
      if (marker === 0xFFE1 && v.getUint32(off + 4) === 0x45786966) return readTiff(v, off + 10); // "Exif"
      if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) break; // 画像の本体まで来た
      off += 2 + len;
    }
  } catch { /* 壊れている */ }
  return null;
}
function readTiff(v, start) {
  const little = v.getUint16(start) === 0x4949;
  const u16 = o => v.getUint16(start + o, little);
  const u32 = o => v.getUint32(start + o, little);
  const findTag = (ifd, tag) => {
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === tag) return e;
    }
    return null;
  };
  const ifd0 = u32(4);
  const exifPtr = findTag(ifd0, 0x8769);
  const asciiAt = e => {
    const count = u32(e + 4);
    const at = count > 4 ? u32(e + 8) : e + 8;
    let s = '';
    for (let i = 0; i < count - 1; i++) s += String.fromCharCode(v.getUint8(start + at + i));
    return s;
  };
  let text = null;
  if (exifPtr !== null) {
    const exifIfd = u32(exifPtr + 8);
    const e = findTag(exifIfd, 0x9003) ?? findTag(exifIfd, 0x9004);
    if (e !== null) text = asciiAt(e);
  }
  if (!text) { const e = findTag(ifd0, 0x0132); if (e !== null) text = asciiAt(e); } // DateTime（予備）
  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2})/.exec(text || '');
  if (!m || m[1] === '0000') return null;
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}
