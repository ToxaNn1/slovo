"""Makes the files of the UA Edition's Word Fonts (ADR 0246) from Google Fonts' static builds.

    pip install fonttools
    python scripts/word-fonts.py editions/uk/assets/word-fonts

Each file is a subset drawn at the size of the brand font it stands in for, with that font's line
box, so the app's sizes, lines and optical corrections hold for every Word Font unchanged.
"""

import io
import re
import sys
import urllib.request
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.ttLib.scaleUpem import scale_upem

EM = 1000
# The height of the brand fonts' line box and its least descent: Unbounded's, then Onest's.
WORD_BOX, UI_BOX = (1240, 245), (1275, 305)

# file name: (Google Fonts query, the scale its letters are drawn at, the line box)
FILES = {
    "LiterataWord-ExtraBold": ("Literata:opsz,wght@36,800", 1.12, WORD_BOX),
    "LiterataText-Regular": ("Literata:opsz,wght@14,400", 1, UI_BOX),
    "LiterataText-SemiBold": ("Literata:opsz,wght@14,600", 1, UI_BOX),
    "BonaNovaWord-Bold": ("Bona+Nova:wght@700", 1.24, WORD_BOX),
    "BonaNovaText-Regular": ("Bona+Nova:wght@400", 1.1, UI_BOX),
    "BonaNovaText-Bold": ("Bona+Nova:wght@700", 1.1, UI_BOX),
    "PlaypenSansWord-ExtraBold": ("Playpen+Sans:wght@800", 1.04, WORD_BOX),
    "PlaypenSansText-Regular": ("Playpen+Sans:wght@400", 0.95, UI_BOX),
    "PlaypenSansText-SemiBold": ("Playpen+Sans:wght@600", 0.95, UI_BOX),
}

UNICODES = [
    *range(0x20, 0x7F),
    *range(0xA0, 0x180),
    *(0x2BC, 0x300, 0x301, 0x306, 0x308),
    *range(0x400, 0x460),
    *(0x490, 0x491),
    *range(0x2010, 0x2028),
    *(0x202F, 0x2030, 0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, 0x20B4, 0x2116, 0x2122),
    *(0x2190, 0x2191, 0x2192, 0x2193, 0x2212, 0x2248, 0x2260, 0x2264, 0x2265),
]
UKRAINIAN = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя"


def get(url: str) -> bytes:
    with urllib.request.urlopen(url) as answer:
        return answer.read()


def lining_figures(font: TTFont) -> None:
    """Old-style figures sit unevenly beside capitals, so a font that has lining ones draws those."""
    for record in font["GSUB"].table.FeatureList.FeatureRecord if "GSUB" in font else []:
        if record.FeatureTag != "lnum":
            continue
        for index in record.Feature.LookupListIndex:
            for subtable in font["GSUB"].table.LookupList.Lookup[index].SubTable:
                mapping = getattr(subtable, "ExtSubTable", subtable).mapping
                for table in font["cmap"].tables:
                    for digit in range(0x30, 0x3A):
                        if digit in table.cmap:
                            table.cmap[digit] = mapping.get(table.cmap[digit], table.cmap[digit])
        return


def lift_yi_marks(font: TTFont, up: int) -> None:
    """Literata sets the Stress mark of «ї» and «Ї» between the dots; it goes over them."""
    cmap = font.getBestCmap()
    acute = cmap[0x301]
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for subtable in lookup.SubTable:
            subtable = getattr(subtable, "ExtSubTable", subtable)
            if subtable.LookupType != 4 or acute not in subtable.MarkCoverage.glyphs:
                continue
            mark = subtable.MarkArray.MarkRecord[subtable.MarkCoverage.glyphs.index(acute)]
            for letter in {cmap[ord("ї")], cmap[ord("Ї")]} & set(subtable.BaseCoverage.glyphs):
                record = subtable.BaseArray.BaseRecord[subtable.BaseCoverage.glyphs.index(letter)]
                record.BaseAnchor[mark.Class].YCoordinate += up


def deepest(font: TTFont) -> int:
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
    depths = []
    for letter in UKRAINIAN + UKRAINIAN.upper():
        pen = BoundsPen(glyphs)
        glyphs[cmap[ord(letter)]].draw(pen)
        depths.append(-pen.bounds[1])
    return round(max(depths))


def made(name: str, query: str, scale: float, box: tuple[int, int]) -> TTFont:
    css = get(f"https://fonts.googleapis.com/css2?family={query}").decode()
    font = TTFont(io.BytesIO(get(re.search(r"url\(([^)]+)\)", css).group(1))))
    lining_figures(font)
    if name.startswith("Literata"):
        lift_yi_marks(font, 245)
    options = Options()
    options.layout_features = ["ccmp", "locl", "kern", "mark", "mkmk", "tnum"]
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6]
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=UNICODES)
    subsetter.subset(font)
    # Letters drawn `scale` times larger on the same em.
    scale_upem(font, round(EM * scale))
    font["head"].unitsPerEm = EM
    height, least = box
    descent = max(least, deepest(font))
    hhea = font["hhea"]
    hhea.ascent, hhea.descent, hhea.lineGap = height - descent, -descent, 0
    os2 = font["OS/2"]
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = height - descent, -descent, 0
    # iOS and Android find a loaded font by its own family, so no two files share one.
    copyright_line = font["name"].getDebugName(0)
    font["name"].names = []
    for name_id, text in ((0, copyright_line), (1, name), (2, "Regular"), (3, name), (4, name)):
        font["name"].setName(text, name_id, 3, 1, 0x409)
    font["name"].setName("Version 1.000", 5, 3, 1, 0x409)
    font["name"].setName(name, 6, 3, 1, 0x409)
    return font


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    for name, (query, scale, box) in FILES.items():
        font = made(name, query, scale, box)
        font.save(folder / f"{name}.ttf")
        print(name, (folder / f"{name}.ttf").stat().st_size, "descent", -font["hhea"].descent)
