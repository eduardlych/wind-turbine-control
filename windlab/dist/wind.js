/* Reproducible, spatially uniform Region 3 wind inputs.
   region3_wind.m, vindmodel2.m and Results/NEXT Model/Regulator/Test_model.m.
   All velocities are m/s and all times are seconds. */
(function () {
  'use strict';
  const dt = 0.05, base = 17.24, pi = Math.PI;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function ramp(t, a, b) {
    const z = clamp((t-a)/(b-a), 0, 1);
    return z*z*(3-2*z);
  }
  function gust(t, start, duration, amplitude) {
    const u = (t-start)/duration;
    return u <= 0 || u >= 1 ? 0 : amplitude * (1 - Math.cos(2*pi*u))/2;
  }
  // MT19937 uniform words and normal ziggurat, matching rng(7), randn(N,1).
  function gaussian(seed) {
    const state = new Uint32Array(624);
    state[0] = seed;
    let pos = 624;
    for (let i=1;i<624;i++) {
      const v = state[i-1];
      state[i] = Math.imul(1812433253, v ^ (v>>>30)) + i;
    }
    function word() {
      if (pos===624) {
        for (let i=0;i<624;i++) {
          const y = (state[i]&0x80000000) | (state[(i+1)%624]&0x7fffffff);
          state[i] = state[(i+397)%624] ^ (y>>>1) ^ ((y&1)?0x9908b0df:0);
        }
        pos = 0;
      }
      let z = state[pos++];
      z ^= z>>>11;
      z ^= (z<<7) & 0x9d2c5680;
      z ^= (z<<15) & 0xefc60000;
      return (z ^ (z>>>18))>>>0;
    }
    const uniform = () => ((word()>>>5)*67108864+(word()>>>6))*2**-53;
    const edge = 3.654152885361009, area = 0.004928673233974658;
    const x = new Float64Array(257);
    x[255] = edge;
    x[256] = area * Math.exp(edge*edge/2);
    for(let i=254; i>0; i--) {
      const a = x[i+1];
      x[i] = Math.sqrt(-2*Math.log(area/a + Math.exp(-a*a/2)));
    }
    const f = x.map(a=>Math.exp(-a*a/2));
    return function draw() {
      for (;;) {
        const a = word(), b = word(), i = (b>>>24)+1;
        const r = (((a>>>3)*2**24+(b&0xffffff))*2**-52-1)*x[i];
        if (Math.abs(r)<=x[i-1]) return r;
        if (i===256) {
          let y;
          do { y = -Math.log(uniform())/edge; } while (-2*Math.log(uniform())<y*y);
          return Math.sign(r)*(edge+y);
        }
        if (f[i]+uniform()*(f[i-1]-f[i]) < Math.exp(-r*r/2)) return r;
      }
    };
  }
  function mean1(t) {
    const s = t-25;
    return base + ramp(t,80,140) - 1.3*ramp(t,180,260) + 2.1*ramp(t,320,400)
      - 2.6*ramp(t,500,560) + 1.8*ramp(t,610,660)
      + ramp(t,25,80)*(.25*Math.sin(2*pi*s/230)+.15*Math.sin(2*pi*s/95))
      + gust(t,260,50,1) - gust(t,460,45,.8) + gust(t,590,60,2);
  }
  function mean2(t) {
    const s = t-30, low = 14.90, high = 23.30;
    return base + (low-base)*ramp(t,100,280) + .35*(ramp(t,280,360)-ramp(t,360,440))
      + gust(t,310,80,.30) - gust(t,380,70,.25) + (high-low)*ramp(t,440,680)
      + .25*(ramp(t,680,740)-ramp(t,740,800)) + gust(t,710,70,.2)
      - gust(t,790,60,.15) + (base-high)*ramp(t,800,890)
      + ramp(t,30,150)*(.22*Math.sin(2*pi*s/260+.4)+.13*Math.sin(2*pi*s/105+1.1)
        + .06*Math.sin(2*pi*s/55+.7));
  }
  function filteredWind(vm, first) {
    const n = vm.length, gauss = gaussian(7);
    let z = 0, dz = 0;
    const raw = new Float64Array(n), prefix = new Float64Array(n+1);
    gauss(); // MATLAB starts integrating at i = 2.
    for (let i=1; i<n; i++) {
      const v = vm[i]-5;
      const p1 = 25+115*Math.exp(-.13*v), p2 = 1+3*Math.exp(-.12*v);
      const k = 5+8*(v/25)**.75;
      const acc = (-z-(p1+p2)*dz+k*gauss())/(p1*p2);
      z += dt*dz;
      dz += dt*acc;
      raw[i] = z;
      prefix[i+1] = prefix[i]+z;
    }
    // movmean, 80 s even window, shrink at both ends. MATLAB std uses N-1.
    const fadeEnd = first?65:80;
    let sum=0, energy=0, count=0;
    for (let i=0; i<n; i++) {
      const a = Math.max(0,i-800), b = Math.min(n,i+800);
      raw[i] -= (prefix[b]-prefix[a])/(b-a);
      if (i*dt>fadeEnd) {
        sum+=raw[i]; energy+=raw[i]**2; count++;
      }
    }
    const sd = Math.sqrt((energy-sum*sum/count)/(count-1));
    return vm.map((v,i)=>{
      const scale = first ? .08*v : .35, lim = first ? 2 : .8;
      const noise = clamp(scale*raw[i]/sd,-lim,lim)*ramp(i*dt,first?25:30,fadeEnd);
      return clamp(v+noise,first?11.4:11.65,first?25:24.75);
    });
  }
  function make(first) {
    const vm = new Float64Array((first?700:900)/dt+1).map((_,i)=>first ?
       clamp(mean1(i*dt),12.2,24) : clamp(mean2(i*dt),12.3,24.1));
    return filteredWind(vm,first);
  }
  const staircase = new Float64Array(22401).map((_,i)=>
    base + [0,.5,1,1.5,1,.5,0][Math.min(6,Math.floor(i/3200))]);
  const data = {m1:make(true),m2:make(false),stairs:staircase};
  const duration = {m1:700,m2:900,stairs:1120,step:120,constant:Infinity};
  function at(profile,t) {
    if (profile==='step') return base+(t>=10?1:0);
    const v=data[profile];
    if (!v) return base;
    const q=clamp(t/dt,0,v.length-1), i=Math.floor(q);
    return v[i]+(q-i)*((v[i+1]??v[i])-v[i]);
  }
  globalThis.Wind = {at,dt,base,gust,duration,data,filteredWind};
})();
