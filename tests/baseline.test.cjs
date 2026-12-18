'use strict';

// Execute the shipped inline script without modifying it or exposing test hooks.
// Canvas calls are stubs: this verifies simulation/UI text, not browser visuals/audio.
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

function boot(seed = 20261218, options = {}) {
  const html = readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 18, 'review harness if runtime script layout changes');
  assert.equal(scripts[0][0], '<script src="commander/room-graph.js"></script>');
  assert.equal(scripts[1][0], '<script src="commander/local-navigation.js"></script>');
  assert.equal(scripts[2][0], '<script src="commander/task-controller.js"></script>');
  assert.equal(scripts[3][0], '<script src="commander/behavior.js"></script>');
  const context2d = Object.fromEntries([
    'setTransform', 'fillRect', 'strokeRect', 'save', 'restore', 'translate',
    'scale', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'clip',
    'stroke', 'fill', 'arc', 'fillText', 'clearRect', 'rect', 'setLineDash'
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
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/room-graph.js'), 'utf8'),
    context, { filename: 'commander/room-graph.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/local-navigation.js'), 'utf8'),
    context, { filename: 'commander/local-navigation.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/task-controller.js'), 'utf8'),
    context, { filename: 'commander/task-controller.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/behavior.js'), 'utf8'),
    context, { filename: 'commander/behavior.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/report-bus.js'), 'utf8'),
    context, { filename: 'commander/report-bus.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/current-state.js'), 'utf8'),
    context, { filename: 'commander/current-state.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/order-validator.js'), 'utf8'),
    context, { filename: 'commander/order-validator.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/order-dispatcher.js'), 'utf8'),
    context, { filename: 'commander/order-dispatcher.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/decision-requests.js'), 'utf8'),
    context, { filename: 'commander/decision-requests.js', timeout: 10000 });
  for (const file of ['context-builder.js', 'mock-provider.js', 'event-priority.js', 'failure-policy.js', 'decision-scheduler.js', 'http-provider.js'])
    vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander', file), 'utf8'), context, { filename: file });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/session-log.js'), 'utf8'),
    context, { filename: 'commander/session-log.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/settlement-view.js'), 'utf8'), context);
  vm.runInContext(scripts[17][1], context, { filename: 'index.html', timeout: 10000 });
  return code => vm.runInContext(code, context, { timeout: 60000 });
}

// Manual M7.3 uses the shipped browser scripts and real engine adapters.
function pipelineFixture(run) {
  run(`startGame();
    for(const floor of game.floors) { floor.furniture=[]; floor.enemies=[]; }
    const f=floorNow();
    const e={id:'manual',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
    const other={id:'other',...center(18),roomId:18,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
    f.enemies=[e,other]; Object.assign(game.player,center(24));
    const api=window.BlindSpotCommander;
    const configure=decisions=>api.configure({mode:'mock',decisions});
    const order=(type,target)=>({enemyId:e.id,type,target});
    const decision=orders=>({tacticalIntent:'fixture',orders});`);
}

test('manual pipeline runs all six commands with real reports, partial/empty updates and off continuity', async () => {
  const run=boot(); pipelineFixture(run);
  run(`api.configure({mode:'off'}); other.taskExecution.assign({enemyId:other.id,type:'IDLE',target:null});
    // A genuine heard emission supplies the only authorized investigation target.
    Object.assign(game.player,{x:e.x-60,y:e.y}); emitPlayerSound('DASH'); commanderFloor.pump();
    Object.assign(game.player,center(24));
    const clue=api.inspect().memory.clues[0];
    configure([decision([order('MOVE',{roomId:'6',position:{x:180,y:150}})]),
      decision([order('SEARCH',{roomId:'6'})]), decision([order('GUARD',{roomId:'6',x:150,y:150})]),
      decision([order('INVESTIGATE',{clueId:clue.clueId})]),
      decision([order('PATROL',{roomId:'6',radius:0})]), decision([order('IDLE',null)]),
      decision([{enemyId:'missing',type:'IDLE',target:null},order('IDLE',null)]),decision([])]);`);
  for (const type of ['MOVE','SEARCH','GUARD','INVESTIGATE','PATROL','IDLE']) {
    const result=await run('api.decide()');
    assert.equal(result.ok,true,JSON.stringify(result));
    assert.equal(result.outcomes[0].status,'APPLIED');
    assert.equal(run('e.taskExecution.getTask().order.type'),type);
    if(type==='SEARCH') {
      // Visit all five legal points through normal simulation and retain reports.
      assert.equal(run(`(()=>{for(let i=0;i<1400 && e.taskExecution.getTask().status!=='COMPLETED';i++) update(.04);
        return e.taskExecution.getTask().status})()`),'COMPLETED');
      assert.equal(run("api.inspect().memory.searchRecords[0].result"),'NOT_DETECTED');
      // Keep the genuine clue within its 15s authorization window for this fixture.
      run(`Object.assign(game.player,{x:e.x-60,y:e.y}); emitPlayerSound('DASH'); commanderFloor.pump();
        Object.assign(game.player,center(24));
        const fresh=api.inspect().memory.clues.find(c=>!c.expired);
        configure([decision([order('GUARD',{roomId:'6',x:150,y:150})]),
          decision([order('INVESTIGATE',{clueId:fresh.clueId})]),
          decision([order('PATROL',{roomId:'6',radius:0})]),decision([order('IDLE',null)]),
          decision([{enemyId:'missing',type:'IDLE',target:null},order('IDLE',null)]),decision([])]);`);
    }
  }
  const partial=await run('api.decide()');
  assert.deepEqual(Array.from(partial.outcomes,o=>o.status),['REJECTED','UNCHANGED']);
  const before=run('JSON.stringify(e.taskExecution.getTask())');
  assert.equal((await run('api.decide()')).outcomes.length,0);
  assert.equal(run('JSON.stringify(e.taskExecution.getTask())'),before);
  assert.equal(run("api.inspect().memory.enemies.find(a=>a.enemyId==='other').task.order.type"),'IDLE');
  run("api.configure({mode:'off'}); update(.04)");
  assert.equal((await run('api.decide()')).code,'OFF');
  assert.equal(run('e.taskExecution.getTask().taskId'),JSON.parse(before).taskId);
  assert.equal(run("api.inspect().traces.some(t=>t.kind==='REQUEST') && api.inspect().traces.some(t=>t.kind==='RESULT')"),true);
  assert.equal(run('api.inspect().sessionLog.records.some(r=>r.payload.type===\'TASK_COMPLETED\')'),true);
});

test('manual pipeline keeps ticking during inference, refreshes observations and isolates snapshots and failures', async () => {
  const run=boot(); pipelineFixture(run);
  run(`let release; const barrier=new Promise(r=>release=r);
    api.configure({mode:'mock',decisions:[decision([order('IDLE',null)])],wait:()=>barrier});
    Object.assign(game.player,{x:e.x+70,y:e.y}); updateEnemies(.01,blockers(f)); commanderFloor.pump();`);
  const pending=run('api.decide()');
  assert.equal((await run('api.decide()')).code,'IN_FLIGHT');
  run(`const frozen=JSON.stringify(api.inspect().traces[0].context);
    Object.assign(game.player,center(24)); for(let i=0;i<10;i++) update(.04);`);
  assert.equal(run('game.runTime>.3 && e.taskExecution.getBehavior()!==\'COMBAT\''),true);
  assert.equal(run('JSON.stringify(api.inspect().traces[0].context)===frozen'),true);
  run('release()');
  assert.equal((await pending).ok,true);
  assert.equal(run('api.inspect().memory.player.status'),'LOST');
  run(`api.configure({mode:'mock',decisions:[decision([])],wait:()=>Promise.reject(new Error('secret'))});`);
  assert.equal((await run('api.decide()')).code,'SERVER_ERROR');
  assert.equal(run("JSON.stringify(api.inspect()).includes('secret')"),false);
  assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
});

test('manual pipeline cancels paused, timed-out and disabled requests without applying late tasks', async () => {
  const run=boot(); pipelineFixture(run);
  for (const action of ['pause','timeout','off']) {
    run(`let release${action}; const barrier${action}=new Promise(r=>release${action}=r);
      api.configure({mode:'mock',decisions:[decision([order('IDLE',null)])],wait:()=>barrier${action}});`);
    const pending=run('api.decide()');
    await Promise.resolve();
    if(action==='pause') run('pause(); releasepause()');
    if(action==='timeout') run('performance.now=()=>12000; commanderFloor.poll(); releasetimeout()');
    if(action==='off') run("api.configure({mode:'off'}); releaseoff()");
    assert.equal((await pending).code,{pause:'PAUSED',timeout:'TIMEOUT',off:'CANCELLED'}[action]);
    assert.equal(run('e.taskExecution.getTask()'),null);
    run('if(game.mode===\'PAUSED\') resume();');
  }
});

test('manual pipeline resets floor knowledge and intent, retains session reports and rejects late lifecycle output', async () => {
  const run=boot(); pipelineFixture(run);
  run(`configure([decision([order('IDLE',null)])]);`);
  assert.equal((await run('api.decide()')).ok,true);
  run(`Object.assign(game.player,{x:e.x+60,y:e.y}); updateEnemies(.01,blockers(f)); commanderFloor.pump();
    const old=api.inspect(), saved=commanderFloor;
    let release; const barrier=new Promise(r=>release=r);
    api.configure({mode:'mock',decisions:[decision([order('GUARD',{roomId:'6',x:150,y:150})])],wait:()=>barrier});`);
  const pending=run('api.decide()');
  run(`const down=f.stairs.find(s=>s.toFloor<game.currentFloor);
    Object.assign(game.player,{x:down.x,y:down.y}); interact(); release();`);
  assert.equal((await pending).code,'STALE_SCOPE');
  assert.equal(run('game.currentFloor'),2);
  assert.equal(run('api.inspect().sessionId===old.sessionId && api.inspect().floorEpoch!==old.floorEpoch'),true);
  assert.equal(run('api.inspect().memory.player.status'),'UNKNOWN');
  assert.equal(run('api.inspect().tacticalIntent'),null);
  assert.equal(run('api.inspect().sessionLog.floors.length'),2);
  assert.equal(run('api.inspect().sessionLog.records.length>0'),true);
  assert.equal((await run('saved.decide()')).code,'STALE_SCOPE');
  run(`const up=floorNow().stairs.find(s=>s.toFloor===3); Object.assign(game.player,{x:up.x,y:up.y}); interact();`);
  assert.equal(run('api.inspect().floorEpoch!==old.floorEpoch && e.taskExecution.getTask()===null'),true);
  run('finish(false)');
  assert.equal(run('api.inspect().sessionLog.closed'),true);
  assert.equal((await run('api.decide()')).code,'INACTIVE');
  run('startGame()');
  assert.equal(run('api.inspect().sessionId!==old.sessionId && api.inspect().sessionLog.records.length===0'),true);
  run('menu()');
  assert.equal((await run('api.decide()')).code,'INACTIVE');
});

test('manual pipeline bounds debug traces, rejects invalid configuration atomically and invalidates restart promises', async () => {
  const run=boot(); pipelineFixture(run);
  run(`api.configure({mode:'mock'});`);
  for(let i=0;i<18;i++) assert.equal((await run('api.decide()')).ok,true);
  assert.equal(run('api.inspect().traces.length'),32);
  assert.equal(run('api.inspect().dropped'),4);
  assert.equal(run(`(()=>{try{api.configure({mode:'remote'})}catch{} return api.inspect().mode})()`),'mock');
  assert.equal(run(`(()=>{try{api.configure({mode:'mock',decisions:[{}]})}catch{} return api.inspect().traces.length})()`),32);
  run(`let release; const barrier=new Promise(r=>release=r);
    api.configure({mode:'mock',decisions:[decision([order('IDLE',null)])],wait:()=>barrier});
    const oldSession=api.inspect().sessionId;`);
  const pending=run('api.decide()');
  run('startGame(); release()');
  assert.equal((await pending).code,'STALE_SCOPE');
  assert.equal(run('api.inspect().sessionId!==oldSession && api.inspect().traces.length===0'),true);
  assert.equal(run('api.inspect().memory.enemies.every(e=>e.task===null)'),true);
});

test('event priority integration preserves accepted reports and new events during manual inference', async()=>{
 const run=boot();pipelineFixture(run);
 run(`let release; const barrier=new Promise(r=>release=r);
   api.configure({mode:'mock',decisions:[decision([])],wait:()=>barrier});
   const initialRevision=api.inspect().eventPriority.revision;`);
 const pending=run('api.decide()');
 run(`Object.assign(game.player,{x:e.x+60,y:e.y});updateEnemies(.01,blockers(f));commanderFloor.pump();
   const during=api.inspect();release();`);
 assert.equal((await pending).ok,true);
 assert.equal(run("api.inspect().eventPriority.entries.some(e=>e.reason==='PLAYER_SPOTTED')"),true);
 assert.equal(run('api.inspect().memory.player.status'),'VISIBLE');
 assert.equal(run('during.eventPriority.revision>initialRevision'),true);
 assert.equal(run('api.inspect().traces[0].context.triggerReasons.includes(\'INITIAL_PLAN\')'),true);
 assert.equal((await run('api.decide()')).ok,true);
 assert.equal(run('api.inspect().eventPriority.entries.length'),0);
 run(`const savedPriority=commanderFloor.priority; menu();`);
 assert.equal(run('savedPriority.snapshot().entries.length'),0);
});

test('scheduled mock uses real frames, updates memory during inference and stops across pause and lifecycle',async()=>{
 const run=boot();pipelineFixture(run);
 run(`let wall=1000;performance.now=()=>wall;let release;const barrier=new Promise(r=>release=r);
 api.configure({mode:'mock',automatic:true,decisions:[decision([order('IDLE',null)])],wait:()=>barrier});
 frame(wall);`);
 await Promise.resolve();await Promise.resolve();
 assert.equal(run('api.inspect().scheduler.starts'),1);
 run(`Object.assign(game.player,{x:e.x+60,y:e.y});frame(wall+=100);`);
 assert.equal(run('api.inspect().memory.player.status'),'VISIBLE');
 assert.equal(run('api.inspect().scheduler.starts'),1);
 run('release()');for(let i=0;i<12;i++)await Promise.resolve();
 assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
 run('frame(wall=2999)');assert.equal(run('api.inspect().scheduler.starts'),1);
 run('frame(wall=3000)');for(let i=0;i<12;i++)await Promise.resolve();
 assert.equal(run('api.inspect().scheduler.starts'),2);
 run(`let never;const waiting=new Promise(r=>never=r);api.configure({mode:'mock',automatic:true,wait:()=>waiting});
 wall=5000; Object.assign(game.player,center(24));frame(wall);`);
 for(let i=0;i<4;i++)await Promise.resolve();
 run('pause();wall=15000;frame(wall)');for(let i=0;i<12;i++)await Promise.resolve();
 assert.equal(run('api.inspect().scheduler.suspended'),false);
 assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
 run('const savedScheduler=commanderFloor.scheduler;menu();never()');for(let i=0;i<8;i++)await Promise.resolve();
 assert.equal(run('savedScheduler.snapshot().inFlight'),false);
 assert.equal((await run('api.decide()')).code,'INACTIVE');
});

test('async lifecycle settles stubborn providers promptly and ignores late output across every game boundary',async()=>{
 for(const action of ['pause','cancel','timeout','off','stairs','restart','menu','death','victory']){
  const run=boot();pipelineFixture(run);
  run(`let wall=1000;performance.now=()=>wall;
    api.configure({mode:'mock',automatic:true});
    let settle,rejectLate;commanderProvider={decide:()=>new Promise((resolve,reject)=>{settle=resolve;rejectLate=reject})};
    const oldSession=api.inspect().sessionId, oldFloor=api.inspect().floorEpoch;
    const oldDecision=decision([order('GUARD',{roomId:'6',x:150,y:150})]);`);
  const pending=run('api.decide()');for(let i=0;i<6;i++)await Promise.resolve();
  if(action==='pause')run('pause()');
  if(action==='cancel')run('api.cancel()');
  if(action==='timeout')run('wall=11000;frame(wall)');
  if(action==='off')run("api.configure({mode:'off'})");
  if(action==='stairs')run('const down=f.stairs.find(s=>s.toFloor<game.currentFloor);Object.assign(game.player,down);interact()');
  if(action==='restart')run('startGame()');
  if(action==='menu')run('menu()');
  if(action==='death')run('finish(false)');
  if(action==='victory')run('finish(true)');
  const result=await pending;
  assert.equal(result.code,{pause:'PAUSED',cancel:'CANCELLED',timeout:'TIMEOUT',off:'CANCELLED'}[action]||'STALE_SCOPE',action);
  run('settle(oldDecision)');for(let i=0;i<12;i++)await Promise.resolve();
  assert.equal(run("e.taskExecution?.getTask()?.order.type==='GUARD'"),false,action);
  assert.equal(run("api.inspect().tacticalIntent==='fixture'"),false,action);
  if(['stairs','restart'].includes(action))assert.equal(run('api.inspect().floorEpoch!==oldFloor'),true);
  if(action==='pause'){
   run("commanderProvider=BlindSpotMockProvider.createMockProvider({decisions:[decision([order('IDLE',null)])]});resume();wall=3000;frame(wall)");
   for(let i=0;i<16;i++)await Promise.resolve();
   assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
   assert.equal(run('api.inspect().scheduler.suspended'),false);
  }
 }
});

test('async cancellation and replacement preserve latest task, pending events and successor ownership after late rejection',async()=>{
 const run=boot();pipelineFixture(run);
 run(`let wall=1000;performance.now=()=>wall;api.configure({mode:'mock',automatic:true});
   let failOld;commanderProvider={decide:()=>new Promise((resolve,reject)=>failOld=reject)};
   other.taskExecution.assign({enemyId:other.id,type:'IDLE',target:null});`);
 const old=run('api.decide()');for(let i=0;i<6;i++)await Promise.resolve();
 run(`Object.assign(game.player,{x:e.x+60,y:e.y});updateEnemies(.01,blockers(f));commanderFloor.pump();
   api.cancel();const pendingRevision=api.inspect().eventPriority.revision;
   api.configure({mode:'mock',automatic:true,decisions:[decision([order('IDLE',null)])]});wall=3000;
   Object.assign(game.player,center(24));`);
 assert.equal((await old).code,'CANCELLED');
 const next=run('api.decide()');run("failOld(new Error('private old error'))");
 assert.equal((await next).ok,true);
 assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
 assert.equal(run('other.taskExecution.getTask().order.type'),'IDLE');
 assert.equal(run('api.inspect().scheduler.suspended'),false);
 assert.equal(run("JSON.stringify(api.inspect()).includes('private old error')"),false);
});

test('failure recovery retries rate limits and network errors while retaining active tasks and current memory',async()=>{
 const run=boot();pipelineFixture(run);
 run(`let wall=1000;performance.now=()=>wall;api.configure({mode:'mock',automatic:true});
   e.taskExecution.assign(order('IDLE',null));other.taskExecution.assign({enemyId:other.id,type:'IDLE',target:null});
   const taskId=e.taskExecution.getTask().taskId;let attempts=0;
   commanderProvider={decide:()=>{
     attempts++;
     if(attempts===1)return Promise.reject({kind:'RATE_LIMIT',retryAfterMs:7000,message:'secret',authorization:'secret'});
     if(attempts===2)return Promise.reject({kind:'NETWORK',message:'secret'});
     return Promise.resolve(decision([]));
   }};frame(wall);`);
 for(let i=0;i<16;i++)await Promise.resolve();
 assert.equal(run('api.inspect().scheduler.failure.retryAt'),8000);
 run('frame(wall=7999)');for(let i=0;i<8;i++)await Promise.resolve();assert.equal(run('attempts'),1);
 run('frame(wall=8000)');for(let i=0;i<16;i++)await Promise.resolve();assert.equal(run('attempts'),2);
 assert.equal(run('api.inspect().scheduler.failure.retryAt'),12000);
 run('frame(wall=11999)');for(let i=0;i<8;i++)await Promise.resolve();assert.equal(run('attempts'),2);
 run('frame(wall=12000)');for(let i=0;i<16;i++)await Promise.resolve();assert.equal(run('attempts'),3);
 assert.equal(run('api.inspect().scheduler.failure.failures'),0);
 assert.equal(run('e.taskExecution.getTask().taskId===taskId && game.runTime>0'),true);
 assert.equal(run("JSON.stringify(api.inspect()).includes('secret')"),false);
 run("api.configure({mode:'off'});frame(wall=50000)");assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
});

