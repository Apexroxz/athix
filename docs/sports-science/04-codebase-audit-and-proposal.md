# 04 — Athix Codebase Audit & Architecture Proposal

> **Status:** Proposal only — **NO application code has been modified.** Waiting for user approval.

---

## Part A: Current Codebase Snapshot (Verified from Source)

### Database Schema (`src/lib/db.js`, Dexie `AthixOfflineDB` v2)
- `programs` (`++id, name, version, isActive, createdAt`)
- `sessions` (`++id, localDate, timestamp, programId, dayId, modality, status`)
- `drafts` (`key, updatedAt`)
- `settings` (`key`)
- `memory` (`key`) — learned `modalities`, `aliases`, `customExercises`

### Core Analytics (`src/lib/analytics.js`)
Already implemented and working:
- `getEffectiveSetLoadKg`, `formatBodyweightSetLabel` (bodyweight + added / − assist)
- `computeItemMetrics`, `computeSessionSummary` (supports `manualDurationMin`, `durationEstimated`)
- `findPreviousMatchingSession`, `buildSessionComparison` (hybrid `avgPct: null`, independent per-sport `disciplineRollups`)
- `getMovementTimeline`, `getPeriodBounds`, `computePeriodRecap`
- `computeMuscleBalance`, `computeMuscleSetLandmarks` (raw weekly sets)
- `computeAllTimePRs`, `computeWeekStreak`, `detectPlateaus`, `getSuggestedNextDay`, `computeSessionEffortScore`, `computeMilestones`

### Timers & Persistence
- `src/lib/useRestTimer.js` — timestamp-based rest timer persisted in `localStorage` (`athix_rest_ends_at`, `athix_rest_preset_sec`), listens to `visibilitychange`.
- `src/lib/useSessionClock.js` — session elapsed clock (`sessionStartedAt`, `lastActivityAt`, starts on first logged set or timer) + interval/rounds `clockMode` (currently **in-memory only**).
- `src/lib/useDraftPersistence.js` — checks today + yesterday drafts (midnight survival), 250 ms debounced autosave, flushes on `visibilitychange` (`hidden`) and `pagehide`.

---

## Part B: Sports-Science Gap Audit (What Can Be Upgraded Now)

### 1. Intra-Session Fatigue & Exercise Order *(High Impact — RP Hypertrophy/Strength)*
- **Current state:** `buildSessionComparison` compares an exercise strictly against its last logged session without checking where it appeared in the workout.
- **Problem:** Doing Squats **4th** instead of **1st** makes a normal fatigue drop look like a strength regression or false plateau.
- **Upgrade:** Save `orderIndex` (and optional `supersetGroupId`) on each logged item. When comparing, flag order shifts (e.g., *"Done #4 today vs #1 last time — fatigue may lower load"*) and exclude heavily fatigued shifted sets from negative plateau/progression triggers.

### 2. Per-Set Effort (`RIR` / `RPE`) & Set Type Tags *(High Impact — RP Hypertrophy/Strength)*
- **Current state:** Lifting sets store `{ weightKg, reps, isWarmup, done }`. Only boxing/hiit items store `rpe`, and sessions have a coarse `effortZone`.
- **Problem:** Without `RIR` (or optional set `rpe`) and `setType` (`straight` / `warmup` / `superset` / `drop` / `myorep`), you cannot distinguish 3 easy sets (`4 RIR`) from 3 failure sets (`0 RIR`), nor count effective hypertrophy sets accurately.
- **Upgrade:** Add optional, **non-intrusive** fields to sets (`rir`, `setType`). Default blank (never invent data). Use `setType` so drop sets / myoreps aren't blindly equated to straight working sets.

### 3. Cross-Sport Internal Load (`Session-RPE` + Descriptive Rolling Trend) *(High Impact — Halson 2014; NSCA Ch. 2; Gabbett 2017; Bompa 2022)*
- **Current state:** Lifting, running, boxing, and CrossFit use separate metrics and a custom `computeSessionEffortScore`.
- **Problem:** No unified **Session-RPE** (`sRPE = sessionRPE × durationMin`), no **acute (7d) vs. chronic (28d) rolling load trend**, no distinction between physiological vs. biomechanical/joint load (Vanrenterghem / NSCA Ch. 2), and no energy-system tag (`AL` / `LA` / `O2`).
- **Critical ACWR Caveat (NSCA Ch. 2, pp. 22–23):** Do **not** use rolling-average ACWR as an injury-risk predictor or red warning badge due to mathematical coupling. Present 7d vs. 28d load **descriptively** alongside readiness.
- **Upgrade:** Add an optional 1–10 post-session RPE prompt (1 tap on Finish, skippable) to compute `sRPE`. Show **7-day vs. 28-day rolling load** in Wrap/Insights using neutral wording.

### 4. Endurance (`MAF 180` / Pace-at-HR) & Bodyweight Progressions *(Medium-High Impact — Maffetone; Overcoming Gravity)*
- **MAF Endurance:** Optional user `mafHr` (computed via `180 − age` + health category adjustment) and optional `avgHr` field on runs so users can track pace-at-HR (MAF test progression/plateau/regression) every 3–4 weeks, with optional weather/surface note.
- **Calisthenics / Bodyweight:** Support optional `holdSec` (isometrics), `tempo` (eccentrics), and `assistKg` / `addedKg` clearly flagged as measurable assistance vs. added load; show **density** (`volume / duration`) as an optional progression lens.

