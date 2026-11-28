# アプリのアイコン（src/assets/icon-*.png）を図形だけで描く（他所の画像は使わない）。
# 使い方：python3 tools/app/draw-icon.py（Pillow が必要）。紺の地に、橙の丼・白い麺・箸。
import os
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'src/assets')
NAVY = (31, 58, 95, 255)
ORANGE = (232, 134, 42, 255)
CREAM = (255, 251, 245, 255)
BROTH = (245, 214, 160, 255)
DARK = (120, 70, 20, 255)

def draw(size, safe):
    """safe：絵を収める正方形の割合（マスク用は 0.62、通常は 0.8）"""
    S = 4 * size  # 大きく描いてから縮める（なめらかにするため）
    im = Image.new('RGBA', (S, S), NAVY)
    d = ImageDraw.Draw(im)
    u = S * safe / 100.0  # 絵の単位
    ox = (S - 100 * u) / 2
    oy = (S - 100 * u) / 2
    P = lambda x, y: (ox + x * u, oy + y * u)
    # 箸（右上から斜めに）
    d.line([P(58, 8), P(80, 52)], fill=CREAM, width=int(5 * u))
    d.line([P(70, 4), P(88, 50)], fill=CREAM, width=int(5 * u))
    # 麺（スープの上に持ち上げた麺）
    for i, x in enumerate((36, 44, 52, 60)):
        d.arc([P(x - 6, 18), P(x + 6, 58)], 90, 270, fill=CREAM, width=int(3.2 * u))
    # 丼の口（スープ）
    d.ellipse([P(6, 44), P(94, 62)], fill=BROTH)
    # 丼の本体（下半分の半円）
    d.chord([P(6, 10), P(94, 96)], 0, 180, fill=ORANGE)
    d.rectangle([P(6, 52), P(94, 53)], fill=ORANGE)
    d.ellipse([P(6, 44), P(94, 62)], outline=ORANGE, width=int(3 * u))
    d.ellipse([P(10, 46), P(90, 60)], fill=BROTH)
    # 雷紋の代わりの帯
    d.line([P(16, 72), P(84, 72)], fill=DARK, width=int(3 * u))
    # 高台
    d.rectangle([P(34, 92), P(66, 96)], fill=ORANGE)
    return im.resize((size, size), Image.LANCZOS)

os.makedirs(OUT, exist_ok=True)
draw(512, 0.80).save(os.path.join(OUT, 'icon-512.png'))
draw(192, 0.80).save(os.path.join(OUT, 'icon-192.png'))
draw(512, 0.60).save(os.path.join(OUT, 'icon-512-maskable.png'))
print('src/assets/ にアイコンを作りました')
