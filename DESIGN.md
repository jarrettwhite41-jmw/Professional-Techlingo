# Professional-Techlingo — Product & Architecture Specification

## 1. Vision & Scope
**Professional-Techlingo** is a personal, cloud-deployed learning studio that transforms raw technical material—documents, web pages, notes, and YouTube talks—into structured, Duolingo-style curricula paired with Pimsleur-style spoken practice. Its core mission is to take you from understanding a concept in **layman's terms** to speaking about it with **technical precision** and **executive-ready professional dialogue**.

- **Audience (v1):** Single-user personal app protected by a lightweight passcode gate, architected cleanly so multi-user auth can be layered in later without rewriting the domain model.
- **Platform:** Responsive web application (PWA-ready) designed for desktop ingestion/study and mobile voice/drill sessions.
- **Visual Direction:** *Executive Gamified* — refined studio surfaces (adaptive light/dark), warm charcoal & ivory foundations, emerald mastery rings, amber streak accents, tactile Duolingo-inspired node paths, and clean audio waveforms.

---

## 2. Pedagogical Engine: The 3-Stage Fluency Ladder
Every **Course** can ingest **one or more sources** (e.g., 2 PDFs + a documentation URL + a YouTube architecture talk) and is configured with a **Target Persona & Audience** (e.g., *Staff Systems Architect*, *Solutions Engineer*, *Executive Briefing*, *Technical Product Manager*, or a custom role).

Each Course is structured into **Units** (typically 4–6 units per course). Every Unit progresses through **three explicit stages**, followed by a **Unit Mastery Checkpoint**:

1. **Stage 1 — Layman Intuition (Comprehension & Mental Models)**
   - Plain-English explanations, analogies, concept checks, and multiple-choice / term-recognition drills.
   - Goal: Ensure you deeply grasp *what* the concept does before layering jargon.
2. **Stage 2 — Technical Precision & Terminology (Register Upgrade)**
   - **Layman → Pro Rewrite** exercises (translate casual phrasing into accurate technical language).
   - **Term Matching** & **Fill-in-the-Precision-Gap** drills.
   - **Push-to-Talk Spoken Upgrade**: Hear or read a casual statement and speak the precise professional phrasing aloud.
3. **Stage 3 — Professional Dialogue & Scenarios (Verbal Fluency)**
   - **AI Voice Roleplay Partner**: Multi-turn spoken/text realistic workplace scenarios tailored to the course persona (e.g., architecture review, standup update, stakeholder Q&A, objection handling).
   - **Hands-Free Pimsleur Audio Mode**: Guided listen → pause & speak aloud → hear model professional phrasing → repeat loop with graduated recall intervals.

### Structured Register Coaching (Grading Rubric)
Every open-ended spoken or written response in Stage 2, Stage 3, and Review is evaluated across three explicit dimensions (0–100):
- **Technical Accuracy** — Is the underlying concept factually sound?
- **Terminology Precision** — Were the right domain terms used accurately in context?
- **Executive / Professional Fluency** — Is the phrasing crisp, confident, and appropriate for the target audience?

Each evaluation renders a **Register Coaching Card** that:
- Highlights the exact **layman/casual phrases** you used alongside their **professional replacements**.
- Displays a side-by-side **Upgraded Pro Version** of your own answer.
- Provides one-tap **Listen (TTS)** and **Repeat Aloud** controls so you internalize the upgraded phrasing immediately.

---

## 3. Retention & Gamification Mechanics
- **Spaced Repetition (SM-2) Review Queue:** Tracks `easeFactor`, `intervalDays`, `repetitions`, and `nextReviewAt` per lexicon term and phrasing pattern, surfacing due items in quick daily review sessions.
- **Personal Lexicon / Glossary Bank:** Searchable, filterable dictionary of every extracted term across all courses—showing Layman Equivalent, Technical Definition, Pro Usage Example, Mastery Meter, and one-tap pronunciation audio.
- **Gamification & Progression:**
  - **Streaks & Daily XP Goal** (configurable daily XP target, default 50 XP).
  - **Unit Mastery Rings** & sequential **Mastery Checkpoints** (pass a checkpoint quiz/spoken defense to unlock the next unit).
  - **Timed Lightning Rounds** (60-second rapid-fire Layman ↔ Pro precision sprints for bonus XP).
  - **Hearts / Lives (Toggleable Strict Mode):** 5 hearts active during Checkpoints and Strict Mode sessions; toggleable to Unlimited Practice Mode in Settings so you're never blocked from learning.

---

## 4. Content Ingestion & Two-Phase AI Pipeline

