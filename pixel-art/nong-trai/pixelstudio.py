"""The small drawing surface build.py paints on. It lives here so the farm art needs only Pillow (design/requirements.txt)."""
from __future__ import annotations

import random

from PIL import Image, ImageDraw

NEAREST = Image.Resampling.NEAREST
CLEAR = (0, 0, 0, 0)


def rgba(colour) -> tuple[int, int, int, int]:
    if colour is None:
        return CLEAR
    return (*(int(colour[i:i + 2], 16) for i in (1, 3, 5)), 255)


class Sprite:
    def __init__(self, w: int, h: int, palette: list[str], snap: bool = False):
        self.w, self.h = w, h
        self.palette = {rgba(c) for c in palette}
        self.im = Image.new("RGBA", (w, h), CLEAR)
        self.at = self.im.load()
        self.shift = (0, 0)  # added to every coordinate drawn, so a head or a body moves as one piece

    def get(self, x: int, y: int) -> tuple[int, int, int, int]:
        return self.at[x, y] if 0 <= x < self.w and 0 <= y < self.h else CLEAR

    def px(self, x: int, y: int, colour):
        c = rgba(colour)
        assert c == CLEAR or c in self.palette, f"{colour} is not in the palette"
        x, y = x + self.shift[0], y + self.shift[1]
        if 0 <= x < self.w and 0 <= y < self.h:
            self.at[x, y] = c

    def _fill(self, shape, colour: str, only: str | None):
        """shape(ImageDraw) marks the pixels; only='opaque' keeps to what is painted already, a colour keeps to that colour."""
        mask = Image.new("1", (self.w, self.h))
        shape(ImageDraw.Draw(mask))
        m, c, (dx, dy) = mask.load(), rgba(colour), self.shift
        assert c in self.palette, f"{colour} is not in the palette"
        for y in range(max(0, -dy), min(self.h, self.h - dy)):
            for x in range(max(0, -dx), min(self.w, self.w - dx)):
                if m[x, y] and self._allowed(x + dx, y + dy, only):
                    self.at[x + dx, y + dy] = c

    def _allowed(self, x: int, y: int, only: str | None) -> bool:
        return only is None or (self.at[x, y][3] > 0 if only == "opaque" else self.at[x, y] == rgba(only))

    def rect(self, x0, y0, x1, y1, colour, only=None):
        self._fill(lambda d: d.rectangle((x0, y0, x1, y1), fill=1), colour, only)

    def ellipse(self, x0, y0, x1, y1, colour, only=None):
        self._fill(lambda d: d.ellipse((x0, y0, x1, y1), fill=1), colour, only)

    def polygon(self, points, colour, only=None):
        self._fill(lambda d: d.polygon(points, fill=1), colour, only)

    def line(self, x0, y0, x1, y1, colour, only=None):
        self._fill(lambda d: d.line((x0, y0, x1, y1), fill=1), colour, only)

    def noise(self, x0, y0, x1, y1, colour, density: float, seed: int, only=None):
        rng = random.Random(seed)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if rng.random() < density and self._allowed(x, y, only):
                    self.px(x, y, colour)

    def outline(self, colour: str, where: str = "outside"):
        """One pixel around the shape, without corners."""
        assert where == "outside"
        self.shift = (0, 0)
        solid = [[self.at[x, y][3] > 0 for x in range(self.w)] for y in range(self.h)]
        for y in range(self.h):
            for x in range(self.w):
                if not solid[y][x] and any(0 <= x + dx < self.w and 0 <= y + dy < self.h and solid[y + dy][x + dx] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    self.px(x, y, colour)

    def composite(self) -> Image.Image:
        return self.im.copy()

    def save_png(self, path: str, scale: int = 1):
        self.im.resize((self.w * scale, self.h * scale), NEAREST).save(path)

    def save_swatch(self, path: str, cell: int):
        self.save_png(path, cell)

    def stats(self, print_: bool = True) -> dict:
        used = {self.at[x, y] for x in range(self.w) for y in range(self.h) if self.at[x, y][3]}
        alone = [(x, y) for x in range(self.w) for y in range(self.h) if self.at[x, y][3] and not any(
            self.get(x + dx, y + dy) == self.at[x, y] for dx in (-1, 0, 1) for dy in (-1, 0, 1) if dx or dy)]
        near = [(a, b) for a in used for b in used if a < b and sum(abs(i - j) for i, j in zip(a, b)) < 12]
        out = {"colors_used": len(used), "isolated_px": alone, "semi_alpha_px": sum(0 < c[3] < 255 for c in used), "near_duplicate_colors": near}
        if print_:
            print(out)
        return out
