"""Icons (16x16), the bubbles over the animals (24x28, the icon sits inside at 4,3) and the small marks on a plot (10x10)."""
from __future__ import annotations

from palette import *
from pixelstudio import Sprite

LEAFY = {"o": OUTLINE, "d": LEAF_0, "l": LEAF_1, "L": LEAF_2, "H": LEAF_3, "h": LEAF_4, "W": CAR_3, "C": CAR_2, "c": CAR_1, "D": CAR_0}
CORN = {"o": OUTLINE, "l": LEAF_1, "L": LEAF_2, "H": LEAF_3, "h": LEAF_4, "0": GOLD_0, "1": GOLD_1, "2": GOLD_2, "3": GOLD_3}


def carrot() -> Sprite:
    return grid([
        "..........oo.oo.", ".........oHhoHo.", "......ooooHLHLo.", ".....oHhhLHLLo..", ".....ooLLLLlooo.", "....oWCooLLHHHho", "...oWCCCoolLLLo.", "...oWCCcCooooo..",
        "..oWCCcCCco.....", "..oCCCCCcDo.....", ".oWCcCCcDo......", ".oCCCCcDo.......", "oCCcCcDo........", "oCCcDDo.........", "oDDDoo..........", ".ooo............"], LEAFY)


def cabbage() -> Sprite:
    return grid([
        "................", "....ooo..ooo....", "..ooHHhoohHHoo..", ".oHHhHLhhHhLHHo.", ".oLHLhhhhhLhHLo.", "oHLLhHhhhHhhLLHo", "oHHLhhHHhHLhLHLo", "oLHLhHLhHLHhLHLo",
        "oLLHLhHhLHhLHLlo", "olLHLHHhhHHLHLlo", ".oLLHLHhHHLHLlo.", ".olLHHLHHLHHLlo.", "..olLLHLLHLLlo..", "...oolLLLLlloo..", ".....oollloo....", ".......ooo......"], LEAFY)


def rice() -> Sprite:
    """A sheaf of ripe rice tied with a cord."""
    return grid([
        ".oo...oooo..ooo.", "o32o.o3322oo332o", "o132o32132o3211o", ".o11321o12321oo.", "..o1322o132121o.", ".o3213212312132o", "o321o1322321o12o", "o11o.o1231o.o11o",
        ".oo...oRRo...oo.", "......oRro......", ".....oHLHLo.....", "....oHLlHLlo....", "....oLlLHlLo....", "...oHLoLlLoLo...", "...oLo.oLo.oo...", "....o...o......."],
        {**CORN, "R": RED_1, "r": RED_0})


def corn() -> Sprite:
    return grid([
        ".........oooo...", "........o3332o..", ".......o323231o.", "......o3232321o.", "......o2323211o.", ".oo..o32323121o.", "oHho.o23232121oo", "oLHhoo3232121oHo",
        ".oLHho232311oHLo", ".olLHhoL2111HLo.", "..olLHhHL1oHLlo.", "..ollLHhHLHLlo..", "...ollLHHLLlo...", "...oollLLllo....", "..oLloooooo.....", "..ooo..........."], CORN)


def egg() -> Sprite:
    s = new(16, 16)
    s.ellipse(3, 4, 12, 14, CREAM_1)
    s.ellipse(4, 1, 11, 10, CREAM_1)
    s.ellipse(3, 4, 11, 13, CREAM_2, only="opaque")
    s.ellipse(4, 1, 10, 10, CREAM_3, only="opaque")
    s.ellipse(4, 4, 9, 11, CREAM_3, only="opaque")
    s.rect(6, 3, 7, 6, SPEC)
    s.rect(5, 5, 5, 7, SPEC)
    s.outline(OUTLINE)
    return s


def pork() -> Sprite:
    return grid([
        "................", "...ooooooo......", "..oPQQQQPPoo....", ".oQQmmMMMmPPo...", ".oQmMMMMMMmPPo..", "oPmMMmmMMMMmPo..", "oPmMmQQmMMMMpPo.", "oPmMmQQmMMMMpPo.",
        "oPmMMmmMMMMmpPo.", "oPpmMMMMMmmppPo.", ".oPpmmmmmppPPoo.", ".oqPPpppPPPqqo..", "..oqqqqqqqqqo...", "...ooooooooo....", "................", "................"],
        {"o": OUTLINE, "Q": PIG_3, "P": PIG_2, "q": PIG_1, "p": PIG_1, "m": MEAT_2, "M": MEAT_1})


