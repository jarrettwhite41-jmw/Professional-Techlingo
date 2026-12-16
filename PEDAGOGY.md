# Professional-Techlingo — Pedagogical Architecture Blueprint

Professional-Techlingo synthesizes two of the highest-evidence language acquisition systems—**the Pimsleur Method** (spoken anticipation, graduated interval recall, end-to-start back-chaining, organic conversation) and **Duolingo's learning science** (Half-Life Regression memory decay, Birdbrain "Goldilocks Zone" difficulty calibration, and bite-sized scaffolding)—and applies them to moving a learner from **layman intuition** to **proficient technical & executive speech**.

---

## 1. The Pimsleur Method (Paul Pimsleur, 1967)

Paul Pimsleur's research showed that adults acquire spoken fluency fastest when they are required to **construct and say utterances aloud under active recall**, inside a living conversation, rather than reading definitions or memorizing word lists.

### Core Pillars & How Techlingo Implements Them

| Pimsleur Principle | Evidence & Mechanism | Implementation in Professional-Techlingo |
|---|---|---|
| **1. Principle of Anticipation (Active Retrieval)** | Prompting the learner to assemble and speak a response *before* hearing the fluent model is the strongest retention driver—significantly outperforming passive listening or multiple-choice recognition. | Every Pimsleur Audio Studio beat prompts in plain English (often right after a live line from Maya), plays an anticipation chime, gives an unhurried speaking window, and only then plays Devon's natural phrasing to compare and shadow. |
| **2. Graduated Interval Recall** | Pimsleur's 1967 schedule re-elicits a newly introduced phrase at expanding in-session intervals (**~5s → ~25s → ~2 min → ~10 min**) to move it from working memory into durable long-term memory, followed by cross-day spacing (**1d → 5d → 25d → 4mo**). | Each 5-minute chapter tags and structures beats across `new` → `25s_recall` → `2m_recall` → `10m_spiral` → `prior_day`, and automatically spirals earlier days' weakest phrases into new sentences. |
| **3. True End-to-Start Back-Chaining** | Complex multi-word or multi-syllable technical phrases trip learners up when drilled start-to-end because English stress and pitch fall naturally at the end of a phrase. Building from the **last chunk backwards** (e.g., `"writeback"` → `"Ontology writeback"` → `"governed Ontology writeback"`) locks in natural cadence immediately. | `building_word` beats include `backchainSteps` that visually and audibly step backwards from the final word/chunk to the full phrase before dropping it into a live sentence. |
| **4. Core Structural Vocabulary & Organic Learning** | Never teach textbook definitions or 20 isolated terms at once. Limit each chapter to **3 core building-block phrases** and repeat those exact words across 5–6 different natural workplace sentences inside one continuous conversation. | Every chapter opens with a 4-line natural conversation between Maya & Devon, introduces only 3 building-block phrases, reuses them in varied everyday sentences, and finishes by putting the learner back inside the opening conversation. |
| **5. The 80% Mastery Rule** | Pimsleur recommends advancing to Day N+1 once you comfortably handle **~80% (4 of 5)** of speaking prompts—never waiting for 100% perfection because later days intentionally recycle earlier vocabulary. | The Pimsleur Studio includes optional quick self-checks (`Nailed it` / `Need replay`) and shows an **80% Readiness Check** on episode completion with 1-click weak-beat replay or progression to Day N+1. |
| **6. Decoupled Study / Reading Booklet** | Reading is separated from initial listening so learners train smooth visual recognition and natural prosody using **only vocabulary they have already spoken**. | Every chapter generates a 2-part **Study Booklet** (Dialogue Transcript + Read-Aloud Slack/Memo Passage) restricted strictly to unlocked building words + carried-over prior-day terms, with tap-to-hear cadence playback. |
| **7. Unhurried Response Pacing** | Even in Pimsleur's own field studies, learners frequently needed ~45 minutes for a 30-minute track because thinking and formulating takes longer than native playback. Being cut off mid-sentence breaks anticipation. | Pauses scale dynamically to **answer word count** and beat complexity (`computeComfortablePauseSeconds`), default to **Relaxed (+45% time)**, offer **Untimed (Tap When Ready / Spacebar)** mode, and expose live **`+5s More Time`** and **`Done Speaking →`** controls mid-pause. |

