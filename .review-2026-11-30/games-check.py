"""Checks every Round games-sim.ts wrote (review 2026-11-30).

Needs pymorphy3 with the Ukrainian dictionary (pip install pymorphy3 pymorphy3-dicts-uk).
Run: python games-check.py <snapshot.json> <sim-out-dir>
Writes <sim-out-dir>/issues.jsonl (one line per broken Round) and prints a summary.

The grammar checks are heuristics over pymorphy3 parses:
  case/POS  - the option's head word has no parse with a part of speech and a
              case the editor's standard form (or the right Lemma) has;
  modifier  - the word before the slot agrees with the original form but not with the option;
  verb      - a past-tense or 3rd-person verb next to the slot agrees with the
              original form in gender/number but not with the option;
  euphony   - «в/у», «з/із/зі» right before the slot clash with the option's first sound.
A Distractor that fails a check the right option passes gives the answer away.
"""

import collections
import json
import re
import sys

import pymorphy3

SNAPSHOT, OUT = sys.argv[1], sys.argv[2]
snap = json.load(open(SNAPSHOT, encoding="utf-8"))
morph = pymorphy3.MorphAnalyzer(lang="uk")
STRESS = "́"
VOWELS = set("аеєиіїоуюя")
WORD = re.compile(r"[A-Za-zА-Яа-яЄєІіЇїҐґʼ'’́-]+")
CASES = {"nomn", "gent", "datv", "accs", "ablt", "loct", "voct"}
GENDERS = {"masc", "femn", "neut"}

entries = {}
for kind in ("words", "corrections", "idioms", "synonymRows", "tips"):
    for e in snap[kind]:
        entries[e["id"]] = e
lemma_index = collections.defaultdict(list)
for w in snap["words"]:
    lemma_index[w["lemma"].lower()].append(w)

_cache = {}


def parses(word):
    word = word.replace(STRESS, "").lower().replace("'", "ʼ").replace("’", "ʼ")
    if word not in _cache:
        out = []
        for p in morph.parse(word):
            t = p.tag
            grams = set(str(t).replace(" ", ",").split(","))
            out.append(
                {
                    "pos": t.POS,
                    "case": t.case,
                    "number": t.number,
                    "gender": t.gender,
                    "tense": t.tense,
                    "person": t.person,
                    "anim": "anim" in grams,
                    "known": p.is_known,
                    "normal": p.normal_form,
                    "grams": grams,
                }
            )
        _cache[word] = out
    return _cache[word]


def clean(text):
    return text.replace(STRESS, "")


def tokens(text):
    return [(m.start(), m.end(), m.group()) for m in WORD.finditer(text)]


def head_of(text):
    words = [w for _, _, w in tokens(clean(text))]
    if not words:
        return None
    if len(words) == 1:
        return words[0]
    for w in words:
        if any(p["pos"] == "NOUN" for p in parses(w)):
            return w
    return words[-1]


ADJ_LIKE = {"ADJF", "PRTF", "NPRO", "NUMR"}


def modifier_agrees(mod, noun):
    for a in parses(mod):
        if a["pos"] not in ADJ_LIKE or a["case"] is None:
            continue
        for n in parses(noun):
            if n["pos"] not in ("NOUN", "NPRO", "ADJF") or n["case"] is None:
                continue
            if a["case"] != n["case"]:
                continue
            if a["number"] == "plur" or n["number"] == "plur":
                if a["number"] == n["number"]:
                    return True
                continue
            if a["gender"] is None or n["gender"] is None or a["gender"] == n["gender"]:
                return True
    return False


def is_modifier(word):
    ps = parses(word)
    return bool(ps) and all(p["pos"] in ADJ_LIKE for p in ps) and any(p["gender"] or p["number"] == "plur" for p in ps)


