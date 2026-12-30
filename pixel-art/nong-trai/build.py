#!/usr/bin/env python3
"""Draws all art of the farm (Nông Trại). The rules are in ART_GUIDE.md; the drawings are in the modules next to this file:
  palette.py colours   plants.py crops, trees   animals.py   things.py plots, fences, props, buildings, the farmer   items.py icons, bubbles   ground.py tiles, ground
Run from anywhere: python3 pixel-art/nong-trai/build.py   (Python 3.10+, design/requirements.txt)
Writes:
  masters/<name>.png            1 drawn pixel = 1 pixel
  sheets/<group>.png and .json  every picture of a group, with frame, pivot and timing
  preview.png, silhouettes.png, swatch.png, ingame-mock.png   for looking at
  src/client/farm/<name>.png    2x, what the game loads; <animal>-khung.png holds its 8 frames side by side
  src/client/nen/nongtrai.webp  the ground at 1x, lossless; the game doubles it
Stops with an error when a picture breaks a rule."""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import animals
import ground
import items
import plants
import things
from palette import OUTLINE, PALETTE, new
from pixelstudio import NEAREST, Sprite, rgba

HERE = Path(__file__).resolve().parent
CLIENT = HERE.parent.parent / "src/client"
MASTERS, SHEETS, OUT = HERE / "masters", HERE / "sheets", CLIENT / "farm"
MOVES = {"dung": (0, 2, 520), "di": (2, 4, 130), "an": (6, 2, 260)}  # first frame, count, ms per frame; farm.ts plays the same

NO_RIM = {"thanh", "thanh-doc", "o-hoang", *plants.STAGES}  # rails repeat; a bed of crops and rough ground have no outline of their own


def draw_all() -> dict[str, dict[str, Sprite]]:
    trees = {n: f() for n, f in plants.TREES.items()}
    return {
        "cay-trong": {n: plants.bed(n) for n in plants.STAGES},
        "vat-nuoi": {f"{n}-{m}-{i}": f(first + i) for n, f in animals.ANIMALS.items() for m, (first, count, _) in MOVES.items() for i in range(count)},
        "nhan-vat": {"laonong": things.farmer(), "laonong-2": things.farmer(1)},
        "cay-to": trees | {n + "-gio": plants.sway(s) for n, s in trees.items()},
        "do-vat": {n: f() for n, f in things.THINGS.items()},
        "bieu-tuong": {n: f() for n, f in (items.ICONS | items.MARKS).items()},
        "dia-hinh": ground.tiles(),
    }


def check(name: str, s: Sprite, most: int = 24):
    """What a machine can test of ART_GUIDE.md, at 1x and at 2x."""
    allowed, colours = {rgba(c) for c in PALETTE}, set()
    for y in range(s.h):
        for x in range(s.w):
            p = s.at[x, y]
            assert p[3] in (0, 255), f"{name}: soft edge at {x},{y}"
            if p[3]:
                assert p in allowed, f"{name}: {p} is not in the palette"
                colours.add(p)
    assert colours and len(colours) <= most, f"{name}: {len(colours)} colours"
    big = s.im.resize((s.w * 2, s.h * 2), NEAREST)
    assert big.resize(s.im.size, NEAREST).tobytes() == s.im.tobytes(), name
    raw = big.load()
    assert all(raw[x * 2, y * 2] == raw[x * 2 + 1, y * 2] == raw[x * 2, y * 2 + 1] == raw[x * 2 + 1, y * 2 + 1] for y in range(s.h) for x in range(s.w)), f"{name}: broken 2x block"


def check_frames(name: str, frames: list[Sprite]):
    """Feet stay on one row and the canvas never changes, or the animal hops."""
    assert len({(f.w, f.h) for f in frames}) == 1, f"{name}: canvas changes"
    feet = {f.im.getbbox()[3] for f in frames}
    assert max(feet) - min(feet) <= 1, f"{name}: feet at rows {feet}"


def check_whole(name: str, s: Sprite):
    """Only the outline may touch the edge of the canvas; anything else there was cut off."""
    line = rgba(OUTLINE)
    rim = [(x, y) for x in range(s.w) for y in (0, s.h - 1)] + [(x, y) for y in range(s.h) for x in (0, s.w - 1)]
    cut = [(x, y) for x, y in rim if s.at[x, y][3] and s.at[x, y] != line]
    assert not cut, f"{name}: cut off at {cut[:4]}"


def save(im: Image.Image, path: Path, scale: int = 1):
    """Leaves a file alone when its pixels are the same, so git shows only real changes."""
    im = im.resize((im.width * scale, im.height * scale), NEAREST)
    if path.exists():
        with Image.open(path) as old:
            if old.size == im.size and old.convert("RGBA").tobytes() == im.convert("RGBA").tobytes():
                return
    im.save(path, **({"lossless": True, "quality": 100, "method": 6} if path.suffix == ".webp" else {}))