test('failure recovery pauses auth/config with visible coded status and reconfiguration clears only failure state',async()=>{
 for(const kind of ['AUTH','CONFIG']){
  const run=boot();pipelineFixture(run);
  run(`let wall=1000;performance.now=()=>wall;api.configure({mode:'mock',automatic:true});
    e.taskExecution.assign(order('IDLE',null));const taskId=e.taskExecution.getTask().taskId;let attempts=0;
    commanderProvider={decide:()=>{attempts++;return Promise.reject({kind:'${kind}',message:'private key'})}};frame(wall);`);
  for(let i=0;i<16;i++)await Promise.resolve();
  assert.equal(run('api.inspect().scheduler.suspended'),true);
  assert.equal(run('game.toast.text.includes(\''+kind+'\')'),true);
  run('frame(wall=60000)');for(let i=0;i<8;i++)await Promise.resolve();assert.equal(run('attempts'),1);
  assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
  assert.equal(run("JSON.stringify(api.inspect()).includes('private key')"),false);
  run("api.configure({mode:'mock',automatic:true});frame(wall=62000)");for(let i=0;i<16;i++)await Promise.resolve();
  assert.equal(run('api.inspect().scheduler.suspended'),false);
  assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
 }
});

async function realHttpServer(t,provider,port=0){
 const {createCommanderServer}=require('../server/commander-server.cjs');
 const server=createCommanderServer({provider});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});return server;
}
async function eventually(check){const end=Date.now()+5000;while(!check()){if(Date.now()>=end)throw Error('HTTP completion deadline');await new Promise(resolve=>setTimeout(resolve,10));}}
test('browser HTTP pipeline dispatches actual valid partial output through UI modes without leaking private state',async t=>{
 let received,calls=0;const server=await realHttpServer(t,{decide:async c=>{received=c;calls++;return {tacticalIntent:'HTTP fixture',orders:[{enemyId:'manual',type:'IDLE',target:null},{enemyId:'missing',type:'IDLE',target:null}]};}});
 const origin='http://127.0.0.1:'+server.address().port,run=boot(20261218,{origin,fetchImpl:fetch});pipelineFixture(run);
 run("pause();$('commander-http').click();resume()");
 const result=await run('api.decide()');assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.outcomes[0].status,'APPLIED');assert.equal(result.outcomes[1].status,'REJECTED');
 assert.equal(received.player.status,'UNKNOWN');assert.equal(Object.hasOwn(received,'inventory'),false);assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
 run('refreshCommanderStatus()');assert.equal(run("$('commander-status').textContent.includes('已連線')"),true);
 run("const taskId=e.taskExecution.getTask().taskId;pause();$('commander-off').click();resume();update(.04)");assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);assert.equal((await run('api.decide()')).code,'OFF');
 run("pause();$('commander-local').click();resume();performance.now=()=>3000");assert.equal((await run('api.decide()')).ok,true);assert.equal(calls,1);
 const fileRun=boot();assert.equal(fileRun("$('commander-http').disabled"),true);fileRun("$('commander-http').click()");assert.equal(fileRun('window.BlindSpotCommander.inspect().mode'),'off');
});
test('browser HTTP pipeline keeps local tasks through server stop and automatically recovers after same-port restart',async t=>{
 const decision={tacticalIntent:'',orders:[{enemyId:'manual',type:'IDLE',target:null}]};
 const server=await realHttpServer(t,{decide:async()=>decision});const port=server.address().port,origin='http://127.0.0.1:'+port;
 const run=boot(20261218,{origin,fetchImpl:fetch});pipelineFixture(run);
 run("let wall=1000;performance.now=()=>wall;api.configure({mode:'mock',transport:'http',automatic:true})");assert.equal((await run('api.decide()')).ok,true);
 run('const taskId=e.taskExecution.getTask().taskId');server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 run('wall=3000');assert.equal((await run('api.decide()')).code,'NETWORK');run('update(.04);refreshCommanderStatus()');
 assert.equal(run('e.taskExecution.getTask().taskId===taskId && game.mode===\'PLAYING\''),true);assert.equal(run("$('commander-status').textContent.includes('NETWORK')"),true);
 await realHttpServer(t,{decide:async()=>({tacticalIntent:'restored',orders:[]})},port);
 run('frame(wall=5000)');await eventually(()=>run('api.inspect().scheduler.failure.failures===0 && !api.inspect().scheduler.inFlight'));
 run('refreshCommanderStatus()');assert.equal(run("$('commander-status').textContent.includes('已連線')"),true);assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
});
test('browser HTTP pause aborts the real server request and ignores its late decision while simulation stays responsive',async t=>{
 let begin,release,aborted;const started=new Promise(resolve=>begin=resolve),cancelled=new Promise(resolve=>aborted=resolve);
 const server=await realHttpServer(t,{decide:(_context,signal)=>{signal.addEventListener('abort',aborted,{once:true});begin();return new Promise(resolve=>release=resolve);}});
 const run=boot(20261218,{origin:'http://127.0.0.1:'+server.address().port,fetchImpl:fetch});pipelineFixture(run);
 run("api.configure({mode:'mock',transport:'http'});e.taskExecution.assign(order('IDLE',null));const taskId=e.taskExecution.getTask().taskId");
 const pending=run('api.decide()');await started;run('for(let i=0;i<5;i++)update(.04);pause()');assert.equal((await pending).code,'PAUSED');await cancelled;
 release({tacticalIntent:'late',orders:[{enemyId:'manual',type:'GUARD',target:{roomId:'6',x:150,y:150}}]});await new Promise(resolve=>setImmediate(resolve));
 assert.equal(run('e.taskExecution.getTask().taskId===taskId && game.runTime>0'),true);assert.equal(run('api.inspect().tacticalIntent'),null);
});

test('frame timing clamps stale RAF timestamps after resume before ticking strict local controllers',()=>{
 const run=boot();pipelineFixture(run);run("api.configure({mode:'mock'});lastTime=2000;frame(1999)");
 assert.equal(run('game.runTime'),0);assert.equal(run('game.mode'),'PLAYING');
 run('frame(2100)');assert.equal(run('game.runTime'),.04);
});

test('whole-session diagnostics retain correlated latency/output and state changes across floors without tactical feedback',async()=>{
 const run=boot();pipelineFixture(run);
 run(`let wall=1000;performance.now=()=>wall;let release;const barrier=new Promise(r=>release=r);
 api.configure({mode:'mock',decisions:[decision([order('IDLE',null),{enemyId:'unknown',type:'GUARD',target:{private:'secret'}}])],wait:()=>barrier});
 other.taskExecution.assign({enemyId:other.id,type:'IDLE',target:null});`);
 const result=run('api.decide()');await Promise.resolve();run('wall=1123;release()');assert.equal((await result).ok,true);
 assert.equal(run(`(()=>{const s=api.inspect().sessionLog;const a=s.diagnostics.find(d=>d.kind==='REQUEST_STARTED'),b=s.diagnostics.find(d=>d.kind==='REQUEST_FINISHED');
 return a.data.requestId===b.data.requestId&&b.data.durationMs===123&&b.data.usage===null&&b.data.outcomes.length===2&&b.data.decision.orders[1].invalid})()`),true);
 assert.equal(run("JSON.stringify(api.inspect().sessionLog).includes('secret')"),false);
 run('update(.04);const stateCount=api.inspect().sessionLog.diagnostics.filter(d=>d.kind===\'AGENT_STATE\').length;for(let i=0;i<20;i++)update(.04)');
 assert.equal(run("api.inspect().sessionLog.diagnostics.filter(d=>d.kind==='AGENT_STATE').length===stateCount"),true);
 run('const first=api.inspect();const down=f.stairs.find(s=>s.toFloor<game.currentFloor);Object.assign(game.player,{x:down.x,y:down.y});interact()');
 assert.equal((await run('api.decide()')).ok,true);
 assert.equal(run(`(()=>{const s=api.inspect();const request=s.sessionLog.diagnostics.filter(d=>d.kind==='REQUEST_STARTED').at(-1);
 return s.sessionLog.floors.length===2&&request.floorEpoch!==first.floorEpoch&&request.data.context.recentEvents.length===0&&request.data.context.player.status==='UNKNOWN'&&request.data.context.previousTacticalIntent===null})()`),true);
 run('const savedLog=commanderSession.log;finish(false)');assert.equal(run('api.inspect().sessionLog.result'),'GAME_OVER');assert.equal(run('api.inspect().sessionLog.closed'),true);
 run('startGame()');assert.equal(run('savedLog.snapshot().result'),'GAME_OVER');assert.equal(run("api.inspect().sessionLog.diagnostics.some(d=>d.kind==='REQUEST_STARTED')"),false);
});

test('whole-session diagnostics record typed failures, retry state and exactly one cancelled result without raw errors',async()=>{
 const run=boot();pipelineFixture(run);
 run(`let wall=1000;performance.now=()=>wall;api.configure({mode:'mock',automatic:true});
 commanderProvider={decide:()=>Promise.reject({kind:'NETWORK',message:'private error',headers:{authorization:'private'}})};`);
 assert.equal((await run('api.decide()')).code,'NETWORK');
 assert.equal(run("api.inspect().sessionLog.diagnostics.some(d=>d.kind==='RETRY_STATE'&&d.data.kind==='NETWORK'&&d.data.failures===1)"),true);
 run(`let release;const barrier=new Promise(r=>release=r);api.configure({mode:'mock',automatic:true,decisions:[decision([order('IDLE',null)])],wait:()=>barrier});wall=3000;`);
 const pending=run('api.decide()');await Promise.resolve();run('wall=3250;api.cancel()');assert.equal((await pending).code,'CANCELLED');run('release()');for(let i=0;i<12;i++)await Promise.resolve();
 assert.equal(run(`(()=>{const log=api.inspect().sessionLog;const last=log.diagnostics.filter(d=>d.kind==='REQUEST_STARTED').at(-1);const results=log.diagnostics.filter(d=>d.kind==='REQUEST_FINISHED'&&d.data.requestId===last.data.requestId);
 return results.length===1&&results[0].data.code==='CANCELLED'&&results[0].data.durationMs===250&&results[0].data.decision===null})()`),true);
 assert.equal(run("JSON.stringify(api.inspect().sessionLog).includes('private')"),false);
});

test('whole-session diagnostics accept available usage and never block dispatch when the shared log budget fills',async()=>{
 const run=boot();pipelineFixture(run);
 run(`api.configure({mode:'mock'});commanderProvider={decide:(_c,_s,metadata)=>{metadata.onUsage({authorization:'private'});metadata.onUsage({inputTokens:2,outputTokens:3,totalTokens:5});return Promise.resolve(decision([order('IDLE',null)]));}};`);
 assert.equal((await run('api.decide()')).ok,true);assert.equal(run("api.inspect().sessionLog.diagnostics.find(d=>d.kind==='REQUEST_FINISHED').data.usage.totalTokens"),5);
 assert.equal(run("JSON.stringify(api.inspect().sessionLog).includes('private')"),false);
 const tiny=boot();pipelineFixture(tiny);tiny(`const originalLogFactory=BlindSpotSessionLog.createSessionLog;BlindSpotSessionLog={createSessionLog:opts=>originalLogFactory({...opts,maxRecords:2,maxBytes:1024})};
 api.configure({mode:'mock',decisions:[decision([order('IDLE',null)])]});`);
 assert.equal((await tiny('api.decide()')).ok,true);assert.equal(tiny('e.taskExecution.getTask().order.type'),'IDLE');assert.equal(tiny('api.inspect().sessionLog.dropped>0'),true);
});

test('decision requests revalidate live agents, accept newer observations and defer pause without task or intent mutation', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'request',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
    f.enemies=[e]; Object.assign(game.player,{x:-1000,y:-1000});
    const scope={sessionId:'s',floorEpoch:'f'}, ex=enableEnemyTasks(f,e,scope);
    ex.assign({enemyId:e.id,type:'IDLE',target:null});
    const memory=createFloorCurrentState(f,scope);
    let wall=0; const client=createFloorDecisionRequests(f,scope,()=>null,{wallNow:()=>wall});
    const begin=()=>client.begin({requestedAt:game.runTime*1000,snapshotVersion:memory.snapshot().revision}).token;
    const response=(token,type='GUARD')=>({requestId:token.requestId,decision:{tacticalIntent:'new',
      orders:[{enemyId:e.id,type,target:type==='IDLE'?null:{roomId:'6',x:150,y:150}}]}});
    const token=begin(), before=JSON.stringify(ex.getTask());
    pause(); const value=response(token);
    if(client.receive(token,value).code!=='PAUSED' || JSON.stringify(ex.getTask())!==before || client.getTacticalIntent()!==null) return 'pause mutation';
    resume(); game.runTime+=.5;
    if(memory.applyReport({eventId:'new-sight',sessionId:'s',floorEpoch:'f',enemyId:e.id,timestamp:500,
      payload:{type:'PLAYER_SPOTTED',observation:{position:{roomId:'6',x:180,y:150},observedAt:500}}},500)!=='ACCEPTED') return 'sight fixture';
    if(memory.snapshot().revision<=token.snapshotVersion) return 'fixture revision';
    const accepted=client.receive(token,value);
    if(!accepted.ok || accepted.outcomes[0].status!=='APPLIED' || ex.getTask().order.type!=='GUARD') return 'fresh '+JSON.stringify(accepted);
    const task=JSON.stringify(ex.getTask());
    if(client.receive(token,value).code!=='STALE_REQUEST' || JSON.stringify(ex.getTask())!==task) return 'replay';
    const dead=begin(); e.hp=0;
    const rejected=client.receive(dead,response(dead,'IDLE'));
    if(!rejected.ok || rejected.outcomes[0].code!=='DEAD_ENEMY' || JSON.stringify(ex.getTask())!==task) return 'death '+JSON.stringify(rejected);
    e.hp=50; const timed=begin(); wall=10000;
    if(client.receive(timed,response(timed)).code!=='TIMEOUT' || JSON.stringify(ex.getTask())!==task) return 'timeout';
    const malformed=begin();
    if(client.receive(malformed,{requestId:malformed.requestId,decision:{orders:[]}}).code!=='INVALID_ENVELOPE' || client.getTacticalIntent()!=='new') return 'malformed';
    return true;
  })()`), true);
});

test('decision requests isolate replaced clients, floor lifetimes, menu, finish and restart', () => {
  for (const transition of ['invalidateEnemyRoutes()', 'menu()', 'finish(false)', 'startGame()']) {
    const run = boot();
    assert.equal(run(`(() => {
      startGame(); const f=floorNow(); f.furniture=[];
      const e={id:'request',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
      f.enemies=[e]; const scope={sessionId:'s',floorEpoch:'f'};
      const ex=enableEnemyTasks(f,e,scope); ex.assign({enemyId:e.id,type:'IDLE',target:null});
      const a=createFloorDecisionRequests(f,scope), old=a.begin({requestedAt:0,snapshotVersion:0}).token;
      const client=createFloorDecisionRequests(f,scope), token=client.begin({requestedAt:0,snapshotVersion:0}).token;
      const response=t=>({requestId:t.requestId,decision:{tacticalIntent:'late',orders:[]}});
      if(a.receive(old,response(old)).code!=='STALE_SCOPE' || a.getTacticalIntent()!==null) return 'replacement';
      if(!client.check(token).ok) return 'old client affected current';
      ${transition};
      if(client.receive(token,response(token)).code!=='STALE_SCOPE' || client.getTacticalIntent()!==null) return 'lifecycle';
      if(client.begin({requestedAt:0,snapshotVersion:0}).code!=='STALE_SCOPE') return 'restart old';
      return true;
    })()`), true, transition);
  }
});

test('order validator probes six commands across closed doors without changing live tasks, routes or world', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'validator',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
    f.enemies=[e]; Object.assign(game.player,{x:-1000,y:-1000});
    const ex=enableEnemyTasks(f,e,{sessionId:'s',floorEpoch:'f'});
    ex.assign({enemyId:e.id,type:'SEARCH',target:{roomId:'6'}});
    updateEnemies(.04,blockers(f));
    const before=JSON.stringify({enemy:e,doors:f.doors}), task=JSON.stringify(ex.getTask()), route=e.navigation;
    const destination=BlindSpotRoomGraph.createRoomGraph(f.rooms).getNeighbors(6)[0];
    if(destination===undefined) return 'fixture';
    const clue={clueId:'heard',detectedAt:0,estimatedPosition:{roomId:String(destination),x:150,y:150},trueSource:{x:1,y:2}};
    const v=createFloorOrderValidator(f,id=>id==='heard'?clue:null);
    for(const [type,target] of [['MOVE',{roomId:String(destination)}],
      ['MOVE',{roomId:String(destination),position:{x:150,y:150}}],
      ['GUARD',{roomId:String(destination),x:150,y:150}],['SEARCH',{roomId:String(destination)}],
      ['PATROL',{roomId:String(destination),radius:0}],['PATROL',{roomId:String(destination),radius:1}],
      ['INVESTIGATE',{clueId:'heard'}],['IDLE',null]]) {
      const r=v.validate(JSON.stringify({tacticalIntent:'Probe',orders:[{enemyId:e.id,type,target}]}));
      if(!r.ok || r.accepted.length!==1) return type+':'+JSON.stringify(r);
    }
    if(before!==JSON.stringify({enemy:e,doors:f.doors}) || task!==JSON.stringify(ex.getTask()) || route!==e.navigation) return 'mutation';
    Object.assign(game.player,{x:9999,y:9999,hp:1});
    const input={tacticalIntent:'Same',orders:[{enemyId:e.id,type:'MOVE',target:{roomId:String(destination)}}]};
    const a=JSON.stringify(v.validate(input)); Object.assign(game.player,{x:10,y:10,hp:99});
    if(a!==JSON.stringify(v.validate(input))) return 'hidden dependency';
    e.hp=0;
    if(v.validate(input).rejected[0].code!=='DEAD_ENEMY') return 'live death';
    invalidateEnemyRoutes();
    return v.validate(input).code==='STALE_SCOPE' ? 'ok' : 'lifetime';
  })()`), 'ok');
});

test('order validator rejects actual disconnected, illegal, missing-door and blocked-route targets', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'validator',...center(6),roomId:6,radius:11,hp:50,angle:0}; f.enemies=[e];
    const v=createFloorOrderValidator(f), input=(target,type='MOVE')=>({tacticalIntent:'',orders:[{enemyId:e.id,type,target}]});
    const code=(target,type)=>v.validate(input(target,type)).rejected[0]?.code;
    if(code({roomId:'6',position:{x:0,y:150}})!=='INVALID_TARGET') return 'wall';
    if(code({roomId:'99'})!=='INVALID_TARGET') return 'room';
    const to=f.rooms[6].links[0], door=roomDoors(f,6).find(d=>d.roomA===to || d.roomB===to);
    const originalDoors=f.doors; f.doors=f.doors.filter(d=>d!==door);
    if(code({roomId:String(to)})!=='UNREACHABLE_TARGET') return 'missing door';
    f.doors=originalDoors;
    const original=f.rooms.map(r=>r.links); f.rooms.forEach(r=>r.links=[]);
    if(code({roomId:String(to)})!=='UNREACHABLE_TARGET') return 'disconnected';
    f.rooms.forEach((r,i)=>r.links=original[i]);
    // A legal endpoint on the far side of a full-height furniture barrier.
    Object.assign(e,{x:center(6).x-60});
    f.furniture=[{roomId:6,bounds:{x:center(6).x-5,y:center(6).y-150,w:10,h:300}}];
    if(code({roomId:'6',position:{x:210,y:150}})!=='UNREACHABLE_TARGET') return 'local barrier';
    f.furniture=[{roomId:6,bounds:{x:center(6).x-150,y:center(6).y-150,w:300,h:300}}];
    if(code({roomId:'6'},'SEARCH')!=='UNREACHABLE_TARGET' ||
       code({roomId:'6',radius:0},'PATROL')!=='UNREACHABLE_TARGET') return 'points';
    const other=game.floors.find(other=>other!==f).enemies[0];
    const r=v.validate({tacticalIntent:'',orders:[{enemyId:other.id,type:'IDLE',target:null},
      {enemyId:'unknown',type:'IDLE',target:null},{enemyId:e.id,type:'IDLE',target:null}]});
    return r.rejected[0].code==='WRONG_FLOOR' && r.rejected[1].code==='UNKNOWN_ENEMY' && r.accepted.length===1 ? 'ok' : 'identity';
  })()`), 'ok');
});

test('order validator rechecks real authorized hearing clues, expiry, replacement and doorway recovery', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'validator',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
    f.enemies=[e]; Object.assign(game.player,{x:e.x-70,y:e.y});
    const scope={sessionId:'s',floorEpoch:'f'}, bus=enableFloorReports(f,scope), memory=createFloorCurrentState(f,scope);
    enableEnemyHearing(f,e,scope,()=>.5); emitPlayerSound('DASH');
    for(const report of bus.takeReports()) memory.applyReport(report,0);
    const clue=memory.snapshot().clues[0]; if(!clue) return 'fixture';
    const v=createFloorOrderValidator(f,id=>memory.snapshot().clues.find(c=>c.clueId===id));
    const input={tacticalIntent:'',orders:[{enemyId:e.id,type:'INVESTIGATE',target:{clueId:clue.clueId}}]};
    if(v.validate(input).accepted.length!==1) return 'heard';
    game.runTime=15;
    if(v.validate(input).rejected[0].code!=='EXPIRED_CLUE') return 'age without refresh';
    const door=roomDoors(f,6)[0]; Object.assign(e,{x:door.x,y:door.y});
    const before=JSON.stringify(f.doors);
    const r=v.validate({tacticalIntent:'',orders:[{enemyId:e.id,type:'MOVE',target:{roomId:String(roomAt(e.x,e.y))}}]});
    if(r.accepted.length!==1 || JSON.stringify(f.doors)!==before) return 'portal recovery';
    f.enemies=[];
    if(v.validate(input).rejected[0].code!=='UNKNOWN_ENEMY') return 'removed';
    return 'ok';
  })()`), 'ok');
});