### Supported v1 Sources (Pluggable Ingestor Architecture)
1. **Document Upload:** `.pdf` (`pdf-parse`), `.docx` (`mammoth`), `.md`, `.txt`
2. **Web Page / Documentation URL:** Server-side HTML fetch & clean article extraction (`cheerio`)
3. **Raw Text / Notes Paste:** Direct paste of specs, meeting notes, or transcripts
4. **YouTube / Podcast Transcript:** Automatic caption/transcript extraction from YouTube URLs (`youtube-transcript` with metadata lookup)

### Two-Phase Curriculum Generation (Vercel-Safe & Cost-Efficient)
To avoid serverless function timeouts and unnecessary upfront token spend:
- **Phase 1 (On Course Creation / Source Ingestion):**
  - Extract and normalize text from all provided sources and store chunks directly in Postgres (no separate object storage bucket required in v1).
  - Generate the **Course Syllabus** in one structured JSON LLM call: Course metadata, 4–6 Units (each with objectives, key concepts, and source chunk references), **Lexicon Terms** (with Layman ↔ Pro mappings), and **Pimsleur Spoken Phrases**.
- **Phase 2 (On-Demand Cached Lesson Generation):**
  - When you open a Unit's Stage 1, Stage 2, or Stage 3 for the first time, the server generates that stage's full interactive exercises / roleplay scenario using the unit's linked source chunks and caches them in Postgres.
  - Subsequent sessions load instantaneously from Postgres with zero extra LLM calls.

### AI & Voice Stack
- **Primary:** OpenAI SDK (`gpt-4o-mini` for fast structured generation & drill grading; `gpt-4o` option for deep dialogue coaching; `whisper-1` / `gpt-4o-mini-transcribe` for STT; `tts-1` for Pimsleur & coaching audio).
- **Graceful Fallback:**
  - Browser **Web Speech API** (`SpeechRecognition` + `speechSynthesis`) fallback when OpenAI audio is unavailable or disabled.
  - Pre-seeded **Sample Course** (*Distributed Systems & Cloud Architecture Fluency*) with complete Stage 1, Stage 2, Stage 3, Pimsleur drills, and Lexicon so every single feature works out of the box before configuring API keys.

---

## 5. Technical Architecture

| Layer | Technology | Notes |
| --- | --- | --- |
| Framework | Next.js (App Router, TypeScript) | Single unified repo, PWA manifest, Vercel-ready |
| Styling | Tailwind CSS v4 + Semantic CSS Tokens | Adaptive light/dark, Executive Gamified design system |
| ORM & Database | Drizzle ORM + PostgreSQL | Production: Neon / Supabase via `DATABASE_URL`; Local zero-setup fallback: embedded PGlite (`.pglite-data`) using the exact same `pgTable` schema |
| AI & Audio | OpenAI API + Web Speech API fallback | Server env `OPENAI_API_KEY` + optional BYOK header override |
| Access Control | Passcode Gate Middleware | `APP_PASSWORD` env var + HMAC-signed HTTP-only cookie (`techlingo_session`); auto-bypassed in local dev if unset |

### Core Database Tables (`src/db/schema.ts`)
- `user_profile` — XP, streak, last active date, daily XP goal, hearts, hearts-enabled toggle, preferred TTS voice, theme.
- `courses` — Title, description, domain, target persona, target audience, accent token, created/updated timestamps.
- `course_sources` — Source type (`file` | `url` | `text` | `youtube`), title, origin URL/filename, extracted raw text, chunked JSON.
- `units` — Course FK, order index, title, summary, layman hook, technical goal, unlocked/completed flags, mastery score, cached `stage1Data`, `stage2Data`, `stage3Data`, `pimsleurData`.
- `lexicon_terms` — Course FK, Unit FK, term, phonetic hint, layman equivalent, technical definition, pro example sentence, SM-2 SRS fields (`easeFactor`, `intervalDays`, `repetitions`, `nextReviewAt`, `masteryLevel`).
- `practice_sessions` — Course/Unit FK, mode (`stage1` | `stage2` | `stage3` | `pimsleur` | `checkpoint` | `lightning` | `srs`), XP earned, average scores (`accuracy`, `terminology`, `fluency`), detailed feedback log.

---

## 6. Deployment Checklist (Vercel + Neon/Supabase)
1. Provision a PostgreSQL database on **Neon** or **Supabase** and copy `DATABASE_URL`.
2. Push this repo to GitHub and import into **Vercel**.
3. Set environment variables in Vercel:
   - `DATABASE_URL` — Postgres connection string
   - `OPENAI_API_KEY` — OpenAI API key
   - `APP_PASSWORD` — Personal passcode to protect the deployed app
   - `SESSION_SECRET` — Random 32+ char secret for signing session cookies
4. Deploy! Schema tables auto-initialize cleanly on first boot (and Drizzle Kit migrations are included via `npm run db:push`).
