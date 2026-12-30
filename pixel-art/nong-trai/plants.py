"""Crops in their three stages (the game calls them mam, lon and chin) and the trees around the farm."""
from __future__ import annotations

from palette import *  # noqa: F403
from pixelstudio import Sprite

LEAF_KEY = {"o": OUTLINE, "l": LEAF_1, "L": LEAF_2, "H": LEAF_3, "h": LEAF_4, "W": CAR_3, "C": CAR_2, "c": CAR_1, "D": CAR_0, "s": SOIL_0, "S": SOIL_1}
CABBAGE_KEY = {"o": OUTLINE, "l": LEAF_0, "L": LEAF_1, "H": LEAF_2, "h": LEAF_3, "*": LEAF_4}
EAR_KEY = {"o": OUTLINE, "l": LEAF_1, "L": LEAF_2, "H": LEAF_3, "h": LEAF_4, "g": GOLD_0, "G": GOLD_2, "Y": GOLD_3}

CARROT = {
    "carot-mam": ["....oo.oo.......", "...oHhoHho......", "...oLHLHLo......", "....oLLlo.......", ".....oLo........", "....ssLss......."],
    "carot-lon": ["......oo........", "...oooHho.oo....", "..oHhoHLooHho...", "..oLHoLHoHLlo...", "...oLHLHHLlo....", ".oo.oLHLLlo.....", "oHhooLHLlooo....", "oLLHHLHLLHHho...", ".oollLLLlLlo....", "...ooLLlooo.....", "...sssllsss....."],
    "carot-chin": [".....oo..oo.....", "..oooHhooHho....", ".oHhoHLooHLooo..", ".oLHooLHoLHoHho.", "..oLHoLHHLoHLlo.", ".oooLHLHLLHLlo..", "oHHhoLHLLHLloo..", "oLLLHLLHLLlLHho.", ".ooollLLLllLlo..", "...oolLLllooo...",
                   "...oWWCCCcco....", "..oWWCCCCCcco...", "..oWCCCcCCcDo...", "..oCCCCCCccDo...", "...oDccCCcDo....", "..sSsDDDDDsSs..."],
}
RAU_LON = [
    "...hHHl...",
    "..hHLLll..",
    ".HHLLlLLl.",
    "hHLlHHlLLo",
    "HLLlHLlLlo",
    "lLllLLlllo",
    ".ollllllo.",
    "..oooooo..",
]
RAU_CHIN = [
    "....oHHHo....",
    "..oHHhhhHHo..",
    ".oHhhLLhhLLo.",
    "oHLhHHLLhLllo",
    "oHhHLhLLhlllo",
    "oLLhLHHLLLLoo",
    "olLLlLLllLlo.",
    ".olLllllLLo..",
    "..oolllloo...",
    "...oooooo....",
]
LUA_LON = [
    "h...h.....h.",
    "HL..H....HL.",
    ".HL.HL..HLl.",
    ".lLlHLlHLl..",
    "..lLLlLLll..",
    "..olLLlllo..",
    "...oLLllo...",
    "...olLLlo...",
    "....olLo....",
    "....oooo....",
]
LUA_CHIN = [
    "...gGG...GGg...",
    ".gGYgG..gGgYGg.",
    "gGYg..Y..g..GYg",
    "gGo..GYY.G...Gg",
    ".o..H.YG.H...o.",
    "...hH.HL.H.....",
    "...HL.HL.HL....",
    "....H.HL.l.....",
    "....lLHLlL.....",
    "....olLLlo.....",
    ".....oLLo......",
    ".....oooo......",
]
BAP_LON = [
    ".....hH.....",
    ".....HL.....",
    ".hhH.HL.....",
    "hHLLlHL.HH..",
    "lLllLHLlHHL.",
    ".oollHLllLL.",
    "...ooHLlloo.",
    "....oHLlo...",
    "....olLlo...",
    "....olLlo...",
    "....olLlo...",
    ".....ooo....",
]
BAP_CHIN = [
    "....g..Y..g...",
    "....gG.Y.Gg...",
    ".....gHLg.....",
    ".hhH.oHLo.....",
    "hHLLloHLl.HH..",
    "lLllloYYGoHLL.",
    ".oooolGYGoLLo.",
    "...ooHYYgoLo..",
    "....oHGGgLo...",
    "...hLLGggLlo..",
    "..hLLlLLllo...",
    "..ooolLlloo...",
    ".....oLlo.....",
    ".....oLlo.....",
    ".....olLo.....",
    "......oo......",
]
# Bright leaves on the heart of a ripe cabbage
for _y, _x0, _x1 in ((2, 4, 6), (3, 3, 5), (4, 3, 4)):
    RAU_CHIN[_y] = RAU_CHIN[_y][:_x0] + "*" * (_x1 - _x0 + 1) + RAU_CHIN[_y][_x1 + 1:]

