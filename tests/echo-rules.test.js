// Unit tests for rules/echo-rules.js — run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules/echo-rules.js');

/* ---------- Regression: the reported bug case ---------- */
const BUG_AS = { vmax: 1.4, peak: 21, mean: 10, areaCont: null, areaPlan: 0.9, bsa: 0.9 / 0.48, dviEntered: 0.65, svi: 36, ef: 60, calcified: true, sex: 'Male' };
const BUG_MS = { mean: 4.1, hr: 78, areaPlan: 1.5, pht: 82, etiology: 'degenerative', arPresent: true, asSeverity: 'Mild', lvh: false, recentBmv: false };

test('bug case: AS graded mild, no NFLG label, no CT suggestion', () => {
  const r = R.gradeAS(BUG_AS);
  assert.equal(r.severity, 'Mild');
  assert.equal(r.category, null);
  assert.equal(r.suggestCT, false);
  assert.ok(!/normal-flow|low-gradient|low-flow|\bCT\b|calcium scor/i.test(r.text + ' ' + r.notes.join(' ')), 'no LFLG / CT wording');
  assert.ok(r.reasons.some(x => /planimetry, less reliable on TTE/.test(x)));
});

test('bug case: consistency check flags Vmax / peak gradient mismatch and Vmax <2 with a grade', () => {
  const w = R.checkAS({ asPresent: true, asSeverity: 'Mild', vmax: 1.4, peak: 21, mean: 10, dvi: 0.65, ef: 60, svi: 36 });
  const ids = w.map(x => x.id);
  assert.ok(ids.includes('as-peak-vmax'));
  assert.ok(ids.includes('as-low-vmax'));
  assert.ok(w.every(x => x.level === 'block'));
});

test('bug case: MVA by PHT excluded with reasons; MS graded by gradient (MAC)', () => {
  const r = R.gradeMS(BUG_MS);
  assert.equal(r.phtUsed, false);
  assert.ok(r.phtExcluded.includes('aortic regurgitation'));
  assert.ok(r.phtExcluded.includes('degenerative (MAC) aetiology'));
  assert.ok(r.phtExcluded.some(x => /discordance with planimetry/.test(x)));
  assert.match(r.phtText, /^MVA by PHT not used due to/);
  assert.equal(r.severity, 'Mild');
  assert.equal(r.basis, 'gradient');
  assert.equal(r.mva, 1.5);
});

/* ---------- Consistency checks ---------- */
test('checks: LVOT VTI ≥ AV VTI and DVI ≥1 are blocked', () => {
  const w = R.checkAS({ asPresent: true, lvotVti: 30, avVti: 25, dvi: 1.2, ef: 60, svi: 40 });
  assert.ok(w.some(x => x.id === 'as-lvot-vti'));
  assert.ok(w.some(x => x.id === 'as-dvi'));
});
test('checks: missing required fields listed', () => {
  const w = R.checkAS({ asPresent: true, vmax: 3.2, peak: 41 });
  const m = w.find(x => x.id === 'as-missing');
  assert.ok(m && /LVEF/.test(m.msg) && /SVi/.test(m.msg) && /LVOT VTI/.test(m.msg) && /AV VTI/.test(m.msg));
});
test('checks: consistent data gives no warnings', () => {
  assert.deepEqual(R.checkAS({ asPresent: true, asSeverity: 'Moderate', vmax: 3.5, peak: 49, mean: 30, lvotVti: 20, avVti: 70, dvi: 0.29, ef: 60, svi: 40 }), []);
});
test('checks: nothing when AS not present', () => {
  assert.deepEqual(R.checkAS({ asPresent: false, vmax: 1.4, peak: 21 }), []);
});

/* ---------- AS primary grading ---------- */
test('AS: sclerosis when Vmax <2.0 with calcification and no gradient grade', () => {
  const r = R.gradeAS({ vmax: 1.6, calcified: true });
  assert.equal(r.severity, null); assert.equal(r.basis, 'sclerosis'); assert.equal(r.label, 'aortic sclerosis');
});
test('AS: Vmax <2.0 with calcification and low mean gradient stays sclerosis (not mild)', () => {
  const r = R.gradeAS({ vmax: 1.6, peak: 10, mean: 5, calcified: true });
  assert.equal(r.severity, null); assert.equal(r.basis, 'sclerosis');
});
test('AS: Vmax inconsistent with peak gradient is replaced by velocity from peak gradient', () => {
  const r = R.gradeAS({ vmax: 1.4, peak: 21, mean: 10, calcified: true });
  assert.equal(r.severity, 'Mild');
  assert.ok(r.notes.some(x => /does not match peak gradient/.test(x)));
});
test('AS: mild / moderate / severe thresholds', () => {
  assert.equal(R.gradeAS({ vmax: 2.5, mean: 15 }).severity, 'Mild');
  assert.equal(R.gradeAS({ vmax: 3.4, mean: 25 }).severity, 'Moderate');
  assert.equal(R.gradeAS({ vmax: 4.1, mean: 45 }).severity, 'Severe');
  assert.equal(R.gradeAS({ vmax: 3.8, mean: 41 }).severity, 'Severe');
});

