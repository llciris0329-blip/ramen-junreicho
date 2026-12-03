# アプリのアイコンを、もとの絵 docs/icon-final/rakore-icon-source.png（1254×1254、朱赤の地に「ラーコレ」・湯気・丼）から作る。
# もとの絵は Codex の画像生成（$imagegen）で作った AI 生成の画像（当社のオリジナルの絵。他所のロゴや画像はまねていない）。2026-12-03 オーナーが決定。
# 使い方：python3 tools/app/make-icons.py（Pillow と numpy が必要）。作った画像は git に入れる。
# 作るもの：
# ・Android のランチャーのアイコン（android/app/src/main/res/）
#   - アダプティブアイコン（Android 8 以上）：背景＝もとの絵の地の色（values/ic_launcher_background.xml）、
#     前景＝絵を縮めて、文字と丼のすべてが 108dp の中央の安全な円（直径 66dp）に入るようにしたもの。
#     前景は「地の色を透明にする」方法（color to alpha）で抜くので、背景の色に重ねるともとの絵と同じ色になり、継ぎ目が出ない
#   - それより古い Android：ic_launcher（角の丸い四角）・ic_launcher_round（丸）。絵をそのまま縮める（文字は丸でも切れない）
#   - スプラッシュ画面（生成りの地の中央にアイコン）と Android 12 以上のスプラッシュのアイコン
# ・Web 版のアイコン（src/assets/icon-192.png・icon-512.png・icon-512-maskable.png。maskable は中央 80% の円に絵が入る）
# ・Google Play のアイコン（store/icon-512.png、512×512・32bit・角は丸めない）
# ・確かめ用の紙 docs/icon-final/preview-masks.png（丸・スクワークル・角丸の四角で切った見え方と安全な円の線）
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC = os.path.join(ROOT, 'docs/icon-final/rakore-icon-source.png')
RES = os.path.join(ROOT, 'android/app/src/main/res')
ASSETS = os.path.join(ROOT, 'src/assets')
PAPER = (255, 251, 245)   # #FFFBF5（アプリの背景色）
DENSITY = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

src = Image.open(SRC).convert('RGB')
A = np.asarray(src).astype(np.int32)
W = src.size[0]
# 地の色：外周 40px の色の中央値（絵の地は一色。わずかなざらつきがあるので中央値を使う）
edge = np.concatenate([A[:40].reshape(-1, 3), A[-40:].reshape(-1, 3), A[:, :40].reshape(-1, 3), A[:, -40:].reshape(-1, 3)])
BG = tuple(int(v) for v in np.median(edge, 0))
BG_HEX = '#%02X%02X%02X' % BG
# 地のざらつき（地の色から数段階のずれ）をならして、ぴったり地の色にする。絵の縁（なめらかにした所）は残す
_dev = np.abs(A - np.array(BG)).max(2)
_w = np.clip((_dev - 8) / 8.0, 0, 1)[..., None]
A = np.round(np.array(BG) + _w * (A - np.array(BG))).astype(np.int32)
src = Image.fromarray(A.astype(np.uint8), 'RGB')

