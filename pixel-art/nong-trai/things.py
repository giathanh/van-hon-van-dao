"""Everything on the farm that is not a plant, an animal or an icon: plots, fences, props, buildings and the farmer."""
from __future__ import annotations

from math import cos, pi, sin

from palette import *
from pixelstudio import Sprite, rgba


def draw_coc() -> Sprite:
    s = new(14, 24)
    s.polygon([(4, 4), (7, 1), (10, 4), (10, 22), (4, 22)], WOOD_1)
    s.rect(4, 4, 6, 22, WOOD_2)
    s.rect(4, 5, 4, 21, WOOD_3)
    s.line(7, 5, 7, 19, WOOD_0)
    s.line(9, 7, 9, 16, WOOD_0)
    px(s, 5, 3, WOOD_3)
    px(s, 6, 2, WOOD_3)
    px(s, 7, 2, WOOD_2)
    px(s, 8, 3, WOOD_1)
    s.outline(OUTLINE)
    return s


def draw_soil() -> Sprite:
    """Cozy tilled garden bed (64x48 1x master -> 128x96 @ 2x) with 2 broad raised planting rows."""
    s = new(64, 48)
    s.rect(2, 2, 61, 45, SOIL_0)
    s.ellipse(2, 2, 8, 8, SOIL_0)
    s.ellipse(55, 2, 61, 8, SOIL_0)
    s.ellipse(2, 39, 8, 45, SOIL_0)
    s.ellipse(55, 39, 61, 45, SOIL_0)
    # Base loam trough
    s.rect(4, 4, 59, 43, SOIL_1)
    # Outer beveled rim
    s.line(5, 4, 58, 4, SOIL_3)
    s.line(4, 5, 4, 42, SOIL_3)
    s.line(5, 43, 58, 43, SOIL_0)
    s.line(59, 5, 59, 42, SOIL_0)
    # 2 wide raised planting mounds aligned EXACTLY with the 2 rows of crops!
    # In farm.ts crops anchor at bottom of soil bed (y=44 of 48) with feet at y=18 & y=36
    # Wait: crops are 58x44 centered on bed -> foot y = 4 + 18 = 22 and 4 + 36 = 40 (minus 2px bottom pad)
    for top, bot in [(9, 22), (27, 40)]:
        s.rect(6, top, 57, bot, SOIL_2)
        s.line(7, top, 56, top, SOIL_3)
        s.line(7, top + 1, 56, top + 1, SOIL_3)
        s.line(6, bot, 57, bot, SOIL_0)
        # Subtle mid-ridge highlight furrow
        mid = (top + bot) // 2
        s.line(8, mid, 55, mid, SOIL_3)
    # Subtle clod & pebble texture (deterministic via seed)
    s.noise(7, 9, 56, 40, SOIL_3, density=0.05, seed=11, only=SOIL_2)
    s.noise(7, 9, 56, 40, SOIL_1, density=0.06, seed=29, only=SOIL_2)
    for cx, cy in [(14, 12), (41, 14), (26, 30), (49, 32), (12, 33)]:
        px(s, cx, cy, SOIL_4)
    # Rounded natural worn corners
    for x, y in [(2, 2), (61, 2), (2, 45), (61, 45)]:
        s.px(x, y, None)
    return s


def stamp(rows: list[str], key: dict[str, str]) -> Sprite:
    """A hand-placed grid, one character per pixel, with room for the outline."""
    s = grid(rows, key, max(map(len, rows)) + 2, len(rows) + 2, 1, 1)
    s.outline(OUTLINE)
    return s


LEAF_KEY = {"l": LEAF_1, "L": LEAF_2, "H": LEAF_3, "j": LEAF_4}


def draw_coc_vine() -> Sprite:
    """The fence post with a bindweed climbing it, for one post in five."""
    s = draw_coc()
    for x, y, c in [
        (4, 20, LEAF_1), (5, 19, LEAF_2), (6, 18, LEAF_2), (7, 17, LEAF_1), (8, 16, LEAF_2), (9, 15, LEAF_2), (9, 14, LEAF_1),
        (8, 13, LEAF_1), (7, 12, LEAF_2), (6, 11, LEAF_2), (5, 10, LEAF_1), (4, 9, LEAF_2),
        (3, 18, LEAF_3), (4, 18, LEAF_3), (4, 17, LEAF_4), (10, 14, LEAF_3), (11, 14, LEAF_2), (10, 13, LEAF_4),
        (3, 9, LEAF_3), (3, 8, LEAF_4), (2, 9, LEAF_2), (5, 8, LEAF_3),
        (11, 12, PIG_3), (10, 11, PIG_2), (12, 11, PIG_2), (11, 10, PIG_3), (11, 11, GOLD_3),
    ]:
        px(s, x, y, c)
    return s


def draw_thanh() -> Sprite:
    """Fence rail, repeats every 32 px; the grain and a knot keep it from reading as a drawn bar."""
    s = new(32, 5)
    s.rect(0, 0, 31, 4, OUTLINE)
    s.rect(0, 1, 31, 1, WOOD_3)
    s.rect(0, 2, 31, 2, WOOD_2)
    s.rect(0, 3, 31, 3, WOOD_1)
    for x0, x1, y, c in [(3, 8, 1, WOOD_2), (13, 15, 2, WOOD_1), (19, 25, 1, WOOD_2), (22, 24, 2, WOOD_1), (28, 30, 3, WOOD_0), (6, 9, 3, WOOD_0)]:
        s.rect(x0, y, x1, y, c)
    return s


def draw_tru() -> Sprite:
    """Gate post: a squared log on a stone foot, a cap board and a red cord, the accent colour of the village."""
    s = new(16, 36)
    s.rect(5, 6, 10, 31, WOOD_1)
    s.rect(5, 6, 7, 31, WOOD_2)
    s.rect(5, 7, 5, 30, WOOD_3)
    s.line(9, 11, 9, 17, WOOD_0)
    s.line(8, 22, 8, 28, WOOD_0)
    s.rect(2, 3, 13, 5, WOOD_2)
    s.rect(2, 3, 13, 3, WOOD_3)
    s.rect(2, 5, 13, 5, WOOD_0)
    s.rect(4, 2, 11, 2, WOOD_2)
    s.rect(4, 9, 11, 11, RED_1)
    s.rect(4, 11, 11, 11, RED_0)
    px(s, 5, 9, PIG_2)
    s.rect(10, 12, 10, 16, RED_1)
    px(s, 11, 15, RED_1)
    px(s, 10, 17, GOLD_2)
    s.rect(3, 30, 12, 33, CREAM_1)
    s.rect(3, 30, 8, 30, CREAM_2)
    s.rect(3, 33, 12, 33, CREAM_0)
    s.rect(7, 31, 7, 32, CREAM_0)
    s.outline(OUTLINE)
    return s


