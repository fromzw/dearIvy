# Line filter results

Leave-one-subject-out over 21 subjects (1081 test lines: 661 content, 420 filler). Threshold 0.85.

| | accuracy | filler precision | filler recall | content lines dropped |
|---|---|---|---|---|
| Rules only (before) | 0.689 | 1.000 | 0.200 | 0.000 |
| Line filter model | 0.985 | 0.986 | 0.976 | 0.009 |

The filler in each test fold is new random fills of the same templates the model trained on, so the
filler recall above is optimistic for kinds of filler the templates don't cover. Content is tested on
a subject the model never saw.

Mistakes:

- dropped: G1, S, G2, M
- kept: Icons by Freepik
- kept: Confidential
- kept: Confidential
- dropped: 1914 to 1918
- dropped: Remoteness of damage
- kept: Let's get started
- dropped: Ohm's law: V = IR
- dropped: E = mc^2
- kept: ...
- dropped: i++
- kept: Course outline
- kept: Next lecture: Software Quality Assurance
- kept: Coming up: Software Quality Assurance
- kept: cont.
- kept: bit.ly/qz9iN

## Check set

The final model on `linekeep/unseen.py`, lines written separately and never trained on: it drops 36 of 40 filler lines and 0 of 40 content lines.

Missed filler:

- Academic session 202609
- Ref: Laudon & Laudon, Ch. 5
- p. 118
- What's inside

Content dropped:


## Held-out set

On `linekeep/holdout.py`, written before tuning and only used to score the final model: it drops 59 of 70 filler lines and 0 of 50 content lines.