### 5. Volume Landmarks, Relative Load & Recovery *(Medium-High Impact — RP Hypertrophy; NSCA Ch. 2; Zatsiorsky)*
- **Current state:** `computeMuscleSetLandmarks` counts weekly sets per muscle group (with half-set helper counting).
- **Problem:** No user-tunable or adaptive landmark bands (`MEV`–`MRV`), no `Sets × Reps × %1RM` relative volume load (NSCA Ch. 2), no **joint/connective-tissue soreness** flag, and no explicit **deload/accumulation week** marker (Zatsiorsky two-factor model: performance emerges during unloading).
- **Upgrade:** Add optional per-muscle landmark ranges (seeded with sensible conservative defaults, clearly labeled *"est."* and editable by the user) + optional mesocycle week tag (`Accumulation` / `Deload` / `Peak` / `Maintenance`).

### 6. Objective Rest Period Guidance *(Medium Impact — Bompa Ch. 4)*
- **Current state:** Global `restPresetSec` (default 90 s) in `localStorage`.
- **Problem:** Heavy compound strength sets (`AL`, 1–5 reps) need 3–5 min ATP-CP recovery; isolations/metabolic sets need 60–90 s.
- **Upgrade:** Offer optional **per-exercise / per-modality rest suggestions** (e.g., 180 s heavy compound, 90 s accessory, 60 s boxing round rest) without overriding the user's chosen preset.

### 7. Readiness & Subjective Well-Being Check-In *(Medium Impact — Gabbett 2017 Fig. 1)*
- **Current state:** No pre-workout readiness or life-stress tracking.
- **Problem:** When performance drops with *low* training load, Gabbett's matrix warns to check sleep/stress/external factors rather than assuming overtraining.
- **Upgrade:** Optional 10-second pre-workout check (Sleep, Soreness, Energy, Stress — 1–5 taps, fully skippable, zero nagging) to contextualize Compare & Wrap insights.

---

## Part C: Core UX & Reliability Gaps (Verified in Code)

1. **`useSessionClock` `clockMode` is in-memory only:** If the app is killed mid-round during a boxing/HIIT interval timer or WOD stopwatch, `clockMode` resets to `null` even though `sessionStartedAt` is saved in the draft. *Fix:* Persist `clockMode` timestamp state (`startedAt`, `phaseEndsAt`, `round`, `phase`) in `localStorage` or the draft row.
2. **`useRestTimer` preset sync bug (minor):** On initial load or when `restPresetSec` changes, `startRestTimer` writes the closure's `restPresetSec` to `localStorage` even if called with a custom duration. Verify and decouple preset persistence from one-off timer starts.
3. **`useDraftPersistence` error handling:** `db.drafts.put(...)` is fire-and-forget without `.catch()` handling for IndexedDB quota/write failures. Add safe error surfacing so a silent write failure never loses a workout.
4. **Rest timer notification when screen locks:** Ensure scheduled rest alerts stay consistent with the active session notification when toggling between rest and rounds.

---

## Part D: Architecture & Improvement Proposal (Prioritized)

### Schema Evolution (`Dexie` v3 — 100% Backwards-Compatible)
No destructive changes to v1/v2 data. All new fields are **optional** and gracefully default to `null` for historical sessions:
- **Session additions:** `sessionRpe` (1–10 | null), `sRpeLoad` (computed `rpe × durationMin` | null), `readiness` (`{ sleep, soreness, energy, stress }` | null), `phaseTag` (`'accumulation' | 'deload' | 'peak' | 'maintenance' | null`), `energySystem` (`'AL' | 'LA' | 'O2' | 'mixed'`).
- **Item additions:** `orderIndex` (number), `supersetGroupId` (string | null), `plannedOrderIndex` (number | null), `jointNote` (optional flag).
- **Set additions:** `rir` (0–5+ | null), `setType` (`'straight' | 'warmup' | 'superset' | 'drop' | 'myorep'`).
- **New table (optional):** `mesocycles` (`++id, name, startDate, phase, weeksPlanned`) or keep lightweight phase metadata on `programs` to stay minimal.

### Recommended Rollout Phases

| Phase | Scope | Impact | Effort |
| --- | --- | --- | --- |
| **Phase 1 — Reliability & Zero-Friction Context** | Persist `clockMode` across app kill; `.catch()` draft write safety; save `orderIndex` on items + flag order-shift fatigue in Compare | High | Small |
| **Phase 2 — Cross-Sport Load & Readiness** | Optional post-session `RPE` (1–10) → `sRPE` load + 7d:28d rolling ACWR in Wrap; optional `AL`/`LA`/`O2` energy tag; optional 4-tap readiness check | High | Medium |
| **Phase 3 — Hypertrophy & Strength Precision** | Optional `RIR` + `setType` (`superset`/`drop`/`myorep`) on sets; rest timer smart suggestions by movement type; user-editable volume landmarks (`MEV`/`MAV`/`MRV`) & deload tag | Medium-High | Medium |

---

## Part E: Missing Data & Decisions Needed From You

Before I write any code, please clarify:

1. **Wearable / HR data:** Should Athix stay **100% manual / zero-wearable** (using `sRPE`, pace, rounds, and optional resting/avg HR for MAF tests), or do you plan to enter HR/HRV values manually (e.g., avg HR for TRIMP, morning HRR/HRV)?
2. **RIR vs. RPE preference:** For lifting sets, would you prefer optional **RIR** (`0–5` reps left, RP hypertrophy style), **RPE** (`6–10`, powerlifting style), or a toggle in Settings?
3. **Volume landmarks & defaults:** Do you want conservative starter `MEV`/`MRV` ranges shown (clearly labeled as estimates and editable), or only show raw weekly sets until you configure your own landmarks?
4. **Endurance (MAF) & Bodyweight (OG) fields:** Should we add optional `avgHr` + `mafHr` on runs and `holdSec` / `tempo` on calisthenics exercises?
5. **Which phase(s) do you approve** to implement first (Phase 1 only, Phase 1 + 2, or all 3)?
