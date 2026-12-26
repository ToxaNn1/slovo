# Android copies of Onest

Onest has no anchor for the Stress mark (U+0301) over а, є, і, о, у, А, Є and О. iOS sets the mark over them all the same; Android shapes the mark by the font's anchors alone and draws it after its vowel (#2861). These copies of the Onest files add the missing anchors and nothing else: each vowel takes its Latin twin's anchor (а from a, о from o, і from i, у from y, А from A, О from O), and є and Є the height of е and Е over the middle of their own width. Android draws them in place of the files one folder up (`androidCopy` in `apps/mobile/app.config.ts`); iOS keeps the originals, and the Edition check reads only those.

Onest names no Reserved Font Name, so the copies keep its name under the same license (`../OFL-Onest.txt`). `add-stress-anchors.py` made them from the originals with fontTools: `python3 add-stress-anchors.py ../Onest-SemiBold.ttf Onest-SemiBold.ttf`. When the Onest files change, make the copies again.
