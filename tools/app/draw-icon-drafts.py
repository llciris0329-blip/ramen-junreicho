# アイコンの案 A〜D（まだ使わない。2026-12-03 オーナー向けの比較用）を docs/icon-drafts/ に描く。
# 使い方：python3 tools/app/draw-icon-drafts.py（Pillow と fonttools が必要）
# どれも図形と、同梱の見出し用書体 Dela Gothic One（src/assets/fonts。SIL OFL 1.1）だけで描く。他所の画像は使わない。
# 絵は Android のアダプティブアイコンの安全な範囲（真ん中 66%）に収める。地は全面に塗る。
import io, os, math
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
OUT = os.path.join(ROOT, 'docs/icon-drafts')
BRAND = (168, 50, 42)      # #A8322A のれんの朱赤
BRAND_D = (126, 36, 30)    # 濃い朱
BRAND_L = (190, 66, 54)    # 明るい朱
CREAM = (255, 246, 230)    # 生成り
PAPER = (255, 251, 245)
ORANGE = (232, 134, 42)    # スープの橙
BROTH = (242, 182, 107)
GOLD = (246, 196, 92)
BROWN = (150, 84, 52)
GREEN = (92, 140, 60)
NORI = (46, 58, 44)
PINK = (226, 104, 120)

# 同梱の woff2 を TTF にして Pillow で読む
def font(px):
    if not hasattr(font, 'data'):
        f = TTFont(os.path.join(ROOT, 'src/assets/fonts/DelaGothicOne-title.woff2'))
        f.flavor = None
        b = io.BytesIO(); f.save(b); font.data = b.getvalue()
    return ImageFont.truetype(io.BytesIO(font.data), px)

SS = 4            # 大きく描いてから縮める
N = 512 * SS
SAFE = 0.66       # 安全な範囲
U = N * SAFE / 100.0
O = (N - 100 * U) / 2
def P(x, y): return (O + x * U, O + y * U)
def R(x0, y0, x1, y1): return [P(x0, y0), P(x1, y1)]
def W(w): return max(1, int(w * U))

def text_center(d, cx, cy, s, px, fill, stroke=0, stroke_fill=None):
    f = font(int(px * U))
    l, t, r, b = d.textbbox((0, 0), s, font=f, stroke_width=W(stroke) if stroke else 0)
    x, y = P(cx, cy)
    d.text((x - (l + r) / 2, y - (t + b) / 2), s, font=f, fill=fill, stroke_width=W(stroke) if stroke else 0, stroke_fill=stroke_fill)

def bowl(d, x0, y0, x1, y1, band=ORANGE, body=CREAM, broth=BROTH, noodles=True, chopsticks=True):
    """横から見た丼。x0..x1 が口の幅、y0 が口（スープ）の高さ、y1 が底"""
    w = x1 - x0; h = y1 - y0
    if chopsticks:
        d.line([P(x0 + w * .58, y0 - h * .95), P(x0 + w * .86, y0 + h * .05)], fill=PAPER, width=W(w * .055))
        d.line([P(x0 + w * .72, y0 - h * 1.02), P(x0 + w * .96, y0 - h * .02)], fill=PAPER, width=W(w * .055))
    if noodles:
        for i in range(4):
            cx = x0 + w * (.3 + i * .1)
            d.arc(R(cx - w * .06, y0 - h * .7, cx + w * .06, y0 + h * .2), 90, 270, fill=PAPER, width=W(w * .035))
    # 体（下半分の楕円）
    d.chord(R(x0, y0 - h, x1, y1), 0, 180, fill=body)
    d.ellipse(R(x0, y0 - h * .14, x1, y0 + h * .14), fill=body)
    d.ellipse(R(x0 + w * .05, y0 - h * .1, x1 - w * .05, y0 + h * .1), fill=broth)
    # 帯
    d.arc(R(x0 + w * .02, y0 - h * .62, x1 - w * .02, y1 - h * .32), 18, 162, fill=band, width=W(h * .1))
    # 高台
    d.rectangle(R(x0 + w * .34, y1 - h * .05, x1 - w * .34, y1 + h * .03), fill=body)

def base():
    im = Image.new('RGB', (N, N), BRAND)
    return im, ImageDraw.Draw(im)

