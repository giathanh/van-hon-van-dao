"""Pixel coordinates shared by village painting and navigation."""
import math

WIDTH, HEIGHT = 4400, 2500
BRIDGE = (2140, 1830, 2260, 2040)
RAILS = ((2130, 1830, 2140, 2040), (2260, 1830, 2270, 2040))
# Rectangles excluding gates. The towers have separate footprints in scenery.ts.
WALLS = [(x, y, x + 1070, y + 110) for x in (1040, 2290) for y in (120, 1580)] + [
    (x, y, x + 110, end) for x in (960, 3330) for y, end in ((200, 940), (1120, 1660))
]


def bank(x, side):
    u = x - 1100
    center = 1932 + 23 * math.sin(u / 180) + 10 * math.cos(u / 61)
    lake = math.exp(-((u - 1690) / 435) ** 4)
    return center + lake * 52 + side * (64 + lake * 140 + 9 * math.cos(u / 78))
