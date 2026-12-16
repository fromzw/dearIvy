"""Filler: lines that end up in text pulled out of notes but aren't there to be learned. Built from templates
with random codes, numbers, names and links, so the model learns the kinds of filler rather than the exact lines."""
from __future__ import annotations

import random

CODES = ["BMSE2103", "CS2002", "BACS1013", "EC1101", "PSY201", "ACC3104", "MKT2203", "BIO1110", "PHY1001", "STAT2201", "SE3001", "DB2203"]
NAMES = ["Dr Tan Wei Ming", "Prof. Lim", "Ms Aisyah Rahman", "Mr Kumar", "Dr Sarah Chen", "Assoc. Prof. Wong"]
SITES = ["https://www.geeksforgeeks.org/{}", "http://example.edu/notes/{}", "www.tutorialspoint.com/{}", "https://youtu.be/{}", "https://doi.org/10.1000/{}", "https://en.wikipedia.org/wiki/{}"]
SLUGS = ["quality", "paging", "tcp-handshake", "normal-forms", "a1b2c3", "x7Yk2", "chapter-9", "supply_demand"]
LABELS = ["Operation", "Revision", "Transition", "Correctness", "Reliability", "Efficiency", "Integrity", "Usability", "Maintainability", "Flexibility", "Testability", "Portability", "Reusability", "Interoperability", "Security", "Speed", "Cost", "Scope"]
AIDS = ["Can I use it?", "Can I change it?", "Can I move it?", "Does it do what I want?", "Does it work every time?", "Will it run on my hardware?", "Is it secure?", "Can I fix it?", "Can I test it?", "Can I reuse it?", "Can it talk to other systems?", "Is it easy to learn?", "How fast is it?", "What does it cost?"]
LAYOUT = ["WORKED EXAMPLE", "WORKED CASE", "Step or input Interpretation Result or implication", "Input Process Output", "Example", "Example:", "Note:", "Notes", "Activity {n}", "Exercise {n}", "Figure {n}.{m}", "Table {n}.{m}", "Fig. {n}", "Source: Author's own", "(continued)", "Continued on next page", "See next slide", "Refer to the textbook, p. {p}", "Answer", "Answer:", "Solution", "Key", "Summary table", "Column A Column B", "Term Meaning Example", "Factor Question Example"]
FURNITURE = ["{p}", "Page {p}", "Page {p} of {q}", "Slide {p}", "- {p} -", "{p} / {q}", "Thank you", "Thank you!", "Any questions?", "Questions?", "Q&A", "End of chapter", "End of Chapter {n}", "The end", "Click to add text", "Click to edit Master title style", "Insert your text here", "© {y} Pearson Education, Inc.", "Copyright {y} McGraw-Hill", "All rights reserved", "Scan the QR code to join the quiz", "Open Kahoot and enter the PIN", "Download the slides from the LMS", "Reading: Pressman Chapter {n}", "Week {n}", "Lecture {n}", "Prepared by {name}", "Email: {email}", "{email}", "Updated {d}/{n}/{y}", "Version {n}.{m}", "Last revised {y}"]
LINKS = ["{site}", "Source: {site}", "Available at: {site}", "Retrieved from {site}", "Watch: {site}", "Read more: {site}", "Link: {site}", "[{n}] {site}", "({site})"]


def _fill(t: str, r: random.Random) -> str:
    site = r.choice(SITES).format(r.choice(SLUGS))
    email = f"{r.choice(['tan', 'lim', 'aisyah', 'kumar', 'chen'])}@{r.choice(['uni.edu.my', 'tarc.edu.my', 'student.edu'])}"
    return t.format(n=r.randint(1, 12), m=r.randint(1, 9), p=r.randint(1, 60), q=r.randint(60, 90), y=r.choice([2023, 2024, 2025, 2026]),
                    s=r.randint(1, 3), code=r.choice(CODES), name=r.choice(NAMES), email=email, site=site, d=r.randint(1, 28))


def filler(count: int, seed: int = 7) -> list[tuple[str, str]]:
    """(kind, line) pairs: memory-aid questions, layout labels, page furniture and links."""
    r = random.Random(seed)
    out: list[tuple[str, str]] = []
    for _ in range(count):
        kind = r.choices(["aid", "layout", "furniture", "link"], weights=[3, 3, 4, 2])[0]
        if kind == "aid":
            sep = r.choice([" ", ": ", " - ", " – "])
            line = f"{r.choice(LABELS)}{sep}{r.choice(AIDS)}"
        elif kind == "layout":
            line = _fill(r.choice(LAYOUT), r)
        elif kind == "furniture":
            line = _fill(r.choice(FURNITURE), r)
        else:
            line = _fill(r.choice(LINKS), r)
        out.append((kind, line))
    return out