/* ---------- AS discordance branches ---------- */
const DISC = { vmax: 3.3, mean: 28, areaCont: 0.8, bsa: 1.8 };
test('discordance: DVI >0.50 → no discordance text, measurement-error note', () => {
  const r = R.gradeAS({ ...DISC, lvotVti: 22, avVti: 40, ef: 60, svi: 40 });
  assert.equal(r.discordance, 'dvi-normal'); assert.equal(r.severity, 'Moderate'); assert.equal(r.category, null);
  assert.ok(r.notes.some(x => /Low AVA likely measurement error \(check LVOT diameter\)/.test(x)));
  assert.equal(r.suggestCT, false);
});
test('discordance: DVI 0.25–0.50 → graded by gradients, discordant AVA note', () => {
  const r = R.gradeAS({ ...DISC, dviEntered: 0.35, ef: 60, svi: 40 });
  assert.equal(r.discordance, 'dvi-intermediate'); assert.equal(r.severity, 'Moderate');
  assert.ok(r.notes.some(x => /Discordant AVA/.test(x))); assert.equal(r.suggestCT, false);
});
test('discordance: DVI ≤0.25 + LVEF <50 → classical LFLG, suggest DSE (no CT)', () => {
  const r = R.gradeAS({ ...DISC, dviEntered: 0.22, ef: 35, svi: 28 });
  assert.equal(r.category, 'classic'); assert.equal(r.severity, null); assert.equal(r.suggestDSE, true); assert.equal(r.suggestCT, false);
  assert.match(r.text, /Classical low-flow, low-gradient/);
});
test('discordance: classical LFLG resolved by DSE (true severe and pseudo-severe)', () => {
  assert.equal(R.gradeAS({ ...DISC, dviEntered: 0.22, ef: 35, svi: 28, dse: { ava: 0.85, mg: 43 } }).severity, 'Severe');
  assert.equal(R.gradeAS({ ...DISC, dviEntered: 0.22, ef: 35, svi: 28, dse: { ava: 1.2, mg: 30 } }).severity, 'Moderate');
});
test('discordance: DVI ≤0.25 + LVEF ≥50 + SVi <35 → paradoxical LFLG, suggest CT', () => {
  const r = R.gradeAS({ ...DISC, dviEntered: 0.22, ef: 60, svi: 30 });
  assert.equal(r.category, 'paradoxical'); assert.equal(r.suggestCT, true);
  assert.ok(r.notes.some(x => /CT aortic valve calcium/.test(x)));
});
test('discordance: DVI ≤0.25 + LVEF ≥50 + SVi ≥35 → NFLG, suggest CT; CT resolves by sex', () => {
  const r = R.gradeAS({ ...DISC, dviEntered: 0.24, ef: 60, svi: 40 });
  assert.equal(r.category, 'nflg'); assert.equal(r.suggestCT, true);
  assert.equal(R.gradeAS({ ...DISC, dviEntered: 0.24, ef: 60, svi: 40, sex: 'Female', ca: 1300 }).severity, 'Severe');
  assert.equal(R.gradeAS({ ...DISC, dviEntered: 0.24, ef: 60, svi: 40, sex: 'Male', ca: 1300 }).severity, 'Moderate');
});
test('discordance: rheumatic aetiology adds CT caveat', () => {
  const r = R.gradeAS({ ...DISC, dviEntered: 0.22, ef: 60, svi: 30, rheumatic: true });
  assert.ok(r.notes.some(x => /Rheumatic aetiology: CT calcium score may underestimate/.test(x)));
});
test('discordance: planimetry alone never triggers discordance', () => {
  const r = R.gradeAS({ vmax: 3.2, mean: 25, areaPlan: 0.7, dviEntered: 0.2, ef: 60, svi: 30 });
  assert.equal(r.discordance, null); assert.equal(r.category, null); assert.equal(r.severity, 'Moderate');
});
test('discordance: continuity AVA low but no DVI → no LFLG label, ask for VTIs', () => {
  const r = R.gradeAS({ ...DISC, ef: 60, svi: 40 });
  assert.equal(r.discordance, 'no-dvi'); assert.equal(r.category, null); assert.equal(r.suggestCT, false);
});
test('AVAi <0.6 alone can define discordance', () => {
  const r = R.gradeAS({ vmax: 3.2, mean: 25, areaCont: 1.05, bsa: 2.0, dviEntered: 0.4 });
  assert.equal(r.discordance, 'dvi-intermediate');
});