def draw_bien() -> Sprite:
    """Name board over a pen. No lettering: the game writes the name."""
    s = new(50, 17)
    s.rect(1, 3, 48, 15, WOOD_1)
    s.rect(1, 3, 48, 3, WOOD_3)
    s.rect(1, 4, 48, 8, WOOD_2)
    s.rect(1, 9, 48, 9, WOOD_0)
    s.rect(1, 15, 48, 15, WOOD_0)
    for x0, x1, y, c in [(5, 12, 6, WOOD_1), (30, 41, 5, WOOD_1), (17, 24, 7, WOOD_1), (8, 18, 12, WOOD_0), (28, 36, 13, WOOD_0)]:
        s.rect(x0, y, x1, y, c)
    for x in (3, 46):
        px(s, x, 5, GOLD_3)
        px(s, x, 6, GOLD_0)
        px(s, x, 12, GOLD_2)
    for x, y in [(1, 3), (48, 3), (1, 15), (48, 15)]:
        s.px(x, y, None)
    s.outline(OUTLINE)
    return s


def draw_mang(water: bool = False) -> Sprite:
    """Feed trough heaped with grain, or the water trough: same planks, other filling."""
    s = new(40, 19)
    s.rect(4, 13, 7, 17, WOOD_0)
    s.rect(32, 13, 35, 17, WOOD_0)
    s.polygon([(2, 6), (37, 6), (35, 14), (4, 14)], WOOD_1)
    s.rect(3, 7, 36, 9, WOOD_2)
    s.rect(3, 7, 36, 7, WOOD_3)
    s.rect(4, 10, 35, 10, WOOD_0)
    for x0, x1, y in [(9, 14, 9), (22, 29, 8), (12, 20, 12), (27, 32, 13)]:
        s.rect(x0, y, x1, y, WOOD_1 if y < 10 else WOOD_0)
    if water:
        s.rect(3, 3, 36, 5, TEAL_0)
        s.rect(4, 4, 35, 5, TEAL_1)
        for x0, x1, y in [(7, 13, 4), (19, 22, 5), (27, 32, 4)]:
            s.rect(x0, y, x1, y, TEAL_2)
        px(s, 9, 4, SPEC)
        px(s, 29, 4, SPEC)
        s.rect(2, 3, 2, 6, WOOD_2)
        s.rect(37, 3, 37, 6, WOOD_1)
        s.rect(3, 2, 36, 2, WOOD_1)
    else:
        s.ellipse(4, 2, 18, 8, GOLD_1)
        s.ellipse(14, 1, 35, 8, GOLD_1)
        s.ellipse(5, 2, 16, 5, GOLD_2, only="opaque")
        s.ellipse(16, 1, 32, 5, GOLD_2, only="opaque")
        for x, y in [(8, 3), (12, 3), (19, 2), (22, 3), (26, 2), (29, 4)]:
            s.rect(x, y, x + 1, y, GOLD_3)
        for x, y in [(10, 5), (15, 5), (21, 5), (25, 5), (31, 5)]:
            s.rect(x, y, x + 1, y, GOLD_0)
        s.rect(3, 6, 36, 7, WOOD_3)
        s.rect(3, 7, 36, 9, WOOD_2)
        s.rect(9, 9, 14, 9, WOOD_1)
    s.outline(OUTLINE)
    return s


def draw_rom() -> Sprite:
    """Two tied bales and one on top."""
    s = new(44, 34)
    for x, y in [(2, 17), (22, 17), (12, 3)]:
        s.rect(x, y, x + 19, y + 14, GOLD_1)
        s.rect(x, y, x + 19, y + 4, GOLD_2)
        s.rect(x + 1, y, x + 17, y + 1, GOLD_3)
        s.rect(x, y + 12, x + 19, y + 14, GOLD_0)
        for dx, dy, n, c in [(2, 6, 4, GOLD_2), (9, 7, 3, GOLD_2), (14, 9, 4, GOLD_2), (4, 10, 3, GOLD_0), (11, 11, 4, GOLD_2), (8, 3, 3, GOLD_1), (15, 5, 3, GOLD_1), (2, 3, 2, GOLD_1)]:
            s.rect(x + dx, y + dy, x + dx + n - 1, y + dy, c)
        for cx in (x + 5, x + 14):
            s.rect(cx, y, cx, y + 14, RED_0)
            s.rect(cx, y, cx, y + 4, RED_1)
        s.rect(x, y + 15, x + 19, y + 15, OUTLINE)
    s.rect(21, 18, 21, 31, OUTLINE)
    s.rect(3, 17, 11, 17, GOLD_3)
    s.outline(OUTLINE)
    return s


