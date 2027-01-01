/* Run from the source directory with node tests/analysis-test.js. */
'use strict';
const assert = require('node:assert/strict');
require('../dist/analysis.js');
require('../dist/plant.js');
const { compute } = globalThis.Analysis;
const near = (x, y, tol, label) => assert.ok(
  Math.abs(x - y) <= tol,
  `${label}: expected ${y} ± ${tol}, got ${x}`
);

// Published references from DTU thesis Tables 2 and 6. Gain margins and
// their frequency are the rounded values on bode_samme_tower.png.
const references = [
  // tower, Kp, Ki, wc, PM, rise, settling, overshoot, GM, w180
  [false, 906.71, 587.15, 3.885, 60.000, 0.3150, 3.2160, 14.932],
  [false, 105.20, 35.309, 0.55476, 60.508, 2.2769, 11.925, 20.583],
  [true, 148.9421, 55.8162, 0.7495, 60.001, 1.7160, 9.852, 19.663, 13.2, 1.97],
  [true, 165.53, 7.5068, 0.7464, 83.135, 2.3409, 7.9855, 1.8270, 13.5, 1.98]
];
function check([tower, kp, ki, wc, pm, rise, settling, overshoot, gm, w180]) {
  const r = compute({ tower, kp, ki });
  assert.equal(r.stable, true);
  assert.equal(r.finalValue, 1);
  assert.equal(r.phaseMargins.length, 1);
  near(r.wc, wc, 0.0005, 'gain crossing [rad/s]');
  near(r.pm, pm, 0.01, 'phase margin [deg]');
  near(r.rise, rise, 0.002, '10% to 90% rise time [s]');
  near(r.settling, settling, 0.002, '2% settling time [s]');
  near(r.overshoot, overshoot, 0.025, 'overshoot [percentage points]');
  if (tower) {
    near(r.gm, gm, 0.05, 'gain margin [dB]');
    near(r.w180, w180, 0.005, 'phase crossing [rad/s]');
    assert.equal(r.gainMargins.length, 1);
  } else {
    assert.equal(r.gm, Infinity);
    assert.ok(Number.isNaN(r.w180));
    assert.deepEqual(r.gainMargins, []);
  }
  assert.equal(r.step.length, 4001);
  assert.deepEqual(r.step[0], { t: 0, value: 0 });
  assert.ok(r.step.every(({ t, value }) => Number.isFinite(value) && (t <= r.settling || Math.abs(value - 1) <= 0.02)));
  assert.equal(r.bode[0].w, 0.01);
  assert.equal(r.bode.at(-1).w, 100);
  r.bode.forEach(({ w, db, phase }, i) => {
    assert.ok([w, db, phase].every(Number.isFinite));
    if (i > 0) {
      assert.ok(w > r.bode[i - 1].w);
      assert.ok(Math.abs(phase - r.bode[i - 1].phase) < 4);
    }
  });
  const result = { tower, kp, ki };
  for (const key of ['wc', 'pm', 'gm', 'w180', 'rise', 'settling', 'overshoot']) {
    result[key] = Number.isNaN(r[key]) ? '—' : +r[key].toFixed(7);
  }
  return result;
}
console.log('Rounded gains as printed in thesis Tables 2 and 6');
console.table(references.map(check));
console.log('Full-precision application presets');
console.table(references.map(([tower, , , ...expected], i) => {
  const { kp, ki } = Plant.presets[tower ? 'tower' : 'rigid'][i % 2];
  return check([tower, kp, ki, ...expected]);
}));

// Reusing the fast rigid controller on the tower model destabilizes a
// conjugate pole pair, as described in Chapter 7. There are three 0 dB
// crossings, so keeping only the highest frequency would hide the issue.
const reused = compute({ tower: true, kp: 906.71, ki: 587.15 });
assert.equal(reused.stable, false);
assert.equal(reused.phaseMargins.length, 3);
near(reused.pm, -31.7874957523, 1e-7, 'critical margin');
near(reused.gm, -3.621061918, 1e-7, 'negative gain margin');
assert.ok([reused.settling, reused.overshoot, reused.rise].every(Number.isNaN));

// Pure P, pure I, absent control, out-of-window crossovers, and long tails.
const pureP = compute({ tower: false, kp: 5, ki: 0 });
near(pureP.finalValue, 5 * 0.04535 / (0.4715 + 5 * 0.04535), 1e-14, 'proportional DC gain');
assert.ok(pureP.stable && Number.isNaN(pureP.pm) && pureP.gm === Infinity);
assert.equal(compute({ tower: true, kp: 0, ki: 600 }).gainMargins.length, 2);
assert.equal(compute({ tower: true, kp: 0, ki: 0 }).bode.length, 0);
const slow = compute({ tower: false, kp: 1, ki: 0.00001 });
assert.ok(slow.wc < 0.01 && slow.wc > 0 && Number.isNaN(slow.settling));
near(compute({ tower: true, kp: 149, ki: 2 }).settling, 70.77767056, 1e-4, 'settling after 40 s');
// Rigid loop with pure I hits the imaginary axis at Ki = a1*a0/b0.
const criticalKi = 10.05 * 0.4715 / 0.04535;
assert.ok(compute({ tower: false, kp: 0, ki: criticalKi * 0.999 }).stable);
assert.ok(!compute({ tower: false, kp: 0, ki: criticalKi }).stable);
assert.ok(!compute({ tower: false, kp: 0, ki: criticalKi * 1.001 }).stable);
assert.throws(() => compute({ tower: true, kp: -1, ki: 1 }), RangeError);
console.log('Linear reference, margin, stability and edge-case checks passed.');
