/*
 * Rigid rotor and first fore-aft displacement rendering. No external assets.
 * Geometry in metres. See Jonkman et al., NREL/TP-500-38060 (2009), Tables
 * 1-1 & 3-1, Sections 4 & 6, included in the thesis project as 38060.pdf.
 *
 * The display takes values from the simulation and never writes back into it.
 * Shell details, interpolated airfoil outlines, livery, sky and airflow are
 * illustrations, not additional aerodynamic or structural model parameters.
 */
(function () {
  'use strict';
  const {sin, cos, PI, max, min, abs, sqrt, floor, ceil} = Math;
  const tau = 2 * PI, deg = PI / 180;
  const clamp = (x, a=0, b=1) => max(a, min(x,b));
  const mix = (a,b,t) => a+(b-a)*t;
  const square = n => n*n;
  const plus = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
  const diff = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const mul = (a,n) => [a[0]*n,a[1]*n,a[2]*n];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const unit = a => mul(a, 1/(sqrt(dot(a,a))||1));
  const origin=[0,0,0], X=[1,0,0], Y=[0,1,0], Z=[0,0,1];
  const tilt = 5*deg, cone = 2.5*deg;
  const shaft=[cos(tilt),0,-sin(tilt)];
  const upright=[sin(tilt),0,cos(tilt)];

  // Coordinates: +x downwind, +z up. Hub center defines the local origin.
  // Chord and twist samples from Table 3-1. Last column controls only the
  // illustrative section depth, transitioning from circular root to airfoil.
  const stations = [
    [2.8667, 3.542,13.308,1], [5.6000, 3.854,13.308,1],
    [8.3333, 4.167,13.308,.74], [11.7500,4.557,13.308,.4],
    [15.850,4.652,11.480,.35], [19.950,4.458,10.162,.35],
    [24.050,4.249,9.011,.30], [28.150,4.007,7.795,.25],
    [32.250,3.748,6.544,.25], [36.350,3.502,5.361,.21],
    [40.450,3.256,4.188,.21], [44.550,3.010,3.125,.18],
    [48.650,2.764,2.319,.18], [52.750,2.518,1.526,.18],
    [56.1667,2.313,.863,.18], [58.9000,2.086,.370,.18],
    [61.6333,1.419,.106,.18]
  ];
  const ivory=[1,.995,.98], red=[1,.26,.125], metal=[.38,.49,.61], dark=[.11,.16,.22];
  const white=[1,1,1];

  function mesh() { return {vertices:[], faces:[]}; }
  function vertex(m,p,n,albedo,ao=1) {
    return m.vertices.push([...p,...n,...albedo,ao])-1;
  }
  function quad(m,a,b,c,d) { m.faces.push(a,b,c, a,c,d); }
  function stitch(m,a,b) {
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      quad(m,a[i],a[j],b[j],b[i]);
    }
  }

  // Revolved surfaces with per-vertex smooth normals.
  function lathe(m,center,axis,profile,color,n=24) {
    const e=unit(cross(axis, abs(axis[2])>.85?X:Z)), f=cross(axis,e);
    let last;
    for(let j=0;j<profile.length;j++){
      const [x,r,ao]=profile[j], row=[];
      const a=profile[max(0,j-1)], b=profile[min(j+1,profile.length-1)];
      for(let i=0;i<n;i++){
        const theta=tau*i/n, rad=plus(mul(e,cos(theta)),mul(f,sin(theta)));
        const normal=unit(plus(mul(rad,b[0]-a[0]),mul(axis,a[1]-b[1])));
        const p=plus(plus(center,mul(axis,x)),mul(rad,r));
        row.push(vertex(m,p,normal,color,ao));
      }
      if(last)stitch(m,last,row);
      last=row;
    }
  }
  function rod(m,a,b,r,c,segments=8) {
    const v=diff(b,a);
    lathe(m,a,unit(v),[[0,r],[sqrt(dot(v,v)),r]],c,segments);
  }
  function box(m,c,half,color) {
    const axes=[X,Y,Z];
    for(let i=0;i<3;i++) for(const s of [-1,1]){
      const normal=mul(axes[i],s),pt=plus(c,mul(normal,half[i]));
      const u=mul(axes[(i+1)%3],half[(i+1)%3]),v=mul(axes[(i+2)%3],half[(i+2)%3]);
      const start=m.vertices.length;
      for(const p of [diff(diff(pt,u),v),plus(diff(pt,v),u),plus(plus(pt,u),v),plus(diff(pt,u),v)])
        vertex(m,p,normal,color);
      quad(m,start,start+1,start+2,start+3);
    }
  }
  function buildTower() {
    const m=mesh();
    const profile=[];
    for(let i=0;i<=12;i++) {
      const t=i/12;
      profile.push([87.6*t, mix(3,3.87/2,t), 1-.36*t**9]);
    }
    const base=[5,0,-90];
    lathe(m,base,Z,profile,ivory,40);
    lathe(m,base,Z,[[-.55,5.3,.68],[.38,5.3,.71],[.55,5.15,.84],[.55,2.88,.8]],metal,36);
    lathe(m,base,Z,[[.54,3.35],[.78,3.35],[.8,2.95]],dark,36);
    for(const z of [22,44,66,85.9,87.36]){
      const r=mix(3,3.87/2,z/87.6);
      lathe(m,base,Z,[[z-.07,r+.02],[z+.07,r+.02]],z>85?metal:[.77,.82,.87],32);
    }
    lathe(m,base,Z,[[87.36,1.97],[87.85,2]],dark,32);
    return m;
  }
  function buildHead() {
    const m=mesh();
    // Nacelle housing and vents. Housing shape and surface detailing are schematic.
    let last;
    for(const [x,w,h] of [[2.55,1.67,1.6],[3.3,2.04,1.75],[10.9,2.04,1.75],[12.15,1.8,1.63],[12.45,1.48,1.34],[12.45,0,0]]){
      const row=[];
      for(let i=0;i<24;i++){
        const a=tau*i/24;
        const q=t=>Math.sign(t)*abs(t)**.32;
        const y=q(cos(a)),z=q(sin(a));
        const normal=unit([x>12?x>12.2?1:.27:x<3?-.43:0,y**5,z**5]);
        row.push(vertex(m,[x,w*y,h*z-.65],normal,white));
      }
      if(last)stitch(m,last,row);
      last=row;
    }
    for (const sign of [-1,1]){
      box(m,[9.4,sign*2.045,-.36],[1.16,.025,.5],metal);
      for(let i=0;i<5;i++) box(m,[9.4,sign*2.08,-.78+.19*i],[1.08,.025,.043],dark);
      box(m,[6.92,sign*2.045,-.35],[.034,.021,1.07],metal);
      box(m,[6.65,sign*2.046,-1.34],[4.09,.025,.08],metal);
      const y=sign*1.35;
      rod(m,[7,y,2],[11,y,2],.045,metal);
      for(const x of [7,9,11])rod(m,[x,y,1],[x,y,2],.045,metal);
    }
    box(m,[8.6,0,1.18],[1.35,.8,.125],metal);
    rod(m,[11,0,1],[11,0,3.5],.072,dark);
    rod(m,[10.4,0,3.45],[11.6,0,3.45],.055,dark);
    lathe(m,[5,0,1],Z,[[0,.17],[.4,.17],[.51,.02]],red,12);
    // Transition from nacelle to spinning hub.
    lathe(m,origin,shaft,[[1.65,1.65],[2.98,1.7]],metal);
    lathe(m,origin,shaft,[[2.38,1.75],[2.62,1.78]],dark);
    lathe(m,origin,shaft,[[1.95,1.81],[2.2,1.8]],ivory);
    lathe(m,origin,shaft,[[-3.72,0],[-3.68,.54],[-3.46,1.1],[-3.05,1.61],[-2.25,2.09],
      [-1.0,2.36],[.7,2.37],[1.86,2.13],[2.03,1.84]],white,36);
    lathe(m,origin,shaft,[[-2.6,1.96],[-2.5,2.01]],[.54,.64,.76],36);
    lathe(m,origin,shaft,[[1.65,2.205],[1.76,2.19]],metal,36);
    return m;
  }
  function buildBlade() {
    const m=mesh();
    // Local axes: chord (LE -> TE), section thickness, radial pitch axis.
    // The local basis rotates with both collective pitch and rotor azimuth.
    const tip=[63,.012,0,.18],root=[1.5,3.4,13.308,1];
    const sample=[root,...stations,[62.65,.85,.03,.18],tip];
    function dimensions(r){
      let j=0;
      while(j<sample.length-2 && sample[j+1][0]<r)j++;
      const a=sample[j],b=sample[j+1];
      const u=clamp((r-a[0])/(b[0]-a[0]));
      return [mix(a[1],b[1],u),mix(a[2],b[2],u)*deg,mix(a[3],b[3],u)];
    }
    function section(r,t) {
      const [c,tw,tc]=dimensions(r);
      const u=clamp((r-5.6)/6.15),f=u*u*(3-2*u),x=(1-cos(t))/2;
      const half=5*tc*(.2969*sqrt(x)-.126*x-.3516*x*x+.2843*x**3-.1036*x**4);
      const a=c*(x-.5+.25*f);
      const b=c*mix(.5*tc*sin(t),half*Math.sign(sin(t))+.025*4*x*(1-x),f);
      return [cos(tw)*a-sin(tw)*b,sin(tw)*a+cos(tw)*b,r];
    }
    const radii=[...sample.map(row=>row[0]),3.55,6.3,6.9,7.6,9,9.7,10.4,11.1,13,54.8,55.55,57.3].sort((a,b)=>a-b);
    const n=28;
    let last,previous;
    for(const r of radii) {
      const color=(r>=54.8 && r<55.55)||r>=57.3 ? red : ivory;
      const row=[];
      for(let i=0;i<n;i++){
        const t=tau*i/n,dt=.001;
        const p=section(r,t);
        const around=diff(section(r,t+dt),section(r,t-dt));
        const along=diff(section(r+.05,t),section(r-.05,t));
        const normal=unit(cross(along,around));
        const shade=.67+.33*clamp((r-2)/4);
        row.push(vertex(m,p,normal,color,shade));
      }
      if(last){
        if(color!==previous){
          const seam=row.map(index=>{
            const v=m.vertices[index];
            return vertex(m,v.slice(0,3),v.slice(3,6),previous,v[9]);
          });
          stitch(m,last,seam);
        } else stitch(m,last,row);
      }
      previous=color;
      last=row;
    }
    lathe(m,origin,Z,[[1.65,1.81],[2.54,1.815]],metal);
    lathe(m,origin,Z,[[2.50,1.835],[2.68,1.835]],dark);
    lathe(m,origin,Z,[[2.68,1.844],[2.95,1.86]],white);
    lathe(m,origin,Z,[[2.95,1.856],[3.06,1.837]],metal);
    for(let i=0;i<12;i++){
      const t=tau*i/12;
      rod(m,[1.79*cos(t),1.79*sin(t),2.36],[1.86*cos(t),1.86*sin(t),2.36],.068,dark,5);
    }
    return m;
  }

  // Software z-buffer with subpixel coverage, so file:// works without a
  // hardware WebGL context. Only samples touched by a triangle need resolving.
  function raster(w,h,aa) {
    const source=document.createElement('canvas');
    source.width=w; source.height=h;
    const ctx=source.getContext('2d');
    const buf=ctx.createImageData(w,h);
    const count=aa*aa;
    const width=w*aa,height=h*aa;
    const depth=new Float32Array(w*h*count);
    const rgb=new Uint32Array(depth.length);
    const dirty=new Int32Array(w*h);
    const touched=new Uint8Array(w*h);
    let used=0;

    function triangle(a,b,c) {
      if(a[1]>b[1]) {const k=a;a=b;b=k;}
      if(b[1]>c[1]) {const k=b;b=c;c=k;}
      if(a[1]>b[1]) {const k=a;a=b;b=k;}
      const start=max(0,ceil(a[1])),end=min(height,ceil(c[1]));
      if(start>=end)return;
      const x1=b[0]-a[0],x2=c[0]-a[0],y1=b[1]-a[1],y2=c[1]-a[1];
      const area=x1*y2-x2*y1;
      if(abs(area)<1e-8)return;
      const dx1=y2/area, dx2=-y1/area;
      const dy1=-x2/area,dy2=x1/area;
      const dz1=b[2]-a[2],dz2=c[2]-a[2];
      const dr1=b[3]-a[3],dr2=c[3]-a[3];
      const dg1=b[4]-a[4],dg2=c[4]-a[4];
      const db1=b[5]-a[5],db2=c[5]-a[5];
      for(let y=start;y<end;y++){
        const dy=y-a[1];
        const e0=a[0]+x2*dy/y2;
        const e1=y<b[1]?a[0]+x1*dy/y1:b[0]+(x2-x1)*(y-b[1])/(y2-y1);
        const first=max(0,ceil(min(e0,e1))),last=min(width,ceil(max(e0,e1)));
        if(first>=last)continue;
        let u=(first-a[0])*dx1+dy*dy1, v=(first-a[0])*dx2+dy*dy2;
        const row=floor(y/aa)*w, yi=(y%aa)*aa;
        for(let x=first;x<last;x++,u+=dx1,v+=dx2) {
          const pixel=row+floor(x/aa);
          const index=pixel*count+yi+(x%aa);
          const z=a[2]+dz1*u+dz2*v;
          if(z<=depth[index])continue;
          if(!touched[pixel]){touched[pixel]=1;dirty[used++]=pixel;}
          depth[index]=z;
          rgb[index]=((a[3]+dr1*u+dr2*v)<<16)|((a[4]+dg1*u+dg2*v)<<8)|(a[5]+db1*u+db2*v);
        }
      }
    }
    function finish() {
      const px=buf.data;
      for(let t=0;t<used;t++){
        const i=dirty[t];
        let r=0,g=0,b=0,a=0;
        for(let k=i*count;k<(i+1)*count;k++){
          if(depth[k]>0){
            const color=rgb[k];
            r+=color>>>16;g+=(color>>>8)&255;b+=color&255;
            a++;
            depth[k]=0;
          }
        }
        px[i*4]=r/a; px[i*4+1]=g/a; px[i*4+2]=b/a;
        px[i*4+3]=255*a/count;
        touched[i]=0;
      }
      ctx.putImageData(buf,0,0);
      for(let t=0;t<used;t++)px[dirty[t]*4+3]=0;
      used=0;
      return source;
    }
    return {triangle,finish,aa};
  }

  function projectMesh(surface, meshData, basis, camera, displacement, isTower=false) {
    const {right,up,eye,cx,cy,scale,distance}=camera;
    const {vertices,faces}=meshData, [a,b,c]=basis;
    if(!meshData.projected) meshData.projected=vertices.map(()=>new Float32Array(6));
    const buffer=meshData.projected;
    const aa=surface.aa;
    for(let i=0;i<vertices.length;i++) {
      const v=vertices[i], out=buffer[i];
      // The one-mode thesis model specifies top displacement only. A smooth
      // cantilever interpolation joins the moving hub to the fixed base.
      const t=isTower?clamp((v[2]+90)/87.6):1;
      const x=v[0]*a[0]+v[1]*b[0]+v[2]*c[0]+displacement*t*t*(3-t)/2;
      const y=v[0]*a[1]+v[1]*b[1]+v[2]*c[1],z=v[0]*a[2]+v[1]*b[2]+v[2]*c[2];
      const perspective=distance/(distance-(x*eye[0]+y*eye[1]+z*eye[2]));
      out[0]=aa*(cx+(x*right[0]+y*right[1]+z*right[2])*scale*perspective)-.5;
      out[1]=aa*(cy-(x*up[0]+y*up[1]+z*up[2])*scale*perspective)-.5;
      out[2]=perspective;
      const nx=v[3]*a[0]+v[4]*b[0]+v[5]*c[0];
      const ny=v[3]*a[1]+v[4]*b[1]+v[5]*c[1];
      const nz=v[3]*a[2]+v[4]*b[2]+v[5]*c[2];
      const across=nx*right[0]+ny*right[1]+nz*right[2];
      const vertical=nx*up[0]+ny*up[1]+nz*up[2];
      const toward=nx*eye[0]+ny*eye[1]+nz*eye[2];
      // Soft warm key, cool sky fill and a narrow rim across the gel coat.
      const light=clamp(-.655*across+.53*vertical+.543*toward);
      const spec=clamp(-.37*across+.30*vertical+.879*toward);
      const spec8=square(square(square(spec))),glint=spec8*spec8*spec8;
      const back=clamp(.918*across+.374*vertical-.11*toward);
      const rim=back*square(square(back));
      const edge=square(square(clamp(1-abs(toward))));
      const ao=v[9]*(isTower?(.75+.25*t):1);
      const lit=light*ao,shine=ao*(glint*47+edge*26);
      out[3]=clamp(v[6]*(ao*(78+13*nz+85*rim)+153*lit)+shine,0,255);
      out[4]=clamp(v[7]*(ao*(106+14*nz+93*rim)+136*lit)+shine,0,255);
      out[5]=clamp(v[8]*(ao*(145+15*nz+112*rim)+101*lit)+shine,0,255);
    }
    for(let i=0;i<faces.length;i+=3){
      surface.triangle(buffer[faces[i]],buffer[faces[i+1]],buffer[faces[i+2]]);
    }
  }

  function renderBody(surface, model, camera, {angle,beta,y}) {
    projectMesh(surface,model.tower,[X,Y,Z],camera,y,true);
    projectMesh(surface,model.head,[X,Y,Z],camera,y);
    const bp=beta*deg, cp=cos(bp),sp=sin(bp);
    for(let k=0;k<3;k++){
      const azimuth=angle+k*tau/3;
      const radial=plus(mul(upright,cos(azimuth)),mul(Y,-sin(azimuth)));
      const forward=plus(mul(upright,-sin(azimuth)),mul(Y,-cos(azimuth)));
      const span=diff(mul(radial,cos(cone)),mul(shaft,sin(cone)));
      const axial=cross(span,forward);
      const chord=diff(mul(axial,sp),mul(forward,cp));
      const depth=plus(mul(axial,cp),mul(forward,sp));
      projectMesh(surface,model.blade,[chord,depth,span],camera,y);
    }
    return surface.finish();
  }

  // At wide zoom, continue the distant ridges into the foreground. Anchor the
  // drawing at the projected fixed base, independent of tower-top motion.
  function foreground(ctx,camera,w,h) {
    const {up,right,eye,scale,distance,cx,cy}=camera;
    const k=scale*distance/(distance-5*eye[0]+90*eye[2]);
    const x0=cx+k*5*right[0],y0=cy-k*(5*up[0]-90*up[2]);
    if(y0>h+12*k)return;
    const fill=ctx.createLinearGradient(0,y0-4*k,0,y0+max(h*.13,26*k));
    fill.addColorStop(0,'#1c344b');
    fill.addColorStop(.28,'#10273e');
    fill.addColorStop(1,'#061123');
    ctx.fillStyle=fill;
    ctx.beginPath();
    ctx.moveTo(0,h);
    for(let i=0;i<=200;i++){
      const x=w*i/200,q=(x-x0)/w;
      const rough=sin(q*22)+.4*sin(q*51)+.16*sin(q*161)+.09*sin(q*410);
      const y=y0-3.5*k+h*(.12*q*q+.03*rough*clamp(abs(q)*8));
      ctx.lineTo(x,y);
    }
    ctx.lineTo(w,h);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(0,8,19,.49)';
    ctx.beginPath();
    ctx.ellipse(x0+5*k,y0+.65*k,14*k,1.58*k,.02,0,tau);
    ctx.fill();
  }

  function randomSequence(seed) {
    return function() {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
  }
  // Procedural atmosphere rendered just once per viewport size. Multiple
  // roughness scales create a distant ridge with a thin band of valley haze.
  function panorama(width,height) {
    const random=randomSequence(543220);
    const map=Float32Array.from({length:65536},()=>random()-.5);
    function noise(x,y) {
      const i=floor(x),j=floor(y);
      let u=x-i,v=y-j;
      u=u*u*(3-2*u);v=v*v*(3-2*v);
      const ix=i&255,jx=(i+1)&255,iy=(j&255)*256,jy=((j+1)&255)*256;
      return mix(mix(map[iy+ix],map[iy+jx],u),mix(map[jy+ix],map[jy+jx],u),v);
    }
    const sky=document.createElement('canvas');
    const factor=min(1,990/width,600/height);
    const w=sky.width=ceil(width*factor),h=sky.height=ceil(height*factor);
    const ctx=sky.getContext('2d');
    const data=ctx.createImageData(w,h),pixels=data.data;
    const palette=[
      [0,6,16,35],[.25,12,35,66],[.52,25,60,101],
      [.67,45,91,136],[.76,82,135,178],[.84,117,166,200],[1,56,95,132]
    ];
    for(let j=0;j<h;j++) {
      const v=j/h;
      let p=0;
      while(v>palette[p+1][0])p++;
      const a=palette[p],b=palette[p+1],u=(v-a[0])/(b[0]-a[0]);
      const r=mix(a[1],b[1],u),g=mix(a[2],b[2],u),blue=mix(a[3],b[3],u);
      const glow=Math.exp(-((v-.81)**2)*36);
      for(let i=0;i<w;i++){
        const x=i/w,y=v+.09*x;
        const cumulus=noise(x*4,y*9)+.55*noise(x*10+12,y*36)+.24*noise(x*37,y*130);
        const cirrus=noise(x*6+1,y*84+3*cumulus)+.4*noise(x*11,y*159)+.27*noise(x*29,y*318);
        const cloud=clamp(.65*cumulus+.4*cirrus-.015)*25*(.19+v);
        const lum=glow*Math.exp(-((x-.27)**2)*8);
        const vignette=1-.64*(x-.5)**2;
        const k=4*(i+j*w), grain=(random()-.5)*1.6;
        pixels[k]=(r+55*lum+cloud)*vignette+grain;
        pixels[k+1]=(g+40*lum+cloud)*vignette+grain;
        pixels[k+2]=(blue+25*lum+cloud)*vignette+grain;
        pixels[k+3]=255;
      }
    }
    const ridges=[
      [.735,.130,[70,116,158],[117,162,193]],
      [.773,.123,[49,91,135],[95,144,177]],
      [.80,.127,[33,69,106],[80,124,159]],
      [.844,.102,[19,50,82],[64,104,144]],
      [.88,.135,[12,35,58],[38,70,100]],
      [.95,.15,[8,23,41],[15,34,52]]
    ];
    ridges.forEach(([base,amp,shade,fog],layer)=>{
      const ridge=new Float32Array(w);
      for(let i=0;i<w;i++) {
        const x=i/w;
        let elevation=0;
        for(let k=0;k<10;k++){
          const n=noise(x*3.35*2**k,132*layer+31*k+7);
          elevation+=(abs(n)-.20)*1.59**(-k);
        }
        ridge[i]=h*(base+amp*elevation+.042*sin(PI*x)+(layer<4?0:.026*sin(x*5+.6)));
      }
      for(let i=0;i<w;i++) {
        const x=i/w;
        const slope=(ridge[min(w-1,i+5)]-ridge[max(0,i-5)])/10;
        const light=clamp(.4-.7*slope);
        const edge=min(1.0,4*x,4-4*x);
        for(let j=max(0,floor(ridge[i]));j<h;j++) {
          const y=j/h,depth=(j-ridge[i])/h;
          const granite=noise(x*74-y*34,layer*4+y*29)+.5*noise(x*191+y*45,y*59);
          const haze=noise(x*7+layer,y*68)+.4*noise(x*18+layer,y*156);
          const mist=clamp(((y-base)*9+.24)+haze*.18);
          const relief=clamp(1-abs(depth)*17)*(light*10+granite*9);
          const brightness=(.85+.15*edge)*(1-.18*x);
          const grain=(random()-.5)*2.2;
          const k=4*(i+j*w);
          for(let c=0;c<3;c++)
            pixels[k+c]=(mix(shade[c],fog[c],mist)+relief+grain)*brightness;
        }
      }
    });
    ctx.putImageData(data,0,0);
    for(let i=0;i<floor(w*h/4500);i++) {
      const x=random()*w,y=random()*.48*h;
      ctx.fillStyle='rgba(200,233,255,'+random()*.48*(1-y/h*2)+')';
      ctx.beginPath();
      ctx.arc(x,y,(.35+random()*.75)*min(1.4,h/450),0,tau);
      ctx.fill();
    }
    return sky;
  }

  // Wind travels along +x. Tracers are projected from three dimensions,
  // sorted either side of the hub and faded out as they leave the volume.
  // Nominal wind is integrated over time to prevent jumps during a gust.
  function makeFlow() {
    const random=randomSequence(900);
    return Array.from({length:380},()=>({
      phase:random(),y:(random()-.5)*310,z:(random()-.5)*175,
      length:9+random()*17,alpha:.14+random()*.46
    }));
  }
  function flowLayer(ctx,tracers,travel,cam,w,h,near,dpr) {
    const {right,up,eye,scale,distance,cx,cy}=cam;
    const count=clamp(floor(w*h/(960*dpr*dpr)),190,tracers.length)
      *clamp(142*scale/min(w,h),.65,1);
    ctx.save();
    ctx.lineCap='round';
    for(let i=0;i<count;i++){
      const p=tracers[i],phase=p.phase+travel/330;
      const x=(phase-floor(phase)-.5)*330, y=p.y,z=p.z;
      const depth=x*eye[0]+y*eye[1]+z*eye[2];
      if((depth>0)!==near||depth>distance*.75)continue;
      const projection=distance/(distance-depth);
      const px=scale*projection*(x*right[0]+y*right[1]);
      const py=-scale*projection*(x*up[0]+y*up[1]+z*up[2]);
      const px1=cx+px,py1=cy+py;
      const fade=clamp((165-abs(x))/25)*clamp((.9-py1/h)*9)*clamp(py1/h*10);
      if(!fade||abs(px)>w*.72)continue;
      const length=p.length*projection*scale/(1+p.length*eye[0]/(distance-depth));
      const dx=length*(right[0]+eye[0]*px/(scale*distance));
      const dy=length*(-up[0]+eye[0]*py/(scale*distance));
      const alpha=p.alpha*fade*(near?.6:.95);
      const gradient=ctx.createLinearGradient(px1-dx,py1-dy,px1,py1);
      gradient.addColorStop(0,'rgba(61,188,253,0)');
      gradient.addColorStop(.85,'rgba(108,221,255,'+alpha+')');
      gradient.addColorStop(1,'rgba(174,245,255,'+alpha+')');
      ctx.strokeStyle=gradient;
      ctx.lineWidth=dpr*(.27+.54*clamp(projection,.5,1.8));
      ctx.beginPath();ctx.moveTo(px1-dx,py1-dy);ctx.lineTo(px1,py1);ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Bind one scene to a CSS-sized canvas. The caller owns the clock.
   * draw() accepts simulation time [s], accumulated angle [rad], collective
   * pitch beta [deg], downwind displacement y [m], wind [m/s] and a flow
   * visibility flag. View changes can redraw the last state while paused.
   */
  window.createRotor=function createRotor(canvas) {
    const ctx=canvas.getContext('2d',{alpha:false});
    const model={tower:buildTower(),head:buildHead(),blade:buildBlade()};
    const particles=makeFlow();
    const poses={default:[31,-5],front:[0,5],side:[90,0]};
    let [yaw,elevation]=poses.default;
    let zoom=1,travel=0,previous=null,active=null;
    let sky,frame,w=0,h=0,rw=0,rh=0,ratio=1,dpr=1;
    let lastInput=null,rendered=null,travelWind=0;
    let clipWidth=0;
    function resize(){
      dpr=min(window.devicePixelRatio||1,2);
      const width=Math.round(canvas.clientWidth*dpr),height=Math.round(canvas.clientHeight*dpr);
      if(!width||!height)return false;
      // A central crop saves memory when the parent panel is wide. At
      // normal zoom the entire swept disk lies inside this viewport.
      const crop=zoom<=1.05?min(width,ceil(height*1.04)):width;
      if(width===w && height===h && crop===clipWidth)return true;
      if(width!==w||height!==h){canvas.width=w=width;canvas.height=h=height;}
      if(!sky)sky=panorama(min(990,max(680,w)),min(600,max(410,h)));
      clipWidth=crop;
      ratio=min(1,980/h,1270/clipWidth);
      rw=ceil(clipWidth*ratio);rh=ceil(h*ratio);
      frame=raster(rw,rh,h<610?3:2);
      rendered=null;
      return true;
    }
    function draw(input){
      lastInput=input;
      if(!resize())return;
      const {time=0,angle=0,beta=0,y=0,wind=0,flow=true}=input;
      if(rendered && rendered.angle===angle && rendered.beta===beta &&
         rendered.y===y && rendered.flow===flow && rendered.yaw===yaw &&
         rendered.elevation===elevation && rendered.zoom===zoom &&
         previous===time && travelWind===wind)return;
      rendered={angle,beta,y,flow,yaw,elevation,zoom};
      if(previous!==null && time>=previous){
        travel+=(time-previous)*(wind+travelWind)/2;
      } else travel=0;
      previous=time;travelWind=wind;
      const a=yaw*deg,e=elevation*deg;
      const right=[sin(a),-cos(a),0],eye=[-cos(a)*cos(e),-sin(a)*cos(e),sin(e)];
      const up=cross(eye,right);
      const fit=min(h,w);
      const camera={eye,right,up,distance:252,scale:fit*zoom/142,cx:w*.5,cy:h*.477};
      const shift=sin(a-poses.default[0]*deg);
      const pitch=clamp((elevation-poses.default[1])/33,-1,1);
      const rise=.44*max(0,pitch);
      const bgHeight=h*(1.09+rise);
      ctx.drawImage(sky,-w*(.05+.049*shift),-h*(.05+.035*pitch+rise),w*1.1,bgHeight);
      if(flow)flowLayer(ctx,particles,travel,camera,w,h,false,dpr);
      foreground(ctx,camera,w,h);
      const target={...camera,cx:rw*.5,cy:rh*.477,scale:camera.scale*ratio};
      const turbine=renderBody(frame,model,target,{angle,beta,y});
      ctx.drawImage(turbine,floor((w-clipWidth)*.5),0,clipWidth,h);
      if(flow)flowLayer(ctx,particles,travel,camera,w,h,true,dpr);
    }
    function redraw(){if(lastInput)draw(lastInput);}
    function changeZoom(factor){zoom=clamp(zoom*factor,.62,5);redraw();}
    function view(name){[yaw,elevation]=poses[name]||poses.default;redraw();}
    function reset(){zoom=1;view('default');}
    const contacts=new Map();
    function anchor() {
      const [a,b]=contacts.values();
      if(!a){active=null;canvas.style.cursor='grab';return;}
      active={x:a.x,y:a.y,yaw,elevation,zoom,
        span:b?max(1,Math.hypot(a.x-b.x,a.y-b.y)):0};
      canvas.style.cursor='grabbing';
    }
    canvas.style.touchAction='none';
    canvas.style.cursor='grab';
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0||contacts.size>=2)return;
      contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      canvas.setPointerCapture(e.pointerId);
      anchor();
    });
    canvas.addEventListener('pointermove',e=>{
      if(!active||!contacts.has(e.pointerId))return;
      contacts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      const [a,b]=contacts.values();
      if(b){
        zoom=clamp(active.zoom*Math.hypot(a.x-b.x,a.y-b.y)/active.span,.62,5);
      }else{
        yaw=active.yaw+(a.x-active.x)*.42;
        elevation=clamp(active.elevation+(a.y-active.y)*.32,-19,50);
      }
      redraw();
    });
    canvas.addEventListener('lostpointercapture',e=>{
      contacts.delete(e.pointerId);
      anchor();
    });
    canvas.addEventListener('dblclick',reset);
    return {draw,reset,view,zoom:changeZoom};
  };
})();
