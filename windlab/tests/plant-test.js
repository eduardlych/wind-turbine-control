/*
 * Run with node tests/plant-test.js. No MATLAB installation or npm packages.
 * Comparisons use the printed precision where applicable. Otherwise the tests
 * have regression tolerances stated in code, not acceptance limits from DTU.
 */
'use strict';
const assert = require('node:assert/strict');
require('../dist/plant.js');
const { P, init, step, read, lookup, track, presets } = globalThis.Plant;

const results = [];
function compare(name, actual, source, tolerance) {
  const err = actual - source;
  const rel = source ? 100*err/source : null;
  results.push({
    quantity: name,
    browser: +actual.toPrecision(9),
    thesis: source,
    difference: +err.toPrecision(4),
    percent: rel === null ? null : +rel.toFixed(4)
  });
  // An omitted tolerance indicates reported data only, not a match claim.
  if (tolerance !== undefined) {
    assert.ok(Math.abs(err) <= tolerance, name + ' differs by ' + err);
  }
}
function near(a, b, tol) {
  assert.ok(Math.abs(a-b) <= tol, 'Expected ' + b + ' ± ' + tol + ', got ' + a);
}

const manual = { tower: false, manual: true, wind: 17.24, pitch: 19.38 };
const nominal = read(init(manual), manual);
compare('Eq. 47 • net torque [N m]', nominal.net, .016, .0005);
compare('Table 16 • rated speed [rpm]', nominal.rpm, 12.1, 1e-10);
compare('Table 16 • power [MW]', nominal.power, 5, 1e-6);
near(nominal.torque*nominal.omega, 0.5*1.225*12445.3*nominal.cp*17.24**3, 1e-7);
near(nominal.power*1e6, 43093.55*97*0.944*nominal.omega, 1e-7);
near(nominal.ct, .29, 1e-12);
near(lookup(.01, 100), lookup(.1, 90), 0);
near(lookup(100, -10), lookup(15, 0), 0);
near(lookup(4.65, 19.25),
  (lookup(4.6,19)+lookup(4.7,19)+lookup(4.6,19.5)+lookup(4.7,19.5))/4, 1e-14);

// Independent local linearization by centered differences of the nonlinear
// acceleration outputs. The actuator multiplies both transfer functions by
// 10/(s+10). Eliminating y and y' gives a scalar rational transfer function.
function derivative(input, output) {
  const h = 1e-5, s = init(), c = {...manual, tower:true};
  const shifted = delta => read({...s,[input]:s[input]+delta}, c)[output];
  return (shifted(h)-shifted(-h))/(2*h);
}
compare('Eq. 48 • torque slope', derivative('omega','torque'), -2.07e6, 5e3);
const [a,b,c] = ['omega','beta','dy'].map(k => derivative(k,'alpha'));
const [d,e,f,g] = ['omega','beta','y','dy'].map(k => derivative(k,'acceleration'));
const rigidNum = [10*b], rigidDen = [1,10-a,-10*a];
const cubic = [1, -a-g, a*g-f-c*d, a*f];
const towerNum = [10*b,10*(-b*g+c*e),-10*b*f];
const towerDen = [1,cubic[1]+10,cubic[2]+10*cubic[1],cubic[3]+10*cubic[2],10*cubic[3]];
function rounded(actual, expected) {
  for (let i=0; i<expected.length; i++) {
    near(+actual[i].toFixed(expected[i].split('.')[1]?.length ?? 0), +expected[i], 1e-12);
  }
}
rounded(rigidNum, ['-0.04535']);
rounded(rigidDen, ['1','10.05','0.4715']);
rounded(towerNum, ['-0.04535','0.00211','-0.1879']);
rounded(towerDen, ['1','10.23','6.457','41.79','1.954']);
console.log('Recovered Eqs. 49 and 100 from finite differences', {rigidNum, rigidDen, towerNum, towerDen});

// Section 3.4. Hold the operating point for 10 s. Apply one step, read t=160 s.
for (const [dv, db, reference] of [
  [0,.2,1.247], [0,.5,1.216], [.2,0,1.326], [.5,0,1.404]
]) {
  const s = init(manual);
  step(s,manual,10);
  step(s,{...manual,wind:17.24+dv,pitch:19.38+db},150);
  compare('§3.4 • +' + (dv ? dv+' m/s' : db+'°') + ' → ω', s.omega, reference, .0005);
}

