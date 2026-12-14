# The Musicianship Project — 365 Days of Musical Literacy

A mobile-first, offline-capable progressive web app for a one-year musicianship challenge
(1 January 2027 – 31 December 2027). It runs entirely in the browser, stores everything on the
device, and is hosted for free on GitHub Pages at `/musicianship/`.

- **Primary goal: reading and playing four-part hymns at the piano, straight from a hymnal.**
  Track F (Keyboard & hymn playing) leads every day; the other tracks support it:
  A Musical literacy · B Rhythm · C Aural skills · D Theory & harmony · E Audiation & sight-singing.
- **Adaptive:** placement per skill, a deterministic mastery engine, and a daily lesson generated
  from the curriculum and your results — not from the calendar.
- **Private:** no server, no account, no analytics. Journal, results and recording references
  never leave the device unless you export them.

---

## Using it

| Where | What it does |
|---|---|
| **Today** | Challenge day (by calendar date), placement prompt, practice mode (Studio ~30 min, Travel ~15, Minimum ~5, Silent), the day's focus with explanation and success criteria, the assignment list (each with *why it was chosen*), finish-session, documentation prompt and reel idea, the week at a glance. |
| **Learn** | All 69 skills by track and unit with stage and level; each skill page explains what is still needed for the next stage, shows history and milestones, lets you practise it now, enter an outside result or set its placement from a result you already have. **Practice Lab** runs any of the 42 exercise types with your own settings. |
| **Progress** | Overview (competencies per track, strengths, needs attention, breakthroughs, upcoming assessments), 365-day calendar with day detail, charts (accuracy per track: measured results filled, self-assessed hollow; minutes per day; monthly trends; benchmark history), assessments. |
| **Journal** | Searchable entries (learned, challenged, breakthroughs, confidence, observations, recording references, tags), weekly/monthly summaries built only from recorded data, and a separate **VoiceNerd product feedback** log that keeps “product issue” apart from “my learning”. |
| **Content** | Reel planner (hook, talking points, footage, script, caption, CTA, assets, status, metrics), a publishing schedule (default 3 reels/week), idea bank, and a share summary that contains only the items you tick. |
| **Settings** (gear icon) | Vocal range, default mode, hymn practice (skipped steps, your own hymns), do- or la-based minor, solfège labels, theme, reduced motion, larger notation, tap-latency calibration, VoiceNerd link, mastery thresholds, publishing rhythm, backups (JSON), CSV exports, restore, storage protection, erase. |

**Hymn of the week:** the goal is fluent four-part reading at sight, not a repertoire of 52 hymns.
Each week names a public-domain hymn (easiest first, listed in `src/content/hymns.json`) as practice
material for six daily steps — survey, soprano + bass, each hand complete, all parts line by line,
read ahead, accompany. Day 7 is the **weekly challenge**: one stanza of a hymn you have never
played, read straight through and self-rated. On the hymn screen, **Use a hymn from my hymnal**
replaces the week's suggestion with any hymn you choose (it applies to the rest of that week), and
**I can already do “…” — skip it** retires a step you have mastered: on that day you sight-read an
unfamiliar hymn instead. Both are listed in Settings → Hymn practice, where skipped steps can be
brought back. Travel mode studies the week's hymn away from the keyboard. Free public-domain scores:
hymnary.org, the Open Hymnal Project, CPDL, IMSLP. Harmonisations and keys differ between hymnals;
tiers are approximate.

**Before 1 January:** take the placement (about 30–45 minutes, resumable), then the baseline
benchmark (Progress → Assessments), set your vocal range, and calibrate tapping with the
headphones you'll practise with.

**On iPhone:** open the site in Safari → Share → *Add to Home Screen*. Installed, it works
offline, and iOS is less likely to clear its storage. Turn the ring/silent switch off if you hear
nothing — the app also tries to play through it.

**Back up weekly.** Settings → Your data → *Export full backup*. The app reminds you after 7 days
(configurable). Restoring validates the file first and replaces the data on the device.

---

## Development

Requirements: Node 20+ (CI uses 22).

```bash
cd musicianship-app
npm install
npm run dev        # http://localhost:5173/musicianship/
npm test           # vitest: theory, generators, engine, storage, backup, summaries
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/ at http://localhost:4173/musicianship/
```

Testing a date: add `?today=YYYY-MM-DD` to the URL (e.g.
`http://localhost:5173/musicianship/?today=2027-03-31#/`). The override lasts for that browser tab
only.

## Deployment (GitHub Pages)

`.github/workflows/pages.yml` (repository root) runs on every push to `main`: install, test,
build, then assembles the **whole** site — the existing root pages (`index.html`, `millie.html`,
`quilt.html`, `today.html`, …) plus the app under `musicianship/` — and deploys it.