# ---------- A：いまの丼を整え、「ラ」を大きな印に ----------
def draw_a():
    im, d = base()
    # 後ろの丸（印の台）
    d.ellipse(R(2, 2, 98, 98), fill=BRAND_D)
    # 「ラ」：湯気の代わりに丼の上へ
    text_center(d, 50, 33, 'ラ', 54, PAPER)
    # 丼
    bowl(d, 10, 66, 90, 96, noodles=False, chopsticks=False)
    return im

# ---------- B：「ラー／コレ」の縦2段、のれん ----------
def draw_b():
    im, d = base()
    # 竿
    d.rounded_rectangle(R(-4, 0, 104, 6), radius=W(3), fill=BROWN)
    # のれんの布（3枚。下の方だけ切れ目）
    for i, (a, b) in enumerate(((0, 32.6), (33.7, 66.3), (67.4, 100))):
        d.rectangle(R(a, 5, b, 100), fill=BRAND_D)
    d.rectangle(R(0, 5, 100, 60), fill=BRAND_D)  # 上は1枚につながる
    d.rectangle(R(0, 96, 100, 100), fill=ORANGE)  # 裾の橙
    for a, b in ((32.6, 33.7), (66.3, 67.4)):
        d.rectangle(R(a, 60, b, 100), fill=BRAND)
    text_center(d, 50, 31, 'ラー', 40, PAPER)
    text_center(d, 50, 75, 'コレ', 40, PAPER)
    return im

# ---------- C：上から見た丼、トッピングを集めたメダル ----------
def draw_c():
    im, d = base()
    # メダルのぎざぎざの縁
    cx, cy = P(50, 50)
    pts = []
    for k in range(48):
        r = (50 if k % 2 == 0 else 46) * U
        a = math.pi * 2 * k / 48
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    d.polygon(pts, fill=GOLD)
    d.ellipse(R(6, 6, 94, 94), fill=ORANGE)
    # 丼の縁（生成り）と雷紋の代わりの点
    d.ellipse(R(10, 10, 90, 90), fill=CREAM)
    for k in range(20):
        a = math.pi * 2 * k / 20
        x, y = 50 + 37 * math.cos(a), 50 + 37 * math.sin(a)
        d.ellipse(R(x - 1.3, y - 1.3, x + 1.3, y + 1.3), fill=BRAND)
    d.ellipse(R(17, 17, 83, 83), fill=BROTH)
    # トッピング（輪のように並べる）：チャーシュー・味玉・海苔・なると・メンマ・ねぎ
    def chashu(x, y, r):
        d.ellipse(R(x - r, y - r, x + r, y + r), fill=BROWN)
        d.ellipse(R(x - r * .7, y - r * .7, x + r * .7, y + r * .7), fill=(214, 150, 122))
        d.arc(R(x - r * .45, y - r * .45, x + r * .45, y + r * .45), 30, 300, fill=BROWN, width=W(1.4))
    def egg(x, y, r):
        d.ellipse(R(x - r, y - r * .8, x + r, y + r * .8), fill=PAPER)
        d.ellipse(R(x - r * .55, y - r * .45, x + r * .55, y + r * .45), fill=ORANGE)
    def naruto(x, y, r):
        d.ellipse(R(x - r, y - r, x + r, y + r), fill=PAPER)
        for k, rr in enumerate((.75, .45, .18)):
            d.arc(R(x - r * rr, y - r * rr, x + r * rr, y + r * rr), 40 * k, 40 * k + 270, fill=PINK, width=W(1.5))
    chashu(38, 37, 11)
    egg(64, 38, 10)
    naruto(36, 63, 8.5)
    # 海苔（右下に立てかける）
    d.polygon([P(58, 54), P(74, 50), P(78, 72), P(62, 76)], fill=NORI)
    # メンマ
    for k in range(3):
        d.rounded_rectangle(R(46 + k * 4, 66, 49 + k * 4, 78), radius=W(1), fill=(196, 150, 70))
    # ねぎ（真ん中）
    for (x, y) in ((50, 50), (46, 47), (54, 47), (50, 54)):
        d.ellipse(R(x - 2.4, y - 2.4, x + 2.4, y + 2.4), outline=GREEN, width=W(1.3))
    return im

