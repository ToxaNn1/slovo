"""Turns games-sim.ts and games-check.py output into the tables and lists of the report.

Run: python games-report.py <snapshot.json> <sim-out-dir> > tables.md
"""

import collections
import json
import sys

SNAPSHOT, OUT = sys.argv[1], sys.argv[2]
snap = json.load(open(SNAPSHOT, encoding="utf-8"))
entries = {}
for kind in ("words", "corrections", "idioms", "synonymRows", "tips"):
    for e in snap[kind]:
        entries[e["id"]] = e
summary = json.load(open(f"{OUT}/summary.json", encoding="utf-8"))
checks = json.load(open(f"{OUT}/check-summary.json", encoding="utf-8"))
issues = [json.loads(l) for l in open(f"{OUT}/issues.jsonl", encoding="utf-8")]

MODES = ["guess-word", "correction", "stress", "pairs", "anagram", "by-letters", "type-word", "origin",
         "anglicism", "idiom-meaning", "build-idiom", "survival", "timed"]
RANGES = [f"{a}-{b}" for a in range(1, 6) for b in range(a, 6)]


def label(e):
    k = e["kind"]
    if k == "word":
        return e["lemma"]
    if k == "correction":
        return e["nonStandardForm"]
    if k == "idiom":
        return e["expression"]
    if k == "synonymRow":
        return e["dominant"]["text"]
    return e.get("title", e["id"])


SEVERITIES = ("broken", "giveaway", "note")
print("## Зведена таблиця по режимах\n")
print("| Режим | увімк. | придатних (1–5) | можна запитати (1–5) | діапазонів з відмовою | ігор | раундів зіграно | різних раундів | зламаних | видають відповідь | зауваг | частка зіграних раундів з вадою |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|")
for m in MODES:
    full = summary.get(f"{m}|1-5", {})
    stats = [summary[f"{m}|{r}"] for r in RANGES if f"{m}|{r}" in summary]
    refused = sum(1 for s in stats if "eligible" not in s or (s.get("games", 0) == 0))
    games = sum(s.get("games", 0) for s in stats)
    mine = [i for i in issues if i["mode"] == m]
    sev = {v: len({(i["answerId"], i["prompt"], tuple(i["options"] or ())) for i in mine if i["severity"] == v}) for v in SEVERITIES}
    flawed = {}
    for i in mine:
        flawed[(i["answerId"], i["prompt"], tuple(i["options"] or ()))] = i["count"]
    played = checks["rounds"].get(m, 0)
    share = f"{100 * sum(flawed.values()) / played:.1f} %" if played else "—"
    elig = full.get("eligible", "—")
    ask = elig - len(full["notAskable"]) if "notAskable" in full else "—"
    print(f"| {m} | {'так' if full.get('on') else 'ні'} | {elig} | {ask} | {refused} з {len(RANGES)} | {games} | {played} | {checks['distinct'].get(m, 0)} | {sev['broken']} | {sev['giveaway']} | {sev['note']} | {share} |")
print()

print("## Таблиці по режимах\n")
for m in MODES:
    print(f"### {m}\n")
    print("| Рідкість | увімк. | придатних | можна запитати | ігор | відмова | різних відповідей | макс. повторів одного Запису |")
    print("|---|---|---|---|---|---|---|---|")
    for r in RANGES:
        s = summary.get(f"{m}|{r}")
        if s is None:
            continue
        if "refusal" in s and "eligible" not in s:
            print(f"| {r} | {'так' if s['on'] else 'ні'} | — | — | 0 | {s['refusal']} | — | — |")
            continue
        answered = s["answered"]
        askable = s["eligible"] - len(s["notAskable"])
        ref = ", ".join(f"{k}" for k in s["refusals"]) or "—"
        mx = max(answered.values()) if answered else 0
        print(f"| {r} | {'так' if s['on'] else 'ні'} | {s['eligible']} | {askable} | {s['games']} | {ref} | {len(answered)} | {mx} |")
    counts = collections.Counter(i["check"] for i in issues if i["mode"] == m)
    rounds = checks["rounds"].get(m, 0)
    distinct = checks["distinct"].get(m, 0)
    print(f"\nЗіграно раундів: {rounds}, різних: {distinct}. Проблеми (різні раунди): "
          + (", ".join(f"{k} — {v}" for k, v in counts.most_common()) or "немає") + "\n")
    top = checks["topDistractors"].get(m)
    if top:
        print("Найчастіші дистрактори: " + ", ".join(f"«{t}» ×{n}" for t, n in top[:8]) + "\n")

print("## Записи, яких режим не може запитати (діапазон 1–5)\n")
for m in MODES:
    s = summary.get(f"{m}|1-5")
    if not s or "notAskable" not in s:
        continue
    ids = s["notAskable"]
    by_kind = collections.Counter(entries[i]["kind"] for i in ids)
    print(f"- **{m}**: {len(ids)} ({', '.join(f'{k} {v}' for k, v in by_kind.items()) or '—'})")
print()

# Every broken Round, grouped by mode, check and answer: one line per distinct detail.
print("## Усі зламані раунди\n")
for m in MODES:
    mine = [i for i in issues if i["mode"] == m]
    if not mine:
        continue
    print(f"### {m}\n")
    by_check = collections.defaultdict(list)
    for i in mine:
        by_check[i["check"]].append(i)
    for check, items in sorted(by_check.items(), key=lambda kv: -len(kv[1])):
        print(f"#### {check} ({len(items)} різних раундів)\n")
        by_answer = collections.defaultdict(list)
        for i in items:
            by_answer[i["answerId"]].append(i)
        for aid, its in sorted(by_answer.items(), key=lambda kv: label(entries[kv[0]])):
            e = entries[aid]
            details = collections.Counter(i["detail"] for i in its)
            played = sum(i["count"] for i in its)
            ex = its[0]
            opts = " / ".join(ex["options"]) if ex["options"] else ""
            print(f"- `{aid}` «{label(e)}» — {len(its)} раунд(ів), зіграно {played}×. Приклад: «{ex['prompt'][:160]}»" + (f" → [{opts[:300]}]" if opts else ""))
            for d, n in details.most_common():
                print(f"  - {d}" + (f" ×{n}" if n > 1 else ""))
        print()
