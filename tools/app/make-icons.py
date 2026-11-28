# Android アプリのアイコンとスプラッシュ画面の画像を、src/assets のアイコン（draw-icon.py で作ったもの）から作る。
# 使い方：python3 tools/app/make-icons.py（Pillow が必要）。作った画像は android/app/src/main/res/ に入る（git に入れる）。
# ・ランチャーのアイコン（Android 8 以上のアダプティブアイコン）：icon-512-maskable.png（紺の地、絵は中央 60%）を 108dp 全面に
# ・それより古い Android・丸いアイコン：icon-512.png
# ・スプラッシュ画面：生成りの背景の中央に icon-512.png
import os
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
RES = os.path.join(ROOT, 'android/app/src/main/res')
PAPER = (255, 251, 245)   # #FFFBF5（アプリの背景色）
maskable = Image.open(os.path.join(ROOT, 'src/assets/icon-512-maskable.png')).convert('RGBA')
icon = Image.open(os.path.join(ROOT, 'src/assets/icon-512.png')).convert('RGBA')
DENSITY = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

def rounded(im, radius_ratio):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], radius=int(im.size[0] * radius_ratio), fill=255)
    out = im.copy(); out.putalpha(m); return out

for name, k in DENSITY.items():
    d = os.path.join(RES, f'mipmap-{name}')
    os.makedirs(d, exist_ok=True)
    full = round(108 * k)
    maskable.resize((full, full), Image.LANCZOS).save(os.path.join(d, 'ic_launcher_foreground.png'))
    s = round(48 * k)
    rounded(icon.resize((s, s), Image.LANCZOS), 0.18).save(os.path.join(d, 'ic_launcher.png'))
    circ = icon.resize((s, s), Image.LANCZOS)
    m = Image.new('L', (s, s), 0); ImageDraw.Draw(m).ellipse([0, 0, s - 1, s - 1], fill=255); circ.putalpha(m)
    circ.save(os.path.join(d, 'ic_launcher_round.png'))

def splash(w, h, path):
    im = Image.new('RGBA', (w, h), PAPER + (255,))
    s = round(min(w, h) * 0.42)
    im.alpha_composite(rounded(icon.resize((s, s), Image.LANCZOS), 0.18), ((w - s) // 2, (h - s) // 2))
    im.convert('RGB').save(path)

PORT = {'mdpi': (320, 480), 'hdpi': (480, 800), 'xhdpi': (720, 1280), 'xxhdpi': (960, 1600), 'xxxhdpi': (1280, 1920)}
for name, (w, h) in PORT.items():
    for orient, (ww, hh) in (('port', (w, h)), ('land', (h, w))):
        d = os.path.join(RES, f'drawable-{orient}-{name}')
        os.makedirs(d, exist_ok=True)
        splash(ww, hh, os.path.join(d, 'splash.png'))
splash(480, 320, os.path.join(RES, 'drawable/splash.png'))
# Android 12 以上のスプラッシュ画面のアイコン（中央 2/3 が見える）
d = os.path.join(RES, 'drawable-nodpi'); os.makedirs(d, exist_ok=True)
sp = Image.new('RGBA', (432, 432), (0, 0, 0, 0))
c = icon.resize((288, 288), Image.LANCZOS)
m = Image.new('L', (288, 288), 0); ImageDraw.Draw(m).ellipse([0, 0, 287, 287], fill=255); c.putalpha(m)
sp.alpha_composite(c, (72, 72))
sp.save(os.path.join(d, 'splash_icon.png'))
print('アイコンとスプラッシュ画面の画像を作りました')
