/*
 * Browser-free smoke test for WindLab. Run with Node 20+, sax and
 * @napi-rs/canvas. From the project root, optional developer setup is
 * npm install --no-save sax@1.6.1 @napi-rs/canvas@0.1.100
 * node tests/ui-test.js
 * CHART_WIDTH=335 CHART_DPR=2 node tests/ui-test.js
 * node tests/ui-test.js ./WindLab-NREL-5MW.html
 * Supply only a trusted WindLab build. This test runs its scripts in Node.
 *
 * PNGs go into a fresh OS temp directory unless UI_OUTPUT names a folder.
 * Set NO_IMAGES=1 to suppress PNG output. No download leaves the process.
 * The only rendered images are the application's own
 * canvases. Dimensions, DOM events and time are emulated. This is not a
 * browser layout, screenshot, accessibility or native download test.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const sax = require('sax');
process.env.DISABLE_SYSTEM_FONTS_LOAD = '1';
const { createCanvas, GlobalFonts, DOMMatrix, Path2D, ImageData, Image } = require('@napi-rs/canvas');

const targetPath = path.resolve(process.argv[2] || path.join(__dirname,'../dist'));
const htmlPath = fs.statSync(targetPath).isDirectory() ? path.join(targetPath,'index.html') : targetPath;
const src = path.dirname(htmlPath);
const rawPage = fs.readFileSync(htmlPath,'utf8');
const inlineScripts = [];
const markup = rawPage.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'')
  .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (_,start,content,end) => {
    inlineScripts.push(content);
    return start + end;
  });
console.log('Testing',path.basename(htmlPath));
const out = process.env.UI_OUTPUT || (process.env.NO_IMAGES==='1' ? null :
  fs.mkdtempSync(path.join(require('node:os').tmpdir(),'windlab-')));
if (out) {
  fs.mkdirSync(out, { recursive:true });
  console.log('Canvas image output', out);
}
const W = +(process.env.CHART_WIDTH || 880);
const dpr = +(process.env.CHART_DPR || 1);
const mobile = W < 500;
const H = mobile ? 315 : 430;
const pngPrefix = 'ui-' + W + (dpr === 1 ? '' : 'x' + dpr) + '-';
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const embeddedFont = rawPage.match(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/);
if (embeddedFont) GlobalFonts.register(Buffer.from(embeddedFont[1],'base64'), 'Inter');
else if (fs.existsSync(path.join(src, 'Inter.woff2'))) GlobalFonts.registerFromPath(path.join(src, 'Inter.woff2'), 'Inter');
const downloads = [], payloads = new Map(), frames = new Map(), timeouts = new Map();
let virtualNow = 50, tickID = 0;
const camel = key => key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const hyphen = key => key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
const memoSelectors = new Map(), idCache = new Map();
function matchesSimple(el, query) {
  if (!el || !el.tagName) return false;
  const no = query.match(/:not\(([^)]+)\)/);
  if (no && matchesSimple(el, no[1])) return false;
  if (no) query = query.replace(no[0], '');
  if (query.includes(':checked') && !(el.checked || el.selected)) return false;
  const tag = query.match(/^[a-z0-9-]+/i)?.[0];
  if (tag && tag.toUpperCase() !== el.tagName) return false;
  for (const [, id] of query.matchAll(/#([\w-]+)/g)) if (id !== el.id) return false;
  for (const [, cls] of query.matchAll(/\.([\w-]+)/g)) if (!el.classList.contains(cls)) return false;
  for (const [, key, val] of query.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g)) {
    if (!el.hasAttribute(key) || (val !== undefined && el.getAttribute(key) !== val)) return false;
  }
  return true;
}
function matches(el, query) {
  if (!memoSelectors.has(query)) memoSelectors.set(query, query.split(',').map(p => p.trim().split(/\s+/).reverse()));
  return memoSelectors.get(query).some(parts => {
    let cursor = el;
    if (!matchesSimple(cursor, parts[0])) return false;
    for (let i = 1; i < parts.length; i++) {
      cursor = cursor.parentElement;
      if (parts[i] === '>') { if (!matchesSimple(cursor, parts[++i])) return false; }
      else {
        while (cursor && !matchesSimple(cursor, parts[i])) cursor = cursor.parentElement;
        if (!cursor) return false;
      }
    }
    return true;
  });
}
class MockEvent {
  constructor(type, props = {}) {
    Object.assign(this, { type, button: 0, pointerId: 1, bubbles: true, clientX: W/2, clientY: 70 }, props);
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.cancelBubble = true; }
  stopImmediatePropagation() { this.stopPropagation(); this.stopNow = true; }
}
class Events {
  addEventListener(type, cb) { (this.listeners[type] ??= []).push(cb); }
  removeEventListener(type, cb) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== cb); }
  dispatchEvent(e) {
    e.target ??= this;
    e.currentTarget = this;
    if (typeof this['on'+e.type] === 'function') this['on'+e.type](e);
    for (const fn of this.listeners[e.type] || []) { if (e.stopNow) break; fn.call(this, e); }
    if (!e.cancelBubble && e.bubbles && this.parentElement) this.parentElement.dispatchEvent(e);
    return !e.defaultPrevented;
  }
}
function parseInto(parent, html) {
  const parser = sax.parser(false, { lowercase: true });
  const stack = [parent];
  parser.onopentag = tag => {
    const child = element(tag.name);
    for (const [k,v] of Object.entries(tag.attributes)) child.setAttribute(k, v);
    stack.at(-1).appendChild(child);
    stack.push(child);
  };
  parser.onclosetag = () => stack.pop();
  parser.ontext = text => stack.at(-1)?.childNodes.push(text);
  parser.write('<mockroot>' + html.replace(/<(input|br|hr|img|meta|link)\b([^>]*?)\/?\s*>/gi, '<$1$2/>') + '</mockroot>').close();
  const wrapper = parent.childNodes.pop();
  parent.append(...wrapper.childNodes);
}
class Element extends Events {
  get nodeName() { return this.tagName; }
  get nodeType() { return 1; }
  get parentNode() { return this.parentElement; }
  get children() { return this.childNodes.filter(node => typeof node === 'object'); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get nextElementSibling() { const children = this.parentElement?.children || []; return children[children.indexOf(this) + 1] || null; }
  get isConnected() { return document.contains(this); }
  get textContent() { return this.childNodes.map(n => typeof n === 'string' ? n : n.textContent).join(''); }
  set textContent(value) { this.replaceChildren(String(value ?? '')); }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  set innerHTML(html) { this.replaceChildren(); if (html) parseInto(this, String(html)); }
  get innerHTML() { return this.childNodes.map(n => typeof n === 'string' ? n : n.outerHTML).join(''); }
  get outerHTML() {
    const attr = Object.keys(this.attrs).map(key => ' '+key+'="'+this.attrs[key]+'"').join('');
    return '<'+this.tagName+attr+'>'+this.innerHTML+'</'+this.tagName+'>';
  }
  set outerHTML(html) {
    const parent = this.parentElement, fragment = element('div');
    parseInto(fragment, String(html)); this.replaceWith(...fragment.children);
  }
  get options() { return this.children.filter(c => c.tagName === 'OPTION'); }
  get selectedIndex() {
    const idx = this.options.findIndex(c => c.selected);
    return idx < 0 && this.options.length ? 0 : idx;
  }
  set selectedIndex(index) { this.options.forEach((c,i) => c.selected = index === i); }
  get selectedOptions() { return this.options.filter((c,i) => i === this.selectedIndex); }
  get value() {
    if (this.tagName === 'SELECT') return this.options[this.selectedIndex]?.value ?? '';
    return this.currentVal ?? this.attrs.value ?? (this.tagName === 'OPTION' ? this.textContent.trim() : '');
  }
  set value(newVal) {
    if (this.tagName === 'SELECT') this.selectedIndex = this.options.findIndex(c => c.value === String(newVal));
    else this.currentVal = String(newVal);
  }
  get valueAsNumber() { return Number(this.value); }
  get classList() {
    const classes = new Set(this.className.split(/\s+/).filter(Boolean));
    const sync = () => this.className = [...classes].join(' ');
    return {
      add: (...keys) => { keys.forEach(k => classes.add(k)); sync(); },
      remove: (...keys) => { keys.forEach(k => classes.delete(k)); sync(); },
      contains: key => classes.has(key),
      toggle: (key, active = !classes.has(key)) => { if (active) classes.add(key); else classes.delete(key); sync(); return !!active; }
    };
  }
  getAttribute(k) { return this.attrs[k] ?? null; }
  hasAttribute(k) { return k in this.attrs; }
  setAttribute(k,v) {
    this.attrs[k] = String(v);
    if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = String(v);
    if (k === 'height' || k === 'width') this[k] = Number(v);
  }
  removeAttribute(k) { delete this.attrs[k]; if (k.startsWith('data-')) delete this.dataset[camel(k.slice(5))]; }
  toggleAttribute(k, value = !this.hasAttribute(k)) { if (value) this.setAttribute(k,''); else this.removeAttribute(k); return value; }
  appendChild(node) {
    if (typeof node === 'object') { node.remove(); node.parentElement = this; }
    this.childNodes.push(node);
    return node;
  }
  append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
  prepend(...nodes) { this.replaceChildren(...nodes, ...this.childNodes); }
  replaceChildren(...nodes) { this.children.forEach(n => n.parentElement = null); this.childNodes = []; this.append(...nodes); }
  replaceWith(...nodes) {
    const p = this.parentElement, i = p.childNodes.indexOf(this);
    if (i !== -1) p.replaceChildren(...p.childNodes.slice(0,i), ...nodes, ...p.childNodes.slice(i+1));
  }
  add(option) { this.appendChild(option); }
  insertAdjacentHTML(where, html) {
    const tmp = element('div'); tmp.innerHTML = html;
    if (where === 'beforeend') this.append(...tmp.childNodes);
    else if (where === 'afterbegin') this.prepend(...tmp.childNodes);
    else throw Error('Unsupported insertion '+where);
  }
  remove() { if (this.parentElement) { const p = this.parentElement; p.childNodes = p.childNodes.filter(n => n !== this); this.parentElement = null; } }
  contains(node) { return node === this || this.children.some(c => c.contains(node)); }
  matches(query) { return matches(this,query); }
  closest(query) { for (let c = this; c; c = c.parentElement) if (c.matches(query)) return c; return null; }
  querySelectorAll(query) {
    const result = [];
    function recurse(node) { for (const c of node.children) { if (c.matches(query)) result.push(c); recurse(c); } }
    recurse(this);
    return result;
  }
  querySelector(query) { return this.querySelectorAll(query)[0] || null; }
  getElementById(id) {
    let v = idCache.get(id);
    if (v && v.id === id) for (let c=v; c; c=c.parentElement) if (c===this) return v;
    v = this.querySelector('#'+id);
    if (v) idCache.set(id,v);
    return v;
  }
  focus() { document.activeElement = this; this.dispatchEvent(new MockEvent('focus')); }
  blur() { document.activeElement = document.body; this.dispatchEvent(new MockEvent('blur')); }
  select() {}
  scrollIntoView() {}
  setPointerCapture() {}
  releasePointerCapture() {}
  click() {
    if (this.disabled) return;
    if (this.type === 'checkbox') this.checked = !this.checked;
    this.dispatchEvent(new MockEvent('click'));
    if (this.type === 'checkbox') { this.dispatchEvent(new MockEvent('input')); this.dispatchEvent(new MockEvent('change')); }
    if (this.tagName === 'A') downloads.push({ name:this.download, blob:payloads.get(this.href) });
  }
  showModal() { this.open = true; }
  close() { this.open = false; this.dispatchEvent(new MockEvent('close')); }
  get clientWidth() { return this.getBoundingClientRect().width; }
  get clientHeight() { return this.getBoundingClientRect().height; }
  get offsetWidth() { return this.clientWidth; }
  get offsetHeight() { return this.clientHeight; }
  get offsetParent() { return this.closest('[hidden]') ? null : this.parentElement; }
  getBoundingClientRect() {
    if (this.closest('[hidden]')) return { x:0,y:0,left:0,top:0,right:0,bottom:0,width:0,height:0 };
    const holder = this.closest('.plot') || this;
    const scene = this.closest('#scene');
    const height = scene ? H : ({ timeChart:mobile?170:210, magnitude:173, phase:173, stepChart:mobile?170:220, compChart:mobile?170:265 }[holder.id] ?? 28);
    const width = scene ? (mobile ? W+28 : Math.round((W+44)*.8)) : this.className==='tip' ? 170 : holder.classList.contains('plot') ? W : 180;
    return { x:0,y:0,left:0,top:0,right:width,bottom:height,width,height };
  }
}
for (const name of ['id','className','type','min','max','step','href','download','title','name','src','ariaLabel','htmlFor']) {
  const key = ({className:'class',ariaLabel:'aria-label',htmlFor:'for'})[name] || name;
  Object.defineProperty(Element.prototype,name,{get(){return this.attrs[key] ?? '';},set(val){this.setAttribute(key,val);}});
}
for (const key of ['hidden','checked','disabled','selected','open','readOnly']) {
  Object.defineProperty(Element.prototype,key,{get(){return this.hasAttribute(key);},set(val){this.toggleAttribute(key,!!val);}});
}
function copyPrototype(target, cls) {
  const methods = Object.getOwnPropertyDescriptors(cls.prototype);
  delete methods.constructor;
  Object.defineProperties(target, methods);
}
function element(tag) {
  const isCanvas = tag.toLowerCase() === 'canvas';
  const el = isCanvas ? createCanvas(300,150) : new Element();
  if (isCanvas) { copyPrototype(el, Events); copyPrototype(el, Element); }
  el.tagName = tag.toUpperCase();
  el.attrs = Object.create(null);
  el.dataset = new Proxy({}, { set(obj, k, v) { el.attrs['data-'+hyphen(k)] = String(v); obj[k] = String(v); return true; } });
  el.listeners = Object.create(null);
  el.style = { setProperty(k,v){this[k] = v;}, removeProperty(k){delete this[k];},getPropertyValue(k){return this[k] || '';} };
  el.childNodes = [];
  el.parentElement = null;
  return el;
}
const document = element('document');
document.createElement = element;
document.createElementNS = (_,tag) => element(tag);
document.createTextNode = text => String(text);
document.fonts = { ready:Promise.resolve(),addEventListener(){} };
document.visibilityState = 'visible';
document.readyState = 'complete';
document.innerHTML = markup;
document.documentElement = document.querySelector('html');
document.body = document.querySelector('body');
document.head = document.querySelector('head');
document.activeElement = document.body;
function Option(text, value = text, defaults = false, selected = defaults) {
  const opt = element('option'); opt.value = value; opt.textContent = text; opt.selected = selected; return opt;
}
class MockURL extends URL {
  static createObjectURL(blob) { const href='blob:mock-'+(++tickID); payloads.set(href,blob); return href; }
  static revokeObjectURL(href) { payloads.delete(href); }
}
const listeners = {};
const globals = {
  Event: MockEvent, KeyboardEvent: MockEvent, CustomEvent: MockEvent, HTMLInputElement: Element,
  document, Element, HTMLElement: Element, Option, ImageData, DOMMatrix, Path2D, Image, URL: MockURL,
  innerWidth: mobile ? W+32 : W+420, innerHeight: 950, devicePixelRatio: dpr,
  location: new MockURL('file:///WindLab/index.html'), performance:{ now:()=>virtualNow },
  requestAnimationFrame(fn) { frames.set(++tickID,fn); return tickID; },
  cancelAnimationFrame(id) { frames.delete(id); },
  setTimeout(fn,delay=0) { timeouts.set(++tickID,{fn,at:virtualNow+delay}); return tickID; },
  clearTimeout(id) { timeouts.delete(id); },
  matchMedia(q) { return {matches:mobile && q.includes('max-width'), addEventListener(){}}; },
  scrollTo(){},getComputedStyle(el){ return el.style; },
  ResizeObserver: class { constructor(cb){ this.cb=cb; } observe(){} disconnect(){} },
  listeners
};
copyPrototype(globals,Events);
Object.defineProperties(globalThis,Object.getOwnPropertyDescriptors(globals));
globalThis.window = globalThis;
globalThis.self = globalThis;
const $ = query => document.querySelector(query);
const byId = id => {const e = document.getElementById(id); assert.ok(e,'Missing #'+id); return e;};
const fire = (el,type,data={}) => el.dispatchEvent(new MockEvent(type,data));
function tick(ms=55) {
  virtualNow+=ms;
  for(const [id,t] of [...timeouts]) if (t.at<=virtualNow) { timeouts.delete(id); t.fn(); }
  const queue=[...frames.values()]; frames.clear();
  queue.forEach(fn=>fn(virtualNow));
}
function change(el,value) {el.value=value;fire(el,'input');fire(el,'change'); }
function outputCanvas(id, suffix=id) {
  const host=byId(id), canvas=host.tagName==='CANVAS' ? host : host.querySelector('canvas');
  assert.ok(canvas,'No canvas in '+id);
  const buffer = createCanvas(canvas.width,canvas.height), c = buffer.getContext('2d');
  c.fillStyle='#101620'; c.fillRect(0,0,canvas.width,canvas.height); c.drawImage(canvas,0,0);
  const png = buffer.toBuffer('image/png');
  assert.ok(png.length>1200,'Empty image for '+id);
  if (out && process.env.NO_IMAGES !== '1') fs.writeFileSync(path.join(out,pngPrefix+suffix+'.png'),png);
  console.log('Canvas',suffix,canvas.width,canvas.height,png.length);
}
function inspectTip(id) {
  const host=byId(id), canvas=host.querySelector('canvas'), tip=host.querySelector('.tip');
  fire(canvas,'pointermove',{clientX:W*.7,clientY:75});
  assert.equal(tip.hidden,false,id+' tooltip displayed');
  console.log('Inspect '+id,tip.textContent);
  assert.doesNotMatch(tip.textContent,/NaN|undefined|Infinity/);
  fire(canvas,'pointerleave');
  assert.equal(tip.hidden,true);
}
async function run() {
  const allIds = document.querySelectorAll('[id]').map(el=>el.id);
  assert.equal(new Set(allIds).size,allIds.length);
  assert.equal(byId('profile').value,'m1');
  assert.equal(byId('speed').value,'1');
  assert.equal(byId('tower').checked,true);
  const scripts = document.querySelectorAll('script');
  assert.equal(scripts.length,inlineScripts.length);
  assert.ok(scripts.length>0);
  if (embeddedFont) {
    assert.ok(scripts.every(script=>!script.src),'Standalone script dependencies');
    assert.equal(document.querySelectorAll('link[rel=stylesheet]').length,0);
  }
  console.log(allIds.length+' unique IDs. Script order',scripts.map((el,i)=>el.src||'inline-'+(i+1)));
  for (const [i,s] of scripts.entries()) {
    const filename = s.src || 'inline-'+(i+1)+'.js';
    const source = s.src ? read(s.src) : inlineScripts[i];
    vm.runInThisContext(source,{ filename });
  }
  await interactions();
}
const cleanText = el=>el.textContent.replace(/\s+/g,' ').trim();
const numeric = txt=>parseFloat(txt.replace(/−/g,'-'));
const text = id=>cleanText(byId(id));
const near=(x,y,tol,label)=>assert.ok(Math.abs(x-y)<=tol, label+': '+x+' vs '+y);
const click = id=>byId(id).click();
const target=(field,type='range')=>byId(field+'Field').querySelector('input[type="'+type+'"]');
const sensor=key=>numeric(cleanText($('[data-field="'+key+'"] strong')));
function mode(i) {
  $('[data-mode="'+i+'"]').click();tick();
  assert.equal($('[data-mode="'+i+'"]').getAttribute('aria-pressed'),'true');
}
function tab(id) {
  $('[data-tab="'+id+'"]').click();tick();
  for (const other of ['sim','freq','compare']) assert.equal(byId(other).hidden,other!==id,'Active page '+id);
}
function range(id, value) {
  const input = target(id);
  assert.ok(input && !input.disabled,id+' active');
  change(input,String(value)); tick(160);
}
async function csv() {
  const n=downloads.length;
  click('export');
  await Promise.resolve();tick();
  assert.equal(downloads.length,n+1);
  const {name,blob}=downloads.at(-1);
  assert.ok(blob instanceof Blob);assert.match(name,/\.csv$/i);
  const raw=await blob.text();
  assert.doesNotMatch(raw,/NaN|undefined|\[object|Infinity/);
  const lines=raw.trim().split(/\r?\n/),cols=lines[0].split(',');
  assert.ok(cols.length>5 && lines.length>1);
  const data = lines.slice(1).map(l=>l.split(','));
  assert.ok(data.every(row=>row.length===cols.length),'CSV rectangular');
  console.log('CSV',name,raw.length+' bytes',lines.length-1+' data rows',cols.length+' columns');
  assert.equal(cols.length,51);
  assert.equal(new Set(cols).size,cols.length);
  for (const key of ['time_s','wind_m_s','lcd1_rotor_rpm','lcd1_electrical_MW','chatgpt_pitch_deg','manual_tower_m']) assert.ok(cols.includes(key), key);
  const ts=cols.indexOf('time_s'), wind=cols.indexOf('wind_m_s');
  for (let i=0;i<data.length;i++) {
    const row=data[i];
    if (i) near(+row[ts] - +data[i-1][ts], .05, 1e-8, 'CSV interval');
    assert.ok(+row[wind] >= 11.4 && +row[wind] <= 25);
    for(const input of [6,21]) {
      const omega = +row[input+2], rpm = +row[input+3];
      near(omega * 30/Math.PI, rpm, 1e-7,'CSV angular units');
      near(0.944*43093.55*97*omega*1e-6,+row[input+5],1e-7,'CSV power balance');
      assert.ok(Math.abs(+row[input+8]) <= 8.00001);
    }
  }
  return {cols,data};
}
function expand(id) {
  const button = byId(id).querySelector('[data-expand]');
  button.click();tick();
  assert.ok(byId(id).classList.contains('expanded'),'Expanded '+id);
  button.click();tick();
  assert.ok(!byId(id).classList.contains('expanded'),'Collapsed '+id);
}
function legend(id) {
  const b = byId(id).querySelector('button[aria-pressed]');
  if (!b) return;
  const previous = b.getAttribute('aria-pressed');
  b.click();tick();
  const after = byId(id).querySelector('button[aria-pressed]');
  assert.notEqual(after.getAttribute('aria-pressed'),previous,id+' legend toggles');
  after.click();tick();
}
async function interactions() {
  fire(document,'DOMContentLoaded');fire(window,'load');
  await Promise.resolve(); tick();tick();
  console.log('Startup',text('clock'),text('telemetry'),text('metricGrid'));
  assert.ok(sensor('wind')>=11.4 && sensor('wind')<=25,'wind');
  near(sensor('rpm'),12.1,1,'rpm');
  near(sensor('power'),5,.5,'MW');
  near(numeric(text('pm')),60,.1,'PM');
  near(numeric(text('gm')),13.17,.1,'GM');
  near(numeric(text('os')),19.685,.1,'OS');
  near(numeric(text('ts')),9.853,.1,'Ts');
  outputCanvas('rotor');outputCanvas('timeChart');inspectTip('timeChart');
  assert.equal(byId('signal').options.length,14);
  console.log('Signals',byId('signal').options.map(o=>o.value));

  click('play'); tick(200);
  const pausedTime = text('clock');
  tick(200);assert.equal(text('clock'),pausedTime);
  click('info');assert.ok(byId('notes').open);click('close');assert.ok(!byId('notes').open);
  click('flow');assert.equal(byId('flow').getAttribute('aria-pressed'),'false');click('flow');
  for(const name of ['front','side','default']) change(byId('camera'),name);
  click('plus');click('minus');click('center');
  const rotor=byId('rotor');
  fire(rotor,'pointerdown');fire(rotor,'pointermove',{clientX:80});fire(rotor,'lostpointercapture');fire(rotor,'dblclick');
  expand('scene');expand('response');legend('timeLegend');
  for (const opt of byId('signal').options) {change(byId('signal'),opt.value);tick();}
  for (const opt of byId('period').options) {change(byId('period'),opt.value);tick();}
  const first=await csv();
  assert.ok(first.data.length > 2000);
  assert.equal(first.data[0][first.cols.indexOf('manual_pitch_deg')],'');
  console.log('Playback, dialogs, camera, expanded panels and time selectors checked');
  click('details');tick();
  assert.equal(byId('freq').hidden,false);
  for(const id of ['magnitude','phase','stepChart']) {outputCanvas(id);inspectTip(id);}
  expand('bode');expand('stepPanel');legend('bodeLegend');legend('stepLegend');
  mode(1);near(numeric(text('pm')),83.14,.1,'controller B PM');
  near(numeric(text('ts')),7.99,.1,'controller B settling');
  mode(0);range('kp',200);range('ki',40);
  near(numeric(text('pm')), Analysis.compute({tower:true,kp:200,ki:40}).pm,.1,'custom tuned PM');
  range('kp',906.71);range('ki',587.15);
  console.log('Unstable controller',text('metricNote'),text('metricGrid'));
  assert.doesNotMatch(text('metricGrid'),/NaN|undefined/);
  assert.match(text('metricNote'),/unstable/i);
  range('kp',0);range('ki',0);
  assert.match(text('metricNote'),/zero|inactive/i);
  assert.doesNotMatch(text('metricGrid'),/NaN|undefined/);
  mode(1);range('kp',0);range('ki',0);
  for(const id of ['magnitude','phase','stepChart']) assert.ok(byId(id).querySelector('canvas').width>50);
  click('restoreGains');tick(250);mode(0);
  change(byId('kpNum'),1600); tick(150); near(+byId('kpNum').value,1200,.01,'max clamp');
  change(byId('kiNum'),-1);tick(150);near(+byId('kiNum').value,0,.01,'min clamp');
  click('restoreGains');tick(250); near(numeric(text('pm')),60,.1,'restored PM');
  click('tower');tick(250);assert.equal(byId('tower').checked,false);
  console.log('Rigid',text('metricGrid'));
  near(numeric(text('pm')),60,.1,'rigid PM');
  assert.match(text('gm'),/∞|inf/i);
  outputCanvas('phase','rigid-phase');outputCanvas('stepChart','rigid-step');
  mode(1);near(numeric(text('pm')),60.5,.1,'rigid controller B PM');
  click('tower');tick();
  console.log('Tuning, model switch and frequency panels checked');
  tab('sim');mode(2);assert.equal(byId('pitchField').hidden,false);
  range('pitch',20);
  change(byId('speed'),'10');
  if(/pause/i.test(text('status')))click('play');
  tick(100);tick(100);
  near(sensor('beta'),20,.1,'manual pitch tracked');
  mode(0); range('wind',18.5);
  assert.equal(byId('profile').value,'constant');
  tick(100);near(sensor('wind'),18.5,.05,'constant wind');
  click('gustSettings');assert.equal(byId('gustPop').hidden,false);
  change(byId('amplitude'),'3'); change(byId('duration'),'6 s');
  click('gust');
  let peak=sensor('wind');
  for(let i=0;i<8;i++){tick(90);peak=Math.max(peak,sensor('wind'));}
  assert.ok(peak>19 && peak<=21.5,'gust activated '+peak);
  const gustRun=await csv();
  assert.ok(gustRun.data.some(row=>row[gustRun.cols.indexOf('manual_pitch_deg')]!==''));
  const crest = Math.max(...gustRun.data.map(row=>Number(row[gustRun.cols.indexOf('wind_m_s')])));
  near(crest,21.5,.02,'gust peak in CSV');
  click('restart');tick(1); console.log('Restart',text('clock'));
  for(const name of ['m1','m2','stairs','step']) {change(byId('profile'),name);tick(50);assert.equal(byId('profile').value,name);}
  assert.equal(byId('pitchField').hidden,false);
  console.log('Manual pitch, wind changes, gust and profiles checked');
  click('defaults');tick();
  tab('compare');click('finish');tick(250);
  for(let i=0;i<120&&!/completed|finished|complete/i.test(text('status'));i++) {
    await Promise.resolve(); tick(80);
  }
  console.log('Stats',text('status'),text('clock'),text('runRange'));
  assert.doesNotMatch(text('comparison'),/NaN|undefined/);
  assert.ok(byId('comparison').querySelectorAll('tr').length>=5);
  outputCanvas('compChart');inspectTip('compChart');
  for(const opt of byId('compareSignal').options){change(byId('compareSignal'),opt.value);tick();}
  expand('compareGraph');legend('compLegend');
  const fullRun=await csv();
  assert.equal(fullRun.data.length,14001);
  assert.equal(fullRun.data.at(-1)[0],'700.00');
  const panel = byId('comparison').querySelectorAll('tr').find(r=>r.textContent.includes('RMS speed error'));
  assert.ok(panel,'RMS speed error row');
  const retained = fullRun.data.filter(row=>+row[0]>=100);
  for (const [k,prefix] of ['lcd1','chatgpt'].entries()) {
    const col = fullRun.cols.indexOf(prefix+'_speed_error_rad_s');
    const rms = Math.sqrt(retained.reduce((sum,row)=>sum+Number(row[col])**2,0)/retained.length);
    near(+panel.children[k+1].textContent,rms,.00000051,'Panel vs CSV error');
  }
  assert.match(text('benchmark'),/Table 8/);
  change(byId('profile'),'m2'); tick();
  click('finish'); tick(250);
  assert.match(text('benchmark'),/Table 9/);
  assert.match(text('benchmark'),/16\.74/);
  assert.doesNotMatch(text('benchmark'),/NaN|undefined/);
  console.log(text('benchmark'));
  click('tower'); tick(); click('finish'); tick(250);
  assert.match(text('benchmark'),/Table 4/);
  assert.match(text('benchmark'),/0\.00015829/);
  assert.doesNotMatch(text('benchmark'),/NaN|undefined/);
  console.log(text('benchmark'));
  click('tower'); tick(); change(byId('profile'),'stairs'); tick(); click('finish'); tick(250);
  assert.match(text('benchmark'),/Table 7/);
  assert.match(text('benchmark'),/15\.868/);
  console.log(text('benchmark'));
  click('restart');tick();click('gust');tick();click('finish');tick(250);
  assert.equal(byId('benchmark').hidden,true);
  console.log('UI smoke test passed at '+W+'px, DPR '+dpr);
}
run().catch(err=>{console.error(err);process.exitCode=1;});
