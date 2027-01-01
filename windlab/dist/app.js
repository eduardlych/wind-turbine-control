/* WindLab – independent controller paths on a shared deterministic wind input. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const all=selector=>Array.from(document.querySelectorAll(selector));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const paths={
    dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    wave:'M2 13h3l3-9 5 16 3-10 2 3h4',
    compare:'M4 20V9M10 20V4M16 20V12M22 20V7',
    book:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
    download:'M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4M7 10l5 5 5-5M12 15V3',
    clock:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0M12 6.5V12l4 2.5',
    reset:'M3 10a9 9 0 1 1 1.4 7M3 4v6h6',
    play:'M6 4l13 8-13 8z',pause:'M6 4h3.5v16H6z M14.5 4H18v16h-3.5z',
    wind:'M2 8h10a3 3 0 1 0-3-3M2 12h17a2.8 2.8 0 1 0-2.8-2.8M4 16h10a3 3 0 1 1-3 3',
    rotor:'M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 10l-1-3 2-6 2 6-1 3M14 12l3 1 4 5-6-1-2-3M10 12l-3 1-4 5 6-1 2-3',
    bolt:'M13.5 2L4 14h7l-1 8 10-13h-7z',
    pitch:'M2 19h20M3 19L16 3M11 9a13 13 0 0 1 5 10',
    tower:'M9 21l2-15h2l2 15M6 21h12M6 4q6-3 12 0M5 10l-2 3 2 3M19 10l2 3-2 3M4 13h3M17 13h3',
    expand:'M9 4H4v5M15 4h5v5M4 15v5h5M15 20h5v-5',
    collapse:'M4 9h5V4M15 4v5h5M4 15h5v5M15 20v-5h5',
    cube:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
    center:'M5 12a7 7 0 1 1 14 0 7 7 0 0 1-14 0M12 2v4M2 12h4M12 18v4M18 12h4M12 12h.01',
    plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M5 5l14 14M5 19L19 5',
    sliders:'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h5m4 0h9M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    gust:'M2 13h4l3-8 4 14 3-10 2 4h4',
    chevron:'M6 9l6 6 6-6',arrow:'M4 12h16M14 6l6 6-6 6',fast:'M3 5l9 7-9 7zM12 5l9 7-9 7z'
  };
  const icon=key=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
  all('i[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i));
  const colors=['#4ce0d4','#ffb667','#c0a3ff','#93a3ba'];
  const labels=['LCD1 PI','ChatGPT PI','Manual','Reference'];
  // signal name, unit, decimals, minimum axis range, scale and nominal guide
  const channels={
    rpm:['Rotor speed','rpm',3,.04,1,12.1],omega:['Angular speed','rad/s',5,.005,1,Plant.P.omega0],
    power:['Electrical power','MW',4,.012,1,5],beta:['Blade pitch','°',3,.1],
    ref:['Pitch reference','°',3,.1],rate:['Pitch rate','°/s',3,.05,1,0],
    y:['Tower deflection','mm',2,1,1000,0],dy:['Tower velocity','mm/s',2,1,1000,0],
    wind:['Wind speed','m/s',3,.2],veff:['Effective wind','m/s',3,.2],
    thrust:['Thrust','kN',2,1,.001],torque:['Aero torque','MN·m',4,.01,.000001],
    cp:['Power coefficient','Cp',5,.01],error:['Speed error','rad/s',5,.001,1,0]
  };
  const options=Object.entries(channels).map(([v,[s]])=>'<option value="'+v+'">'+s+'</option>').join('');
  $('signal').innerHTML=options;$('compareSignal').innerHTML=options;
  $('signal').value='rpm';$('compareSignal').value='y';
  const plots={};
  for(const key of ['timeChart','compChart','magnitude','phase','stepChart'])plots[key]=Plots.create(key);
  const renderer=window.createRotor($('rotor'));
  const telemetry=all('[data-field]').map(el=>[el.dataset.field,el.querySelector('strong')]);
  const profiles={m1:'Model 1',m2:'Model 2',stairs:'Staircase',step:'Tower test',constant:'Constant'};
  const dt=.01, sample=5, historyLimit=72001;
  let mode=0, tower=true, profile='m1', constant=Wind.base, tick=0, speed=1, flow=true;
  let running=!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tab='sim',expanded='',timers={},gust=null,windChanged=false;
  let configs,states,history,metrics=[],dirty=true,lastFrame=0,lastPaint=-1e9,accumulator=0;
  let pitch=Plant.P.beta0,manualStart=null;
  const time=()=>tick/100;
  const rigidStairs=()=>profile==='stairs'&&!tower;
  const duration=()=>rigidStairs()?700:Wind.duration[profile];
  const ended=()=>time()>=duration();
  const presets=()=>Plant.presets[tower?'tower':'rigid'];
  const changed=i=>configs[i].kp!==presets()[i].kp || configs[i].ki!==presets()[i].ki;
  function notify(s) {
    $('toast').textContent=s;$('toast').hidden=false;
    clearTimeout(timers.toast);timers.toast=setTimeout(()=>$('toast').hidden=true,3200);
  }
  function baseWind(t) {
    if(rigidStairs())return Wind.base + [0,.5,1,1.5,1,.5,0][Math.min(6,Math.floor(t/100))];
    return profile==='constant'?constant:Wind.at(profile,t);
  }
  function input(t){
    const pulse=gust?Wind.gust(t,gust.t,gust.length,gust.amp):0;
    return clamp(baseWind(t)+pulse,11.4,25);
  }
  function snapshot() {
    const t=time(),wind=input(t);
    const runs=states.map((s,i)=>{
      const c=configs[i]; c.wind=wind;
      const r=Plant.read(s,c);
      return {rpm:r.rpm,omega:r.omega,wind,power:r.power,beta:r.beta,y:r.y,dy:r.dy,rate:r.rate,
        ref:r.ref,veff:r.veff,thrust:r.thrust,torque:r.torque,cp:r.cp,error:r.error,kp:c.kp,ki:c.ki};
    });
    const row={t,wind,profile,mode,runs,base:baseWind(t)};
    if(history.length && history[history.length-1].t===t) history[history.length-1]=row;
    else history.push(row);
    if(history.length>historyLimit) history.splice(0,1200);
  }
  function advance(ticks) {
    const until=Math.min(tick+ticks,Math.round(duration()*100));
    while(tick<until) {
      const t=time(), v=input(t), next=(profile==='step'||rigidStairs())?v:input((tick+1)/100);
      for(let i=0;i<states.length;i++) {
        const c=configs[i]; c.wind=v;
        Plant.step(states[i],c,dt,next);
      }
      tick++;
      if(tick%sample===0) snapshot();
    }
    if(ended()&&running){running=false;playback();}
  }
  function setManual() {
    states[2]={...states[mode<2?mode:2]};
    pitch=states[2].beta;
    configs[2]={tower,wind:input(time()),pitch,manual:true,kp:0,ki:0};
    manualStart=time();
  }
  function newRun(resetGains=false,start=0) {
    tick=0;accumulator=0;history=[];gust=null;manualStart=null;windChanged=false;
    if(resetGains || !configs) configs=presets().map(p=>({...p,tower,manual:false}));
    configs.length=2;
    states=configs.map(c=>Plant.init(c));
    if(mode===2){
      pitch=profile==='step'?Plant.P.beta0:pitch;
      configs[2]={tower,manual:true,pitch,kp:0,ki:0};
      states[2]=Plant.init(configs[2]);manualStart=0;
    }
    snapshot();
    if(start>0)advance(start*100);
    $('profile').value=profile;$('tower').checked=tower;
    recalc();syncControls();playback();dirty=true;
    lastFrame=0;
  }
  function playback() {
    $('play').innerHTML=icon(running?'pause':'play')+'<span>'+(running?'Pause':ended()?'Replay':'Run')+'</span>';
    $('status').classList.toggle('paused',!running);
    $('status').querySelector('span').textContent=running?'Running':ended()?'Complete':'Paused';
    $('finish').disabled=!Number.isFinite(duration())||ended();
    $('finish').title=profile==='constant'?'Select a finite wind profile to finish a run':'Calculate the remaining samples';
    $('gust').disabled=ended();
    dirty=true;
  }
  function toggle() {
    if(ended())newRun();
    running=!running;
    lastFrame=0;playback();
  }
  const fields={};
  function field(key,title,unit,min,max,step,digits,change) {
    const parent=$(key+'Field');
    parent.innerHTML='<div class="fieldHead"><label for="'+key+'Num">'+title+'</label><div class="numWrap"><input id="'+key+'Num" type="number" step="any" min="'+min+'" max="'+max+'">'+(unit?'<span>'+unit+'</span>':'')+'</div></div>'+
      '<input type="range" id="'+key+'Range" min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+title.replace(/<[^>]*>/g,'')+' slider">';
    const num=$(key+'Num'),slider=$(key+'Range');
    function show(v) {
      if(document.activeElement!==num)num.value=v.toFixed(digits);
      slider.value=v;
      slider.style.setProperty('--progress',clamp(100*(v-min)/(max-min),0,100)+'%');
    }
    function commit(){
      if(num.value!==''&&Number.isFinite(+num.value)){
        const value=clamp(+num.value,min,max);
        change(value);num.value=value.toFixed(digits);show(value);
      }else syncControls();
    }
    num.onchange=commit;
    num.onblur=()=>syncControls();
    num.onkeydown=e=>{if(e.key==='Enter'){num.blur();} if(e.key==='Escape'){num.value='';num.blur();}};
    slider.oninput=()=>{change(+slider.value);show(+slider.value);};
    fields[key]={num,slider,show};
  }
  field('wind','Wind speed','m/s',11.4,25,.01,2,v=>{
    profile='constant';constant=v;$('profile').value=profile;gust=null;windChanged=true;
    if(tick%sample===0)snapshot();
    playback();
  });
  field('kp','Proportional gain <span>Kp</span>','',0,1200,.01,4,v=>updateGains('kp',v));
  field('ki','Integral gain <span>Ki</span>','',0,800,.01,4,v=>updateGains('ki',v));
  field('pitch','Pitch reference','°',0,90,.01,2,v=>{
    pitch=v;configs[2].pitch=v;if(tick%sample===0)snapshot();dirty=true;
  });
  function updateGains(k,v) {
    if(mode===2)return;
    if(tick>0&&configs[mode][k]!==v)windChanged=true;
    configs[mode][k]=v;
    if(k==='ki' && v===0)states[mode].integral=0;
    $('restoreGains').hidden=!changed(mode);
    if(tick%sample===0)snapshot();
    clearTimeout(timers.tune);
    timers.tune=setTimeout(()=>{recalc();dirty=true;},55);
    dirty=true;
  }
  function syncControls() {
    fields.wind.show(baseWind(time()));
    all('[data-mode]').forEach(el=>el.setAttribute('aria-pressed',String(+el.dataset.mode===mode)));
    $('kpField').hidden=$('kiField').hidden=mode===2;
    $('pitchField').hidden=$('manualNote').hidden=mode!==2;
    $('restoreGains').hidden=mode===2||!changed(mode);
    if(mode!==2) {
      fields.kp.show(configs[mode].kp);fields.ki.show(configs[mode].ki);
    }else fields.pitch.show(pitch);
    $('controller').parentElement.parentElement.style.setProperty('--accent',colors[mode]);
    showMetrics();
  }
  function recalc() {
    metrics=configs.slice(0,2).map(c=>Analysis.compute(c));
    showMetrics();dirty=true;
  }
  function fmt(value,d=2) {
    return value===Infinity?'∞':Number.isFinite(value)?value.toFixed(d):'—';
  }
  function showMetrics() {
    const m=metrics[mode],note=$('metricNote');
    $('metricGrid').hidden=!m;
    note.classList.toggle('warn',!!m&&!m.stable);
    if(!m){
      note.hidden=false;note.textContent='Manual pitch is open loop. Select a PI controller to view its margins and step response.';return;
    }
    for(const [id,k,u] of [['pm','pm','°'],['gm','gm',' dB'],['os','overshoot','%'],['ts','settling',' s']]) {
      $(id).innerHTML=fmt(m[k])+(Number.isFinite(m[k])?'<small>'+u+'</small>':'');
    }
    note.hidden=m.stable&&m.bode.length>0;
    note.textContent=m.stable?'Both gains are zero. The PI loop is inactive.':'Unstable linear loop. Reduce gains or restore the preset.';
  }
  // Each legend controls only the corresponding chart or Bode pair.
  const muted={timeLegend:new Set(),compLegend:new Set(),bodeLegend:new Set(),stepLegend:new Set()};
  function legend(id,keys) {
    const host=$(id), hide=muted[id];
    if(keys.every(k=>hide.has(k)))hide.clear();
    const signature=keys.join('-')+' '+[...hide].join('-')+' '+changed(0)+changed(1);
    if(host.dataset.signature!==signature) {
      host.dataset.signature=signature;
      host.innerHTML=keys.map(k=>'<button data-curve="'+k+'" style="--line:'+colors[k]+'" class="'+(k===3?'dashed':'')+'" aria-pressed="'+!hide.has(k)+'"><b></b>'+labels[k]+(k<2&&changed(k)?' *':'')+'</button>').join('')+(id==='bodeLegend'?'<small>Frequency · rad/s</small>':'');
      for(const b of host.querySelectorAll('button')){
        b.onclick=()=>{
          const k=+b.dataset.curve;
          if(hide.has(k))hide.delete(k);
          else if(keys.some(other=>other!==k&&!hide.has(other)))hide.add(k);
          else hide.clear();
          dirty=true;
        };
      }
    }
    return keys.filter(k=>!hide.has(k));
  }
  function line(k,points) {return {label:labels[k],color:colors[k],points};}
  function timePlot(full) {
    const key=$(full?'compareSignal':'signal').value;
    const [name,unit,decimals,minSpan,factor=1,nominal]=channels[key];
    const period=full?0:+$('period').value;
    const t=history[history.length-1].t;
    const xMin=Math.max(history[0].t,period?t-period:0);
    const xMax=period?Math.max(t,xMin+period):Math.max(xMin+1,t);
    const start=Math.max(0,Math.round((xMin-history[0].t)*20));
    const keys=key==='wind'?[]:mode===2?[2,0,1]:[0,1];
    if(nominal!==undefined)keys.push(3);
    const visible=legend(full?'compLegend':'timeLegend',keys);
    const series=[];
    if(key==='wind'){
      const points=[];
      for(let j=start;j<history.length;j++)points.push([history[j].t,history[j].wind]);
      series.push({label:'Wind',color:'#83c7ff',points});
    }
    for(const k of visible.filter(k=>k!==3)){
      const points=[];
      for(let j=start;j<history.length;j++){
        const row=history[j], r=row.runs[k];
        if(r && (k!==2 || row.t>=manualStart))points.push([row.t,r[key]*factor]);
      }
      series.push(line(k,points));
    }
    plots[full?'compChart':'timeChart'].draw({
      name,unit,series,decimals,minSpan,xMin,xMax,guide:visible.includes(3)?[nominal]:[]
    });
  }
  function frequencyPlots() {
    const keys=legend('bodeLegend',[0,1]);
    for(const [id,k,unit,level] of [['magnitude','db','Magnitude · dB',0],['phase','phase','Phase · °',-180]]) {
      const series=keys.map(j=>{
        const m=metrics[j], result=line(j,m.bode.map(p=>[p.w,p[k]]));
        result.markers=k==='db'?m.phaseMargins.map(p=>[p.w,0]):m.gainMargins.map(p=>{
          // Choose the correct equivalent phase branch near the crossover.
          const near=m.bode.reduce((best,a)=>Math.abs(a.w-p.w)<Math.abs(best.w-p.w)?a:best,m.bode[0]);
          return [p.w,360*Math.round((near.phase+180)/360)-180];
        });
        return result;
      });
      plots[id].draw({series,unit,log:true,guide:[level],minSpan:40,decimals:2});
    }
    const sk=legend('stepLegend',[0,1,3]);
    const g=sk.includes(3);
    plots.stepChart.draw({series:sk.filter(k=>k<2).map(j=>line(j,metrics[j].step.map(p=>[p.t,p.value]))),
      xMin:0,xMax:40,unit:'Δω / Δωref',minSpan:1,guide:g?[1]:[],band:g&&sk.filter(k=>k<2).every(k=>metrics[k].finalValue===1)?[.98,1.02]:undefined});
  }
  // Display the published benchmarks only for reproducible, unedited runs.
  function benchmark(stats) {
    const card=$('benchmark');
    const refs=tower ? {m1:['Table 8',.0087305,.019433],m2:['Table 9'],
      stairs:['Table 7',.00082214,.0020814]} : {m1:['Table 3',.00099605,.013047],m2:['Table 4']};
    const reference=refs[profile];
    card.hidden=!ended()||!reference||changed(0)||changed(1)||windChanged;
    if(card.hidden)return;
    const diff=(v,ref)=>{
      const pct=100*(v/ref-1);
      return (pct<0?'−':'+')+Math.abs(pct).toFixed(3)+'%';
    };
    let text='<b>Thesis check · '+reference[0]+'</b><br>';
    if(profile==='m2'){
      const bands=tower ? [
        ['Below 16.74 m/s',p=>p.t>=100 && p.wind<16.74,[.0065594,.018967]],
        ['Above 17.74 m/s',p=>p.t>=100 && p.wind>17.74,[.0022141,.011763]]
      ] : [
        ['100–500 s',p=>p.t>=100 && p.t<=500,[.00063557,.0099444]],
        ['600–800 s',p=>p.t>=600 && p.t<=800,[.00016877,.0020472]]
      ];
      text+='RMS speed error in rad/s at 20 Hz. Parentheses show the difference from the thesis.';
      for(const [name,keep,ref] of bands){
        const rows=history.filter(keep);
        const results=ref.map((v,k)=>{
          const rms=Math.sqrt(rows.reduce((sum,p)=>sum+p.runs[k].error**2,0)/rows.length);
          return labels[k]+' '+rms.toFixed(8)+' ('+diff(rms,v)+')';
        });
        text+='<br>'+name+' · '+results.join(' · ');
      }
    } else {
      const gaps=stats.map((s,i)=>labels[i]+' '+diff(s.rms,reference[i+1]));
      text+='Published RMS speed error was '+reference[1]+' and '+reference[2]+
        ' rad/s. Relative differences in this run are '+gaps.join(' and ')+'.';
      if(profile==='stairs')text+=' Pitch travel differs from the published 15.868° and 13.413°. See the validation report.';
    }
    if(!tower)text+='<br>The final rigid LCD1 gains differ from an earlier archived design. See the validation report.';
    card.innerHTML=text;
  }
  function comparison() {
    const start=profile==='stairs'?(tower?160:100):profile==='constant'||profile==='step'?0:100;
    const last=history[history.length-1].t;
    const t0=Math.max(history[0].t,last>start?start:0);
    const begin=Math.max(0,Math.round((t0-history[0].t)*20));
    const stats=[0,1].map(k=>{
      let squares=0,peak=0,y=0,travel=0,previous=null;
      for(let i=begin;i<history.length;i++){
        const s=history[i].runs[k];
        squares+=s.error*s.error;
        peak=Math.max(peak,Math.abs(s.error));y=Math.max(y,Math.abs(s.y));
        const left=Math.max(0,i-1),right=Math.min(i+1,history.length-1);
        const rate=right===left?0:Math.abs(history[right].runs[k].beta-history[left].runs[k].beta)/((right-left)*.05);
        if(previous!==null)travel+=.025*(rate+previous);
        previous=rate;
      }
      return {rms:Math.sqrt(squares/(history.length-begin)),peak,y:y*1000,travel};
    });
    benchmark(stats);
    $('runRange').textContent=profiles[profile]+'   ·   '+(tower?'Flexible tower':'Rigid tower')+'   ·   '+t0.toFixed(1)+'–'+last.toFixed(1)+' s';
    const table=$('comparison');
    table.querySelector('thead').innerHTML='<tr><th>Metric</th>'+[0,1].map(i=>'<th style="color:'+colors[i]+'">'+labels[i]+(changed(i)?' *':'')+'</th>').join('')+'</tr>';
    const row=(name,unit,pair,k,d=2)=>'<tr><td>'+name+' <span>'+unit+'</span></td>'+pair.map(s=>'<td>'+fmt(s[k],d)+'</td>').join('')+'</tr>';
    const section=s=>'<tr class="group"><td colspan="3">'+s+'</td></tr>';
    table.querySelector('tbody').innerHTML=section('Nonlinear simulation')+
      row('RMS speed error','rad/s',stats,'rms',6)+row('Peak speed error','rad/s',stats,'peak',6)+
      row('Pitch travel','°',stats,'travel')+row('Peak deflection','mm',stats,'y')+
      section('Linear loop at the operating point')+
      row('Proportional gain','Kp',configs.slice(0,2),'kp',4)+row('Integral gain','Ki',configs.slice(0,2),'ki',4)+
      row('Crossover','rad/s',metrics,'wc',4)+row('Phase margin','°',metrics,'pm')+row('Gain margin','dB',metrics,'gm')+
      row('Overshoot','%',metrics,'overshoot')+row('Rise time','s',metrics,'rise',3)+row('Settling time','s',metrics,'settling',3)+
      '<tr><td>Stability</td>'+metrics.map(m=>'<td style="color:'+(m.stable?'#79e5bf':'#ff967a')+'">'+(m.stable?'Stable':'Unstable')+'</td>').join('')+'</tr>';
    $('compareNote').textContent='20 Hz samples. Pitch travel integrates absolute pitch rate. '+
      (start?'Statistics exclude the first '+start+' s once that interval ends. ':'')+
      (changed(0)||changed(1)?'* Edited gains. ':'')+
      (windChanged?'Mixed settings in this run. Restart for unchanged inputs and gains. ':'')+
      (mode===2?'Manual pitch appears on the graph only.':'');
    timePlot(true);
  }
  function paint() {
    const t=time(),c=configs[mode];c.wind=input(t);
    const gainFlag=mode<2&&changed(mode);
    $('restoreGains').hidden=!gainFlag;
    const r=Plant.read(states[mode],c);
    const tenth=Math.floor(tick/10);
    $('clock').textContent=String(Math.floor(tenth/600)).padStart(2,'0')+':'+String(Math.floor((tenth%600)/10)).padStart(2,'0')+'.'+tenth%10;
    fields.wind.show(baseWind(t));
    if(gust&&t>=gust.t+gust.length)gust=null;
    $('gust').querySelector('span').textContent=gust?'Gust · '+(gust.length-(t-gust.t)).toFixed(1)+' s':'Inject gust';
    $('gust').disabled=ended()||!!gust;
    $('runProgress').style.width=Number.isFinite(duration())?100*t/duration()+'%':'0%';
    const alert=$('alert');
    alert.hidden=r.omega>.1;
    alert.textContent='Below model range · restart at rated speed';
    for(const [k,el] of telemetry){
      const value=k==='y'?r.y*1000:r[k];
      const digits=k==='y'?1:k==='power'?3:2;
      el.textContent=k==='y'&&!tower?'Off':fmt(Math.abs(value)<.5*10**(-digits)?0:value,digits);
      if(k==='y')el.parentElement.querySelector('small').hidden=!tower;
    }
    if(tab==='sim')timePlot(false);
    else if(tab==='freq'&&dirty)frequencyPlots();
    else if(tab==='compare')comparison();
  }
  function drawRotor() {
    const s=states[mode];
    renderer.draw({time:time(),angle:s.angle,beta:s.beta,y:s.y,wind:input(time()),flow});
  }
  function frame(now) {
    const elapsed=lastFrame?Math.min(.25,(now-lastFrame)/1000):0;
    lastFrame=now;
    const moving=running&&!document.hidden;
    if(moving) {
      accumulator+=elapsed*speed;
      const n=Math.floor(accumulator/dt);
      if(n>0){advance(n);accumulator-=n*dt;}
    }
    if((moving||dirty)&&tab==='sim'&&(!expanded||expanded==='scene'))drawRotor();
    if(dirty||(moving&&now-lastPaint>=(tab==='compare'?230:80))){
      paint();lastPaint=now;dirty=false;
    }
    requestAnimationFrame(frame);
  }
  function nav(key) {
    if(expanded)expand(expanded);
    for(const name of ['sim','freq','compare'])$(name).hidden=name!==key;
    for(const el of all('[data-tab]')) {
      const active=key===el.dataset.tab;
      el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));
    }
    tab=key;dirty=true;
    if(window.scrollY>80)window.scrollTo(0,0);
  }
  function expand(id) {
    expanded=expanded?'':id;
    document.body.classList.toggle('zoomed',!!expanded);
    for(const btn of all('[data-expand]')){
      const active=expanded===btn.dataset.expand;
      $(btn.dataset.expand).classList.toggle('expanded',active);
      btn.innerHTML=icon(active?'collapse':'expand');
      btn.setAttribute('aria-pressed',String(active));
      btn.title=active?'Collapse (Esc)':'Expand';
    }
    dirty=true;
  }
  for(const btn of all('[data-tab]'))btn.onclick=()=>nav(btn.dataset.tab);
  for(const btn of all('[data-expand]'))btn.onclick=()=>expand(btn.dataset.expand);
  for(const btn of all('[data-mode]'))btn.onclick=()=>{
    const k=+btn.dataset.mode;if(mode===k)return;
    if(k===2)setManual();
    else if(mode===2){states.length=2;configs.length=2;}
    mode=k;
    if(tick%sample===0)snapshot();
    syncControls();dirty=true;
  };
  $('restoreGains').onclick=()=>{
    if(mode===2)return;
    if(tick>0)windChanged=true;
    Object.assign(configs[mode],presets()[mode]);recalc();syncControls();
    if(tick%sample===0)snapshot();
  };
  $('defaults').onclick=()=>{
    mode=0;tower=true;profile='m1';constant=Wind.base;speed=1;flow=true;
    $('speed').value='1';$('signal').value='rpm';$('period').value='60';$('compareSignal').value='y';
    $('amplitude').value='2';$('duration').value='6 s';$('gustLabel').textContent='+2 m/s';
    $('flow').setAttribute('aria-pressed','true');$('camera').value='default';renderer.reset();
    for(const hidden of Object.values(muted))hidden.clear();
    newRun(true,130);notify('Original Model 1 run restored at 130 s');
  };
  $('tower').onchange=()=>{
    tower=$('tower').checked;
    if(!tower&&profile==='step'){profile='constant';constant=Wind.base;mode=0;}
    if(!tower)for(const id of ['signal','compareSignal'])if(['y','dy'].includes($(id).value))$(id).value='rpm';
    newRun(true);notify((tower?'Flexible':'Rigid')+' tower · matching PI gains loaded · time reset');
  };
  $('profile').onchange=()=>{
    if(profile==='step' && mode===2){mode=0;$('signal').value='rpm';}
    profile=$('profile').value;
    const enableTower=profile==='step'&&!tower;
    if(profile==='step'){mode=2;tower=true;$('signal').value='y';}
    else if(profile==='constant')constant=Wind.base;
    newRun(enableTower);
    const info={step:'Manual pitch 19.38° · +1 m/s step at 10 s',stairs:'First change at '+(tower?160:100)+' s · use 30× or Compare → Finish run',m1:'Initial steady wind for 25 s',m2:'Initial steady wind for 30 s',constant:'Adjust speed with the slider or numeric field'};
    notify(info[profile]);
  };
  $('gust').onclick=()=>{
    if(ended()||gust)return;
    const amp=+$('amplitude').value;
    if(profile==='constant'&&((amp>0&&constant>=25)||(amp<0&&constant<=11.4))){
      notify('At wind limit. Choose the opposite gust direction.');return;
    }
    gust={t:time(),length:parseFloat($('duration').value),amp};windChanged=true;
    if(!running)notify('Gust armed · press Run to continue');
    dirty=true;
  };
  $('gustSettings').onclick=()=>{$('gustPop').hidden=!$('gustPop').hidden;};
  $('amplitude').onchange=()=>{
    const a=+$('amplitude').value;
    $('gustLabel').textContent=(a>0?'+':'')+a+' m/s';
  };
  document.addEventListener('click',e=>{if(!e.target.closest('.gustSplit'))$('gustPop').hidden=true;});
  $('restart').onclick=()=>{newRun();notify('Run restarted at 0 s');};
  $('play').onclick=toggle;
  $('finish').onclick=()=>{
    if(ended()||!Number.isFinite(duration()))return;
    running=false;advance(duration()*100-tick);playback();
    notify('Run complete · '+history.length.toLocaleString('en-US')+' samples');
  };
  $('speed').onchange=()=>speed=+$('speed').value;
  $('flow').onclick=()=>{flow=!flow;$('flow').setAttribute('aria-pressed',String(flow));dirty=true;};
  $('camera').onchange=()=>renderer.view($('camera').value);
  $('rotor').addEventListener('pointerdown',()=>$('camera').value='default');
  $('center').onclick=()=>{renderer.reset();$('camera').value='default';};
  $('minus').onclick=()=>renderer.zoom(1/1.18);$('plus').onclick=()=>renderer.zoom(1.18);
  $('signal').onchange=$('period').onchange=$('compareSignal').onchange=()=>dirty=true;
  $('details').onclick=()=>nav('freq');
  $('info').onclick=()=>$('notes').showModal();
  $('close').onclick=()=>$('notes').close();
  document.addEventListener('keydown',e=>{
    if($('notes').open)return;
    if(e.key==='Escape'){
      if(expanded)expand(expanded);
      $('gustPop').hidden=true;
    }
    if(e.code==='Space'&&!['BUTTON','INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)){
      e.preventDefault();toggle();
    }
  });
  document.addEventListener('visibilitychange',()=>{lastFrame=0;dirty=true;});
  window.addEventListener('resize',()=>dirty=true);
  if(window.ResizeObserver) {
    const observer=new ResizeObserver(()=>dirty=true);
    for(const host of all('.plot, .scene'))observer.observe(host);
  }
  if(document.fonts)document.fonts.ready.then(()=>dirty=true);
  function csv() {
    const schema={kp:'Kp',ki:'Ki',omega:'omega_rad_s',rpm:'rotor_rpm',error:'speed_error_rad_s',power:'electrical_MW',
      beta:'pitch_deg',ref:'pitch_ref_deg',rate:'pitch_rate_deg_s',y:'tower_m',dy:'tower_speed_m_s',
      veff:'effective_m_s',cp:'Cp',torque:'aero_torque_Nm',thrust:'thrust_N'};
    const cols=['time_s','profile','tower_enabled','selected','base_m_s','wind_m_s'];
    const names=['lcd1','chatgpt','manual'];
    for(const name of names)for(const col of Object.values(schema))cols.push(name+'_'+col);
    const rows=[cols.join(',')];
    for(const p of history){
      const row=[p.t.toFixed(2),p.profile,Number(tower),names[p.mode],p.base,p.wind];
      for(let i=0;i<3;i++)for(const key of Object.keys(schema))row.push(p.runs[i]?.[key]??'');
      rows.push(row.join(','));
    }
    return rows.join('\r\n')+'\r\n';
  }
  $('export').onclick=()=>{
    const blob=new Blob([csv()],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob), link=document.createElement('a');
    link.href=url;link.download='WindLab-'+profile+'-'+(tower?'tower':'rigid')+'-'+tick+'.csv';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    notify('CSV prepared · '+history.length.toLocaleString('en-US')+' samples at 20 Hz');
  };
  newRun(true,130);
  requestAnimationFrame(frame);
})();
