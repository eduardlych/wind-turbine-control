/*
 * node tests/rotor-test.js            Node 18+, built-ins only
 * node tests/rotor-test.js --pixels   also requires @napi-rs/canvas
 *
 * Compare the rendered mesh and rotor poses to NREL/TP-500-38060 Tables
 * 1-1 and 3-1. Check sampled vertex clearance, then integrate the thesis
 * plant for one minute and check angular displacement. The optional pixel
 * pass measures 108 painted tip centroids and exercises the scene controls.
 * These are visual regression checks. They do not predict structural loads.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../dist/plant.js');
const { Plant } = globalThis;
const source = fs.readFileSync(require.resolve('../dist/rotor.js'), 'utf8');
const tau = Math.PI * 2, deg = tau / 360;
const near = (x, expected, tolerance, label) => assert.ok(
  Math.abs(x - expected) <= tolerance,
  label + ' expected ' + expected + ' ± ' + tolerance + ', got ' + x
);
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function checkGeometry() {
  // Probe the private mesh and the real transform matrices just before
  // projection, in memory. The shipped renderer needs no test-only API.
  const sandbox = {window:{}};
  const close = source.lastIndexOf('})();');
  assert.ok(close > 0, 'Expected the renderer closure');
  vm.runInNewContext(source.slice(0,close) + `
    window.blade = buildBlade();
    window.pose = (angle,beta) => {
      const poses = [];
      projectMesh = (surface,part,basis) => {
        if (part === window.blade) poses.push(basis);
      };
      renderBody({finish(){}},window,{}, {angle,beta,y:0});
      return poses;
    };
  })();`, sandbox);
  const {blade, pose} = sandbox.window;
  const vertices = Array.from(blade.vertices, v => [v[0],v[1],v[2]]);
  const radius = Math.max(...vertices.map(v => Math.hypot(...v)));
  near(radius, Plant.P.R, 1e-5, 'Radius [m]');
  // LE and TE points on the same station give chord and twist independently.
  for (const [r, chord, twist] of [[15.85,4.652,11.480],[32.25,3.748,6.544],[61.6333,1.419,.106]]) {
    const row = vertices.filter(v => v[2] === r);
    assert.ok(row.length >= 4 && row.length%2 === 0, 'Missing cross-section');
    const [a,b] = [row[0],row[row.length/2]];
    const dx = b[0]-a[0], dy = b[1]-a[1];
    near(Math.hypot(dx,dy),chord,1e-9,'Chord [m] at r = '+r);
    near(Math.atan2(dy,dx)/deg,twist,1e-8,'Twist [deg] at r = '+r);
  }
  const tilt = 5*deg, cone = 2.5*deg;
  const shaft = [Math.cos(tilt),0,-Math.sin(tilt)];
  const up = [Math.sin(tilt),0,Math.cos(tilt)];
  const diskR = radius*Math.cos(cone);
  near(2*diskR,125.88,.005,'Projected diameter [m]');
  near(Math.PI*diskR*diskR,Plant.P.A,.05,'Projected area [m²]');
  let gap = Infinity, height = Infinity, poses = 0;
  // Three blades at 120 one-degree steps cover all 360 azimuths. Sample
  // the undeformed tower envelope at pitch 0, 10, ..., 90 degrees.
  for (let beta=0; beta<=90; beta+=10) {
    for (let i=0; i<120; i++) {
      const basis = pose(i*deg,beta);
      assert.equal(basis.length,3,'Expected three blades');
      for (let j=0; j<3; j++) {
        const [chord,depth,span] = basis[j];
        const expected = i*deg+j*tau/3;
        const azimuth = Math.atan2(-span[1],dot(span,up));
        near(wrap(azimuth-expected),0,1e-12,'Blade azimuth [rad]');
        near(dot(span,shaft),-Math.sin(cone),1e-12,'Upwind cone projection');
        near(dot(chord,shaft),Math.sin(beta*deg)*Math.cos(cone),1e-12,'Pitch projection');
        for (const axis of basis[j]) near(dot(axis,axis),1,1e-12,'Unit basis vector');
        for (const [a,b,c] of vertices) {
          const x = chord[0]*a + depth[0]*b + span[0]*c;
          const y = chord[1]*a + depth[1]*b + span[1]*c;
          const z = 90 + chord[2]*a + depth[2]*b + span[2]*c;
          height = Math.min(height,z);
          if (z <= 87.6) {
            const towerRadius = 3 + (.5*3.87 - 3)*z/87.6;
            gap = Math.min(gap, Math.hypot(x-5,y)-towerRadius);
          }
        }
        poses++;
      }
    }
  }
  assert.ok(Number.isFinite(gap) && gap>0,'A blade vertex intersects the tower');
  assert.ok(Number.isFinite(height) && height>0,'A blade vertex intersects the ground');
  console.log({poses, radiusM:radius, projectedRadiusM:diskR, minimumSampledGapM:gap, minimumHeightM:height});
}

function checkRotation() {
  for (const tower of [true,false]) {
    const c = {tower,wind:17.24,...Plant.presets[tower?'tower':'rigid'][0]};
    const state = Plant.init(c);
    let trapezoid=0, peakError=0;
    for (let i=0; i<6000; i++) {
      const omega = state.omega;
      Plant.step(state,c,.01);
      trapezoid += .005*(omega+state.omega);
      peakError = Math.max(peakError, Math.abs(state.angle-trapezoid));
    }
    const turns = state.angle/tau;
    near(turns,12.1,.00001,'LCD1 revolutions in 60 s');
    near(peakError,0,1e-9,'Peak difference from integrated rotor speed [rad]');
    console.log({tower,turns,peakErrorRad:peakError});
  }
}

function checkPixels() {
  const {createCanvas} = require('@napi-rs/canvas');
  // Load the unmodified renderer on an offscreen canvas with mock DOM events.
  const window = {devicePixelRatio:1};
  vm.runInNewContext(source,{window,document:{createElement:()=>createCanvas(1,1)}});
  const w=660,h=440,canvas=createCanvas(w,h),events={};
  canvas.clientWidth=w; canvas.clientHeight=h; canvas.style={};
  canvas.addEventListener=(name,fn)=>{events[name]=fn;};
  canvas.setPointerCapture=()=>{};
  const scene=window.createRotor(canvas);
  const pixels=()=>Buffer.from(canvas.getContext('2d').getImageData(0,0,w,h).data);
  const draw=(angle,beta=19.38,y=0,flow=false)=>scene.draw({angle,beta,y,flow,time:0,wind:17.24});
  let worst=0,centroids=0;
  scene.view('front');
  for(let i=0;i<36;i++) {
    const theta=tau*i/108;
    draw(theta);
    const data=pixels(), bins=[[0,0,0],[0,0,0],[0,0,0]];
    for(let p=0;p<data.length;p+=4) {
      if(data[p]<35 || data[p]<1.3*data[p+1])continue;
      const x=(p/4)%w-w*.5, y=h*.477-Math.floor(p/4/w);
      if(x*x+y*y<(h*.36)**2)continue;
      const k=(Math.round(3*(Math.atan2(x,y)-theta)/tau)+6)%3;
      bins[k][0]+=x;bins[k][1]+=y;bins[k][2]++;
    }
    bins.forEach(([x,y,n],j)=>{
      assert.ok(n>15,'Missing painted blade tip');
      const error=Math.abs(wrap(Math.atan2(x,y)-theta-j*tau/3))/deg;
      // The paint is offset from the pitch axis by the airfoil chord.
      assert.ok(error<2.2,'Unexpected tip direction');
      const apparentRadius=Math.hypot(x,y)/n/h*142;
      assert.ok(apparentRadius>57 && apparentRadius<63,'Unexpected painted band');
      worst=Math.max(worst,error);centroids++;
    });
  }
  scene.reset();draw(.42);
  const initial=pixels();
  draw(.42,19.38,0,true);assert.ok(!pixels().equals(initial),'Wind overlay');
  draw(.42,90);assert.ok(!pixels().equals(initial),'Collective pitch');
  draw(.42,19.38,.05);assert.ok(!pixels().equals(initial),'Fore-aft displacement');
  draw(.42);assert.ok(pixels().equals(initial),'Deterministic redraw');
  const point=(type,id,x,y)=>events[type]({clientX:x,clientY:y,pointerId:id,button:0});
  point('pointerdown',1,20,20);point('pointermove',1,430,185);
  const orbited=pixels();assert.ok(!orbited.equals(initial),'Orbit drag');
  point('pointerdown',2,530,185);point('pointermove',2,630,185);
  assert.ok(!pixels().equals(orbited),'Pinch zoom');
  point('lostpointercapture',2);point('lostpointercapture',1);
  scene.reset();assert.ok(pixels().equals(initial),'Camera reset');
  console.log({centroids,worstTipCentroidErrorDeg:worst});
}

checkGeometry();
checkRotation();
if(process.argv.includes('--pixels'))checkPixels();
console.log('Rotor checks passed.');
