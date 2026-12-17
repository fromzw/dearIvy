"""Filler: lines that end up in text pulled out of notes but aren't there to be learned. Built from templates
with random codes, numbers, names and links, so the model learns the kinds of filler rather than the exact lines."""
from __future__ import annotations

import random

CODES = ["BMSE2103", "CS2002", "BACS1013", "EC1101", "PSY201", "ACC3104", "MKT2203", "BIO1110", "PHY1001", "STAT2201", "SE3001", "DB2203"]
NAMES = ["Dr Tan Wei Ming", "Prof. Lim", "Ms Aisyah Rahman", "Mr Kumar", "Dr Sarah Chen", "Assoc. Prof. Wong", "Dr. Siti Nurhaliza Ahmad",
         "Mr. Lee Chong Wei", "Puan Rohana", "Encik Hafiz", "Dr Priya Menon", "Prof. Dr. Ahmad Zaki", "Ms. Goh Mei Ling", "Dr James O'Brien"]
SITES = ["https://www.geeksforgeeks.org/{}", "http://example.edu/notes/{}", "www.tutorialspoint.com/{}", "https://youtu.be/{}", "https://doi.org/10.1000/{}", "https://en.wikipedia.org/wiki/{}"]
SLUGS = ["quality", "paging", "tcp-handshake", "normal-forms", "a1b2c3", "x7Yk2", "chapter-9", "supply_demand"]
LABELS = ["Operation", "Revision", "Transition", "Correctness", "Reliability", "Efficiency", "Integrity", "Usability", "Maintainability", "Flexibility", "Testability", "Portability", "Reusability", "Interoperability", "Security", "Speed", "Cost", "Scope"]
AIDS = ["Can I use it?", "Can I change it?", "Can I move it?", "Does it do what I want?", "Does it work every time?", "Will it run on my hardware?", "Is it secure?", "Can I fix it?", "Can I test it?", "Can I reuse it?", "Can it talk to other systems?", "Is it easy to learn?", "How fast is it?", "What does it cost?"]
LAYOUT = ["WORKED EXAMPLE", "WORKED CASE", "Step or input Interpretation Result or implication", "Input Process Output", "Example", "Example:", "Note:", "Notes", "Activity {n}", "Exercise {n}", "Figure {n}.{m}", "Table {n}.{m}", "Fig. {n}", "Source: Author's own", "(continued)", "Continued on next page", "See next slide", "Refer to the textbook, p. {p}", "Answer", "Answer:", "Solution", "Key", "Summary table", "Column A Column B", "Term Meaning Example", "Factor Question Example",
          "NOTE:", "RESULT:", "Result:", "OUTPUT:", "Output :", "Input:", "Basic idea:", "Continued:", "Continue.", "Example {n}:", "Sample output:", "Expected output:"]
FURNITURE = ["{p}", "Page {p}", "Page {p} of {q}", "Slide {p}", "- {p} -", "{p} / {q}", "Thank you", "Thank you!", "Any questions?", "Questions?", "Q&A", "End of chapter", "End of Chapter {n}", "The end", "Click to add text", "Click to edit Master title style", "Insert your text here", "© {y} Pearson Education, Inc.", "Copyright {y} McGraw-Hill", "All rights reserved", "Scan the QR code to join the quiz", "Open Kahoot and enter the PIN", "Download the slides from the LMS", "Reading: Pressman Chapter {n}", "Week {n}", "Lecture {n}", "Prepared by {name}", "Email: {email}", "{email}", "Updated {d}/{n}/{y}", "Version {n}.{m}", "Last revised {y}"]
# Course admin, classroom prompts, headers and credits: lines about running the class, not the subject.
ADMIN = ["Office hours: {day} {h}-{h2}pm", "Consultation: by appointment", "Consultation hours: {day} {h}-{h2}pm, Room {n}-{p}", "Room {n}-{p}, Block {blk}",
         "Lecturer: {name}", "Tutor: {name}", "Contact: {email}", "WhatsApp the class rep for changes", "Message me on Microsoft Teams",
         "Assignment {n} due Week {p}", "Quiz {n} on {day}", "Midterm test in Week {n}", "Submit through the LMS by {day}", "Submission deadline: {day} 11:59pm",
         "Reminder: no class next week", "Tutorial {n}", "Lab {n}", "Lab sheet {n}", "Practical {n}", "Bring your laptop to the lab",
         "Watch the recorded lecture before class", "Read chapter {n} before the tutorial", "Optional reading", "Homework: questions {n} to {p}"]
