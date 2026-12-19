'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createConfiguredProvider}=require('../server/providers.cjs');
const {loadCommanderConfig}=require('../server/config.cjs');
const {createHttpProvider}=require('../commander/http-provider.js');
const {createCurrentState}=require('../commander/current-state.js');
const {buildCommanderContext}=require('../commander/context-builder.js');
const {boot}=require('./helpers/game-harness.cjs');
const context=()=>buildCommanderContext(createCurrentState({sessionId:'s',floorEpoch:'f',floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[]})).context;
const config=()=>loadCommanderConfig({COMMANDER_PROVIDER:'gemini',COMMANDER_LIVE_ENABLED:'true',COMMANDER_GEMINI_FREE_TIER_CONFIRMED:'true'});
const reply=()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"tacticalIntent":"","orders":[]}'}]}}]}),{headers:{'content-type':'application/json'}});
const flush=async()=>{for(let n=0;n<16;n++)await Promise.resolve();};

test('configured Gemini accepts a synthetic response after 15s with the new default budget',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let release,signal;
 const p=createConfiguredProvider(config(),{credentialEnv:{GEMINI_API_KEY:'fixture-only'},fetchImpl:(_url,init)=>{signal=init.signal;return new Promise(r=>release=r);}});
 const pending=p.decide(context());await flush();
 t.mock.timers.tick(15000);assert.equal(signal.aborted,false);release(reply());
 assert.deepEqual(await pending,{tacticalIntent:'',orders:[]});
});

test('configured Gemini cancels exactly at 30s; shorter explicit server budgets still win',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const ms of [30000,12000]){
  let signal;
  const p=createConfiguredProvider({...config(),providerTimeoutMs:ms},{credentialEnv:{GEMINI_API_KEY:'fixture-only'},fetchImpl:(_url,init)=>{signal=init.signal;return new Promise(()=>{});}});
  const pending=p.decide(context()),rejected=assert.rejects(pending,e=>e.kind==='TIMEOUT');await flush();
  t.mock.timers.tick(ms-1);assert.equal(signal.aborted,false);
  t.mock.timers.tick(1);await rejected;assert.equal(signal.aborted,true);
 }
});

test('browser HTTP default reserves 30s and cancels an uncooperative transport',async()=>{
 let deadline,signal,cancel;
 const p=createHttpProvider({origin:'http://127.0.0.1:8787',setTimer:(fn,ms)=>{deadline=ms;cancel=fn;return 1;},clearTimer:()=>{},
  fetchImpl:(_u,init)=>{signal=init.signal;return new Promise(()=>{});}});
 const pending=p.decide(context()),rejected=assert.rejects(pending,e=>e.kind==='TIMEOUT');
 assert.equal(deadline,30000);await flush();cancel();await rejected;assert.equal(signal.aborted,true);
});

