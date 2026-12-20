#!/usr/bin/env python3
"""Generate crisp Grocery Compare PWA icons from vector-like drawing."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"
ACCENT = (15, 107, 76, 255)  # #0f6b4c
CREAM = (255, 253, 248, 255)  # #fffdf8
FONT_PATH = Path("/usr/share/fonts/truetype/noto/NotoSansHebrew-Bold.ttf")
SCALE = 4


def draw_icon(size: int, *, maskable: bool) -> Image.Image:
    canvas = size * SCALE
    image = Image.new("RGBA", (canvas, canvas), ACCENT)
    draw = ImageDraw.Draw(image)

    inset = 0.22 if maskable else 0.12
    box = (
        canvas * inset,
        canvas * inset,
        canvas * (1 - inset),
        canvas * (1 - inset),
    )
    x0, y0, x1, y1 = box
    w = x1 - x0
    h = y1 - y0

    handle_width = max(int(w * 0.075), 8)
    handle = [
        x0 + w * 0.24,
        y0 + h * 0.02,
        x1 - w * 0.24,
        y0 + h * 0.46,
    ]
    draw.arc(handle, start=200, end=340, fill=CREAM, width=handle_width)

    rim = [
        x0 + w * 0.06,
        y0 + h * 0.30,
        x1 - w * 0.06,
        y0 + h * 0.44,
    ]
    draw.rounded_rectangle(rim, radius=w * 0.045, fill=CREAM)

    body = [
        (x0 + w * 0.12, y0 + h * 0.42),
        (x1 - w * 0.12, y0 + h * 0.42),
        (x1 - w * 0.22, y1 - h * 0.02),
        (x0 + w * 0.22, y1 - h * 0.02),
    ]
    draw.polygon(body, fill=CREAM)

    weave = ACCENT
    for t in (0.56, 0.70, 0.84):
        y = y0 + h * t
        left = x0 + w * (0.16 + (t - 0.42) * 0.18)
        right = x1 - w * (0.16 + (t - 0.42) * 0.18)
        draw.line([(left, y), (right, y)], fill=weave, width=max(int(w * 0.028), 4))

    badge_r = w * 0.20
    cx = (x0 + x1) / 2
    cy = y0 + h * 0.68
    draw.ellipse(
        [cx - badge_r, cy - badge_r, cx + badge_r, cy + badge_r],
        fill=ACCENT,
    )
    draw.ellipse(
        [
            cx - badge_r * 0.86,
            cy - badge_r * 0.86,
            cx + badge_r * 0.86,
            cy + badge_r * 0.86,
        ],
        fill=CREAM,
    )

    font = ImageFont.truetype(str(FONT_PATH), int(badge_r * 1.25))
    glyph = "₪"
    bbox = draw.textbbox((0, 0), glyph, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    draw.text(
        (cx - tw / 2 - bbox[0], cy - th / 2 - bbox[1] - badge_r * 0.04),
        glyph,
        font=font,
        fill=ACCENT,
    )

    return image.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    outputs = {
        "icon-192.png": (192, False),
        "icon-512.png": (512, False),
        "apple-touch-icon.png": (180, False),
        "icon-maskable-512.png": (512, True),
    }
    for name, (size, maskable) in outputs.items():
        path = OUT / name
        draw_icon(size, maskable=maskable).save(path, format="PNG", optimize=True)
        print(f"wrote {path.relative_to(ROOT)} ({size}x{size})")


if __name__ == "__main__":
    main()
