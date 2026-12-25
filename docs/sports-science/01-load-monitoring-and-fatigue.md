# 01 — Load Monitoring & Fatigue Management

**Sources:**
- Gabbett TJ, Nassis GP, Oetter E, et al. (2017). *The athlete monitoring cycle: a practical guide to interpreting and applying training monitoring data.* Br J Sports Med, doi:10.1136/bjsports-2016-097298.
- Halson SL (2014). *Monitoring Training Load to Understand Fatigue in Athletes.* Sports Med (GSSI).

---

## 1. External vs. Internal Training Load (Halson 2014; Gabbett 2017)

| Dimension | Definition | Practical Metrics |
| --- | --- | --- |
| **External Load** | Work completed by the athlete, independent of internal physiological state | Weight × reps × sets (volume load / tonnage), distance, speed, power output, rounds completed, CMJ height, 3–6 s peak power |
| **Internal Load** | The athlete's physiological & perceptual response to that external work | Session-RPE, Heart Rate (HR), HR–RPE ratio, TRIMP, blood lactate, HR Recovery (HRR), HRV (Ln rMSSD), subjective wellness |

**Key rule:** Never interpret external load or internal load in isolation. The same external workload with a higher internal response signals fatigue or maladaptation; the same external workload with a lower internal response signals positive adaptation.

---

## 2. Core Quantitative Formulas

### 2.1 Session-RPE (Foster method — Halson §6.2)
$$\text{sRPE} = \text{RPE}_{1\text{--}10} \times \text{Duration (minutes)}$$
- Correlates strongly with summated HR zone scores ($r = 0.75\text{--}0.90$ in Foster; $r = 0.54\text{--}0.78$ in soccer; $r = 0.84$ in endurance).
- Advantage for Athix: **works 100% offline with zero wearables** and enables cross-sport load comparison (lifting, running, boxing, CrossFit, cardio) on a single arbitrary-unit (AU) scale.
- Limitation: Pure RPE alone has moderate validity vs. HR ($r=0.62$), lactate ($r=0.57$), and $\dot{V}O_{2\max}$ ($r=0.64$), and is less accurate during very short high-intensity drills.

### 2.2 TRIMP Variants (Halson §6.5) — Optional Wearable / HR Extension
1. **Banister TRIMP:** Uses duration + $\text{HR}_{\text{rest}}$, $\text{HR}_{\text{max}}$, and $\text{HR}_{\text{avg}}$.
2. **Edwards TRIMP:** Accumulated minutes in 5 arbitrary HR zones × zone weighting factor (1–5).
3. **Lucia TRIMP:** Minutes in 3 HR zones anchored to individual lactate threshold / OBLA.
4. **iTRIMP:** Individualized exponential HR weighting (best fit for velocity changes in running/soccer, requires lactate profiling).

### 2.3 Training Stress Score (TSS) & Rolling Averages (Halson §10.1)
- Conceptually modeled after HR TRIMP using power/pace.
- Benchmark: **1 hour at Functional Threshold Power (FTP) = 100 TSS.**
- Track both **short-term rolling average** (acute / fatigue, typically 7 days) and **long-term rolling average** (chronic / fitness, typically 28 days).

### 2.4 Autonomic Markers (Optional Wearable Inputs — Halson §6.8–6.9)
- **HR Recovery (HRR):** $\text{HR}_{\text{end}} - \text{HR}_{60\text{s post-exercise}}$ (commonly 30 s to 2 min window). Improves with fitness, decreases with accumulated fatigue (conflicting evidence in overreaching).
- **HRV (`Ln rMSSD`):** Natural log of the root mean square of successive R–R differences (Plews et al.). Use **7-day rolling averages**, not single-day snapshots, because day-to-day noise is high.

### 2.5 HR-to-RPE & Lactate-to-RPE Ratios (Halson §6.4, §6.7)
- Comparing internal physiological markers against perceptual effort at a *fixed submaximal workload* distinguishes normal adaptation from fatigue (e.g., suppressed submaximal HR paired with elevated RPE indicates non-functional fatigue).

### 2.6 Biochemical / Hormonal Markers (Halson §6.10)
- CK, salivary cortisol/testosterone, and sIgA are **not justified** for routine monitoring due to high variability, poor temporal coupling with recovery, cost, and impracticality.

---

## 3. Statistical Interpretation: Individual Meaningful Change (Gabbett 2017; Halson §8–9)

Traditional null-hypothesis testing ($p < 0.05$) fails on individual athletes ($n = 1$) because small meaningful changes get dismissed. Use:
- **Standard Deviation (SD) & z-scores:** How far today deviates from the athlete's own rolling baseline.
- **Smallest Worthwhile Change (SWC) / MCID:** Threshold for a *practically meaningful* positive or negative change (commonly $0.2 \times \text{between-athlete SD}$, or individual rolling baseline SD bands for single-athlete tracking).
- Always prioritize **intra-individual longitudinal baselines** over population norms.

---

## 4. The 4-Step Athlete Monitoring Cycle (Gabbett 2017, Figure 1)

| Step | Core Question | Matrix / Interpretation | Action |
| --- | --- | --- | --- |
| **1. External Workload** | How much work was done? | Compare actual vs. planned work | Proceed to Step 2 |
| **2. Internal Workload** | How did the body respond? | High ext + High int → **Decrease Load**; Low ext + High int → **Maladaptation**; High ext + Low int → **Adaptation**; Low ext + Low int → **Increase Load** | Proceed to Step 3 |
| **3. Perceptual Well-Being** | Is the athlete coping? | Poor well-being + **Low** load → **Investigate external life stressors** (sleep, stress, travel); Poor well-being + **High** load → **Decrease Workload**; Good + Low → **Increase Workload**; Good + High → **Continue** | Proceed to Step 4 |
| **4. Readiness to Train** | Prepared for the next stimulus? | Combine perceptual well-being + objective readiness (CMJ, 3–6 s erg, HRR): Good/Good → **Ready**; Poor/Good → **Mental prep**; Good/Poor → **Physical prep**; Poor/Poor → **Extra recovery** | Adjust next session |

**Design philosophy:** Monitoring should **support decisions, not replace athlete feel** — and should *not* automatically lock users out of training. Offer actionable options (extra recovery, mental/physical prep, reduced load) without guilt-inducing messaging.

---

## 5. Sustainable Monitoring System Principles (Halson §6.11, §11)

- Keep subjective questionnaires **short** (sleep, soreness, fatigue/stress, mood/motivation) to prevent questionnaire fatigue.
- Note that subjective diaries can be manipulated or misestimated; pair them with objective training metrics.
- Build a system that is easy to collect, intuitive to visualize, gives timely feedback, and minimizes user burden.
