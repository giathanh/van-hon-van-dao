"""The ground of the farm, laid from 16x16 tiles: 800x550 pixels, shown twice as large on the 1600x1100 map.
Plots, pens, gates and the roads between them follow src/server/farm-rules.ts and world.ts; change them there, then here."""
from __future__ import annotations

from math import sin

from palette import *
from pixelstudio import CLEAR, Sprite, rgba

W, H, T = 800, 550, 16
PENS = {"ga": 140, "heo": 312, "de": 485, "bo": 657}  # centre x; all at y 445, 150 wide, 95 high
PEN_Y, PEN_W, PEN_H = 445, 150, 95
FIELD = (74, 150, 361, 309)  # turned earth around the twelve plots

TUFTS = {"co-1": [(3, 4), (11, 10)], "co-2": [(8, 3), (2, 11), (12, 13)], "co-3": [(5, 8)], "co-4": []}
BLADES = {"co-1": [(9, 2, 3), (2, 9, 4), (13, 14, 2)], "co-2": [(1, 6, 3), (10, 8, 4)], "co-3": [(11, 3, 3), (1, 13, 4), (12, 11, 2)], "co-4": [(4, 5, 3), (10, 12, 4)]}
LIP = [4, 4, 5, 5, 4, 3, 3, 4, 5, 5, 6, 5, 5, 4, 4, 4]  # how far grass reaches into a path; both ends agree, so edges join


def grass(name: str) -> Sprite:
    s = new(T, T)
    s.rect(0, 0, 15, 15, GRASS[1])
    for x, y, n in BLADES[name]:
        s.rect(x, y, x + n - 1, y, GRASS[2])
    for x, y in TUFTS[name]:
        for dx, dy, c in [(0, 0, 0), (1, 0, 0), (2, 0, 0), (0, -1, 2), (2, -1, 2), (1, -1, 3), (0, -2, 3), (3, -1, 0)]:
            s.px((x + dx) % T, (y + dy) % T, GRASS[c])
    if name == "co-3":
        for x, y, c in [(11, 7, SPEC), (10, 8, SPEC), (12, 8, SPEC), (11, 9, SPEC), (11, 8, GOLD_2), (11, 10, GRASS[0])]:
            s.px(x, y, c)
    return s


def dirt(variant: int = 0) -> Sprite:
    s = new(T, T)
    s.rect(0, 0, 15, 15, SOIL_4)
    for x, y, n in [[(2, 3, 4), (10, 6, 3), (5, 11, 5), (13, 13, 2)], [(6, 2, 3), (1, 8, 4), (11, 12, 3)]][variant]:
        s.rect(x, y, x + n - 1, y, SOIL_3)
    for x, y in [[(12, 2), (4, 7)], [(12, 5), (5, 12), (14, 9)]][variant]:  # pebbles
        s.px(x, y, CREAM_2)
        s.px((x + 1) % T, y, CREAM_1)
        s.px(x, y + 1, SOIL_2)
        s.px((x + 1) % T, y + 1, SOIL_2)
    return s


def floor(kind: str, variant: int = 0) -> Sprite:
    """Pen floors: straw over sand, mud, worn grass, straw over earth. And 'ruong', the turned earth of the field."""
    base, streak, light = {"ga": (SOIL_4, SOIL_3, GOLD_3), "heo": (SOIL_2, SOIL_1, SOIL_3), "de": (GRASS[2], GRASS[1], GRASS[3]), "bo": (SOIL_3, SOIL_2, GOLD_2), "ruong": (SOIL_3, SOIL_2, SOIL_4)}[kind]
    s = new(T, T)
    s.rect(0, 0, 15, 15, base)
    for x, y, n in [[(1, 2, 4), (9, 5, 5), (3, 10, 4), (11, 13, 3)], [(5, 1, 4), (0, 7, 3), (10, 9, 4), (4, 14, 5)], [(8, 3, 4), (2, 12, 3)]][variant]:
        s.rect(x, y, x + n - 1, y, streak)
    for x, y, d in [[(5, 6, 1), (12, 10, -1)], [(8, 4, -1), (2, 11, 1), (13, 13, 1)], [(4, 7, 1)]][variant]:
        if kind in ("ga", "bo"):  # straw lies about in short stalks
            s.line(x, y, x + 2 * d, y - 2, light)
            s.px(x + d, y, streak)
        elif kind == "de":
            s.rect(x, y, x + 2, y, light)
            s.px(x + 1, y - 1, light)
        else:
            s.rect(x, y, x + 1, y, light)
    return s


