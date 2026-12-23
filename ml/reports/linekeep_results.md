# Line filter results

Leave-one-subject-out over 24 subjects (1470 test lines: 990 content, 480 filler). Threshold 0.85.

| | accuracy | filler precision | filler recall | content lines dropped |
|---|---|---|---|---|
| Rules only (before) | 0.733 | 1.000 | 0.181 | 0.000 |
| Line filter model | 0.965 | 0.930 | 0.967 | 0.035 |

The filler in each test fold is new random fills of the same templates the model trained on, so the
filler recall above is optimistic for kinds of filler the templates don't cover. Content is tested on
a subject the model never saw.

Mistakes:

- kept: Agenda
- kept: * * *
- dropped: 3. GROUP BY forms the groups
- dropped: One-to-One
- kept: Go to menti.com and use code 120 2068
- dropped: 1914 to 1918
- kept: Photo: Google Images
- kept: 8. Profile Page
- dropped: <Label Text="Welcome" FontSize="24" />
- dropped: <Image Source="logo.png" HeightRequest="120" />
- dropped: <Button Text="Next" Clicked="OnNextClicked" />
- dropped: await image.FadeTo(0, 250);
- dropped: Add the logo
- dropped: Padding 10. Spacing 6
- dropped: Subnet: 192.168.1.0/24
- dropped: Client-Server
- kept: * * *
- dropped: Ohm's law: V = IR
- dropped: E = mc^2
- kept: Credit: Freepik
- kept: * * *
- dropped: i++
- dropped: int total = 0;
- dropped: return total;
- dropped: }
- dropped: print(f"Total: {total}")
- dropped: Comment out this block
- dropped: For each item:
- dropped: End-of-file
- kept: Resources
- kept: Resources
- dropped: The CIA triad:
- dropped: Back-end
- kept: Confidential
- kept: * * *
- dropped: Path: 1-2-4-6 (skips the loop)
- dropped: 3.     sum := sum + n mod 10
- dropped: 4.     n := n div 10
- dropped: Path A: 1-2-3-4-2-6
- dropped: Path B: 1-2-6
- kept: Section 3.9
- kept: PSY201 Statistics
- kept: Appendix A
- dropped: /{controller=Home}/{action=Index}
- dropped: builder.Services.AddDbContext<AppDb>();
- dropped: <input type="email" name="email" required>
- dropped: </form>
- dropped: Access the related course
- dropped: Timeout 30. Retries 3
- dropped: Port 5000. Protocol HTTPS
- kept: Appendix B

## Check set

The final model on `linekeep/unseen.py`, lines written separately and never trained on: it drops 31 of 40 filler lines and 0 of 40 content lines.

Missed filler:

- Try this yourself
- Reproduced with permission
- Scan me
- Submit via the portal by Friday
- Ref: Laudon & Laudon, Ch. 5
- Introduction to Programming | 12
- PART TWO
- p. 118
- What's inside

Content dropped:


## Held-out set

On `linekeep/holdout.py`, written before tuning and only used to score the final model: it drops 49 of 70 filler lines and 0 of 50 content lines.
