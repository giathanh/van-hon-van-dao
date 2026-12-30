"""Fashion layers (issue #54).
1. src/client/lop/<frame>.png: which layer every pixel of a default walk frame belongs to
   (40 hair, 80 robe, 120 belt, 160 boots, 240 skin, 0 left alone). Same canvas as the frame, so nothing can jump.
2. src/client/trang-suc/*.webp: loose pieces cut from the user's sheet (design/mau-thoi-trang.webp)."""
import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

HERE = pathlib.Path(__file__).resolve().parent
CLIENT = HERE.parent / 'src/client'
HAIR, ROBE, BELT, BOOTS, SKIN = 40, 80, 120, 160, 240
INK = (38, 24, 32)  # the outline stays as drawn

# Everything below is measured on the walk frames of asset pack v0.1.5, in pixels of their canvas. The frames that walk right mirror those
# that walk left, so only down, left and up have numbers. Polygons are lists of (x, y); hands and faces are ellipses (cx, cy, rx, ry).
# Where the belt can be, sashes included.
HIS_SASH = [(84, 119), (92, 119), (94, 142), (100, 160), (94, 160), (87, 145), (84, 132)], [(99, 117), (106, 117), (114, 128), (113, 133), (103, 124)]
HIS_FRONT = [(61, 103), (71, 103), (71, 114), (67, 121), (61, 121)]
HER_FRONT = [(61, 102), (86, 102), (87, 120), (82, 128), (59, 128), (55, 120), (61, 111)]
BELT_AT = {
    'char-down-0': [[(73, 97), (110, 97), (110, 114), (98, 121), (84, 119), (73, 115)], [(84, 114), (91, 115), (92, 133), (99, 148), (95, 150), (86, 134)], [(100, 113), (113, 125), (112, 129), (103, 121)]],
    'char-down-1': [[(72, 100), (110, 100), (110, 118), (72, 121)], *HIS_SASH], 'char-down-3': [[(73, 100), (111, 100), (111, 118), (73, 121)], *HIS_SASH],
    'char-down-2': [[(73, 97), (111, 97), (111, 114), (100, 120), (80, 121), (73, 116)], [(86, 118), (93, 119), (88, 136), (82, 146), (78, 145), (82, 131)], [(74, 128), (80, 118), (85, 118), (78, 130)]],
    'char-left-0': [[(92, 99), (101, 99), (101, 121), (92, 121)]], 'char-left-1': [HIS_FRONT], 'char-left-3': [HIS_FRONT],  # step 0: only the back of it shows, between sleeve and hair
    'char-left-2': [[(64, 103), (86, 103), (91, 112), (91, 123), (64, 123)]],
    'char-up-0': [[(95, 98), (112, 98), (112, 117), (90, 118)], [(87, 118), (99, 116), (90, 133), (75, 141), (55, 147), (43, 158), (36, 160), (40, 150), (57, 138), (77, 130)]],
    'char-up-1': [[(79, 109), (96, 101), (113, 101), (113, 120), (79, 119)], [(85, 119), (101, 119), (96, 136), (82, 146), (59, 152), (43, 163), (39, 160), (41, 151), (61, 142), (79, 137), (88, 126)]],
    'char-up-2': [[(79, 100), (92, 98), (111, 98), (111, 115), (79, 114)], [(83, 114), (100, 113), (95, 128), (78, 137), (58, 144), (43, 158), (39, 152), (55, 138), (75, 129), (88, 122)]],
    'char-up-3': [[(79, 108), (97, 101), (114, 101), (114, 119), (79, 119)], [(88, 118), (103, 118), (98, 133), (83, 146), (60, 152), (44, 162), (38, 159), (40, 150), (62, 142), (82, 137), (90, 129)]],
    'charf-down': [[(77, 84), (112, 84), (113, 98), (108, 104), (84, 104), (77, 98)]], 'charf-left': [HER_FRONT], 'charf-up': [[(84, 100), (110, 100), (110, 132), (84, 132)]],
}
# His hair falls beside the robe: inside these areas what is not pale cloth is hair.
HAIR_AT = {
    'char-down': [[(68, 30), (112, 30), (112, 66), (68, 66)], [(107, 50), (107, 66), (119, 80), (123, 95), (134, 120), (160, 120), (160, 50)], [(74, 50), (74, 66), (68, 71), (59, 91), (48, 120), (20, 120), (20, 50)], [(73, 58), (85, 58), (85, 93), (76, 93)], [(97, 58), (110, 58), (110, 93), (98, 93)]],
    'char-left-0': [[(84, 62), (96, 76), (99, 100), (101, 119), (112, 124), (125, 136), (160, 136), (160, 30), (84, 30)]],
    'char-left-1': [[(84, 62), (92, 71), (99, 80), (100, 100), (101, 110), (107, 118), (115, 124), (122, 136), (160, 136), (160, 30), (84, 30)]],
    'char-left-2': [[(84, 62), (91, 67), (98, 81), (106, 95), (116, 110), (122, 122), (127, 136), (160, 136), (160, 30), (84, 30)]],
    'char-up': [[(68, 30), (116, 30), (116, 80), (113, 96), (96, 118), (84, 122), (60, 126), (44, 120), (30, 106), (30, 60)]],
}
HAIR_AT['char-left-3'] = HAIR_AT['char-left-1']
LOCKS = [(56, 28), (90, 28), (90, 62), (81, 64), (76, 92), (66, 95), (60, 88), (60, 62), (56, 50)]  # his fringe and the locks beside his cheek
# Gold tassels and jade stay as drawn.
CORDS = {'char-down': [(94, 100, 112, 152)], 'char-left': [(52, 104, 76, 184)], 'char-up': [(50, 112, 92, 170)], 'charf-down': [(76, 100, 114, 140)], 'charf-left': [(62, 126, 84, 170)], 'charf-up': [(86, 118, 108, 170)]}
FACE = {'char-down': (91, 53, 13, 14), 'char-left': (69, 54, 9, 12), 'charf-down': (94, 45, 11, 14), 'charf-left': (67, 60, 9, 15)}
NECK = {'char-down': (82, 60, 100, 70), 'char-left': (78, 47, 87, 66), 'charf-down': (87, 54, 102, 66), 'charf-left': (79, 55, 89, 76)}  # and the ear, seen from the side
EYES = {'char-down': (91, 50, 9, 4), 'char-left': (66, 48, 4, 5), 'charf-down': (94, 44, 9, 5), 'charf-left': (66, 55, 4, 5)}
HANDS = {
    'char-down-0': [(48, 142, 7, 8), (124, 131, 8, 10)], 'char-down-1': [(59, 143, 8, 10), (124, 143, 8, 10)], 'char-down-2': [(60, 132, 9, 10), (133, 148, 6, 10)], 'char-down-3': [(60, 143, 8, 10), (124, 143, 8, 10)],
    'char-left-0': [(43, 104, 9, 9)], 'char-left-1': [(70, 143, 9, 10)], 'char-left-2': [(101, 143, 9, 10), (46, 129, 6, 9)], 'char-left-3': [(69, 143, 9, 10)],
    'char-up-0': [(141, 137, 7, 10)], 'char-up-1': [(139, 144, 6, 9)], 'char-up-2': [(142, 136, 7, 10)], 'char-up-3': [(141, 144, 6, 9)],
    'charf-down-0': [(54, 121, 6, 8), (136, 121, 6, 9)], 'charf-down-1': [(55, 123, 6, 9), (132, 123, 6, 9)], 'charf-down-2': [(55, 121, 6, 9), (134, 121, 5, 7)], 'charf-down-3': [(56, 124, 6, 9), (131, 124, 6, 9)],
    'charf-left-0': [(43, 139, 6, 8), (107, 145, 7, 9)], 'charf-left-1': [(45, 139, 6, 8), (104, 146, 6, 9)], 'charf-left-2': [(43, 139, 6, 8), (107, 145, 7, 9)], 'charf-left-3': [(45, 140, 6, 8), (106, 146, 6, 9)],
    'charf-up-0': [(45, 145, 5, 7), (153, 144, 4, 8)], 'charf-up-1': [(53, 145, 5, 7), (151, 146, 5, 7)], 'charf-up-2': [(46, 145, 5, 7), (154, 144, 4, 8)], 'charf-up-3': [(52, 145, 5, 7), (149, 146, 5, 7)],
}
# Flower, pins and hair ribbons stay as drawn.
PINS_AT = {'charf-down': [(0, 0, 192, 60), (0, 0, 70, 78)], 'charf-left': [(0, 0, 192, 72), (100, 0, 192, 94)], 'charf-up': [(0, 0, 192, 72), (0, 0, 70, 98), (122, 0, 192, 102)]}
# Boots and shoes. His start under the hem or the cuff of the trousers, so the first rows count only where they are dark.
HER_FL, HER_BL = [(6, 218), (16, 210), (26, 210), (28, 217), (34, 222), (46, 226), (52, 223), (52, 246), (6, 246)], [(116, 226), (124, 227), (128, 230), (135, 219), (139, 209), (154, 213), (154, 228), (138, 246), (114, 246)]
HER_UP = [(84, 214), (92, 216), (97, 211), (103, 214), (113, 214), (115, 232), (110, 246), (90, 246), (84, 232)]
SHOES = {
    'char-down-0': [[(67, 193), (73, 190), (85, 190), (90, 194), (91, 246), (60, 246), (62, 205), (67, 200)], [(95, 197), (113, 196), (118, 234), (92, 234)]],
    'char-down-1': [[(76, 203), (111, 203), (111, 246), (72, 246)]], 'char-down-3': [[(76, 204), (112, 204), (110, 246), (74, 246)]],
    'char-down-2': [[(92, 189), (97, 184), (110, 184), (117, 190), (120, 246), (89, 246), (90, 200)], [(66, 200), (88, 200), (89, 234), (60, 234)]],
    'char-left-0': [[(41, 197), (52, 200), (69, 203), (66, 222), (52, 240), (12, 240), (12, 208), (38, 208)], [(118, 207), (126, 206), (137, 198), (143, 200), (158, 214), (158, 232), (136, 246), (116, 246), (124, 226)]],
    'char-left-1': [[(75, 214), (90, 212), (104, 205), (112, 205), (116, 246), (52, 246), (52, 228), (74, 225)]],
    'char-left-2': [[(40, 202), (50, 204), (63, 206), (63, 224), (50, 244), (12, 244), (12, 216), (38, 214)], [(108, 207), (114, 204), (126, 199), (133, 204), (144, 218), (136, 244), (104, 244), (112, 224)]],
    'char-left-3': [[(74, 213), (90, 212), (103, 204), (112, 204), (118, 222), (106, 238), (102, 246), (50, 246), (50, 228), (72, 225)]],
    'char-up-0': [[(72, 202), (80, 203), (92, 201), (93, 235), (66, 235)], [(96, 194), (99, 188), (106, 184), (113, 185), (119, 194), (122, 246), (92, 246)]],
    'char-up-1': [[(74, 205), (80, 207), (90, 210), (108, 210), (110, 246), (70, 246)]], 'char-up-3': [[(76, 204), (84, 205), (92, 209), (108, 208), (110, 246), (72, 246)]],
    'char-up-2': [[(71, 199), (78, 195), (90, 196), (93, 202), (95, 246), (66, 246)], [(96, 197), (114, 195), (116, 233), (95, 233)]],
    'charf-down-0': [[(62, 205), (68, 199), (76, 197), (83, 201), (89, 209), (94, 210), (99, 211), (103, 232), (98, 246), (82, 246), (62, 216)], [(98, 176), (115, 176), (115, 194), (98, 194)]],
    'charf-down-1': [[(74, 222), (80, 222), (82, 229), (92, 230), (97, 230), (106, 229), (108, 222), (114, 222), (114, 246), (74, 246)]],
    'charf-down-2': [[(119, 206), (113, 199), (107, 197), (101, 201), (95, 209), (89, 210), (82, 212), (79, 232), (82, 246), (102, 246), (119, 216)], [(72, 177), (88, 177), (88, 194), (72, 194)]],
    'charf-down-3': [[(81, 219), (90, 222), (92, 230), (105, 229), (106, 222), (112, 223), (111, 246), (89, 246), (89, 233), (80, 230)]],
    'charf-left-0': [HER_FL, HER_BL], 'charf-left-2': [HER_FL, HER_BL],
    'charf-left-1': [[(60, 226), (76, 226), (80, 229), (88, 232), (92, 227), (98, 221), (100, 211), (106, 208), (116, 222), (106, 240), (100, 246), (60, 246)]],
    'charf-left-3': [[(66, 226), (74, 222), (79, 227), (88, 225), (95, 219), (96, 214), (106, 209), (114, 218), (110, 234), (98, 240), (96, 246), (66, 246)]],
    'charf-up-0': [[(62, 203), (86, 203), (88, 246), (58, 246)], [(94, 227), (117, 227), (117, 246), (94, 246)]], 'charf-up-1': [HER_UP],
    'charf-up-2': [[(76, 227), (100, 227), (100, 246), (76, 246)], [(110, 200), (131, 200), (131, 209), (135, 213), (134, 246), (108, 246)]], 'charf-up-3': [HER_UP],
}
HER_LEGS_L = [(48, 183), (56, 185), (65, 190), (62, 200), (52, 224), (46, 227), (30, 224), (38, 208)], [(110, 206), (122, 193), (131, 201), (139, 209), (135, 219), (128, 231), (122, 228), (118, 214)]
HER_LEGS_U = [[(85, 204), (111, 203), (112, 215), (85, 217)]]
LEGS = {
    'charf-down-0': [[(73, 157), (82, 154), (92, 158), (96, 172), (97, 212), (89, 210), (83, 202), (77, 198)]],
    'charf-down-1': [[(74, 162), (92, 162), (92, 231), (79, 231), (75, 205)], [(94, 162), (112, 164), (112, 205), (108, 231), (95, 231)]],
    'charf-down-2': [[(90, 158), (100, 154), (109, 157), (110, 172), (108, 199), (101, 203), (95, 210), (87, 212), (87, 172)]],
    'charf-down-3': [[(94, 162), (112, 163), (110, 205), (107, 231), (94, 231)], [(75, 163), (93, 162), (93, 223), (83, 222), (79, 190)]],
    'charf-left-0': HER_LEGS_L, 'charf-left-2': HER_LEGS_L,
    'charf-left-1': [[(76, 203), (99, 199), (101, 212), (98, 223), (90, 230), (88, 233), (78, 228), (79, 214)]], 'charf-left-3': [[(80, 202), (95, 199), (96, 220), (90, 226), (79, 228)], [(95, 203), (106, 204), (106, 212), (96, 217)]],
    'charf-up-0': [[(66, 186), (72, 182), (80, 186), (86, 196), (86, 205), (65, 205)], [(98, 206), (113, 207), (114, 229), (98, 229)]], 'charf-up-1': HER_LEGS_U,
    'charf-up-2': [[(79, 206), (97, 205), (98, 229), (79, 229)], [(111, 188), (118, 183), (130, 185), (132, 202), (111, 202)]], 'charf-up-3': HER_LEGS_U,
}


