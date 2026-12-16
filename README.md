# Professional-Techlingo

A personal, cloud-ready technical fluency studio combining **Duolingo-style tiered curricula** with **Pimsleur-style hands-free spoken drills** and **Structured Register Coaching**. Upload PDFs, DOCX, Markdown/TXT files, documentation URLs, YouTube talks, or raw notes—and move systematically from **layman intuition** to **technical precision** and **executive-ready professional dialogue**.

See [`DESIGN.md`](./DESIGN.md) for the full product & architecture specification.

## Key Capabilities
- **Multi-Source Course Ingestion:** Combine PDF, DOCX, Markdown, TXT, web/docs URLs, YouTube transcripts, and raw notes into one cohesive course tailored to your target role & audience persona.
- **Two-Phase Curriculum Engine:** Phase 1 extracts chunks into Postgres and immediately generates your Course Syllabus & Lexicon; Phase 2 generates and caches Stage 1, Stage 2, Stage 3, and Pimsleur lessons on demand.
- **3-Stage Fluency Ladder per Unit:**
  1. **Layman Intuition** — Plain-English mental models, analogies, and comprehension checks.
  2. **Technical Precision** — Layman → Pro register primer, term matching, fill-in-the-precision-gap, and push-to-talk spoken rewrites.
  3. **Professional Dialogue** — Multi-turn AI voice roleplay partner with live target vocabulary tracking.
- **Hands-Free Pimsleur Audio Mode:** Automated listen → timed speak-aloud pause → model executive phrasing → shadow loop.
- **Structured Register Coaching:** Scores responses across *Technical Accuracy*, *Terminology Precision*, and *Executive Fluency*, highlights exact casual phrases used, and renders a side-by-side **Upgraded Pro Version** with one-tap TTS audio.
- **Retention & Gamification:** SM-2 Spaced Repetition queue, searchable Personal Technical Lexicon, 60-second Lightning Blitz, Unit Mastery Checkpoints, XP, streaks, and toggleable Strict Mode hearts.

## Local Quick Start
Works immediately with zero external services (embedded PostgreSQL via PGlite + pre-seeded starter course + browser Web Speech API fallback):

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

To enable full LLM curriculum generation, OpenAI TTS studio voices, and Whisper STT, copy `.env.example` to `.env.local` and set `OPENAI_API_KEY` (or paste a key in **Settings**).

## Cloud Deployment (Vercel + Neon / Supabase)
1. Create a PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and copy `DATABASE_URL`.
2. Import this repository into [Vercel](https://vercel.com).
3. Configure Environment Variables in Vercel:
   - `DATABASE_URL` — PostgreSQL connection string
   - `OPENAI_API_KEY` — OpenAI API key
   - `APP_PASSWORD` — Personal passcode to lock your deployed studio
   - `SESSION_SECRET` — Random 32+ character string for signing session cookies
4. Deploy! Database tables initialize automatically on first boot (you can also run `npm run db:push` via Drizzle Kit).