test('CurrentState floor history retains real hearing and task reports, expires clues and isolates revisits', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'memory',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
    f.enemies=[e]; Object.assign(game.player,{x:e.x-70,y:e.y});
    const scope={sessionId:'s',floorEpoch:'f'}, bus=enableFloorReports(f,scope);
    const log=BlindSpotSessionLog.createSessionLog({sessionId:'s'});
    log.beginFloor({floorEpoch:'f',floorId:String(game.currentFloor),enemyIds:[e.id],startedAt:0});
    const ex=enableEnemyTasks(f,e,scope), memory=createFloorCurrentState(f,scope);
    enableEnemyHearing(f,e,scope,()=>.5);
    emitPlayerSound('DASH');
    ex.assign({enemyId:e.id,type:'MOVE',target:{roomId:'6',position:{x:150,y:150}}});
    game.runTime+=.04; updateEnemies(.04,blockers(f));
    for(const r of bus.takeReports()) {
      if(memory.applyReport(r,game.runTime*1000)!=='ACCEPTED' || log.appendReport(r)!=='ACCEPTED') return 'accept';
    }
    const selection=memory.selectRelevant(), clue=selection.clues[0];
    if(!clue || clue.expired || memory.snapshot().player.status!=='UNKNOWN' ||
       !memory.getHistory().some(r=>r.payload.type==='TASK_COMPLETED')) return 'records';
    const saved=JSON.stringify(selection); game.runTime+=15; memory.advance(game.runTime*1000);
    if(!memory.snapshot().clues[0].expired || JSON.stringify(selection)!==saved) return 'expiry/copy';
    const old=memory.getHistory()[0]; invalidateEnemyRoutes();
    if(memory.advance(game.runTime*1000)!=='STALE_SCOPE') return 'stale';
    const fresh=createFloorCurrentState(f,{sessionId:'s',floorEpoch:'revisit'});
    log.beginFloor({floorEpoch:'revisit',floorId:String(game.currentFloor),enemyIds:[e.id],startedAt:game.runTime*1000});
    if(log.appendReport(old)!=='STALE_SCOPE' || !log.snapshot().records.length || log.snapshot().floors.length!==2) return 'session log';
    return fresh.getHistory().length===0 && fresh.snapshot().clues.length===0 &&
      fresh.applyReport(old,game.runTime*1000)==='STALE_SCOPE' ? 'ok' : 'reset';
  })()`), 'ok');
});

test('CurrentState copies actual floor links, stairs/exits and own agents without hidden player data', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); game.currentFloor=1; const f=floorNow(), scope={sessionId:'s',floorEpoch:'f'};
    const e=f.enemies[0], ex=enableEnemyTasks(f,e,scope);
    ex.assign({enemyId:e.id,type:'IDLE',target:null});
    const bus=enableFloorReports(f,scope), memory=createFloorCurrentState(f,scope);
    const first=memory.snapshot();
    if(first.player.status!=='UNKNOWN' || first.enemies.length!==f.enemies.length) return 'initial';
    for(const r of f.rooms) if(JSON.stringify([...r.links].map(String).sort())!==
      JSON.stringify(first.floorMap.rooms.find(s=>s.id===String(r.id)).neighbors)) return 'links';
    if(first.floorMap.exits.length!==f.stairs.length+1 ||
       !first.floorMap.exits.some(p=>p.type==='EXIT' && p.roomId===String(f.exit.roomId))) return 'exits';
    for(const st of f.stairs) {
      const p=first.floorMap.exits.find(p=>p.id===st.id);
      if(p.type!=='STAIRS' || p.toFloor!==String(st.toFloor) ||
        p.x!==st.x-center(st.roomId).x+150 || p.y!==st.y-center(st.roomId).y+150) return 'stairs';
    }
    const own=first.enemies.find(s=>s.enemyId===e.id);
    if(own.task.order.type!=='IDLE' || 'progress' in own.task || 'lastSeen' in own) return 'agent';
    const vision=enableEnemyVision(f,e,scope);
    const p=center(roomAt(e.x,e.y)); f.furniture=[];
    Object.assign(e,{x:p.x,y:p.y,angle:0}); Object.assign(game.player,{x:p.x+55,y:p.y});
    vision.sample(blockers(f));
    for(const r of bus.takeReports()) if(memory.applyReport(r,game.runTime*1000)!=='ACCEPTED') return 'report';
    const visible=memory.snapshot();
    if(visible.player.status!=='VISIBLE' || visible.player.lastKnown.position.x!==205) return 'sight';
    Object.assign(game.player,{x:1400,y:1400,hp:7});
    const before=JSON.stringify(memory.snapshot().player);
    memory.syncAgents(ownAgentSnapshots(f),game.runTime*1000);
    if(JSON.stringify(memory.snapshot().player)!==before) return 'hidden leak';
    own.task.order.type='MOVE'; first.floorMap.rooms[0].neighbors=[];
    if(memory.snapshot().enemies.find(s=>s.enemyId===e.id).task.order.type!=='IDLE') return 'copy';
    invalidateEnemyRoutes();
    return memory.syncAgents(ownAgentSnapshots(f),game.runTime*1000)==='STALE_SCOPE' &&
      memory.applyReport({},game.runTime*1000)==='STALE_SCOPE' ? 'ok' : 'stale';
  })()`), 'ok');
});

test('real perception drives combat, latest coalesced LKP pursuit and hidden-motion-independent recovery', () => {
  const scenario = hiddenRoom => {
    const run = boot();
    return JSON.parse(run(`(() => {
      startGame(); const f=floorNow(); f.furniture=[];
      const e={id:'integrated',...center(6),roomId:6,radius:11,hp:50,angle:0,
        cooldown:999,aim:0,flash:0}; f.enemies=[e];
      const scope={sessionId:'s',floorEpoch:'f'}, bus=enableFloorReports(f,scope);
      const ex=enableEnemyTasks(f,e,scope), vision=enableEnemyVision(f,e,scope);
      const order={enemyId:e.id,type:'IDLE',target:null}; const task=ex.assign(order).task;
      const frame=()=>{game.runTime+=.04; updateEnemies(.04,blockers(f));};
      Object.assign(game.player,{x:e.x+40,y:e.y}); frame();
      assertLocal(ex.getBehavior()==='COMBAT' && ex.getTask().status==='INTERRUPTED','combat');
      game.player.x+=20; frame(); const latest=vision.getState().lastObservation;
      assertLocal(latest.position.x===210 && bus.takeReports().length===1,'coalesced latest');
      Object.assign(game.player,center(${hiddenRoom})); frame();
      assertLocal(ex.getBehavior()==='PURSUE' &&
        JSON.stringify(ex.getReaction().reaction.lastKnown)===JSON.stringify(latest),'loss');
      const trace=[];
      for(let i=0;i<350 && ex.getReaction().reaction.phase!=='DONE';i++) {
        frame(); trace.push([e.x,e.y,e.angle,ex.getBehavior()]);
      }
      assertLocal(ex.getReaction().reaction.result==='COMPLETED','bounded recovery');
      frame(); assertLocal(ex.getBehavior()==='ASSIGNED_TASK' && ex.getTask().taskId===task.taskId,'resume');
      const reports=bus.takeReports();
      assertLocal(reports.filter(r=>r.payload.type==='PLAYER_LOST').length===1 &&
        reports.filter(r=>r.payload.type==='LOCAL_SEARCH_COMPLETED').length===1,'outcomes');
      assertLocal(JSON.stringify(reports).indexOf('lastSeen')===-1,'legacy leak');
      e.angle=0; e.cooldown=0; e.aim=CONFIG.enemyAimTime;
      Object.assign(game.player,{x:e.x+40,y:e.y}); frame();
      assertLocal(ex.getBehavior()==='COMBAT' && ex.getReaction().reaction===null &&
        bus.takeReports().some(r=>r.payload.type==='PLAYER_SPOTTED') &&
        game.effects.some(v=>v.enemy),'reacquire firing');
      return JSON.stringify({trace,latest,reports});
      function assertLocal(ok,reason) {if(!ok) throw Error(reason);}
    })()`));
  };
  assert.deepEqual(scenario(24), scenario(20));
});

test('real perception reports ignored sounds and gives vision and pursuit priority over hearing estimates', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'listener',...center(6),roomId:6,radius:11,hp:50,angle:0,
      cooldown:999,aim:0,flash:0}; f.enemies=[e];
    const scope={sessionId:'s',floorEpoch:'f'}, bus=enableFloorReports(f,scope);
    const ex=enableEnemyTasks(f,e,scope), vision=enableEnemyVision(f,e,scope);
    let draws=0; enableEnemyHearing(f,e,scope,()=>{draws++; return .5;});
    const order={enemyId:e.id,type:'IDLE',target:null}; ex.assign(order);
    const frame=()=>{game.runTime+=.04; updateEnemies(.04,blockers(f));};
    Object.assign(game.player,{x:e.x-70,y:e.y}); frame();
    emitPlayerSound('DASH'); const sound=bus.takeReports().find(r=>r.payload.type==='SOUND_DETECTED');
    if(!sound || ex.getBehavior()!=='SOUND_INVESTIGATION' || draws!==4 ||
      JSON.stringify(ex.getReaction().sound.estimatedPosition)!==JSON.stringify(sound.payload.clue.estimatedPosition) ||
      ex.getReaction().sound.estimatedPosition.x===80) return 'estimated target';
    const saved=JSON.stringify(ex.getReaction().sound); ex.assign(order); emitPlayerSound('DASH');
    if(JSON.stringify(ex.getReaction().sound)!==saved || draws!==8 ||
      bus.takeReports().filter(r=>r.payload.type==='SOUND_DETECTED').length!==1) return 'ignore active';
    pause(); const paused=JSON.stringify(ex.getReaction()); emitPlayerSound('DASH');
    vision.sample(blockers(f)); ex.tick(.04);
    if(JSON.stringify(ex.getReaction())!==paused || draws!==8) return 'pause'; resume();
    Object.assign(game.player,{x:e.x+40,y:e.y}); frame();
    if(ex.getBehavior()!=='COMBAT' || ex.getReaction().sound.result!=='INTERRUPTED') return 'vision priority';
    emitPlayerSound('DASH');
    let reports=bus.takeReports();
    if(reports.filter(r=>r.payload.type==='SOUND_DETECTED').length!==1 ||
      reports.filter(r=>r.payload.type==='SOUND_INVESTIGATION_COMPLETED').length!==1) return 'combat reporting';
    Object.assign(game.player,{x:e.x-70,y:e.y}); frame(); emitPlayerSound('DASH');
    reports=bus.takeReports();
    if(ex.getBehavior()!=='PURSUE' || reports.filter(r=>r.payload.type==='SOUND_DETECTED').length!==1 ||
      ex.getReaction().sound.phase!=='DONE') return 'pursuit priority';
    Object.assign(game.player,center(24));
    for(let i=0;i<350 && ex.getReaction().reaction.phase!=='DONE';i++) frame();
    frame(); if(ex.getBehavior()!=='ASSIGNED_TASK') return 'no queued sound';
    Object.assign(game.player,{x:e.x-70,y:e.y}); e.angle=0; frame(); emitPlayerSound('DASH');
    const clueId=ex.getReaction().sound.clueId;
    Object.assign(game.player,center(24));
    for(let i=0;i<700 && ex.getReaction().sound.phase!=='DONE';i++) frame();
    reports=bus.takeReports(); frame();
    if(ex.getBehavior()!=='ASSIGNED_TASK' || draws!==20 ||
      !reports.some(r=>r.payload.type==='SOUND_INVESTIGATION_COMPLETED' &&
        r.payload.clueId===clueId && r.payload.result==='COMPLETED')) return 'bounded completion';
    return 'ok';
  })()`),'ok');
});

test('real perception isolates observer scopes and seals reactions on death and floor lifecycle', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const make=(id,angle)=>({id,...center(6),roomId:6,radius:11,hp:50,angle,cooldown:999,aim:0,flash:0});
    const a=make('a',0), b=make('b',Math.PI); b.y+=30; f.enemies=[a,b];
    const scope={sessionId:'s',floorEpoch:'f'}, bus=enableFloorReports(f,scope);
    const ea=enableEnemyTasks(f,a,scope), eb=enableEnemyTasks(f,b,scope);
    ea.assign({enemyId:a.id,type:'IDLE',target:null}); eb.assign({enemyId:b.id,type:'IDLE',target:null});
    const va=enableEnemyVision(f,a,scope), vb=enableEnemyVision(f,b,scope);
    const ha=enableEnemyHearing(f,a,scope,()=>.5);
    Object.assign(game.player,{x:a.x+40,y:a.y}); game.runTime=.04; updateEnemies(.04,blockers(f));
    if(!ea.getReaction().visible || eb.getReaction().lastObservation) return 'observer sharing';
    const wrong={sessionId:'other',floorEpoch:'wrong'};
    const stale=enableEnemyTasks(f,a,wrong);
    game.runTime+=.04; va.sample(blockers(f)); emitPlayerSound('DASH');
    if(stale.getReaction().lastObservation || stale.getReaction().sound) return 'scope leak';
    const fresh=enableEnemyTasks(f,a,scope); game.runTime+=.04; va.sample(blockers(f));
    if(!fresh.getReaction().visible) return 'attach latest';
    Object.assign(game.player,center(24)); game.runTime+=.04; updateEnemies(.04,blockers(f));
    if(fresh.getBehavior()!=='PURSUE') return 'pursuit';
    const route=a.navigation; damageEnemy(a,100);
    if(fresh.getReaction()!==null || va.sample(blockers(f)) || ha.hear('DASH',b,[],[])) return 'death';
    const before=JSON.stringify([a.x,a.y]); if(route) route.tick(.04);
    if(JSON.stringify([a.x,a.y])!==before) return 'dead movement';
    const deathReports=bus.takeReports();
    if(deathReports.filter(r=>r.payload.type==='ENEMY_DIED').length!==1) return 'death report';
    invalidateEnemyRoutes();
    if(eb.getReaction()!==null || vb.sample(blockers(f)) || bus.getStats().disposed!==true) return 'floor reset';
    b.hp=50; const next=enableEnemyTasks(f,b,{...scope,floorEpoch:'next'});
    if(vb.sample(blockers(f)) || next.getReaction().lastObservation || next.getReaction().sound) return 'stale delivery';
    return 'ok';
  })()`),'ok');
});

test('hearing sensor uses received strength, independent Gaussian axes and sanitized stable reports', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'hear',...center(6),roomId:6,radius:11,hp:50}; f.enemies=[e];
    const source={x:e.x+40,y:e.y}; let calls=0;
    const values=[Math.exp(-.5),0,Math.exp(-2),.5];
    const sensor=enableEnemyHearing(f,e,{sessionId:'s',floorEpoch:'f'},()=>values[calls++%4]);
    const sigma=12+78*(1-(1-40/360)**1.4);
    if(!sensor.hear('SPRINT',source,[],[])) return 'heard';
    const first=sensor.takeReports()[0], p=first.payload.clue.estimatedPosition;
    if(Math.abs(p.x-(190+sigma))>1e-8 || Math.abs(p.y-(150-2*sigma))>1e-8 || calls!==4) return 'gaussian';
    if(Object.keys(first.payload.clue).sort().join(',')!=='clueId,detectedAt,estimatedPosition,soundType' ||
        first.sessionId!=='s' || first.floorEpoch!=='f' || p.roomId!=='6') return 'whitelist';
    const copy=JSON.stringify(first); source.x+=200;
    for(let i=0;i<20;i++) sensor.takeReports();
    if(calls!==4 || JSON.stringify(first)!==copy) return 'resampled';
    source.x=e.x+40; sensor.hear('DASH',source,[],[]);
    const dash=sensor.takeReports()[0];
    if(JSON.stringify(dash.payload.clue.estimatedPosition)!==JSON.stringify(p) || dash.eventId===first.eventId) return 'medium';
    sensor.hear('SPRINT',source,[],[{x:e.x+10,y:e.y-20,w:10,h:40}]);
    const weak=sensor.takeReports()[0].payload.clue.estimatedPosition;
    if(weak.x<=p.x || weak.y>=p.y) return 'attenuation';
    source.x=e.x+359; const before=calls;
    if(sensor.hear('SPRINT',source,[],[]) || calls!==before) return 'threshold';
    if(!sensor.hear('GUNFIRE',source,[],[]) || calls!==before+4) return 'high range';
    return 'ok';
  })()`), 'ok');
});

test('hearing sensor honors actual doors, legal projection, failure bounds and sensor lifetimes', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[]; const d=f.doors[0];
    const a=doorApproach(d,d.roomA), b=doorApproach(d,d.roomB);
    const e={id:'door-hear',...a,roomId:d.roomA,radius:11,hp:50}; f.enemies=[e];
    Object.assign(game.player,b); let calls=0;
    const sensor=enableEnemyHearing(f,e,{sessionId:'s',floorEpoch:'f'},()=>{calls++; return .5;});
    emitPlayerSound('DASH'); if(calls || sensor.takeReports().length) return 'closed door';
    d.open=true; emitPlayerSound('DASH');
    if(calls!==4 || sensor.takeReports().length!==1) return 'open door';
    Object.assign(e,center(6));
    const source={x:e.x+50,y:e.y}, box={x:source.x-10,y:source.y-10,w:20,h:20};
    if(!sensor.hear('DASH',source,[],[box])) return 'project';
    const p=sensor.takeReports()[0].payload.clue.estimatedPosition;
    const global={x:Number(p.roomId)%5*300+p.x,y:Math.floor(Number(p.roomId)/5)*300+p.y};
    if(!canStand(global,11,[box]) || distance(global,source)===0) return 'illegal estimate';
    if(sensor.hear('DASH',source,[],[{x:source.x-200,y:source.y-200,w:400,h:400}]) ||
        sensor.getState().diagnostics.at(-1).reason!=='NO_LEGAL_ESTIMATE') return 'skip';
    game.mode='PAUSED'; const before=calls; emitPlayerSound('DASH');
    if(calls!==before || sensor.takeReports().length) return 'pause'; game.mode='PLAYING';
    for(let i=0;i<70;i++) sensor.hear('DASH',source,[],[]);
    if(sensor.takeReports().length!==64 || sensor.getState().dropped!==6) return 'bound';
    const next=enableEnemyHearing(f,e,{sessionId:'s',floorEpoch:'new'},()=>.5);
    if(sensor.hear('DASH',source,[],[])) return 'replacement';
    e.hp=0; updateEnemies(0,blockers(f));
    if(next.hear('DASH',source,[],[]) || next.takeReports().length) return 'death';
    e.hp=50; const last=enableEnemyHearing(f,e,{sessionId:'s',floorEpoch:'last'},()=>.5);
    invalidateEnemyRoutes();
    return !last.hear('DASH',source,[],[]) && !e.hearingSensor ? 'ok' : 'lifecycle';
  })()`),'ok');
});

