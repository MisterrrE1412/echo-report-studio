# Changelog

## v44 — 2026-12-21 · Rule engine refactor (AS / MS grading, QC check before export)

The grading rules now live in a pure engine, `rules/echo-rules.js`. It has no DOM access and is inlined into `index.html` between `ECHO-RULES:BEGIN` and `ECHO-RULES:END`. The UI adapter (the v44 module in `index.html`) only reads fields and shows results.

Run the tests with: `node --test tests/*.test.js`

### Regression case fixed
- **Input:** AV Vmax 1.4 m/s (actually the LVOT velocity), peak/mean gradient 21/10 mmHg, AVA 0.9 cm² by planimetry, DVI 0.65, SVi 36, mild AR, calcified cusps. MS from MAC: mean gradient 4.1 mmHg at HR 78, planimetry MVA 1.5 cm², PHT 82 ms.
- **Before:** "Mild AS" appeared in the same paragraph as "normal-flow low-gradient … CT calcium scoring may help", and MVA by PHT (2.68 cm²) was printed without any caveat.
- **Now:**
  - The AS heading reads Mild AS. There is no low-flow/low-gradient label and no CT suggestion.
  - The QC panel flags the Vmax vs peak-gradient mismatch and blocks export.
  - The MV text reads "MVA by PHT not used due to aortic regurgitation, degenerative (MAC) aetiology, discordance with planimetry".
  - MS is graded mild by mean gradient and heart rate.

### Rules changed
1. **Input consistency checks** (`checkAS`). These block export until the input is fixed or overridden with a reason, which is stored in `qcOverrideReason` / `qcOverrideHash`. An override becomes invalid if the warnings change.
   - Peak gradient vs 4 × Vmax²: flagged when the difference is more than 20%.
   - LVOT VTI must be lower than AV VTI, and LVOT velocity lower than AV velocity. DVI of 1 or more is flagged.
   - AV Vmax below 2.0 m/s while a stenosis grade is selected.
   - Missing LVEF, SVi, LVOT VTI or AV VTI when AS is present.
2. **AS primary grade** (`gradeAS`). A single severity value drives the heading, the report text, the conclusion tag and the recommendation.
   - Below 2.0 m/s with thickening or calcification: aortic sclerosis.
   - Mild: 2.0–2.9 m/s or mean gradient below 20 mmHg. (Previously mild started at 2.6 m/s.)
   - Moderate: 3.0–3.9 m/s or mean gradient 20–39 mmHg.
   - Severe: 4.0 m/s or more, or mean gradient 40 mmHg or more.
   - If Vmax does not match the peak gradient, the velocity derived from the peak gradient is used and a note is added.
3. **AVA source.** The continuity-equation AVA is primary. TTE planimetry is labelled "(planimetry, less reliable on TTE)" and never triggers discordance on its own. (Previously the planimetry AVA was used when no continuity AVA was entered.)
4. **DVI** is LVOT VTI / AV VTI, calculated automatically.
5. **Discordance** applies when AVA is below 1.0 cm² or AVAi below 0.6, with Vmax below 4 m/s and mean gradient below 40 mmHg:
   - DVI above 0.50: no discordance text; adds the note "Low AVA likely measurement error (check LVOT diameter)".
   - DVI 0.25–0.50: graded by gradients; the discordant AVA is noted.
   - DVI 0.25 or below: possible severe AS, then:
     - LVEF below 50%: classical low-flow low-gradient; dobutamine stress echo suggested.
     - LVEF 50% or more and SVi below 35: paradoxical low-flow low-gradient.
     - LVEF 50% or more and SVi 35 or more: normal-flow low-gradient.
     - The CT calcium score is suggested only in this branch, with a caveat when the aetiology is rheumatic.
   - DSE or CT results, when entered, resolve the severity.
   - The old `ASExtra.classify` / `sentence` / `briefTag` / `needsWorkup` now derive from the engine.
6. **MS** (`gradeMS`).
   - New fields: `msEtiology` (rheumatic / degenerative-MAC / other; MAC is selected automatically from MV morphology), `msRecentBmv` and `msGuideline`.
   - MVA hierarchy: planimetry first, then continuity/PISA, then PHT.
   - PHT is excluded, with the reasons printed, when any of these apply: AR present, AS moderate or worse, LVH (IVSd/LVPWd above 1.0 cm in men or 0.9 cm in women, or hypertrophy entered under wall thickness), recent BMV, degenerative/MAC aetiology, or a PHT MVA more than 0.5 cm² from planimetry.
   - Every place that printed the PHT MVA uses the engine text. The v42 PHT auto-fill is blocked when PHT is excluded.
   - Degenerative/MAC MS is graded by mean gradient and heart rate, and planimetry is flagged as limited.
   - Guideline selector:
     - ASE 2009: MVA above 1.5 mild, 1.0–1.5 moderate, below 1.0 severe; mean gradient below 5, 5–10, above 10 mmHg.
     - ACC/AHA 2020: MVA 1.5 or below is severe.
   - Heart rate is always reported with the mean gradient.
7. **Chamber labels.** LA area (A4C) above 20 cm² gives "Dilated" LA and a prompt for LAVI when no LAVI is entered. RA area above 18 cm² gives "Dilated" RA (unchanged).
8. **Mixed AS + MS** adds: "Gradients may be underestimated due to reduced forward flow; consider TEE if severity uncertain."
9. **v42 tally:** the AS peak-velocity mild band is now 2.0–2.9 m/s. The MVA-by-PHT row is blank when PHT is excluded.

### Tests
- `tests/echo-rules.test.js`:
  - the bug case (AS and MS)
  - each AS discordance branch, including DSE and CT resolution, the rheumatic caveat and planimetry-only
  - each PHT exclusion reason
  - the guideline selector
  - the consistency checks, chamber labels and the mixed note
- `tests/inline-sync.test.js` checks that the engine copy in `index.html` is identical to `rules/echo-rules.js`.
