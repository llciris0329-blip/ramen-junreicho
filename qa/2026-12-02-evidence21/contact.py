import sys, json
from PIL import Image, ImageDraw
vid, a, b, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
res = {r['i']: r for r in json.load(open(vid[:-4] + '_frames.json'))}
ids = list(range(a, b + 1))
W, H = 270, 220
sheet = Image.new('RGB', (W * min(6, len(ids)), (H + 20) * ((len(ids) + 5) // 6)), 'white')
d = ImageDraw.Draw(sheet)
for k, i in enumerate(ids):
    im = Image.open(vid[:-4] + '_f/%05d.png' % i).crop((0, 0, 540, 440)).resize((W, H))
    x, y = (k % 6) * W, (k // 6) * (H + 20)
    sheet.paste(im, (x, y + 20))
    r = res[i]
    d.text((x + 4, y + 4), '%.2fs sb=%s top=%s' % (r['t'], 'Y' if r['statusbar'] else 'N', r['appbarTop']), fill='black')
sheet.save(out)
