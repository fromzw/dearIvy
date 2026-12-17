"""Features of one line, as strings hashed into a fixed number of slots. frontend/src/lib/lineModel.ts
computes exactly the same features, so the weights trained here can be used in the app."""
from __future__ import annotations

import re

DIM = 1 << 14
STOP_WORDS = {"the", "a", "an", "is", "are", "was", "were", "of", "to", "in", "and", "or", "for", "by", "on", "with", "that", "it",
              "as", "be", "from", "its", "this", "each", "than", "into", "between", "not", "only", "can", "when", "which", "has", "have"}
TITLES = {"dr", "prof", "mr", "ms", "mrs", "assoc", "puan", "encik"}
QUESTION_WORDS = {"can", "is", "does", "do", "will", "how", "what", "who", "why", "where", "when", "should", "could", "would", "which"}


def fnv1a(s: str) -> int:
    h = 0x811C9DC5
    for byte in s.encode("utf-8"):
        h ^= byte
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def tokens(line: str) -> list[str]:
    return [re.sub(r"\d", "0", t) for t in re.findall(r"[a-z0-9]+", line.lower())]


# Every kind of space Python or JavaScript counts as whitespace (Python's \s also has \x1c-\x1f and \x85,
# JavaScript's also has \ufeff), so both sides split and trim a line the same way.
SPACE = re.compile(r"[\s\ufeff]+")


def features(line: str) -> list[str]:
    line = SPACE.sub(" ", line).strip()
    toks = tokens(line)
    words = line.split()
    letters = [c for c in line if c.isalpha()]
    upper = sum(c.isupper() for c in letters) / len(letters) if letters else 0.0
    # Plain digits only, as \p{Nd} in the app: superscripts (x²) and circled numbers (①) don't count.
    digits = sum(c.isdecimal() for c in line) / len(line) if line else 0.0
    last = line[-1] if line else ""
    f = [f"w:{t}" for t in toks]
    f += [f"b:{a}_{b}" for a, b in zip(toks, toks[1:])]
    # The start and end of each longer word, so new forms of a word ("distribute", "distribution") share weight.
    # Only two per word, so one word can't outweigh the rest of the line, and only in lines of three or more
    # words: on a one- or two-word line they made new terms ("Containment") look like labels ("Contents").
    for t in (toks if len(words) >= 3 else []):
        if len(t) >= 5:
            f += [f"c:^{t[:3]}", f"c:{t[-3:]}$"]
    f.append(f"stop:{min(sum(t in STOP_WORDS for t in toks), 3)}")
    f.append(f"n:{min(len(words), 12)}")
    ellipsis = line.endswith("…") or line.endswith("...")
    f.append("end:" + ("…" if ellipsis else "?" if last == "?" else "!" if last == "!" else "." if last == "." else ":" if last == ":" else "a" if last.isalnum() else "o"))
    f.append(f"cap:{min(int(upper * 4), 3)}")
    f.append(f"dig:{min(int(digits * 8), 3)}")
    if toks:
        f.append(f"first:{toks[0]}")
    if re.search(r"https?://|www\.", line, re.I):
        f.append("url")
    if "@" in line:
        f.append("at")
    if words and all(w[:1].isupper() or not w[:1].isalpha() for w in words):
        f.append("title")
    # A numbered heading in title case ("4. Shopping Cart"), as opposed to a numbered point or step.
    # Small words ("the", "and") may stay lower case; every longer word is capitalised.
    if re.match(r"^\d{1,2}\.\s", line, re.A) and len(words) <= 8 and \
            all(w[:1].isupper() for w in words[1:] if len(w) > 3 and w[:1].isalpha()):
        f.append("numtitle")
    if len(words) <= 3:
        f.append("short")
    if ":" in line:
        f.append("colon")
    if re.search(r"\s[/|]\s", line):
        f.append("sep")
    # A capitalised label of one to three words followed by a question ("Operation Can I use it?").
    ws = [w for w in words if w not in ("-", "–")]
    if last == "?":
        for k in (1, 2, 3):
            if len(ws) > k + 1 and all(w[:1].isupper() for w in ws[:k]) and ws[k][:1].isupper() \
                    and ws[k].strip(":–-").lower() in QUESTION_WORDS:
                f.append("label_q")
                break
    if any(t in TITLES for t in toks[:2]):
        f.append("person")
    if re.match(r"^(p|pg|pp|page|pages|slide|slides)\.?\s*\d", line, re.I | re.A) or re.search(r"\b(p|pg|pp)\.\s*\d+$", line, re.I | re.A):
        f.append("pageref")
    if toks and toks[0] in QUESTION_WORDS:
        f.append("starts_q")
    return f


def hashed(line: str) -> list[int]:
    return sorted({fnv1a(x) % DIM for x in features(line)})
