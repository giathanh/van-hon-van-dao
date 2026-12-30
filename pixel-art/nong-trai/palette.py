"""Every colour of the farm (ART_GUIDE.md, section 2) and the helpers all drawings share."""
from __future__ import annotations

from pixelstudio import Sprite

OUTLINE = "#1e1016"   # cool dark plum-brown (selout & silhouette)
SPEC = "#fffdf0"      # crisp warm specular glint

# Earth / soil / wood (cool shadow -> warm sunlit highlight)
SOIL_0, SOIL_1, SOIL_2, SOIL_3, SOIL_4 = "#3c2118", "#57321f", "#7a4a2b", "#a36d3e", "#cf9961"
WOOD_0, WOOD_1, WOOD_2, WOOD_3 = "#422419", "#6e4026", "#a36a3b", "#d19b5e"

# Foliage / cabbage / husks
LEAF_0, LEAF_1, LEAF_2, LEAF_3, LEAF_4 = "#193826", "#29602e", "#499433", "#7ec444", "#c5eb73"

# Gold / rice / corn / brass bell
GOLD_0, GOLD_1, GOLD_2, GOLD_3 = "#734218", "#b87a20", "#eab633", "#ffe878"

# Carrot orange
CAR_0, CAR_1, CAR_2, CAR_3 = "#7d2c18", "#c75220", "#f2882a", "#ffc25e"

# Pig / snout / udder
PIG_0, PIG_1, PIG_2, PIG_3 = "#783244", "#be5b6e", "#eb93a4", "#fccad2"

# Pork meat
MEAT_0, MEAT_1, MEAT_2 = "#661b2a", "#b83a44", "#e66b6e"

# Cream / cow / goat / milk
CREAM_0, CREAM_1, CREAM_2, CREAM_3 = "#6b6169", "#a39991", "#d6ccb8", "#eee5d1"

# Cow patches / dark hooves / horns
SPOT_0, SPOT_1, SPOT_2 = "#3b231b", "#6e4128", "#ba965f"

# Collar & milk label accents
TEAL_0, TEAL_1, TEAL_2 = "#1f4a63", "#3d82a3", "#90cbe0"
RED_0, RED_1 = "#6e1f24", "#bd3c30"

# Ground, stone, roof tiles and skin
GRASS = ["#3f6b34", "#558540", "#6b9a48", "#8bb257"]  # duller than LEAF, so plants stand out from the ground
STONE = ["#3d4450", "#5f6a75", "#8b959a", "#b9bfb8"]
SLATE = ["#22343f", "#36525c", "#527781", "#83a6a6"]
SKIN = ["#8a4b32", "#c98257", "#eab98a"]

PALETTE = [
    OUTLINE, SPEC,
    SOIL_0, SOIL_1, SOIL_2, SOIL_3, SOIL_4,
    WOOD_0, WOOD_1, WOOD_2, WOOD_3,
    LEAF_0, LEAF_1, LEAF_2, LEAF_3, LEAF_4,
    GOLD_0, GOLD_1, GOLD_2, GOLD_3,
    CAR_0, CAR_1, CAR_2, CAR_3,
    PIG_0, PIG_1, PIG_2, PIG_3,
    MEAT_0, MEAT_1, MEAT_2,
    CREAM_0, CREAM_1, CREAM_2, CREAM_3,
    SPOT_0, SPOT_1, SPOT_2,
    TEAL_0, TEAL_1, TEAL_2,
    RED_0, RED_1,
] + GRASS + STONE + SLATE + SKIN


def new(w: int, h: int) -> Sprite:
    return Sprite(w, h, palette=PALETTE)


def px(s: Sprite, x: int, y: int, c: str):
    s.px(x, y, c)


def grid(rows: list[str], key: dict[str, str], w: int = 0, h: int = 0, ox: int = 0, oy: int = 0, s: Sprite | None = None, flip: bool = False) -> Sprite:
    """A hand-placed picture, one character per pixel; anything outside `key` stays clear."""
    width = max(map(len, rows))
    s = s or new(w or width, h or len(rows))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in key:
                s.px(ox + (width - 1 - x if flip else x), oy + y, key[ch])
    return s
