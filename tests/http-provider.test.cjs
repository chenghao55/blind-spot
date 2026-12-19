'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHttpProvider}=require('../commander/http-provider.js');
const origin='http://127.0.0.1:8787',empty={tacticalIntent:'',orders:[]};
const response=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json',...headers}});
const fail=kind=>e=>e.name==='CommanderTransportError'&&e.kind===kind&&e.message===kind;
test('HTTP provider sends only JSON context/ID without credentials and verifies correlation plus partial output',async()=>{
 let sent;const p=createHttpProvider({origin,fetchImpl:async(url,options)=>{sent={url,options};return response({requestId:'bound',decision:{tacticalIntent:'fixture',orders:[{enemyId:'e',type:'INVALID',target:null}]}});}});
 const c=Object.freeze({schemaVersion:1});const r=await p.decide(c,undefined,{requestId:'bound'});assert.equal(r.orders[0].type,'INVALID');
 assert.equal(sent.url,origin+'/api/commander/decide');assert.deepEqual(JSON.parse(sent.options.body),{requestId:'bound',context:c});
 assert.equal(sent.options.credentials,'omit');assert.equal(sent.options.redirect,'error');assert.equal(sent.options.mode,'same-origin');assert.deepEqual(sent.options.headers,{'Content-Type':'application/json'});
 for(const value of [{requestId:'wrong',decision:empty},{requestId:'bound',decision:empty,debug:'private'},{requestId:'bound',decision:{bad:true}}]){
  const bad=createHttpProvider({origin,fetchImpl:async()=>response(value)});await assert.rejects(bad.decide(c,undefined,{requestId:'bound'}),fail('MALFORMED_RESPONSE'));
 }
});
test('factory rejects remote/cross-origin/userinfo/path/file endpoints and validates request budget',async()=>{
 for(const options of [{origin:'file:///'},{origin:'https://example.com'},{origin,baseUrl:'http://example.com'},
  {origin,baseUrl:origin+'/other'},{origin,baseUrl:'http://user:pass@127.0.0.1:8787'},{origin,baseUrl:origin+'/?x=1'},{origin,timeoutMs:0}])assert.throws(()=>createHttpProvider(options),fail('CONFIG'));
 let calls=0;const p=createHttpProvider({origin,fetchImpl:async()=>{calls++;return response({});}});
 await assert.rejects(p.decide({text:'x'.repeat(131072)}),fail('CONFIG'));assert.equal(calls,0);
});
test('HTTP error mapping sanitizes raw messages and honors both body delay and Retry-After',async()=>{
 for(const [status,value,kind] of [[503,{error:{code:'BUDGET_EXHAUSTED'}},'BUDGET_EXHAUSTED'],[503,{error:{code:'AUTH',message:'private'}},'AUTH'],[503,{error:{code:'CONFIG'}},'CONFIG'],[404,{},'CONFIG'],[503,{},'SERVER_ERROR'],[504,{},'TIMEOUT'],[401,{},'AUTH']]){
  const p=createHttpProvider({origin,fetchImpl:async()=>response(value,status)});await assert.rejects(p.decide({}),fail(kind));
 }
 for(const [header,body,expected] of [['4',3500,4000],['Thu, 01 Jan 1970 00:00:05 GMT',2000,4000],['invalid',7000,7000]]){
  const p=createHttpProvider({origin,dateNow:()=>1000,fetchImpl:async()=>response({error:{code:'RATE_LIMIT',retryAfterMs:body,message:'secret'}},429,{'Retry-After':header})});
  await assert.rejects(p.decide({}),e=>fail('RATE_LIMIT')(e)&&e.retryAfterMs===expected&&!JSON.stringify(e).includes('secret'));
 }
 const down=createHttpProvider({origin,fetchImpl:()=>Promise.reject(Error('private network error'))});await assert.rejects(down.decide({}),fail('NETWORK'));
});
test('response byte/encoding/type boundaries are enforced without unbounded text reads',async()=>{
 const cases=[()=>new Response('private',{headers:{'Content-Type':'text/html'}}),
 ()=>new Response(new Uint8Array([255]),{headers:{'Content-Type':'application/json'}}),
 ()=>response({},200,{'Content-Length':'999999'}),()=>new Response(' '.repeat(132097),{headers:{'Content-Type':'application/json'}})];
 for(const make of cases){const p=createHttpProvider({origin,fetchImpl:async()=>make()});await assert.rejects(p.decide({}),fail('MALFORMED_RESPONSE'));}
});
test('abort/timeout settle independently of a fetch ignoring abort, remove listeners and ignore late errors',async()=>{
 let finish,timer;const abort=new AbortController();
 const p=createHttpProvider({origin,fetchImpl:()=>new Promise((_resolve,reject)=>finish=reject),setTimer:fn=>(timer=fn,1),clearTimer:()=>{}});
 const pending=p.decide({},abort.signal);await Promise.resolve();abort.abort();await assert.rejects(pending,fail('CANCELLED'));finish(Error('late private'));await Promise.resolve();
 const q=createHttpProvider({origin,fetchImpl:()=>new Promise(()=>{}),setTimer:fn=>(timer=fn,1),clearTimer:()=>{}});
 const timed=q.decide({});timer();await assert.rejects(timed,fail('TIMEOUT'));
 const pre=new AbortController();pre.abort();let calls=0;
 await assert.rejects(createHttpProvider({origin,fetchImpl:()=>{calls++;}}).decide({},pre.signal),fail('CANCELLED'));assert.equal(calls,0);
});

test('validated optional usage is copied into a trusted diagnostic callback; callback errors cannot fail gameplay',async()=>{
 const make=()=>createHttpProvider({origin,fetchImpl:async()=>response({requestId:'r',decision:empty,usage:{inputTokens:2,outputTokens:3,totalTokens:5}})});
 let usage;assert.deepEqual(await make().decide({},undefined,{requestId:'r',onUsage:v=>usage=v}),empty);assert.equal(usage.totalTokens,5);assert.ok(Object.isFrozen(usage));
 assert.deepEqual(await make().decide({},undefined,{requestId:'r',onUsage:()=>{throw Error('diagnostics unavailable')}}),empty);
});
