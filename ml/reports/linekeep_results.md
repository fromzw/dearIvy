# Line filter results

Leave-one-subject-out over 13 subjects (680 test lines: 420 content, 260 filler). Threshold 0.85.

| | accuracy | filler precision | filler recall | content lines dropped |
|---|---|---|---|---|
| Rules only (before) | 0.724 | 1.000 | 0.277 | 0.000 |
| Line filter model | 0.974 | 0.980 | 0.950 | 0.012 |

The filler in each test fold is new random fills of the same templates the model trained on, so the
filler recall above is optimistic for kinds of filler the templates don't cover. Content is tested on
a subject the model never saw.

Mistakes:

- kept: WORKED EXAMPLE
- kept: Instructor only
- dropped: Cardinality: one-to-one, one-to-many, many-to-many
- kept: Lecturer's notes
- kept: Overview
- kept: cont.
- kept: Confidential
- kept: Discussion
- kept: UTAR Faculty of Applied Sciences
- kept: Ice breaker
- dropped: Ohm's law: V = IR
- dropped: E = mc^2
- dropped: v^2 = u^2 + 2as
- dropped: KE = 1/2 mv^2
- kept: Prepared by Dr Tan Wei Ming
- kept: Discuss with the person next to you
- kept: continued
- kept: Topics covered

## Check set

The final model on `linekeep/unseen.py`, lines written separately and never trained on: it drops 28 of 40 filler lines and 0 of 40 content lines.

Missed filler:

- Discussion time!
- Try this yourself
- Academic session 202609
- Do not distribute
- Reproduced with permission
- Scan me
- PART TWO
- p. 118
- What's inside
- Roadmap for this session
- Plan for today
- Intended learning outcomes

Content dropped:

