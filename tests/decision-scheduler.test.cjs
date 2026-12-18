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
test('wall timeout runs during pause, cancels once and failure suspension prevents retry loops',async()=>{
 const f=fixture();f.s.tick();await flush();f.enable(false);f.set(9999);f.s.tick();assert.equal(f.cancels.length,0);
 f.set(10000);f.s.tick();f.s.tick();assert.deepEqual(f.cancels,['TIMEOUT']);
 f.enable(true);f.set(20000);f.s.tick();await flush();assert.equal(f.calls(),1);
 await f.finish();assert.equal(f.s.snapshot().suspended,true);
 f.s.resume();f.s.tick();await flush();assert.equal(f.calls(),2);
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
  if(action==='timeout'){wall=10000;s.tick();}else s[action]();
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
