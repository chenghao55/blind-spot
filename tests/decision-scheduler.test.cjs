'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {createDecisionScheduler}=require('../commander/decision-scheduler.js');
function fixture(config={}){
 let wall=0,enabled=true,pending={priority:'HIGH',meaningful:true,entries:[{priority:'HIGH',reason:'INITIAL_PLAN'}]},calls=0,cancels=[],resolve;
 const scheduler=createDecisionScheduler({wallNow:()=>wall,isActive:()=>enabled,canStart:()=>true,getPending:()=>pending,
 start:()=>{calls++;return new Promise(r=>resolve=r);},cancel:c=>cancels.push(c),config});
 return {s:scheduler,set:t=>wall=t,enable:v=>enabled=v,work:p=>pending=p,calls:()=>calls,cancels,
 finish:async(result={ok:true})=>{resolve(result);await Promise.resolve();await Promise.resolve();}};
}
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
test('high starts immediately; one reservation blocks concurrent ticks and cooldown counts starts',async()=>{
 const f=fixture();f.s.tick();f.s.tick();await flush();assert.equal(f.calls(),1);
 f.set(1999);f.s.tick();assert.equal(f.calls(),1);await f.finish();f.s.tick();await flush();assert.equal(f.calls(),1);
 f.set(2000);f.s.tick();await flush();assert.equal(f.calls(),2);
});
test('medium batches for two seconds without flood starvation; high overrides subject to cooldown',async()=>{
 const f=fixture();f.work({priority:'MEDIUM',meaningful:true,entries:[{priority:'MEDIUM',reason:'SOUND_DETECTED'}]});
 f.s.tick();f.set(1999);f.s.tick();await flush();assert.equal(f.calls(),0);
 f.set(2000);f.s.tick();await flush();assert.equal(f.calls(),1);await f.finish();
 f.work({priority:'HIGH',meaningful:true,entries:[]});f.set(3999);f.s.tick();await flush();assert.equal(f.calls(),1);
 f.set(4000);f.s.tick();await flush();assert.equal(f.calls(),2);
});
test('periodic checks skip empty and minor information but consider outstanding task outcomes',async()=>{
 const f=fixture();f.work({priority:'LOW',meaningful:false,entries:[{priority:'LOW',reason:'PLAYER_POSITION_UPDATED'}]});
 f.s.tick();f.set(15000);f.s.tick();await flush();assert.equal(f.calls(),0);assert.equal(f.s.snapshot().periodicChecks,1);
 f.work({priority:'LOW',meaningful:false,entries:[{priority:'LOW',reason:'TASK_FAILED'}]});
 f.set(29999);f.s.tick();await flush();assert.equal(f.calls(),0);f.set(30000);f.s.tick();await flush();assert.equal(f.calls(),1);
});
test('wall timeout runs during pause, cancels once and waits for retry deadline',async()=>{
 const f=fixture();f.s.tick();await flush();f.enable(false);f.set(29999);f.s.tick();assert.equal(f.cancels.length,0);
 f.set(30000);f.s.tick();f.s.tick();assert.deepEqual(f.cancels,['TIMEOUT']);
 f.enable(true);f.set(31999);f.s.tick();await flush();assert.equal(f.calls(),1);
 f.set(32000);f.s.tick();await flush();assert.equal(f.calls(),2);assert.equal(f.s.snapshot().suspended,false);
});

test('configuration and injected clocks are validated; pause, disposal and errors are bounded',async()=>{
 for(const config of [{apiTimeoutMs:0},{other:2},{minRequestIntervalMs:Infinity}])assert.throws(()=>fixture(config));
 const f=fixture({minRequestIntervalMs:10,mediumPriorityBatchWindowMs:20,periodicDecisionIntervalMs:30,apiTimeoutMs:40});
 f.enable(false);f.s.tick();await flush();assert.equal(f.calls(),0);f.enable(true);f.s.tick();await flush();
 await f.finish({ok:false});f.set(100);f.s.tick();await flush();assert.equal(f.calls(),1);
 f.s.dispose();f.s.resume();f.s.tick();await flush();assert.equal(f.calls(),1);
 const g=fixture();g.set(10);g.s.tick();g.set(9);assert.throws(()=>g.s.tick(),TypeError);
});

test('configuration reset preserves cooldown and old completions cannot clear successor admission',async()=>{
 let wall=0;const releases=[];
 const s=createDecisionScheduler({wallNow:()=>wall,isActive:()=>true,canStart:()=>true,
 getPending:()=>({priority:'HIGH',meaningful:true,entries:[]}),start:()=>new Promise(r=>releases.push(r)),cancel:()=>{}});
 s.tick();await flush();s.reset();assert.equal(s.request().code,'COOLDOWN');
 wall=2000;s.tick();await flush();assert.equal(s.snapshot().starts,2);
 releases[0]({ok:false});await flush();assert.equal(s.snapshot().inFlight,true);assert.equal(s.snapshot().suspended,false);
 releases[1]({ok:true});await flush();assert.equal(s.snapshot().inFlight,false);
});

