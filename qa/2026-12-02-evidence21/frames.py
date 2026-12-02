import sys, subprocess, os, re, json
from PIL import Image
vid = sys.argv[1]; out = vid[:-4] + '_f'; os.makedirs(out, exist_ok=True)
for f in os.listdir(out): os.remove(os.path.join(out, f))
# keep every decoded frame with its pts
r = subprocess.run(['ffmpeg','-v','info','-i',vid,'-vf','scale=540:1200,showinfo','-vsync','0',os.path.join(out,'%05d.png')],capture_output=True,text=True)
pts = [float(m) for m in re.findall(r'pts_time:([0-9.]+)', r.stderr)]
def red(p): return abs(p[0]-168)<30 and abs(p[1]-50)<30 and abs(p[2]-42)<30
res = []
for i, t in enumerate(pts):
    im = Image.open(os.path.join(out, '%05d.png' % (i+1))).convert('RGB')
    px = im.load()
    xs = range(10, 530, 4)
    rowred = [sum(red(px[x,y]) for x in xs)/len(xs) for y in range(0, 400)]
    rowdark = [sum(sum(px[x,y])<120 for x in xs)/len(xs) for y in range(0, 60)]
    sb = sum(rowred[0:28])/28 > 0.8  # status bar (app-colored) present at top
    # appbar top: first y>=20 where row is red after a non-red row
    top = None
    for y in range(20, 400):
        if rowred[y] > 0.9 and rowred[y-1] < 0.5: top = y; break
    if sb and top is None: pass
    lo = 0; hi = (top - 6) if top else 140
    white = 0; n = 0
    for y in range(lo, max(lo+1, hi)):
        for x in xs:
            p = px[x,y]; n += 1
            if p[0]>=246 and p[1]>=246 and p[2]>=251: white += 1
    wf = white / max(1, n)
    # banner region (pure white block) rows
    wrows = [y for y in range(0, max(1,hi)) if sum(1 for x in xs if px[x,y][2]>=251 and px[x,y][0]>=246) / len(xs) > 0.6]
    res.append(dict(i=i+1, t=round(t,3), statusbar=sb, appbarTop=top, whiteFrac=round(wf,2), bannerRows=[wrows[0], wrows[-1]] if wrows else None, dark=round(sum(rowdark)/60,2)))
json.dump(res, open(vid[:-4] + '_frames.json','w'))
for r_ in res: print(r_)