CLASSROOM = ["Break time", "{n} minute break", "Let's take a short break", "Discuss with the person next to you", "Discussion", "Group activity",
             "Class activity", "Try it now!", "Your turn", "Over to you", "Pause and think", "Stop the video and try", "Quick quiz!",
             "Recap", "Quick recap", "Recap of last lecture", "Warm-up", "Ice breaker", "Let's begin", "Let's get started", "Any comments?",
             "Lecturer's notes", "Teaching notes", "Speaker notes", "Instructor only", "Hands up if you know this"]
HEADER = ["Faculty of {fac}", "School of {fac}", "Department of {fac}", "{uni}", "{uni} Faculty of {fac}", "{code} {course}", "{code}: {course}",
          "{course} | {p}", "{p} | {course}", "{course} | Chapter {n} | {p}", "Chapter {n}", "CHAPTER {n}", "Topic {n}", "Unit {n}", "Lecture {n} (continued)",
          "cont.", "contd", "continued", "Semester {s}, {y}/{y2}", "Trimester {s} {y}", "Session {y}0{s}", "Year {s}, Semester {s}"]
RIGHTS = ["For students of this course only", "For educational use only", "Internal use only", "Not for sale", "Do not copy",
          "Do not upload these slides", "Licensed under CC BY {n}.0", "Creative Commons licence", "Some rights reserved",
          "Reprinted with permission", "Courtesy of {author}", "Slides from the publisher", "Based on the publisher's slides", "Confidential", "Not to be distributed", "Do not share outside the class", "Used with permission",
          "Adapted from {author} ({y})", "Based on {author}, Chapter {n}", "Source: {author} ({y})", "Image: {stock}", "Image source: {stock}",
          "Photo: {stock}", "Picture credit: {stock}", "Icons by {stock}", "Diagram by the author", "Credit: {stock}"]
SCAFFOLD = ["Contents", "Index", "Glossary", "Appendix", "Bibliography", "Resources", "Useful links", "Course outline",
            "Session plan", "Lesson plan", "Topics", "Aims", "Goals for this week", "What you will learn", "Learning goals", "Table of contents", "Outline", "Lecture outline", "Agenda", "Today's agenda", "Learning outcomes", "Learning objectives",
            "Objectives", "By the end of this lecture you should be able to:", "At the end of this topic, students should be able to:",
            "Overview", "Topics covered", "What we will cover", "In this chapter", "Summary", "Key points", "Takeaways", "References", "Further reading"]
SHORT = ["bit.ly/{tok}", "tinyurl.com/{tok}", "goo.gl/{tok}", "forms.gle/{tok}", "menti.com", "Go to menti.com and use code {n}{p} {p}{q}",
         "kahoot.it PIN {n}{p}{q}", "Join at slido.com #{tok}", "Scan the QR code", "Scan here", "QR code"]
# Online classes, greetings and sign-offs, pointers to other parts of the course, placeholders and stray symbols.
ONLINE = ["Please keep your microphone muted", "Mute yourself when not speaking", "Cameras on, please", "This session is being recorded",
          "The recording will be uploaded later", "Type your answer in the chat", "Raise your hand in Teams", "Breakout rooms: {n} minutes",
          "Join the Zoom link on the LMS", "Sign the attendance sheet", "Attendance is compulsory", "Scan to mark your attendance",
          "Fill in the feedback form", "Please complete the course survey", "Tell us how this lecture went"]
GREET = ["Welcome!", "Welcome back", "Good morning everyone", "Hello class", "See you next time", "See you on {day}", "Have a nice day",
         "Enjoy your break!", "Happy studying!", "All the best!", "Good luck!", "Good luck in the final exam", "Well done everyone",
         "Thanks for listening", "Thank you for your attention", "That's all for today", "Stay safe"]
NAV = ["Next lecture: {course}", "Next week: Chapter {n}", "Coming up: {course}", "Up next", "Last week", "From last week", "Previously",
       "End of topic {n}", "End of lecture {n}", "End of part {n}", "Part {n} of {s}", "Section {n}.{m}", "Appendix {blk}", "Back to contents",
       "Go to slide {p}", "Refer to slide {p}", "Refer to tutorial {n}", "See page {p}", "pg {p}", "pp. {p}-{q}", "p. {p}", "Textbook p. {p}",
       "Read pages {p} to {q}", "Ch. {n}, pp. {p}-{q}",
       # A slide title repeated on the slides that carry on a step of a lab or lecture.
       "{n}. {section}", "{n}. {section}…", "{n}. {section} …", "{n}. {section}...", "{section} (cont.)", "{section} (continued)", "{section} ({m}/{q9})"]
PLACE = ["[Image]", "[diagram]", "(image)", "Picture here", "Insert image", "Insert chart here", "Add a diagram here", "Placeholder",
         "Lorem ipsum dolor sit amet", "TBC", "TBA", "To be updated", "Under construction", "Draft", "DRAFT - not final", "Version {n}",
         "...", "---", "***", "* * *", "###", "•", "-", "=", "~"]