/* ---------- PHT exclusion, one per reason ---------- */
const MS = { mean: 8, hr: 70, pht: 180, etiology: 'rheumatic' };
const excl = (extra, re) => { const r = R.gradeMS({ ...MS, ...extra }); assert.equal(r.phtUsed, false); assert.ok(r.phtExcluded.some(x => re.test(x)), r.phtExcluded.join('|')); assert.match(r.phtText, /not used due to/); };
test('PHT used when no exclusion applies', () => { const r = R.gradeMS(MS); assert.equal(r.phtUsed, true); assert.equal(r.mvaSource, 'PHT'); assert.equal(r.severity, 'Moderate'); });
test('PHT excluded: AR present', () => excl({ arPresent: true }, /aortic regurgitation/));
test('PHT excluded: AS ≥ moderate', () => excl({ asSeverity: 'Moderate' }, /moderate aortic stenosis/));
test('PHT excluded: LVH / abnormal compliance', () => excl({ lvh: true }, /LV hypertrophy/));
test('PHT excluded: recent BMV', () => excl({ recentBmv: true }, /balloon mitral valvotomy/));
test('PHT excluded: degenerative / MAC', () => excl({ etiology: 'degenerative' }, /MAC/));
test('PHT excluded: differs from planimetry by >0.5 cm²', () => excl({ areaPlan: 0.7 }, /discordance with planimetry/));
test('PHT not excluded when close to planimetry', () => { const r = R.gradeMS({ ...MS, areaPlan: 1.1 }); assert.equal(r.phtUsed, true); assert.equal(r.mvaSource, 'planimetry'); });

/* ---------- MS guideline selector ---------- */
test('MS guideline: ASE 2009 vs ACC/AHA 2020', () => {
  assert.equal(R.gradeMS({ areaPlan: 1.3, mean: 7, hr: 70, etiology: 'rheumatic', guideline: 'ASE2009' }).severity, 'Moderate');
  assert.equal(R.gradeMS({ areaPlan: 1.3, mean: 7, hr: 70, etiology: 'rheumatic', guideline: 'ACCAHA2020' }).severity, 'Severe');
  assert.equal(R.gradeMS({ areaPlan: 1.8, mean: 4, hr: 70, etiology: 'rheumatic', guideline: 'ACCAHA2020' }).severity, 'Mild');
});
test('MS: heart rate always reported with mean gradient', () => {
  assert.ok(R.gradeMS({ mean: 6, hr: 72 }).reasons.some(x => /at HR 72 bpm/.test(x)));
  assert.ok(R.gradeMS({ mean: 6 }).notes.some(x => /Record heart rate/.test(x)));
});

/* ---------- Chamber labels and mixed note ---------- */
test('LA area >20 → dilated + LAVI prompt; RA area >18 → dilated', () => {
  const c = R.chamberLabels({ laArea: 22, raArea: 19 });
  assert.equal(c.la, 'Dilated'); assert.equal(c.laPrompt, true); assert.equal(c.ra, 'Dilated');
  assert.equal(R.chamberLabels({ laArea: 22, lavi: 40 }).laPrompt, false);
  assert.equal(R.chamberLabels({ laArea: 18, raArea: 15 }).la, null);
});
test('mixed AS + MS note', () => {
  assert.match(R.mixedNote({ asPresent: true, msPresent: true }), /Gradients may be underestimated|gradients may be underestimated/);
  assert.equal(R.mixedNote({ asPresent: true, msPresent: false }), '');
});