test('hearing sensor bounds off-map samples and validates configuration without replacing a live sensor', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'edge',...center(0),roomId:0,radius:11,hp:50}; f.enemies=[e];
    const scope={sessionId:'s',floorEpoch:'edge'}, source={x:25,y:25};
    let calls=0;
    const sensor=enableEnemyHearing(f,e,scope,()=>{calls++;return calls%2?Number.MIN_VALUE:.5;});
    if(sensor.hear('GUNFIRE',source,[],[]) || calls!==4 || sensor.takeReports().length ||
        sensor.getState().diagnostics.length!==1) return 'off map skip';
    for(const options of [{threshold:NaN},{projectionRadius:Infinity},{projectionRadius:61},
        {mediumRange:-1},{threshold:2},{sprintIntervalMs:10},{unknown:1}]) {
      let rejected=false; try {enableEnemyHearing(f,e,scope,()=>.5,options);} catch {rejected=true;}
      if(!rejected || e.hearingSensor!==sensor) return 'config';
    }
    // A sample just outside the map projects near that sample, not to the source.
    let n=0; const values=[Math.exp(-.5),.5,Math.exp(-.5),.25];
    const projected=enableEnemyHearing(f,e,scope,()=>values[n++%4],{sigmaMin:40,sigmaSpan:1});
    if(!projected.hear('GUNFIRE',source,[],blockers(f))) return 'off map project';
    const p=projected.takeReports()[0].payload.clue.estimatedPosition;
    if(p.roomId!=='0' || p.x!==30 || p.y!==30 || !canStand(p,11,blockers(f))) return 'edge geometry';
    return 'ok';
  })()`),'ok');
});

test('hearing sensor receives actual sprint cadence, dash and successful gunfire only', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,center(6));
    const e={id:'actions',x:game.player.x,y:game.player.y+80,roomId:6,radius:11,hp:50,
      angle:Math.PI/2,aim:0,cooldown:999,flash:0}; f.enemies=[e];
    const sensor=enableEnemyHearing(f,e,{sessionId:'s',floorEpoch:'actions'},()=>.5);
    keys.add('KeyD'); update(.01); keys.clear(); attack();
    if(sensor.takeReports().length) return 'walk knife';
    keys.add('KeyD'); keys.add('ShiftLeft'); update(.01);
    const sprint=sensor.takeReports();
    if(sprint.length!==1 || sprint[0].payload.clue.soundType!=='SPRINT') return 'sprint';
    for(let i=0;i<10;i++) update(.04);
    if(sensor.takeReports().length) return 'cadence';
    update(.11); if(sensor.takeReports().length!==1) return 'next sprint';
    startDash(); startDash();
    const dash=sensor.takeReports();
    if(dash.length!==1 || dash[0].payload.clue.soundType!=='DASH') return 'dash';
    update(.15); if(sensor.takeReports().length) return 'duplicate sprint';
    keys.clear(); Object.assign(game.player,{weapon:'pistol',hasPistol:true,mag:2,pistolTimer:0});
    attack(); attack(); const shot=sensor.takeReports();
    if(shot.length!==1 || shot[0].payload.clue.soundType!=='GUNFIRE') return 'gunfire';
    Object.assign(game.player,{mag:0,pistolTimer:0}); attack();
    return sensor.takeReports().length===0 ? 'ok' : 'empty mag';
  })()`),'ok');
});

test('strict visual sensor reports acquisition, coalesced updates, frozen loss and reacquisition', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'visual',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:100,flash:0}; f.enemies=[e];
    const scope={sessionId:'fixture',floorEpoch:'vision'};
    const sensor=enableEnemyVision(f,e,scope); scope.floorEpoch='mutated';
    Object.assign(game.player,{x:e.x+40,y:e.y});
    const frame=(time)=>{ game.runTime=time; updateEnemies(0,blockers(f)); };
    frame(1); const first=sensor.takeReports();
    if(first.length!==1 || first[0].payload.type!=='PLAYER_SPOTTED' ||
      first[0].floorEpoch!=='vision' || first[0].timestamp!==1000 ||
      first[0].payload.observation.position.roomId!=='6' ||
      first[0].payload.observation.position.x!==190) return 'acquire';
    first[0].payload.observation.position.x=-1;
    game.player.x+=10; frame(1.1);
    if(sensor.takeReports().length || sensor.getState().lastObservation.position.x!==200) return 'coalesce';
    frame(1.25); const update=sensor.takeReports();
    if(update.length!==1 || update[0].payload.type!=='PLAYER_POSITION_UPDATED') return 'update';
    game.player.x+=5; frame(1.3); const last=sensor.getState().lastObservation;
    Object.assign(game.player,{x:e.x-50,y:e.y}); frame(1.31);
    const lost=sensor.takeReports();
    if(lost.length!==1 || lost[0].payload.type!=='PLAYER_LOST' ||
      JSON.stringify(lost[0].payload.lastKnown)!==JSON.stringify(last) ||
      last.observedAt!==1300 || sensor.getState().visible) return 'loss';
    game.player.y+=70; frame(1.32);
    if(sensor.takeReports().length || JSON.stringify(sensor.getState().lastObservation)!==JSON.stringify(last)) return 'hidden refresh';
    Object.assign(game.player,{x:e.x+35,y:e.y}); frame(1.33);
    const reacquired=sensor.takeReports();
    if(reacquired.length!==1 || reacquired[0].payload.type!=='PLAYER_SPOTTED') return 'reacquire';
    if(new Set([...first,...update,...lost,...reacquired].map(r=>r.eventId)).size!==4) return 'identity';
    if(Object.keys(reacquired[0].payload.observation).sort().join(',')!=='observedAt,position') return 'payload';
    return 'ok';
  })()`), 'ok');
});

test('strict visual sensor rejects cone, range, furniture and closed doors despite combat alert', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'geometry',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:100,flash:0,alerted:true,lastSeen:{x:999,y:999}}; f.enemies=[e];
    const sensor=enableEnemyVision(f,e,{sessionId:'fixture',floorEpoch:'geometry'});
    const sample=(x,y,boxes)=>{ Object.assign(game.player,{x,y}); game.runTime+=.04;
      sensor.sample(boxes); return sensor.takeReports(); };
    if(sample(e.x-40,e.y,[]).length || sample(e.x+301,e.y,[]).length ||
      sample(e.x,e.y+40,[]).length) return 'range/cone';
    if(sample(e.x+80,e.y,[{x:e.x+20,y:e.y-30,w:20,h:60}]).length) return 'furniture';
    const d=f.doors[0], a=doorApproach(d,d.roomA), b=doorApproach(d,d.roomB);
    Object.assign(e,a); e.angle=Math.atan2(b.y-a.y,b.x-a.x); d.open=false;
    if(sample(b.x,b.y,blockers(f)).length) return 'closed door';
    d.open=true;
    const open=sample(b.x,b.y,blockers(f));
    if(open.length!==1 || open[0].payload.type!=='PLAYER_SPOTTED') return 'open door';
    d.open=false; const loss=sample(b.x,b.y,blockers(f));
    if(loss.length!==1 || loss[0].payload.type!=='PLAYER_LOST') return 'door loss';
    return 'ok';
  })()`), 'ok');
});

test('strict visual sensor isolates observers, bounds pending reports and disposes stale lifetimes', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const a={id:'a',...center(0),hp:50,angle:0}, b={id:'b',...center(0),hp:50,angle:Math.PI};
    f.enemies=[a,b]; Object.assign(game.player,{x:a.x+30,y:a.y});
    const scope={sessionId:'fixture',floorEpoch:'lifetime'};
    const sa=enableEnemyVision(f,a,scope), sb=enableEnemyVision(f,b,scope);
    sa.sample([]); sb.sample([]);
    if(!sa.getState().visible || sb.getState().visible || sb.takeReports().length) return 'observer isolation';
    sa.takeReports(); pause(); game.player.x=a.x-30; game.runTime+=1; sa.sample([]);
    if(!sa.getState().visible || sa.takeReports().length) return 'pause';
    resume(); sa.sample([]);
    if(sa.takeReports()[0]?.payload.type!=='PLAYER_LOST') return 'resume';
    for(let i=0;i<100;i++){game.runTime+=.3; game.player.x=a.x+(i%2?30:-30); sa.sample([]);}
    if(sa.takeReports().length!==64 || sa.getState().dropped!==35) return 'bounded';
    a.hp=0; sa.sample([]);
    if(sa.getState().visible || sa.getState().lastObservation || sa.takeReports().length) return 'death';
    a.hp=50; const replacement=enableEnemyVision(f,a,scope); replacement.sample([]);
    if(sa.sample([])!==false) return 'revive stale';
    invalidateEnemyRoutes();
    if(replacement.sample([])!==false || replacement.getState().lastObservation || a.visualSensor) return 'reset';
    const fresh=enableEnemyVision(f,a,{...scope,floorEpoch:'new'}); fresh.sample([]);
    menu(); if(fresh.sample([])!==false || fresh.takeReports().length) return 'menu';
    return 'ok';
  })()`), 'ok');
});

test('behavior arbitration yields tasks and fallback to local reactions while preserving combat', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'arbitration',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:0,flash:0,stepDistance:0}; f.enemies=[e];
    Object.assign(game.player,{x:-1000,y:-1000});
    let reactions={}, reads=0;
    const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'},()=>null,
      ()=>{reads++; return reactions;});
    exec.assign({enemyId:e.id,type:'MOVE',target:{roomId:'0',position:{x:240,y:150}}});
    updateEnemies(.04,blockers(f));
    const saved=exec.getTask(), before={x:e.x,y:e.y};
    const check = expected => {
      updateEnemies(.04,blockers(f));
      return exec.getBehavior()===expected && distance(e,before)===0 &&
        exec.getTask().status==='INTERRUPTED' &&
        JSON.stringify(exec.getTask().progress)===JSON.stringify(saved.progress);
    };
    reactions={pursue:true,localSearch:true,soundInvestigation:true};
    if(!check('PURSUE')) return 'pursuit';
    reactions.pursue=false; if(!check('LOCAL_SEARCH')) return 'search';
    reactions.localSearch=false; if(!check('SOUND_INVESTIGATION')) return 'sound';
    const same=exec.assign(saved.order);
    if(same.changed || same.task.taskId!==saved.taskId) return 'same order';
    const readBefore=reads; pause(); exec.tick(.04); resume();
    if(reads!==readBefore || distance(e,before)!==0) return 'pause';
    Object.assign(game.player,{x:e.x+40,y:e.y});
    for(let i=0;i<100 && !game.effects.some(effect=>effect.enemy);i++) updateEnemies(.04,blockers(f));
    if(exec.getBehavior()!=='COMBAT' || e.state!=='aim' || reads!==readBefore ||
      !game.effects.some(effect=>effect.enemy) || distance(e,before)!==0) return 'existing combat';
    exec.assign({enemyId:e.id,type:'IDLE',target:null});
    updateEnemies(.04,blockers(f));
    if(exec.getBehavior()!=='COMBAT' || exec.getTask().status!=='INTERRUPTED') return 'replacement in combat';
    Object.assign(game.player,{x:-1000,y:-1000});
    e.alerted=false; e.lostSight=0; reactions={}; updateEnemies(.04,blockers(f));
    if(exec.getBehavior()!=='ASSIGNED_TASK' || exec.getTask().order.type!=='IDLE' ||
      exec.getTask().status!=='EXECUTING') return 'latest resume';
    exec.cancel(); reactions={soundInvestigation:true}; updateEnemies(.04,blockers(f));
    if(exec.getBehavior()!=='SOUND_INVESTIGATION') return 'fallback interrupted';
    reactions={}; updateEnemies(.04,blockers(f));
    if(exec.getBehavior()!=='FALLBACK_PATROL') return 'fallback resume';
    e.hp=0; updateEnemies(.04,blockers(f));
    const finalReads=reads; exec.tick(.04);
    return exec.getBehavior()===null && reads===finalReads ? 'ok' : 'disposal';
  })()`), 'ok');
});

test('offline boot and seeded 10-building generation baseline', () => {
  const run = boot();
  assert.equal(run('game.mode'), 'MENU');
  const result = run('window.BLIND_SPOT.testGeneration(10)');
  assert.equal(result.passed, true);
  assert.equal(result.rooms, 750);
});

test('browser graph uses actual generated links, not adjacency or door open state', () => {
  const run = boot();
  assert.equal(run(`(() => {
    const f = makeFloor(1), graph = BlindSpotRoomGraph.createRoomGraph(f.rooms);
    for (const room of f.rooms) {
      if (JSON.stringify(graph.getNeighbors(room.id)) !== JSON.stringify([...room.links].sort((a,b) => a-b))) return false;
      for (const target of f.rooms) {
        const path = graph.findPath(room.id, target.id);
        if (!path || path[0] !== room.id || path.at(-1) !== target.id) return false;
        if (graph.getDistance(room.id, target.id) !== path.length - 1) return false;
        if (path.some((id,i) => i > 0 && !f.rooms[path[i-1]].links.includes(id))) return false;
      }
    }
    const door = f.doors[0], before = graph.getDistance(door.roomA, door.roomB);
    door.open = true;
    return before === 1 && graph.getDistance(door.roomA, door.roomB) === 1;
  })()`), true);
});

test('browser task lifecycle module loads offline without changing ordinary NPC state', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame();
    const e = floorNow().enemies[0], before = JSON.stringify(e);
    const c = BlindSpotTaskController.createTaskController({
      sessionId: 'fixture', floorEpoch: 'fixture-1', enemyId: e.id
    });
    const first = c.assign({ enemyId: e.id, type: 'IDLE', target: null }, 0).task;
    c.start(first.taskId); c.interrupt(first.taskId);
    const same = c.assign({ enemyId: e.id, type: 'IDLE', target: null }, 1);
    return !same.changed && same.task.status === 'INTERRUPTED' &&
      JSON.stringify(e) === before && game.mode === 'PLAYING';
  })()`), true);
});

test('MOVE executor reaches room and local point, fails blocked targets and permits reassignment', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'fixture',...center(d.roomA),roomId:d.roomA,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const order={enemyId:e.id,type:'MOVE',target:{roomId:String(d.roomB)}};
    const first=c.assign(order).task;
    for(let i=0;i<2000 && c.getTask().status!=='COMPLETED';i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'illegal movement';
    }
    if(c.getTask().status!=='COMPLETED' || distance(e,center(d.roomB))>4 || e.navigation) return 'room arrival';
    const second=c.assign(order).task;
    if(first.taskId===second.taskId) return 'terminal reuse';
    updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='COMPLETED') return 'repeat completion';
    c.assign({enemyId:e.id,type:'MOVE',target:{roomId:String(d.roomB),position:{x:90,y:110}}});
    const origin={x:d.roomB%5*300,y:Math.floor(d.roomB/5)*300};
    for(let i=0;i<1000 && c.getTask().status!=='COMPLETED';i++) updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='COMPLETED' || distance(e,{x:origin.x+90,y:origin.y+110})>4) return 'local conversion';
    f.furniture=[{bounds:{x:origin.x+140,y:origin.y+140,w:20,h:20}}];
    c.assign(order); updateEnemies(.04,blockers(f));
    return c.getTask().status==='FAILED' && c.getTask().progress.reason==='UNREACHABLE' && !e.navigation ? 'ok' : 'blocked';
  })()`), 'ok');
});

test('GUARD and IDLE persist, preserve combat and resume latest assignment without stale movement', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'fixture',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const guard={enemyId:e.id,type:'GUARD',target:{roomId:'6',x:90,y:110}};
    c.assign(guard);
    for(let i=0;i<1000 && c.getTask().progress.phase!=='HOLDING';i++) updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='EXECUTING' || distance(e,{x:390,y:410})>4) return 'guard arrival';
    const at={x:e.x,y:e.y}; for(let i=0;i<30;i++) updateEnemies(.04,blockers(f));
    if(distance(at,e)!==0) return 'guard drift';
    Object.assign(game.player,{x:e.x+60,y:e.y}); e.angle=0; updateEnemies(.04,blockers(f));
    if(e.state!=='aim' || c.getTask().status!=='INTERRUPTED') return 'combat priority';
    const same=c.assign(guard); if(same.changed || same.task.status!=='INTERRUPTED') return 'same interruption';
    const idle=c.assign({enemyId:e.id,type:'IDLE',target:null}).task;
    updateEnemies(.04,blockers(f));
    if(e.state!=='aim' || c.getTask().taskId!==idle.taskId) return 'replacement combat';
    Object.assign(game.player,{x:-1000,y:-1000});
    for(let i=0;i<200;i++) updateEnemies(.04,blockers(f));
    if(distance(at,e)!==0 || c.getTask().status!=='EXECUTING' || c.getTask().progress.phase!=='HOLDING') return 'idle';
    c.assign(guard); Object.assign(e,{x:440,y:440});
    for(let i=0;i<1000 && (c.getTask().progress.phase!=='HOLDING');i++) updateEnemies(.04,blockers(f));
    if(distance(e,{x:390,y:410})>4) return 'guard resume';
    c.assign({enemyId:e.id,type:'MOVE',target:{roomId:'7'}}); updateEnemies(.04,blockers(f));
    const old=e.navigation, before={x:e.x,y:e.y};
    c.assign({enemyId:e.id,type:'IDLE',target:null}); updateEnemies(.04,blockers(f));
    if(old.tick(.04).reason!=='INVALIDATED' || distance(before,e)!==0) return 'stale route';
    const task=c.getTask();
    try { c.assign({enemyId:e.id,type:'GUARD',target:{roomId:'6',x:NaN,y:0}}); return 'invalid accepted'; } catch {}
    if(c.getTask().taskId!==task.taskId) return 'invalid mutation';
    pause(); const paused=JSON.stringify(c.getTask()); c.tick(.04);
    if(JSON.stringify(c.getTask())!==paused) return 'pause'; resume();
    if(!c.cancel() || c.getTask().status!=='CANCELLED') return 'cancel';
    c.assign(guard); e.hp=0; updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='CANCELLED') return 'death';
    try { c.assign(guard); return 'dead assignment'; } catch {}
    return 'ok';
  })()`), 'ok');
});

test('fallback patrol is current-room, assignment-free and resumes after finite outcomes or cancellation', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'fallback',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'},
      id=>id==='known' ? {clueId:id,detectedAt:0,estimatedPosition:{roomId:String(e.roomId),x:150,y:150}} : null);
    const patrol = () => {
      const room=roomAt(e.x,e.y), beforeTask=JSON.stringify(c.getTask()), start={x:e.x,y:e.y};
      let moved=false;
      for(let i=0;i<400;i++) {
        const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
        if(roomAt(e.x,e.y)!==room || distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return false;
        moved ||= distance(start,e)>8;
      }
      return moved && c.getBehavior()==='FALLBACK_PATROL' && JSON.stringify(c.getTask())===beforeTask;
    };
    if(!patrol() || c.getTask()!==null) return 'before assignment';
    const cases=[
      ['MOVE',{roomId:'7'},'COMPLETED'],
      ['MOVE',{roomId:'99'},'FAILED'],
      ['SEARCH',{roomId:'7'},'COMPLETED'],
      ['SEARCH',{roomId:'99'},'FAILED'],
      ['INVESTIGATE',{clueId:'known'},'COMPLETED'],
      ['INVESTIGATE',{clueId:'missing'},'FAILED'],
      ['INVESTIGATE',{clueId:'known'},'CANCELLED']
    ];
    for(const [type,target,status] of cases) {
      c.assign({enemyId:e.id,type,target});
      if(status==='CANCELLED') c.cancel();
      else for(let i=0;i<6000 && !['COMPLETED','FAILED'].includes(c.getTask().status);i++) updateEnemies(.04,blockers(f));
      if(c.getTask().status!==status) return type+' outcome '+JSON.stringify(c.getTask());
      if(!patrol()) return type+' fallback';
    }
    return 'ok';
  })()`), 'ok');
});

