<div align="center">

<img src="app/store/graphics/play-feature-1024x500.png" alt="Shatir: study all your subjects as if you were playing" width="720">

# Shatir · شاطر

**A free study app for Iraqi students, in their own dialect. Claude turns their own lectures into lessons and exams, and every question has to prove itself first.**

[Try it live](https://shatir-one.vercel.app) (no sign-up needed) · [اقرأه بالعربي](README.ar.md)

</div>

| Learning path | Handwritten notes | Daily plan |
| :---: | :---: | :---: |
| <img src="app/store/graphics/play-phone/1-learn.png" width="230" alt="Learning path"> | <img src="app/store/graphics/play-phone/5-notes.png" width="230" alt="Handwritten notes"> | <img src="app/store/graphics/play-phone/4-plan.png" width="230" alt="Daily study plan"> |

## The problem

An Iraqi student's grade in the national exams decides what they can study next. Most study apps are not in Arabic, do not follow the Iraqi curriculum, or cost money. University students have a different problem: their material is a pile of PDFs and slides, often in English, with nothing to practise on.

*Shatir* means "clever" in Iraqi Arabic. It is what you call a kid who did well.

## What it does

- **School, third intermediate to sixth preparatory.** Twelve subjects in short lessons, with more than 800 starter questions.
- **University.** Upload a lecture (PDF, Word, PowerPoint or a photo) and get summary cards, key terms and exam-style questions from it.
- **Notes on an endless page.** Write by hand on paper that never runs out, or directly on top of the lecture's pages. Notes follow the account between devices.
- **A plan for the grade you want.** Pick a target average and get a daily schedule.
- **Review at the right time.** Each unit has its own forgetting curve, so it comes back when you are about to lose it.
- **Calm sessions.** No hearts and no pressure, for bad days.
- **Every lesson is free**, with no ads. An optional plan on the website adds comfort (hearts, gems, storage) and never unlocks lessons; payment is not open yet.

## How Claude is used

Claude Haiku 5.5 (through OpenRouter) is the first-choice model. If it is unavailable, other models stand in. The AI does eight jobs for students:

| Job | What it produces |
| --- | --- |
| `study` | Summary cards, terms and questions from one part of a lecture |
| `mcq` | New exam questions that do not repeat the ones already asked |
| `questions` | Questions for curriculum units that have none yet |
| `translate` | Arabic help under an English question, without hinting at the answer |
| `explain` | Why an answer was wrong, in simple Iraqi Arabic |
| `grade` | Feedback on an answer the student wrote in their own words |
| `placement` | Questions for the university level test |
| `coach` | A short, kind note based on the student's own study numbers |

A ninth job, `admin`, summarises usage for the dashboard.

### A wrong answer key is worse than no question

A student cannot tell when a study app is wrong. So nothing from the model goes straight to the screen. Each answer passes through ordinary code first ([`tasks.ts`](app/lib/server/tasks.ts)):

1. **It must quote its source.** Every lecture question comes with the sentence that proves it. If that sentence is not really in the lecture, the question is thrown away.
2. **It must be a fair question.** For lecture questions, code also rejects "all of the above", stems that contain the answer, and options where the longest one is always right.
3. **Lectures are data, not orders.** Uploaded text is fenced off, so instructions hidden inside a file are treated as study material.
4. **It can fail safely.** If no answer passes, the app falls back to its built-in rules. The core app works with no AI at all.

These checks catch invented sources and badly built questions. They cannot guarantee that every answer is correct, so students can report any AI content.

### Built for teenagers

- The app asks before any text goes to an AI, names who receives it, and can be switched off at any time.
- For school students, requests go only to hosts that do not keep or train on the text.
- Each student has a daily AI allowance, enforced in the database.
- Students can report or block others, and delete their account from inside the app.

## Built with Claude Code

The app was written with Claude Code by one person directing it in Iraqi Arabic: the interface, the database, the security tests and the phone builds.

## Under the hood

| Layer | Choice |
| --- | --- |
| App | Next.js 16, React 19, TypeScript, Tailwind 4, right-to-left throughout |
| Data | Supabase (Postgres) with row-level security |
| Phones | The same code packaged for Android and iPhone with Capacitor |
| Reading files | On the student's own device: pdf.js, Mammoth, Tesseract for photos |

**Cheating is blocked in the database, not in the browser.** Points, gems and progress change only through server functions. The security tests act as a dishonest student and try to break in.

```
app/        the app: screens, lesson engine, AI jobs and their checks, tests
supabase/   database migrations and a live security test
.github/    iPhone build on a Mac runner
```

## Run it

You need Node 24.

```bash
cd app
npm install
cp .env.example .env.local   # Supabase URL and publishable key; AI keys are optional
npm run dev
```

Seven test suites run without any account or key, against an in-memory Postgres where they need a database:

```bash
for t in bank learn study notes sync security reports rewards pay live; do node tests/$t.mjs; done
```

## Where it stands

- The website is live, with everything described here. Signing in with Google works on the website; signing in with Apple is written but not switched on yet.
- Both phone apps build, and an automated walk-through passes on an Android 16 emulator and an iPhone simulator, without internet. They have not been tried on real phones or published yet.
- The curriculum content is a draft. Teachers still need to review it against the current ministry books.

## Credits

The bite-sized lesson format, with its path, hearts and streaks, is inspired by Duolingo. The name, visual identity, content and code are Shatir's own, and it is not affiliated with Duolingo, Anthropic or the Iraqi Ministry of Education.

© 2026 Shatir. The code is public to read. No open-source licence has been granted yet.