# ---------- D：スタンプ帳のスタンプ（切手の縁）＋丼＋「コレ」 ----------
def draw_d():
    im, d = base()
    # 切手の紙（縁はミシン目）
    d.rectangle(R(4, 4, 96, 96), fill=PAPER)
    n = 9
    for i in range(n + 1):
        t = 4 + 92 * i / n
        for (x, y) in ((t, 4), (t, 96), (4, t), (96, t)):
            d.ellipse(R(x - 3, y - 3, x + 3, y + 3), fill=BRAND)
    # 丸いスタンプの枠（二重線）
    d.ellipse(R(13, 11, 87, 85), outline=BRAND, width=W(4))
    d.ellipse(R(19, 17, 81, 79), outline=BRAND, width=W(1.6))
    # 丼（朱一色のスタンプ風）
    bowl(d, 26, 52, 74, 72, band=PAPER, body=BRAND, broth=BRAND_L, noodles=False, chopsticks=False)
    d.line([P(44, 26), P(56, 48)], fill=BRAND, width=W(3.2))
    d.line([P(52, 24), P(62, 46)], fill=BRAND, width=W(3.2))
    # 「コレ」の札（右下）
    d.rounded_rectangle(R(52, 74, 94, 94), radius=W(4), fill=ORANGE)
    text_center(d, 73, 84, 'コレ', 13, PAPER)
    return im

DRAFTS = [('A', 'rakore-icon-a-bowl-ra', draw_a), ('B', 'rakore-icon-b-noren-wordmark', draw_b),
          ('C', 'rakore-icon-c-topping-medal', draw_c), ('D', 'rakore-icon-d-stamp-card', draw_d)]

def circle_mask(im):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).ellipse([0, 0, im.size[0] - 1, im.size[1] - 1], fill=255)
    bg = Image.new('RGB', im.size, (238, 234, 228))
    bg.paste(im, (0, 0), m)
    return bg

os.makedirs(OUT, exist_ok=True)
icons = []
for key, name, fn in DRAFTS:
    im = fn().resize((512, 512), Image.LANCZOS)
    im.save(os.path.join(OUT, f'{name}.png'))
    icons.append((key, im))
    print(f'docs/icon-drafts/{name}.png')

# ---------- 比べる紙：大きく（256）・丸く切ったとき（ランチャーの形の例）・48px（実寸と、見やすく4倍に拡大）----------
COLW, M, TOP = 300, 40, 90
sheet = Image.new('RGB', (M * 2 + COLW * 4, 760), (246, 242, 236))
d = ImageDraw.Draw(sheet)
lab = ImageFont.truetype(io.BytesIO(font.data), 44)
small = ImageFont.truetype(io.BytesIO(font.data), 20)
d.text((M, 22), 'RAKORE ICON DRAFTS', font=small, fill=(90, 80, 72))
for i, (key, im) in enumerate(icons):
    x = M + i * COLW
    d.text((x, TOP - 70 + 22), key, font=lab, fill=BRAND)
    sheet.paste(im.resize((256, 256), Image.LANCZOS), (x, TOP + 10))
    # 丸く切った形（ランチャーが丸いマスクのとき：安全な範囲だけが見える）
    vis = im.crop((int(512 * .17), int(512 * .17), int(512 * .83), int(512 * .83))).resize((120, 120), Image.LANCZOS)
    sheet.paste(circle_mask(vis), (x, TOP + 286))
    # 48px 実寸
    s48 = im.resize((48, 48), Image.LANCZOS)
    sheet.paste(s48, (x + 140, TOP + 286))
    sheet.paste(circle_mask(im.crop((87, 87, 425, 425)).resize((48, 48), Image.LANCZOS)), (x + 200, TOP + 286))
    # 48px を4倍に（ぼやけ方を見る）
    sheet.paste(s48.resize((192, 192), Image.NEAREST), (x, TOP + 430))
d.text((M, TOP + 270 - 4), '', font=small)
d.text((M + COLW * 4 - 470, 22), '256 / CIRCLE 120 / 48px / 48px x4', font=small, fill=(90, 80, 72))
sheet.save(os.path.join(OUT, 'sheet.png'))
print('docs/icon-drafts/sheet.png')
