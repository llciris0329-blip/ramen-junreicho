import sys, json
res = json.load(open(sys.argv[1]))
def lab(r):
    if r['dark'] > 0.5 or r['appbarTop'] is None: s = 'ad/other'
    elif not r['statusbar'] and r['appbarTop'] < 120: s = 'SHIFTED'
    elif r['statusbar'] and 125 <= r['appbarTop'] <= 140: s = 'normal'
    else: s = 'other(top=%s,sb=%s)' % (r['appbarTop'], r['statusbar'])
    b = 'banner' if r['bannerRows'] and r['bannerRows'][1]-r['bannerRows'][0] > 40 else '-'
    return s, b
prev = None; viol = []
for r in res:
    s, b = lab(r)
    if s == 'SHIFTED' and b == 'banner': viol.append(r)
    if (s, b) != prev: print('%7.3fs frame %4d  %s %s %s' % (r['t'], r['i'], s, b, r['bannerRows'] or '')); prev = (s, b)
print('frames', len(res), 'shifted+banner violations:', len(viol), [ (v['t'], v['i']) for v in viol])
sh = [r for r in res if lab(r)[0]=='SHIFTED']
if sh: print('shifted frames: %d, %.3f..%.3f' % (len(sh), sh[0]['t'], sh[-1]['t']))
