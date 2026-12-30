"""The five animals, facing right. Eight frames each: standing, walking, eating. Every frame keeps the same canvas and the same ground row."""
from __future__ import annotations

from palette import *
from pixelstudio import Sprite

# body drop, head move, and for each leg (far back, near back, far front, near front): step forward, lift
LEGS = {
    "stand": ((0, 0), (0, 0), (0, 0), (0, 0)),
    "stride": ((-2, 0), (2, 0), (2, 0), (-2, 0)),
    "pass": ((0, 0), (0, 2), (0, 2), (0, 0)),
    "stride2": ((2, 0), (-2, 0), (-2, 0), (2, 0)),
    "pass2": ((0, 2), (0, 0), (0, 0), (0, 2)),
}
FRAMES = [("stand", 0, 0), ("stand", 1, 0), ("stride", 1, 0), ("pass", 0, 0), ("stride2", 1, 0), ("pass2", 0, 0), ("stand", 0, 1), ("stand", 0, 2)]  # legs, body drop, head: 1 down, 2 chewing


def leg(s: Sprite, move: tuple[int, int], x0: int, x1: int, top: int, knee: int, foot: int, skin: str, light: str | None):
    s.shift = (move[0], -move[1])
    s.rect(x0, top, x1, foot, skin)
    if light:
        s.rect(x0 + (x1 - x0 == 3), top, x1 - 1 - (x1 - x0 > 3), knee, light)
    s.rect(x0, foot - 1, x1, foot, SPOT_0)
    s.shift = (0, 0)


def heo(frame: int = 0) -> Sprite:
    legs, bob, head = FRAMES[frame]
    move = LEGS[legs]
    s = new(42, 28)
    leg(s, move[0], 13, 16, 18, 22, 24, PIG_0, None)
    leg(s, move[2], 25, 28, 18, 22, 24, PIG_0, None)
    s.shift = (1, bob)
    for x, y, c in [(5, 11, PIG_1), (4, 10, PIG_2), (4, 9, PIG_3), (5, 8, PIG_3), (6, 9, PIG_2), (6, 12, PIG_1)]:
        s.px(x, y, c)
    s.ellipse(6, 7, 28, 20, PIG_1)
    s.ellipse(6, 7, 27, 18, PIG_2, only="opaque")
    s.ellipse(8, 7, 24, 14, PIG_3, only="opaque")
    leg(s, move[1], 10, 13, 18, 21, 24, PIG_2, PIG_3)
    leg(s, move[3], 22, 25, 18, 21, 24, PIG_2, PIG_3)
    s.shift = (3, 5 - (head == 2)) if head else (1, bob)
    s.polygon([(22, 2), (26, 5), (22, 7)], PIG_1)
    s.px(23, 4, PIG_2)
    s.ellipse(21, 5, 34, 18, PIG_1)
    s.ellipse(21, 5, 33, 16, PIG_2, only="opaque")
    s.ellipse(22, 6, 31, 12, PIG_3, only="opaque")
    s.polygon([(27, 3), (32, 4), (30, 8), (27, 7)], PIG_2)
    s.rect(28, 4, 29, 4, PIG_3)
    s.ellipse(30, 10, 36, 16, PIG_1)
    s.ellipse(30, 10, 35, 14, PIG_2, only="opaque")
    s.rect(31, 11, 32, 11, PIG_3)
    s.px(32, 13, PIG_0)
    s.px(34, 13, PIG_0)
    s.rect(27, 9, 28, 10, OUTLINE)
    s.px(27, 9, SPEC)
    s.rect(25, 12, 26, 12, PIG_1)
    s.px(29, 16, PIG_0)
    s.shift = (0, 0)
    s.outline(OUTLINE)
    return s