def edge(base: Sprite, n: bool, s_: bool, w: bool, e: bool, nw: bool, ne: bool, sw: bool, se: bool, green: Sprite) -> Sprite:
    """Grass creeps over a path tile from the named sides and corners."""
    out = new(T, T)

    def is_grass(x: int, y: int) -> bool:
        k = LIP
        return bool((n and y < k[x]) or (s_ and y > 15 - k[15 - x]) or (w and x < k[y]) or (e and x > 15 - k[15 - y]) or (n and w and x + y < 11) or (n and e and 15 - x + y < 11)
                    or (s_ and w and x + 15 - y < 11) or (s_ and e and 30 - x - y < 11) or (nw and x < 4 and y < 4 and x + y < 6) or (ne and x > 11 and y < 4 and 15 - x + y < 6)
                    or (sw and x < 4 and y > 11 and x + 15 - y < 6) or (se and x > 11 and y > 11 and 30 - x - y < 6))
    for y in range(T):
        for x in range(T):
            if is_grass(x, y):
                hem = any(0 <= x + dx < T and 0 <= y + dy < T and not is_grass(x + dx, y + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
                out.at[x, y] = rgba(GRASS[0]) if hem else green.at[x, y]
            else:
                out.at[x, y] = rgba(SOIL_2) if y and is_grass(x, y - 1) else base.at[x, y]  # light comes from the upper left, so grass above casts a line
    return out


def edges() -> dict[str, Sprite]:
    sides = {"n": "n", "s": "s", "w": "w", "e": "e", "nw": "nw", "ne": "ne", "sw": "sw", "se": "se"}
    names = {"bo-" + k: {{"n": "n", "s": "s_", "w": "w", "e": "e"}[c] for c in v} for k, v in sides.items()} | {"bo-goc-" + k: {k} for k in ("nw", "ne", "sw", "se")}
    return {name: edge(dirt(), *(k in on for k in ("n", "s_", "w", "e", "nw", "ne", "sw", "se")), grass("co-2")) for name, on in names.items()}


def tiles() -> dict[str, Sprite]:
    out = {n: grass(n) for n in TUFTS} | {"dat-1": dirt(), "dat-2": dirt(1)} | edges()
    return out | {f"nen-{k}-{v + 1}": floor(k, v) for k in ("ruong", *PENS) for v in range(3)}


def pick(x: int, y: int, n: int) -> int:
    """Scatters variants without a visible beat."""
    h = (x * 374761393 + y * 668265263) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return (h ^ (h >> 16)) % n


def roads() -> set[tuple[int, int]]:
    """Tiles of the paths (column, row)."""
    out = {(c, r) for r in (20, 21, 22) for c in range(2, 48)}  # lane in front of the pens, from the west hedge to the gate
    out |= {(c, r) for c in (29, 30) for r in range(10, 20)}  # to the house
    out |= {(c, r) for c in (38, 39) for r in range(15, 20)}  # to the barn
    out |= {(c, r) for c in range(31, 38) for r in (17, 18)}  # past the well
    out |= {(c, r) for c in (8, 9, 18, 19, 20, 29, 30, 31, 40, 41) for r in (23, 24)}  # to the four gates, two or three tiles so that they meet the middle
    return out


def patch(s: Sprite, x0: int, y0: int, x1: int, y1: int, kind: str, hem: str, wave: int = 2):
    """A worn floor with an uneven rim, two pixels at a time so no lone pixels show."""
    art = [floor(kind, v) for v in range(3)]

    def off(i: int, side: int) -> int:
        return pick(i // 3, side, wave + 1)

    def within(x: int, y: int) -> bool:
        a, b_ = min(x - x0, x1 - x), min(y - y0, y1 - y)
        if a + b_ < 5:
            return False
        return x0 + off(y, x0) <= x <= x1 - off(y, x1 + 7) and y0 + off(x, y0 + 3) <= y <= y1 - off(x, y1 + 5)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if within(x, y):
                rim = not (within(x - 1, y) and within(x + 1, y) and within(x, y - 1) and within(x, y + 1))
                s.at[x, y] = rgba(hem) if rim else art[pick(x // T, y // T, 3)].at[x % T, y % T]


def ground() -> Sprite:
    s = new(W, H)
    green = [grass(n) for n in TUFTS]
    earth = [dirt(), dirt(1)]
    road = roads()
    for r in range(-(-H // T)):
        for c in range(W // T):
            i = [0, 3, 1, 3, 0, 3, 2, 3, 1, 3, 3][pick(c, r, 11)]
            art = green[i]
            if (c, r) in road:
                near = {k: (c + dx, r + dy) not in road for k, dx, dy in (("n", 0, -1), ("s_", 0, 1), ("w", -1, 0), ("e", 1, 0), ("nw", -1, -1), ("ne", 1, -1), ("sw", -1, 1), ("se", 1, 1))}
                for k, a, b in (("nw", "n", "w"), ("ne", "n", "e"), ("sw", "s_", "w"), ("se", "s_", "e")):
                    near[k] = near[k] and not near[a] and not near[b]
                art = earth[pick(c, r, 2)]
                if any(near.values()):
                    art = edge(art, *(near[k] for k in ("n", "s_", "w", "e", "nw", "ne", "sw", "se")), grass("co-2"))
            s.im.paste(art.im, (c * T, r * T))
    s.at = s.im.load()

    # a darker belt of grass under the trees around the farm: the same tile, each tone one step down
    lower = {rgba(GRASS[3]): rgba(GRASS[2]), rgba(GRASS[2]): rgba(GRASS[1]), rgba(GRASS[1]): rgba(GRASS[0])}

    def wave(v: int, seed: int) -> int:
        return round(5 * sin(v / 31 + seed) + 3 * sin(v / 11 + seed * 2)) + LIP[v % T] - 4

    def deep(x: int, y: int) -> bool:
        return x < 22 + wave(y, 1) or x >= W - 24 - wave(y, 2) or y < 50 + wave(x, 3) or y >= H - 16 - wave(x, 4)
    for y in range(H):
        for x in range(W):
            if deep(x, y) and s.at[x, y] in lower:
                s.at[x, y] = lower[s.at[x, y]]

    patch(s, *FIELD, "ruong", SOIL_2)
    for name, x in PENS.items():
        patch(s, x - PEN_W // 2 - 3, PEN_Y - PEN_H // 2 - 3, x + PEN_W // 2 + 3, PEN_Y + PEN_H // 2 + 4, name, {"ga": SOIL_3, "heo": SOIL_1, "de": GRASS[1], "bo": SOIL_2}[name])
        for i in range(-22, 22):  # trodden earth in the gateway hides the rim of the floor
            for y in range(PEN_Y - PEN_H // 2 - 4, PEN_Y - PEN_H // 2 + 6 + pick((x + i) // 3, 9, 3)):
                s.at[x + i, y] = earth[0].at[(x + i) % T, y % T]
    # the wallow of the pigs
    wx, wy = PENS["heo"] + 34, PEN_Y + 26
    for rx, ry, c in ((25, 12, SOIL_1), (23, 10, SOIL_0), (22, 9, SOIL_1)):
        s.ellipse(wx - rx, wy - ry, wx + rx, wy + ry, c)
    for x, y, n in [(wx - 12, wy - 4, 8), (wx + 3, wy + 2, 10), (wx - 16, wy + 3, 5)]:
        s.rect(x, y, x + n, y, SOIL_2)
        s.rect(x + 2, y + 1, x + n - 2, y + 1, CREAM_0)
    # flagstones round the well and before the two doors: broken sizes, some grown over, joints of earth
    for cx, cy, rx, ry in ((545, 280, 38, 17), (480, 176, 24, 9), (625, 248, 28, 9)):
        for r, y in enumerate(range(cy - ry, cy + ry, 8)):
            half = rx * (1 - ((y + 4 - cy) / (ry + 4)) ** 2) ** .5
            x = round(cx - half) + pick(r, cx, 4)
            while x < cx + half - 6:
                n = 8 + pick(x, y, 6)
                if pick(x, y + 1, 9):
                    s.rect(x, y, x + n - 2, y + 6, STONE[1])
                    s.rect(x, y, x + n - 3, y + 5, STONE[2])
                    s.rect(x, y, x + n - 4, y, STONE[3])
                    s.rect(x, y + 7, x + n - 2, y + 7, SOIL_2)
                    s.rect(x + n - 1, y, x + n - 1, y + 7, SOIL_2)
                    s.px(x, y, STONE[1])
                    s.px(x + n - 2, y + 6, SOIL_2)
                    if n > 10:
                        s.rect(x + 3, y + 3, x + 5, y + 3, STONE[1])
                x += n
    assert all(s.at[x, y] != CLEAR for x in range(0, W, 7) for y in range(0, H, 7))
    return s
