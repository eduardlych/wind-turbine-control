/*
 * Continuous small-signal loop at 17.24 m/s, 19.38 deg and 12.1 rpm.
 * E. Lych, DTU, 26 June 2026, Eqs. (49), (100), Tables 2 and 6.
 * The pitch actuator is already included. Gp = -G for negative feedback.
 * Polynomial coefficients are stored in ASCENDING powers throughout.
 */
(() => {
  'use strict';
  const RAD_TO_DEG = 180 / Math.PI;
  const rigid = { num: [0.04535], den: [0.4715, 10.05, 1] };
  const flexible = { num: [0.1879, -0.00211, 0.04535], den: [1.954, 41.79, 6.457, 10.23, 1] };

  function add(a, b, weight = 1) {
    return Array.from({ length: Math.max(a.length, b.length) },
      (_, i) => (a[i] ?? 0) + weight * (b[i] ?? 0));
  }
  function multiply(a, b) {
    const p = Array(a.length + b.length - 1).fill(0);
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < b.length; j++) p[i + j] += a[i] * b[j];
    }
    return p;
  }
  function horner(p, x) {
    let v = 0;
    for (let i = p.length - 1; i >= 0; i--) v = v * x + p[i];
    return v;
  }

  // Isolate positive roots between stationary points, including a tangent
  // contact. This also finds crossovers outside the displayed Bode window.
  function positiveRoots(p) {
    while (p.length && p[p.length - 1] === 0) p.pop();
    while (p.length && p[0] === 0) p.shift();
    const degree = p.length - 1;
    if (degree < 1) return [];
    if (degree === 1) return -p[0] / p[1] > 0 ? [-p[0] / p[1]] : [];
    const critical = positiveRoots(p.slice(1).map((v, i) => (i + 1) * v));
    const absP = p.map(Math.abs);
    const bound = 1 + Math.max(...absP.slice(0, -1)) / absP[degree];
    const roots = [];
    let left = 0, fl = p[0];
    for (const right of [...critical.filter(x => x < bound), bound]) {
      let fr = horner(p, right);
      if (Math.abs(fr) <= 1e-14 * horner(absP, right)) {
        roots.push(right);
        fr = 0;
      } else if (fl * fr < 0) {
        let a = left, b = right;
        for (let j = 0; j < 130; j++) {
          const m = (a + b) / 2;
          if (a === m || m === b) break;
          if (horner(p, m) * fl > 0) a = m;
          else b = m;
        }
        roots.push((a + b) / 2);
      }
      left = right;
      fl = fr;
    }
    return roots;
  }

  // For x = w², P(jw) = even(x) + jw odd(x).
  function parts(p) {
    const even = [], odd = [];
    p.forEach((v, i) => (i % 2 ? odd : even).push(i % 4 < 2 ? v : -v));
    if (!odd.length) odd.push(0);
    return { even, odd, norm: add(multiply(even, even), [0, ...multiply(odd, odd)]) };
  }

  const plotGrid = Array.from({ length: 1001 }, (_, i) => 10 ** (-2 + i * 0.004));
  // Resolve the narrow tower notch and phase roll near 2.04 rad/s.
  for (let i = 0; i <= 320; i++) plotGrid.push(1.84 + i * 0.00125);
  plotGrid.sort((a, b) => a - b);

  function frequency(num, den) {
    const n = parts(num), d = parts(den);
    // Numerically evaluate each complex polynomial directly at the crossing.
    function at(w) {
      const x = w * w;
      const a = horner(n.even, x), b = w * horner(n.odd, x);
      const c = horner(d.even, x), e = w * horner(d.odd, x);
      const real = a * c + b * e, imaginary = b * c - a * e;
      const db = 10 * Math.log10((a * a + b * b) / (c * c + e * e));
      const phase = RAD_TO_DEG * Math.atan2(imaginary, real);
      const pm = RAD_TO_DEG * Math.atan2(-imaginary, -real);
      return { db, phase, pm, real };
    }
    // |N|² = |D|² at a gain crossover. At a phase crossover
    // Im(N conj(D)) = 0 and Re(N conj(D)) < 0.
    const gainEq = add(n.norm, d.norm, -1);
    const phaseEq = add(multiply(n.odd, d.even), multiply(n.even, d.odd), -1);
    const phaseMargins = positiveRoots(gainEq).map(Math.sqrt)
      .map(w => ({ w, pm: at(w).pm }));
    const gainMargins = positiveRoots(phaseEq).map(Math.sqrt)
      .filter(w => at(w).real < 0).map(w => ({ w, gm: -at(w).db }));
    const nearest = (arr, key) => arr.reduce((best, entry) =>
      !best || Math.abs(entry[key]) < Math.abs(best[key]) ? entry : best, null);
    const primaryPM = nearest(phaseMargins, 'pm');
    const primaryGM = nearest(gainMargins, 'gm');
    let previous = 0;
    const bode = plotGrid.map(w => {
      let { db, phase } = at(w);
      phase += 360 * Math.round((previous - phase) / 360);
      previous = phase;
      return { w, db, phase };
    });
    return {
      pm: primaryPM?.pm ?? NaN, wc: primaryPM?.w ?? NaN,
      gm: primaryGM?.gm ?? Infinity, w180: primaryGM?.w ?? NaN,
      phaseMargins, gainMargins, bode
    };
  }

  // Strict Hurwitz stability, checked independently of the selected margins.
  function isHurwitz(p) {
    const a = p.slice().reverse();
    let higher = a.filter((v, i) => i % 2 === 0);
    let lower = a.filter((v, i) => i % 2 === 1);
    for (let i = 1; i < a.length; i++) {
      if (!(lower[0] > 0)) return false;
      const scale = higher[0] / lower[0];
      const next = higher.slice(1).map((v, j) => {
        const q = scale * (lower[j + 1] ?? 0);
        return Math.abs(v - q) <= 1e-13 * (Math.abs(v) + Math.abs(q)) ? 0 : v - q;
      });
      higher = lower;
      lower = next;
    }
    return true;
  }

  function matrix(n, f) {
    return Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => f(i, j)));
  }
  function product(a, b) {
    return matrix(a.length, (i, j) => {
      let v = 0;
      for (let k = 0; k < a.length; k++) v += a[i][k] * b[k][j];
      return v;
    });
  }
  // Scaling and squaring for exp(A dt), n <= 5. This avoids numerical
  // differentiation or ODE solver error in the closed-loop step.
  function transition(a, dt) {
    const n = a.length;
    const norm = Math.max(...a.map(row => row.reduce((sum, v) => sum + Math.abs(v), 0)));
    const scales = Math.max(0, Math.ceil(Math.log2(norm * dt * 8)));
    const h = dt / 2 ** scales;
    let exp = matrix(n, (i, j) => +(i === j));
    for (let k = 13; k >= 1; k--) {
      const term = product(a, exp);
      exp = matrix(n, (i, j) => +(i === j) + term[i][j] * h / k);
    }
    for (let i = 0; i < scales; i++) exp = product(exp, exp);
    return exp;
  }

  // Linear solve with partial pivoting for the tail estimate below.
  function solve(a, b) {
    const n = b.length;
    const m = a.map((row, i) => [...row, b[i]]);
    for (let k = 0; k < n; k++) {
      let p = k;
      for (let i = k + 1; i < n; i++) if (Math.abs(m[i][k]) > Math.abs(m[p][k])) p = i;
      [m[k], m[p]] = [m[p], m[k]];
      for (let i = k + 1; i < n; i++) {
        const f = m[i][k] / m[k][k];
        for (let j = k; j <= n; j++) m[i][j] -= f * m[k][j];
      }
    }
    const x = Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let v = m[i][n];
      for (let j = i + 1; j < n; j++) v -= m[i][j] * x[j];
      x[i] = v / m[i][i];
    }
    return x;
  }

  // A'P + PA = -I implies V = x'Px decreases. Bound all subsequent
  // |x[0]| by sqrt(V * inv(P)[0,0]), so a slow oscillation cannot be
  // declared settled simply because the plot ends within the 2% band.
  function tailBound(a) {
    const n = a.length;
    const eq = matrix(n * n, () => 0);
    const rhs = Array(n * n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const row = i * n + j;
      rhs[row] = -(i === j);
      for (let k = 0; k < n; k++) {
        eq[row][k * n + j] += a[k][i];
        eq[row][i * n + k] += a[k][j];
      }
    }
    const flat = solve(eq, rhs);
    const p = matrix(n, (i, j) => flat[i * n + j]);
    const weight = solve(p, Array.from({ length: n }, (_, i) => +(i === 0)))[0];
    return x => {
      let v = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) v += p[i][j] * x[i] * x[j];
      return Math.sqrt(v * weight);
    };
  }

  function response(num, closed, stable) {
    const n = closed.length - 1;
    const finalValue = num[0] / closed[0];
    const a = matrix(n, (i, j) => i === n - 1 ? -closed[j] : +(i + 1 === j));
    // State = output error and its first n-1 derivatives. The initial
    // derivatives are the large-s expansion coefficients of N/(s Dcl).
    let x = new Float64Array(n), next = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      x[k] = num[n - k] ?? 0;
      for (let j = 1; j <= k; j++) x[k] -= closed[n - j] * x[k - j];
    }
    x[0] -= finalValue;
    const dt = 0.01;
    const phi = transition(a, dt);
    const bound = stable ? tailBound(a) : null;
    const step = [{ t: 0, value: 0 }];
    let t10 = NaN, t90 = NaN, lastEntry = NaN, peak = 0;
    let before = 0, previous = 0, remaining = Infinity;
    const band = 0.02 * finalValue;
    // The exported curve follows Bode_step.m (0:0.01:40). Continue the
    // metric calculation past the plot when a tuned loop is slow.
    for (let k = 1; k <= 60000; k++) {
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let j = 0; j < n; j++) sum += phi[i][j] * x[j];
        next[i] = sum;
      }
      [x, next] = [next, x];
      const value = x[0] + finalValue;
      if (!Number.isFinite(value) || Math.abs(value) > 1e12) break;
      if (k <= 4000) step.push({ t: k * dt, value });
      if (!stable) {
        if (k === 4000) break;
        continue;
      }
      const crossing = target => (k - 1 + (target - previous) / (value - previous)) * dt;
      if (Number.isNaN(t10) && value >= 0.1 * finalValue) t10 = crossing(0.1 * finalValue);
      if (Number.isNaN(t90) && value >= 0.9 * finalValue) t90 = crossing(0.9 * finalValue);
      if (Math.abs(previous - finalValue) > band && Math.abs(x[0]) <= band) {
        lastEntry = crossing(finalValue + Math.sign(previous - finalValue) * band);
      }
      // Refine each sampled maximum by a local quadratic fit.
      if (previous >= value && previous > before) {
        const curvature = before - 2 * previous + value;
        peak = Math.max(peak, previous - (value - before) ** 2 / (8 * curvature));
      }
      before = previous;
      previous = value;
      if (k >= 4000 && k % 500 === 0) {
        remaining = bound(x);
        if (remaining <= Math.min(band, Math.max(0, peak - finalValue) + 1e-5 * finalValue)) break;
      }
    }
    const excess = Math.max(0, peak - finalValue);
    return {
      step, finalValue: stable ? finalValue : NaN,
      rise: stable ? t90 - t10 : NaN,
      settling: remaining <= band ? lastEntry : NaN,
      overshoot: remaining <= excess + 1e-5 * finalValue ? 100 * excess / finalValue : NaN
    };
  }

  function compute({ tower, kp, ki }) {
    if (![kp, ki].every(gain => Number.isFinite(gain) && gain >= 0)) {
      throw new RangeError('The loop analysis requires finite, nonnegative PI gains.');
    }
    if (kp === 0 && ki === 0) return {
      pm: NaN, gm: NaN, wc: NaN, w180: NaN, phaseMargins: [], gainMargins: [],
      overshoot: NaN, settling: NaN, rise: NaN, stable: true, finalValue: 0,
      bode: [], step: [{ t: 0, value: 0 }, { t: 40, value: 0 }]
    };
    const plant = tower ? flexible : rigid;
    // For pure P control there is no integrator pole at zero.
    const num = multiply(plant.num, ki ? [ki, kp] : [kp]);
    const den = ki ? [0, ...plant.den] : plant.den;
    const closed = add(den, num);
    const stable = isHurwitz(closed);
    return { stable, ...frequency(num, den), ...response(num, closed, stable) };
  }

  globalThis.Analysis = Object.freeze({ compute });
})();