// Tower step, §6.3 and Results/NEXT Model/Com_vind.m. Analyze (90,120] s.
// Peak displacements and velocities are measured on the RK4 output grid.
function towerStep(h, equation85=false) {
  const c = {...manual, tower:true, equation85};
  const s = init(c);
  let ymax=0, dymax=0, ysum=0, ftsum=0, count=0, pre=0, m=0;
  const peaks=[];
  for (let i=0; i<=Math.round(120/h); i++) {
    const t=i*h;
    if (i===Math.round(10/h)) c.wind=18.24;
    if (t<9) { pre+=read(s,c).thrust; ++m; }
    if (t>90) { ysum+=s.y; ftsum+=read(s,c).thrust; ++count; }
    ymax=Math.max(ymax,s.y);
    dymax=Math.max(dymax,Math.abs(s.dy));
    const previous=s.dy;
    step(s,c,h);
    if (t>10 && previous>0 && s.dy<=0) peaks.push(t+h*previous/(previous-s.dy));
  }
  const ft0=read(s,c).offset;
  return {pre:pre/m-ft0, delta:ftsum/count-ft0, deltaPre:ftsum/count-pre/m,
          mean:ysum/count, ymax, dymax, overshoot:100*(ymax*count/ysum-1),
          period:(peaks[5]-peaks[0])/5};
}
const ts=towerStep(.01), refined=towerStep(.0025), eq85=towerStep(.01,true);
compare('Table 5 • ΔFT [N]',ts.delta,87537.5,2);
compare('Table 5 • mean y [m]',ts.mean,.04834,2e-5);
compare('Table 5 • max y [m]',ts.ymax,.06317,.0007);
compare('Table 5 • max |dy| [m/s]',ts.dymax,.06347,.0001);
compare('Table 5 • overshoot [%]',ts.overshoot,30.65,1.4);
compare('Table 5 • period [s]',ts.period,3.101,.02);
near(refined.ymax,ts.ymax,2e-7);
near(refined.dymax,ts.dymax,2e-8);
near(refined.mean,ts.mean,2e-8);
near(ts.mean-eq85.mean,(P.ftEq85-P.ft0)/P.k,2e-8);
console.log('Tower step at 10 ms and 2.5 ms, then Eq. 85 offset at 10 ms', {ts,refined,eq85});

// Results/NEXT Model/Regulator/Test_model.m. 0.05 s samples, linear
// interpolation between samples, first level omitted in statistics.
// Recreate MATLAB gradient and trapz at the original 0.05 s sample instants.
function staircase(gains) {
  const c={tower:true,manual:false,wind:17.24,...gains};
  const s=init(c);
  const levels=[17.24,17.74,18.24,18.74,18.24,17.74,17.24];
  const n=160*20, N=7*n, h=.05;
  const beta=new Float64Array(N+1);
  let sum=0,peak=0,ymax=0,dymax=0;
  for(let i=0; i<=N; i++) {
    const next=levels[Math.min(6,Math.floor(i/n))];
    if (i>0) step(s,c,h,next);
    c.wind=next;
    beta[i]=s.beta;
    if (i<n) continue;
    const err=s.omega-P.omegaTower;
    sum+=err*err;
    peak=Math.max(peak,Math.abs(err));
    ymax=Math.max(ymax,Math.abs(s.y));
    dymax=Math.max(dymax,Math.abs(s.dy));
  }
  let rate=0,travel=0;
  for(let i=n; i<=N; i++) {
    const j=Math.min(i+1,N);
    const r=Math.abs(beta[j]-beta[i-1])/((j-i+1)*h);
    rate=Math.max(rate,r);
    travel+=r*h*((i===n || i===N) ? 0.5 : 1);
  }
  return {rms:Math.sqrt(sum/(N-n+1)),peak,ymax,dymax,rate,travel};
}
const lcd=staircase(presets.tower[0]), alt=staircase(presets.tower[1]);
for (const [label,v,rms,peak,ymax,dymax,rate,travel] of [
  ['LCD1',lcd,.00082214,.0067061,.052157,.043444,1.0105,15.868],
  ['ChatGPT',alt,.0020814,.0078182,.044489,.03713,1.0437,13.413]
]) {
  const tag='Table 7 • '+label+' • ';
  compare(tag+'RMS ω error',v.rms,rms,rms*.005);
  compare(tag+'peak |ω error|',v.peak,peak,peak*.005);
  compare(tag+'max |y| [m]',v.ymax,ymax,ymax*.005);
  compare(tag+'max |dy| [m/s]',v.dymax,dymax,dymax*.01);
  compare(tag+'max pitch rate [°/s]',v.rate,rate,rate*.02);
  compare(tag+'travel [°]',v.travel,travel); // Substantial discrepancy, see notes.
}
assert.ok(lcd.rms<alt.rms && lcd.travel>alt.travel && lcd.ymax>alt.ymax);

// Actuator time constant, anti-windup back-calculation, limits, and mode changes.
const small=init(manual);
step(small,{...manual,pitch:19.58},.1);
near(small.beta,19.38+.2*(1-Math.exp(-1)),1e-7);
const hard=init(manual);
step(hard,{...manual,pitch:110},.5);
near(hard.beta,19.38+4,1e-10);
step(hard,{...manual,pitch:110},60);
near(hard.beta,90,1e-10);
assert.equal(hard.omega,0);
const on={...presets.tower[0],tower:true,manual:false,wind:17.24};
const sat=init(on);
sat.integral=100;
step(sat,on,1e-6);
near((sat.integral-100)/1e-6,70.62-100,5e-5);
track(small,on);
near(read(small,on).rate,0,1e-10);
const rigid={...presets.rigid[0],tower:false,manual:false,wind:17.24};
small.y=.08;
small.dy=.05;
step(small,rigid,.01);
assert.equal(small.y,0);
assert.equal(small.dy,0);
console.table(results);
const proportional = {tower:true,manual:false,wind:17.24,kp:150,ki:0};
const pState = init(proportional);
pState.integral=8;
near(read(pState,proportional).ref,19.38,1e-8);
step(pState,proportional,.01);
assert.equal(pState.integral,0);
console.log('Regression checks complete. Pitch travel differences are reported separately.');