**One-time setting required:** repository *Settings → Pages → Build and deployment → Source:
“GitHub Actions”*. Until that is switched, the workflow's deploy step cannot publish (the old
branch-based site keeps working). After switching, the existing pages keep their URLs, and the app
is at `https://alliemaddox.github.io/musicianship/`.

---

## Architecture

```
src/
  lib/          dates (local YMD, DST-safe), seeded RNG, audio engine (Web Audio),
                music theory: pitch, intervals, keys, scales, chords, rhythm, melody
  exercises/    35 exercise generators (pure, seeded), registry, scoring
  content/      skills.json (curriculum: 6 units, 62 skills, prerequisites, explanations),
                prompts.json (documentation prompts, reel ideas, categories), voicenerd.json
  engine/       curriculum graph, mastery, lesson engine, placement, assessments, stats, summaries
  db/           schema (versioned), IndexedDB access, backup/restore/migrations, CSV
  state/        React store (all writes go through it), practice helpers
  components/   UI primitives, notation (VexFlow), exercise player, charts
  pages/        one file per area
```

**Key decisions**

- **React + TypeScript + Vite + Tailwind 4**, `HashRouter` (GitHub Pages has no SPA rewrites),
  `vite-plugin-pwa` (Workbox precache; works fully offline after the first visit).
- **Notation: VexFlow 4**, rendered from a small internal notation model so generators stay pure
  and testable. OpenSheetMusicDisplay was not used: MusicXML import isn't needed yet and it is much
  heavier. Notation always sits on a cream “paper” card for legibility in dark mode.
- **Audio: Web Audio** additive tones and clicks scheduled on the AudioContext clock; tap timing is
  measured on the same clock and compensated for output latency plus a calibrated tap latency.
- **Storage: IndexedDB** (`idb`). Every record type is part of `SCHEMA_VERSION`; backups carry the
  version and are migrated on import.
- **Determinism:** generators use a seeded RNG, the lesson engine is a pure function of
  (date, mastery, recent attempts, settings), and mastery is a pure function of the attempt history.
  This is what makes the engine testable and explainable.

### Mastery model

Stages: Unassessed → Introduced → Developing → **Accurate** → **Fluent** → **Retained** → **Applied**.

- *Accurate*: recent item-weighted accuracy ≥ 85 % at the skill's mastery level, on **≥ 2 separate
  days**. One perfect score never makes a skill mastered.
- *Fluent*: accurate on ≥ 3 days, within the response-time target where one exists, and without
  assistance (solfège labels, hearing the rhythm first, etc.).
- *Retained*: a successful review after a ≥ 7-day gap.
- *Applied*: succeeding in unfamiliar practical material (a first-attempt, unassisted sight-singing,
  harmony or audiation result credits the skills it uses).
- Difficulty steps up after two sets ≥ 90 % and down after two sets < 60 %. Reviews follow a
  1/2/4/7/14/30/60-day ladder; a failed retention check schedules a refresher.
- All thresholds are editable in Settings and apply to results from then on.

### Lesson engine

Studio (30 min): piano skill 10, hymn of the week 6, ear 5 (sight-singing/audiation every third
day), notation/theory 4, rhythm 3, documentation 2. Travel (15): hymn study away from the piano,
ear, notation, rhythm, audiation, documentation. Silent (12): piano on a digital piano with
headphones (or silent fingering), hymn step, ear, notation, rhythm. Minimum (5): the priority skill
(usually piano) and today's hymn step.

Each day it ranks every unlocked skill (prerequisites satisfied) by due reviews, weakness, recency
and curriculum order, picks the best skill per track (at most one or two *new* skills a day), adds
due reviews, and lays out each mode's time budget. In Studio mode the weakest measured track
borrows 2 minutes from the strongest. Silent mode swaps singing for audiation or recognition. Travel
mode routes ear training through VoiceNerd where the skill has a companion, and starting pitches can come from VoiceNerd's virtual piano. Every assignment carries its reason. A missed day never
resets anything and never creates a backlog: overdue reviews are simply ranked higher.
For a skill that is new or still developing, an assignment opens with **Learn first**: the
concept, then one fully worked example (answer and reasoning shown) before the scored set.

### Placement

Each section is an independent staircase (blocks of 2–4 items; all right → up, ≤ ⅓ → down; one
confirmation block on mixed results). **I know this — test out** starts a section at its hardest
level: pass it and the skill is skipped; miss it and the staircase steps down. The result per skill is *skip*, *brief review*,
*foundational* or *intensive*, plus a recommended Studio allocation. Placing out of a skill also
marks its unassessed prerequisites as skipped. Skipped skills start at *Accurate* and are confirmed
by an early review rather than counted as mastered. Results from outside the app (a teacher's
assessment, an earlier placement) can be entered as a level and result — during placement with
**Enter outside result**, or at any time with **Set placement** on a skill's page — and are labelled
as external.