test('fallback retains sensing, freezes on pause and yields its route to an effective task', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'fallback',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    updateEnemies(.04,blockers(f)); const old=e.navigation, before={x:e.x,y:e.y};
    pause(); c.tick(.04); if(distance(before,e)!==0) return 'paused drift'; resume();
    Object.assign(game.player,{x:e.x+40,y:e.y}); e.angle=0;
    updateEnemies(.04,blockers(f));
    if(c.getBehavior()!=='COMBAT' || e.state!=='aim' || distance(before,e)!==0) return 'combat';
    c.assign({enemyId:e.id,type:'IDLE',target:null});
    updateEnemies(.04,blockers(f));
    if(c.getBehavior()!=='COMBAT' || old.tick(.04).reason!=='INVALIDATED') return 'replacement';
    Object.assign(game.player,{x:-1000,y:-1000});
    for(let i=0;i<200;i++) updateEnemies(.04,blockers(f));
    if(c.getBehavior()!=='ASSIGNED_TASK' || distance(before,e)!==0) return 'idle drift';
    c.cancel(); updateEnemies(.04,blockers(f)); const stale=e.navigation;
    invalidateEnemyRoutes();
    return c.getBehavior()===null && c.tick(.04)===false && stale.tick(.04).reason==='INVALIDATED' ? 'ok' : 'lifecycle';
  })()`), 'ok');
});

test('fallback recovers a cancelled doorway route without snapping and bounds blocked attempts', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'fallback',...doorApproach(d,d.roomA),roomId:d.roomA,radius:11,hp:50,
      angle:0,aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    c.assign({enemyId:e.id,type:'MOVE',target:{roomId:String(d.roomB)}});
    for(let i=0;i<100 && distance(e,d)>=5;i++) updateEnemies(.04,blockers(f));
    if(distance(e,d)>=5) return 'door fixture'; c.cancel();
    const room=roomAt(e.x,e.y);
    for(let i=0;i<600;i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f)) || roomAt(e.x,e.y)!==room) return 'recovery';
    }
    // A living actor blocks every movement. The route must terminate and
    // release before another bounded attempt; local sensing still runs.
    for(let i=0;i<30 && !e.navigation;i++) c.tick(.04);
    if(!e.navigation) return 'blocked route fixture';
    f.enemies.push({...e,id:'blocker',taskExecution:null,navigation:null});
    const first=e.navigation; let released=false;
    for(let i=0;i<250;i++) { c.tick(.04); if(e.navigation!==first) released=true; }
    return released && c.getTask().status==='CANCELLED' && c.getBehavior()==='FALLBACK_PATROL' ? 'ok' : 'blocked retry';
  })()`), 'ok');
});

test('task executor lifecycle reset cancels saved controllers and routes', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), e=f.enemies[0];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    c.assign({enemyId:e.id,type:'IDLE',target:null});
    invalidateEnemyRoutes();
    if(c.getTask().status!=='CANCELLED' || c.tick(.04)!==false || e.taskExecution) return false;
    try { c.assign({enemyId:e.id,type:'IDLE',target:null}); return false; } catch {}
    return true;
  })()`), true);
});

test('SEARCH visits five points, retains three visits through combat and records actual detection', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'search',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:999,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const order={enemyId:e.id,type:'SEARCH',target:{roomId:'6'}};
    const first=c.assign(order).task;
    for(let i=0;i<2000 && (c.getTask().progress.visitedPoints?.length??0)<3;i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'movement';
    }
    const saved=c.getTask().progress;
    if(JSON.stringify(saved.visitedPoints)!=='[0,1,2]' || saved.adjustments.length) return 'three visits';
    Object.assign(game.player,{x:e.x-50,y:e.y}); e.angle=Math.PI;
    updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='INTERRUPTED' || e.state!=='aim') return 'combat';
    const same=c.assign(order);
    if(same.changed || same.task.taskId!==first.taskId || JSON.stringify(same.task.progress)!==JSON.stringify(saved)) return 'same progress';
    Object.assign(game.player,{x:-1000,y:-1000});
    for(let i=0;i<2000 && c.getTask().status!=='COMPLETED';i++) updateEnemies(.04,blockers(f));
    const done=c.getTask();
    if(done.status!=='COMPLETED' || done.progress.result!=='DETECTED' ||
      JSON.stringify(done.progress.visitedPoints)!=='[0,1,2,3,4]' || distance(e,{x:450,y:450})>4) return 'completion';
    const again=c.assign(order).task;
    if(again.taskId===first.taskId || Object.keys(again.progress).length) return 'terminal reuse';
    for(let i=0;i<2000 && c.getTask().status!=='COMPLETED';i++) updateEnemies(.04,blockers(f));
    if(c.getTask().progress.result!=='NOT_DETECTED') return 'historical detection';
    c.assign({enemyId:e.id,type:'SEARCH',target:{roomId:'7'}}); updateEnemies(.04,blockers(f));
    const old=e.navigation; c.assign({enemyId:e.id,type:'IDLE',target:null});
    const at={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
    return old.tick(.04).reason==='INVALIDATED' && distance(at,e)===0 ? 'ok' : 'replacement';
  })()`), 'ok');
});

test('SEARCH crosses rooms and adjusts obstructed corners and center to reachable points', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), d=f.doors[0];
    Object.assign(game.player,{x:-1000,y:-1000});
    const room=d.roomB, origin={x:room%5*300,y:Math.floor(room/5)*300};
    f.furniture=[{bounds:{x:origin.x+24,y:origin.y+24,w:24,h:24}},
      {bounds:{x:origin.x+138,y:origin.y+138,w:24,h:24}}];
    const e={id:'search',...center(d.roomA),roomId:d.roomA,radius:11,hp:50,angle:0,
      aim:0,cooldown:999,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    c.assign({enemyId:e.id,type:'SEARCH',target:{roomId:String(room)}});
    for(let i=0;i<4000 && !['COMPLETED','FAILED'].includes(c.getTask().status);i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'movement';
    }
    const task=c.getTask(), p=task.progress;
    if(task.status!=='COMPLETED' || p.result!=='NOT_DETECTED' || p.visitedPoints.length!==5) return 'completion';
    if(JSON.stringify(p.adjustments.map(a=>a.index))!=='[0,4]') return 'adjustments';
    for(const a of p.adjustments) if(distance(a.from,a.to)>60 ||
      !canStand({x:origin.x+a.to.x,y:origin.y+a.to.y},11,blockers(f))) return 'invalid adjustment';
    return e.roomId===room && d.open ? 'ok' : 'transit';
  })()`), 'ok');
});

test('SEARCH fails incomplete for unreachable points and bounded dynamic blockage without false visits', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'search',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:999,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const order={enemyId:e.id,type:'SEARCH',target:{roomId:'6'}};
    f.furniture=[{bounds:{x:310,y:310,w:100,h:100}}];
    c.assign(order); updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='FAILED' || c.getTask().progress.result!=='INCOMPLETE' ||
      c.getTask().progress.visitedPoints.length) return 'impossible points';
    f.furniture=[]; c.assign(order); updateEnemies(.04,blockers(f));
    f.enemies.push({id:'block',x:336,y:336,radius:11,hp:50});
    for(let i=0;i<1000 && c.getTask().status!=='FAILED';i++) c.tick(.04);
    const failed=c.getTask();
    if(failed.status!=='FAILED' || failed.progress.reason!=='STUCK' ||
      failed.progress.result!=='INCOMPLETE' || failed.progress.visitedPoints.length) return 'dynamic blockage';
    const room=roomAt(e.x,e.y);
    for(let i=0;i<20;i++) {
      const at={x:e.x,y:e.y}; c.tick(.04);
      if(distance(at,e)>43*.04+.00001 || !canStand(e,11,blockers(f)) || roomAt(e.x,e.y)!==room) return 'fallback geometry';
    }
    return c.getBehavior()==='FALLBACK_PATROL' && JSON.stringify(c.getTask())===JSON.stringify(failed) ? 'ok' : 'terminal stability';
  })()`), 'ok');
});

test('PATROL enters graph radius from outside and keeps every patrol step in its allowed rooms', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const graph=BlindSpotRoomGraph.createRoomGraph(f.rooms), centerId=0;
    const allowed=graph.getRoomsWithinRadius(centerId,1);
    const from=f.rooms.reduce((a,r)=>graph.getDistance(centerId,r.id)>graph.getDistance(centerId,a)?r.id:a,0);
    if(allowed.includes(from)) return 'fixture';
    const e={id:'patroller',...center(from),roomId:from,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const order={enemyId:e.id,type:'PATROL',target:{roomId:'0',radius:1}};
    const task=c.assign(order).task; let entered=false, transit=false;
    for(let i=0;i<25000;i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      const t=c.getTask(), p=t.progress;
      if(t.status!=='EXECUTING') return JSON.stringify(t);
      if(JSON.stringify(p.allowedRooms)!==JSON.stringify(allowed)) return 'allowed set';
      if(p.phase==='TRANSIT') transit=true;
      if(p.phase==='PATROLLING') entered=true;
      if(entered && !allowed.includes(roomAt(e.x,e.y))) return 'escaped radius';
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'collision/speed';
      if(i===10 && (c.assign(order).changed || c.getTask().taskId!==task.taskId)) return 'idempotence';
      if(allowed.every(id=>p.visits[id]>=1) && p.completedLegs>=allowed.length*5+5) {
        return entered && transit ? 'ok' : 'missing transit';
      }
    }
    return 'bounded fixture exhausted '+JSON.stringify(c.getTask());
  })()`), 'ok');
});

test('PATROL radius zero uses legal adjusted local points and retains progress through combat', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow();
    f.furniture=[{bounds:{x:325,y:325,w:25,h:25}}];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'patroller',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const order={enemyId:e.id,type:'PATROL',target:{roomId:'6',radius:0}};
    c.assign(order);
    for(let i=0;i<3000 && (c.getTask().progress.completedLegs || 0)<3;i++) updateEnemies(.04,blockers(f));
    const saved=c.getTask();
    if(saved.progress.completedLegs!==3 || !saved.progress.adjustments.length) return 'local progress';
    const old=e.navigation, at={x:e.x,y:e.y};
    Object.assign(game.player,{x:e.x-50,y:e.y}); e.angle=Math.PI;
    updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='INTERRUPTED' || distance(at,e)!==0) return 'combat';
    if(c.assign(order).changed || JSON.stringify(c.getTask().progress)!==JSON.stringify(saved.progress)) return 'lost progress';
    Object.assign(game.player,{x:-1000,y:-1000}); e.alerted=false; e.lostSight=0;
    for(let i=0;i<4000 && c.getTask().progress.completedLegs<10;i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      if(roomAt(e.x,e.y)!==6 || distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'local geometry';
    }
    if(c.getTask().progress.completedLegs<10 || c.getTask().status!=='EXECUTING') return 'not persistent';
    const stale=e.navigation || old;
    c.assign({enemyId:e.id,type:'IDLE',target:null});
    const held={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
    if(stale && stale.tick(.04).reason!=='INVALIDATED') return 'stale route';
    return distance(held,e)===0 && c.getTask().progress.phase==='HOLDING' ? 'ok' : 'replacement';
  })()`), 'ok');
});

test('PATROL fails boundedly for unknown/disconnected range, geometry, topology and living blockers', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'patroller',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const assign=id=>c.assign({enemyId:e.id,type:'PATROL',target:{roomId:String(id),radius:0}});
    assign(99); updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='FAILED' || c.getTask().progress.reason!=='UNREACHABLE') return 'unknown';
    const links=f.rooms.map(r=>r.links); f.rooms.forEach(r=>r.links=[]);
    assign(1); updateEnemies(.04,blockers(f));
    if(c.getTask().progress.reason!=='UNREACHABLE') return 'disconnected';
    f.rooms.forEach((r,i)=>r.links=links[i]);
    f.furniture=[{bounds:{x:20,y:20,w:100,h:100}}];
    assign(0); updateEnemies(.04,blockers(f));
    if(c.getTask().progress.reason!=='UNREACHABLE_PATROL_POINTS') return 'geometry';
    f.furniture=[]; assign(0); updateEnemies(.04,blockers(f));
    f.rooms[0].links=[]; updateEnemies(.04,blockers(f));
    if(c.getTask().progress.reason!=='TOPOLOGY_CHANGED') return 'topology';
    f.rooms[0].links=links[0]; assign(0); updateEnemies(.04,blockers(f));
    const p=c.getTask().progress.points[0];
    f.enemies.push({x:p.x,y:p.y,radius:11,hp:50});
    for(let i=0;i<1500 && c.getTask().status!=='FAILED';i++) c.tick(.04);
    if(c.getTask().status!=='FAILED' || c.getTask().progress.reason!=='STUCK' || e.navigation) return 'blockage';
    const room=roomAt(e.x,e.y), saved=JSON.stringify(c.getTask());
    for(let i=0;i<20;i++) {
      const at={x:e.x,y:e.y}; c.tick(.04);
      if(distance(at,e)>43*.04+.00001 || !canStand(e,11,blockers(f)) || roomAt(e.x,e.y)!==room) return 'fallback geometry';
    }
    return c.getBehavior()==='FALLBACK_PATROL' && JSON.stringify(c.getTask())===saved ? 'ok' : 'terminal stability';
  })()`), 'ok');
});

test('INVESTIGATE copies only a known estimate, crosses rooms, observes boundedly and can be reissued', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const start=doorApproach(d,d.roomA), dest=doorApproach(d,d.roomB), origin=center(d.roomB);
    const e={id:'listener',...start,roomId:d.roomA,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const clue={clueId:'heard',detectedAt:0,estimatedPosition:{roomId:String(d.roomB),
      x:dest.x-origin.x+150,y:dest.y-origin.y+150},privateSource:{x:999,y:888}};
    let lookups=0;
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'},id=>{lookups++;return id==='heard'?clue:null;});
    const order={enemyId:e.id,type:'INVESTIGATE',target:{clueId:'heard'}};
    const first=c.assign(order).task; updateEnemies(.04,blockers(f));
    clue.estimatedPosition.x=150; clue.estimatedPosition.y=150;
    for(let i=0;i<700 && c.getTask().status!=='COMPLETED';i++) {
      const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'geometry';
    }
    const t=c.getTask();
    if(t.status!=='COMPLETED' || distance(e,dest)>4 || t.progress.observed<3 || lookups!==1 || e.navigation) return JSON.stringify(t);
    if(JSON.stringify(t).includes('privateSource') || JSON.stringify(t).includes('999')) return 'source copied';
    const again=c.assign(order).task;
    if(again.taskId===first.taskId) return 'terminal reuse';
    updateEnemies(.04,blockers(f));
    return lookups===2 && c.getTask().status==='EXECUTING' ? 'ok' : 'no new lookup';
  })()`), 'ok');
});

test('INVESTIGATE preserves observation progress across combat, pause and same order; replacement invalidates it', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[]; Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'listener',...center(6),roomId:6,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const clue={clueId:'heard',detectedAt:0,estimatedPosition:{roomId:'6',x:150,y:150}};
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'},()=>clue);
    const order={enemyId:e.id,type:'INVESTIGATE',target:{clueId:'heard'}};
    c.assign(order); for(let i=0;i<25;i++) updateEnemies(.04,blockers(f));
    const saved=c.getTask(), nav=e.navigation;
    pause(); for(let i=0;i<100;i++) c.tick(.04);
    if(JSON.stringify(saved)!==JSON.stringify(c.getTask())) return 'pause'; resume();
    Object.assign(game.player,{x:e.x+40,y:e.y}); e.angle=0; updateEnemies(.04,blockers(f));
    if(c.getTask().status!=='INTERRUPTED' || c.assign(order).changed ||
      JSON.stringify(saved.progress)!==JSON.stringify(c.getTask().progress)) return 'combat';
    Object.assign(game.player,{x:-1000,y:-1000}); e.alerted=false; e.lostSight=0;
    updateEnemies(.04,blockers(f));
    if(c.getTask().progress.observed<=saved.progress.observed) return 'resume';
    c.assign({enemyId:e.id,type:'IDLE',target:null}); updateEnemies(.04,blockers(f));
    if(nav.tick(.04).status!=='ARRIVED' || e.navigation) return 'released arrival';
    c.assign(order); updateEnemies(.04,blockers(f));
    invalidateEnemyRoutes();
    if(c.getTask().status!=='CANCELLED') return 'lifecycle';
    try { c.assign(order); return 'stale assignment'; } catch {}
    return 'ok';
  })()`), 'ok');
});

test('INVESTIGATE rejects absent/expired/bad clues and terminates unreachable, stuck and long navigation', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[]; Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'listener',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e]; let clue=null;
    const c=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'},()=>clue);
    const order={enemyId:e.id,type:'INVESTIGATE',target:{clueId:'heard'}};
    const attempt=()=>{c.assign(order); c.tick(.04);return c.getTask().progress.reason;};
    if(attempt()!=='UNKNOWN_CLUE') return 'missing';
    clue={clueId:'heard',detectedAt:0,estimatedPosition:{roomId:'0',x:210,y:150}};
    game.runTime=15; if(attempt()!=='EXPIRED_CLUE') return 'expired';
    game.runTime=0; clue.estimatedPosition.x=NaN; if(attempt()!=='UNKNOWN_CLUE') return 'invalid';
    clue.estimatedPosition.x=210; f.furniture=[{bounds:{x:195,y:135,w:30,h:30}}];
    if(attempt()!=='UNREACHABLE') return 'geometry';
    f.furniture=[]; c.assign(order); c.tick(.04);
    f.enemies.push({x:210,y:150,radius:11,hp:50});
    for(let i=0;i<500 && c.getTask().status!=='FAILED';i++) c.tick(.04);
    if(c.getTask().progress.reason!=='STUCK') return 'stuck';
    f.enemies=[e]; Object.assign(e,center(0)); e.roomId=0;
    const graph=BlindSpotRoomGraph.createRoomGraph(f.rooms);
    const far=f.rooms.reduce((a,r)=>graph.getDistance(0,r.id)>graph.getDistance(0,a)?r.id:a,0);
    clue.estimatedPosition={roomId:String(far),x:150,y:150};
    c.assign(order);
    for(let i=0;i<501 && c.getTask().status!=='FAILED';i++) c.tick(.04);
    const t=c.getTask();
    return t.status==='FAILED' && t.progress.reason==='TIMED_OUT' && !e.navigation &&
      t.progress.elapsed<=20.041 ? 'ok' : JSON.stringify(t);
  })()`), 'ok');
});

test('local NPC adapter detours with real radius/collision and bounds dynamic blockers', () => {
  const run = boot();
  const result = run(`(() => {
    const e = { x: 45, y: 150, radius: CONFIG.enemyRadius, hp: 50 };
    const f = { rooms: [{ id: 0 }], walls: [], doors: [],
      furniture: [{ bounds: { x: 125, y: 60, w: 50, h: 180 } }], enemies: [e] };
    const target = { x: 255, y: 150 }, nav = localEnemyNavigation(f, 0, e, target);
    let steps = 0, detoured = false;
    while (nav.getResult().status === 'MOVING' && steps++ < 1000) {
      const before = { x: e.x, y: e.y }; nav.tick(.04);
      if (!canStand(e, e.radius, blockers(f)) || e.x < 11 || e.x > 289 || e.y < 11 || e.y > 289) return 'collision';
      if (distance(before, e) > CONFIG.enemySpeed * .04 + .00001) return 'speed';
      if (e.y < 49 || e.y > 251) detoured = true;
    }
    if (nav.getResult().status !== 'ARRIVED' || distance(e, target) > 4 || !detoured) return 'arrival';
    if (localEnemyNavigation(f, 0, e, { x: 150, y: 150 }).getResult().reason !== 'UNREACHABLE') return 'blocked target';
    if (localEnemyNavigation(f, 0, e, { x: 301, y: 150 }).getResult().reason !== 'UNREACHABLE') return 'room bounds';
    // A living actor occupies the endpoint after planning. It must not be
    // ignored by execution or silently counted as arrival.
    f.furniture = []; e.x = 45; e.y = 150;
    const blocked = localEnemyNavigation(f, 0, e, { x: 100, y: 150 });
    f.enemies.push({ x: 100, y: 150, radius: 11, hp: 50 });
    for (let i = 0; i < 400 && blocked.getResult().status === 'MOVING'; i++) blocked.tick(.04);
    return blocked.getResult().reason === 'STUCK' && e.x <= 78.01 ? 'ok' : 'actor collision';
  })()`);
  assert.equal(result, 'ok');
});

test('start, simulation, pause, resume, settlement and fresh restart without backend/audio', () => {
  const run = boot();
  run('startGame()');
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.player.weapon'), 'knife');
  assert.equal(run('game.player.hasPistol'), false);
  assert.equal(run('window.BLIND_SPOT.validate().length'), 0);
  run('frame(1016)');
  assert.equal(run('game.runTime'), .016);
  run('pause(); frame(2016)');
  assert.equal(run('game.runTime'), .016);
  run('resume(); frame(1016)');
  assert.equal(run('game.runTime'), .032);
  run('hurtPlayer(100); frame(3016)');
  assert.equal(run('game.mode'), 'GAME_OVER');
  assert.equal(run('game.runTime'), .032);
  assert.equal(run("$('panel').innerHTML.includes('GAME OVER')"), true);
  run('const priorFloors = game.floors; startGame()');
  assert.equal(run('game.floors !== priorFloors && game.runTime === 0 && game.player.hp === 100'), true);
  run('finish(true)');
  assert.equal(run("game.mode === 'VICTORY' && $('panel').innerHTML.includes('ESCAPED')"), true);
});

