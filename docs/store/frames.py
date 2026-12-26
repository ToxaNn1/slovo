"""Store frames for SLOVO screenshots, in the look of the live App Store set.

Red field, a black two-line headline in Unbounded Black, the screenshot in a
black phone frame cropped by the bottom edge. Google Play takes phone
screenshots no longer than 2:1, so a frame is 1080x1920 (9:16).

    python3 -I docs/store/frames.py <out-dir> <spec.json>

spec.json: {"shots": [{"file": "01-slovo-dnya.png", "src": "<png>",
"title": ["line 1", "line 2"]}], "feature": {"src": "<png>",
"title": "SLOVO", "lines": ["…", "…"]}, "icon": "<1024 png>"}

The left of the Android status bar (clock, notification icons) is painted
over with its own top rows and a fixed 9:41, as on the App Store set.
Needs Pillow.
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONTS = ROOT / "editions/uk/assets/fonts"
RED = (255, 59, 47)
INK = (20, 20, 20)
STATUS_H = 92  # the Android status bar of a 1344x2992 emulator screenshot
STATUS_LEFT = 560  # clock and notification icons; signal and battery stay


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / f"{name}.ttf"), size)


def clean_status_bar(shot: Image.Image) -> Image.Image:
    shot = shot.convert("RGB").copy()
    w = shot.width
    scale = w / 1344
    h, left = int(STATUS_H * scale), int(STATUS_LEFT * scale)
    under = shot.getpixel((4, h + 4))
    # The bar's own top rows, above the clock, tiled down, keep a patterned
    # header whole and never copy a button that starts right under the bar.
    strip = shot.crop((0, 0, left, int(12 * scale)))
    for y in range(strip.height, h, strip.height):
        shot.paste(strip.crop((0, 0, left, min(strip.height, h - y))), (0, y))
    draw = ImageDraw.Draw(shot)
    light = sum(under) / 3 > 140
    draw.text(
        (int(66 * scale), h // 2),
        "9:41",
        font=font("Onest-SemiBold", int(38 * scale)),
        fill=(40, 40, 40) if light else (250, 250, 250),
        anchor="lm",
    )
    return shot


def phone(shot: Image.Image, screen_w: int, border: int, radius: int) -> Image.Image:
    shot = clean_status_bar(shot)
    screen_h = round(shot.height * screen_w / shot.width)
    screen = shot.resize((screen_w, screen_h), Image.LANCZOS)
    body = Image.new("RGBA", (screen_w + 2 * border, screen_h + 2 * border), (0, 0, 0, 0))
    ImageDraw.Draw(body).rounded_rectangle(
        (0, 0, body.width - 1, body.height - 1), radius=radius, fill=INK
    )
    mask = Image.new("L", screen.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, screen_w - 1, screen_h - 1), radius=radius - border, fill=255
    )
    body.paste(screen, (border, border), mask)
    return body


def shot_frame(src: str, title: list[str]) -> Image.Image:
    canvas = Image.new("RGB", (1080, 1920), RED)
    draw = ImageDraw.Draw(canvas)
    head = font("Unbounded-Black", 78)
    for k, line in enumerate(title):
        draw.text((72, 120 + k * 92), line, font=head, fill=INK)
    body = phone(Image.open(src), screen_w=840, border=22, radius=92)
    canvas.paste(body, ((1080 - body.width) // 2, 400), body)
    return canvas


def feature_graphic(src: str, title: str, lines: list[str]) -> Image.Image:
    canvas = Image.new("RGB", (1024, 500), RED)
    draw = ImageDraw.Draw(canvas)
    draw.text((64, 92), title, font=font("Unbounded-Black", 104), fill=INK)
    sub = font("android/Unbounded-Bold", 40)
    for k, line in enumerate(lines):
        draw.text((68, 262 + k * 54), line, font=sub, fill=INK)
    body = phone(Image.open(src), screen_w=300, border=12, radius=44)
    canvas.paste(body, (1024 - body.width - 72, 56), body)
    return canvas


def main() -> None:
    out = Path(sys.argv[1])
    spec = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    out.mkdir(parents=True, exist_ok=True)
    for s in spec["shots"]:
        shot_frame(s["src"], s["title"]).save(out / s["file"], optimize=True)
    f = spec["feature"]
    feature_graphic(f["src"], f["title"], f["lines"]).save(
        out / "feature-graphic.png", optimize=True
    )
    icon = Image.open(spec["icon"]).convert("RGBA").resize((512, 512), Image.LANCZOS)
    icon.save(out / "icon-512.png", optimize=True)


if __name__ == "__main__":
    main()
