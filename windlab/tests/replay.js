/** Replay both thesis wind traces and the staircase with the live app engine. */
'use strict';
require('../dist/plant.js');
require('../dist/wind.js');
const assert = require('node:assert/strict');

function replay(profile, tower, idx, h=.01) {
  const c={tower, ...Plant.presets[tower?'tower':'rigid'][idx]};
  const s=Plant.init(c), end=Wind.duration[profile], data=[];
  for(let i=0; i<=Math.round(end/h); i++) {
    const t=i*h;
    c.wind=Wind.at(profile,t);
    data.push({t,wind:c.wind,omega:s.omega,beta:s.beta,y:s.y,dy:s.dy});
    Plant.step(s,c,h,Wind.at(profile,(i+1)*h));
  }
  // Test_model_wind_2.m uses 12,000 samples. The staircase and
  // com_grah2.m use the native 50 ms grid.
  const n=profile==='stairs'||(!tower&&profile==='m2') ? 1+end*20:12000;
  const dt=end/(n-1), ref=tower?Plant.P.omegaTower:Plant.P.omegaRigid;
  const grid=Array.from({length:n},(_,i)=>{
    const t=i*dt, j=Math.min(data.length-2,Math.floor(t/h)), f=t/h-j;
    const read=k=>data[j][k]*(1-f)+data[j+1][k]*f;
    return {t,wind:read('wind'),e:read('omega')-ref,b:read('beta'),y:read('y'),dy:read('dy')};
  });
  for (let i=0;i<n;i++) {
    const left=Math.max(i-1,0), right=Math.min(i+1,n-1);
    grid[i].rate=(grid[right].b-grid[left].b)/((right-left)*dt);
  }
  function metrics(rows) {
    const peak=k=>Math.max(...rows.map(p=>Math.abs(p[k])));
    const rms=Math.sqrt(rows.reduce((a,p)=>a+p.e*p.e,0)/rows.length);
    let travel=0;
    for(let i=1;i<rows.length;i++) {
      const a=rows[i-1], b=rows[i];
      travel+=(b.t-a.t)*(Math.abs(a.rate)+Math.abs(b.rate))/2;
    }
    return {rms,peak:peak('e'),travel,peakRate:peak('rate'),peakY:peak('y'),peakDY:peak('dy')};
  }
  const retained=grid.filter(p=>p.t>=(profile==='stairs'?160:100));
  const result={all:metrics(retained)};
  if(profile==='m2') {
    result.low=metrics(retained.filter(p=>tower?p.wind<16.74:p.t<=500));
    result.high=metrics(retained.filter(p=>tower?p.wind>17.74:p.t>=600&&p.t<=800));
  }
  return result;
}
const results={};
for(const tower of [true,false]) {
  for(const name of tower?['stairs','m1','m2']:['m1','m2']) {
    const key=(tower?'tower_':'rigid_')+name;
    results[key]=[replay(name,tower,0),replay(name,tower,1)];
    for(const result of results[key]) {
      assert(result.all.peakRate<=8.00001);
      assert(result.all.peak<.2);
    }
  }
}
console.log(JSON.stringify(results,null,2));