test('routed NPC ticks off-player-room, opens only at approach and crosses real doors legally', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f = floorNow(), d = f.doors[0];
    const e = { ...center(d.roomA), id:'routed', roomId:d.roomA, radius:11, hp:50,
      angle:0, aim:0, cooldown:99, flash:0, stepDistance:0 };
    f.enemies = [e]; f.furniture = [];
    Object.assign(game.player, center(24));
    // An occluded player prevents combat from interrupting this route fixture.
    const playerRoom = roomAt(game.player.x, game.player.y);
    const shield = {x:game.player.x-20,y:game.player.y-20,w:40,h:40};
    f.walls.push(shield);
    if (playerRoom === d.roomA || playerRoom === d.roomB) return 'fixture';
    const target = center(d.roomB), nav = routeEnemy(f, e, d.roomB, target);
    for (let i=0; i<2000 && nav.getResult().status === 'MOVING'; i++) {
      const before = {x:e.x,y:e.y}, wasOpen = d.open;
      updateEnemies(.04, blockers(f));
      if (!wasOpen && d.open && distance(e,d)>32.01) return 'remote open';
      if (distance(before,e)>CONFIG.enemySpeed*.04+.00001) return 'speed';
      if (!canStand(e,e.radius,blockers(f))) return 'collision';
    }
    return nav.getResult().status === 'ARRIVED' && distance(e,target)<=4 && e.roomId === d.roomB && d.open ? 'ok' : JSON.stringify(nav.getResult());
  })()`), 'ok');
});

test('actual closed/open door geometry blocks movement and sight', () => {
  const run = boot();
  run(`startGame(); const f = floorNow(), d = f.doors[0];
    const a = doorApproach(d, d.roomA), b = doorApproach(d, d.roomB);
    const actor = { ...a, radius: CONFIG.playerRadius, hp: 100 };`);
  assert.equal(run('lineClear(a, b, blockers(f))'), false);
  run('moveActor(actor, b.x-a.x, b.y-a.y, blockers(f))');
  assert.equal(run('distance(actor, b) > 10'), true);
  run('d.open = true; Object.assign(actor, a); moveActor(actor, b.x-a.x, b.y-a.y, blockers(f))');
  assert.equal(run('lineClear(a, b, blockers(f)) && distance(actor, b) < .001'), true);
});

test('furnished generated floors support multi-door routes in both directions with swept clearance', () => {
  const run = boot();
  assert.equal(run(`(() => {
    for (let seedCase=0; seedCase<3; seedCase++) {
      const f = makeFloor(1); placeFurniture(f);
      game.floors = [f]; game.currentFloor = 1; game.mode = 'PLAYING'; game.player = {x:-1000,y:-1000,radius:10,hp:100,facing:0};
      const graph = BlindSpotRoomGraph.createRoomGraph(f.rooms);
      const goal = f.rooms.reduce((best,r) => graph.getDistance(0,r.id)>graph.getDistance(0,best) ? r.id : best,0);
      if (graph.getDistance(0,goal)<3) return 'fixture too short';
      for (const [from,to] of [[0,goal],[goal,0]]) {
        for (const d of f.doors) d.open = seedCase === 1;
        const e = {...center(from), roomId:from, radius:11, hp:50, angle:Math.PI, stepDistance:0};
        f.enemies = [e]; const nav = routeEnemy(f,e,to);
        for (let i=0; i<12000 && nav.getResult().status === 'MOVING'; i++) {
          const before={x:e.x,y:e.y}; nav.tick(.04);
          if (distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'collision/speed';
          const length=distance(before,e);
          if (length>0 && blockers(f).some(b => rectHit(before,{x:(e.x-before.x)/length,y:(e.y-before.y)/length},
            {x:b.x-11,y:b.y-11,w:b.w+22,h:b.h+22},length)!==null)) return 'sweep';
        }
        if (nav.getResult().status !== 'ARRIVED' || distance(e,center(to))>4) return JSON.stringify({seedCase,from,to,...nav.getResult()});
      }
    }
    return 'ok';
  })()`), 'ok');
});

test('route failures are bounded for absent links/doors, blocked targets and dynamic portal occupants', () => {
  const run = boot();
  assert.equal(run(`(() => {
    const f=makeFloor(1); game.floors=[f]; game.currentFloor=1; game.mode='PLAYING'; game.player={x:-1000,y:-1000,radius:10,hp:100,facing:0};
    const d=f.doors[0], e={...center(d.roomA),roomId:d.roomA,radius:11,hp:50,angle:0,stepDistance:0};
    f.enemies=[e];
    const check = (nav,reason) => {
      for(let i=0;i<2000 && nav.getResult().status==='MOVING';i++) nav.tick(.04);
      return nav.getResult().status==='FAILED' && nav.getResult().reason===reason;
    };
    const links=f.rooms.map(r=>r.links); for(const r of f.rooms) r.links=[];
    if(!check(routeEnemy(f,e,d.roomB),'UNREACHABLE')) return 'disconnected';
    f.rooms.forEach((r,i)=>r.links=links[i]);
    f.doors=f.doors.filter(o=>o!==d);
    if(!check(routeEnemy(f,e,d.roomB),'UNREACHABLE')) return 'missing portal';
    f.doors.push(d);
    const target={...center(d.roomA)}; target.x+=60;
    f.furniture.push({bounds:{x:target.x-20,y:target.y-20,w:40,h:40}});
    if(!check(routeEnemy(f,e,d.roomA,target),'UNREACHABLE')) return 'blocked destination';
    f.furniture=[]; Object.assign(e,doorApproach(d,d.roomA));
    const nav=routeEnemy(f,e,d.roomB); nav.tick(.04);
    if(nav.getResult().phase!=='CROSS') return 'not crossing';
    f.enemies.push({...doorApproach(d,d.roomB),radius:11,hp:50});
    if(!check(nav,'STUCK') || !canStand(e,11,blockers(f),f.enemies,e)) return 'dynamic collision';
    const before={x:e.x,y:e.y}; nav.tick(.04);
    return distance(before,e)===0 ? 'ok' : 'terminal motion';
  })()`), 'ok');
});

test('routes freeze on pause, yield to local combat and invalidate on topology, replacement and death', () => {
  const run = boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
    const e={...center(d.roomA),roomId:d.roomA,radius:11,hp:50,angle:0,aim:0,cooldown:99,flash:0,stepDistance:0};
    f.enemies=[e]; let nav=routeEnemy(f,e,d.roomB);
    pause(); const before={x:e.x,y:e.y}; for(let i=0;i<100;i++) nav.tick(.04);
    if(distance(before,e)!==0 || nav.getResult().status!=='MOVING') return 'pause';
    resume(); Object.assign(game.player,{x:e.x+40,y:e.y});
    updateEnemies(.04,blockers(f)); if(distance(before,e)!==0 || e.state!=='aim') return 'combat';
    const old=nav; nav=routeEnemy(f,e,d.roomA);
    if(old.tick(.04).reason!=='INVALIDATED' || distance(before,e)!==0) return 'replacement';
    f.rooms[d.roomA].links=[];
    if(nav.tick(.04).reason!=='TOPOLOGY_CHANGED') return 'topology';
    nav=routeEnemy(f,e,d.roomA); e.hp=0;
    return nav.tick(.04).reason==='INVALIDATED' && distance(before,e)===0 ? 'ok' : 'death';
  })()`), 'ok');
});

test('actual stairs including revisit, menu, end and restart invalidate saved route references', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const top=floorNow(), d=top.doors[0];
    const e={...center(d.roomA),roomId:d.roomA,radius:11,hp:50,angle:0,stepDistance:0};
    top.enemies=[e]; const nav=routeEnemy(top,e,d.roomB), before={x:e.x,y:e.y};
    const down=top.stairs.find(s=>s.toFloor===2); Object.assign(game.player,down); interact();
    if(game.currentFloor!==2) return 'stairs fixture';
    const up=floorNow().stairs.find(s=>s.id===down.id); Object.assign(game.player,up); interact();
    if(floorNow()!==top || nav.tick(.04).reason!=='INVALIDATED' || distance(before,e)!==0) return 'revisit';
    let next=routeEnemy(top,e,d.roomB); menu(); resume();
    if(next.tick(.04).reason!=='INVALIDATED') return 'menu';
    next=routeEnemy(top,e,d.roomB); finish(true); resume();
    if(next.tick(.04).reason!=='INVALIDATED') return 'end';
    next=routeEnemy(top,e,d.roomB); startGame();
    return next.tick(.04).reason==='INVALIDATED' && distance(before,e)===0 ? 'ok' : 'restart';
  })()`), 'ok');
});

test('replacement inside a doorway and reset recovery never snap or abandon a valid target', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={...doorApproach(d,d.roomA),roomId:d.roomA,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const first=routeEnemy(f,e,d.roomB);
    for(let i=0;i<100;i++) {
      first.tick(.04);
      if(distance(e,d)<5) break;
    }
    if(distance(e,d)>=5) return 'doorway fixture';
    const next=routeEnemy(f,e,d.roomA);
    if(first.tick(.04).reason!=='INVALIDATED') return 'stale replacement';
    for(let i=0;i<1000 && next.getResult().status==='MOVING';i++) {
      const before={x:e.x,y:e.y}; next.tick(.04);
      if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) return 'replacement collision';
    }
    if(next.getResult().status!=='ARRIVED') return JSON.stringify(next.getResult());
    Object.assign(e,{x:d.x,y:d.y}); e.roomId=roomAt(e.x,e.y);
    routeEnemy(f,e,d.roomB); invalidateEnemyRoutes();
    const before={x:e.x,y:e.y}; updateEnemies(.04,blockers(f));
    if(distance(before,e)>43*.04+.00001) return 'reset snap';
    return e.navigation && e.navigation.getResult().status==='MOVING' ? 'ok' : 'no recovery';
  })()`), 'ok');
});

test('authorized LKP pursuit crosses rooms, ignores hidden motion and resumes the effective task', () => {
  function scenario(hidden) {
    const run=boot();
    return run(`(() => {
      startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
      const e={id:'lkp',...doorApproach(d,d.roomA),roomId:d.roomA,radius:11,hp:50,
        angle:0,aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
      Object.assign(game.player,{x:${hidden},y:-1000});
      const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
      exec.assign({enemyId:e.id,type:'IDLE',target:null}); updateEnemies(.04,blockers(f));
      const saved=exec.getTask(), point=doorApproach(d,d.roomB), c=center(d.roomB);
      const observation={position:{roomId:String(d.roomB),x:point.x-c.x+150,y:point.y-c.y+150},observedAt:0,hidden:'discard'};
      if(!exec.observeVisual(observation) || !exec.observeVisual(null)) throw Error('observation');
      observation.position.x=0;
      const frozen=exec.getReaction(); frozen.reaction.lastKnown.position.x=0;
      const trace=[];
      for(let i=0;i<700 && exec.getReaction().reaction.phase!=='DONE';i++) {
        const before={x:e.x,y:e.y}; game.runTime+=.04; updateEnemies(.04,blockers(f));
        if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) throw Error('illegal movement');
        trace.push([e.x,e.y,exec.getBehavior()]);
        if(exec.getTask().status!=='INTERRUPTED') throw Error('task not saved');
      }
      const state=exec.getReaction();
      if(state.reaction.result!=='COMPLETED' || state.reaction.searched<4 ||
          distance(e,point)>4 || roomAt(e.x,e.y)!==d.roomB || state.visible ||
          state.lastObservation.observedAt!==0 || 'hidden' in state.lastObservation) throw Error('result');
      const done=JSON.stringify(state); updateEnemies(.04,blockers(f));
      if(exec.getBehavior()!=='ASSIGNED_TASK' || exec.getTask().taskId!==saved.taskId ||
          exec.getTask().status!=='EXECUTING' || JSON.stringify(exec.getReaction())!==done ||
          exec.observeVisual(null)) throw Error('resume or repeated loss');
      return JSON.stringify(trace);
    })()`);
  }
  assert.equal(scenario(-1000),scenario(-2000));
});

test('LKP reactions bound unreachable, stuck and long pursuit without refreshing hidden targets', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'bounded-lkp',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const observe = (roomId,x,y) => {
      game.runTime+=1;
      return exec.observeVisual({position:{roomId:String(roomId),x,y},observedAt:game.runTime*1000}) && exec.observeVisual(null);
    };
    f.furniture=[{bounds:{x:220,y:130,w:40,h:40}}];
    if(!observe(0,240,150)) return 'setup';
    exec.tick(.04);
    if(exec.getReaction().reaction.result!=='UNREACHABLE') return 'unreachable';
    f.furniture=[]; f.enemies.push({x:240,y:150,radius:11,hp:50});
    observe(0,240,150);
    for(let i=0;i<500 && exec.getReaction().reaction.phase!=='DONE';i++) exec.tick(.04);
    if(exec.getReaction().reaction.reason!=='STUCK') return JSON.stringify(exec.getReaction());
    f.enemies=[e]; Object.assign(e,center(0)); e.roomId=0;
    const graph=BlindSpotRoomGraph.createRoomGraph(f.rooms);
    const far=f.rooms.slice().sort((a,b)=>graph.getDistance(0,b.id)-graph.getDistance(0,a.id))[0].id;
    observe(far,150,150);
    for(let i=0;i<510 && exec.getReaction().reaction.phase!=='DONE';i++) exec.tick(.04);
    const result=exec.getReaction().reaction;
    if(result.result!=='TIMED_OUT' || result.elapsed<20 || result.elapsed>20.05) return JSON.stringify(result);
    const stable=JSON.stringify(exec.getReaction());
    exec.assign({enemyId:e.id,type:'IDLE',target:null}); exec.tick(.04);
    return JSON.stringify(exec.getReaction())===stable && exec.getBehavior()==='ASSIGNED_TASK' ? 'ok' : 'terminal';
  })()`),'ok');
});

test('LKP reacquisition, observation validation, pause and disposal preserve scope and task progress', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    Object.assign(game.player,{x:-1000,y:-1000});
    const e={id:'reacquire',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    exec.assign({enemyId:e.id,type:'SEARCH',target:{roomId:'0'}});
    for(let i=0;i<2500 && exec.getTask().progress.visitedPoints?.length!==3;i++) exec.tick(.04);
    if(exec.getTask().progress.visitedPoints.length!==3) return 'search fixture';
    const saved=exec.getTask();
    const obs={position:{roomId:'0',x:e.x,y:e.y},observedAt:0};
    if(exec.observeVisual(null) || !exec.observeVisual(obs) || !exec.observeVisual(null)) return 'initial sight';
    exec.tick(.04); exec.tick(.04);
    if(exec.getBehavior()!=='LOCAL_SEARCH') return 'local search';
    const before=JSON.stringify(exec.getReaction());
    for(const bad of [{...obs,observedAt:-1},{...obs,observedAt:1000},
      {...obs,position:{roomId:'99',x:1,y:1}},{...obs,position:{roomId:'0',x:NaN,y:1}},obs]) {
      if(exec.observeVisual(bad)) return 'bad observation accepted';
    }
    if(JSON.stringify(exec.getReaction())!==before) return 'invalid mutation';
    pause(); exec.tick(.04);
    if(exec.observeVisual(null) || JSON.stringify(exec.getReaction())!==before) return 'pause';
    resume(); const same=exec.assign(saved.order);
    if(same.changed || JSON.stringify(exec.getTask().progress)!==JSON.stringify(saved.progress)) return 'same';
    game.runTime=1; obs.observedAt=1000;
    if(!exec.observeVisual(obs) || exec.getReaction().reaction!==null) return 'reacquire';
    exec.tick(.04);
    if(exec.getBehavior()!=='COMBAT' || exec.getTask().status!=='INTERRUPTED') return 'priority';
    exec.observeVisual(null);
    for(let i=0;i<110;i++) exec.tick(.04);
    if(exec.getTask().progress.visitedPoints.length!==3 || exec.getTask().taskId!==saved.taskId) return 'progress';
    exec.tick(.04);
    if(exec.getTask().status!=='EXECUTING') return 'resume';
    e.hp=0; updateEnemies(.04,blockers(f));
    if(exec.getReaction()!==null || exec.observeVisual(obs) || exec.tick(.04)!==false) return 'death';
    e.hp=50; const next=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'2'});
    next.observeVisual(obs); next.observeVisual(null); invalidateEnemyRoutes();
    return next.getReaction()===null && !next.observeVisual(obs) ? 'ok' : 'lifecycle';
  })()`),'ok');
});

test('sound reaction follows a copied cross-room estimate independently of hidden player motion', () => {
  function scenario(hidden) {
    const run=boot();
    return run(`(() => {
      startGame(); const f=floorNow(), d=f.doors[0]; f.furniture=[];
      const e={id:'heard',...doorApproach(d,d.roomA),roomId:d.roomA,radius:11,hp:50,
        angle:0,aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
      Object.assign(game.player,{x:${hidden},y:-1000});
      const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
      exec.assign({enemyId:e.id,type:'IDLE',target:null}); exec.tick(.04);
      const saved=exec.getTask(), point=doorApproach(d,d.roomB), c=center(d.roomB);
      const clue={clueId:'heard-1',soundType:'SPRINT',detectedAt:0,
        estimatedPosition:{roomId:String(d.roomB),x:point.x-c.x+150,y:point.y-c.y+150},
        source:{x:999,y:999},uncertaintyRadius:999};
      if(!exec.observeSound(clue)) throw Error('sound rejected');
      clue.estimatedPosition.x=0;
      const copy=exec.getReaction(); copy.sound.estimatedPosition.x=0;
      const trace=[];
      for(let i=0;i<700 && exec.getReaction().sound.phase!=='DONE';i++) {
        const before={x:e.x,y:e.y}; game.runTime+=.04; updateEnemies(.04,blockers(f));
        if(distance(before,e)>43*.04+.00001 || !canStand(e,11,blockers(f))) throw Error('illegal movement');
        if(exec.getTask().status!=='INTERRUPTED') throw Error('task not interrupted');
        trace.push([e.x,e.y,exec.getBehavior()]);
      }
      const state=exec.getReaction(), sound=state.sound;
      if(sound.result!=='COMPLETED' || sound.observed<3 || distance(e,point)>4 ||
          roomAt(e.x,e.y)!==d.roomB || state.visible || state.lastObservation ||
          'source' in sound || 'uncertaintyRadius' in sound) throw Error(JSON.stringify(sound));
      const done=JSON.stringify(state); updateEnemies(.04,blockers(f));
      if(exec.getTask().taskId!==saved.taskId || exec.getTask().status!=='EXECUTING' ||
          exec.getBehavior()!=='ASSIGNED_TASK' || JSON.stringify(exec.getReaction())!==done) throw Error('resume');
      if(exec.observeSound({...clue,estimatedPosition:sound.estimatedPosition})) throw Error('repeated clue');
      return JSON.stringify(trace);
    })()`);
  }
  assert.equal(scenario(-1000),scenario(-2000));
});