def verb_agrees(verb, noun):
    """Whether a nominative reading of the noun can be the verb's subject."""
    for v in parses(verb):
        if v["pos"] != "VERB":
            continue
        for n in parses(noun):
            if n["case"] != "nomn":
                continue
            if v["tense"] == "past":
                if v["number"] == "plur":
                    if n["number"] == "plur":
                        return True
                elif n["number"] != "plur" and (v["gender"] is None or n["gender"] == v["gender"]):
                    return True
            elif v["person"] == "3per":
                if (v["number"] == "plur") == (n["number"] == "plur"):
                    return True
            else:
                return True
    return False


def is_finite_verb(word):
    ps = parses(word)
    return bool(ps) and all(p["pos"] == "VERB" for p in ps) and any(p["tense"] == "past" or p["person"] == "3per" for p in ps)


def first_sound(text):
    t = clean(text).lower().lstrip("«\"(")
    return t[:2]


def euphony(prep, prev_char, option):
    """A clash of the preposition before the slot with the option's first sound, or None."""
    s = first_sound(option)
    if not s:
        return None
    c0 = s[0]
    if prep == "в" and c0 in "вф":
        return f"«в {clean(option)}» (треба «у»)"
    if prep == "в" and prev_char and prev_char not in VOWELS and c0 not in VOWELS:
        return f"«в {clean(option)}» між приголосними (краще «у»)"
    if prep == "з" and c0 in "зсшщжчц":
        return f"«з {clean(option)}» (треба «із/зі»)"
    if prep == "зі" and c0 in VOWELS:
        return f"«зі {clean(option)}» перед голосним (треба «з»)"
    return None


def pos_case_set(word):
    return {(p["pos"], p["case"]) for p in parses(word)}


def subject_elsewhere(sentence, start, end, verb):
    """Another word outside the slot that can be the verb's subject."""
    for s, e, w in tokens(sentence):
        if start <= s < end or w == verb:
            continue
        ps = parses(w)
        if any(p["pos"] in ("NOUN", "NPRO") for p in ps) and not all(p["pos"] in ADJ_LIKE - {"NPRO"} for p in ps):
            if verb_agrees(verb, w):
                return True
    return False


def slot_problems(sentence, start, end, option, reference, original, gap=False):
    """Why the option can't stand in sentence[start:end] where `reference` (the right form) stands."""
    problems = []
    head = head_of(option)
    ref = head_of(reference)
    orig = head_of(original) if original else ref
    if head is None or ref is None:
        return problems
    # case / part of speech, only for one-word forms on both sides
    if not gap and len(tokens(clean(option))) == 1 and len(tokens(clean(reference))) == 1:
        ref_pc = pos_case_set(ref)
        opt_pc = pos_case_set(head)
        ref_pos = {p for p, _ in ref_pc}
        opt_pos = {p for p, _ in opt_pc}
        if not (ref_pos & opt_pos) and not ({"ADJF", "PRTF"} >= ref_pos | opt_pos):
            problems.append(f"частина мови: {'/'.join(sorted(map(str, opt_pos)))} замість {'/'.join(sorted(map(str, ref_pos)))}")
        else:
            ref_cases = {c for p, c in ref_pc if c}
            opt_cases = {c for p, c in opt_pc if c}
            if ref_cases and opt_cases and not (ref_cases & opt_cases):
                problems.append(f"відмінок: {'/'.join(sorted(opt_cases))} замість {'/'.join(sorted(ref_cases))}")
    before = tokens(sentence[:start])
    after = tokens(sentence[end:])
    # modifier right before the slot
    if before and before[-1][1] >= start - 1:
        mod = before[-1][2]
        if is_modifier(mod) and modifier_agrees(mod, orig) and not modifier_agrees(mod, head):
            problems.append(f"узгодження з «{mod}»")
    # verb within 3 words either side
    near = [w for _, _, w in after[:1]] + [w for _, _, w in before[-1:]]
    for verb in near:
        if subject_elsewhere(sentence, start, end, verb):
            continue
        if is_finite_verb(verb) and verb_agrees(verb, orig) and any(p["case"] == "nomn" for p in parses(orig)):
            if not verb_agrees(verb, head) and any(p["case"] == "nomn" for p in parses(head)):
                problems.append(f"узгодження з дієсловом «{verb}»")
                break
    # euphony
    if before and before[-1][1] >= start - 1:
        prep = before[-1][2].lower()
        if prep in ("в", "з", "зі"):
            prev_char = sentence[: before[-1][0]].rstrip()[-1:].lower()
            e = euphony(prep, prev_char, option)
            if e and not euphony(prep, prev_char, reference):
                problems.append(e)
            elif e and option == reference:
                problems.append(e)
    return problems