test('shipped HTTP game keeps frames, player movement and local pursuit active while waiting; accepts 20s and isolates 30s late output',async()=>{
 const calls=[];
 const run=boot(20261218,{origin:'http://127.0.0.1:8787',fetchImpl:(_url,init)=>new Promise(resolve=>calls.push({init,resolve}))});
 try{
 run(`startGame();closeCommanderFloor();let wall=1000;performance.now=()=>wall;
  for(const floor of game.floors){floor.furniture=[];floor.enemies=[];}
  const f=floorNow(),e={id:'waiting',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};
  f.enemies=[e];Object.assign(game.player,center(24));
  const api=window.BlindSpotCommander;api.configure({mode:'mock',transport:'http',automatic:true});
  e.taskExecution.assign({enemyId:e.id,type:'MOVE',target:{roomId:'6',position:{x:220,y:150}}});
  e.taskExecution.observeVisual({position:{roomId:'6',x:220,y:150},observedAt:0});e.taskExecution.observeVisual(null);
  const beforeX=e.x,playerX=game.player.x;keys.add('KeyD');`);
 const first=run('api.decide()');await flush();assert.equal(calls.length,1);
 assert.equal(run('api.inspect().scheduler.config.apiTimeoutMs'),30000);
 run('for(let n=0;n<10;n++){wall+=40;frame(wall);}keys.clear();wall=21000;frame(wall)');
 assert.equal(run('game.mode==="PLAYING" && game.runTime>0 && game.player.x>playerX && e.x>beforeX'),true);
 assert.equal(run('api.inspect().inFlight'),true);assert.equal(calls[0].init.signal.aborted,false);
 const resolve=(call,type)=>{const request=JSON.parse(call.init.body);call.resolve(new Response(JSON.stringify({requestId:request.requestId,decision:{tacticalIntent:'slow fixture',orders:[{enemyId:'waiting',type,target:type==='IDLE'?null:{roomId:'6',x:150,y:150}}]}}),{headers:{'content-type':'application/json'}}));};
 resolve(calls[0],'IDLE');assert.equal((await first).ok,true);
 assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
 run('wall=31000');const second=run('api.decide()');await flush();assert.equal(calls.length,2);
 run('wall=60999;frame(wall)');assert.equal(run('api.inspect().inFlight'),true);
 assert.equal(calls.length,2);run('wall=61000;frame(wall)');
 assert.equal((await second).code,'TIMEOUT');assert.equal(calls[1].init.signal.aborted,true);
 resolve(calls[1],'GUARD');await flush();assert.equal(run('e.taskExecution.getTask().order.type'),'IDLE');
 assert.equal(run('game.mode==="PLAYING"'),true);
 }finally{run('menu()');}
});

test('game displays exhausted session budget and suspends automatic inference while simulation continues',async()=>{
 const run=boot();try{run("startGame();commanderProvider={decide:()=>Promise.reject({kind:'BUDGET_EXHAUSTED'})};frame(1000)");await flush();
 assert.equal(run('window.BlindSpotCommander.inspect().scheduler.suspended'),true);
 assert.equal(run("game.toast.text.includes('本局 Gemini 呼叫預算已用完')"),true);
 run('update(.04)');assert.equal(run('game.mode'), 'PLAYING');
 }finally{run('menu()');}
});

test('automatic HTTP cooldown retains fresh observations and sends current context after the deadline',async()=>{
 const calls=[];const run=boot(20261218,{origin:'http://127.0.0.1:8787',fetchImpl:(_u,init)=>new Promise(resolve=>calls.push({init,resolve}))});
 const answer=call=>{const v=JSON.parse(call.init.body);call.resolve(new Response(JSON.stringify({requestId:v.requestId,decision:{tacticalIntent:'',orders:[]}}),{headers:{'content-type':'application/json'}}));};
 try{run("startGame();let wall=1000;performance.now=()=>wall;const api=window.BlindSpotCommander;api.configure({mode:'mock',transport:'http',automatic:true});frame(wall)");await flush();assert.equal(calls.length,1);answer(calls[0]);await flush();
 run("const f=floorNow(),e=f.enemies[0];f.furniture=[];Object.assign(game.player,{x:e.x+50,y:e.y});e.angle=0;updateEnemies(.01,blockers(f));commanderFloor.pump()");
 assert.ok(run('api.inspect().eventPriority.entries.length')>0);
 run('wall=10000;frame(wall)');await flush();assert.equal(calls.length,1);
 run('wall=11000;frame(wall)');await flush();assert.equal(calls.length,2);
 assert.ok(JSON.parse(calls[1].init.body).context.snapshotVersion>JSON.parse(calls[0].init.body).context.snapshotVersion);
 answer(calls[1]);await flush();assert.equal(run("api.inspect().traces.some(t=>t.code==='RATE_LIMIT')"),false);
 run("wall=12000;api.configure({mode:'off'});api.configure({mode:'mock',transport:'http',automatic:true});frame(wall);startGame();wall=20000;frame(wall)");await flush();assert.equal(calls.length,2);
 run('wall=21000;frame(wall)');await flush();assert.equal(calls.length,3);answer(calls[2]);await flush();
 }finally{run('menu()');}
});