### Piano assessment is manual

Piano work is never scored by the app (no MIDI, no microphone). Each piano item shows the music and
what to do; you play, may listen to the passage afterwards to check, and rate yourself on a short
rubric. These results are labelled self-assessed. Four-part passages come from a generator that
enforces common-practice part-writing (ranges, spacing, complete chords, no doubled leading tone,
no parallel fifths/octaves, resolved leading tones and sevenths, authentic cadence at the end).

### Assessments

Weekly check-ins (Sundays from day 7: recent skills + retention checks), monthly (month end),
quarterly (31 Mar, 30 Jun, 30 Sep) and the final (31 Dec). Monthly and larger ones include the fixed
**benchmark battery** — the same types and levels all year, fresh items each time — so results are
comparable with the baseline; it includes a four-part hymn-reading benchmark at a fixed level.
Monthly and larger assessments also include a freshly generated hymn passage at your current level
and an **unfamiliar hymn**: a different public-domain hymn each month, never one of the weekly
hymns, gradually harder through the year, read once at sight from your hymnal. No per-item feedback is shown during an assessment.
Confidence and independence are recorded as self-reports.

### Measured vs self-reported

Every result records its source: **measured** (scored by the app), **self** (singing, rated by you
after a structured check), or **external** (VoiceNerd, a teacher). Charts draw them differently, the
chart line joins measured results only, and summaries list self-reported sets separately. The app
never invents results, reflections or progress.

---

## VoiceNerd

The VoiceNerd features named in the brief (virtual piano, pitch matching, interval training,
melodic memory, Voice Lab) are used as **companion instructions with manual result entry**. A web
search found no public documentation for VoiceNerd, so **no API, deep link or sync is assumed**.
You can add its web address in Settings to get an “Open VoiceNerd” button. If VoiceNerd is
unavailable, every companion task falls back to the built-in exercise. Feature names and
difficulty settings in `src/content/voicenerd.json` should be checked against the current build.

## Privacy & data

- All data is in this browser's IndexedDB. Nothing is uploaded; there is no analytics.
- The repository contains only code and curriculum content — no journal entries, results or
  recordings. Don't commit backup files (`*.json` exports) to the repository.
- The app does not record audio. “Recording references” are names of voice memos or files that
  stay wherever you saved them.
- Exported CSVs neutralise spreadsheet formulas in free-text fields.

---

## Status: what's complete and what isn't

**Working:** all pages and flows above; 42 exercise types with musically validated generators
(tests check every generator at every level for valid answers and correct measure durations);
placement; mastery; lesson generation for all 365 days; four practice modes; sight-singing
workflow (inspect → starting pitch → silent prep → perform → rate first attempt → verify against
the reference → mark mistakes → corrective practice; the melody cannot be played before the first
attempt is saved); assessments with baseline comparison; journal and summaries; Content Studio;
backups, CSV, restore with validation and migration; offline PWA; light/dark themes.

**Not done / limitations — please read:**

1. **No pitch detection or audio recording.** Singing is self-assessed after hearing the reference.
   Automatic scoring of sung pitch (microphone + pitch tracking) is the obvious next step.
2. **Melodic dictation is answered as a sequence of scale degrees**, not by placing notes on a staff.
   Written construction exercises use accidental pickers rather than free note entry.
3. **Tested in Chromium with iPhone emulation, not on a real iPhone/Safari.** Audio unlock, the
   ring/silent switch, tap latency and storage persistence should be checked on the actual phone.
   Tap timing in particular needs a real-device calibration.
4. **Curriculum content needs a musician's review.** The 62 skill descriptions, explanations,
   level boundaries, interval sets, symbol/term bank, prompts and placement start levels were
   written for this build and have not been validated by a second educator.
5. **Threshold changes apply going forward**; past results are not re-scored.
6. **Bundle size** is ~1.6 MB (mostly VexFlow), precached once for offline use; notation could be
   code-split later.
7. **VoiceNerd integration is manual** (see above).
8. Only one learner/device. Moving to a new phone means export → import.
9. **Four-part notation shares one stem per staff** (soprano + alto, tenor + bass as chords) rather
   than the separate up/down stems of a printed hymnal; generated passages are homophonic, chord-per-beat
   hymn style without passing tones, suspensions or secondary dominants.
10. **Hymn practice uses your own hymnal.** The app names the hymn (tune, text, meter); it does not
   contain or display hymn scores.
11. `npm audit` reports 4 moderate issues in build-time dependencies of the PWA plugin
   (Workbox/minimatch). They are not shipped to the browser (`npm audit --omit=dev` is clean).

## Repository hygiene

`musicianship-app/.gitignore` excludes `node_modules`, `dist` and local files. No personal data
lives in the repository.