def stem(word):
    w = clean(word).lower()
    return w[: max(4, len(w) - 3)] if len(w) >= 5 else None


def leaks(text, lemma):
    """A word of `text` that shares the stem of `lemma`."""
    s = stem(lemma)
    if not s:
        return None
    for _, _, w in tokens(clean(text).lower()):
        if w.startswith(s):
            return w
    return None


def strip_marks(standard):
    return standard.replace("**", "")


def norm(text):
    return clean(text).lower().replace("'", "ʼ").replace("’", "ʼ").strip()


def lev(a, b):
    if abs(len(a) - len(b)) > 1:
        return 2
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def first_word(text):
    ws = [w for _, _, w in tokens(clean(text))]
    return ws[0] if ws else None


def verb_shape(word):
    """(aspects, reflexive) of an infinitive reading, or None."""
    ps = [p for p in parses(word) if p["pos"] == "INFN" or ("infn" in p["grams"] and p["pos"] == "VERB")]
    if not ps:
        return None
    aspects = {a for p in ps for a in ("perf", "impf") if a in p["grams"]}
    refl = clean(word).lower().endswith(("ся", "сь"))
    return aspects, refl


def noun_numbers(word):
    """Numbers of the nominative noun readings, or None."""
    ps = [p for p in parses(word) if p["pos"] == "NOUN" and p["case"] == "nomn"]
    if not ps:
        return None
    return {("plur" if p["number"] == "plur" else "sing") for p in ps}


SAME_AS = re.compile(r"^\s*(те саме|те ж саме|так само)", re.I)


def definition_head(definition):
    """The shape the Definition promises: ('verb', aspects, refl) | ('noun', numbers) | None."""
    if SAME_AS.match(clean(definition)):
        return None
    w = first_word(definition)
    if w is None:
        return None
    v = verb_shape(w)
    if v:
        return ("verb",) + v
    n = noun_numbers(w)
    if n and all(p["pos"] == "NOUN" for p in parses(w)):
        return ("noun", n)
    return None


def shape_clash(head, lemma):
    """Why a Lemma doesn't match the shape its Definition promises, or None."""
    if head is None or " " in lemma.strip():
        return None
    if head[0] == "verb":
        v = verb_shape(lemma)
        if v is None:
            return None
        _, aspects, refl = head
        if len(aspects) == 1 and v[0] and not (aspects & v[0]):
            return f"вид: визначення {'/'.join(aspects)}, «{clean(lemma)}» {'/'.join(sorted(v[0]))}"
        if refl != v[1]:
            return f"зворотність: визначення {'з -ся' if refl else 'без -ся'}, «{clean(lemma)}» {'з -ся' if v[1] else 'без -ся'}"
        return None
    n = noun_numbers(lemma)
    if n is None or len(head[1]) != 1:
        return None
    if not (head[1] & n):
        return f"число: визначення {'/'.join(head[1])}, «{clean(lemma)}» {'/'.join(sorted(n))}"
    return None


def text_class(text, expression=False):
    """A coarse grammatical class of a Definition or an expression."""
    ws = [w for _, _, w in tokens(clean(text))]
    if not ws:
        return None
    if expression:
        return "verb" if any(any(p["pos"] in ("VERB", "INFN") for p in parses(w)) and all(p["pos"] in ("VERB", "INFN") for p in parses(w)) for w in ws) else "other"
    if SAME_AS.match(clean(text)):
        return None
    w = ws[0]
    ps = parses(w)
    if verb_shape(w):
        return "verb"
    if ps and all(p["pos"] == "ADVB" for p in ps):
        return "adv"
    if ps and all(p["pos"] == "NOUN" for p in ps):
        return "noun"
    return None


