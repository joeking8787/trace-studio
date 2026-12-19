"""Splits a sheet of line drawings (a grid with white gutters) into one picture each.

Usage: python3 scripts/split-sprites.py SHEET.jpg OUT_DIR name1 name2 ...
Names go row by row. Each picture is black ink on a transparent, square canvas.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

INK = 160      # darker than this is a line
MARGIN = 0.06  # space around each drawing, as a share of its long side
SIZE = 600     # side of each saved square picture


def gaps(profile, min_len=5):
    """Runs of empty rows/columns, as (start, end)."""
    out, start = [], None
    for i, v in enumerate(profile):
        if v == 0 and start is None:
            start = i
        elif v != 0 and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    if start is not None:
        out.append((start, len(profile)))
    return out


def cuts(profile):
    """Cell edges: the middle of each gutter between drawings."""
    g = gaps(profile)
    inner = [(a + b) // 2 for a, b in g[1:-1]]
    return [g[0][1]] + inner + [g[-1][0]]


def main():
    sheet, out_dir, names = sys.argv[1], Path(sys.argv[2]), sys.argv[3:]
    gray = np.array(Image.open(sheet).convert('L')).astype(np.float32)
    ink = gray < INK
    xs, ys = cuts(ink.sum(0)), cuts(ink.sum(1))
    cells = [(x0, y0, x1, y1) for y0, y1 in zip(ys, ys[1:]) for x0, x1 in zip(xs, xs[1:])]
    if len(cells) != len(names):
        sys.exit(f'Found {len(cells)} drawings but got {len(names)} names')
    out_dir.mkdir(parents=True, exist_ok=True)
    for (x0, y0, x1, y1), name in zip(cells, names):
        cell = gray[y0:y1, x0:x1]
        yy, xx = np.nonzero(cell < INK)
        cell = cell[yy.min():yy.max() + 1, xx.min():xx.max() + 1]
        h, w = cell.shape
        side = int(max(w, h) * (1 + 2 * MARGIN))
        # Ink strength: white paper is clear, black lines are solid; greys stay soft.
        alpha = np.clip((235 - cell) / (235 - 60), 0, 1) * 255
        a = np.zeros((side, side), np.uint8)
        top, left = (side - h) // 2, (side - w) // 2
        a[top:top + h, left:left + w] = alpha.astype(np.uint8)
        rgba = np.zeros((side, side, 4), np.uint8)
        rgba[..., 3] = a
        img = Image.fromarray(rgba, 'RGBA').resize((SIZE, SIZE), Image.LANCZOS)
        img.save(out_dir / f'{name}.png', optimize=True)
        print(name, f'{w}x{h}')


if __name__ == '__main__':
    main()
