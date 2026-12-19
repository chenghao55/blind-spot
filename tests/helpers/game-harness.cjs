'use strict';
// Shipped-script VM harness shared by regression tests and offline measurements.
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');

function boot(seed = 20261218, options = {}) {
  const html = readFileSync(require('node:path').join(__dirname, '../../index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 21, 'review harness if runtime script layout changes');
  assert.equal(scripts[0][0], '<script src="commander/room-graph.js"></script>');
  assert.equal(scripts[1][0], '<script src="commander/local-navigation.js"></script>');
  assert.equal(scripts[2][0], '<script src="commander/task-controller.js"></script>');
  assert.equal(scripts[3][0], '<script src="commander/behavior.js"></script>');
  const context2d = Object.fromEntries([
    'setTransform', 'fillRect', 'strokeRect', 'save', 'restore', 'translate',
    'scale', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'clip',
    'stroke', 'fill', 'arc', 'quadraticCurveTo', 'fillText', 'clearRect', 'rect', 'setLineDash'
  ].map(name => [name, () => {}]));
  context2d.createRadialGradient = () => ({ addColorStop() {} });
  const elements = new Map(), windowEvents = new Map(), documentEvents = new Map();
  const register=(map,type,fn)=>{if(!map.has(type))map.set(type,[]);map.get(type).push(fn);};
  const dispatch=(map,type,event)=>{for(const fn of map.get(type)||[])fn(event);};
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set(), listeners = new Map();
      elements.set(id, {
        innerHTML: '', textContent: '', style: { setProperty() {} },
        classList: {
          add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
          toggle(c, force) { if (force ?? !classes.has(c)) classes.add(c); else classes.delete(c); }
        },
        setAttribute(key,value) { this[key]=String(value); },
        dispatch(type,event) { listeners.get(type)?.(event); },
        dispatchClick(action) { listeners.get('click')?.({target:{closest:()=>({dataset:{do:action}})}}); },
        addEventListener(type,fn) { listeners.set(type,fn); }, click() { if(!this.disabled) listeners.get('click')?.({target:this}); }, getContext: () => context2d
      });
    }
    return elements.get(id);
  }
  const math = Object.create(Math);
  math.random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const context = vm.createContext({
    Math: math, console, structuredClone, TextEncoder, TextDecoder, URL, AbortController, setTimeout, clearTimeout, performance: { now: () => 1000 },
    document: { getElementById: element, documentElement: element('root'), addEventListener:(type,fn)=>register(documentEvents,type,fn), dispatch:(type,event={})=>dispatch(documentEvents,type,event) },
    window: { location: options.origin ? new URL(options.origin) : undefined, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, addEventListener:(type,fn)=>register(windowEvents,type,fn), dispatch:(type,event={})=>dispatch(windowEvents,type,event) },
    requestAnimationFrame() {},
    fetch: options.fetchImpl || (() => { throw new Error('Baseline must not access network'); })
  });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/room-graph.js'), 'utf8'),
    context, { filename: 'commander/room-graph.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/local-navigation.js'), 'utf8'),
    context, { filename: 'commander/local-navigation.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/task-controller.js'), 'utf8'),
    context, { filename: 'commander/task-controller.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/behavior.js'), 'utf8'),
    context, { filename: 'commander/behavior.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/report-bus.js'), 'utf8'),
    context, { filename: 'commander/report-bus.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/current-state.js'), 'utf8'),
    context, { filename: 'commander/current-state.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/order-validator.js'), 'utf8'),
    context, { filename: 'commander/order-validator.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/order-dispatcher.js'), 'utf8'),
    context, { filename: 'commander/order-dispatcher.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/decision-requests.js'), 'utf8'),
    context, { filename: 'commander/decision-requests.js', timeout: 10000 });
  for (const file of ['context-builder.js', 'mock-provider.js', 'event-priority.js', 'failure-policy.js', 'decision-scheduler.js', 'http-provider.js'])
    vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander', file), 'utf8'), context, { filename: file });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/session-log.js'), 'utf8'),
    context, { filename: 'commander/session-log.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../commander/settlement-view.js'), 'utf8'), context);
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../assets/js/stairs-cutscene.js'), 'utf8'), context, { filename: 'assets/js/stairs-cutscene.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../assets/js/exit-cutscene.js'), 'utf8'), context, { filename: 'assets/js/exit-cutscene.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../../assets/js/intro-cutscene.js'), 'utf8'), context, { filename: 'assets/js/intro-cutscene.js', timeout: 10000 });
  vm.runInContext(scripts[20][1], context, { filename: 'index.html', timeout: 10000 });
  return code => vm.runInContext(code, context, { timeout: 60000 });
}

// Historical regression/calibration fixtures explicitly retain their original
// pre-Commander baseline. Production-default tests must use unmodified boot().
function bootLegacy(seed,options){
 const run=boot(seed,options);
 run("commanderConfigured=false;commanderMode='off';commanderProvider=null;commanderAutomatic=false;refreshCommanderStatus();");
 return run;
}
module.exports={boot,bootLegacy};
