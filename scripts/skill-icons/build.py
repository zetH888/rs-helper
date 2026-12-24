"""Składa rysunki z art.py w dwa atlasy: site/skill-painted.webp (styl RS3) i site/skill-pixel.png (styl OSRS).

Uruchomienie: python3 scripts/skill-icons/build.py (wymaga Playwright, Pillow i numpy).
Kolejność ikon jest taka jak w skillNames w site/data.js, czyli alfabetyczna.
"""
import io
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageEnhance, ImageFilter
from playwright.sync_api import sync_playwright

from art import ART, GRADIENTS

SITE = Path(__file__).resolve().parents[2] / "site"
BIG = 192       # robocza wielkość jednej ikony
PAINTED = 72    # 24 px × 3, ostre także na telefonie
PIXEL = 24      # jeden piksel rysunku = jeden piksel CSS


def sheet_svg():
    gradients = "".join(
        f'<linearGradient id="{name}" x1=".1" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="{a}"/>'
        f'<stop offset=".5" stop-color="{b}"/><stop offset="1" stop-color="{c}"/></linearGradient>'
        for name, (a, b, c) in GRADIENTS.items())
    icons = "".join(f'<svg x="{i * 48}" width="48" height="48" viewBox="0 0 48 48">{ART[name]}</svg>'
                    for i, name in enumerate(sorted(ART)))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{len(ART) * BIG}" height="{BIG}" viewBox="0 0 {len(ART) * 48} 48">'
            f'<style>.s{{stroke:#1a100a;stroke-width:1.3;stroke-linejoin:round}}</style><defs>{gradients}</defs>{icons}</svg>')


def render():
    with sync_playwright() as play:
        browser = play.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
        page = browser.new_page(viewport={"width": len(ART) * BIG, "height": BIG})
        page.set_content(f'<body style="margin:0;background:transparent">{sheet_svg()}</body>')
        data = page.screenshot(omit_background=True)
        browser.close()
    sheet = Image.open(io.BytesIO(data)).convert("RGBA")
    return [sheet.crop((i * BIG, 0, (i + 1) * BIG, BIG)) for i in range(len(ART))]


def outlined(icon, width):
    """Czarny obrys dookoła całej sylwetki, żeby ikona odcinała się od każdego tła."""
    alpha = icon.getchannel("A").filter(ImageFilter.MaxFilter(width * 2 + 1)).filter(ImageFilter.GaussianBlur(1))
    back = Image.new("RGBA", icon.size, (12, 8, 5, 255))
    back.putalpha(alpha)
    return Image.alpha_composite(back, icon)


def painted(icon):
    """Światło z lewej góry na krawędziach daje wrażenie malowanej, wypukłej figurki."""
    height = np.asarray(icon.getchannel("A").filter(ImageFilter.GaussianBlur(5)), dtype=np.int16)
    light = height - np.roll(height, (7, 7), (0, 1))
    rgba = np.asarray(icon).copy()
    rgba[..., :3] = np.clip(rgba[..., :3] + (light * .55)[..., None], 0, 255).astype(np.uint8)
    return outlined(Image.fromarray(rgba), 4).resize((PAINTED, PAINTED), Image.LANCZOS)


def pixel(icon, colors=14):
    """Mało kolorów, twarde krawędzie i obrys grubości jednego piksela."""
    small = icon.resize((PIXEL, PIXEL), Image.BOX)
    mask = small.getchannel("A").point(lambda a: 255 if a >= 120 else 0)
    # Kolory liczymy tylko z rysunku (bez tła) i lekko nasycamy, żeby małe akcenty nie szarzały.
    vivid = ImageEnhance.Contrast(ImageEnhance.Color(small.convert("RGB")).enhance(1.35)).enhance(1.12)
    opaque = np.asarray(vivid)[np.asarray(mask) > 0]
    palette = Image.fromarray(opaque[None]).quantize(colors, method=Image.Quantize.MAXCOVERAGE, kmeans=4)
    flat = vivid.quantize(palette=palette, dither=Image.Dither.NONE).convert("RGB")
    ring = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(3)), mask)
    # Obrys bez rogów, inaczej ukośne linie robią się grube.
    cross = np.asarray(mask)
    near = np.zeros_like(cross)
    near[1:] |= cross[:-1]; near[:-1] |= cross[1:]; near[:, 1:] |= cross[:, :-1]; near[:, :-1] |= cross[:, 1:]
    ring = Image.fromarray(np.minimum(np.asarray(ring), near))
    out = Image.new("RGBA", small.size)
    out.paste((10, 6, 4, 255), mask=ring)
    out.paste(flat, mask=mask)
    return out


def atlas(icons):
    size = icons[0].width
    sheet = Image.new("RGBA", (size * len(icons), size))
    for i, icon in enumerate(icons):
        sheet.paste(icon, (i * size, 0))
    return sheet


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else SITE
    icons = render()
    atlas([painted(icon) for icon in icons]).save(target / "skill-painted.webp", quality=90, method=6)
    atlas([pixel(icon) for icon in icons]).save(target / "skill-pixel.png", optimize=True)