test('lifecycle cancellation settles even if provider never resolves or ignores abort',async()=>{
 for(const action of ['cancel','pause','reset','dispose','timeout']){
  let wall=0;const callbacks=[];let starts=0;
  const s=createDecisionScheduler({wallNow:()=>wall,isActive:()=>true,canStart:()=>true,getPending:()=>({priority:'HIGH',meaningful:true,entries:[]}),
   start:()=>{starts++;return new Promise(()=>{});},cancel:code=>callbacks.push(code)});
  const request=s.request();await flush();assert.equal(starts,1);
  if(action==='timeout'){wall=30000;s.tick();}else s[action]();
  assert.equal((await request.promise).code,{cancel:'CANCELLED',pause:'PAUSED',reset:'CANCELLED',dispose:'STALE_SCOPE',timeout:'TIMEOUT'}[action]);
  assert.equal(s.snapshot().inFlight,false);assert.equal(callbacks.length,1);
 }
});
test('cancellation before scheduled start prevents provider execution; pause is not a failure',async()=>{
 let active=true,starts=0;
 const s=createDecisionScheduler({wallNow:()=>0,isActive:()=>active,canStart:()=>true,getPending:()=>({priority:'HIGH',meaningful:true,entries:[]}),start:()=>{starts++;return {ok:true};},cancel:()=>{}});
 const first=s.request();active=false;assert.equal((await first.promise).code,'PAUSED');assert.equal(starts,0);assert.equal(s.snapshot().suspended,false);
 s.dispose();assert.equal(s.request().code,'INACTIVE');
});
test('late rejected and successful providers cannot affect cancelled callers or successor state',async()=>{
 for(const rejectOld of [false,true]){
  let wall=0;const completions=[];
  const s=createDecisionScheduler({wallNow:()=>wall,isActive:()=>true,canStart:()=>true,getPending:()=>({priority:'HIGH',meaningful:true,entries:[]}),
   start:()=>new Promise((resolve,reject)=>completions.push({resolve,reject})),cancel:()=>{}});
  const first=s.request();await flush();s.reset();assert.equal((await first.promise).code,'CANCELLED');
  wall=2000;const second=s.request();await flush();
  if(rejectOld)completions[0].reject(Error('private'));else completions[0].resolve({ok:true});await flush();
  assert.equal(s.snapshot().inFlight,true);assert.equal(s.snapshot().suspended,false);
  completions[1].resolve({ok:true});assert.equal((await second.promise).ok,true);
 }
});

test('rate limit respects provider delay, high events cannot bypass it and success resets streak',async()=>{
 const f=fixture();f.s.tick();await flush();await f.finish({ok:false,code:'RATE_LIMIT',retryAfterMs:60000});
 assert.equal(f.s.snapshot().failure.retryAt,60000);f.set(59999);assert.equal(f.s.request().code,'BACKOFF');f.s.tick();await flush();assert.equal(f.calls(),1);
 f.set(60000);f.s.tick();await flush();assert.equal(f.calls(),2);await f.finish();assert.equal(f.s.snapshot().failure.failures,0);
 f.set(62000);f.s.tick();await flush();await f.finish({ok:false,code:'NETWORK'});assert.equal(f.s.snapshot().failure.retryAt,64000);
});
test('five automatic retries are finite and auth/config suspend until explicit reset',async()=>{
 const f=fixture();let wall=0;
 for(let i=0;i<6;i++){
  f.set(wall);f.s.tick();await flush();assert.equal(f.calls(),i+1);await f.finish({ok:false,code:'SERVER_ERROR'});
  wall=f.s.snapshot().failure.retryAt??wall+30000;
 }
 assert.equal(f.s.snapshot().suspended,true);f.set(wall+100000);f.s.tick();await flush();assert.equal(f.calls(),6);
 for(const code of ['AUTH','CONFIG']){
  const g=fixture();g.s.tick();await flush();await g.finish({ok:false,code});g.set(999999);g.s.tick();await flush();assert.equal(g.calls(),1);assert.equal(g.s.snapshot().failure.kind,code);
  g.s.reset();g.s.tick();await flush();assert.equal(g.calls(),2);
 }
});
test('typed provider rejections classify safely without copying raw exception data',async()=>{
 let wall=0;const s=createDecisionScheduler({wallNow:()=>wall,isActive:()=>true,canStart:()=>true,getPending:()=>({meaningful:true,priority:'HIGH',entries:[]}),
 start:()=>Promise.reject(Object.assign(Error('private'),{kind:'AUTH',authorization:'secret'})),cancel:()=>{}});
 const r=await s.request().promise;assert.deepEqual(r,{ok:false,code:'AUTH'});assert.equal(s.snapshot().suspended,true);assert.equal(JSON.stringify(s.snapshot()).includes('secret'),false);
});
