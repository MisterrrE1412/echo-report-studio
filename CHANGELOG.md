# Changelog

## v49 — 2026-12-31 · Smaller section titles
- Findings section summaries and valve card titles: 24px → 19px serif, row padding 22/28 → 16/24px.

## v48 — 2026-12-29 · Joy theme (screen only)
- Theme layer `<style id="joy-theme">` (source: Joy dashboards style) inside `@media screen`. It sets neutrals, a single teal accent (900/600/100/50), radii 20/12, soft shadows on light cards only, a flat deep Generate button, and Newsreader for titles with Inter for everything else (self-hosted in `fonts/`, OFL, and precached by sw.js).
- No markup or logic changes; print/PDF are unaffected.
- Fixed the missing Patient/Echo card icons: `nth-of-type` was miscounted after the planner became a `<section>`.

## v47 — 2026-12-29 · Tidier valve cards
- Layout only, no change to report logic. The role tag moves into the card header, and the Normal valve button and Visualization share one toolbar.
- Lesion blocks use an auto-fit 2-column grid that becomes 1 column when a lesion detail is open.
- The optional panels (Appearance, Prosthetic, Free text) are grouped into `.valve-more`.

## v46 — 2026-12-22 · Amyloid IWT score only when suspected
- The IWT score sentence for LV wall ≥12 mm goes into the report only when IWT ≥8 or at least one amyloid red flag is present. Otherwise it is shown only in the LV live panel (`assess().P`), marked as not included in the report.
- LVEF wording: when LVEF is ≥50% but below the ASE 2015 sex-specific normal (≥54% women, ≥52% men), the "mildly reduced" grade is kept and the reference is stated (`efGreyNote`).
- QC `tr-low` (warn): TR Vmax 1.0–1.79 m/s → re-check the envelope; incomplete TR underestimates RVSP. Test added (43 total).

## v45 — 2026-12-21 · Study plan → measurement guide · wider QC

### Study plan leads to the measurements
- When a study guide is chosen, a guide dock opens and jumps to the first measurement field. Each step shows the image/view, the Doppler mode, how to obtain it, and an orientation sketch.
- The guide covers every protocol, and each acquisition step is mapped to its exact field ids (`STEP_FIELDS`). Per-field image and how-to text (`G`) is bilingual; the existing field teaching notes are used when no specific text exists.
- Fields in the plan carry a "📋 Plan" badge. Focusing one shows an inline image + how-to card.
- When a step's fields are all filled, the checklist status becomes "Acquired / reviewed" and the guide moves to the next pending step. Auto-advance can be switched off and the setting is remembered on the device.
- Gates are explained in the guide:
  - A valve lesion must be marked "Present" (the guide offers a button).
  - Diastolic numbers open only after the study population and the matching criterion are chosen.
- Restoring a draft shows the guide minimised and does not jump.

### QC (engine: `checkRanges`, `checkConsistency`, `checkStenosisGrade`)
1. **A1 plausible ranges** (`RANGES`, base units): a value outside the range blocks export and suggests ×10 / ×100 / ÷10 / ÷100 when that falls in range. Typical cases are TR 2.8 in cm/s, IVSd 11 cm and AV Vmax 140 m/s.
2. **A2 LVOT diameter** outside 1.6–2.6 cm gives a warning (non-blocking).
3. **A3 gradients**:
   - Mean ≥ peak blocks export.
   - A mean/peak ratio below 0.35 or above 0.8 gives a warning.
   - PV peak gradient vs 4 × Vmax² blocks when the difference is more than 20%.
4. **A4 regurgitation** (MR/AR/TR):
   - RVol vs EROA × VTI differing by more than 25% gives a warning.
   - EROA vs 2πr² × Va / Vmax differing by more than 25% gives a warning.
   - A selected grade of moderate-to-severe or severe when every quantitative parameter is in the mild range blocks export.
   - A selected grade of mild-to-moderate or lower when every quantitative parameter is in the severe range blocks export.
   - ASE 2017 cut-offs; AR PHT is inverted.
5. **A5 right heart**:
   - TR gradient vs 4 × V² differing by more than 20% blocks export.
   - TR entered with "No measurable TR" selected blocks export.
   - RAP outside the IVC-derived range (≤2.1 cm and >50% collapse → 0–5; >2.1 cm and ≤50% → 10–20; otherwise 5–10) gives a warning.
   - PASP differing from TR gradient + RAP by more than 10 mmHg gives a warning.
6. **Manual AS/MS grade** two or more grades away from the engine grade blocks export. This is skipped when inputs are inconsistent or the AS is discordant (DVI ≤0.25).
7. **Levels**:
   - block: red; export is gated.
   - warn: amber; export is not gated.
   - info: grey.
8. **UI**:
   - Affected fields are outlined.
   - Section tabs and valve tabs show a ⚠ count.
   - "Go to field" opens the right valve or section.
   - All messages are available in BM and EN.

### Tests
- 8 new tests cover A1–A5, manual grade conflicts and the Malay messages. Total: 42.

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
