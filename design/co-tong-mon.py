"""Draws the nine sect war banners into src/client/co-tong-mon/*.webp.

Run: python design/co-tong-mon.py [name ...]

Every shape is a flat outline. Its distance to the edge becomes a height, so blades get a ridge and plates a bevel, and a
small painted environment is reflected in that relief. The emblems follow the "Biểu tượng" section of docs/story/factions,
except Vạn Linh Ngự Thú Cốc: a hand against a paw looked tame, so it shows a tiger.
"""
import math
import re
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

W, H, SS = 600, 800, 2  # drawing units, and pixels per unit while drawing
OUT = (300, 400)
CX, CY = 300, 385  # the middle of the emblem
FOLDER = Path(__file__).resolve().parent.parent / 'src/client/co-tong-mon'
INK = (14, 9, 14)


# ---------- outlines ----------
def P(d, steps=18):
    """Points of an SVG path that uses only absolute M, L, C, Q and Z."""
    out, at = [], None
    for op, rest in re.findall(r'([MLCQZ])([^MLCQZ]*)', d):
        n = [float(x) for x in re.findall(r'-?[\d.]+', rest)]
        pts = list(zip(n[::2], n[1::2]))
        size = {'M': 1, 'L': 1, 'Q': 2, 'C': 3, 'Z': 1}[op]
        for i in range(0, len(pts), size):
            p = pts[i:i + size]
            if size == 1:
                out.append(p[0])
            else:
                c = [at, *p]
                for t in np.linspace(0, 1, steps)[1:]:
                    k = len(c) - 1
                    out.append(tuple(sum(math.comb(k, j) * (1 - t) ** (k - j) * t ** j * c[j][a] for j in range(k + 1)) for a in (0, 1)))
            at = p[-1]
    return out


def flip(pts): return [(-x, y) for x, y in pts]
def both(d): return P(d) + flip(P(d))[::-1]  # a right half, from the middle line and back to it
def turn(pts, deg, dx=0, dy=0, k=1):
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return [((x * c - y * s) * k + dx, (x * s + y * c) * k + dy) for x, y in pts]
def disc(x, y, r, n=72): return [(x + r * math.cos(i * math.tau / n), y + r * math.sin(i * math.tau / n)) for i in range(n)]
def sweep(d, widths):
    """A brush stroke along a path; its width runs through `widths`."""
    p = np.array(P(d, 40)); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    w = np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, len(widths)), widths)[:, None] / 2
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    return [*map(tuple, p + n * w), *map(tuple, (p - n * w)[::-1])]


def mask(shapes, holes=(), dx=CX, dy=CY):
    img = Image.new('L', (W * SS, H * SS))
    draw = ImageDraw.Draw(img)
    for fill, group in ((255, shapes), (0, holes)):
        for s in group:
            draw.polygon([((x + dx) * SS, (y + dy) * SS) for x, y in s], fill=fill)
    return np.asarray(img, np.float32) / 255