def definition_shape_round(r, definition, lemma_texts, right_index):
    """A pick whose prompt is a Definition: options whose shape the Definition rules out."""
    head = definition_head(definition)
    right = clean(lemma_texts[right_index])
    clash_right = shape_clash(head, right)
    if clash_right:
        issue(r, "визначення-не-у-формі-леми", f"«{right}»: {clash_right}", "note")
        return
    for i, t in enumerate(lemma_texts):
        if i == right_index:
            continue
        c = shape_clash(head, clean(t))
        if c:
            issue(r, "форма-визначення-видає", f"«{clean(t)}» — {c}", "giveaway")


issues = []
distractor_use = collections.defaultdict(collections.Counter)
round_counts = collections.Counter()
checked = collections.Counter()


def issue(r, check, detail, severity="broken"):
    issues.append(
        {
            "mode": r["mode"],
            "answerId": r["answerId"],
            "kind": r["answerKind"],
            "check": check,
            "severity": severity,
            "detail": detail,
            "prompt": r["content"].get("prompt", ""),
            "options": [o["text"] for o in r["content"].get("options", [])] or None,
            "right": (r["content"]["options"][r["content"]["correct"]]["text"] if r["content"]["form"] == "pick" else None),
            "round": r["round"],
            "count": r["count"],
            "ranges": r["ranges"],
        }
    )


def check_pick_common(r):
    c = r["content"]
    texts = [norm(o["text"]) for o in c["options"]]
    if len(set(texts)) < len(texts):
        issue(r, "дубль-варіант", "два однакові варіанти")
    right = texts[c["correct"]]
    for i, t in enumerate(texts):
        if i != c["correct"] and len(t) >= 4 and len(t) < 30 and lev(t, right) <= 1:
            issue(r, "майже-однакові", f"«{t}» ≈ «{right}»")
    for i, o in enumerate(c["options"]):
        if i != c["correct"]:
            distractor_use[r["mode"]][clean(o["text"])] += r["count"]


def correction_round(r, sentences):
    """correction / anglicism / survival Correction Rounds."""
    c = r["content"]
    corr = entries[r["answerId"]]
    sent = corr["examplePair"]["nonStandard"]
    standard = strip_marks(corr["examplePair"]["standard"])
    hl = c.get("highlight")
    if hl is None:
        issue(r, "немає-підсвітки", f"«{corr['nonStandardForm']}» не знайдено в реченні")
        return
    right_text = c["options"][c["correct"]]["text"]
    original = sent[hl["start"] : hl["end"]]
    if sentences:
        right_word = corr["standardEquivalents"][0] if False else None
        # the right sentence must be the editor's
        if norm(right_text) != norm(standard):
            issue(r, "праве-речення-≠-редакторського", f"гра: «{right_text}» | редактор: «{standard}»")
        right_form = clean(right_text)[c["options"][c["correct"]]["highlight"]["start"] : c["options"][c["correct"]]["highlight"]["end"]]
        ref_form = None
        # the editor's standard form(s)
        marked = re.findall(r"\*\*(.+?)\*\*", corr["examplePair"]["standard"])
        ref_form = " ".join(marked) if marked else right_form
        bad_right = slot_problems(sent, hl["start"], hl["end"], right_form, ref_form, original)
        for i, o in enumerate(c["options"]):
            ohl = o["highlight"]
            form = o["text"][ohl["start"] : ohl["end"]]
            probs = slot_problems(sent, hl["start"], hl["end"], form, ref_form, original)
            if i == c["correct"]:
                if probs:
                    issue(r, "праве-речення-неграматичне", f"«{o['text']}»: {'; '.join(probs)}")
            elif probs:
                issue(r, "дистрактор-видає-граматикою", f"«{o['text']}»: {'; '.join(probs)}", "giveaway")
    else:
        # options shown alone: would each stand in the sentence where the standard form would?
        marked = re.findall(r"\*\*(.+?)\*\*", corr["examplePair"]["standard"])
        ref_form = " ".join(marked) if marked else right_text
        if norm(right_text) != norm(ref_form) and norm(right_text) != norm(corr["standardEquivalents"][0]):
            issue(r, "правий-варіант-≠-редакторського", f"гра: «{right_text}» | редактор: «{ref_form}»")
        spliced = sent[: hl["start"]] + ref_form + sent[hl["end"] :]
        if corr["correctionType"] != "wrongStress" and norm(spliced) != norm(standard):
            issue(
                r,
                "форма-не-пасує-реченню",
                f"підстановка «{ref_form}» дає «{spliced}», а редактор: «{standard}»",
                "note",
            )
        for i, o in enumerate(c["options"]):
            if i == c["correct"]:
                continue
            probs = slot_problems(sent, hl["start"], hl["end"], o["text"], ref_form, original)
            if probs:
                issue(r, "дистрактор-видає-граматикою", f"«{o['text']}»: {'; '.join(probs)}", "giveaway")