def de(frame: int = 0) -> Sprite:
    legs, bob, head = FRAMES[frame]
    move = LEGS[legs]
    s = new(46, 36)
    leg(s, move[0], 13, 15, 22, 27, 31, CREAM_0, None)
    leg(s, move[2], 25, 27, 22, 27, 31, CREAM_0, None)
    s.shift = (1, bob)
    s.polygon([(4, 15), (9, 13), (9, 18), (6, 19)], CREAM_2)
    s.px(6, 15, CREAM_3)
    s.ellipse(7, 13, 29, 24, CREAM_1)
    s.ellipse(7, 13, 28, 22, CREAM_2, only="opaque")
    s.ellipse(9, 13, 25, 18, CREAM_3, only="opaque")
    s.rect(13, 16, 14, 16, CREAM_1)
    s.rect(18, 19, 19, 19, CREAM_1)
    leg(s, move[1], 10, 12, 22, 27, 31, CREAM_2, CREAM_3)
    leg(s, move[3], 22, 24, 22, 27, 31, CREAM_2, CREAM_3)
    s.shift = (1, bob)
    if head:
        s.polygon([(22, 13), (28, 14), (35, 21), (30, 26), (23, 21)], CREAM_2)
        s.polygon([(22, 13), (28, 14), (32, 18), (27, 19)], CREAM_3, only="opaque")
        s.line(28, 24, 33, 18, TEAL_0)
        s.line(27, 23, 32, 17, TEAL_1)
        s.shift = (3, 11 - (head == 2))
    horns = [(27, 6, SPOT_2), (26, 4, SPOT_2), (25, 3, SPOT_2), (23, 2, SPOT_1), (22, 3, SPOT_1), (31, 6, SPOT_2), (31, 4, SPOT_2), (30, 2, CREAM_3), (28, 1, SPOT_2), (27, 1, SPOT_1),
             (26, 5, SPOT_1), (30, 5, SPOT_1), (24, 2, SPOT_2), (27, 5, SPOT_2), (31, 5, SPOT_2), (31, 3, SPOT_2), (30, 3, SPOT_2), (29, 1, SPOT_2), (29, 2, SPOT_2)]
    for x, y, c in horns:
        s.px(x, y, c)
    if not head:
        s.polygon([(21, 15), (27, 8), (33, 12), (28, 22)], CREAM_2)
        s.polygon([(22, 15), (27, 9), (30, 12), (26, 19)], CREAM_3, only="opaque")
        s.line(23, 17, 29, 20, TEAL_1)
        s.line(23, 18, 29, 21, TEAL_0)
        for x, y, c in [(28, 21, GOLD_2), (29, 21, GOLD_3), (28, 22, GOLD_1), (29, 22, GOLD_2)]:
            s.px(x, y, c)
    s.polygon([(24, 9), (19, 10), (19, 12), (24, 12)], CREAM_1)
    s.rect(21, 10, 22, 10, CREAM_2)
    s.ellipse(26, 6, 38, 15, CREAM_1)
    s.ellipse(26, 6, 37, 13, CREAM_2, only="opaque")
    s.ellipse(27, 6, 35, 11, CREAM_3, only="opaque")
    s.rect(35, 10, 39, 14, CREAM_2)
    s.rect(35, 10, 38, 12, CREAM_3)
    s.px(38, 12, SPOT_0)
    s.px(36, 14, CREAM_1)
    s.polygon([(33, 15), (36, 15), (35, 20), (33, 19)], CREAM_1)
    s.px(34, 16, CREAM_2)
    s.rect(31, 9, 32, 10, OUTLINE)
    s.px(31, 9, SPEC)
    s.shift = (0, 0)
    s.outline(OUTLINE)
    return s


def bo(frame: int = 0) -> Sprite:
    legs, bob, head = FRAMES[frame]
    move = LEGS[legs]
    s = new(62, 44)
    leg(s, move[0], 17, 21, 26, 33, 38, CREAM_0, None)
    leg(s, move[2], 34, 38, 26, 33, 38, CREAM_0, None)
    s.shift = (2, bob)
    swing = frame % 2
    s.line(7, 15, 4 - swing, 24, CREAM_1)
    s.line(8, 15, 5 - swing, 24, CREAM_2)
    s.ellipse(3 - swing, 24, 7 - swing, 29, SPOT_0)
    s.px(4 - swing, 25, SPOT_1)
    s.ellipse(7, 12, 41, 31, CREAM_1)
    s.ellipse(7, 12, 40, 29, CREAM_2, only="opaque")
    s.ellipse(9, 12, 37, 23, CREAM_3, only="opaque")
    s.ellipse(12, 12, 22, 21, SPOT_1, only="opaque")
    s.ellipse(12, 12, 20, 17, SPOT_2, only="opaque")
    s.ellipse(27, 12, 36, 20, SPOT_1, only="opaque")
    s.ellipse(28, 12, 34, 16, SPOT_2, only="opaque")
    s.ellipse(19, 22, 26, 28, SPOT_1, only="opaque")
    s.ellipse(21, 29, 26, 33, PIG_1)
    s.ellipse(22, 29, 25, 31, PIG_2, only="opaque")
    leg(s, move[1], 12, 16, 26, 33, 38, CREAM_2, CREAM_3)
    leg(s, move[3], 29, 33, 26, 33, 38, CREAM_2, CREAM_3)
    s.shift = (6, 11 - (head == 2)) if head else (2, bob)
    if head:  # the neck reaches down
        s.shift = (2, 0)
        s.polygon([(33, 13), (40, 15), (50, 24), (42, 31), (33, 27)], CREAM_2)
        s.shift = (6, 11 - (head == 2))
    else:
        s.rect(37, 24, 46, 26, RED_1)
        s.rect(37, 26, 46, 26, RED_0)
        s.rect(40, 26, 44, 31, GOLD_2)
        s.rect(41, 26, 43, 29, GOLD_3)
        s.rect(40, 30, 44, 31, GOLD_0)
    s.polygon([(38, 7), (35, 3), (38, 2), (41, 7)], SPOT_2)
    s.polygon([(47, 7), (50, 3), (47, 2), (45, 7)], SPOT_2)
    s.px(36, 3, CREAM_3)
    s.px(48, 3, CREAM_3)
    s.polygon([(36, 9), (31, 11), (32, 14), (37, 13)], SPOT_1)
    s.polygon([(48, 9), (53, 11), (52, 14), (47, 13)], SPOT_1)
    s.ellipse(35, 7, 49, 25, CREAM_1)
    s.ellipse(35, 7, 48, 23, CREAM_2, only="opaque")
    s.ellipse(36, 7, 46, 19, CREAM_3, only="opaque")
    s.ellipse(39, 7, 45, 14, SPOT_1, only="opaque")
    s.ellipse(40, 7, 44, 11, SPOT_2, only="opaque")
    s.ellipse(36, 17, 49, 25, PIG_1)
    s.ellipse(36, 17, 48, 23, PIG_2, only="opaque")
    s.ellipse(38, 17, 45, 20, PIG_3, only="opaque")
    s.px(39, 21, PIG_0)
    s.px(45, 21, PIG_0)
    for x in (38, 45):
        s.rect(x, 14, x + 1, 15, OUTLINE)
        s.px(x, 14, SPEC)
    s.shift = (0, 0)
    s.outline(OUTLINE)
    return s


