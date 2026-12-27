"""Builds src/client/son-thon/village/ (cleaned sprites + painted ground) from src/client/village.json.
Run: python design/dung-son-thon.py [preview.png] (needs Pillow, numpy, scipy and public/assets). The original art is only read.
The result is kept in git, so a change here does not need a new asset release.
Cast shadows and light are not painted: src/client/lighting.ts draws them from the game clock."""
import json, math, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
from chat_lieu import cloth, grade
from lam_sach import SRC, clean, seamless
from village_layout import WIDTH as W, HEIGHT as H, WALLS, BRIDGE, bank

ROOT = SRC.parents[1]
OUT = ROOT / 'src/client/son-thon/village'; OUT.mkdir(parents=True, exist_ok=True)
SCENERY = json.loads((ROOT / 'src/client/village.json').read_text('utf8'))['scenery']
LOTUS = {'tree4-7', 'tree3-11'}
rnd = random.Random(7).random

def drop_specks(im):
    """Clear stray groups of under 60 pixels that float beside the artwork."""
    px = np.array(im); solid = px[..., 3] > 0; seen = ~solid
    for y, x in zip(*np.nonzero(solid)):
        if seen[y, x]: continue
        seen[y, x] = True; group = [(y, x)]
        for cy, cx in group:
            for ny in range(max(cy - 1, 0), min(cy + 2, len(px))):
                for nx in range(max(cx - 1, 0), min(cx + 2, px.shape[1])):
                    if not seen[ny, nx]: seen[ny, nx] = True; group.append((ny, nx))
        if len(group) < 60: px[tuple(zip(*group))] = 0
    return Image.fromarray(px)

def lift_lotus(im):
    """The lotus art carries its own dark blue pool; without it the leaves float on the painted pond."""
    px = np.array(im); r, g, b = (px[..., i].astype(int) for i in range(3))
    dark = np.maximum(np.maximum(r, g), b) < 62 # outline of the pool, once the blue is gone
    px[(b > r + 18) & (b > g + 8) | dark & (b >= g - 6) & (b > r)] = 0
    leaf = nd.binary_opening((px[..., 3] > 0) & (np.maximum(px[..., 0], px[..., 1]) > 72), np.ones((3, 3)))
    px[~nd.binary_dilation(leaf, iterations=3)] = 0 # what is left of the shoreline
    lab, n = nd.label(px[..., 3] > 0, np.ones((3, 3))); size = nd.sum_labels(lab > 0, lab, range(n + 1)); px[size[lab] < 260] = 0
    return Image.fromarray(px)

def lantern_post():
    """Red paper lantern on a wooden post, drawn at half size: one art pixel is two file pixels, like the other props."""
    im = Image.new('RGBA', (56, 118)); d = ImageDraw.Draw(im); ink, wood, lit = '#24150f', '#6b4024', '#9a6236'
    d.rectangle((12, 8, 19, 113), fill=ink); d.rectangle((14, 9, 17, 112), fill=wood); d.line((14, 9, 14, 112), fill=lit)
    d.rectangle((5, 14, 48, 20), fill=ink); d.rectangle((6, 15, 47, 18), fill=wood); d.line((6, 15, 47, 15), fill=lit)
    d.line((18, 34, 32, 20), fill=ink, width=4); d.line((18, 33, 31, 20), fill=wood, width=2)
    d.polygon([(6, 117), (9, 108), (22, 108), (26, 117)], fill=ink); d.polygon([(9, 116), (11, 110), (20, 110), (23, 116)], fill='#74706a'); d.line((11, 110, 20, 110), fill='#a9a294')
    d.line((40, 20, 40, 27), fill=ink, width=2)
    d.ellipse((27, 28, 53, 58), fill=ink); d.ellipse((29, 30, 51, 56), fill='#a81f1a'); d.ellipse((31, 31, 49, 55), fill='#d8372a')
    d.ellipse((34, 34, 46, 53), fill='#ff7a3a'); d.ellipse((37, 38, 43, 50), fill='#ffd873')
    for x in (33, 40, 47): d.line((x, 32, x, 54), fill='#8f1a17')
    for y in (27, 56): d.rectangle((34, y, 46, y + 3), fill=ink); d.rectangle((35, y + 1, 45, y + 2), fill='#e0a83c')
    d.line((40, 60, 40, 72), fill='#c22a20', width=3); d.line((40, 60, 40, 63), fill='#e0a83c', width=3)
    return im.resize((112, 236), Image.NEAREST)