test('sound reaction preserves priority, pause, same task, replacement and reacquisition', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'sound-priority',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    Object.assign(game.player,{x:-1000,y:-1000});
    let eligibility={};
    const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'},()=>null,()=>eligibility);
    const idle={enemyId:e.id,type:'IDLE',target:null}; exec.assign(idle); exec.tick(.04);
    const clue={clueId:'near',soundType:'DASH',detectedAt:0,estimatedPosition:{roomId:'0',x:150,y:150}};
    eligibility={pursue:true}; if(exec.observeSound(clue)) return 'injected pursuit'; eligibility={};
    if(!exec.observeSound(clue)) return 'setup'; exec.tick(.04);
    const before=JSON.stringify(exec.getReaction()), saved=exec.getTask();
    if(exec.assign(idle).changed || JSON.stringify(exec.getReaction())!==before) return 'same task';
    pause(); exec.tick(.04);
    if(exec.observeSound({...clue,clueId:'paused'}) || JSON.stringify(exec.getReaction())!==before) return 'pause';
    resume();
    const observation={position:{roomId:'0',x:150,y:150},observedAt:0};
    exec.observeVisual(observation); exec.tick(.04);
    if(exec.getBehavior()!=='COMBAT' || exec.getReaction().sound.result!=='INTERRUPTED' ||
        exec.observeSound({...clue,clueId:'combat'})) return 'combat';
    exec.observeVisual(null); exec.tick(.04); exec.tick(.04);
    if(exec.getBehavior()!=='LOCAL_SEARCH' || exec.observeSound({...clue,clueId:'local'})) return 'local search';
    for(let i=0;i<110;i++) exec.tick(.04);
    if(exec.getTask().taskId!==saved.taskId || !exec.observeSound({...clue,clueId:'new'})) return 'resume';
    const replacement=exec.assign({enemyId:e.id,type:'GUARD',target:{roomId:'0',x:150,y:150}});
    if(!replacement.changed || exec.getReaction().sound.reason!=='NEW_TASK') return 'replacement';
    exec.tick(.04);
    return exec.getBehavior()==='ASSIGNED_TASK' && exec.getTask().order.type==='GUARD' ? 'ok' : 'new task';
  })()`),'ok');
});

test('sound reaction rejects invalid estimates and bounds unreachable, stuck, timeout and disposal', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'sound-bounds',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
    Object.assign(game.player,{x:-1000,y:-1000});
    const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    const clue={clueId:'valid',soundType:'GUNFIRE',detectedAt:0,estimatedPosition:{roomId:'0',x:240,y:150}};
    const initial=JSON.stringify(exec.getReaction());
    for(const bad of [null,{...clue,clueId:''},{...clue,soundType:'WALK'},
      {...clue,detectedAt:1},{...clue,detectedAt:-1},{...clue,expired:true},
      {...clue,estimatedPosition:{roomId:'99',x:1,y:1}},
      {...clue,estimatedPosition:{roomId:'0',x:NaN,y:1}},
      {...clue,estimatedPosition:{roomId:'0',x:300,y:1}}]) {
      if(exec.observeSound(bad) || JSON.stringify(exec.getReaction())!==initial) return 'invalid mutation';
    }
    game.runTime=15; if(exec.observeSound(clue)) return 'expiry'; game.runTime=0;
    f.furniture=[{bounds:{x:220,y:130,w:40,h:40}}];
    if(!exec.observeSound(clue)) return 'blocked setup'; exec.tick(.04);
    if(exec.getReaction().sound.result!=='UNREACHABLE') return 'unreachable';
    f.furniture=[]; f.enemies.push({x:240,y:150,radius:11,hp:50});
    exec.observeSound({...clue,clueId:'stuck'});
    for(let i=0;i<500 && exec.getReaction().sound.phase!=='DONE';i++) exec.tick(.04);
    if(exec.getReaction().sound.reason!=='STUCK') return JSON.stringify(exec.getReaction());
    f.enemies=[e]; Object.assign(e,center(0)); e.roomId=0;
    const graph=BlindSpotRoomGraph.createRoomGraph(f.rooms);
    const far=f.rooms.slice().sort((a,b)=>graph.getDistance(0,b.id)-graph.getDistance(0,a.id))[0].id;
    exec.observeSound({...clue,clueId:'far',estimatedPosition:{roomId:String(far),x:150,y:150}});
    for(let i=0;i<510 && exec.getReaction().sound.phase!=='DONE';i++) exec.tick(.04);
    const result=exec.getReaction().sound;
    if(result.result!=='TIMED_OUT' || result.elapsed<20 || result.elapsed>20.05) return JSON.stringify(result);
    exec.tick(.04); exec.observeSound({...clue,clueId:'dead'});
    const old=e.navigation; e.hp=0; updateEnemies(.04,blockers(f));
    if(exec.getReaction()!==null || exec.observeSound(clue) || exec.tick(.04)!==false || e.navigation) return 'death';
    const before={x:e.x,y:e.y}; if(old) old.tick(.04);
    if(distance(before,e)!==0) return 'stale route';
    e.hp=50; const next=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'2'});
    next.observeSound(clue); invalidateEnemyRoutes();
    return next.getReaction()===null && !next.observeSound(clue) ? 'ok' : 'lifecycle';
  })()`),'ok');
});

test('changed orders end each autonomous reaction while identical and invalid orders preserve it', () => {
  const run=boot();
  assert.equal(run(`(() => {
    for(const phase of ['PURSUE','LOCAL_SEARCH','SOUND_INVESTIGATION']) {
      startGame(); const f=floorNow(); f.furniture=[];
      const e={id:'replace-reaction',...center(0),roomId:0,radius:11,hp:50,angle:0,
        aim:0,cooldown:99,flash:0,stepDistance:0}; f.enemies=[e];
      Object.assign(game.player,{x:-1000,y:-1000});
      const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:phase});
      const idle={enemyId:e.id,type:'IDLE',target:null}; exec.assign(idle); exec.tick(.04);
      if(phase==='SOUND_INVESTIGATION') {
        exec.observeSound({clueId:'replace',soundType:'DASH',detectedAt:0,
          estimatedPosition:{roomId:'0',x:240,y:150}});
      } else {
        exec.observeVisual({position:{roomId:'0',x:phase==='PURSUE'?240:150,y:150},observedAt:0});
        exec.observeVisual(null);
      }
      exec.tick(.04); exec.tick(.04);
      if(exec.getBehavior()!==phase) return 'phase '+phase;
      const saved=exec.getTask(), state=JSON.stringify(exec.getReaction()), oldRoute=e.navigation;
      if(exec.assign(idle).changed || JSON.stringify(exec.getReaction())!==state ||
          exec.getTask().taskId!==saved.taskId) return 'same '+phase;
      let threw=false; try { exec.assign({enemyId:e.id,type:'GUARD',target:{roomId:'0',x:NaN,y:150}}); }
      catch { threw=true; }
      if(!threw || JSON.stringify(exec.getReaction())!==state || e.navigation!==oldRoute) return 'invalid '+phase;
      const latest=exec.assign({enemyId:e.id,type:'GUARD',target:{roomId:'0',x:e.x,y:e.y}});
      const outcome=phase==='SOUND_INVESTIGATION'?exec.getReaction().sound:exec.getReaction().reaction;
      if(!latest.changed || latest.task.taskId===saved.taskId || outcome.phase!=='DONE' ||
          outcome.result!=='INTERRUPTED' || outcome.reason!=='NEW_TASK') return 'changed '+phase;
      const before={x:e.x,y:e.y}; if(oldRoute) oldRoute.tick(.04);
      if(distance(before,e)!==0 || e.navigation) return 'stale navigation '+phase;
      const done=JSON.stringify(exec.getReaction());
      for(let i=0;i<130;i++) exec.tick(.04);
      if(exec.getBehavior()!=='ASSIGNED_TASK' || exec.getTask().taskId!==latest.task.taskId ||
          exec.getTask().status!=='EXECUTING' || distance(before,e)!==0 ||
          JSON.stringify(exec.getReaction())!==done) return 'old reaction resumed '+phase;
      exec.cancel(); exec.tick(.04);
      if(exec.getBehavior()!=='FALLBACK_PATROL' || exec.getTask().status!=='CANCELLED') return 'fallback '+phase;
      const activate = controller => {
        game.runTime+=1;
        if(phase==='SOUND_INVESTIGATION') {
          if(!controller.observeSound({clueId:'death-sound',soundType:'DASH',detectedAt:game.runTime*1000,
              estimatedPosition:{roomId:'0',x:240,y:150}})) return false;
        } else {
          if(!controller.observeVisual({position:{roomId:'0',x:phase==='PURSUE'?240:e.x,y:e.y},
              observedAt:game.runTime*1000}) || !controller.observeVisual(null)) return false;
        }
        controller.tick(.04); controller.tick(.04);
        return controller.getBehavior()===phase;
      };
      if(!activate(exec)) return 'death setup '+phase;
      const deathRoute=e.navigation; e.hp=0; updateEnemies(.04,blockers(f));
      const deathPosition={x:e.x,y:e.y}; if(deathRoute) deathRoute.tick(.04);
      if(exec.getReaction()!==null || exec.tick(.04)!==false || e.navigation || distance(e,deathPosition)!==0) return 'death '+phase;
      e.hp=50; const next=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:phase+'-new'});
      if(!activate(next)) return 'scope setup '+phase;
      const stale=e.navigation; invalidateEnemyRoutes();
      const scopePosition={x:e.x,y:e.y}; if(stale) stale.tick(.04);
      if(next.getReaction()!==null || next.tick(.04)!==false || e.navigation || distance(e,scopePosition)!==0) return 'scope '+phase;
    }
    return 'ok';
  })()`),'ok');
});

test('sound interruption retains three SEARCH visits and combat resumes only the latest task', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'resume-reaction',...center(0),roomId:0,radius:11,hp:50,angle:0,
      aim:0,cooldown:0,flash:0,stepDistance:0}; f.enemies=[e];
    Object.assign(game.player,{x:-1000,y:-1000});
    const exec=enableEnemyTasks(f,e,{sessionId:'fixture',floorEpoch:'1'});
    exec.assign({enemyId:e.id,type:'SEARCH',target:{roomId:'0'}});
    for(let i=0;i<2500 && exec.getTask().progress.visitedPoints?.length!==3;i++) exec.tick(.04);
    const saved=exec.getTask(); if(saved.progress.visitedPoints.length!==3) return 'search fixture';
    if(!exec.observeSound({clueId:'search-sound',soundType:'SPRINT',detectedAt:0,
        estimatedPosition:{roomId:'0',x:e.x,y:e.y}})) return 'sound setup';
    for(let i=0;i<25;i++) exec.tick(.04);
    if(exec.assign(saved.order).changed || JSON.stringify(exec.getTask().progress)!==JSON.stringify(saved.progress)) return 'retained';
    for(let i=0;i<100 && exec.getReaction().sound.phase!=='DONE';i++) exec.tick(.04);
    exec.tick(.04);
    if(exec.getReaction().sound.result!=='COMPLETED' || exec.getTask().taskId!==saved.taskId ||
        exec.getTask().status!=='EXECUTING' || exec.getTask().progress.visitedPoints.length!==3) return 'search resume';
    // Use actual local combat, including firing, while replacing the saved task.
    Object.assign(e,center(0)); e.angle=0;
    Object.assign(game.player,{x:210,y:150,hp:100});
    exec.observeVisual({position:{roomId:'0',x:210,y:150},observedAt:0});
    updateEnemies(.04,blockers(f));
    const first=exec.assign({enemyId:e.id,type:'GUARD',target:{roomId:'0',x:150,y:150}});
    const latest=exec.assign({enemyId:e.id,type:'IDLE',target:null});
    if(exec.getBehavior()!=='COMBAT' || !first.changed || !latest.changed) return 'combat replaced';
    let fired=false;
    for(let i=0;i<45;i++) { updateEnemies(.04,blockers(f)); if(game.effects.some(effect=>effect.enemy)) fired=true; }
    if(!fired || exec.getBehavior()!=='COMBAT' || exec.getTask().status!=='INTERRUPTED') return 'combat stopped';
    Object.assign(game.player,{x:-1000,y:-1000}); e.alerted=false; e.lostSight=0;
    exec.observeVisual(null);
    for(let i=0;i<400 && exec.getReaction().reaction.phase!=='DONE';i++) exec.tick(.04);
    exec.tick(.04);
    if(exec.getTask().taskId!==latest.task.taskId || exec.getTask().order.type!=='IDLE' ||
        exec.getTask().status!=='EXECUTING' || exec.getBehavior()!=='ASSIGNED_TASK') return 'latest resume';
    e.hp=0; updateEnemies(.04,blockers(f));
    let rejected=false; try {exec.assign(saved.order);} catch {rejected=true;}
    return rejected && exec.getReaction()===null && !e.navigation ? 'ok' : 'death';
  })()`),'ok');
});

test('order dispatcher partially applies fresh orders and preserves absent, invalid and duplicate tasks', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[]; Object.assign(game.player,center(24));
    const scope={sessionId:'dispatch',floorEpoch:'1'};
    f.enemies=Array.from({length:4},(_,i)=>({id:'d'+i,...center(i),roomId:i,radius:11,hp:50,angle:0,state:'patrol'}));
    const ex=f.enemies.map(e=>enableEnemyTasks(f,e,scope));
    const idle=i=>({enemyId:'d'+i,type:'IDLE',target:null});
    ex.forEach((e,i)=>e.assign(idle(i)));
    const before=ex.map(e=>JSON.stringify(e.getTask()));
    const dispatch=createFloorOrderDispatcher(f,scope);
    const result=dispatch.dispatch({tacticalIntent:'partial',orders:[
      {enemyId:'d0',type:'SEARCH',target:{roomId:'0'}},
      {enemyId:'d1',type:'MOVE',target:{roomId:'1',position:{x:0,y:0}}},
      idle(2), {...idle(2),type:'INVALID'}]});
    if(result.outcomes.map(o=>o.status).join(',')!=='APPLIED,REJECTED,REJECTED,REJECTED') return 'statuses';
    if(result.outcomes[1].code!=='INVALID_TARGET' || result.outcomes[2].code!=='DUPLICATE_ENEMY') return 'reasons';
    if(ex.slice(1).some((e,i)=>JSON.stringify(e.getTask())!==before[i+1])) return 'preservation';
    if(dispatch.getTacticalIntent()!=='partial') return 'intent';
    const saved=JSON.stringify(ex.map(e=>e.getTask()));
    if(dispatch.dispatch({tacticalIntent:'empty',orders:[]}).outcomes.length) return 'empty';
    if(dispatch.dispatch('{bad').ok || dispatch.getTacticalIntent()!=='empty') return 'malformed';
    if(JSON.stringify(ex.map(e=>e.getTask()))!==saved) return 'empty mutation';
    f.enemies[1].hp=0;
    if(dispatch.dispatch({tacticalIntent:'live',orders:[idle(1)]}).outcomes[0].code!=='DEAD_ENEMY') return 'death';
    const retained=JSON.stringify(ex[0].getTask());
    invalidateEnemyRoutes();
    if(dispatch.dispatch({tacticalIntent:'stale',orders:[idle(0)]}).code!=='STALE_SCOPE' ||
        dispatch.getTacticalIntent()!=='live') return 'scope';
    return retained ? 'ok' : 'missing task';
  })()`),'ok');
});

test('order dispatcher keeps SEARCH and PATROL progress and maintains actual combat on replacement', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const scope={sessionId:'dispatch',floorEpoch:'1'};
    const e={id:'d',...center(0),roomId:0,radius:11,hp:50,angle:0,state:'patrol',aim:0,cooldown:0,flash:0}; f.enemies=[e];
    Object.assign(game.player,center(24));
    const ex=enableEnemyTasks(f,e,scope), dispatch=createFloorOrderDispatcher(f,scope);
    const send=order=>dispatch.dispatch({tacticalIntent:'test',orders:[order]});
    const search={enemyId:e.id,type:'SEARCH',target:{roomId:'0'}};
    send(search);
    for(let i=0;i<2500 && ex.getTask().progress.visitedPoints?.length!==3;i++) ex.tick(.04);
    const saved=JSON.stringify(ex.getTask());
    if(ex.getTask().progress.visitedPoints.length!==3 || send(search).outcomes[0].status!=='UNCHANGED' ||
        JSON.stringify(ex.getTask())!==saved) return 'search reset';
    const patrol={enemyId:e.id,type:'PATROL',target:{roomId:'0',radius:0}};
    send(patrol); for(let i=0;i<30;i++) ex.tick(.04);
    const patrolSaved=JSON.stringify(ex.getTask());
    if(send(patrol).outcomes[0].status!=='UNCHANGED' || JSON.stringify(ex.getTask())!==patrolSaved) return 'patrol reset';
    Object.assign(e,center(0)); e.angle=0;
    Object.assign(game.player,{x:210,y:150,hp:100});
    ex.observeVisual({position:{roomId:'0',x:210,y:150},observedAt:0});
    const idle={enemyId:e.id,type:'IDLE',target:null};
    if(send(idle).outcomes[0].status!=='APPLIED' || ex.getBehavior()!=='COMBAT') return 'combat replaced';
    let fired=false;
    for(let i=0;i<45;i++) {updateEnemies(.04,blockers(f)); if(game.effects.some(effect=>effect.enemy)) fired=true;}
    if(!fired || ex.getBehavior()!=='COMBAT' || ex.getTask().order.type!=='IDLE') return 'combat stopped';
    // A terminal assignment is a new assignment when issued again.
    Object.assign(game.player,center(24)); e.alerted=false; e.lostSight=0;
    ex.observeVisual(null);
    const move={enemyId:e.id,type:'MOVE',target:{roomId:'0'}};
    send(move); for(let i=0;i<100;i++) ex.tick(.04);
    const terminal=ex.getTask();
    if(terminal.status!=='COMPLETED' || send(move).outcomes[0].status!=='APPLIED' || ex.getTask().taskId===terminal.taskId) return 'terminal';
    return 'ok';
  })()`),'ok');
});

test('order dispatcher rejects unavailable and mismatched executors without resetting them', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'d',...center(0),roomId:0,radius:11,hp:50,angle:0}; f.enemies=[e];
    const scope={sessionId:'s',floorEpoch:'f'}, d=createFloorOrderDispatcher(f,scope);
    const input={tacticalIntent:'valid',orders:[{enemyId:e.id,type:'IDLE',target:null}]};
    if(d.dispatch(input).outcomes[0].code!=='UNAVAILABLE_EXECUTOR') return 'missing';
    const ex=enableEnemyTasks(f,e,{...scope,floorEpoch:'other'});
    ex.assign(input.orders[0]); const before=JSON.stringify(ex.getTask());
    if(d.dispatch(input).outcomes[0].code!=='UNAVAILABLE_EXECUTOR' || JSON.stringify(ex.getTask())!==before) return 'mismatch';
    d.dispose();
    return d.getTacticalIntent()===null && d.dispatch(input).code==='STALE_SCOPE' ? 'ok' : 'disposed';
  })()`),'ok');
});

test('normal sight obeys cone/range/occlusion; existing alert exception is explicit', () => {
  const run = boot();
  run('const observer = {x: 100, y: 100, angle: 0};');
  assert.equal(run('inEnemyVision(observer, {x:200,y:100}, [])'), true);
  assert.equal(run('inEnemyVision(observer, {x:0,y:100}, [])'), false);
  assert.equal(run('inEnemyVision(observer, {x:401,y:100}, [])'), false);
  assert.equal(run('inEnemyVision(observer, {x:200,y:100}, [{x:140,y:80,w:12,h:40}])'), false);
  run(`startGame(); const guard = {id:'fixture', roomId:0, x:100, y:100,
    angle:0, hp:50, radius:11, aim:0, cooldown:99, flash:0, alerted:true};
    floorNow().enemies = [guard]; Object.assign(game.player, {x:500,y:100});
    updateEnemies(.016, []);`);
  assert.equal(run('guard.lastSeen.x'), 500, 'alerted line-of-sight bypasses normal range in existing combat');
});

test('stair interactions retain floor objects and state in both directions, exit wins', () => {
  const run = boot();
  // Fixture relocation only: verifies actual interaction/lifecycle, not a walked route.
  run(`startGame(); const top = floorNow(), down = top.stairs.find(s => s.toFloor === 2);
    top.doors[0].open = true; Object.assign(game.player, {x:down.x,y:down.y});`);
  assert.equal(run("interactionCandidates()[0].type"), 'stairs');
  run('interact()');
  assert.equal(run('game.currentFloor'), 2);
  run(`const up = floorNow().stairs.find(s => s.id === down.id);
    Object.assign(game.player, {x:up.x,y:up.y}); interact();`);
  assert.equal(run('floorNow() === top && top.doors[0].open'), true);
  run(`game.currentFloor = 1; Object.assign(game.player, floorNow().exit); interact();`);
  assert.equal(run('game.mode'), 'VICTORY');
});

test('reload/heal finish only at duration, sprint/dash cancel without resource charge', () => {
  const run = boot();
  run(`startGame(); Object.assign(game.player, {hasPistol:true, weapon:'pistol', mag:0, reserveAmmo:8});
    beginAction('reload'); updateAction(1.49);`);
  assert.equal(run('game.player.mag'), 0);
  run('updateAction(.02)');
  assert.equal(run('game.player.mag === 6 && game.player.reserveAmmo === 2'), true);
  run("Object.assign(game.player, {hp:50, medkits:1}); beginAction('heal'); updateAction(1.99)");
  assert.equal(run('game.player.hp === 50 && game.player.medkits === 1'), true);
  run('updateAction(.02)');
  assert.equal(run('game.player.hp === 80 && game.player.medkits === 0'), true);
  run("game.player.medkits = 1; beginAction('heal'); keys.add('KeyD'); keys.add('ShiftLeft'); update(.01)");
  assert.equal(run('game.player.action === null && game.player.medkits === 1'), true);
  run("keys.delete('ShiftLeft'); beginAction('heal'); startDash()");
  assert.equal(run('game.player.action === null && game.player.dash !== null && game.player.medkits === 1'), true);
});