---

## 2. Duolingo Learning Science (and Solving Its Gaps)

Duolingo's research team pioneered large-scale adaptive scheduling and habit-forming micro-scaffolding, while language researchers also highlight one major limitation: over-relying on tap-to-select *recognition* rather than unassisted *production*. Techlingo adopts Duolingo's strongest memory science while explicitly closing the recognition-to-production gap.

### Core Principles & How Techlingo Implements Them

| Duolingo Science Concept | Evidence & Mechanism | Implementation in Professional-Techlingo |
|---|---|---|
| **1. Half-Life Regression (Settles & Meeder, ACL 2016)** | Models each word's memory strength as a decaying curve with an individual **half-life** $h$: $p(\text{recall}) = 2^{-\Delta / h}$. Words are surfaced right as recall probability dips toward ~50% ("leaky bucket"), and each successful recall extends $h$. | `estimateMemoryStrength()` in [`src/lib/srs.ts`](src/lib/srs.ts) computes real-time predicted recall % and half-life days from each term's review interval, ease factor, mastery, and elapsed time—surfacing **"Strong" / "Fading" / "Overdue"** badges in the Lexicon and sorting the SRS Review Queue & Pimsleur spiral by **lowest predicted recall first**. |
| **2. Birdbrain ("Goldilocks Zone" / Desirable Difficulty)** | Adapts exercise difficulty and term selection to keep learner success around **75–85%**—hard enough to strengthen retrieval pathways without causing frustration. | Prior-unit spiral terms in both Pimsleur Chapters (`/api/pimsleur/chapter`) and SRS Review (`/api/srs`) prioritize the learner's lowest-recall / lowest-mastery terms automatically, while Dialogue Lab provides a live **Pressure Dial** and **Guided Flow / Live Coach / Realism** scaffolding levels. |
| **3. Closing the Recognition → Production Gap** | Recognition (matching or picking from 4 tiles) is 3–4x easier than unassisted spoken production. True workplace fluency requires climbing all three rungs. | Every learning path explicitly labels and steps across: **Tier 1: Recognition** (Stage 1 Concept Check & Stage 2 Term Match) → **Tier 2: Guided Production** (Stage 2 Gap-Fill, Pimsleur Back-Chaining, Dialogue Guided Flow) → **Tier 3: Free Spoken Production** (Pimsleur Anticipation, SRS Spoken Production Mode with AI Register Coaching, & Dialogue Lab Realism). |

---

## 3. Codebase Mapping

- **Pimsleur Engine & Dynamic Pacing**: [`src/lib/pimsleur-session.ts`](src/lib/pimsleur-session.ts), [`src/app/api/pimsleur/chapter/route.ts`](src/app/api/pimsleur/chapter/route.ts)
- **Pimsleur Conversational Studio + Study Booklet + Untimed/Relaxed Controls**: [`src/app/pimsleur/page.tsx`](src/app/pimsleur/page.tsx), [`src/components/PimsleurAudioPlayer.tsx`](src/components/PimsleurAudioPlayer.tsx)
- **Half-Life Memory Decay & SM-2 Spaced Repetition**: [`src/lib/srs.ts`](src/lib/srs.ts), [`src/app/api/srs/route.ts`](src/app/api/srs/route.ts), [`src/app/api/lexicon/route.ts`](src/app/api/lexicon/route.ts)
- **Spoken Production SRS & Lexicon Memory Decay UI**: [`src/app/review/page.tsx`](src/app/review/page.tsx), [`src/app/lexicon/page.tsx`](src/app/lexicon/page.tsx)
- **Scaffolded Curriculum Progression (Recognition → Guided → Free Production)**: [`src/components/Stage2Player.tsx`](src/components/Stage2Player.tsx), [`src/app/dialogue/page.tsx`](src/app/dialogue/page.tsx)