MADE = {'den-long': lantern_post}
def sprite(name):
    im = MADE[name]() if name in MADE else drop_specks(clean(name))
    if name in LOTUS: im = drop_specks(lift_lotus(im))
    im = im.crop(im.getbbox()); im.save(OUT / f'{name}.png', optimize=True)
    return im
sprites = {n: sprite(n) for n in sorted({s[0] for s in SCENERY})}

def tiled(name, size, tone=None, mix=0):
    t = Image.fromarray(seamless(np.asarray(Image.open(SRC / f'{name}.png').convert('RGB'), float))).resize((size, size), Image.LANCZOS)
    out = Image.new('RGB', (W, H))
    for x in range(0, W, size):
        for y in range(0, H, size): out.paste(t, (x, y))
    return Image.blend(out, Image.new('RGB', (W, H), tone), mix) if tone else out

def region(ground, tile, draw, blur=2, rim=None):
    """Textured shape with a ragged soft edge, so ground types blend instead of meeting in a straight line."""
    m = Image.new('L', (W, H)); draw(ImageDraw.Draw(m))
    m = m.filter(ImageFilter.GaussianBlur(7)) # then cut along noise: the edge frays like trodden grass
    m = Image.fromarray(np.where(np.asarray(m, float) + NOISE > 128, 255, 0).astype('uint8')).filter(ImageFilter.GaussianBlur(blur))
    if rim: ground.paste(Image.new('RGB', (W, H), rim), (0, 2), m.filter(ImageFilter.GaussianBlur(6)).point(lambda v: int(v * .7)))
    ground.paste(tile, (0, 0), m)