HEN = [((12, 18), None, 0, 0), ((12, 18), None, 1, 0), ((10, 19), None, 0, 0), ((12, 18), 0, 1, 0), ((14, 16), None, 0, 0), ((12, 18), 1, 1, 0), ((12, 18), None, 1, 0), ((12, 18), None, 0, 1)]  # legs, lifted leg, drop, pecking


def ga(frame: int = 0, old: bool = False) -> Sprite:
    """Hen; an old one is grey with a drooping comb and half-closed eyes."""
    legs, lift, y, peck = HEN[frame]
    s = new(32, 28)
    b0, b1, b2, b3 = (CREAM_0, CREAM_1, CREAM_2, CREAM_3) if old else (SPOT_1, GOLD_1, GOLD_2, GOLD_3)
    comb, shade = (PIG_1, PIG_0) if old else (RED_1, RED_0)
    for i, x in enumerate(legs):
        foot = 24 - (2 if lift == i else 0)
        s.line(x, 20, x, foot, CAR_1)
        s.rect(x - 1, foot, x + 2, foot, CAR_1)
    s.shift = (0, y)
    if old:
        s.polygon([(4, 12), (9, 11), (10, 16), (6, 17)], b0)
        s.px(6, 13, b1)
    else:
        s.polygon([(3, 9), (8, 7), (11, 13), (7, 16)], b1)
        s.polygon([(4, 10), (8, 8), (10, 12), (7, 13)], b2, only="opaque")
        s.px(5, 9, b3)
    s.ellipse(6, 10, 23, 22 - y, b0)
    s.ellipse(6, 10, 22, 20 - y, b2, only="opaque")
    s.ellipse(8, 10, 20, 16, b3, only="opaque")
    s.ellipse(10, 13, 18, 19, b0 if old else b1)
    s.ellipse(10, 13, 16, 17, b2, only="opaque")
    s.line(11, 17, 16, 17, SPOT_0 if old else WOOD_1)
    s.shift = (2, 8) if peck else (0, y)
    s.ellipse(17, 5, 26, 14, b1)
    s.ellipse(17, 5, 25, 12, b2, only="opaque")
    s.ellipse(18, 5, 24, 10, b3, only="opaque")
    if old:
        s.rect(19, 4, 23, 5, comb)
        s.px(18, 5, shade)
    else:
        s.polygon([(19, 5), (20, 2), (22, 4), (24, 2), (25, 5)], comb)
        s.px(20, 3, MEAT_2)
        s.px(23, 3, MEAT_2)
    if peck:
        s.polygon([(22, 12), (27, 12), (26, 17)], CAR_2)
        s.px(23, 12, CAR_3)
    else:
        s.polygon([(25, 9), (29, 10), (25, 12)], CAR_2)
        s.px(26, 9, CAR_3)
        s.px(25, 12, shade)
        s.px(25, 13, comb)
    if old:
        s.line(21, 9, 23, 9, OUTLINE)
        s.px(22, 8, b1)
    else:
        s.rect(22, 8, 23, 9, OUTLINE)
        s.px(22, 8, SPEC)
    s.shift = (0, 0)
    s.outline(OUTLINE)
    return s


ANIMALS = {"ga": ga, "ga-gia": lambda f=0: ga(f, old=True), "heo": heo, "de": de, "bo": bo}
