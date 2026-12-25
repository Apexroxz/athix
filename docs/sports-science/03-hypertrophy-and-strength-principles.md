# 03 — Hypertrophy & Strength Principles (RP Framework)

**Sources:**
- Israetel M, Hoffmann J, Davis M, Feather J. *Scientific Principles of Hypertrophy Training* (Renaissance Periodization).
- Israetel M, Hoffmann J, Smith CW. *Scientific Principles of Strength Training with Applications to Powerlifting* (Renaissance Periodization / Juggernaut).

---

## 1. Seven Core Principles

1. **Specificity:** Directed adaptation, modality compatibility (strength vs. hypertrophy vs. endurance), and minimizing unnecessary competing stressors.
2. **Overload:** Progressive challenge over time via load, reps, sets, or proximity to failure — *not* random fatigue.
3. **Fatigue Management:** Balance stimulus against systemic and local fatigue; use deloads and active rest before overreaching becomes counterproductive.
4. **SRA (Stimulus–Recovery–Adaptation):** Every muscle and system recovers on its own timescale. Train a muscle again as it reaches supercompensation, not while deeply suppressed.
5. **Variation:** Rotate exercises, rep ranges, and modalities systematically to avoid adaptive resistance and overuse injuries.
6. **Phase Potentiation:** Sequence phases so each builds the foundation for the next (e.g., Hypertrophy → Strength → Peaking; Resensitization between blocks).
7. **Individualization:** Volume landmarks, fatigue tolerance, and recovery rates differ per person and shift with training age.

---

## 2. Relative Effort: RIR & Effective Reps

- **RIR (Reps in Reserve):** Reps remaining before technical/muscular failure (e.g., `2 RIR` = stop with 2 clean reps left; `0 RIR` = next rep fails).
- **Effective reps:** The last ~5 reps approaching failure (`≤ 5 RIR`) recruit the largest, highest-threshold motor units regardless of load within the **30%–85% 1RM** tension-stimulus range.
- **Hypertrophy implication:** Straight sets should generally stay within **30%–85% 1RM** and **0–5 RIR**. Dipping below ~5 reps reduces per-set hypertrophy efficiency; pushing above 85% 1RM adds disproportionate axial/CNS fatigue relative to hypertrophy.

---

## 3. Volume Landmarks (Per Muscle Group, Per Week)

| Landmark | Abbreviation | Meaning |
| --- | --- | --- |
| **Maintenance Volume** | **MV** | Minimum sets/week needed to preserve existing muscle mass |
| **Minimum Effective Volume** | **MEV** | Lowest volume that starts producing measurable growth |
| **Maximum Adaptive Volume** | **MAV** | Volume zone yielding the highest growth rate (shifts upward across a mesocycle) |
| **Maximum Recoverable Volume** | **MRV** | Ceiling beyond which recovery fails and gains stall or regress |

- **Mesocycle rule:** Start an accumulation block near **MEV**, progress volume/load across weeks toward **MAV/MRV**, then **deload** before resetting near the new MEV.
- **Volume > Load (within 30%–85% 1RM):** Once load sits in the effective tension range, weekly hard working sets predict hypertrophy more reliably than absolute load alone.

---

## 4. Exercise Selection Metrics: Compounds, Isolations, RSM & SFR

- **Compounds** deliver broader stimulus across more muscles in fewer sets, but carry higher **axial/systemic fatigue**.
- **Isolations** let you add targeted volume to a lagging muscle even when synergists (e.g., lower back) are already near MRV (e.g., leg curls when squats/RDLs have maxed out low-back recovery).
- **Stimulus-to-Fatigue Ratio (SFR):** Prefer movements and variants that deliver high raw stimulus magnitude (RSM) relative to joint, connective-tissue, and systemic fatigue.

---

## 5. Set Structure & Counting Rules

- **Straight sets:** Cornerstone (~⅔ to ¾ of total working sets in a typical hypertrophy block).
- **Supersets, Myoreps, Drop sets, Giant sets:** Time-efficient metabolic/volume tools.
  - Giant/marathon sets (fixed total-rep goal, stopping early mini-sets at 5–0 RIR) are especially helpful for beginners who struggle to judge RIR.
  - For analytics, **do not naively equate one drop set or myorep mini-set with a full straight working set** without flagging the set type.

---

## 6. Intra-Session Fatigue & Exercise Order

- Performing a high-skill, heavy compound lift **later in a session** (e.g., Squats **4th** instead of **1st**) introduces substantial central and local fatigue.
- Comparing a fatigued 4th-position set directly against a fresh 1st-position session creates **false "regression" alerts** and bad progression advice.
- **Software implication:** Store `orderIndex` (and compare/flag when exercise order shifts significantly relative to the previous session).

---

## 7. Concurrent Training & Cross-Sport Interference

- Combining heavy lifting with high-volume running, boxing, or CrossFit adds **systemic fatigue** and **local interference** (especially lower-body running/plyometrics vs. squats/deadlifts).
- Mitigate by separating conflicting sessions where feasible, tracking cross-sport load on a shared internal scale (**Session-RPE**), and monitoring subjective recovery rather than looking only at lifting tonnage.

---

## 8. Deloading & Autoregulation

- **Accumulation : Deload:** Typically 3–6 weeks accumulation followed by a **deload week** (~50% volume, reduced relative effort/RIR) when performance dips across multiple sessions, joint pain rises, or fatigue accumulates.
- **Never suggest adding weight after a deload or fatigue-induced lower session.**