NOISE = np.asarray(Image.fromarray(np.random.default_rng(7).integers(0, 256, (H // 5, W // 5), 'uint8')).resize((W, H), Image.BICUBIC), float) * .7 - 90

def disc(d, x, y, a, b): d.ellipse((x - a, y - b, x + a, y + b), fill=255)
def road(d, w, *pts):
    """Jittered discs along a cubic Bezier curve."""
    for i in range(121):
        t = i / 120; u = 1 - t; k = (u**3, 3*u*u*t, 3*u*t*t, t**3)
        x, y = (sum(c * p[j] for c, p in zip(k, pts)) for j in (0, 1))
        r = w + rnd() * 9; disc(d, x + rnd() * 8 - 4, y + rnd() * 8 - 4, r, r * .72)

def material(name, *tones):
    """Mirror a quilt at its edges, keeping memory independent of the full map during quilting."""
    patch = cloth(name, 768, 512)
    if tones:
        patch = grade(patch, *tones)
    out = Image.new('RGB', (W, H))
    for i, x in enumerate(range(0, W, patch.width)):
        part = patch.transpose(Image.FLIP_LEFT_RIGHT) if i % 2 else patch
        for j, y in enumerate(range(0, H, patch.height)):
            out.paste(part.transpose(Image.FLIP_TOP_BOTTOM) if j % 2 else part, (x, y))
    return out


ground = material('grass', '#6f8a2c', '#95a83a', '#b8bf52', .35)
# Shade the forest border, leaving a clearing on each side of the town.
shade = Image.new('L', (W, H), 115)
brush = ImageDraw.Draw(shade)
brush.rectangle((900, 180, 3500, H - 160), fill=0)
for x in (540, 3860):
    brush.ellipse((x - 450, 560, x + 450, 1530), fill=0)
ground.paste('#243f27', (0, 0, W, H), shade.filter(ImageFilter.GaussianBlur(105)))

def paths(d):
    for east in (False, True):
        def path(*points):
            road(d, 28, *((3300 + x, 1856 - y) if east else (1100 - x, 200 + y) for x, y in points))
        path((203, 828), (374, 826), (465, 672), (640, 787))
        path((640, 787), (826, 913), (708, 1083), (925, 1150))
        path((511, 741), (679, 694), (512, 504), (739, 380))

region(ground, material('dirt', '#92683b', '#c3a263', '#dec188', .2), paths)
stone = material('stone', '#7d6846', '#c2a878', '#e6d09e', .1)
paving = Image.new('L', (W, H))
brush = ImageDraw.Draw(paving)
for x, y, w, h in [(2136, 0, 128, 1860), (890, 980, 2620, 96), (1294, 549, 1770, 76),
                   (1401, 1430, 1730, 74), (2860, 625, 53, 355), (1829, 1076, 54, 354)]:
    brush.rectangle((x, y, x+w, y+h), fill=255)
ground.paste('#7d653f', (0, 0, W, H), paving.filter(ImageFilter.MaxFilter(13)))
ground.paste('#e8cf99', (0, 0, W, H), paving.filter(ImageFilter.MaxFilter(9)))
for x, y, w, h in [(1306, 457, 94, 105), (1803, 419, 163, 143), (2470, 414, 525, 148),
                   (1267, 810, 715, 185), (2374, 869, 217, 126), (3048, 844, 80, 151),
                   (1294, 1290, 442, 155), (2476, 1316, 115, 130), (3005, 1355, 116, 90),
                   (2149, 2005, 102, 255), (1940, 2205, 286, 56)]:
    brush.rounded_rectangle((x, y, x+w, y+h), 18, fill=255)
ground.paste(stone, (0, 0), paving)
sand = material('dirt', '#b58a50', '#e2bd7e', '#f6e0ac')
water = material('water')

def water_shape(d):
    points = [(x, bank(x, side)) for side in (-1, 1) for x in range(0, W+1, 4)]
    mid = len(points) // 2
    d.polygon(points[:mid] + points[mid:][::-1], fill=255)

def shore():
    """Sand, wet line, water, foam: one outline cut at several heights, so the bands follow each other round the pond and the brook."""
    m = Image.new('L', (W, H)); water_shape(ImageDraw.Draw(m))
    near = np.asarray(m.filter(ImageFilter.GaussianBlur(11)), float); field = near + NOISE * .5 * np.clip(np.minimum(near, 255 - near) / 60, 0, 1)
    def lay(tile, low, high=999, blur=.8, power=1):
        part = Image.fromarray((((field > low) & (field <= high)) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(blur))
        ground.paste(tile if not isinstance(tile, str) else Image.new('RGB', (W, H), tile), (0, 0), part.point(lambda v: int(v * power)))
    lay('#3a4a26', 6, blur=6, power=.5); lay(sand, 14, blur=1.4); lay('#a07a44', 84, 118, .8, .6); lay(water, 118)
    deep = np.asarray(Image.fromarray(((field > 118) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(24)), float)
    ground.paste(Image.new('RGB', (W, H), '#176c78'), (0, 0), Image.fromarray(np.clip((deep - 170) * 1.6, 0, 105).astype('uint8')))
    lay('#f2fff4', 118, 131, .6, .95); lay('#d8fbf0', 156, 163, .6, .45)
shore()
region(ground, tiled('tile3-4', 96, '#5a4630', .25), lambda d: d.polygon([(1560,2140), (1970,2120), (1960,2340), (1550,2350)], fill=255), 1.5, '#26391f')

d = ImageDraw.Draw(ground); open_grass = np.asarray(ground, int); open_grass = open_grass[..., 1] - open_grass[..., [0, 2]].max(axis=2) > 14
for i in range(480): # small flower patches on open grass
    x, y = 130 + rnd() * (W - 260), 130 + rnd() * (H - 230); tone = ('#f3ead0', '#f0c14b', '#e79ab0')[int(rnd() * 3)]
    for j in range(5):
        a, b = int(x + rnd() * 34 - 17), int(y + rnd() * 20 - 10)
        if open_grass[b, a]: d.rectangle((a, b, a + 1, b + 1), fill=tone); d.point((a, b + 2), fill='#2f5c33')

def bridge(d):
    """Plank bridge that carries the south road over the brook, painted flat: players walk on it."""
    left, top, right, bottom = BRIDGE
    x, y = (left+right) // 2, (top+bottom) // 2
    half, reach = x-left, y-top
    d.rectangle((x - half - 5, y - reach + 6, x + half + 9, y + reach + 9), fill='#123038')
    for i, top in enumerate(range(y - reach, y + reach, 8)):
        d.rectangle((x - half, top, x + half, top + 7), fill='#3b2314'); d.rectangle((x - half, top, x + half, top + 5), fill=('#a4703c', '#95642f', '#ad7a45')[i * 7 % 3]); d.line((x - half, top, x + half, top), fill='#c9965a')
    for side in (x - half - 5, x + half - 3):
        d.rectangle((side, y - reach - 9, side + 8, y + reach + 3), fill='#2c190e'); d.rectangle((side + 1, y - reach - 8, side + 6, y + reach), fill='#7c4c26'); d.line((side + 2, y - reach - 8, side + 2, y + reach), fill='#b57b43')
        for post in (y - reach - 12, y - 6, y + reach - 6): d.rectangle((side - 2, post, side + 10, post + 13), fill='#2c190e'); d.rectangle((side, post + 1, side + 8, post + 9), fill='#96602f'); d.line((side, post + 1, side + 8, post + 1), fill='#d3a062')
bridge(d)

def wall(rect):
    x, y, right, bottom = rect
    vertical = bottom-y > right-x
    length = max(bottom-y, right-x)
    strip = Image.new('RGB', (length, 110), '#323536')
    pen = ImageDraw.Draw(strip)
    def brick(u, v, w, h, color):
        pen.rectangle((u+1, v+1, u+w-1, v+h-1), fill=color)
        pen.line((u+1, v+1, u+w-1, v+1), '#c1c0aa', 2)
        pen.line((u+1, v+h-2, u+w-1, v+h-2), '#4a4d47', 2)
    for row in range(4):
        for i in range(-1, length//40+1):
            brick(40*i+20*(row%2), 36+row*16, 40, 16, ('#777971','#777e7b','#696f70','#87887e','#686e6c')[(i+row*3)%5])
    for u in range(0, length, 38):
        brick(u, 18, 38, 18, '#96998b')
        brick(u, 0, 24, 22, '#787e78')
        strip.paste(ground.crop((x+u+24, y, x+u+38, y+18)), (u+24, 0))
    brick(0, 100, length, 10, '#4f5552')
    for u in range(146, length-60, 216):
        brick(u, 18, 32, 92, '#545962')
        brick(u-5, 12, 42, 12, '#999988')
    if vertical:
        strip = strip.transpose(Image.ROTATE_90 if x < W//2 else Image.ROTATE_270)
    ground.paste(strip, (x,y))

for rect in WALLS:
    wall(rect)
for name, x, y, s, *_ in SCENERY:
    if name in LOTUS: continue
    w = round(sprites[name].width * s * .42)
    m = Image.new('L', (2*w, 2*w))
    disc(ImageDraw.Draw(m), w, w, w * .8, w * .24)
    ground.paste('#0c241a', (x-w, y-w-5, x+w, y+w-5), m.filter(ImageFilter.GaussianBlur(max(3, w * .1))).point(lambda v: int(v * .5)))
for x, filename in [(0, 'ground.jpg'), (W//2, 'ground-east.jpg')]:
    ground.crop((x, 0, x+W//2, H)).save(OUT / filename, quality=86, optimize=True, progressive=True)

if len(sys.argv) > 1: # quick look without starting the game
    for name, x, y, s, *flip in sorted(SCENERY, key=lambda o: o[2]):
        im = sprites[name].transpose(Image.FLIP_LEFT_RIGHT) if any(flip) else sprites[name]; im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        ground.paste(im, (round(x - im.width / 2), y - im.height), im)
    ground.save(sys.argv[1])
print(len(sprites), 'sprites', sum(f.stat().st_size for f in OUT.iterdir()) // 1024, 'KB')