# 絵（地の色から離れた所）が入る最小の円の中心と半径を探す（アダプティブ・maskable で中央に置くため）
ys, xs = np.nonzero(np.abs(A - np.array(BG)).sum(2) > 40)
best = None
for cx in range(W // 2 - 40, W // 2 + 41, 2):
    for cy in range(W // 2 - 40, W // 2 + 61, 2):
        r = np.sqrt(((xs - cx) ** 2 + (ys - cy) ** 2).max())
        if best is None or r < best[0]:
            best = (r, cx, cy)
ART_R, ART_CX, ART_CY = best


def fit(size, radius_ratio):
    """size 四方の地の色の画に、絵の円（半径 ART_R）が size*radius_ratio の半径になるよう縮めて中央に置く（RGB）"""
    k = size * radius_ratio / ART_R
    s = max(1, round(W * k))
    small = src.resize((s, s), Image.LANCZOS)
    out = Image.new('RGB', (size, size), BG)
    out.paste(small, (round(size / 2 - ART_CX * k), round(size / 2 - ART_CY * k)))
    return out


def color_to_alpha(im):
    """地の色を透明にする（GIMP の color to alpha と同じ考え方）。地の色の上に重ねると、もとの画とほぼ同じ色に戻る"""
    p = np.asarray(im.convert('RGB')).astype(np.float64)
    bg = np.array(BG, dtype=np.float64)
    up = np.where(p > bg, (p - bg) / np.maximum(255 - bg, 1), 0)
    down = np.where(p < bg, (bg - p) / np.maximum(bg, 1), 0)
    a = np.maximum(up, down).max(2)
    a = np.where(a < 2 / 255, 0, a)  # 縮めたときの丸めの誤差は透明に
    safe = np.maximum(a, 1e-6)[..., None]
    rgb = np.clip((p - (1 - a[..., None]) * bg) / safe, 0, 255)
    out = np.dstack([rgb, a * 255]).round().astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def mask(size, kind):
    """ランチャーの形：circle（丸）・squircle（スクワークル）・rounded（角丸の四角。半径 size の 20%）・full"""
    S = size * 4
    m = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(m)
    if kind == 'circle':
        d.ellipse([0, 0, S - 1, S - 1], fill=255)
    elif kind == 'rounded':
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.2), fill=255)
    elif kind == 'squircle':
        t = np.linspace(0, 2 * np.pi, 720)
        n = 5  # 超楕円 |x|^n + |y|^n = 1
        x = np.sign(np.cos(t)) * np.abs(np.cos(t)) ** (2 / n)
        y = np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / n)
        d.polygon([((xx + 1) * (S - 1) / 2, (yy + 1) * (S - 1) / 2) for xx, yy in zip(x, y)], fill=255)
    else:
        d.rectangle([0, 0, S, S], fill=255)
    return m.resize((size, size), Image.LANCZOS)


def masked(im, kind):
    out = im.convert('RGBA')
    out.putalpha(mask(im.size[0], kind))
    return out


# ---------- Android：アダプティブアイコン ----------
# 108dp のうち、中央の直径 66dp の円（半径 0.3056）に絵が収まるよう、少し余白を見て半径 0.30 にする
ADAPTIVE_R = 0.30
with open(os.path.join(RES, 'values/ic_launcher_background.xml'), 'w') as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            f'    <!-- アイコンのもとの絵（docs/icon-final/rakore-icon-source.png）の地の色。tools/app/make-icons.py が書く -->\n'
            f'    <color name="ic_launcher_background">{BG_HEX}</color>\n</resources>\n')
for name, k in DENSITY.items():
    d = os.path.join(RES, f'mipmap-{name}')
    os.makedirs(d, exist_ok=True)
    full = round(108 * k)
    color_to_alpha(fit(full, ADAPTIVE_R)).save(os.path.join(d, 'ic_launcher_foreground.png'))
    s = round(48 * k)
    whole = src.resize((s, s), Image.LANCZOS)
    masked(whole, 'rounded').save(os.path.join(d, 'ic_launcher.png'))
    masked(whole, 'circle').save(os.path.join(d, 'ic_launcher_round.png'))

# ---------- Web 版・Google Play ----------
icon512 = src.resize((512, 512), Image.LANCZOS)
icon512.save(os.path.join(ASSETS, 'icon-512.png'), optimize=True)
src.resize((192, 192), Image.LANCZOS).save(os.path.join(ASSETS, 'icon-192.png'), optimize=True)
# maskable：中央 80% の円（半径 0.40）が安全な所。余白を見て半径 0.38
fit(512, 0.38).save(os.path.join(ASSETS, 'icon-512-maskable.png'), optimize=True)
# Google Play：512×512・32bit（RGBA）・角は丸めない（Play が角を丸める）
os.makedirs(os.path.join(ROOT, 'store'), exist_ok=True)
icon512.convert('RGBA').save(os.path.join(ROOT, 'store/icon-512.png'), optimize=True)