def draw_chuong_ga() -> Sprite:
    """Hen house on legs, thatched, with a round door and a ramp."""
    s = new(50, 46)
    s.rect(9, 34, 12, 43, WOOD_0)
    s.rect(37, 34, 40, 43, WOOD_0)
    # plank wall
    s.rect(8, 20, 41, 36, WOOD_1)
    for y in (21, 25, 29, 33):
        s.rect(8, y, 41, y + 1, WOOD_2)
        s.rect(8, y + 3, 41, y + 3, WOOD_0)
    s.rect(8, 20, 10, 36, WOOD_2)
    s.rect(8, 20, 8, 36, WOOD_3)
    s.rect(39, 20, 41, 36, WOOD_0)
    s.rect(8, 36, 41, 37, WOOD_3)
    # door, straw showing inside
    s.ellipse(17, 22, 29, 34, WOOD_3)
    s.rect(17, 28, 29, 35, WOOD_3)
    s.ellipse(19, 24, 27, 34, OUTLINE)
    s.rect(19, 29, 27, 35, OUTLINE)
    s.rect(19, 34, 27, 35, GOLD_1)
    s.rect(20, 33, 22, 34, GOLD_2)
    s.rect(24, 33, 25, 34, GOLD_3)
    # small window with two eggs on the sill
    s.rect(32, 24, 37, 29, OUTLINE)
    s.rect(33, 27, 34, 28, CREAM_3)
    s.rect(35, 28, 36, 28, CREAM_2)
    s.rect(31, 30, 38, 30, WOOD_3)
    # ramp
    s.polygon([(18, 36), (28, 36), (32, 44), (21, 44)], WOOD_2)
    for x, y in [(19, 38), (20, 40), (21, 42)]:
        s.rect(x, y, x + 10, y, WOOD_0)
    # thatch in three courses, the lit one on top
    s.polygon([(13, 3), (36, 3), (47, 21), (2, 21)], GOLD_1)
    s.polygon([(13, 3), (36, 3), (40, 9), (9, 9)], GOLD_2, only="opaque")
    s.rect(14, 2, 35, 4, GOLD_3)
    for y, x0, x1 in [(9, 10, 39), (15, 6, 43), (21, 2, 47)]:
        for x in range(x0, x1 + 1):
            c = GOLD_0 if (x // 2 + y) % 3 else GOLD_1
            px(s, x, y, c)
        for x in range(x0 + 1, x1, 5):
            s.rect(x, y - 3, x, y - 1, GOLD_0)
            s.rect(x + 2, y - 4, x + 2, y - 2, GOLD_3 if x < 26 else GOLD_2, only="opaque")
    s.rect(8, 22, 41, 22, OUTLINE)
    s.rect(13, 1, 36, 1, WOOD_1)
    s.rect(12, 2, 14, 3, WOOD_2)
    s.rect(35, 2, 37, 3, WOOD_1)
    s.outline(OUTLINE)
    return s


def draw_binh() -> Sprite:
    """Two milk churns, one in front."""
    s = new(28, 26)
    for x, y in [(15, 1), (2, 5)]:
        s.rect(x, y + 7, x + 10, y + 18, CREAM_1)
        s.rect(x, y + 7, x + 6, y + 17, CREAM_2)
        s.rect(x + 1, y + 8, x + 3, y + 16, CREAM_3)
        s.polygon([(x, y + 7), (x + 3, y + 3), (x + 7, y + 3), (x + 10, y + 7)], CREAM_1)
        s.rect(x + 3, y + 4, x + 5, y + 6, CREAM_3)
        s.rect(x + 2, y, x + 8, y + 2, CREAM_2)
        s.rect(x + 2, y, x + 6, y, SPEC)
        s.rect(x + 2, y + 2, x + 8, y + 2, CREAM_0)
        s.rect(x, y + 10, x + 10, y + 11, TEAL_1)
        s.rect(x + 1, y + 10, x + 5, y + 10, TEAL_2)
        s.rect(x, y + 18, x + 10, y + 18, CREAM_0)
    s.outline(OUTLINE)
    return s


def draw_co_hoa(petal: str, petal_dark: str) -> Sprite:
    """A tuft with three flowers, for the foot of fences and the edge of the field."""
    return stamp([
        "....pp.......",
        "...pyyp...pp.",
        "....pq...pyyp",
        ".H...l....pq.",
        ".LH..L.j..l..",
        "..Lj.L.H.jL..",
        "pp.LHLlL.HL.j",
        "yypLLLlLHLlHL",
        "pqlLlLLlLLlL.",
        "..lllLllLlll.",
    ], {**LEAF_KEY, "p": petal, "q": petal_dark, "y": GOLD_2})


MAN = {"o": OUTLINE, "1": GOLD_0, "2": SPOT_2, "3": SOIL_4, "4": CREAM_3, "k": SKIN[0], "s": SKIN[1], "S": SKIN[2], "w": CREAM_1, "W": CREAM_2, "V": CREAM_3,
       "b": WOOD_0, "B": WOOD_1, "n": WOOD_2, "h": SPOT_0, "g": GOLD_1, "y": SOIL_4}
FARMER = [
    "..............oo................",
    "............oo43oo..............",
    "..........oo433322oo............",
    "........oo4333322222oo..........",
    "......oo433333222222211oo.......",
    ".....o43333322222222211111o.....",
    "......ooo1111111111111ooo.......",
    ".........ohkkkkkkkkhho..........",
    ".........ohSSSSSSSshho..........",
    ".........ohSoSSSoSshho..........",
    "..........oSoSSSoSsho...........",
    "..........oSSSSSSsso............",
    "...........oSSkkSso.............",
    "...........ookhhkoo.............",
    ".........ooBnVSkVnBoo...........",
    ".......ooVBnnVVkWnnBWoo.........",
    "......oVVWBnnWVVWnnBWWwo........",
    "......oVWWBnnoWVwnnBWWwo........",
    ".....oVVWoBnnoVWwnnBowWwo.......",
    ".....oVWwoBnnoWVwnnBowWwo.......",
    ".....oVWwoBnnoVWwnnBo.oWwo......",
    ".....oWWwoBnnoWVwnnBo.oWwo......",
    ".....osSo.obBBBBBBbbo.osSo......",
    ".....osko.oBnnnnnBBbo.osko......",
    "......oo..oVWVVWWVWwo..oo.......",
    "..........oVWVWWVWwwo...........",
    "..........oWwWWwWwwwo...........",
    "..........oBBBBbBBBbo...........",
    "..........oBnBBobBBbo...........",
    "..........oBnBBobBBbo...........",
    "..........oBnBbobBBbo...........",
    "..........obBbbobBbbo...........",
    "...........osSo.osSo............",
    "...........osSo.osko............",
    "...........osSo.osko............",
    "...........osko.osko............",
    "..........oyyyo.oyygo...........",
    ".........oygygo.ogygo...........",
    ".........ooooo..ooooo...........",
]


def farmer(breath=0):
    s = new(32, 44)
    for i in range(24):  # the hoe stands beside him, blade down as in the old sprite
        s.rect(23, 15 + i, 24, 15 + i, WOOD_2)
        s.px(24, 15 + i, WOOD_1)
    s.rect(23, 38, 30, 39, STONE[2])
    s.rect(23, 38, 30, 38, STONE[3])
    s.rect(27, 40, 30, 41, STONE[1])
    s.outline(OUTLINE)
    grid(FARMER[24:], MAN, oy=28, s=s)
    return grid(FARMER[:24], MAN, oy=4 + breath, s=s)


def house():
    s = new(104, 92)
    # stone footing, plaster wall, posts
    s.rect(14, 80, 89, 87, STONE[1])
    s.rect(14, 80, 89, 81, STONE[3])
    s.rect(14, 87, 89, 87, STONE[0])
    for i, x in enumerate(range(20, 90, 11)):
        s.rect(x, 82, x, 84, STONE[0])
        s.rect(x - 5, 84, x - 5, 87, STONE[0])
        s.rect(x - 4 + i % 2, 82, x - 2, 82, STONE[2])
    s.rect(14, 84, 89, 84, STONE[0])
    s.rect(16, 44, 87, 79, CREAM_3)
    s.rect(60, 44, 87, 79, CREAM_2)
    s.rect(16, 72, 87, 79, CREAM_2)
    for x, y, n in [(24, 60, 5), (27, 61, 3), (70, 75, 6), (31, 76, 4), (76, 54, 4)]:
        s.rect(x, y, x + n, y, CREAM_1)
    for x in (15, 37, 63, 85):
        s.rect(x, 44, x + 3, 79, WOOD_1)
        s.rect(x, 44, x + 1, 79, WOOD_2)
        s.rect(x, 48, x, 78, WOOD_3)
        if x < 85:
            s.rect(x + 4, 50, x + 4, 79, CREAM_1)
    s.rect(15, 50, 88, 52, WOOD_1)
    s.rect(15, 50, 88, 50, WOOD_2)
    # double door with a paper lattice
    s.rect(42, 54, 61, 79, WOOD_0)
    for x in (43, 53):
        s.rect(x, 55, x + 8, 79, WOOD_1)
        s.rect(x, 55, x, 79, WOOD_2)
        s.rect(x + 2, 57, x + 6, 67, GOLD_3)
        s.rect(x + 2, 57, x + 6, 58, GOLD_2)
        s.rect(x + 4, 57, x + 4, 67, WOOD_0)
        for y in (60, 64):
            s.rect(x + 2, y, x + 6, y, WOOD_0)
        s.rect(x + 2, 70, x + 6, 76, WOOD_0)
        s.rect(x + 3, 71, x + 6, 76, WOOD_2)
    s.px(50, 69, GOLD_2)
    s.px(54, 69, GOLD_2)
    # windows with a lit lattice and a sill
    for x in (22, 69):
        s.rect(x, 56, x + 12, 67, WOOD_0)
        s.rect(x + 1, 57, x + 11, 66, GOLD_3)
        s.rect(x + 1, 57, x + 11, 58, GOLD_2)
        for dx in (3, 6, 9):
            s.rect(x + dx, 57, x + dx, 66, WOOD_1)
        s.rect(x + 1, 61, x + 11, 61, WOOD_1)
        s.rect(x - 1, 68, x + 13, 69, WOOD_2)
        s.rect(x - 1, 69, x + 13, 69, WOOD_0)
    # steps
    for i, (x0, x1) in enumerate([(41, 62), (39, 64), (37, 66)]):
        y = 80 + i * 3
        s.rect(x0, y, x1, y + 2, STONE[2])
        s.rect(x0, y, x1, y, STONE[3])
        s.rect(x0, y + 2, x1, y + 2, STONE[0])
    # shade under the eave: this row makes the roof overhang
    s.rect(16, 43, 87, 46, OUTLINE)
    s.rect(16, 47, 87, 48, WOOD_0)
    # tiled roof, the eave bends up at both ends
    half = [26 + round((i / 31) ** 1.7 * 23) for i in range(32)]
    for i, h in enumerate(half):
        y = 10 + i
        for x in range(52 - h, 52 + h):
            rib = (x - 52) * 26 / h  # ribs fan out towards the eave
            k = int(rib + 100) % 5
            lit = x < 58
            c = SLATE[0] if k == 0 else SLATE[3] if k == 1 and lit and i % 6 > 0 else SLATE[2] if k in (1, 2) else SLATE[1]
            if i % 6 == 5:
                c = SLATE[0] if k != 2 else SLATE[1]
            s.px(x, y, c)
    for side in (-1, 1):
        for i, (dx, y) in enumerate([(44, 41), (46, 40), (48, 39), (49, 37), (50, 35), (50, 33)]):
            x = 51 + dx * side + (side < 0)
            s.rect(x - 1, y, x + 1, y + 2, STONE[2])
            s.px(x - 1, y, STONE[3])
    s.rect(8, 42, 95, 43, SLATE[0])
    for x in range(9, 95, 5):
        s.rect(x, 42, x + 2, 43, STONE[2] if x < 60 else STONE[1])
        s.px(x, 42, STONE[3])
    # hips and ridge
    for i, h in enumerate(half):
        for side in (-1, 1):
            x = 52 + h * side - (side > 0)
            s.rect(x - (side > 0), 10 + i, x + (side < 0), 10 + i, STONE[3] if side < 0 else STONE[1])
    s.rect(24, 6, 79, 10, STONE[1])
    s.rect(24, 6, 79, 7, STONE[3])
    s.rect(24, 10, 79, 10, STONE[0])
    for x in range(29, 79, 7):
        s.rect(x, 8, x, 9, STONE[0])
    for x, d in ((21, 1), (78, -1)):
        s.rect(x, 3, x + 4, 10, STONE[2])
        s.rect(x, 3, x + 4, 3, STONE[3])
        s.rect(x + (0 if d > 0 else 2), 1, x + (2 if d > 0 else 4), 3, STONE[3])
    s.outline(OUTLINE)
    return s


def well():
    s = new(48, 50)
    s.ellipse(3, 26, 44, 47, STONE[0])
    s.rect(3, 25, 44, 37, STONE[1])
    s.ellipse(3, 27, 44, 47, STONE[1])
    for r, y in enumerate((30, 35, 40)):
        for x in range(4 + (r % 2) * 4, 44, 9):
            dip = round(5 * (1 - ((x - 23.5) / 20) ** 2))
            for i in range(8):
                xx = x + i
                d = round(5 * (1 - min(1, abs((xx - 23.5) / 20.5)) ** 2))
                if xx < 44:
                    s.rect(xx, y + d, xx, y + d + 3, STONE[2] if x < 26 else STONE[1], only="opaque")
                    s.rect(xx, y + d, xx, y + d, STONE[3] if x < 26 else STONE[2], only="opaque")
                    s.rect(xx, y + d + 4, xx, y + d + 4, STONE[0], only="opaque")
            s.rect(x - 1, y + dip, x - 1, y + dip + 4, STONE[0], only="opaque")
    s.ellipse(3, 17, 44, 33, STONE[2])
    s.ellipse(3, 17, 42, 31, STONE[3], only="opaque")
    s.ellipse(8, 20, 39, 31, STONE[0])
    s.ellipse(9, 22, 38, 31, TEAL_0)
    s.ellipse(11, 25, 36, 31, TEAL_1)
    s.rect(14, 28, 19, 28, TEAL_2)
    s.rect(27, 27, 31, 27, TEAL_2)
    for x in (5, 39):
        s.rect(x, 4, x + 3, 27, WOOD_1)
        s.rect(x, 4, x + 1, 27, WOOD_2)
        s.rect(x, 5, x, 26, WOOD_3)
    s.rect(2, 5, 45, 9, WOOD_1)
    s.rect(2, 5, 45, 6, WOOD_3)
    s.rect(2, 7, 45, 7, WOOD_2)
    s.rect(2, 9, 45, 9, WOOD_0)
    s.rect(20, 4, 27, 10, SOIL_4)
    for x in (21, 24, 27):
        s.rect(x, 4, x, 10, WOOD_1)
    s.rect(23, 11, 24, 17, SOIL_4)
    s.rect(19, 17, 28, 25, WOOD_1)
    s.rect(19, 17, 23, 25, WOOD_2)
    s.rect(19, 17, 28, 17, WOOD_3)
    s.rect(19, 20, 28, 20, STONE[1])
    s.rect(18, 17, 18, 25, OUTLINE)
    s.rect(29, 17, 29, 25, OUTLINE)
    s.rect(19, 26, 28, 26, OUTLINE)
    s.outline(OUTLINE)
    return s


def side_rail() -> Sprite:
    """The rails of a side fence run away from the viewer: we look down on their top faces. Repeats every 16 px downwards."""
    s = new(8, 16)
    for x in (0, 4):
        s.rect(x, 0, x + 3, 15, OUTLINE)
        s.rect(x + 1, 0, x + 1, 15, WOOD_3)
        s.rect(x + 2, 0, x + 2, 15, WOOD_1)
    for x, y0, y1, c in [(1, 3, 5, WOOD_2), (2, 9, 12, WOOD_0), (5, 10, 13, WOOD_2), (6, 2, 4, WOOD_0)]:
        s.rect(x, y0, x, y1, c)
    return s


def thatch(s: Sprite, top: int, bottom: int, half: tuple[int, int], cx: int, courses: int, flare: float = 1.25):
    """Straw roof in courses. Each course ends in a dark uneven fringe; straw is lit on the left."""
    tall = (bottom - top) / courses
    for y in range(top, bottom + 1):
        h = round(half[0] + (half[1] - half[0]) * ((y - top) / (bottom - top)) ** flare)
        row = (y - top) % tall / tall
        for x in range(cx - h, cx + h):
            strand = (x * 7 + int((y - top) // tall) * 5 + (x // 3)) % 9
            lit = x < cx + h // 4
            c = GOLD_2 if lit else GOLD_1
            if row > .84 - (strand % 3) * .05:
                c = GOLD_0
            elif strand in (1, 6) and row > .2:
                c = GOLD_1 if lit else GOLD_0
            elif strand == 3 and row < .6 and lit:
                c = GOLD_3
            elif row < .12:
                c = GOLD_3 if lit else GOLD_2
            s.px(x, y, c)


def barn() -> Sprite:
    """Animal barn: planks, a wide double door, a hay loft and a thatched roof, seen like the farmhouse."""
    s = new(116, 98)
    s.rect(14, 86, 101, 93, STONE[1])
    s.rect(14, 86, 101, 87, STONE[3])
    s.rect(14, 93, 101, 93, STONE[0])
    for i, x in enumerate(range(20, 102, 10)):
        s.rect(x, 88, x, 92, STONE[0])
        s.rect(x - 6 + i % 2, 89, x - 3, 89, STONE[2])
    s.rect(16, 44, 99, 85, WOOD_1)  # upright planks
    for i, x in enumerate(range(16, 100, 6)):
        s.rect(x, 44, x, 85, WOOD_0)
        s.rect(x + 1, 44, x + 1, 85, WOOD_2)
        if i % 3 == 0:
            s.rect(x + 3, 56 + i, x + 3, 62 + i, WOOD_0)
        if i % 4 == 1:
            s.rect(x + 2, 70 - i, x + 3, 71 - i, WOOD_0)
    for x in (14, 34, 77, 97):  # posts
        s.rect(x, 44, x + 4, 85, WOOD_1)
        s.rect(x, 44, x + 2, 85, WOOD_2)
        s.rect(x, 48, x, 84, WOOD_3)
        s.rect(x + 5, 50, x + 5, 85, WOOD_0)
    s.rect(14, 52, 101, 55, WOOD_1)
    s.rect(14, 52, 101, 52, WOOD_3)
    s.rect(14, 53, 101, 53, WOOD_2)
    s.rect(14, 55, 101, 55, WOOD_0)
    s.rect(40, 58, 75, 85, OUTLINE)  # door: the left leaf stands open on the hay inside
    s.rect(42, 60, 57, 85, WOOD_0)
    s.rect(42, 74, 57, 85, GOLD_0)
    s.ellipse(41, 70, 58, 86, GOLD_1, only=GOLD_0)
    for x, y, n in [(44, 74, 4), (50, 72, 5), (46, 78, 3), (53, 77, 4), (43, 82, 5), (51, 82, 4)]:
        s.rect(x, y, x + n - 1, y, GOLD_2)
    for x0, w in ((59, 15), (24, 14)):  # right leaf, and the open one folded back on the wall
        y0 = 60
        s.rect(x0, y0, x0 + w, 85, WOOD_1)
        for x in range(x0, x0 + w + 1, 4):
            s.rect(x, y0, x, 85, WOOD_0)
            s.rect(x + 1, y0, x + 1, 85, WOOD_2)
        for i in range(w + 1):
            s.rect(x0 + i, 82 - round(i * 19 / w), x0 + i, 84 - round(i * 19 / w), WOOD_3)
            s.px(x0 + i, 84 - round(i * 19 / w), WOOD_2)
        for y in (61, 82):
            s.rect(x0, y, x0 + w, y + 2, WOOD_3)
            s.rect(x0, y + 1, x0 + w, y + 2, WOOD_2)
            s.rect(x0, y + 3, x0 + w, y + 3, WOOD_0)
        s.rect(x0 - 1, y0, x0 - 1, 85, OUTLINE)
        s.rect(x0 + w + 1, y0, x0 + w + 1, 85, OUTLINE)
    s.rect(84, 62, 94, 73, OUTLINE)  # window with a lit lattice
    s.rect(85, 63, 93, 72, GOLD_3)
    s.rect(85, 63, 93, 64, GOLD_2)
    for x in (88, 91):
        s.rect(x, 63, x, 72, WOOD_1)
    s.rect(85, 67, 93, 67, WOOD_1)
    s.rect(82, 74, 96, 75, WOOD_3)
    s.rect(82, 75, 96, 75, WOOD_0)
    s.rect(38, 86, 77, 92, SOIL_4)  # ramp
    s.rect(38, 86, 77, 86, WOOD_0)
    for y in (89, 92):
        s.rect(38, y, 77, y, SOIL_2)
    s.rect(16, 44, 99, 49, OUTLINE)
    s.rect(16, 50, 99, 51, WOOD_0)
    thatch(s, 8, 47, (30, 55), 58, 4)
    s.rect(26, 4, 89, 9, GOLD_1)  # ridge roll tied with cord
    s.rect(26, 4, 89, 5, GOLD_3)
    s.rect(26, 9, 89, 9, GOLD_0)
    for x in range(30, 89, 9):
        s.rect(x, 4, x + 1, 9, WOOD_1)
        s.px(x, 4, WOOD_3)
    for a, b in (((26, 9), (22, 1)), ((89, 9), (93, 1))):
        s.line(*a, *b, WOOD_2)
        s.line(a[0] + 1, a[1], b[0] + 1, b[1], WOOD_1)
    s.outline(OUTLINE)
    return s


def haystack() -> Sprite:
    s = new(46, 48)
    s.rect(22, 1, 24, 10, WOOD_2)
    s.rect(24, 1, 24, 10, WOOD_0)
    thatch(s, 6, 41, (3, 20), 23, 2, .55)
    s.ellipse(3, 36, 42, 46, GOLD_1)
    s.rect(5, 38, 40, 41, GOLD_1)
    for x in range(4, 42, 3):
        s.rect(x, 39 + x % 2, x, 44 - abs(x - 23) // 8, GOLD_0 if x % 2 else GOLD_2)
    s.rect(19, 7, 28, 8, WOOD_1)
    s.rect(19, 7, 23, 7, WOOD_3)
    s.outline(OUTLINE)
    return s


def crates() -> Sprite:
    """Two crates of the harvest and a sack."""
    s = new(48, 38)
    s.ellipse(33, 14, 45, 35, CREAM_1)
    s.ellipse(33, 14, 43, 32, CREAM_2, only="opaque")
    s.ellipse(35, 17, 39, 27, CREAM_3, only="opaque")
    s.polygon([(37, 16), (35, 10), (44, 10), (42, 16)], CREAM_2)
    s.rect(36, 15, 43, 16, RED_1)
    for x, y in [(8, 4), (2, 18)]:  # the back crate first
        w = 28 if y > 9 else 22
        for i in range(w // 5):  # produce looks out over the rim
            cx = x + 3 + i * 5
            if y > 9:
                s.ellipse(cx - 1, y - 3, cx + 4, y + 3, LEAF_1)
                s.ellipse(cx - 1, y - 3, cx + 3, y + 1, LEAF_2, only="opaque")
                s.rect(cx, y - 2, cx + 1, y - 1, LEAF_3)
            else:
                s.rect(cx, y - 1, cx + 3, y + 3, CAR_1)
                s.rect(cx, y - 1, cx + 1, y + 2, CAR_2)
                s.rect(cx + 1, y - 3, cx + 1, y - 2, LEAF_2)
                s.rect(cx + 2, y - 3, cx + 3, y - 3, LEAF_3)
        s.rect(x, y + 2, x + w, y + 16, WOOD_1)
        for k in range(3):
            s.rect(x, y + 2 + k * 5, x + w, y + 5 + k * 5, WOOD_2)
            s.rect(x, y + 2 + k * 5, x + w, y + 2 + k * 5, WOOD_3)
            s.rect(x, y + 6 + k * 5, x + w, y + 6 + k * 5, WOOD_0)
        for xx in (x, x + w - 3):
            s.rect(xx, y + 2, xx + 3, y + 16, WOOD_2)
            s.rect(xx, y + 2, xx, y + 16, WOOD_3)
            s.rect(xx + 3, y + 2, xx + 3, y + 16, WOOD_0)
        s.rect(x - 1, y + 17, x + w + 1, y + 17, OUTLINE)
    s.outline(OUTLINE)
    return s


def wheel(s: Sprite, cx: int, cy: int, r: int):
    s.ellipse(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1, OUTLINE)
    s.ellipse(cx - r, cy - r, cx + r, cy + r, WOOD_1)
    s.ellipse(cx - r, cy - r, cx + r - 1, cy + r - 1, WOOD_2, only=WOOD_1)
    s.ellipse(cx - r + 2, cy - r + 2, cx + r - 2, cy + r - 2, WOOD_0)
    d = round((r - 2) * .7)
    for dx, dy in ((r - 2, 0), (0, r - 2), (d, d), (d, -d)):
        s.line(cx - dx, cy - dy, cx + dx, cy + dy, WOOD_3)
    s.ellipse(cx - 2, cy - 2, cx + 2, cy + 2, WOOD_2)
    s.rect(cx - 1, cy - 1, cx, cy, WOOD_3)


def cart() -> Sprite:
    """Hand cart loaded with rice sheaves."""
    s = new(64, 42)
    for i, x in enumerate((14, 22, 30, 37)):
        y = 6 + i % 2 * 2
        s.ellipse(x - 3, y - 2, x + 10, y + 14, GOLD_1)
        s.ellipse(x - 3, y - 2, x + 7, y + 9, GOLD_2, only="opaque")
        for dx in (-1, 2, 5):
            s.line(x + dx, y, x + dx + 1, y + 9, GOLD_3 if dx < 4 else GOLD_0)
        s.rect(x - 3, y + 8, x + 10, y + 9, RED_0)
    s.polygon([(46, 21), (61, 14), (61, 17), (46, 25)], WOOD_2)
    s.line(46, 21, 61, 14, WOOD_3)
    s.rect(8, 17, 48, 27, WOOD_1)
    for y in (17, 22):
        s.rect(8, y, 48, y + 3, WOOD_2)
        s.rect(8, y, 48, y, WOOD_3)
        s.rect(8, y + 4, 48, y + 4, WOOD_0)
    for x in (8, 27, 45):
        s.rect(x, 15, x + 3, 28, WOOD_2)
        s.rect(x, 15, x, 28, WOOD_3)
        s.rect(x + 3, 16, x + 3, 28, WOOD_0)
    s.rect(44, 28, 46, 39, WOOD_1)
    s.rect(44, 28, 44, 39, WOOD_2)
    wheel(s, 22, 30, 9)
    s.outline(OUTLINE)
    return s


def scarecrow() -> Sprite:
    s = grid([
        "...............oo...............",
        ".............oo33oo.............",
        "...........oo333222oo...........",
        ".........oo3333222211oo.........",
        ".......oo333222222222211oo......",
        "........ooo1111111111ooo........",
        "..........oVVVVVVVVWo...........",
        "..........oVoVVVVoVWo...........",
        "..........oVVVVVVVWWo...........",
        "..........oVVoVoVoWWo...........",
        "...........oWWoWoWwo............",
        "..oo........orrrrro.........oo..",
        ".o33ooooooooRRRrrrRooooooooo33o.",
        "o3323TTTTTTTTRRrrRttttttttt3223o",
        "o32oTTTTTTTTTTRRrtttttttttttto2o",
        ".oo.ooTTTTTTTTTRtttttttttttoo.o.",
        "......oooooTTTTTttttttooooo.....",
        "..........oTTTTTtttttto.........",
        "..........oTTyyTtttttto.........",
        "..........oTTygTtttttto.........",
        "..........oTTTTTttttTto.........",
        "..........onnnnnnnnbbbo.........",
        "..........oTTTTTtttttto.........",
        "..........oTTTTtTttttto.........",
        ".........oTTTTTtTtttttto........",
        ".........oTTTTTtTtttttto........",
        ".........oTToTTtTttotttо........",
        ".........o3o3o33o32o32o.........",
        "..........o.o3o3nno3oo..........",
        "...............onbo.............",
        "...............onbo.............",
        "...............onbo.............",
        "...............onbo.............",
        "...............onbo.............",
        "...............onbo.............",
        "...............ooo..............",
    ], {"o": OUTLINE, "о": OUTLINE, "1": GOLD_0, "2": GOLD_1, "3": GOLD_2, "V": CREAM_3, "W": CREAM_2, "w": CREAM_1, "R": RED_1, "r": RED_0, "T": TEAL_1, "t": TEAL_0, "y": CAR_2, "g": CAR_1, "n": WOOD_2, "b": WOOD_1}, 32, 38, 0, 1)
    return s


def signpost() -> Sprite:
    """Two arrow boards on a post. No lettering."""
    s = new(36, 42)
    s.rect(16, 3, 19, 39, WOOD_1)
    s.rect(16, 3, 17, 39, WOOD_2)
    s.rect(16, 4, 16, 38, WOOD_3)
    for y, right in ((6, True), (17, False)):
        x0, x1 = (6, 28) if right else (7, 29)
        tip = [(x1, y), (x1 + 5, y + 4), (x1, y + 8)] if right else [(x0, y), (x0 - 5, y + 4), (x0, y + 8)]
        s.rect(x0 - 1, y - 1, x1 + 1, y + 9, OUTLINE)
        s.polygon(tip, WOOD_2)
        s.rect(x0, y, x1, y + 8, WOOD_2)
        s.rect(x0, y, x1, y, WOOD_3)
        s.rect(x0, y + 7, x1, y + 8, WOOD_1)
        for dx, dy, n in [(3, 3, 6), (12, 5, 7), (15, 2, 4)]:
            s.rect(x0 + dx, y + dy, x0 + dx + n, y + dy, WOOD_1)
        s.px(17, y + 2, GOLD_3)
        s.px(17, y + 3, GOLD_0)
    for x, y, r in [(11, 37, 4), (24, 37, 5)]:
        s.ellipse(x - r, y - 2, x + r, y + 3, STONE[1])
        s.ellipse(x - r, y - 2, x + r - 2, y + 1, STONE[2], only="opaque")
        s.rect(x - r + 2, y - 2, x, y - 2, STONE[3])
    s.outline(OUTLINE)
    return s


def waterwheel() -> Sprite:
    """Water wheel in its frame over a stone basin."""
    s = new(68, 70)
    s.ellipse(3, 50, 64, 68, STONE[1])
    s.ellipse(3, 50, 62, 64, STONE[2], only="opaque")
    s.ellipse(8, 52, 59, 63, STONE[0])
    s.ellipse(9, 53, 58, 63, TEAL_0)
    s.ellipse(12, 56, 55, 63, TEAL_1)
    for x, n in [(14, 7), (44, 8), (25, 4)]:
        s.rect(x, 59, x + n, 59, TEAL_2)
    for i, x in enumerate(range(9, 60, 8)):
        s.rect(x, 63 + (0 < i < 6), x, 66, STONE[0], only="opaque")
    cx, cy, r = 33, 32, 27
    s.line(46, 58, 38, 30, WOOD_0)
    s.line(47, 58, 39, 30, WOOD_1)
    spokes = [(cos(k * pi / 6 + .2), sin(k * pi / 6 + .2)) for k in range(12)]
    s.ellipse(cx - r + 3, cy - r + 3, cx + r - 3, cy + r - 3, OUTLINE)
    s.ellipse(cx - r + 4, cy - r + 4, cx + r - 4, cy + r - 4, WOOD_2)
    s.ellipse(cx - r + 6, cy - r + 6, cx + r - 6, cy + r - 6, WOOD_1, only=WOOD_2)
    s.ellipse(cx - r + 7, cy - r + 7, cx + r - 7, cy + r - 7, OUTLINE)
    hole = Sprite(68, 70, PALETTE)
    hole.ellipse(cx - r + 8, cy - r + 8, cx + r - 8, cy + r - 8, OUTLINE)
    for y in range(70):
        for x in range(68):
            if hole.at[x, y][3]:
                s.at[x, y] = (0, 0, 0, 0) if y < 50 else s.at[x, y]
    for ux, uy in spokes:
        x1, y1 = round(cx + ux * (r - 5)), round(cy + uy * (r - 5))
        s.line(cx, cy + 1, x1, y1 + 1, WOOD_0)
        s.line(cx, cy, x1, y1, WOOD_3)
        x, y = round(cx + ux * (r - 1)), round(cy + uy * (r - 1))  # paddles
        s.rect(x - 3, y - 2, x + 3, y + 2, OUTLINE)
        s.rect(x - 2, y - 1, x + 2, y + 1, WOOD_2)
        s.rect(x - 2, y - 1, x + 2, y - 1, WOOD_3)
    s.ellipse(cx - 5, cy - 5, cx + 5, cy + 5, OUTLINE)
    s.ellipse(cx - 4, cy - 4, cx + 4, cy + 4, WOOD_1)
    s.ellipse(cx - 4, cy - 4, cx + 2, cy + 2, WOOD_3, only="opaque")
    for x0, x1 in ((20, 29), (46, 37)):  # near frame
        for d in range(4):
            s.line(x0 + d, 64, x1 + d, 34, [OUTLINE, WOOD_3, WOOD_2, WOOD_1][d])
        s.line(x0 + 4, 64, x1 + 4, 34, OUTLINE)
    s.rect(29, 31, 38, 35, WOOD_1)
    s.rect(29, 31, 38, 32, WOOD_3)
    s.outline(OUTLINE)
    return s


def lantern() -> Sprite:
    """Paper lantern hanging from a bent post."""
    s = new(30, 52)
    s.rect(4, 5, 7, 47, WOOD_1)
    s.rect(4, 5, 5, 47, WOOD_2)
    s.rect(4, 6, 4, 46, WOOD_3)
    s.rect(2, 45, 9, 49, STONE[1])
    s.rect(2, 45, 7, 46, STONE[3])
    s.rect(3, 4, 23, 6, WOOD_2)
    s.rect(3, 4, 23, 4, WOOD_3)
    s.rect(3, 6, 23, 6, WOOD_0)
    s.line(8, 13, 14, 7, WOOD_1)
    s.line(8, 12, 13, 7, WOOD_2)
    s.rect(18, 7, 19, 11, RED_0)
    s.rect(13, 12, 24, 13, WOOD_0)
    s.ellipse(10, 13, 27, 29, CAR_1)
    s.ellipse(10, 13, 25, 27, CAR_2, only="opaque")
    s.ellipse(13, 15, 22, 27, CAR_3, only="opaque")
    s.ellipse(15, 17, 20, 25, GOLD_3, only="opaque")
    for x in (12, 25):
        s.rect(x, 17, x, 25, RED_1, only="opaque")
    s.rect(13, 29, 24, 30, WOOD_0)
    s.rect(18, 31, 19, 37, RED_1)
    s.rect(17, 34, 17, 37, RED_1)
    s.rect(20, 34, 20, 37, RED_0)
    s.px(18, 31, GOLD_2)
    s.px(19, 31, GOLD_2)
    s.outline(OUTLINE)
    return s


def wet_soil() -> Sprite:
    """The same bed after watering: every tone one step darker."""
    s, step = draw_soil(), [SOIL_0, SOIL_1, SOIL_2, SOIL_3, SOIL_4]
    darker = {rgba(b): rgba(a) for a, b in zip(step, step[1:])}
    for y in range(s.h):
        for x in range(s.w):
            s.at[x, y] = darker.get(s.at[x, y], s.at[x, y])
    return s


def shadow(w: int, h: int) -> Sprite:
    """Flat ground shadow; the game draws it see-through."""
    s = new(w, h)
    s.ellipse(0, 0, w - 1, h - 1, OUTLINE)
    return s


WEED = ["......j........", "..H...H...j....", "...H..L..H.....", ".j..L.LH.L..H..", "..H.LL.LL..H...", "...LlLLLlLL..j.", "H...lLlLLl.LH..", ".LLllLllLlLl...", "..sslllslllss.."]


def weeds() -> Sprite:
    return stamp(WEED, {**LEAF_KEY, "s": SOIL_1})


def wild_soil() -> Sprite:
    """A plot nobody has cleared: hard ground, stones and weeds, so it reads as closed without fading anything out."""
    s = new(64, 48)
    s.ellipse(1, 1, 24, 24, SOIL_3)
    s.ellipse(39, 1, 62, 24, SOIL_3)
    s.ellipse(1, 23, 24, 46, SOIL_3)
    s.ellipse(39, 23, 62, 46, SOIL_3)
    s.rect(10, 1, 53, 46, SOIL_3)
    s.rect(1, 10, 62, 37, SOIL_3)
    for x, y, n in [(8, 8, 9), (30, 5, 7), (44, 15, 10), (12, 22, 8), (28, 27, 12), (6, 35, 7), (45, 38, 9), (22, 42, 6)]:
        s.rect(x, y, x + n, y, SOIL_2)
        s.rect(x + 2, y + 1, x + n - 3, y + 1, SOIL_4)
    for x, y, r in [(24, 14, 4), (52, 29, 4), (14, 39, 3)]:
        s.ellipse(x - r - 1, y - r, x + r + 1, y + r, OUTLINE)
        s.ellipse(x - r, y - r + 1, x + r, y + r - 1, STONE[1])
        s.ellipse(x - r, y - r + 1, x + r - 2, y + r - 3, STONE[2], only=STONE[1])
        s.rect(x - r + 2, y - r + 1, x - 1, y - r + 1, STONE[3])
    w = weeds()
    for x, y in [(5, 12), (40, 5), (26, 26), (44, 34), (22, 34)]:
        s.im.alpha_composite(w.im, (x, y))
    s.at = s.im.load()
    return s


THINGS = {
    "soil": draw_soil, "soil-uot": wet_soil, "o-hoang": wild_soil, "coc": draw_coc, "coc-day": draw_coc_vine, "thanh": draw_thanh, "thanh-doc": side_rail, "tru": draw_tru, "bien": draw_bien,
    "mang-an": draw_mang, "mang-nuoc": lambda: draw_mang(water=True), "rom": draw_rom, "chuong-ga": draw_chuong_ga, "binh-sua": draw_binh,
    "hoa-hong": lambda: draw_co_hoa(PIG_3, PIG_2), "hoa-trang": lambda: draw_co_hoa(SPEC, CREAM_2),
    "nha-nong": house, "kho-rom": barn, "gieng": well, "dun-rom": haystack, "thung-rau": crates, "xe-keo": cart, "bu-nhin": scarecrow, "bien-chi": signpost, "guong-nuoc": waterwheel, "den-long": lantern,
    "bong-ga": lambda: shadow(24, 8), "bong-heo": lambda: shadow(30, 8), "bong-de": lambda: shadow(32, 8), "bong-bo": lambda: shadow(46, 10),
}
