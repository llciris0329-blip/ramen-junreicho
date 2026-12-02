# 使い方: python3 tl.py <フォルダ>  アプリの記録を「× を押してからの秒」に直して出し、画面写真ごとの上の部分の並び（pos.py）を付ける
import json, sys, os, subprocess
d = sys.argv[1]; c = dict(l.split() for l in open(d + '/clock.txt')); t0 = int(c['host_close_ms']) + int(c['emu_minus_host_ms'])
j = json.load(open(d + '/trace.json'))
for t, e in j['trace']:
    if t - t0 > -60000: print('%7.2f  %s' % ((t - t0) / 1000, e))
print({k: v for k, v in j.items() if k != 'trace'})
for f in sorted(x for x in os.listdir(d) if x.endswith('.png') and not x.startswith('.')):
    print(subprocess.run(['python3', 'pos.py', os.path.join(d, f)], capture_output=True, text=True).stdout.strip())
