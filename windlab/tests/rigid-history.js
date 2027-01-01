/*
 * Diagnostic only. Compare the selected LCD1 gains with the earlier,
 * separately archived controller. No fitting and no changes to app presets.
 * Run with node tests/rigid-history.js.
 */
'use strict';
require('../dist/plant.js');
require('../dist/wind.js');
const { P, init, step, presets } = globalThis.Plant;
const designs = [
  ['LCD1 Ni=6', presets.rigid[0]],
  ['LCD1 Ni=5', {kp:810.095611695220,ki:572.302321247812}],
  ['ChatGPT', presets.rigid[1]]
];
const results = [];
for (const [label,pair] of designs) {
  for (const profile of ['m1','m2','rigid-stairs']) {
    const stairs = profile === 'rigid-stairs';
    const end = stairs ? 700 : Wind.duration[profile];
    const c = { tower:false, manual:false, ...pair };
    const s = init(c);
    const error = new Float64Array(100*end+1);
    // Compare.m uses seven 100 s levels with previous-value interpolation.
    // The tower step experiment in Test_model.m uses 160 s levels instead.
    const levels = [17.24,17.74,18.24,18.74,18.24,17.74,17.24];
    for (let i=0; i<error.length; i++) {
      error[i] = s.omega-P.omegaRigid;
      if (i===error.length-1) break;
      c.wind = stairs ? levels[Math.floor(i/10000)] : Wind.at(profile,i*.01);
      step(s,c,.01,stairs ? c.wind : Wind.at(profile,(i+1)*.01));
    }
    const n = profile==='m2' ? 1+20*end : 12000;
    const windows = profile==='m2' ? [[100,500],[600,800]] : [[100,700]];
    for (const [lo,hi] of windows) {
      let sum=0, count=0, peak=0;
      for (let i=0; i<n; i++) {
        const t=i*end/(n-1);
        if (t<lo || t>hi) continue;
        const j=Math.min(error.length-2,Math.floor(t*100));
        const frac=t*100-j;
        const e=(1-frac)*error[j]+frac*error[j+1];
        sum+=e*e;
        count++;
        peak=Math.max(peak,Math.abs(e));
      }
      results.push({label,profile,lo,hi,rms:Math.sqrt(sum/count),peak});
    }
  }
}
console.table(results);
