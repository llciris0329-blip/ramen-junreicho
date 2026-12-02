# 使い方: python3 sheet.py <フォルダ> <出力.png> [最大枚数]  画面の上の部分（0〜700px）を並べる。各コマに × を押してからの秒
import sys, os
from PIL import Image, ImageDraw
d, out = sys.argv[1], sys.argv[2]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 12
fs = sorted(f for f in os.listdir(d) if f.endswith('.png') and not f.startswith('.'))[:n]
W, H = 216, 140
sheet = Image.new('RGB', (W * 6, (H + 18) * ((len(fs) + 5) // 6)), 'white'); dr = ImageDraw.Draw(sheet)
for k, f in enumerate(fs):
    im = Image.open(os.path.join(d, f)).convert('RGB').crop((0, 0, 1080, 700)).resize((W, H))
    x, y = (k % 6) * W, (k // 6) * (H + 18); sheet.paste(im, (x, y + 18)); dr.text((x + 3, y + 3), '%.2fs' % (int(f[:5]) / 1000), fill='black')
sheet.save(out)
