import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); px = im.load()
def cls(y):
    xs = range(30, 1050, 6); n = len(xs)
    red = sum(1 for x in xs if abs(px[x,y][0]-168)<25 and abs(px[x,y][1]-50)<25 and abs(px[x,y][2]-42)<25)/n
    white = sum(1 for x in xs if px[x,y][0]>=250 and px[x,y][1]>=250 and px[x,y][2]>=252)/n
    bg = sum(1 for x in xs if px[x,y]==(255,251,245) or (abs(px[x,y][0]-255)<2 and abs(px[x,y][1]-251)<2 and abs(px[x,y][2]-245)<2))/n
    return 'R' if red>0.8 else ('W' if white>0.5 else ('B' if bg>0.9 else '?'))
seq = [cls(y) for y in range(0, 420)]
runs = []; s = 0
for y in range(1, 421):
    if y == 420 or seq[y] != seq[s]: runs.append((seq[s], s, y)); s = y
print(sys.argv[1].split('/')[-1], ' '.join('%s%d-%d' % r for r in runs if r[2]-r[1] >= 3))