def guess_word_round(r):
    c = r["content"]
    e = entries[r["answerId"]]
    kind = e["kind"]
    if kind == "word":
        if c["form"] == "typed":
            l = leaks(c["prompt"], e["lemma"])
            if l:
                issue(r, "визначення-підказує", f"«{l}» у визначенні слова «{e['lemma']}»", "giveaway")
            sc = shape_clash(definition_head(c["prompt"]), e["lemma"])
            if sc:
                issue(r, "визначення-не-у-формі-леми", f"«{e['lemma']}»: {sc}", "note")
            return
        right = clean(c["options"][c["correct"]]["text"])
        gap = c.get("gap")
        if gap:
            for i, o in enumerate(c["options"]):
                if i == c["correct"]:
                    continue
                probs = slot_problems(c["prompt"], gap["start"], gap["end"], o["text"], right, right, gap=True)
                if probs:
                    issue(r, "дистрактор-видає-граматикою", f"«{clean(o['text'])}»: {'; '.join(probs)}", "giveaway")
            l = leaks(c["prompt"][: gap["start"]] + c["prompt"][gap["end"] :], e["lemma"])
            if l:
                issue(r, "речення-підказує", f"у реченні є «{l}» (корінь «{e['lemma']}»)", "giveaway")
        else:
            l = leaks(c["prompt"], e["lemma"])
            if l:
                issue(r, "визначення-підказує", f"«{l}» у визначенні слова «{e['lemma']}»", "giveaway")
            definition_shape_round(r, c["prompt"], [o["text"] for o in c["options"]], c["correct"])
        pos = e["partOfSpeech"]
        for i, o in enumerate(c["options"]):
            if i == c["correct"]:
                continue
            ws = lemma_index.get(clean(o["text"]).lower(), [])
            if ws and all(w["partOfSpeech"] != pos for w in ws):
                issue(r, "інша-частина-мови", f"«{clean(o['text'])}» ({ws[0]['partOfSpeech']}) при «{right}» ({pos})", "giveaway")
            elif ws and gap and pos == "noun" and e.get("gender") and all(w.get("gender") and w.get("gender") != e.get("gender") for w in ws):
                pass  # covered by the slot check when the sentence shows the gender
    elif kind == "idiom":
        for _, _, w in tokens(e["expression"]):
            l = leaks(c["prompt"], w) if len(w) >= 6 else None
            if l:
                issue(r, "визначення-підказує", f"«{l}» у визначенні звороту «{e['expression']}»", "giveaway")
                break
        rc = text_class(c["options"][c["correct"]]["text"], expression=True)
        for i, o in enumerate(c["options"]):
            if i != c["correct"] and text_class(o["text"], expression=True) != rc:
                issue(r, "форма-звороту-видає", f"«{o['text']}» ({text_class(o['text'], True)}) при «{e['expression']}» ({rc})", "giveaway")
    elif kind == "synonymRow":
        dom = clean(c["prompt"])
        right = clean(c["options"][c["correct"]]["text"])
        dom_pos = {p["pos"] for p in parses(dom) if p["known"]} or {p["pos"] for p in parses(dom)}
        for i, o in enumerate(c["options"]):
            t = clean(o["text"])
            if i == c["correct"]:
                continue
            o_pos = {p["pos"] for p in parses(t) if p["known"]} or {p["pos"] for p in parses(t)}
            r_pos = {p["pos"] for p in parses(right)}
            if dom_pos and o_pos and not (dom_pos & o_pos) and (r_pos & dom_pos):
                issue(r, "інша-частина-мови", f"«{t}» ({'/'.join(map(str, o_pos))}) при домінанті «{dom}» ({'/'.join(map(str, dom_pos))})", "giveaway")
            # a Distractor the dictionary calls a synonym of the dominant
            for w in lemma_index.get(dom.lower(), []):
                if t.lower() in (s.lower() for s in w.get("synonyms", [])):
                    issue(r, "другий-правильний", f"«{t}» — синонім «{dom}» у словнику (Слово {w['id']})")
            for w in lemma_index.get(t.lower(), []):
                if dom.lower() in (s.lower() for s in w.get("synonyms", [])):
                    issue(r, "другий-правильний", f"у Слова «{t}» ({w['id']}) «{dom}» серед синонімів")
            if lev(t.lower(), right.lower()) <= 1:
                issue(r, "майже-однакові", f"«{t}» ≈ «{right}»")
    elif kind == "tip":
        q = e["gameQuestion"]
        if q["rightAnswer"] in q["wrongAnswers"]:
            issue(r, "дубль-варіант", "правильна відповідь серед хибних")