def boxes(shape, rects):
    m = np.zeros(shape, bool)
    for x0, y0, x1, y1 in rects:
        m[y0:y1, x0:x1] = True
    return m


def polygons(shape, areas):
    m = Image.new('L', shape[::-1])
    for p in areas:
        ImageDraw.Draw(m).polygon(p, fill=1)
    return np.asarray(m).astype(bool)


def big(mask, least):
    """Without groups of fewer than `least` pixels."""
    lab, n = ndimage.label(mask, np.ones((3, 3)))
    return np.isin(lab, 1 + np.flatnonzero(ndimage.sum(mask, lab, range(1, n + 1)) >= least)) if n else mask


def ellipse(shape, cx, cy, rx, ry):
    return ((np.arange(shape[1]) - cx) / rx) ** 2 + ((np.arange(shape[0])[:, None] - cy) / ry) ** 2 <= 1


def filled(area, drawn, dark):
    """The dark pixels of an area, and the light ones they enclose: a gleam on a boot or a strand, not the pale cloth that comes in from outside."""
    lab, _ = ndimage.label(drawn & ~dark)
    return drawn & area & ~np.isin(lab, np.setdiff1d(lab[~area], 0))


def mirror(a):
    """From walking left to walking right, as the frames were drawn: column x becomes column width - x."""
    return np.roll(a[:, ::-1], 1, axis=1)


