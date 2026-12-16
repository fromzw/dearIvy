# Line filter results

Leave-one-subject-out over 13 subjects (515 test lines: 255 content, 260 filler). Threshold 0.8.

| | accuracy | filler precision | filler recall | content lines dropped |
|---|---|---|---|---|
| Rules only (before) | 0.759 | 1.000 | 0.523 | 0.000 |
| Line filter model | 0.977 | 0.988 | 0.965 | 0.012 |

The filler in each test fold is new random fills of the same templates the model trained on, so the
filler recall above is optimistic for kinds of filler the templates don't cover. Content is tested on
a subject the model never saw.

Mistakes:

- kept: (continued)
- kept: aisyah@tarc.edu.my
- kept: Answer
- dropped: SYN, SYN-ACK, ACK
- kept: Q&A
- kept: Summary table
- kept: kumar@student.edu
- kept: Input Process Output
- dropped: Why does LRU usually beat FIFO?
- dropped: What causes inflation?
- kept: Prepared by Ms Aisyah Rahman
- kept: Continued on next page
