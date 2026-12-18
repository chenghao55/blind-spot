'use strict';
// Poll-driven timing only; never reads engine/player state or creates timers.
(function(root) {
 const {createFailurePolicy,classifyFailure}=typeof module==='object'&&module.exports?require('./failure-policy.js'):root.BlindSpotFailurePolicy;
 const DEFAULTS=Object.freeze({minRequestIntervalMs:2000,mediumPriorityBatchWindowMs:2000,periodicDecisionIntervalMs:15000,apiTimeoutMs:30000});
 function createDecisionScheduler({wallNow,isActive,canStart,getPending,start,cancel,onFailure=()=>{},retryConfig={},config={}}) {
  if(![wallNow,isActive,canStart,getPending,start,cancel,onFailure].every(f=>typeof f==='function') ||
     Object.keys(config).some(k=>!Object.hasOwn(DEFAULTS,k))) throw TypeError('scheduler adapters/config');
  const timing={...DEFAULTS,...config};
  if(!Object.values(timing).every(n=>Number.isFinite(n)&&n>0&&n<=3600000)) throw RangeError('scheduler timing');
  const failure=createFailurePolicy(retryConfig);
  function recordFailure(result){failure.record(result,now());onFailure(failure.snapshot());}
  let lastWall=-Infinity,lastStart=-Infinity,lastPeriodic=null,mediumSince=null,active=null,disposed=false,starts=0,checks=0;
  function now(){const t=wallNow();if(!Number.isFinite(t)||t<0||t<lastWall)throw TypeError('monotonic clock');lastWall=t;return t;}
  function request(force=false) {
   const t=now();
   if(disposed||!isActive())return {ok:false,code:'INACTIVE'};
   if(active||!canStart())return {ok:false,code:'IN_FLIGHT'};
   const retry=failure.snapshot();
   if(retry.suspended)return {ok:false,code:'SUSPENDED'};
   if(retry.retryAt!==null&&t<retry.retryAt)return {ok:false,code:'BACKOFF'};
   if(t-lastStart<timing.minRequestIntervalMs)return {ok:false,code:'COOLDOWN'};
   const pending=getPending();
   if(!force&&retry.retryAt===null&&!pending.meaningful&&!pending.entries.some(e=>['TASK_COMPLETED','TASK_FAILED'].includes(e.reason)))return {ok:false,code:'NO_WORK'};
   const ticket={startedAt:t};active=ticket;lastStart=t;starts++;
   // Caller settlement is independent of provider cooperation with cancellation.
   ticket.promise=new Promise(resolve=>ticket.resolve=resolve);
   Promise.resolve().then(()=>{
    if(active!==ticket||disposed)return;
    if(!isActive()){cancelTicket('PAUSED');return;}
    return start();
   }).then(result=>{
    if(active!==ticket)return;
    active=null;mediumSince=null;
    if(result?.ok)failure.reset();else recordFailure(result);
    ticket.resolve(result);
   },error=>{
    if(active!==ticket)return;
    const clean=classifyFailure(error);active=null;recordFailure(clean);ticket.resolve({ok:false,code:clean.kind,...(clean.retryAfterMs===undefined?{}:{retryAfterMs:clean.retryAfterMs})});
   });
   return {ok:true,promise:ticket.promise};
  }
  function cancelTicket(code='CANCELLED', suspend=false) {
   const ticket=active;active=null;
   if(suspend)recordFailure({code});
   // Invalidate ownership before calling abort/cancel adapters (which may settle).
   if(ticket)ticket.resolve({ok:false,code});
   cancel(code);
  }
  return Object.freeze({
   request:()=>request(true),
   tick(){
    const t=now();if(disposed)return;
    if(active&&t-active.startedAt>=timing.apiTimeoutMs){cancelTicket('TIMEOUT',true);}
    if(!isActive())return;
    const p=getPending();
    if(p.entries.some(e=>e.priority==='MEDIUM'))mediumSince??=t;else mediumSince=null;
    if(lastPeriodic===null)lastPeriodic=t;
    const periodic=t-lastPeriodic>=timing.periodicDecisionIntervalMs;
    if(periodic){lastPeriodic=t;checks++;}
    if(p.priority==='HIGH'||(mediumSince!==null&&t-mediumSince>=timing.mediumPriorityBatchWindowMs)||periodic||(failure.snapshot().retryAt!==null&&t>=failure.snapshot().retryAt))request();
   },
   resume(){failure.reset();},
   cancel:()=>cancelTicket(),
   pause:()=>cancelTicket('PAUSED'),
   reset(){cancelTicket();mediumSince=null;failure.reset();},
   snapshot:()=>({inFlight:!!active,lastStart:Number.isFinite(lastStart)?lastStart:null,starts,periodicChecks:checks,suspended:failure.snapshot().suspended,failure:failure.snapshot(),config:{...timing}}),
   dispose(){if(disposed)return;disposed=true;cancelTicket('STALE_SCOPE');}
  });
 }
 const api=Object.freeze({createDecisionScheduler,DEFAULTS});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.BlindSpotDecisionScheduler=api;
})(globalThis);