def layers(frame, kind):
    """The garments differ in colour: his robe is white, sash and boots navy; hers is cream and coral over bare legs."""
    a = np.asarray(Image.open(CLIENT / 'son-thon' / f'{frame}.png').convert('RGBA')).astype(int); right = kind.endswith('-right')
    if right:  # measured facing left
        a = mirror(a); frame, kind = frame.replace('right', 'left'), kind.replace('right', 'left')
    r, g, b = a[..., 0], a[..., 1], a[..., 2]; drawn = (a[..., 3] > 40) & (a[..., :3] != INK).any(axis=2)
    lum = (r * 3 + g * 6 + b) / 10; yy = np.arange(len(a))[:, None]; red = (r - g) / np.maximum(r, 1); warm = (r - b) / np.maximum(r, 1)
    out = np.where(drawn, ROBE, 0); shape = out.shape; belt = polygons(shape, BELT_AT.get(frame) or BELT_AT[kind]); shoes = polygons(shape, SHOES[frame])
    gold = (warm > .38) & (r > 95) | (g - r > 25) & (g - b > 8)
    if kind.startswith('char-'):
        out[drawn & (yy < 60)] = 0  # crown and tassels
        out[filled(polygons(shape, HAIR_AT.get(frame) or HAIR_AT[kind]), drawn, lum < (150 if kind == 'char-left' else 115))] = HAIR
        if kind == 'char-left':
            out[drawn & polygons(shape, [LOCKS]) & (lum < 100)] = HAIR
            out[drawn & boxes(shape, [(97, 26, 110, 50)]) & (lum > 100)] = 0  # pendants of the crown
        out[drawn & (yy < 31) & (lum < 90)] = HAIR  # the bun under the crown
        out[drawn & boxes(shape, CORDS[kind]) & gold] = 0
        out[belt & drawn & (lum < 215) & (warm < (.05 if kind == 'char-up' else .3))] = BELT  # from behind his brown hair falls over it
        out[filled(shoes, drawn, lum < 130)] = BOOTS
    else:
        out[boxes(shape, PINS_AT[kind]) & drawn] = 0
        out[belt & drawn & ((red > .36) & (lum > 80) if kind == 'charf-up' else red > .17)] = BELT
        hair = big(drawn & (lum < (112 if kind == 'charf-up' else 100)) & (yy < (120 if kind == 'charf-down' else 142)) & ((red < .3) | (lum < 60) | (red < .42) & (lum < 85)) & (out != BELT), 40)
        out[ndimage.binary_closing(hair) & drawn & (out != BELT)] = HAIR  # with the gleams between two dark pixels
        out[drawn & boxes(shape, CORDS[kind]) & (warm > .4) & (g - b > r - g) & (out != HAIR) & (out != BELT)] = 0
        out[drawn & polygons(shape, LEGS[frame])] = SKIN
        out[drawn & shoes] = BOOTS
    out[belt & (out == ROBE) & (warm > .3) & (g - b > r - g)] = 0  # gold trim and beads
    if kind in FACE:
        out[drawn & ellipse(shape, *EYES[kind]) & (lum < 110)] = 0  # eyes and brows
        out[drawn & (ellipse(shape, *FACE[kind]) & (lum > 110) & (warm > .1) | boxes(shape, [NECK[kind]]) & (lum > 95) & (warm > .22))] = SKIN
    for hand in HANDS[frame]:
        at = drawn & ellipse(shape, *hand)
        out[at & ndimage.binary_closing(at & (warm > (.22 if kind.startswith('char-') else .1)), iterations=2)] = SKIN
    return (mirror(out) if right else out).astype('uint8')


