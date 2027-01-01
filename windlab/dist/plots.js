/* DPR-aware canvas plots. Time and log-frequency plots share inspection tools. */
(() => {
  'use strict';
  function interval(span, ticks) {
    const raw=span/ticks, p=10**Math.floor(Math.log10(raw));
    return p*([1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n>=raw/p-1e-8) || 10);
  }
  function fmt(n,step) {
    if(Math.abs(n)<1e-10) return '0';
    if(Math.abs(n)>1e5 || Math.abs(n)<1e-4) return n.toExponential(1);
    let decimals=0;
    while(decimals<6 && Math.abs(step-Math.round(step))>1e-7) {
      decimals++; step*=10;
    }
    return n.toFixed(decimals);
  }
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  function nearest(points,x) {
    let a=0, b=points.length-1;
    while(a<b) {
      const i=(a+b)>>1;
      if(points[i][0]<x) a=i+1; else b=i;
    }
    return a>0 && x-points[a-1][0]<points[a][0]-x ? points[a-1] : points[a];
  }
  function create(id) {
    const host=document.getElementById(id);
    const canvas=document.createElement('canvas'), tip=document.createElement('div');
    tip.className='tip'; tip.hidden=true;
    canvas.setAttribute('role','img');
    host.append(canvas,tip);
    const g=canvas.getContext('2d');
    let mouse=null, latest;
    canvas.addEventListener('pointermove',e=>{
      const r=canvas.getBoundingClientRect();
      mouse=[e.clientX-r.left,e.clientY-r.top];
      if(latest) draw(latest);
    });
    function clear() {mouse=null;tip.hidden=true;if(latest) draw(latest);}
    canvas.addEventListener('pointerleave',clear);
    canvas.addEventListener('pointercancel',clear);
    function draw(options) {
      latest=options;
      const {series,unit,log=false,guide=[],band,decimals=3,xMin,xMax}=options;
      const width=host.clientWidth,height=host.clientHeight;
      if(width<60||height<50) return;
      const dpr=Math.min(2.5,window.devicePixelRatio||1);
      const w=Math.round(width*dpr),h=Math.round(height*dpr);
      if(canvas.width!==w||canvas.height!==h){ canvas.width=w;canvas.height=h; }
      g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,width,height);
      const small=width<515;
      const L=small?45:58, R=width-(small?14:20), T=13, B=height-30;
      let hi=-Infinity,lo=Infinity;
      function include(y){if(Number.isFinite(y)){hi=Math.max(hi,y);lo=Math.min(lo,y);}}
      for(const line of series) for(const p of line.points) include(p[1]);
      guide.forEach(include);
      if(band) band.forEach(include);
      if(!Number.isFinite(hi)){hi=1;lo=0;}
      const mid=(lo+hi)/2;
      const span=Math.max(hi-lo,options.minSpan||.001);
      const nTicks=Math.max(3,Math.min(7,Math.floor((B-T)/30)));
      const step=interval(span*1.08,nTicks);
      const yMin=step*Math.floor((mid-.53*span)/step+1e-9);
      const yMax=step*Math.ceil((mid+.53*span)/step-1e-9);
      const X=log? x=>L+(Math.log10(x)+2)*(R-L)/4 : x=>L+(x-xMin)/(xMax-xMin)*(R-L);
      const Y=y=>B-(y-yMin)*(B-T)/(yMax-yMin);
      function stroke(x1,y1,x2,y2,color,dash=[]) {
        g.beginPath(); g.setLineDash(dash);g.moveTo(x1,y1);g.lineTo(x2,y2);
        g.strokeStyle=color;g.lineWidth=1;g.stroke();g.setLineDash([]);
      }
      function dot(x,y,color,r=3.1) {
        g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fillStyle=color;g.fill();
        g.lineWidth=1.4;g.strokeStyle='#101620';g.stroke();
      }
      const gridColor='#263140';
      g.font=(small?'10':'11')+'px Inter, Arial, sans-serif';
      g.textBaseline='middle'; g.fillStyle='#92a2b9';g.textAlign='right';
      for(let j=0;j<=Math.round((yMax-yMin)/step);j++) {
        const y=yMin+j*step, ypx=Math.round(Y(y))+.5;
        stroke(L,ypx,R,ypx,gridColor);
        g.fillText(fmt(y,step),L-10,ypx,L-10);
      }
      const xStep=log?1:interval(xMax-xMin,Math.max(3,Math.floor((R-L)/90)));
      const start=log?-2:Math.ceil(xMin/xStep-1e-9)*xStep;
      const end=log?2:xMax;
      g.textAlign='center';
      for(let x=start;x<=end+1e-8;x+=xStep) {
        const value=log?10**x:x, xp=Math.round(X(value))+.5;
        stroke(xp,T,xp,B,gridColor,[3,4]);
        g.fillText((log?String(value):fmt(x,xStep))+(log?'':' s'),Math.min(xp,width-16),B+17);
        if(log&&x<2) for(const minor of [2,3,4,5,6,7,8,9]){
          const px=X(minor*value);stroke(px,T,px,B,'#1b2431');
        }
      }
      if(unit){
        g.save();
        g.font='500 '+(small?'10':'11')+'px Inter, Arial, sans-serif';g.textAlign='left';
        const text=unit;
        const tw=g.measureText(text).width;
        g.fillStyle='#101620';g.fillRect(L+3,T-6,tw+8,15);
        g.fillStyle='#a5b7cd';g.fillText(text,L+7,T+1);
        g.restore();
      }
      g.save();g.beginPath();g.rect(L-1,T-1,R-L+2,B-T+2);g.clip();
      if(band) {g.fillStyle='#8cc9df18';g.fillRect(L,Y(band[1]),R-L,Y(band[0])-Y(band[1]));}
      for(const level of guide) stroke(L,Y(level),R,Y(level),'#8090a7aa',[5,5]);
      for(const line of series.slice().reverse()) {
        const points=line.points;
        if(!points.length) continue;
        g.beginPath();g.lineWidth=small?1.65:1.9;g.lineJoin='round';g.lineCap='round';
        g.strokeStyle=line.color;
        let pen=false;
        for(const [x,y] of points) {
          if(!Number.isFinite(y)){pen=false;continue;}
          if(pen)g.lineTo(X(x),Y(y));else g.moveTo(X(x),Y(y));
          pen=true;
        }
        g.stroke();
        const final=points[points.length-1];
        if(!log && id==='timeChart' && final[0]<=xMax)dot(X(final[0]),Y(final[1]),line.color);
        for(const marker of line.markers||[]) {
          if(marker[0]>=.01&&marker[0]<=100)dot(X(marker[0]),Y(marker[1]),line.color,4.2);
        }
      }
      g.restore();
      if(!series.some(line=>line.points.length)){
        g.fillStyle='#b7c8dc';g.fillText('No signal in this window',(L+R)/2,(T+B)/2);
      }
      canvas.setAttribute('aria-label',(options.name||unit)+' vs '+(log?'frequency in radians per second':'time in seconds'));
      if(mouse&&mouse[0]>=L&&mouse[0]<=R&&mouse[1]>=T-3&&mouse[1]<=B+4){
        const x=mouse[0], f=(x-L)/(R-L);
        const value=log?10**(4*f-2):xMin+(xMax-xMin)*f;
        stroke(x,T,x,B,'#c7d7e5a0',[3,3]);
        let html='<small>'+(log?Number(value.toPrecision(4))+' rad/s':value.toFixed(2)+' s')+'</small>';
        for(const line of series) {
          const points=line.points;
          if(!points.length||value<points[0][0]-.0001||value>points[points.length-1][0]+.0001)continue;
          const p=nearest(points,value);
          dot(X(p[0]),Y(p[1]),line.color,4);
          html+='<div><span style="color:'+line.color+'">'+line.label+'</span><b>'+p[1].toFixed(decimals)+'</b></div>';
        }
        tip.innerHTML=html;tip.hidden=false;
        const tw=tip.offsetWidth;
        tip.style.left=clamp(x+tw+16<width?x+12:x-12-tw,0,width-tw)+'px';
        tip.style.top=clamp(mouse[1]-30,0,height-tip.offsetHeight)+'px';
      }else tip.hidden=true;
    }
    return {draw,redraw:()=>latest&&draw(latest)};
  }
  globalThis.Plots={create};
})();