def milk(label: str, light: str) -> Sprite:
    """Bottle; the band tells goat's milk from cow's."""
    s = new(16, 16)
    s.rect(5, 1, 10, 2, label)
    s.rect(5, 1, 8, 1, light)
    s.rect(6, 3, 9, 5, CREAM_2)
    s.polygon([(3, 8), (6, 5), (9, 5), (12, 8)], CREAM_2)
    s.rect(3, 8, 12, 14, CREAM_2)
    s.rect(4, 7, 8, 13, CREAM_3)
    s.rect(6, 3, 7, 5, SPEC)
    s.rect(4, 8, 5, 13, SPEC)
    s.rect(12, 8, 12, 14, CREAM_1)
    s.rect(3, 14, 12, 14, CREAM_1)
    s.rect(3, 9, 12, 11, label)
    s.rect(3, 9, 9, 9, light)
    s.outline(OUTLINE)
    return s


def water() -> Sprite:
    s = new(16, 16)
    s.polygon([(8, 1), (3, 9), (12, 9)], TEAL_1)
    s.ellipse(2, 5, 13, 14, TEAL_0)
    s.ellipse(2, 5, 12, 13, TEAL_1, only="opaque")
    s.polygon([(8, 2), (4, 8), (8, 8)], TEAL_2)
    s.ellipse(4, 6, 9, 11, TEAL_2, only="opaque")
    s.rect(5, 7, 6, 9, SPEC)
    s.outline(OUTLINE)
    return s


def manure() -> Sprite:
    """Sack of fertiliser with a sprout on it."""
    s = new(16, 16)
    s.ellipse(1, 5, 14, 14, SOIL_2)
    s.rect(2, 9, 13, 14, SOIL_2)
    s.ellipse(1, 5, 12, 12, SOIL_3, only="opaque")
    s.ellipse(3, 6, 8, 10, SOIL_4, only="opaque")
    s.polygon([(5, 5), (3, 1), (12, 1), (10, 5)], SOIL_3)
    s.rect(4, 1, 8, 1, SOIL_4)
    s.rect(5, 4, 10, 5, GOLD_2)
    s.rect(5, 5, 10, 5, GOLD_0)
    s.rect(8, 9, 8, 12, LEAF_1)
    s.rect(5, 8, 7, 9, LEAF_3)
    s.rect(9, 7, 11, 8, LEAF_4)
    s.outline(OUTLINE)
    return s


def bubble(ready: bool) -> Sprite:
    """Gold rim: it has something to give. Blue rim: it is hungry."""
    rim, shade = (GOLD_2, GOLD_1) if ready else (TEAL_1, TEAL_0)
    s = new(24, 28)
    s.ellipse(1, 1, 22, 22, shade)
    s.ellipse(1, 1, 21, 21, rim, only="opaque")
    s.ellipse(2, 2, 21, 21, CREAM_2)
    s.ellipse(2, 2, 20, 20, CREAM_3, only="opaque")
    s.ellipse(3, 3, 18, 17, SPEC, only="opaque")
    s.polygon([(9, 22), (14, 22), (11, 25)], shade)
    s.outline(OUTLINE)
    return s


def mark_water() -> Sprite:
    return grid(["....oo....", "....oto...", "...oTto...", "..oTTtto..", ".oTTttTdo.", ".oTWtttdo.", ".oTWttddo.", ".ottttddo.", "..odddoo..", "...ooo...."],
                {"o": OUTLINE, "W": SPEC, "T": TEAL_2, "t": TEAL_1, "d": TEAL_0})


def mark_manure() -> Sprite:
    return grid(["..oooooo..", "..o3332o..", "...oyyo...", "..o3322o..", ".o343322o.", "o3443H32o.", "o343HL322o", "o333L2221o", ".o22L211o.", "..oooooo.."],
                {"o": OUTLINE, "4": SOIL_4, "3": SOIL_3, "2": SOIL_2, "1": SOIL_1, "y": GOLD_2, "H": LEAF_4, "L": LEAF_3})


ICONS = {"i-rau": cabbage, "i-carot": carrot, "i-lua": rice, "i-bap": corn, "i-trung": egg, "thit-heo": pork, "sua-de": lambda: milk(TEAL_1, TEAL_2), "sua-bo": lambda: milk(SPOT_1, SPOT_2), "i-nuoc": water, "i-phan": manure}
MARKS = {"bong-xong": lambda: bubble(True), "bong-doi": lambda: bubble(False), "dau-nuoc": mark_water, "dau-phan": mark_manure}