STAFF = ["{name}", "{name}, Lecturer", "{name}, Senior Lecturer", "{name} (Course Coordinator)", "Lecturer in charge: {name}",
         "Tel: 03-{p}{q} {p}{q}", "Ext {p}{q}", "Phone: +60 3 {p}{q} {q}{p}", "Room {blk}{n}0{s}", "Level {n}, Block {blk}",
         "Office: Block {blk}, Room {n}0{s}"]
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Mon", "Wed", "Fri"]
FACULTIES = ["Computing and Information Technology", "Accountancy, Finance and Business", "Applied Sciences", "Engineering", "Social Science and Humanities", "Built Environment"]
UNIS = ["TAR UMT", "Tunku Abdul Rahman University of Management and Technology", "University of Malaya", "Sunway University", "Taylor's University", "UTAR"]
COURSES = ["Software Quality Assurance", "Operating Systems", "Computer Networks", "Database Management", "Principles of Economics", "Financial Accounting", "Introduction to Psychology", "Statistics"]
AUTHORS = ["Pressman", "Silberschatz", "Kurose and Ross", "Elmasri", "Mankiw", "Kotler", "Gravetter", "Laudon"]
SECTIONS = ["Set Up the Project", "Login Screen", "Cart Page", "Seed the Data", "Build the Menu", "Search Form", "Profile Page", "Deploy the App",
            "Add Validation", "Settings Screen", "Key Terms", "Background", "Learning Outcomes", "Review", "Case Study"]
STOCK = ["Freepik", "Shutterstock", "Pixabay", "Pexels", "Unsplash", "Flaticon", "Google Images", "Wikimedia Commons"]
LINKS = ["{site}", "Source: {site}", "Available at: {site}", "Retrieved from {site}", "Watch: {site}", "Read more: {site}", "Link: {site}", "[{n}] {site}", "({site})"]


def _fill(t: str, r: random.Random) -> str:
    site = r.choice(SITES).format(r.choice(SLUGS))
    email = f"{r.choice(['tan', 'lim', 'aisyah', 'kumar', 'chen', 'siti.ahmad', 'priya.m', 'leecw'])}@{r.choice(['uni.edu.my', 'tarc.edu.my', 'student.edu', 'gmail.com', 'um.edu.my'])}"
    tok = "".join(r.choice("abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(r.randint(5, 7)))
    h = r.randint(1, 4)
    return t.format(day=r.choice(DAYS), h=h, h2=h + r.randint(1, 2), blk=r.choice("ABCDKLM"), fac=r.choice(FACULTIES), uni=r.choice(UNIS),
                    course=r.choice(COURSES), author=r.choice(AUTHORS), stock=r.choice(STOCK), tok=tok, y2=r.choice([2024, 2025, 2026, 2027]),
                    n=r.randint(1, 12), m=r.randint(1, 9), q9=r.randint(2, 9), section=r.choice(SECTIONS), p=r.randint(1, 60), q=r.randint(60, 90), y=r.choice([2023, 2024, 2025, 2026]),
                    s=r.randint(1, 3), code=r.choice(CODES), name=r.choice(NAMES), email=email, site=site, d=r.randint(1, 28))


def filler(count: int, seed: int = 7) -> list[tuple[str, str]]:
    """(kind, line) pairs: memory-aid questions, layout labels, page furniture, links, course admin, classroom
    prompts, headers, credits and section scaffolding."""
    r = random.Random(seed)
    out: list[tuple[str, str]] = []
    for _ in range(count):
        kind = r.choices(["aid", "layout", "furniture", "link", "admin", "classroom", "header", "rights", "scaffold", "short",
                          "online", "greet", "nav", "place", "staff"],
                         weights=[3, 3, 4, 2, 3, 2, 3, 2, 2, 1, 2, 2, 3, 2, 2])[0]
        if kind == "aid":
            sep = r.choice([" ", ": ", " - ", " – "])
            line = f"{r.choice(LABELS)}{sep}{r.choice(AIDS)}"
        elif kind == "layout":
            line = _fill(r.choice(LAYOUT), r)
        elif kind == "furniture":
            line = _fill(r.choice(FURNITURE), r)
        elif kind == "link":
            line = _fill(r.choice(LINKS), r)
        else:
            pool = {"admin": ADMIN, "classroom": CLASSROOM, "header": HEADER, "rights": RIGHTS, "scaffold": SCAFFOLD, "short": SHORT,
                    "online": ONLINE, "greet": GREET, "nav": NAV, "place": PLACE, "staff": STAFF}[kind]
            line = _fill(r.choice(pool), r)
        out.append((kind, line))
    return out