SHEET = Image.open(HERE / 'mau-thoi-trang.webp').convert('RGB')
BACK = np.array([172, 35, 118], float)


def piece(box, name, width, glow=False, bright=0):
    """Takes the magenta ground out. `glow`: soft light, whose alpha follows its distance from the ground colour."""
    a = np.asarray(SHEET.crop(box), float)
    far = np.sqrt(((a - BACK) ** 2).sum(axis=2))
    # green is what the magenta lacks, so it tells light from ground even where both mix
    alpha = np.clip((a[..., 1] - 48) / 120, 0, 1) if glow else np.clip((far - 46) / 30, 0, 1)
    if bright:  # the hair the crown sits on
        alpha = np.where(ndimage.median_filter(a.max(axis=2), 3) < bright, 0, alpha)
    rgb = np.clip((a - BACK * (1 - alpha[..., None])) / np.maximum(alpha[..., None], .12), 0, 255)
    if not glow:  # no magenta rim: red may not lead green by more than gold does
        rgb[..., 0] = np.minimum(rgb[..., 0], rgb[..., 1] + 60)
        rgb[..., 2] = np.minimum(rgb[..., 2], rgb[..., 1] + 70)
    im = Image.fromarray(np.dstack([rgb, alpha * 255]).astype('uint8'), 'RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    if not glow:  # the dark outline every figure has
        ink = Image.new('RGBA', im.size, (36, 24, 36, 0))
        ink.putalpha(im.getchannel('A').point(lambda v: 255 if v > 110 else 0).filter(ImageFilter.MaxFilter(3)))
        im = Image.alpha_composite(ink, im)
        a = np.asarray(im).copy()  # sparks around the blade would get an outline of their own
        lab, n = ndimage.label(a[..., 3] > 90, np.ones((3, 3)))
        keep = ndimage.binary_dilation(lab == 1 + int(np.argmax(ndimage.sum(lab > 0, lab, range(1, n + 1)))), iterations=1)
        a[..., 3] = np.where(keep, a[..., 3], 0)
        im = Image.fromarray(a, 'RGBA')
    im.save(CLIENT / f"{name if '/' in name else 'trang-suc/' + name}.webp", quality=90, method=6)
    print(name, im.size)


def treasure(source, name, height=96):
    """A treasure the game already had as a sprite, without the magenta ground left around and inside it."""
    a = np.asarray(Image.open(HERE.parent / f'public/assets/{source}.png').convert('RGBA')).copy()
    r, g, b = (a[..., i].astype(int) for i in range(3)); low = np.minimum(r, b)
    a[(low - g > 14) & (g < low * .72) | (r - g > 55) & (b > g * .7), 3] = 0  # fire has hardly any blue
    lab, n = ndimage.label(a[..., 3] > 110, np.ones((3, 3)))
    a[..., 3] = np.where(lab == 1 + int(np.argmax(ndimage.sum(lab > 0, lab, range(1, n + 1)))), 255, 0)
    im = Image.fromarray(a, 'RGBA'); im = im.crop(im.getchannel('A').getbbox())
    im = im.convert('RGBa').resize((round(im.width * height / im.height), height), Image.LANCZOS).convert('RGBA')
    im.save(CLIENT / f'trang-suc/{name}.webp', quality=90, method=6)
    print(name, im.size)


if __name__ == '__main__':
    (CLIENT / 'lop').mkdir(exist_ok=True); (CLIENT / 'trang-suc').mkdir(exist_ok=True)
    for kind in (f'{who}-{way}' for who in ('char', 'charf') for way in ('down', 'left', 'right', 'up')):
        for i in range(4):
            Image.fromarray(layers(f'{kind}-{i}', kind), 'L').save(CLIENT / 'lop' / f'{kind}-{i}.png', optimize=True)
    piece((735, 222, 838, 290), 'ngoc-quan', 58, bright=88)
    piece((640, 715, 895, 1155), 'bach-ngoc-kiem', 118)
    piece((910, 735, 1068, 1065), 'canh-trai', 120, True)
    piece((1076, 735, 1235, 1065), 'canh-phai', 120, True)
    piece((1255, 795, 1455, 1075), 'linh-chau', 90, True)
    piece((1462, 840, 1788, 1015), 'phap-tran', 260, True)
    treasure('icon-ding', 'tu-kim-dinh')
    treasure('fx-icelotus', 'bang-tam-lien')
    piece((372, 1192, 458, 1258), 'dau-chan', 40, True)
    piece((920, 218, 1282, 692), 'menu/thoi-trang', 82)