def strip(frames: list[Sprite]) -> Image.Image:
    out = Image.new("RGBA", (sum(f.w for f in frames), frames[0].h))
    for i, f in enumerate(frames):
        out.paste(f.im, (i * f.w, 0))
    return out


def sheet(group: str, pictures: dict[str, Sprite]):
    w, h = max(s.w for s in pictures.values()), max(s.h for s in pictures.values())
    cols = 8 if group in ("vat-nuoi", "dia-hinh") else 6
    out, frames = Image.new("RGBA", (min(cols, len(pictures)) * w, -(-len(pictures) // cols) * h)), {}
    for i, (name, s) in enumerate(pictures.items()):
        x, y = i % cols * w, i // cols * h
        out.paste(s.im, (x, y))
        ms = MOVES[name.split("-")[-2]][2] if group == "vat-nuoi" else 520 if group == "nhan-vat" else 0
        frames[name] = {"rect": [x, y, s.w, s.h], "pivot": [s.w // 2, s.h], **({"ms": ms} if ms else {})}
    save(out, SHEETS / f"{group}.png")
    (SHEETS / f"{group}.json").write_text(json.dumps({"image": f"{group}.png", "scale": 1, "frames": frames}, indent=1) + "\n")


def previews(pictures: dict[str, Sprite], land: Sprite):
    font, k, wide = ImageFont.load_default(), 3, 1500
    spots, x, y, tall = [], 8, 8, 0
    for name, s in pictures.items():
        w, h = max(s.w * k, 74), s.h * k + 14
        if x + w > wide:
            x, y, tall = 8, y + tall + 8, 0
        spots.append((name, s, x, y))
        x, tall = x + w + 10, max(tall, h)
    colour, black = Image.new("RGBA", (wide, y + tall + 8), "#558540"), Image.new("RGBA", (wide, y + tall + 8), "#eee5d1")
    for im, dark in ((colour, False), (black, True)):
        d = ImageDraw.Draw(im)
        for name, s, x, y in spots:
            big = s.im.resize((s.w * k, s.h * k), NEAREST)
            im.paste("#1e1016" if dark else big, (x, y), big)
            d.text((x, y + s.h * k + 1), name, fill="#1e1016" if dark else "#fffdf0", font=font)
    save(colour, HERE / "preview.png")
    save(black, HERE / "silhouettes.png")
    dots = new(len(PALETTE), 1)
    for i, c in enumerate(PALETTE):
        dots.px(i, 0, c)
    save(dots.im, HERE / "swatch.png", 22)
    # the farm as farm.json lays it out, without fences: at 1x
    mock, layout = land.im.copy(), json.loads((CLIENT / "farm.json").read_text())
    stands = [(foot, pictures[key.removeprefix("farm/")], x) for key, x, foot, *_ in layout["scenery"]] + [(foot, pictures[key], x) for key, x, foot in layout["pixel"]]
    crops = [n for n in plants.STAGES]
    for i in range(12):
        x, y = 240 + i % 4 * 130, 560 - i // 4 * 100
        mock.alpha_composite(pictures["soil"].im, (x // 2 - 32, y // 2 - 24))
        stands.append((y + 46, pictures[crops[i % len(crops)]], x))
    for foot, s, x in sorted(stands, key=lambda t: t[0]):
        left, top = x // 2 - s.w // 2, foot // 2 + 1 - s.h
        mock.alpha_composite(s.im.crop((max(0, -left), max(0, -top), s.w, s.h)), (max(0, left), max(0, top)))
    save(mock, HERE / "ingame-mock.png")


def main():
    for d in (MASTERS, SHEETS, OUT):
        d.mkdir(parents=True, exist_ok=True)
    groups = draw_all()
    game: dict[str, Sprite] = {}  # one picture each
    for group, pictures in groups.items():
        for name, s in pictures.items():
            check(name, s)
            if group != "dia-hinh" and name not in NO_RIM:
                check_whole(name, s)
        sheet(group, pictures)
        if group not in ("vat-nuoi", "dia-hinh"):
            game |= pictures
    for name, draw in animals.ANIMALS.items():
        frames = [draw(i) for i in range(8)]
        check_frames(name, frames)
        game[name] = frames[0]
        save(strip(frames), MASTERS / f"{name}-khung.png")
        save(strip(frames), OUT / f"{name}-khung.png", 2)
    land = ground.ground()
    check("nongtrai", land, len(PALETTE))
    save(land.im.convert("RGB"), CLIENT / "nen/nongtrai.webp")
    for name, s in game.items():
        save(s.im, MASTERS / f"{name}.png")
        save(s.im, OUT / f"{name}.png", 2)
    previews(game, land)
    print(f"{sum(map(len, groups.values()))} pictures checked, {len(game)} + {len(animals.ANIMALS)} strips written")


if __name__ == "__main__":
    main()