def stress_round(r):
    c = r["content"]
    e = entries[r["answerId"]]
    if len(c["stressed"]) > 1:
        issue(r, "два-наголоси", f"«{c['sheet']['answer']['text']}»: правильні обидва тапи", "note")
    if e["kind"] == "word":
        lemma = e["lemma"]
        bad = [i for i in e["stress"] if i >= len(lemma) or lemma[i].lower() not in VOWELS]
        if bad:
            issue(r, "наголос-не-на-голосному", f"«{lemma}» stress={e['stress']}")


def chips_round(r):
    c = r["content"]
    e = entries[r["answerId"]]
    if c["chipKind"] == "word":
        if len(set(norm(w) for w in c["expected"])) < len(c["expected"]):
            issue(r, "однакові-фішки", f"{c['expected']}", "note")
        for w in c["expected"]:
            if re.search(r"[^\wʼ'’-]", w):
                issue(r, "розділовий-знак-у-фішці", f"«{w}» у «{e['expression']}»")
        for w in c["expected"]:
            l = leaks(c["prompt"], w) if len(w) >= 6 else None
            if l:
                issue(r, "визначення-підказує", f"«{l}» у визначенні звороту «{e['expression']}»", "giveaway")
                break
    else:
        l = leaks(c["prompt"], e["lemma"])
        if l:
            issue(r, "визначення-підказує", f"«{l}» у визначенні слова «{e['lemma']}»", "giveaway")
        sc = shape_clash(definition_head(c["prompt"]), e["lemma"])
        if sc:
            issue(r, "визначення-не-у-формі-леми", f"«{e['lemma']}»: {sc}", "note")


def typed_round(r):
    c = r["content"]
    e = entries[r["answerId"]]
    if r["mode"] == "by-letters":
        l = leaks(c["prompt"], e["lemma"])
        if l:
            issue(r, "визначення-підказує", f"«{l}» у визначенні слова «{e['lemma']}»", "giveaway")
        sc = shape_clash(definition_head(c["prompt"]), e["lemma"])
        if sc:
            issue(r, "визначення-не-у-формі-леми", f"«{e['lemma']}»: {sc}", "note")
        return
    # type-word: a Correction
    if c.get("highlight") is None:
        issue(r, "немає-підсвітки", f"«{e['nonStandardForm']}» не знайдено в «{c['prompt']}»")
    marked = re.findall(r"\*\*(.+?)\*\*", e["examplePair"]["standard"])
    if marked and norm(" ".join(marked)) != norm(c["expected"]):
        issue(r, "очікувана-≠-редакторської", f"гра чекає «{c['expected']}», редактор: «{' '.join(marked)}»")
    hl = c.get("highlight")
    if hl:
        spliced = c["prompt"][: hl["start"]] + c["expected"] + c["prompt"][hl["end"] :]
        if norm(spliced) != norm(strip_marks(e["examplePair"]["standard"])):
            issue(r, "форма-не-пасує-реченню", f"«{spliced}» ≠ редактор «{strip_marks(e['examplePair']['standard'])}»", "note")