# ---------- スプラッシュ画面 ----------
def splash(w, h, path):
    im = Image.new('RGBA', (w, h), PAPER + (255,))
    s = round(min(w, h) * 0.42)
    im.alpha_composite(masked(src.resize((s, s), Image.LANCZOS), 'rounded'), ((w - s) // 2, (h - s) // 2))
    im.convert('RGB').save(path)

PORT = {'mdpi': (320, 480), 'hdpi': (480, 800), 'xhdpi': (720, 1280), 'xxhdpi': (960, 1600), 'xxxhdpi': (1280, 1920)}
for name, (w, h) in PORT.items():
    for orient, (ww, hh) in (('port', (w, h)), ('land', (h, w))):
        d = os.path.join(RES, f'drawable-{orient}-{name}')
        os.makedirs(d, exist_ok=True)
        splash(ww, hh, os.path.join(d, 'splash.png'))
splash(480, 320, os.path.join(RES, 'drawable/splash.png'))
# Android 12 以上のスプラッシュ画面のアイコン（432 四方の中央 2/3 の円が見える）。絵全体を丸く切って中央 288 に
d = os.path.join(RES, 'drawable-nodpi'); os.makedirs(d, exist_ok=True)
sp = Image.new('RGBA', (432, 432), (0, 0, 0, 0))
sp.alpha_composite(masked(src.resize((288, 288), Image.LANCZOS), 'circle'), (72, 72))
sp.save(os.path.join(d, 'splash_icon.png'))

# ---------- 確かめ用の紙：preview-masks.png ----------
# 上の段：アダプティブ（背景の色＋前景）を丸・スクワークル・角丸の四角で切ったもの（緑の線＝直径 66dp の安全な円）
# 中の段：古い Android の ic_launcher・ic_launcher_round と、Google Play（角を 20% 丸めたとき）
# 下の段：maskable（緑の線＝80% の円）、48px の小さな見え方
T = 300
fg = color_to_alpha(fit(T * 4, ADAPTIVE_R)).resize((T, T), Image.LANCZOS)
adaptive = Image.new('RGBA', (T, T), BG + (255,)); adaptive.alpha_composite(fg)
# Android の launcher は 108dp のうち中央 72dp を見せる（外側は動きのために隠す）
vis = adaptive.crop((T / 6, T / 6, T * 5 / 6, T * 5 / 6)).resize((T, T), Image.LANCZOS)

def safe_line(im, ratio, color=(40, 200, 90, 255)):
    im = im.copy(); dd = ImageDraw.Draw(im); s = im.size[0]
    r = s * ratio
    dd.ellipse([s / 2 - r, s / 2 - r, s / 2 + r, s / 2 + r], outline=color, width=2)
    return im

# 見える 72dp に対する安全な円（66dp）の半径は 33/72
tiles = [
    ('アダプティブ：丸', safe_line(masked(vis, 'circle'), 33 / 72)),
    ('アダプティブ：スクワークル', safe_line(masked(vis, 'squircle'), 33 / 72)),
    ('アダプティブ：角丸の四角', safe_line(masked(vis, 'rounded'), 33 / 72)),
    ('アダプティブ前景（108dp 全体）', safe_line(adaptive, 33 / 108)),
    ('古い Android：四角', masked(src.resize((T, T), Image.LANCZOS), 'rounded')),
    ('古い Android：round', masked(src.resize((T, T), Image.LANCZOS), 'circle')),
    ('Google Play（角 20% で切る）', masked(src.resize((T, T), Image.LANCZOS), 'rounded')),
    ('Web maskable（80% の円）', safe_line(masked(fit(T, 0.38), 'circle'), 0.40)),
]
cols, pad, cap = 4, 30, 40
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGBA', (cols * (T + pad) + pad, rows * (T + pad + cap) + pad + 70), (236, 236, 236, 255))
font = None
for fp in ['/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc', '/System/Library/Fonts/Hiragino Sans GB.ttc']:
    if os.path.exists(fp):
        font = ImageFont.truetype(fp, 20); break
dd = ImageDraw.Draw(sheet)
for i, (label, im) in enumerate(tiles):
    x = pad + (i % cols) * (T + pad); y = pad + (i // cols) * (T + pad + cap)
    sheet.alpha_composite(im.convert('RGBA'), (x, y))
    dd.text((x, y + T + 6), label, fill=(30, 30, 30, 255), font=font)
# 小さな見え方（48px・丸と角丸）
y = pad + rows * (T + pad + cap)
small = [masked(vis.resize((48, 48), Image.LANCZOS), 'circle'), masked(vis.resize((48, 48), Image.LANCZOS), 'squircle'),
         masked(src.resize((48, 48), Image.LANCZOS), 'rounded')]
for i, im in enumerate(small):
    sheet.alpha_composite(im, (pad + i * 64, y))
dd.text((pad + 3 * 64 + 10, y + 12), f'48px の見え方　地の色 {BG_HEX}　緑の線＝安全な円', fill=(30, 30, 30, 255), font=font)
sheet.convert('RGB').save(os.path.join(ROOT, 'docs/icon-final/preview-masks.png'), optimize=True)

print(f'地の色 {BG_HEX}・絵の円の半径 {ART_R:.0f}px（中心 {ART_CX},{ART_CY}）')
print('アイコン（Android・Web・Play）・スプラッシュ画面・docs/icon-final/preview-masks.png を作りました')