STAGES = {
    "mam": (CARROT["carot-mam"], LEAF_KEY), "carot-lon": (CARROT["carot-lon"], LEAF_KEY), "carot-chin": (CARROT["carot-chin"], LEAF_KEY),
    "rau-lon": (RAU_LON, LEAF_KEY), "rau-chin": (RAU_CHIN, CABBAGE_KEY), "lua-lon": (LUA_LON, LEAF_KEY), "lua-chin": (LUA_CHIN, EAR_KEY),
    "bap-lon": (BAP_LON, LEAF_KEY), "bap-chin": (BAP_CHIN, EAR_KEY),
}


def plant(name: str, flip: bool = False) -> Sprite:
    """One plant with a full outline, its foot at the bottom centre."""
    rows, key = STAGES[name]
    h = 24 if name.startswith("bap") else 20
    s = grid(rows, key, 18, h, (18 - max(map(len, rows))) // 2, h - 2 - len(rows), flip=flip)
    s.outline(OUTLINE)
    w = 5 if name == "mam" else 7
    for x in range(9 - w, 9 + w):  # the hollow it stands in
        if not s.at[x, h - 2][3]:
            s.px(x, h - 2, SOIL_0)
    return s


def bed(name: str) -> Sprite:
    """The six plants of a plot, two rows of three, on the ridges of the soil. Same canvas and feet for every stage."""
    h, feet = (48, (21, 39)) if name.startswith("bap") else (44, (18, 36))
    s = new(58, h)
    for row, foot in enumerate(feet):
        for i, x in enumerate((11, 29, 47)):
            p = plant(name, flip=(i + row) % 2 == 1)
            s.im.alpha_composite(p.im, (x - 9, max(0, foot - p.h + 3)), (0, max(0, p.h - 3 - foot)))
    s.at = s.im.load()
    return s


# ---------------- trees ----------------
def tree_canvas(w: int, h: int) -> Sprite:
    """Two spare columns on each side, for the outline and the wind."""
    s = new(w + 4, h)
    s.shift = (2, 0)
    return s


STEP = [[0, .16, .3, .1], [.24, .34, .2, 0], [.1, 0, .16, .3], [.2, 0, .24, .34]]  # leaf-shaped steps where two tones or the edge meet


def clump(s: Sprite, cx: int, cy: int, rx: int, ry: int, ramp: list[str], ragged: float = .6):
    """A ball of leaves lit from the top left. ramp: five tones, dark to light."""
    for y in range(cy - ry - 1, cy + ry + 2):
        for x in range(cx - rx - 1, cx + rx + 2):
            dx, dy, j = (x - cx) / rx, (y - cy) / ry, STEP[(y // 2) % 4][(x // 2 + y // 8) % 4]
            r = dx * dx + dy * dy
            if r > .88 + j * ragged:
                continue
            light = -.42 * dx - .8 * dy + j * .75 - (.35 if r > .8 and dy > 0 else 0)
            s.px(x, y, ramp[4] if light > .98 else ramp[3] if light > .6 else ramp[2] if light > .05 else ramp[1] if light > -.5 else ramp[0])


LEAVES = [LEAF_0, LEAF_1, LEAF_2, LEAF_3, LEAF_4]
NEEDLES = [SLATE[0], LEAF_0, LEAF_1, LEAF_2, LEAF_3]  # pine and cypress stay darker and cooler


def fruit(s: Sprite, x: int, y: int):
    s.ellipse(x - 1, y - 1, x + 4, y + 4, LEAF_0)
    s.rect(x, y + 1, x + 3, y + 2, CAR_1)
    s.rect(x + 1, y, x + 2, y + 3, CAR_1)
    s.rect(x, y + 1, x + 2, y + 1, CAR_2)
    s.rect(x + 1, y, x + 1, y + 2, CAR_2)
    s.px(x + 1, y + 1, CAR_3)


def cay_hong() -> Sprite:
    """Persimmon."""
    s = tree_canvas(72, 78)
    s.polygon([(30, 74), (32, 48), (40, 48), (43, 74)], WOOD_1)
    s.polygon([(30, 74), (32, 48), (35, 48), (35, 74)], WOOD_2)
    for x0, y0, x1, y1, c in [(33, 52, 32, 70, WOOD_3), (39, 54, 40, 72, WOOD_0), (37, 60, 37, 69, WOOD_0), (32, 52, 22, 42, WOOD_1), (33, 53, 23, 43, WOOD_1), (40, 53, 50, 43, WOOD_0), (40, 54, 51, 44, WOOD_0)]:
        s.line(x0, y0, x1, y1, c)
    s.polygon([(24, 75), (31, 69), (34, 75)], WOOD_2)
    s.polygon([(39, 75), (42, 69), (49, 75)], WOOD_1)
    s.rect(33, 73, 40, 75, WOOD_1)
    for c in [(36, 38, 15, 11), (16, 40, 14, 10), (56, 40, 14, 10), (11, 28, 10, 9), (61, 28, 10, 9), (24, 26, 14, 12), (48, 26, 14, 12), (36, 14, 15, 12)]:
        clump(s, *c, LEAVES)
    for x, y in [(20, 45), (47, 44), (12, 33), (30, 31), (57, 33), (40, 21), (25, 17), (59, 47), (36, 46)]:
        fruit(s, x, y)
    s.outline(OUTLINE)
    return s


def cay_da() -> Sprite:
    """Banyan: a wide crown, hanging roots, a trunk of several stems."""
    s = tree_canvas(92, 86)
    for x0, x1, c in [(34, 41, WOOD_1), (50, 57, WOOD_0), (40, 52, WOOD_1)]:
        s.polygon([(x0, 82), (x0 + 3, 46), (x1 + 1, 46), (x1 + 2, 82)], c)
    s.polygon([(35, 82), (38, 46), (41, 46), (39, 82)], WOOD_2)
    s.polygon([(43, 82), (45, 46), (48, 46), (47, 82)], WOOD_2)
    for x, y0, y1, c in [(37, 52, 78, WOOD_3), (45, 50, 80, WOOD_3), (42, 48, 80, WOOD_0), (50, 52, 80, WOOD_0), (55, 50, 78, WOOD_0)]:
        s.line(x, y0, x, y1, c)
    for pts, c in [([(22, 83), (35, 72), (40, 83)], WOOD_2), ([(52, 83), (57, 72), (70, 83)], WOOD_1), ([(38, 83), (46, 76), (54, 83)], WOOD_1), ([(30, 83), (36, 78), (38, 83)], WOOD_3)]:
        s.polygon(pts, c)
    s.line(36, 50, 20, 38, WOOD_1)
    s.line(37, 51, 21, 39, WOOD_1)
    s.line(55, 50, 72, 38, WOOD_0)
    s.line(55, 51, 72, 39, WOOD_0)
    for x, y1 in [(13, 62), (18, 57), (25, 66), (30, 60), (62, 64), (67, 58), (74, 67), (79, 59)]:
        s.line(x, 44, x, y1, WOOD_1)
        s.px(x, y1, WOOD_2)
    for c in [(46, 42, 18, 11), (18, 40, 16, 11), (74, 40, 16, 11), (12, 27, 11, 10), (80, 27, 11, 10), (30, 27, 17, 13), (62, 27, 17, 13), (46, 14, 20, 13), (24, 15, 13, 10), (68, 15, 13, 10)]:
        clump(s, *c, LEAVES)
    for x, y in [(27, 82), (28, 81), (60, 82), (44, 82), (65, 82)]:
        s.rect(x, y, x + 3, y + 1, LEAF_2)
        s.px(x + 1, y - 1, LEAF_3)
    s.outline(OUTLINE)
    return s


def cay_thong() -> Sprite:
    """Leaning pine with flat pads of needles, on a rock."""
    s = tree_canvas(88, 80)
    for x, y, r, h in [(32, 72, 13, 7), (52, 73, 14, 6), (42, 70, 12, 8)]:
        s.ellipse(x - r, y - h, x + r, y + h - 1, STONE[1])
        s.ellipse(x - r + 1, y - h, x + r - 5, y + h - 6, STONE[2], only="opaque")
        s.line(x - r + 4, y - h + 2, x, y - h + 1, STONE[3], only="opaque")
        s.line(x + 3, y - 2, x + 6, y + 3, STONE[0], only="opaque")
    path = [(38, 68), (36, 60), (39, 52), (47, 46), (51, 38), (48, 30), (42, 24), (43, 14)]
    for (x0, y0), (x1, y1), w in zip(path, path[1:], (8, 7, 7, 6, 5, 5, 4)):
        s.polygon([(x0, y0), (x0 + w, y0), (x1 + w - 1, y1), (x1, y1)], WOOD_1)
        s.line(x0 + 1, y0, x1 + 1, y1, WOOD_3)
        s.line(x0 + 2, y0, x1 + 2, y1, WOOD_2)
        s.line(x0 + w - 1, y0, x1 + w - 2, y1, WOOD_0)
    for x, y, d in [(39, 66, -1), (45, 66, 1)]:
        s.polygon([(x, y), (x + 8 * d, y + 6), (x + 2 * d, y + 5)], WOOD_1)
    for x0, y0, x1, y1 in [(38, 54, 18, 48), (52, 42, 72, 46), (49, 31, 24, 30), (47, 27, 70, 27)]:
        s.line(x0, y0, x1, y1, WOOD_1)
        s.line(x0, y0 + 1, x1, y1 + 1, WOOD_0)
    for cx, cy, rx in [(16, 47, 15), (70, 45, 16), (22, 29, 17), (68, 25, 18), (45, 10, 20), (36, 15, 13)]:
        clump(s, cx, cy, rx, 7, NEEDLES, .4)
        for x in range(cx - rx + 4, cx + rx - 5, 5):
            s.px(x, cy - 7, LEAF_3)
    s.outline(OUTLINE)
    return s


def cay_tung() -> Sprite:
    """Cypress: one tall flame of needles."""
    s = tree_canvas(34, 78)
    s.rect(14, 68, 19, 75, WOOD_1)
    s.rect(14, 68, 15, 75, WOOD_2)
    s.rect(12, 74, 21, 76, WOOD_1)
    s.rect(12, 74, 15, 74, WOOD_3)
    for i in range(9):
        y = 62 - i * 6
        r = [14, 15, 14, 13, 12, 10, 8, 6, 4][i]
        clump(s, 16, y, r, 8, NEEDLES, .5)
        clump(s, 16 - r // 3, y - 2, max(2, r // 2), 5, NEEDLES, .5)
    s.polygon([(15, 2), (18, 2), (19, 12), (14, 12)], LEAF_1)
    s.line(15, 3, 15, 11, LEAF_2)
    s.outline(OUTLINE)
    return s


def cay_tre() -> Sprite:
    """Bamboo clump."""
    s = tree_canvas(76, 76)
    for x, top, lean in [(24, 12, -3), (47, 8, 3), (31, 4, -1), (53, 18, 6), (40, 2, 1), (18, 24, -6)]:
        for y in range(top, 73):
            xx = x + round(lean * (1 - (y - top) / (73 - top)) ** 1.6)
            joint = (y - top) % 11 == 10
            for i, c in enumerate((LEAF_4, LEAF_3, LEAF_2, LEAF_1)):
                s.px(xx + i, y, LEAF_0 if joint else c)
            s.px(xx - 1, y, OUTLINE)
            s.px(xx + 4, y, OUTLINE)
            if (y - top) % 11 == 0 and y > top:
                s.rect(xx, y, xx + 3, y, LEAF_4)
    leaf = ["LLl......", "hHLLl....", ".hHHLLl..", "...HHLLl.", ".....HLLl", ".......Ll"]
    key = {"l": LEAF_1, "L": LEAF_2, "H": LEAF_3, "h": LEAF_4}
    for i, (x, y) in enumerate([(26, 8), (44, 5), (52, 12), (58, 20), (50, 26), (33, 18), (60, 30), (46, 36), (56, 40), (36, 30)]):
        grid(leaf, key, ox=x, oy=y, s=s)
    for x, y in [(18, 6), (9, 12), (4, 22), (12, 26), (20, 18), (2, 32), (15, 36), (24, 28), (8, 42), (26, 42)]:
        grid(leaf, key, ox=x, oy=y, s=s, flip=True)
    for x in range(12, 62, 6):
        for dx, h in ((0, 3), (1, 6), (2, 4), (3, 7), (4, 3)):
            s.rect(x + dx, 74 - h, x + dx, 74, LEAF_1 if dx % 2 else LEAF_2)
            s.px(x + dx, 74 - h, LEAF_3)
    s.outline(OUTLINE)
    return s


def cay_chuoi() -> Sprite:
    """Banana: broad leaves with a pale rib, one bunch."""
    s = tree_canvas(68, 64)
    s.polygon([(28, 61), (30, 28), (37, 28), (40, 61)], LEAF_2)
    s.polygon([(28, 61), (30, 28), (32, 28), (32, 61)], LEAF_3)
    s.polygon([(36, 61), (35, 30), (37, 30), (40, 61)], LEAF_1)
    for y in (38, 47, 55):
        s.line(30, y, 38, y + 2, LEAF_1)
        s.line(30, y + 1, 34, y + 2, GOLD_2)
    # back leaves first; each is a bent blade drawn along its rib
    blades = [((33, 28), (20, 4), (8, 12), 1), ((34, 28), (47, 3), (60, 12), 1), ((33, 29), (14, 14), (2, 34), 2), ((34, 29), (53, 14), (65, 34), 2), ((33, 29), (24, 18), (12, 44), 3), ((34, 29), (44, 18), (55, 44), 3), ((33, 27), (35, 12), (31, 2), 2)]
    for a, b, c, tone in blades:
        line = []
        for i in range(41):
            t = i / 40
            x, y = (round((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * b[k] + t * t * c[k]) for k in (0, 1))
            wide = round(6.5 * (1 - abs(2 * t - 1.05) ** 2.2)) if t > .1 else 0
            line.append((x, y, max(0, wide)))
        lit, dim = (LEAF_3, LEAF_2) if tone < 3 else (LEAF_2, LEAF_1)
        up = abs(c[1] - a[1]) > 2 * abs(c[0] - a[0]) and c[1] < a[1]  # an upright blade is wide sideways, the others up and down
        for x, y, w in line:  # edge, then the lit half and the shaded half on either side of the rib
            s.rect(x - (w + 1 if up else 1), y - (1 if up else w + 1), x + (w + 1 if up else 1), y + (1 if up else w + 1), LEAF_0)
        for i, (x, y, w) in enumerate(line):
            s.rect(x - (w if up else 0), y - (0 if up else w), x if up else x + 1, y + 1 if up else y, lit)
            s.rect(x, y, x + (w if up else 1), y + (1 if up else w), dim)
            if i % 7 == 3 and w > 2 and not up:
                s.line(x, y - w, x, y - 1, dim)
        for x, y, _ in line:
            s.px(x, y, LEAF_4)
    for x, y in [(38, 32), (41, 33), (44, 32), (39, 36), (42, 37), (45, 35)]:
        s.rect(x, y, x + 2, y + 3, GOLD_2)
        s.rect(x, y, x, y + 2, GOLD_3)
        s.px(x + 1, y + 4, GOLD_0)
    s.outline(OUTLINE)
    return s


def sway(s: Sprite, reach: float = .62) -> Sprite:
    """Second frame of a plant in the wind: whole rows of the crown move one pixel, the trunk stays."""
    out, top = new(s.w, s.h), round(s.h * reach)
    for y in range(s.h):
        d = 1 if y < top * .55 or (y < top and y // 3 % 2 == 0) else 0
        for x in range(s.w - d):
            if s.at[x, y][3]:
                out.at[x + d, y] = s.at[x, y]
    return out


TREES = {"cay-hong": cay_hong, "cay-da": cay_da, "cay-thong": cay_thong, "cay-tung": cay_tung, "cay-tre": cay_tre, "cay-chuoi": cay_chuoi}