def pairs_round(r):
    c = r["content"]
    words = [p["word"] for p in c["pairs"]]
    if len(set(norm(w) for w in words)) < len(words):
        issue(r, "дубль-варіант", f"{words}")
    for p in c["pairs"]:
        for q in c["pairs"]:
            l = leaks(q["definition"], p["word"])
            if l:
                own = p is q
                issue(r, "визначення-підказує" if own else "чуже-визначення-з-коренем", f"«{l}» у визначенні «{clean(q['word'])}» ↔ «{clean(p['word'])}»", "giveaway")
        sc = shape_clash(definition_head(p["definition"]), p["word"])
        if sc:
            issue(r, "визначення-не-у-формі-леми", f"«{clean(p['word'])}»: {sc}", "note")


def origin_round(r):
    c = r["content"]
    right = c["options"][c["correct"]]["text"]
    st = stem(right)
    if st and st[:5] in c["definition"].lower():
        issue(r, "визначення-підказує", f"мова «{right}» названа у визначенні", "giveaway")


def idiom_meaning_round(r):
    c = r["content"]
    e = entries[r["answerId"]]
    right = c["options"][c["correct"]]["text"]
    for _, _, w in tokens(e["expression"]):
        l = leaks(right, w) if len(w) >= 6 else None
        if l:
            issue(r, "визначення-підказує", f"«{l}» у правильному тлумаченні «{e['expression']}»", "giveaway")
            break
    rc = text_class(right)
    for i, o in enumerate(c["options"]):
        oc = text_class(o["text"])
        if i != c["correct"] and rc and oc and oc != rc:
            issue(r, "форма-тлумачення-видає", f"«{o['text'][:60]}» ({oc}) при правильному ({rc}) «{right[:60]}»", "giveaway")


rounds_by_mode = collections.Counter()
for line in open(f"{OUT}/rounds.jsonl", encoding="utf-8"):
    r = json.loads(line)
    rounds_by_mode[r["mode"]] += r["count"]
    round_counts[(r["mode"], "distinct")] += 1
    c = r["content"]
    if c["form"] == "pick":
        check_pick_common(r)
    m = r["mode"]
    kind = r["answerKind"]
    if m in ("correction", "survival") and kind == "correction":
        correction_round(r, sentences=False)
    elif m == "anglicism":
        correction_round(r, sentences=True)
    elif m in ("guess-word", "timed", "survival"):
        guess_word_round(r)
    elif m == "stress":
        stress_round(r)
    elif m in ("anagram", "build-idiom"):
        chips_round(r)
    elif m in ("by-letters", "type-word"):
        typed_round(r)
    elif m == "pairs":
        pairs_round(r)
    elif m == "origin":
        origin_round(r)
    elif m == "idiom-meaning":
        idiom_meaning_round(r)

with open(f"{OUT}/issues.jsonl", "w", encoding="utf-8") as f:
    for i in issues:
        f.write(json.dumps(i, ensure_ascii=False) + "\n")
json.dump(
    {
        "rounds": rounds_by_mode,
        "distinct": {m: n for (m, _), n in round_counts.items()},
        "topDistractors": {m: c.most_common(15) for m, c in distractor_use.items()},
    },
    open(f"{OUT}/check-summary.json", "w", encoding="utf-8"),
    ensure_ascii=False,
)
summary = collections.Counter((i["mode"], i["check"]) for i in issues)
for (m, ch), n in sorted(summary.items()):
    print(f"{m:15} {ch:35} {n}")
