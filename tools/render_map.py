"""Render docs/map.png from the map data in src/world.js.

Usage (from the repo root):  python3 tools/render_map.py
Needs Node 18+ and Pillow (pip install pillow).
"""
import json, subprocess
from PIL import Image, ImageDraw, ImageFont

js = ("import('./src/world.js').then(w=>{const p=w.findPath(-41,5,41,-5);"
      "console.log(JSON.stringify({boxes:w.boxes,spawns:w.SPAWNS,path:[{x:-41,z:5},...p]}))})")
d = json.loads(subprocess.check_output(['node', '-e', js], text=True))

S = 11; W, H = 90 * S + 80, 70 * S + 120; ox, oz = 40, 80
X = lambda x: ox + (x + 45) * S
Z = lambda z: oz + (z + 35) * S
im = Image.new('RGB', (W, H), '#2f5865'); g = ImageDraw.Draw(im)
g.rectangle([X(-45), Z(-35), X(45), Z(35)], fill='#9d978c')
for x in range(-45, 46, 5): g.line([X(x), Z(-35), X(x), Z(35)], fill='#948e83')
for z in range(-35, 36, 5): g.line([X(-45), Z(z), X(45), Z(z)], fill='#948e83')
for b in sorted(d['boxes'], key=lambda b: b['y0']):
    if not b['vis']: continue
    c = {'crate': '#9a774a', 'barrier': '#c9c4b8'}.get(b['kind'], b.get('color') or '#8d8b86')
    i = 3 if b['y0'] > 0 else 0
    g.rectangle([X(b['x0']) + i, Z(b['z0']) + i, X(b['x1']) - i, Z(b['z1']) - i], fill=c, outline='#2a2a28', width=2)
    if i: g.line([X(b['x0']) + i, Z(b['z0']) + i, X(b['x1']) - i, Z(b['z1']) - i], fill='#2a2a28', width=1)
pts = [(X(p['x']), Z(p['z'])) for p in d['path']]
g.line(pts, fill='#ffffff', width=4, joint='curve')
for p in pts[1:-1]: g.ellipse([p[0] - 5, p[1] - 5, p[0] + 5, p[1] + 5], fill='#fff')
for t, col in ((0, '#4b93ff'), (1, '#ff5a3c')):
    for x, z in d['spawns'][t]: g.ellipse([X(x) - 8, Z(z) - 8, X(x) + 8, Z(z) + 8], fill=col, outline='#fff', width=2)
try:
    f = ImageFont.truetype('DejaVuSans-Bold.ttf', 26); fs = ImageFont.truetype('DejaVuSans.ttf', 16)
except OSError:
    f = fs = ImageFont.load_default()
g.text((ox, 22), 'Ostrom: container port map (top view)', font=f, fill='#fff')
g.text((ox, Z(-35) - 24), 'quay and water', font=fs, fill='#cfe3e6')
g.text((ox, H - 32), 'Dots: team spawns. White line: a real A* path from src/world.js. Diagonal: stacked container.', font=fs, fill='#fff')
im.save('docs/map.png')
print('docs/map.png', im.size)
