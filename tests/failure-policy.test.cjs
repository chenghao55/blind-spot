'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {classifyFailure,createFailurePolicy}=require('../commander/failure-policy.js');
test('typed errors and parser/config failures become sanitized fixed categories',()=>{
 for(const kind of ['TIMEOUT','NETWORK','RATE_LIMIT','AUTH','CONFIG','SERVER_ERROR','MALFORMED_RESPONSE'])assert.equal(classifyFailure({kind,message:'secret'}).kind,kind);
 assert.deepEqual(classifyFailure({code:'INVALID_ENVELOPE'}),{kind:'MALFORMED_RESPONSE'});
 assert.deepEqual(classifyFailure({code:'CONTEXT_TOO_LARGE'}),{kind:'CONFIG'});
 assert.deepEqual(classifyFailure(Error('secret')),{kind:'SERVER_ERROR'});
 assert.deepEqual(classifyFailure(new Proxy({}, {get(){throw Error('private')}})),{kind:'SERVER_ERROR'});
});
test('bounded exponential delays allow five retries then suspend; success/reset starts fresh',()=>{
 const p=createFailurePolicy();let at=0;
 for(const delay of [2000,4000,8000,16000,30000]){p.record({code:'NETWORK'},at);assert.equal(p.snapshot().retryAt,at+delay);at+=delay;}
 p.record({code:'NETWORK'},at);assert.equal(p.snapshot().suspended,true);assert.equal(p.snapshot().retryAt,null);
 p.reset();assert.deepEqual(p.snapshot(),{kind:null,failures:0,retryAt:null,suspended:false});
});
test('provider retry delay can exceed exponential cap but invalid delays cannot cause immediate retry',()=>{
 const p=createFailurePolicy();p.record({kind:'RATE_LIMIT',retryAfterMs:120000},100);assert.equal(p.snapshot().retryAt,120100);
 for(const retryAfterMs of [-1,NaN,Infinity,'12000',.5])assert.deepEqual(classifyFailure({kind:'RATE_LIMIT',retryAfterMs}),{kind:'RATE_LIMIT'});
 assert.deepEqual(classifyFailure({kind:'AUTH',retryAfterMs:2000}),{kind:'AUTH'});
});
test('cancellation preserves existing backoff; auth/config pause immediately and snapshots copy',()=>{
 const p=createFailurePolicy();p.record({kind:'NETWORK'},0);const before=p.snapshot();
 for(const code of ['CANCELLED','PAUSED','OFF','INACTIVE','STALE_SCOPE','IN_FLIGHT','COOLDOWN'])p.record({code},100);
 assert.deepEqual(p.snapshot(),before);const copy=p.snapshot();copy.failures=99;assert.equal(p.snapshot().failures,1);
 for(const kind of ['AUTH','CONFIG']){p.reset();p.record({kind},0);assert.equal(p.snapshot().suspended,true);}
});
test('invalid policy/time bounds reject and safe integer provider delays never overflow',()=>{
 for(const options of [{unknown:1},null,{retryInitialMs:0},{retryMaxMs:1},{maxRetries:-1},{maxRetries:1.5},{maxRetries:11}])assert.throws(()=>createFailurePolicy(options));
 const p=createFailurePolicy();assert.throws(()=>p.record({kind:'NETWORK'},-1));p.record({kind:'RATE_LIMIT',retryAfterMs:Number.MAX_SAFE_INTEGER},123);assert.equal(p.snapshot().retryAt,Number.MAX_SAFE_INTEGER);
});

test('session budget exhaustion suspends without automatic retry',()=>{
 const {createFailurePolicy,classifyFailure}=require('../commander/failure-policy.js');
 assert.equal(classifyFailure({kind:'BUDGET_EXHAUSTED'}).kind,'BUDGET_EXHAUSTED');
 const p=createFailurePolicy();p.record({kind:'BUDGET_EXHAUSTED'},0);
 assert.equal(p.snapshot().suspended,true);assert.equal(p.snapshot().retryAt,null);
});
