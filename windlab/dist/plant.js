/*
 * Nonlinear Region 3 plant. Source: E. Lych, DTU, 26 June 2026,
 * §§2–3, 6, Appendix N, 03_Project/HERE/param.m and the six HERE*.slx files.
 * SI units except collective pitch (degrees), rotational display speed (rpm)
 * and displayed power (MW). All calculation uses JS double precision.
 */
(() => {
  'use strict';
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const P = {
    rho: 1.225, R: 63, A: 12445.3, gear: 97, eta: 0.944,
    Tg: 43093.55, J: 4.3858391e7, beta0: 19.38, v0: 17.24,
    omega0: 12.1 * 2 * Math.PI / 60,
    omegaRigid: 1.2671090446113, omegaTower: 1.2671088796199,
    tau: 0.1, maxRate: 8, maxPitch: 90, kb: 1,
    m: 240000 + 110000 + 0.25 * 347460, f: 0.324, zeta: 0.01,
    ct0: 0.29, ctMin: 0.02, ctMax: 1.20,
    // Both closed-loop SLX files store this constant. The pre-step residual
    // of ~50.7 N reported in §6.3 is consistent with the same offset.
    ft0: 656977.35773211
  };
  P.load = P.gear * P.Tg;
  P.wt = 2 * Math.PI * P.f;
  P.k = P.m * P.wt ** 2;
  P.d = 2 * P.zeta * P.m * P.wt;
  P.ftEq85 = 0.5 * P.rho * P.A * P.v0 ** 2 * P.ct0;

  // Full stored block precision, ordered LCD1, ChatGPT-assisted.
  const pair = (kp, ki) => Object.freeze({kp, ki});
  const presets = Object.freeze({
    rigid: Object.freeze([pair(906.706242243536, 587.146826389188), pair(105.2006, 35.3092)]),
    tower: Object.freeze([pair(148.9421, 55.8162), pair(165.53, 7.5068)])
  });

  // Eqs. (5)–(6) evaluated once, on exactly the MATLAB grid. Clipping is
  // applied at individual nodes before interpolation, as in param.m.
  const cols = 150; // lambda = 0.1 : 0.1 : 15
  const rows = 181; // beta = 0 : 0.5 : 90
  const table = new Float64Array(rows * cols);
  for (let i = 0; i < rows; ++i) {
    const b = i * 0.5;
    for (let j = 0; j < cols; ++j) {
      const l = (j + 1) / 10;
      const r = 1 / (l + 0.08*b) - 0.035 / (b*b*b + 1);
      const cp = r > 0 ? 0.5176 * (116*r - 0.4*b - 5) * Math.exp(-21*r) + 0.0068*l : 0;
      table[i*cols+j] = clamp(cp, 0, 0.5);
    }
  }

  function lookup(lambda, beta) {
    const x = clamp(lambda*10 - 1, 0, cols-1);
    const y = clamp(beta*2, 0, rows-1);
    const i = Math.min(rows-2, Math.floor(y));
    const j = Math.min(cols-2, Math.floor(x));
    const k = i*cols + j, a = x-j, b = y-i;
    const c0 = (1-a)*table[k] + a*table[k+1];
    const c1 = (1-a)*table[k+cols] + a*table[k+cols+1];
    return (1-b)*c0 + b*c1;
  }
  P.cp0 = lookup(P.omega0 * P.R / P.v0, P.beta0);
  P.ctGain = P.ct0 / Math.max(1e-6, P.cp0);
  Object.freeze(P);

  const speedReference = c => c.tower ? P.omegaTower : P.omegaRigid;
  function init(config = {}) {
    return {
      omega: config.manual || config.tower == null ? P.omega0 : speedReference(config),
      beta: P.beta0, integral: 0, y: 0, dy: 0, angle: 0
    };
  }

  // Optional operator intervention when re-engaging the PI. This is separate
  // from step(), so uninterrupted PI experiments retain the SLX initial state.
  function track(s, c) {
    s.integral = c.ki ? s.beta - P.beta0 - c.kp * (s.omega - speedReference(c)) : 0;
  }

  function evaluate(s, c, wind, d, report) {
    const omega = Math.max(0, s.omega);
    const beta = clamp(s.beta, 0, P.maxPitch);
    const y = c.tower ? s.y : 0;
    const dy = c.tower ? s.dy : 0;
    const veff = wind - dy;
    // The Simulink saturation blocks protect the ratio. The square block
    // receives the unsaturated effective speed, and the lookup alone clips
    // lambda at the upper boundary (the torque divisor remains unclipped).
    const lambda = Math.max(0.1, P.R * Math.max(0.1, omega) / Math.max(0.1, veff));
    const cp = lookup(lambda, beta);
    const cq = cp / lambda;
    const ct = clamp(P.ctGain*cp, P.ctMin, P.ctMax);
    const forceScale = 0.5 * P.rho * P.A * veff * veff;
    const torque = forceScale * P.R * cq;
    const thrust = forceScale * ct;
    const net = torque - P.load;
    const target = speedReference(c);
    const error = omega - target;
    // Simulink PI in parallel form. The integrator state includes Ki and
    // carries degrees. Saturation acts on angle, not actuator rate.
    const raw = c.manual ? (c.pitch ?? P.beta0) : P.beta0 + c.kp * error + (c.ki ? s.integral : 0);
    const ref = clamp(raw, 0, P.maxPitch);
    d.integral = (c.manual || !c.ki) ? 0 : c.ki * error + P.kb * (ref - raw);
    d.beta = clamp((ref-beta) / P.tau, -P.maxRate, P.maxRate);
    d.omega = omega === 0 && net < 0 ? 0 : net / P.J;
    d.y = dy;
    const offset = c.equation85 ? P.ftEq85 : P.ft0;
    d.dy = c.tower ? (thrust-offset-P.d*dy-P.k*y) / P.m : 0;
    d.angle = omega;
    if (report) {
      Object.assign(report, {
        omega, beta, y, dy, angle: s.angle, rpm: omega*30/Math.PI,
        power: P.eta * P.load * omega / 1e6, mechanical: torque * omega / 1e6,
        wind, veff, lambda, cp, cq, ct, torque, thrust, net, target, error,
        ref, raw, rate: d.beta, alpha: d.omega, acceleration: d.dy, offset,
        integral: s.integral
      });
    }
  }

  // Reuse temporary objects for every stage. No state object or measurement
  // returned to callers aliases the scratch space.
  const k1 = init(), k2 = init(), k3 = init(), k4 = init(), mid = init();
  function read(s, c) {
    const report = {};
    evaluate(s, c, c.wind, k1, report);
    return report;
  }

  function stage(s, k, h) {
    mid.omega = s.omega + h*k.omega;
    mid.beta = s.beta + h*k.beta;
    mid.integral = s.integral + h*k.integral;
    mid.y = s.y + h*k.y;
    mid.dy = s.dy + h*k.dy;
    // Azimuth is a pure output and never feeds back into the differential equations.
  }
  function advance(s, c, h, start, end) {
    const windMid = (start+end)/2;
    evaluate(s, c, start, k1);
    stage(s, k1, h/2);
    evaluate(mid, c, windMid, k2);
    stage(s, k2, h/2);
    evaluate(mid, c, windMid, k3);
    stage(s, k3, h);
    evaluate(mid, c, end, k4);
    const f = h/6;
    s.omega = Math.max(0, s.omega + f*(k1.omega+2*k2.omega+2*k3.omega+k4.omega));
    s.beta = clamp(s.beta + f*(k1.beta+2*k2.beta+2*k3.beta+k4.beta), 0, P.maxPitch);
    s.integral += f*(k1.integral+2*k2.integral+2*k3.integral+k4.integral);
    s.y = c.tower ? s.y + f*(k1.y+2*k2.y+2*k3.y+k4.y) : 0;
    s.dy = c.tower ? s.dy + f*(k1.dy+2*k2.dy+2*k3.dy+k4.dy) : 0;
    s.angle += f*(k1.angle+2*k2.angle+2*k3.angle+k4.angle);
  }

  // Fixed-step RK4. Pass windEnd to linearly interpolate a sampled wind trace.
  // For ideal steps leave windEnd unset and align the jump to a step boundary.
  function step(s, c, dt = 0.01, windEnd = c.wind) {
    if (!(dt >= 0 && Number.isFinite(dt))) throw new RangeError('Invalid simulation time step');
    if (dt === 0) return s;
    if (!c.manual && !c.ki) s.integral=0;
    const n = Math.ceil(dt/0.01);
    const h = dt/n;
    let v = c.wind;
    for (let i = 1; i <= n; ++i) {
      const next = i === n ? windEnd : c.wind + (windEnd-c.wind)*i/n;
      advance(s, c, h, v, next);
      v = next;
    }
    return s;
  }

  globalThis.Plant = Object.freeze({init, step, read, track, lookup, presets, P});
})();