test('typed reports capture actual tasks, sensors and lethal damage before disposal', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'report',...center(6),roomId:6,radius:11,hp:50,angle:0,state:'patrol',cooldown:0,aim:0}; f.enemies=[e];
    Object.assign(game.player,center(24));
    const scope={sessionId:'s',floorEpoch:'f'};
    const bus=enableFloorReports(f,scope), ex=enableEnemyTasks(f,e,scope);
    ex.assign({enemyId:e.id,type:'MOVE',target:{roomId:'6'}}); ex.tick(.04);
    for(let i=0;i<10;i++) ex.tick(.04);
    let reports=bus.takeReports();
    if(reports.filter(r=>r.payload.type==='TASK_COMPLETED').length!==1) return 'completion';
    ex.assign({enemyId:e.id,type:'MOVE',target:{roomId:'6',position:{x:0,y:0}}}); ex.tick(.04);
    if(bus.takeReports()[0]?.payload.type!=='TASK_FAILED') return 'failure';
    const vision=enableEnemyVision(f,e,scope);
    Object.assign(game.player,{x:e.x+40,y:e.y}); vision.sample(blockers(f));
    const sight=bus.takeReports()[0];
    if(sight?.payload.type!=='PLAYER_SPOTTED' || bus.publish(sight)!=='DUPLICATE') return 'vision';
    const hearing=enableEnemyHearing(f,e,scope,()=>.5);
    hearing.hear('DASH',{x:e.x+40,y:e.y},[],[]);
    if(bus.takeReports()[0]?.payload.type!=='SOUND_DETECTED') return 'hearing';
    damageEnemy(e,10); damageEnemy(e,100); damageEnemy(e,10);
    reports=bus.takeReports();
    if(reports.map(r=>r.payload.type).join(',')!=='ENEMY_DAMAGED,ENEMY_DAMAGED,ENEMY_DIED') return 'damage';
    if(reports[0].payload.previousHp!==50 || reports[1].payload.currentHp!==0) return 'hp';
    if(JSON.stringify(reports).includes('lastSeen') || JSON.stringify(reports).includes('source')) return 'leak';
    invalidateEnemyRoutes();
    if(bus.publish(sight)!=='STALE_SCOPE') return 'lifecycle';
    return 'ok';
  })()`), 'ok');
});

test('typed reports retain bounded reaction outcomes exactly once across replacement and death', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'reaction-report',...center(6),roomId:6,radius:11,hp:50,angle:0,state:'patrol'}; f.enemies=[e];
    Object.assign(game.player,center(24));
    const scope={sessionId:'s',floorEpoch:'f'}, bus=enableFloorReports(f,scope), ex=enableEnemyTasks(f,e,scope);
    const clue={clueId:'c',soundType:'DASH',detectedAt:0,estimatedPosition:{roomId:'6',x:150,y:150}};
    ex.observeSound(clue); for(let i=0;i<100;i++) ex.tick(.04);
    let r=bus.takeReports();
    if(r.length!==1 || r[0].payload.type!=='SOUND_INVESTIGATION_COMPLETED' || r[0].payload.result!=='COMPLETED') return 'sound';
    ex.observeVisual({position:{roomId:'6',x:150,y:150},observedAt:0}); ex.observeVisual(null);
    for(let i=0;i<1000 && ex.getReaction().reaction.phase!=='DONE';i++) ex.tick(.04);
    r=bus.takeReports();
    if(r.length!==1 || r[0].payload.type!=='LOCAL_SEARCH_COMPLETED' || r[0].payload.result!=='COMPLETED') return 'local';
    game.runTime=1; ex.observeSound({...clue,clueId:'d',detectedAt:1000});
    const order={enemyId:e.id,type:'IDLE',target:null}; ex.assign(order); ex.assign(order);
    r=bus.takeReports();
    if(r.length!==1 || r[0].payload.result!=='INTERRUPTED') return 'replacement';
    game.runTime=2; ex.observeSound({...clue,clueId:'e',detectedAt:2000});
    damageEnemy(e,100); ex.dispose();
    r=bus.takeReports();
    if(r.filter(v=>v.payload.type==='SOUND_INVESTIGATION_COMPLETED').length!==1) return 'death outcome';
    return 'ok';
  })()`), 'ok');
});


test('typed reports distinguish completed and incomplete real SEARCH and preserve final drain', () => {
  const run=boot();
  assert.equal(run(`(() => {
    startGame(); const f=floorNow(); f.furniture=[];
    const e={id:'search-report',...center(6),roomId:6,radius:11,hp:50,angle:0,state:'patrol'}; f.enemies=[e];
    Object.assign(game.player,center(24));
    const scope={sessionId:'s',floorEpoch:'f'}, vision=enableEnemyVision(f,e,scope);
    Object.assign(game.player,{x:e.x+30,y:e.y}); vision.sample(blockers(f));
    const bus=enableFloorReports(f,scope);
    if(bus.takeReports()[0]?.payload.type!=='PLAYER_SPOTTED' || vision.takeReports().length) return 'pending seam';
    Object.assign(game.player,center(24));
    const ex=enableEnemyTasks(f,e,scope), order={enemyId:e.id,type:'SEARCH',target:{roomId:'6'}};
    ex.assign(order);
    for(let i=0;i<5000 && !['COMPLETED','FAILED'].includes(ex.getTask().status);i++) ex.tick(.04);
    let r=bus.takeReports();
    if(r.length!==1 || r[0].payload.type!=='TASK_COMPLETED' || r[0].payload.searchRecord.result!=='NOT_DETECTED') return 'complete search';
    f.furniture=[{bounds:{x:300,y:300,w:300,h:300}}];
    ex.assign(order); ex.tick(.04);
    invalidateEnemyRoutes();
    r=bus.takeReports();
    if(r.length!==1 || r[0].payload.type!=='TASK_FAILED' || r[0].payload.searchRecord.result!=='INCOMPLETE') return 'incomplete search';
    return 'ok';
  })()`), 'ok');
});


test('settlement diagnostics appear only at game end and preserve restart in off/mock modes', async () => {
  const run=boot();
  run('startGame()');
  assert.equal(run("$('panel').innerHTML.includes('AI 結算診斷')"),false);
  run('finish(false)');
  assert.match(run("$('panel').innerHTML"),/未啟用/);
  assert.match(run("$('panel').innerHTML"),/data-do="start"/);
  pipelineFixture(run);
  run("configure([decision([order('IDLE',null)])])");
  await run('api.decide()');
  run('finish(true)');
  const html=run("$('panel').innerHTML");
  for(const text of ['ESCAPED','AI 統計','事件歷史','決策紀錄','ACCEPTED','IDLE','data-do="start"','data-do="menu"']) assert.ok(html.includes(text),text);
  assert.equal((html.match(/<details open/g)||[]).length,0);
  run('startGame()');
  assert.equal(run('game.mode'),'PLAYING');
  assert.equal(run('commanderSession.log.snapshot().result'),null);
});


test('session export settlement action retains cross-floor mock data and isolates restart, off and active play', async()=>{
 const run=boot();pipelineFixture(run);
 run(`let archives=[];BlindSpotSettlement.downloadSession=log=>{
   const built=BlindSpotSettlement.buildSessionExport(log?.snapshot());
   if(built.ok)archives.push(JSON.parse(built.json));return built;
 };configure([decision([order('IDLE',null),{enemyId:'unknown',type:'GUARD',target:{secret:'private-marker'}}])]);`);
 await run('api.decide()');run("$('screen').dispatchClick('export-session')");assert.equal(run('archives.length'),0);
 run("const down=f.stairs.find(s=>s.toFloor<game.currentFloor);Object.assign(game.player,{x:down.x,y:down.y});interact()");
 await run('api.decide()');
 run("finish(true);$('screen').dispatchClick('export-session')");
 assert.equal(run('archives.length'),1);assert.equal(run('archives[0].schemaVersion'),1);assert.equal(run('archives[0].result'),'VICTORY');assert.equal(run('archives[0].floors.length'),2);
 assert.equal(run("archives[0].diagnostics.filter(d=>d.kind==='REQUEST_STARTED').length"),2);
 assert.equal(run("JSON.stringify(archives[0]).includes('private-marker')"),false);
 assert.match(run("$('commander-export-status').textContent"),/已送出/);
 run("const previousSession=archives[0].sessionId;$('screen').dispatchClick('start');$('screen').dispatchClick('export-session')");assert.equal(run('archives.length'),1);assert.equal(run('game.mode'),'PLAYING');
 run("finish(false);$('screen').dispatchClick('export-session')");assert.equal(run('archives[1].result'),'GAME_OVER');assert.equal(run('archives[1].sessionId!==previousSession'),true);
 assert.equal(run("archives[1].diagnostics.some(d=>d.kind==='REQUEST_STARTED')"),false);
 run("BlindSpotSettlement.downloadSession=()=>({ok:false,code:'DOWNLOAD_FAILED'});$('screen').dispatchClick('export-session')");assert.match(run("$('commander-export-status').textContent"),/無法下載/);
 run("$('screen').dispatchClick('start')");assert.equal(run('game.mode'),'PLAYING');
 const off=boot();off('startGame();finish(false)');assert.equal(off("$('panel').innerHTML.includes('export-session')"),false);
});


// Whole-session scenarios intentionally relocate the player to interaction checkpoints.
// Generated geometry/rosters remain intact; input, frames, sensors and lifecycle are real.
// This is not an AI playing an unassisted walked route or a pixel/audio assertion.
for (const [mode,seed] of [['off',20261218],['mock',20261219]]) {
 test(`full session ${mode}: input, persistent floors, escape export, restart death and menu`,async()=>{
  const run=boot(seed);
  run(`let wall=1000;performance.now=()=>wall;
    const key=(code,repeat=false)=>window.dispatch('keydown',{code,repeat,preventDefault(){}});
    const up=code=>window.dispatch('keyup',{code});
    const step=(n=1)=>{for(let i=0;i<n;i++)frame(wall+=20);};
    const api=window.BlindSpotCommander;
    const travel=to=>{const stair=floorNow().stairs.find(s=>s.toFloor===to);
      if(!stair)throw Error('missing stair');Object.assign(game.player,{x:stair.x,y:stair.y});
      if(interactionCandidates()[0]?.obj!==stair)throw Error('stair inaccessible');key('KeyE');up('KeyE');};
  `);
  run(`$('commander-${mode==='off'?'off':'local'}').click();$('screen').dispatchClick('start');step()`);
  assert.equal(run('window.BLIND_SPOT.validate().length'),0);
  assert.equal(run('game.mode'),'PLAYING');assert.equal(run("$('screen').classList.contains('hidden')"),true);
  assert.equal(run("$('commander-controls').classList.contains('hidden')"),true);
  if(mode==='mock')await eventually(()=>run("api.inspect().traces.some(t=>t.kind==='RESULT'&&t.ok)"));
  else assert.equal((await run('api.decide()')).code,'OFF');
  run(`const originalFloors=game.floors, originalSession=api.inspect().sessionId;
    api.configure({mode:'${mode}',automatic:false});
    const spawnPosition={x:game.player.x,y:game.player.y};
    const direction=[['KeyD',6,0],['KeyA',-6,0],['KeyS',0,6],['KeyW',0,-6]].find(([,x,y])=>canStand({x:game.player.x+x,y:game.player.y+y},game.player.radius,blockers(floorNow()),floorNow().enemies));
    if(!direction)throw Error('blocked spawn');key(direction[0]);step();up(direction[0]);`);
  assert.equal(run('distance(spawnPosition,game.player)>0'),true);
  run(`key('Escape');const frozen=game.runTime;step(3);`);assert.equal(run('game.runTime===frozen'),true);
  assert.equal(run('keys.size'),0);assert.equal(run("$('commander-controls').classList.contains('hidden')"),false);
  run(`key('Escape');window.dispatch('blur');step();`);assert.equal(run('game.mode'),'PAUSED');
  run(`$('screen').dispatchClick('resume');document.hidden=true;document.dispatch('visibilitychange');step();`);assert.equal(run('game.mode'),'PAUSED');
  run(`document.hidden=false;$('screen').dispatchClick('controls');$('screen').dispatchClick('back');$('screen').dispatchClick('resume');`);
  assert.equal(run('game.mode'),'PLAYING');
  // Door interaction and collision using actual key listeners, followed by movement.
  run(`const top=floorNow(),door=top.doors[0],near=doorApproach(door,door.roomA),far=doorApproach(door,door.roomB);
    Object.assign(game.player,near);door.open=false;
    const dx=far.x-near.x,dy=far.y-near.y,walk=Math.abs(dx)>Math.abs(dy)?(dx>0?'KeyD':'KeyA'):(dy>0?'KeyS':'KeyW');
    key(walk);step(15);up(walk);`);
  assert.equal(run('roomAt(game.player.x,game.player.y)===door.roomA'),true);
  run(`key('KeyE');up('KeyE');key(walk);step(20);up(walk);`);
  assert.equal(run('door.open && roomAt(game.player.x,game.player.y)===door.roomB'),true);
  // Find a real legal furniture interaction point; RNG loot is charged only once.
  run(`const furniture=top.furniture.find(o=>o.searchable);
    const b=furniture.bounds;let found=false;
    for(let x=b.x-24;x<=b.x+b.w+24&&!found;x+=12)for(let y=b.y-24;y<=b.y+b.h+24&&!found;y+=12){
      if(!canStand({x,y},game.player.radius,blockers(top),top.enemies))continue;
      Object.assign(game.player,{x,y});if(interactionCandidates()[0]?.obj===furniture)found=true;
    }
    if(!found)throw Error('no furniture checkpoint');key('KeyE');up('KeyE');
    const resources=JSON.stringify([game.player.hasPistol,game.player.mag,game.player.reserveAmmo,game.player.medkits]);
    loot(furniture);`);
  assert.equal(run('furniture.searched && JSON.stringify([game.player.hasPistol,game.player.mag,game.player.reserveAmmo,game.player.medkits])===resources'),true);
  // Resource fixture isolates input wiring from random loot probabilities.
  run(`Object.assign(game.player,spawnPosition);Object.assign(game.player,{hasPistol:true,mag:0,reserveAmmo:8,hp:50,medkits:1});
    key('KeyV');up('KeyV');key('KeyR');up('KeyR');step(76);`);
  assert.equal(run("game.player.weapon==='pistol' && game.player.mag===6 && game.player.reserveAmmo===2"),true);
  run(`key('KeyF');up('KeyF');step(101);`);assert.equal(run('game.player.hp===80 && game.player.medkits===0'),true);
  run(`$('world').dispatch('mousedown',{button:0,clientX:900,clientY:400});`);
  // Actual canvas attacks must consume one cartridge.
  assert.equal(run('game.player.mag'),5);
  run(`key(direction[0]);key('ShiftLeft');step();key('Space');up('Space');step(8);up(direction[0]);up('ShiftLeft');`);
  assert.equal(run('game.player.dash===null && game.player.dashCooldown>0'),true);
  run(`const own=top.enemies.find(e=>e.hp>0);damageEnemy(own,1);commanderFloor.pump();const first=api.inspect();
    const epochs=[first.floorEpoch];`);
  assert.equal(run('first.memory.recentEvents.length>0'),true);
  for(const floor of [2,3,2,1]) {
   run(`travel(${floor});epochs.push(api.inspect().floorEpoch)`);
   assert.equal(run('game.currentFloor'),floor);
   assert.equal(run('api.inspect().memory.recentEvents.length'),0);
   assert.equal(run('api.inspect().tacticalIntent'),null);
   assert.equal(run('api.inspect().memory.player.status'),'UNKNOWN');
   if(mode==='mock')assert.equal((await run('api.decide()')).ok,true);
   else assert.equal((await run('api.decide()')).code,'OFF');
  }
  assert.equal(run('new Set(epochs).size'),5);
  assert.equal(run('game.floors===originalFloors && top===game.floors[2] && door.open && furniture.searched'),true);
  assert.equal(run('own.hp'),49);
  run(`Object.assign(game.player,floorNow().exit);key('KeyE');up('KeyE');const won=api.inspect().sessionLog;
    const archive=JSON.parse(BlindSpotSettlement.buildSessionExport(won).json);`);
  assert.equal(run('game.mode'),'VICTORY');assert.equal(run('game.stats.lowestFloor'),1);
  assert.equal(run('archive.floors.map(f=>f.floorId).join()'),'3,2,3,2,1');assert.equal(run('archive.result'),'VICTORY');
  assert.equal(run('archive.closed'),true);assert.equal(run('commanderFloor'),null);
  const requests=run("archive.diagnostics.filter(d=>d.kind==='REQUEST_STARTED').length");
  if(mode==='off')assert.equal(requests,0);else assert.ok(requests>=5);
  run(`$('commander-off').click();const retained=api.inspect().sessionLog;`);
  assert.equal(run('retained.sessionId===won.sessionId && retained.result===won.result'),true);
  run(`$('screen').dispatchClick('start');const fresh=api.inspect();`);
  assert.equal(run('game.floors!==originalFloors && game.runTime===0 && game.player.hp===100'),true);
  assert.equal(run('fresh.sessionId!==originalSession && fresh.sessionLog.result===null'),true);
  assert.equal(run('fresh.memory.recentEvents.length'),0);
  run(`hurtPlayer(100);const dead=api.inspect().sessionLog;const stopped=game.runTime;step(5);`);
  assert.equal(run('game.mode'),'GAME_OVER');assert.equal(run("game.runTime===stopped && dead.result==='GAME_OVER'"),true);
  run(`$('screen').dispatchClick('menu');step();`);assert.equal(run('game.mode'),'MENU');assert.equal(run('api.inspect().sessionLog.result'),'GAME_OVER');
  assert.equal(run("$('panel').innerHTML.includes('BLIND')"),true);
 });
}


test('full session mock: stubborn replies stay isolated through pause, floor revisit, restart and death',async()=>{
 const run=boot(20261220);
 run(`let wall=1000;performance.now=()=>wall;const api=window.BlindSpotCommander;
  $('commander-local').click();$('screen').dispatchClick('start');api.configure({mode:'mock'});
  let release;const hold=()=>{commanderProvider={decide:context=>new Promise(resolve=>{
   release=()=>resolve({tacticalIntent:'stale-marker',orders:context.enemies.filter(e=>e.alive).map(e=>({enemyId:e.enemyId,type:'IDLE',target:null}))});
  })};};
  const settle=async()=>{release();for(let i=0;i<12;i++)await Promise.resolve();};
  const travel=to=>{const st=floorNow().stairs.find(s=>s.toFloor===to);Object.assign(game.player,{x:st.x,y:st.y});interact();};
  let oldLog,before,sealed;`);
 // Each boundary settles a logical request before its deliberately late provider.
 for(const boundary of ['pause','down','revisit','restart','death']) {
  run('hold();oldLog=commanderSession.log');
  const pending=run('api.decide()');await Promise.resolve();assert.equal(run('api.inspect().inFlight'),true);
  if(boundary==='pause')run("window.dispatch('keydown',{code:'Escape',repeat:false,preventDefault(){}})");
  if(boundary==='down')run('travel(2)');
  if(boundary==='revisit')run('travel(3)');
  if(boundary==='restart')run("$('screen').dispatchClick('start')");
  if(boundary==='death')run('hurtPlayer(100)');
  const result=await pending;assert.equal(result.ok,false);assert.equal(result.code,boundary==='pause'?'PAUSED':'STALE_SCOPE');
  run('before=JSON.stringify(api.inspect());sealed=JSON.stringify(oldLog.snapshot())');
  await run('settle()');assert.equal(run('JSON.stringify(api.inspect())===before'),true);
  if(['restart','death'].includes(boundary))assert.equal(run('JSON.stringify(oldLog.snapshot())===sealed'),true);
  assert.equal(run("oldLog.snapshot().diagnostics.filter(d=>d.kind==='REQUEST_FINISHED'&&d.data.requestId===oldLog.snapshot().diagnostics.filter(d=>d.kind==='REQUEST_STARTED').at(-1).data.requestId).length"),1);
  if(boundary==='pause')run("$('screen').dispatchClick('resume')");
  if(boundary==='down'||boundary==='revisit'){
   assert.equal(run('api.inspect().memory.recentEvents.length'),0);
   assert.equal(run('api.inspect().memory.player.status'),'UNKNOWN');
   assert.equal(run('api.inspect().tacticalIntent'),null);
  }
 }
 assert.equal(run('game.mode'),'GAME_OVER');
 assert.equal(run("JSON.stringify(api.inspect()).includes('stale-marker')"),false);
 run("const data=JSON.parse(BlindSpotSettlement.buildSessionExport(api.inspect().sessionLog).json);$('screen').dispatchClick('start')");
 assert.equal(run('data.result'),'GAME_OVER');assert.equal(run('game.mode'),'PLAYING');
 assert.equal(run('api.inspect().sessionLog.closed'),false);
});