/* ---------- v45: plausibility and consistency (A1–A5) ---------- */
test('A1 ranges: unit slips are blocked with a suggested value; plausible values pass', () => {
  const w = R.checkRanges({ tr: 2.8, avstenvmax: 140, ivsd: 11, maxwall: 1.8, ef: 55, tapse: 2.1 });
  const ids = w.map(x => x.id).sort();
  assert.deepEqual(ids, ['range-avstenvmax', 'range-ivsd', 'range-maxwall', 'range-tr']);
  assert.match(w.find(x => x.id === 'range-tr').msg, /did you mean 280 cm\/s/);
  assert.ok(w.every(x => x.level === 'block' && x.ms && x.msg));
});
test('A2 LVOT diameter outside 1.6–2.6 cm warns (not blocks)', () => {
  const w = R.checkConsistency({ calcLvotD: 2.9 });
  assert.equal(w[0].id, 'lvot-d'); assert.equal(w[0].level, 'warn');
  assert.equal(R.checkConsistency({ calcLvotD: 2.1 }).length, 0);
});
test('A3 mean ≥ peak gradient is blocked; odd ratio warns', () => {
  assert.equal(R.checkConsistency({ avstenpeak: 30, avstenmean: 35 })[0].id, 'avsten-mean-peak');
  assert.equal(R.checkConsistency({ avstenpeak: 64, avstenmean: 15 })[0].id, 'avsten-mean-ratio');
  assert.equal(R.checkConsistency({ avstenpeak: 64, avstenmean: 38 }).length, 0);
});
test('A4 RVol vs EROA × VTI and EROA vs PISA', () => {
  const w = R.checkConsistency({ mvregeroa: 0.4, mvregrvol: 30, calcMrVti: 150 });
  assert.ok(w.some(x => x.id === 'mvreg-rvol'));
  assert.equal(R.checkConsistency({ mvregeroa: 0.4, mvregrvol: 60, calcMrVti: 150 }).length, 0);
  const p = R.checkConsistency({ mvregeroa: 0.8, calcMrPisaR: 0.8, calcMrVa: 40, calcMrVmax: 5 });
  assert.ok(p.some(x => x.id === 'mvreg-pisa'));
});
test('A4 manual regurgitation grade at the opposite end of quantitative parameters is blocked', () => {
  const sev = R.checkConsistency({ mvregState: 'present', mvregSeverity: 'Severe', mvregeroa: 0.1, mvregvc: 0.2 });
  assert.ok(sev.some(x => x.id === 'mvreg-grade' && x.level === 'block'));
  const mild = R.checkConsistency({ avregState: 'present', avregSeverity: 'Mild', avregvc: 0.7, avregpht: 180 });
  assert.ok(mild.some(x => x.id === 'avreg-grade'));
  assert.equal(R.checkConsistency({ mvregState: 'present', mvregSeverity: 'Moderate', mvregeroa: 0.1 }).length, 0);
  assert.equal(R.checkConsistency({ mvregState: 'present', mvregSeverity: 'Severe', mvregeroa: 0.1, mvregvc: 0.8 }).length, 0, 'mixed parameters are not blocked');
});
test('A5 TR gradient vs velocity, TR with "no measurable TR", RAP vs IVC, PASP vs TR + RAP', () => {
  assert.ok(R.checkConsistency({ tr: 300, trGradient: 20 }).some(x => x.id === 'tr-grad'));
  assert.ok(R.checkConsistency({ tr: 300, notr: 'No measurable TR jet' }).some(x => x.id === 'tr-none'));
  assert.ok(R.checkConsistency({ rap: 3, ivc: 2.5, collapse: 'le', ivcmode: 'Spontaneously breathing' }).some(x => x.id === 'rap-ivc'));
  assert.equal(R.checkConsistency({ rap: 15, ivc: 2.5, collapse: 'le', ivcmode: 'Spontaneously breathing' }).length, 0);
  assert.ok(R.checkConsistency({ paspDirect: 60, tr: 300, rap: 3 }).some(x => x.id === 'pasp'));
  assert.equal(R.checkConsistency({ paspDirect: 39, tr: 300, rap: 3 }).length, 0);
});
test('manual stenosis grade ≥2 grades from the measurements is blocked', () => {
  assert.equal(R.checkStenosisGrade('Severe', 'Mild', 'avsten', 'Aortic stenosis', 'Aortic stenosis').length, 1);
  assert.equal(R.checkStenosisGrade('Moderate', 'Mild', 'avsten', 'AS', 'AS').length, 0);
  assert.equal(R.checkStenosisGrade('Moderate', null, 'avsten', 'AS', 'AS').length, 1);
});
test('all AS warnings carry a Malay message', () => {
  const w = R.checkAS({ asPresent: true, asSeverity: 'Mild', vmax: 1.4, peak: 21 });
  assert.ok(w.length && w.every(x => typeof x.ms === 'string' && x.ms.length > 10));
});

test('A5 low TR velocity (<1.8 m/s) warns to re-check the envelope', () => {
  const w = R.checkConsistency({ tr: 140 });
  assert.equal(w.length, 1); assert.equal(w[0].id, 'tr-low'); assert.equal(w[0].level, 'warn');
  assert.equal(R.checkConsistency({ tr: 250 }).length, 0);
});