# ---------- materials: dark to light ----------
RAMPS = {
    'gold': ['#2a1204', '#86480c', '#e09a20', '#ffe27a', '#fffdea'], 'steel': ['#0e1728', '#4c627c', '#a9bfd2', '#f1f7fb', '#ffffff'],
    'iron': ['#050608', '#1b2027', '#454e5a', '#98a5b3', '#eef4fa'], 'bronze': ['#160905', '#55280f', '#a8621f', '#f0b860', '#fff3c8'],
    'blood': ['#2c0206', '#98060f', '#ee1c20', '#ff7350', '#fff0dc'], 'rock': ['#070505', '#241b1b', '#4e4040', '#8e7b74', '#d8c9bd'],
    'ice': ['#0a2c4c', '#2a86c0', '#84d8f8', '#e0f9ff', '#ffffff'], 'wind': ['#0d3550', '#3d93bd', '#a5e0f5', '#f0fcff', '#ffffff'],
    'fur': ['#170a04', '#6a3209', '#cf7a18', '#ffc455', '#fff3c4'], 'bone': ['#3a2a18', '#9c8561', '#e6d8b4', '#fffbe8', '#ffffff'],
    'dark': ['#020203', '#0b0b10', '#1c1c26', '#4a4a5c', '#a0a0b8'], 'maw': ['#100002', '#33040a', '#6c0c16', '#a82a2a', '#e07a60'],
    'stone': ['#081a17', '#2f5a54', '#6fa396', '#c4e8da', '#f6fffb'], 'jade': ['#02200f', '#0c6a35', '#34b862', '#b0f7b0', '#ffffff'],
    'plum': ['#180426', '#571a87', '#a04fd6', '#e5b4ff', '#ffffff'], 'night': ['#03040f', '#121744', '#2f3a8c', '#8b9bea', '#eef2ff'],
    'violet': ['#08031a', '#2a1260', '#5d37ac', '#b595f2', '#f8f0ff'], 'moon': ['#6d6448', '#cfc08e', '#f7ecc2', '#fffdf0', '#ffffff'],
}
def rgb(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
def ramp(colours, v):
    c = np.stack([rgb(x) if isinstance(x, str) else np.array(x, np.float32) for x in colours]); at = np.linspace(0, 1, len(c)); v = np.clip(v, 0, 1)
    return np.stack([np.interp(v, at, c[:, i]) for i in range(3)], -1)
@lru_cache(None)
def noise(seed, sigma):
    n = nd.gaussian_filter(np.random.default_rng(seed).standard_normal((H * SS, W * SS)).astype(np.float32), sigma, mode='wrap'); return n / n.std()


def near(m, room):
    """The part of the picture within `room` units of a shape. Everything else can be skipped."""
    ys, xs = np.nonzero(m.any(1))[0], np.nonzero(m.any(0))[0]; k = int(room * SS)
    return slice(max(ys[0] - k, 0), ys[-1] + k + 1), slice(max(xs[0] - k, 0), xs[-1] + k + 1)


class Canvas:
    def __init__(self):
        self.rgb = np.zeros((H * SS, W * SS, 3), np.float32); self.a = np.zeros((H * SS, W * SS), np.float32); self.glow = np.zeros_like(self.rgb)

    def over(self, colour, alpha, box=...):
        below, below_a = self.rgb[box], self.a[box]
        a = alpha[..., None]; total = a + below_a[..., None] * (1 - a)
        self.rgb[box] = np.where(total > 1e-4, (colour * a + below * below_a[..., None] * (1 - a)) / np.maximum(total, 1e-4), 0); self.a[box] = total[..., 0]
        self.glow[box] *= 1 - .9 * a  # what lies in front hides the light behind it

    def shadow(self, m, drop=10, blur=9, strength=.75):
        """Falls only on what is already there, so it never dirties the empty part of the picture."""
        box = near(m, drop + blur * 4); s = nd.gaussian_filter(nd.shift(m[box], (drop * SS, int(drop * .45 * SS)), order=0), blur * SS) * strength
        self.rgb[box] *= (1 - s)[..., None]

    def outline(self, m, width=3.2):
        box = near(m, width + 3); d = nd.distance_transform_edt(m[box] < .5)
        self.over(np.array(INK, np.float32), np.clip(width * SS - d + .5, 0, 1), box)

    def relief(self, m, kind, bevel=30, steep=1., rough=.012, shadow=10, line=3.2, round_=False, shine=1.):
        """`bevel`: how far the slope runs in from the edge; larger than half the shape gives a ridge."""
        if shadow: self.shadow(m, shadow)
        if line: self.outline(m, line)
        box = near(m, 6); m = m[box]
        d = nd.distance_transform_edt(m > .5) / SS
        h = np.minimum(d, bevel)
        if round_: h = np.sqrt(np.maximum(bevel ** 2 - (bevel - h) ** 2, 0))
        h = nd.gaussian_filter(h, 1.1 * SS * (1.6 if round_ else .8)) * steep + noise(3, 1.4 * SS)[box] * rough * 4
        gy, gx = np.gradient(h, 1 / SS); nz = 1 / np.sqrt(1 + gx ** 2 + gy ** 2); nx, ny = -gx * nz, -gy * nz
        rx, ry, rz = 2 * nz * nx, 2 * nz * ny, 2 * nz * nz - 1
        key = np.clip(-.52 * rx - .68 * ry + .52 * rz, 0, 1); rim = np.clip(.8 * rx + .5 * ry + .1, 0, 1)
        yy = np.linspace(0, 1, m.shape[0], dtype=np.float32)[:, None]; xx = np.linspace(0, 1, m.shape[1], dtype=np.float32)
        v = .17 + .62 * key ** 1.3 + .5 * key ** 12 + .24 * rim ** 2 + .06 * np.sin(rx * 5 + ry * 7) + noise(8, 7 * SS)[box] * rough * .8 + .14 * (.5 - yy)
        v += .1 * shine * np.exp(-((xx + yy * .7 - .62) / .09) ** 2)  # one band of light across the whole piece
        v *= .66 + .34 * np.clip(d / 4, 0, 1)
        self.over(ramp(RAMPS[kind], v), m_soft(m), box)

    def light(self, m, colours, spread=16, glow=1., core=None, line=0):
        """Something that shines: colours run from its edge to its middle."""
        if line: self.outline(m, line)
        box = near(m, spread * 4); m = m[box]; d = nd.distance_transform_edt(m > .5) / SS
        self.over(ramp(colours, np.clip(d / (core or max(d.max(), 1)), 0, 1)), m_soft(m), box)
        hue = rgb(colours[len(colours) // 2]) * .6 + rgb(colours[0]) * .4
        for s, k in ((spread * .35, .4), (spread, .5)): self.glow[box] += nd.gaussian_filter(m, s * SS)[..., None] * hue * k * glow

    def finish(self):
        """The glow is added as light; outside the banner it becomes a thin halo."""
        g = np.clip(self.glow, 0, 255); ga = np.clip(g.max(-1) / 255, 0, 1) * .8
        a = np.clip(self.a + (1 - self.a) * ga, 0, 1)
        lit = 255 - (255 - self.rgb) * (1 - g / 255); halo = g / np.maximum(g.max(-1, keepdims=True), 1) * 255
        k = (self.a / np.maximum(a, 1e-4))[..., None]; out = lit * k + halo * (1 - k)
        img = Image.fromarray(np.dstack([np.clip(out, 0, 255), a * 255]).astype(np.uint8), 'RGBA')
        return img.convert('RGBa').resize(OUT, Image.LANCZOS).convert('RGBA')


def m_soft(m): return nd.gaussian_filter(m, .5)


# ---------- cloth and pole ----------
def banner(c, cloth, metal, hem, seed):
    yy, xx = np.mgrid[0:H * SS, 0:W * SS].astype(np.float32) / SS
    u = (xx - 300) / 205
    rng = np.random.default_rng(seed); wobble = np.interp(xx[0], np.linspace(0, W, 60), rng.uniform(-1, 1, 60)); fray = np.interp(xx[0], np.linspace(0, W, 190), rng.uniform(-1, 1, 190))
    t = np.clip(np.abs(u[0]), 0, 1)
    low = {'spear': 745 - 150 * t, 'fork': 640 + 105 * t ** 1.2, 'flat': 700 + 0 * t, 'three': 655 + 80 * np.abs(np.cos(u[0] * math.pi * 1.5)) ** .6}[hem]
    bottom = low + 9 * wobble + 6 * fray
    side = 205 + 5 * np.sin(yy / 47 + seed) - 7 * np.sin(np.clip((yy - 80) / 600, 0, 1) * math.pi)
    m = ((np.abs(xx - 300) < side) & (yy > 78) & (yy < bottom)).astype(np.float32)
    for _ in range(5):  # tears that run up from the hem
        x0, length, wide = rng.uniform(125, 475), rng.uniform(35, 90), rng.uniform(3, 7)
        foot = np.interp(x0, xx[0], bottom); k = np.clip((yy - foot + length) / length, 0, 1)
        m[np.abs(xx - x0 - 7 * np.sin(yy / 13 + x0)) < wide * k ** 1.3] *= (yy < foot - length)[np.abs(xx - x0 - 7 * np.sin(yy / 13 + x0)) < wide * k ** 1.3]
    fold = np.sin(u * 8 + np.sin(yy / 130 + seed) * .9 + seed) * (.35 + .65 * np.clip((yy - 80) / 600, 0, 1)) + .4 * np.sin(u * 17 + yy / 90)
    shade = .5 + .17 * nd.gaussian_filter1d(np.gradient(fold, axis=1) * 46 * SS, 3, axis=1) - .2 * np.abs(u) ** 2.4 - .16 * np.clip((yy - 430) / 320, 0, 1)
    weave = noise(seed, .7) * .018 + noise(seed + 1, 22 * SS) * .03
    lattice = np.minimum(np.abs((xx + yy) % 46 - 23), np.abs((xx - yy) % 46 - 23)); shade += np.where(lattice < 1.3, .05, 0) + weave  # a woven diamond pattern
    spot = np.exp(-(((xx - 300) / 190) ** 2 + ((yy - 380) / 250) ** 2)) * .2  # lighter behind the emblem
    c.outline(m, 3); c.over(ramp(cloth, shade + spot), m_soft(m))
    d = nd.distance_transform_edt(m > .5) / SS
    c.relief(((d > 9) & (d < 17) & (yy > 100)).astype(np.float32), metal, 5, shadow=2, line=1.2)
    c.relief(((d > 22) & (d < 24.5) & (yy > 104)).astype(np.float32), metal, 2, shadow=0, line=0)
    c.shadow(mask([P('M70 55L530 55L530 92L70 92Z')], dx=0, dy=0), 9, 8, .9)


def pole(c, metal, gem):
    def at(pts): return mask([pts], dx=300, dy=70)
    for s in (1, -1):  # a spearhead and two barbs at each end
        tip = P('M224 -13L244 -22L292 0L244 22L224 13Z'); barb = P('M214 -14C226 -34 238 -42 256 -46C246 -32 240 -22 236 -8Z'); low = [(x, -y) for x, y in barb]
        for p in (barb, low, tip): c.relief(at(p if s > 0 else flip(p)), metal, 30, shadow=0)
    c.relief(at(P('M-226 -11L226 -11L226 11L-226 11Z')), 'iron', 11, round_=True, shadow=0)
    for x in (-205, -140, 140, 205): c.relief(at([(x + a, b) for a, b in P('M-12 -17L12 -17L15 0L12 17L-12 17L-15 0Z')]), metal, 8, shadow=4)
    c.relief(at(both('M0 -62L16 -30L44 -44L36 -8L72 -18L50 22L20 20L0 38')), metal, 40, shadow=6)
    c.light(at(P('M0 -22L13 0L0 22L-13 0Z')), gem, 10, .8, line=2.5)


# ---------- emblems ----------
def thien_phong(c):
    blue = ['#1aa0e8', '#9fe8ff', '#ffffff']
    feather = P('M-16 20C34 -40 54 -150 4 -262C2 -226 -6 -204 -20 -184C-22 -204 -26 -214 -34 -226C-44 -150 -48 -60 -34 14Z')
    for a, y, k in ((122, 128, .74), (98, 92, .9), (73, 50, 1), (48, 14, 1.06)):  # gusts of wind that spread like two wings
        w = turn(feather, a, 6, y, k); c.relief(mask([w, flip(w)]), 'wind', 26, 1.1)
    c.relief(mask([P('M-34 -110L34 -110L30 190L0 292L-30 190Z')]), 'steel', 60, 1.15, shadow=14)
    c.light(mask([P('M0 -90L6 -70L5 170L0 215L-5 170L-6 -70Z')]), blue, 13, .9)
    c.relief(mask([P('M-13 -232L13 -232L13 -130L-13 -130Z')]), 'night', 13, round_=True)
    for y in (-212, -188, -164): c.relief(mask([P(f'M-17 {y - 5}L17 {y - 5}L17 {y + 5}L-17 {y + 5}Z')]), 'gold', 5, shadow=2, line=2)
    c.relief(mask([both('M0 -152L34 -146C76 -150 112 -176 138 -218C146 -160 122 -112 84 -96L96 -74C66 -78 44 -84 30 -70L0 -52')]), 'gold', 40, 1.1)
    c.relief(mask([P('M0 -278L24 -250L0 -218L-24 -250Z')]), 'gold', 30)
    c.light(mask([P('M0 -136L19 -106L0 -74L-19 -106Z')]), blue, 15, 1.1, line=3.5)


def huyet_nham(c):
    hot = ['#ff2a10', '#ff9a30', '#fff3b0']
    def t(p): return turn(p, 14, 2, -4, 1.08)
    for d, w in (('M-6 -262C-60 -300 -120 -250 -190 -282', [4, 22, 16, 2]), ('M-6 -258C-70 -256 -110 -196 -176 -214', [4, 18, 14, 2])): c.relief(mask([t(sweep(d, w))]), 'blood', 20, .8)
    c.relief(mask([t(P('M-40 -128L38 -128C42 -50 62 6 100 62C140 124 134 200 84 262L-26 262L-26 130L-50 112L-30 92L-32 36L-56 18L-35 -2L-37 -52L-60 -70L-38 -90Z'))]), 'steel', 46, 1.2, shadow=14)
    c.relief(mask([t(P('M-30 -126L18 -126C22 -44 42 16 76 72C108 130 100 200 56 262L-14 262L-18 30Z'))]), 'blood', 34, 1, shadow=0, line=2)
    c.light(mask([t(sweep('M0 -104C4 -30 22 30 50 88C70 140 62 190 40 236', [2, 8, 10, 8, 3]))]), hot, 12, .7)
    for y in (-66, 20, 114):
        r = mask([t(disc(-58, y, 21))], [t(disc(-58, y, 11))]); c.relief(r, 'gold', 6, round_=True, shadow=5)
    c.relief(mask([t(P('M-14 -236L16 -236L14 -140L-14 -140Z'))]), 'dark', 14, round_=True)
    for y in (-222, -200, -178): c.relief(mask([t(P(f'M-16 {y}L17 {y - 12}L17 {y - 4}L-16 {y + 8}Z'))]), 'gold', 4, shadow=0, line=1.5)
    c.relief(mask([t(both('M0 -158L50 -152L94 -178L84 -128L40 -112L0 -96'))]), 'gold', 40)
    c.relief(mask([t(disc(0, -262, 30))], [t(disc(0, -262, 15))]), 'gold', 8, round_=True)
    rocks = ['M-210 300L-196 214L-160 196L-128 212L-96 300Z', 'M210 300L206 196L172 166L132 196L104 300Z', 'M-140 306L-116 200L-76 172L-44 214L-20 306Z', 'M150 306L128 214L96 206L60 236L30 306Z', 'M-60 312L-40 236L-6 206L26 244L64 312Z']
    for r in rocks: c.relief(mask([P(r)]), 'rock', 90, 1.2, .05)
    c.light(mask([sweep('M-6 212L-16 232L2 250L-10 300', [7, 5, 5, 2]), sweep('M2 250L26 274L34 306', [4, 4, 1]), sweep('M-78 206L-82 226L-66 244L-74 290', [1, 5, 5, 1]), sweep('M102 206L92 240L108 262L100 298', [1, 5, 5, 1])]), hot, 11, .9)


def pha_quan(c):
    arm = P('M-11 -34L0 -46L11 -34L11 -92L44 -126L52 -112L11 -72L11 -128L40 -158L48 -144L12 -108L10 -176L0 -214L-10 -176L-12 -108L-48 -144L-40 -158L-11 -128L-11 -72L-52 -112L-44 -126L-11 -92Z')
    for s in (1, -1): c.relief(mask([turn(arm, s * a, s * 20, 62, .98) for a in (32, 90, 148)]), 'ice', 14, 1.1, shadow=12)
    c.light(mask([P('M-6 -60L6 -60L4 260L-4 260Z')]), ['#5cc8ff', '#c8f2ff', '#ffffff'], 26, 1)
    c.relief(mask([P('M-11 -130L11 -130L11 300L0 322L-11 300Z')]), 'iron', 11, round_=True)
    for y in (-10, 120, 250): c.relief(mask([P(f'M-17 {y - 9}L17 {y - 9}L17 {y + 9}L-17 {y + 9}Z')]), 'gold', 7, shadow=3, line=2)
    moon = P('M66 -258C150 -244 190 -190 190 -128C190 -66 150 -12 66 2C104 -40 116 -76 116 -108L22 -114L22 -142L116 -148C116 -180 104 -216 66 -258Z')
    c.relief(mask([moon, flip(moon)]), 'steel', 60, 1.15, shadow=14)
    c.relief(mask([both('M0 -318L46 -216L24 -146L32 -108L0 -88')]), 'steel', 60, 1.2)
    for s in (1, -1):
        for d, w in (('M4 -98C40 -70 30 -20 62 30', [20, 18, 12, 1]), ('M4 -98C24 -60 8 -20 30 52', [18, 18, 12, 1])):
            p = sweep(d, w); c.relief(mask([p if s > 0 else flip(p)]), 'blood', 12, .9, shadow=6)
    c.relief(mask([both('M0 -126L34 -118L28 -84L0 -74')]), 'gold', 30)
    c.light(mask([P('M0 -114L10 -100L0 -86L-10 -100Z')]), ['#ff2020', '#ff9080', '#ffffff'], 9, .9, line=2)


def thien_cong(c):
    fire = ['#c81e06', '#ff6a10', '#ffc02e', '#fff6c0']
    c.light(mask([both('M0 -312C26 -250 72 -226 70 -168C92 -186 100 -214 92 -250C150 -208 172 -150 158 -96C180 -108 190 -128 192 -152C232 -60 222 40 176 120L0 180')]), fire, 26, .75, 110, line=3.5)
    c.light(mask([both('M0 -222C18 -176 50 -158 46 -112C66 -124 76 -142 76 -166C116 -120 124 -70 112 -20L0 60')]), ['#ff7a10', '#ffc838', '#fffbe0'], 14, .5, 60)
    leg = P('M78 116L172 84L176 170L146 224L170 302L100 302L98 214Z')
    c.relief(mask([leg, flip(leg)]), 'bronze', 40, 1.1); c.relief(mask([both('M0 130L36 140L26 230L44 312L0 312')]), 'bronze', 40, 1.1)
    for x, y in ((-135, 292), (0, 302), (135, 292)): c.relief(mask([P(f'M{x - 44} {y + 16}L{x - 34} {y - 8}L{x + 34} {y - 8}L{x + 44} {y + 16}Z')]), 'gold', 12, shadow=4)
    ear = P('M70 -150L150 -150L154 -50L66 -50Z'); hole = P('M92 -126L128 -126L130 -50L90 -50Z')
    c.relief(mask([ear, flip(ear)], [hole, flip(hole)]), 'gold', 11)
    c.relief(mask([both('M0 -30L182 -30C200 50 168 128 88 156L0 166')]), 'bronze', 70, .8, round_=True, shadow=14)
    c.relief(mask([both('M0 -72L200 -72L212 -46L200 -16L0 -16')]), 'gold', 16)
    for x in (-160, -96, -32, 32, 96, 160): c.relief(mask([disc(x, -44, 10)]), 'bronze', 10, round_=True, shadow=2, line=2)
    horn = sweep('M28 30C60 -6 120 -10 148 24C166 52 138 74 122 52', [26, 24, 18, 12, 4])  # the beast face cast on old bronzes: horns, eyes, snout, no lower jaw
    eye = P('M42 76L72 48L122 54L104 88L66 96Z'); c.light(mask([eye, flip(eye)]), ['#ff4a04', '#ffd040', '#fffce0'], 13, 1.1, line=5)
    c.relief(mask([horn, flip(horn)]), 'gold', 16, shadow=4)
    c.relief(mask([both('M0 0L22 26L16 88L44 104L38 132L0 142')]), 'gold', 22, 1.1, shadow=5)
    tusk = P('M50 104L82 112C84 132 78 146 62 160C62 142 58 126 44 122Z'); c.relief(mask([tusk, flip(tusk)]), 'bone', 20, 1.1, shadow=4)


def van_linh(c):
    green = ['#08a02c', '#7dff4a', '#f8ffd0']
    c.relief(mask([both('M0 -214L34 -236L66 -204L104 -296L176 -262L184 -164L232 -112L206 -96L246 -24L208 -18L232 62L190 58L196 136L150 122L142 196L98 178L70 262L0 290')]), 'fur', 46, .8, .03, shadow=16)
    ear = P('M112 -256L154 -236L158 -172L104 -180Z'); c.relief(mask([ear, flip(ear)]), 'maw', 30)
    cheek = P('M104 -8L190 -66L176 -14L206 20L170 34L176 92L132 90L112 140L84 92Z'); c.relief(mask([cheek, flip(cheek)]), 'fur', 50, 1.1)
    c.relief(mask([both('M0 -196L52 -180L74 -116L40 -50L0 -20')]), 'fur', 40, .9)
    c.light(mask([sweep('M-34 -164L34 -164', [4, 13, 4]), sweep('M-27 -130L27 -130', [4, 12, 4]), sweep('M-38 -94L38 -94', [4, 13, 4]), sweep('M0 -166L0 -92', [8, 10, 10])]), green, 11, .8, line=3)
    for d in ('M86 -186L150 -152', 'M92 -152L176 -118', 'M128 52L190 36', 'M120 84L168 100'):
        p = sweep(d, [3, 15, 1]); c.relief(mask([p, flip(p)]), 'dark', 8, shadow=0, line=0)
    eye = P('M34 -44L82 -72L138 -80L112 -34L66 -20Z'); c.light(mask([eye, flip(eye)]), green, 18, 1.2, line=7)
    pupil = P('M82 -70L93 -50L84 -26L75 -48Z'); c.relief(mask([pupil, flip(pupil)]), 'dark', 8, shadow=0, line=0)
    brow = P('M14 -42L40 -98L106 -126L168 -128L146 -88L84 -80L40 -50L22 -18Z'); c.relief(mask([brow, flip(brow)]), 'gold', 40, 1.1)
    c.relief(mask([both('M0 86L84 96L112 74L104 176L62 236L0 250')]), 'maw', 30, .6)
    c.relief(mask([both('M0 236L26 232L44 206L76 196L82 224L46 274L0 292')]), 'fur', 30)
    low = P('M34 236L66 222L58 156Z'); c.relief(mask([low, flip(low)]), 'bone', 30, 1.1, shadow=4)
    c.relief(mask([both('M0 -40L26 -26L32 24L88 46L118 86L86 122L40 112L0 120')]), 'fur', 46, 1)
    fang = P('M48 108L94 104L68 212Z'); small = P('M12 114L32 112L22 146Z'); c.relief(mask([fang, flip(fang), small, flip(small)]), 'bone', 30, 1.2)
    c.relief(mask([both('M0 30L36 20L30 50L0 78')]), 'dark', 30)


def huyen_thuan(c):
    teal = ['#06a08c', '#4cf5d6', '#eafff8']
    for leg, claws in (('M110 -140L196 -214L250 -190L236 -122L170 -50Z', [(196, -216, 20), (226, -210, 42), (250, -184, 66)]), ('M120 110L206 128L240 184L206 226L130 204Z', [(244, 172, 110), (236, 206, 136), (208, 228, 160)])):
        p = P(leg); c.relief(mask([p, flip(p)]), 'iron', 40, 1, shadow=14)
        k = [turn(P('M-15 8L-10 -14L0 -44L12 -12L15 8Z'), a, x, y) for x, y, a in claws]; c.relief(mask(k + [flip(q) for q in k]), 'gold', 16, 1.1, shadow=4)
    c.relief(mask([both('M0 -224L44 -196L84 -232L122 -178L176 -176L196 -60L190 84L128 204L0 306')]), 'iron', 26, 1.1, shadow=16)
    c.relief(mask([both('M0 -186L120 -148L162 -50L156 72L104 176L0 258')]), 'gold', 8, shadow=4)
    c.light(mask([both('M0 -176L112 -140L152 -48L146 68L98 168L0 246')]), teal, 18, .55, 40)
    edge = [P('M0 -170L108 -136L147 -46L141 66L94 163L0 238L-94 163L-141 66L-147 -46L-108 -136Z')][0]
    def hit(a):  # where a ray from the middle meets the rim of the shell
        dx, dy = math.sin(a), -math.cos(a)
        for (x1, y1), (x2, y2) in zip(edge, edge[1:] + edge[:1]):
            y1, y2 = y1 - 24, y2 - 24; den = dx * (y2 - y1) - dy * (x2 - x1)
            if abs(den) < 1e-9: continue
            r = (x1 * (y2 - y1) - y1 * (x2 - x1)) / den; s = (x1 * dy - y1 * dx) / den
            if r > 0 and -1e-6 <= s <= 1 + 1e-6: return r * dx, r * dy
    for i in range(9):
        a, b = math.radians(i * 40 - 17.5), math.radians(i * 40 + 17.5)
        ring = [(50 * math.sin(a), -50 * math.cos(a)), *[hit(a + (b - a) * k / 12) for k in range(13)], (50 * math.sin(b), -50 * math.cos(b))]
        c.relief(mask([[(x, y + 24) for x, y in ring]]), 'stone', 22, 1.25, .03, shadow=3, line=1.5)
    c.relief(mask([disc(0, 24, 50)], [disc(0, 24, 35)]), 'gold', 9, round_=True, shadow=6)
    c.relief(mask([disc(0, 24, 35)]), 'dark', 4, shadow=0, line=0)
    c.relief(mask([both('M0 -330C38 -330 62 -302 70 -262C74 -226 52 -192 0 -166')]), 'iron', 50, .9)
    brow = P('M12 -262L34 -296L84 -304L72 -264L40 -250Z'); c.relief(mask([brow, flip(brow)]), 'gold', 26, 1.1, shadow=5)
    eye = P('M24 -246L62 -262L52 -232L32 -228Z'); c.light(mask([eye, flip(eye)]), teal, 11, 1.2, line=3)
    c.relief(mask([both('M0 -224L44 -212L26 -184L0 -172')]), 'stone', 18, 1, shadow=3)


def thanh_ha(c):
    def petal(a, length, wide, k=0): return turn(P(f'M0 0C{wide} {-length * .22} {wide * 1.05} {-length * .66} 0 {-length}C{-wide * 1.05} {-length * .66} {-wide} {-length * .22} 0 0Z'), a, 0, 112 + k, 1.1)
    for d, w in (('M-214 236C-150 178 -110 262 -40 224C10 196 40 190 74 222', [2, 26, 20, 3]), ('M214 250C160 200 110 276 40 248C0 230 -40 240 -80 262', [2, 24, 20, 3]), ('M-150 284C-90 250 -40 300 20 280C70 262 110 270 150 296', [2, 20, 18, 2])):
        c.relief(mask([sweep(d, w)]), 'ice', 16, 1)
    for a, length, wide in ((84, 226, 52), (58, 280, 62), (30, 316, 64)):
        c.relief(mask([petal(-a, length, wide)]), 'jade', 50, .8); c.relief(mask([petal(a, length, wide)]), 'plum', 50, .8)
    c.relief(mask([P('M-10 -296L0 -352L10 -296L7 150L-7 150Z')], [P('M-3 -290L0 -306L3 -290L3 -250L-3 -250Z')]), 'gold', 10)
    for a, length, wide in ((70, 186, 50), (42, 232, 58)):
        c.relief(mask([petal(-a, length, wide, 14)]), 'jade', 50, .9); c.relief(mask([petal(a, length, wide, 14)]), 'plum', 50, .9)
    mid = petal(0, 250, 66, 22); left = [(min(x, 0), y) for x, y in mid]; right = [(max(x, 0), y) for x, y in mid]
    c.relief(mask([left]), 'jade', 50, .9); c.relief(mask([right]), 'plum', 50, .9, shadow=0)
    for a, kind in ((-22, 'jade'), (22, 'plum')): c.relief(mask([petal(a, 168, 46, 30)]), kind, 50, 1)
    c.light(mask([P('M0 -40L16 10L0 72L-16 10Z')]), ['#f0a010', '#ffe470', '#ffffff'], 20, 1.2, line=3.5)
    c.relief(mask([both('M0 116L46 130L86 122L70 170L30 184L0 204')]), 'gold', 40)


def thien_co(c):
    glow = ['#8a1cff', '#d48aff', '#ffffff']
    gear = [P('M-17 -206L17 -206L12 -240L-12 -240Z')]
    teeth = [turn(gear[0], i * 22.5) for i in range(16)]
    c.relief(mask([disc(0, 0, 212), *teeth]), 'gold', 12, 1, shadow=16)
    c.relief(mask([disc(0, 0, 192)]), 'violet', 10, .8, shadow=0)
    for i, bits in enumerate(('111', '011', '010', '001', '000', '100', '101', '110')):  # Fuxi order, clockwise from the top, inner line first
        for n, whole in enumerate(bits):
            y = -138 - n * 17; bars = [P(f'M-34 {y - 5}L34 {y - 5}L34 {y + 5}L-34 {y + 5}Z')] if whole == '1' else [P(f'M-34 {y - 5}L-7 {y - 5}L-7 {y + 5}L-34 {y + 5}Z'), P(f'M7 {y - 5}L34 {y - 5}L34 {y + 5}L7 {y + 5}Z')]
            c.relief(mask([turn(b, i * 45) for b in bars]), 'gold', 5, shadow=2, line=1.5)
    c.relief(mask([disc(0, 0, 126)], [disc(0, 0, 112)]), 'gold', 7, round_=True, shadow=4); c.relief(mask([disc(0, 0, 112)]), 'dark', 8, shadow=0, line=0)
    lash = [turn(P('M-13 -78L0 -152L13 -78Z'), a) for a in (-52, -26, 0, 26, 52, 128, 154, 180, 206, 232)]
    c.relief(mask(lash), 'steel', 20, 1.2, shadow=6)
    c.relief(mask([P('M-206 0C-120 -96 -60 -112 0 -112C60 -112 120 -96 206 0C120 96 60 112 0 112C-60 112 -120 96 -206 0Z')]), 'gold', 22, 1.1)
    c.relief(mask([P('M-160 0C-92 -70 -46 -82 0 -82C46 -82 92 -70 160 0C92 70 46 82 0 82C-46 82 -92 70 -160 0Z')]), 'bone', 40, .5, round_=True, shadow=0)
    c.light(mask([disc(0, 0, 68)]), ['#3a0a8a', '#a040ff', '#f0c8ff'], 26, 1.1, 64, line=5)
    c.relief(mask([P('M-25 -25L25 -25L25 25L-25 25Z')]), 'dark', 25, shadow=0)
    c.light(mask([P('M-5 -5L5 -5L5 5L-5 5Z')]), glow, 8, 1)


def huyen_am(c):
    c.light(mask([disc(0, -40, 196)]), ['#b9a767', '#f5e6ae', '#fffbe4'], 30, .35, 90, line=3)
    yy, xx = np.mgrid[0:H * SS, 0:W * SS].astype(np.float32) / SS; inside = mask([disc(0, -40, 192)])
    sea = np.clip(noise(21, 20 * SS) - .35, 0, 1); c.over(np.array((150, 128, 84), np.float32), sea * inside * .5)
    c.relief(mask([disc(0, -40, 208)], [disc(34, -66, 196)]), 'gold', 14, 1, shadow=8)
    def t(p): return turn(p, 33, 0, 6)
    c.relief(mask([t(P('M-70 -290C-40 -316 40 -316 70 -290L74 -170C52 -150 52 -116 74 -96L70 190C52 204 52 226 66 242L60 300C30 322 -30 322 -60 300L-66 242C-52 226 -52 204 -70 190L-74 -96C-52 -116 -52 -150 -74 -170Z'))]), 'gold', 12, shadow=18)
    c.relief(mask([t(P('M-58 -284C-34 -302 34 -302 58 -284L62 -176C40 -152 40 -114 62 -90L58 184C40 204 40 226 54 246L50 292C26 308 -26 308 -50 292L-54 246C-40 226 -40 204 -58 184L-62 -90C-40 -114 -40 -152 -62 -176Z'))]), 'night', 26, .9, shadow=0, line=2)
    for y in (-246, 262): c.relief(mask([t(P(f'M-52 {y - 9}L52 {y - 9}L52 {y + 9}L-52 {y + 9}Z'))]), 'gold', 9, shadow=5)
    for i in range(7): c.relief(mask([t(disc(44, -200 + i * 62, 5))]), 'bone', 5, shadow=0, line=1)
    strings = [t(sweep(f'M{x} -244L{x} 260', [3.6, 3.6])) for x in (-36, -25, -14, -3, 8, 19)]
    c.light(mask(strings), ['#8fd0ff', '#e8f8ff', '#ffffff'], 7, .7)
    snapped = [t(sweep('M31 -244C31 -150 36 -120 84 -96C124 -80 130 -124 100 -122', [3.6, 4, 5, 2])), t(sweep('M31 260C31 150 40 96 88 84C128 78 126 124 98 116', [3.6, 4, 5, 2]))]
    c.light(mask(snapped), ['#ff5aa0', '#ffc0e0', '#ffffff'], 10, 1.2)


FLAGS = {  # file: emblem, cloth, metal, hem, gem
    'thien-phong-kiem-cac': (thien_phong, ['#020a18', '#0a2c52', '#1a5c94', '#62a8d8'], 'steel', 'fork', ['#1aa0e8', '#9fe8ff', '#ffffff']),
    'huyet-nham-dao-mon': (huyet_nham, ['#040202', '#170a0a', '#35181a', '#7a4440'], 'gold', 'spear', ['#ff2a10', '#ff9a30', '#fff3b0']),
    'pha-quan-thuong-tong': (pha_quan, ['#020306', '#0e1118', '#262c38', '#58647a'], 'steel', 'flat', ['#ff2020', '#ff9080', '#ffffff']),
    'thien-cong-lo-phu': (thien_cong, ['#0e0502', '#3c1606', '#7c340c', '#c8702a'], 'gold', 'flat', ['#ff5a08', '#ffd040', '#fffce0']),
    'van-linh-ngu-thu-coc': (van_linh, ['#010a04', '#07301a', '#125a30', '#4c9c58'], 'gold', 'three', ['#08a02c', '#7dff4a', '#f8ffd0']),
    'huyen-thuan-tong': (huyen_thuan, ['#0a0805', '#33291a', '#6e5c3c', '#b8a272'], 'gold', 'spear', ['#06a08c', '#4cf5d6', '#eafff8']),
    'thanh-ha-duoc-coc': (thanh_ha, ['#01100f', '#06403e', '#138078', '#7cd0bc'], 'gold', 'three', ['#f0a010', '#ffe470', '#ffffff']),
    'thien-co-lau': (thien_co, ['#07020f', '#23093f', '#4b1c7c', '#9462cc'], 'gold', 'fork', ['#8a1cff', '#d48aff', '#ffffff']),
    'huyen-am-cac': (huyen_am, ['#02030e', '#0c1040', '#202a78', '#6674c8'], 'gold', 'three', ['#8fd0ff', '#e8f8ff', '#ffffff']),
}


def draw(name):
    emblem, cloth, metal, hem, gem = FLAGS[name]
    c = Canvas(); banner(c, cloth, metal, hem, list(FLAGS).index(name) + 1); pole(c, metal, gem); emblem(c)
    FOLDER.mkdir(parents=True, exist_ok=True); c.finish().save(FOLDER / f'{name}.webp', quality=88, method=6)


if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(4) as pool: pool.map(draw, sys.argv[1:] or FLAGS)
