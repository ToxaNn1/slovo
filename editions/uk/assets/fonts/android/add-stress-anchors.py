"""Adds the Stress mark anchors Onest lacks to a copy of its file (#2861). Usage: add-stress-anchors.py SRC DST"""
import sys
from fontTools.ttLib import TTFont
from fontTools.otlLib import builder as B
from fontTools.ttLib.tables import otTables as ot
src, dst = sys.argv[1:3]
t = TTFont(src); cm = t.getBestCmap(); g = t['GPOS'].table
mark_lk = sorted({i for fr in g.FeatureList.FeatureRecord if fr.FeatureTag == 'mark' for i in fr.Feature.LookupListIndex})
base_anchor = {}; mark_anchor = None
for i in mark_lk:
    for st in g.LookupList.Lookup[i].SubTable:
        st = getattr(st, 'ExtSubTable', st)
        if not hasattr(st, 'BaseCoverage') or 'acutecomb' not in st.MarkCoverage.glyphs: continue
        mi = st.MarkCoverage.glyphs.index('acutecomb'); rec = st.MarkArray.MarkRecord[mi]
        cls = rec.Class; mark_anchor = mark_anchor or (rec.MarkAnchor.XCoordinate, rec.MarkAnchor.YCoordinate)
        for bi, b in enumerate(st.BaseCoverage.glyphs):
            a = st.BaseArray.BaseRecord[bi].BaseAnchor[cls]
            if a is not None: base_anchor.setdefault(b, (a.XCoordinate, a.YCoordinate))
# Each vowel without an anchor takes its Latin twin's, or, with none, the
# height of е / Е over its own advance's middle.
twins = {'а': 'a', 'о': 'o', 'і': 'i', 'у': 'y', 'А': 'A', 'О': 'O', 'є': None, 'Є': None, 'І': 'I', 'Е': 'E'}
glyf_w = t['hmtx']
add = {}
for cy, lat in twins.items():
    gn = cm[ord(cy)]
    if gn in base_anchor: continue
    ln = cm.get(ord(lat)) if lat else None
    if ln in base_anchor and glyf_w[ln][0] == glyf_w[gn][0]:
        add[gn] = base_anchor[ln]
    else:
        ref = cm[ord('е' if cy.islower() else 'Е')]
        add[gn] = (glyf_w[gn][0] // 2, base_anchor[ref][1])
print(src.split('/')[-1], {k: v for k, v in add.items()})
marks = {'acutecomb': (0, B.buildAnchor(*mark_anchor))}
bases = {gn: {0: B.buildAnchor(*xy)} for gn, xy in add.items()}
sub = B.buildMarkBasePosSubtable(marks, bases, t.getReverseGlyphMap())
lk = B.buildLookup([sub]); lk.LookupFlag = 0
g.LookupList.Lookup.append(lk); g.LookupList.LookupCount = len(g.LookupList.Lookup)
idx = len(g.LookupList.Lookup) - 1
for fr in g.FeatureList.FeatureRecord:
    if fr.FeatureTag == 'mark':
        fr.Feature.LookupListIndex.append(idx); fr.Feature.LookupCount = len(fr.Feature.LookupListIndex)
t.save(dst)
