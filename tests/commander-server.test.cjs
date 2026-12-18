'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {createCommanderServer,MAX_BODY_BYTES}=require('../server/commander-server.cjs');
const {validateDecisionRequest}=require('../server/request-schema.cjs');
const {createCurrentState}=require('../commander/current-state.js');
const {buildCommanderContext}=require('../commander/context-builder.js');
function input(){
 const memory=createCurrentState({sessionId:'s',floorEpoch:'f',floorMap:{floorId:'1',rooms:[{id:'0',neighbors:['1']},{id:'1',neighbors:['0']}],exits:[]},
  enemies:[{enemyId:'e',position:{roomId:'0',x:150,y:150},hp:50,alive:true,task:null,behavior:'FALLBACK_PATROL'}]});
 memory.applyReport({eventId:'sight',sessionId:'s',floorEpoch:'f',enemyId:'e',timestamp:100,
  payload:{type:'PLAYER_SPOTTED',observation:{position:{roomId:'0',x:170,y:150},observedAt:100}}},1000);
 memory.applyReport({eventId:'sound',sessionId:'s',floorEpoch:'f',enemyId:'e',timestamp:200,
  payload:{type:'SOUND_DETECTED',clue:{clueId:'c',soundType:'DASH',detectedAt:200,estimatedPosition:{roomId:'0',x:160,y:150}}}},1000);
 const built=buildCommanderContext(memory,{triggerReasons:['MANUAL']});assert.equal(built.ok,true);
 return {requestId:'opaque "測試" request',context:structuredClone(built.context)};
}
async function serve(t,options){
 const server=createCommanderServer(options);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});return server.address().port;
}
function call(port,{body=JSON.stringify(input()),headers={},method='POST',path='/api/commander/decide',chunks}={}){
 return new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port,path,method,headers:{'Content-Type':'application/json',...(chunks?{}:{'Content-Length':Buffer.byteLength(body)}),...headers}},res=>{
   const data=[];res.on('data',c=>data.push(c));res.on('end',()=>{const text=Buffer.concat(data).toString('utf8');resolve({status:res.statusCode,headers:res.headers,text,json:text?JSON.parse(text):null});});res.on('error',reject);
  });req.on('error',reject);if(chunks){chunks.forEach(c=>req.write(c));req.end();}else req.end(body);
 });
}
test('strict request schema accepts actual immutable ContextBuilder output including omitted counts',()=>{
 const r=input();r.context.omitted.recentEvents=3;const result=validateDecisionRequest(r);assert.equal(result.ok,true);assert.deepEqual(result.context,r.context);assert.ok(Object.isFrozen(result.context.clues[0]));
 r.context.enemies[0].hp=1;assert.equal(result.context.enemies[0].hp,50);
 const reordered=input();reordered.context=Object.fromEntries(Object.entries(reordered.context).reverse());assert.equal(validateDecisionRequest(reordered).ok,true);
});
test('schema rejects unknown/hidden fields, invalid semantics, stale scope data, ages and excessive bounds',()=>{
 const mutations=[r=>r.apiKey='secret',r=>r.context.player.hp=20,r=>r.context.hiddenPosition={x:0,y:0},r=>r.context.enemies[0].inventory=[],
  r=>r.context.recentEvents[0].floorEpoch='old',r=>r.context.clues[0].estimatedPosition.x=300,r=>r.context.clues[0].ageMs=0,
  r=>r.context.schemaVersion=2,r=>r.context.player.status='LOST',r=>r.context.omitted.clues=-1,r=>r.context.snapshotAt=-1,
  r=>r.context.observers=[],r=>r.context.validationFeedback=[{code:'BAD',message:'raw private text'}],r=>r.context.previousTacticalIntent='x'.repeat(501),
  r=>r.context.triggerReasons=['MANUAL','MANUAL'],r=>r.context.enemies[0].hp=null,r=>r.requestId='x'.repeat(513),r=>r.context.debug='x'.repeat(65536)];
 for(const mutate of mutations){const r=input();mutate(r);assert.equal(validateDecisionRequest(r).ok,false,mutate.toString());}
});
test('loopback HTTP endpoint returns correlated offline mock output without credentials or network provider',async t=>{
 let received;const port=await serve(t,{provider:{decide:async context=>{received=context;return {tacticalIntent:'fixture',orders:[{enemyId:'e',type:'IDLE',target:null}, {enemyId:'missing',type:'INVALID',target:null}]};}}});
 const r=input(),response=await call(port,{body:JSON.stringify(r)});assert.equal(response.status,200);assert.equal(response.json.requestId,r.requestId);assert.equal(response.json.decision.orders.length,2);
 assert.deepEqual(received,r.context);assert.ok(Object.isFrozen(received));assert.equal(response.headers['cache-control'],'no-store');
 const defaultPort=await serve(t);assert.deepEqual((await call(defaultPort)).json.decision,{tacticalIntent:'',orders:[]});
});
test('HTTP boundary rejects wrong route/method/media/origin/host before provider invocation',async t=>{
 let calls=0;const port=await serve(t,{provider:{decide:async()=>{calls++;return {tacticalIntent:'',orders:[]};}}});
 for(const [options,status] of [[{path:'/private'},404],[{method:'GET'},405],[{headers:{'Content-Type':'text/plain'}},415],
  [{headers:{'Content-Encoding':'gzip'}},415],[{headers:{Origin:'http://evil.invalid'}},403],[{headers:{Origin:'null'}},403],
  [{headers:{Host:'evil.invalid'}},421],[{headers:{'Sec-Fetch-Site':'cross-site'}},403]]){
  const r=await call(port,options);assert.equal(r.status,status);assert.ok(r.json.error.code);assert.equal(r.headers['access-control-allow-origin'],undefined);
 }
 assert.equal(calls,0);assert.equal((await call(port,{method:'GET'})).headers.allow,'POST');
 assert.equal((await call(port,{headers:{Origin:`http://127.0.0.1:${port}`}})).status,200);
});
test('strict JSON, UTF-8, content-length and actual chunked bytes are bounded',async t=>{
 let calls=0;const port=await serve(t,{provider:{decide:async()=>{calls++;return {tacticalIntent:'',orders:[]};}}});
 for(const body of ['', '{"secret":', Buffer.from([0xff]),'null','[]',JSON.stringify({...input(),unknown:'private'})])assert.equal((await call(port,{body})).status,400);
 assert.equal((await call(port,{body:'x'.repeat(MAX_BODY_BYTES+1),headers:{'Content-Length':String(MAX_BODY_BYTES+1)}})).status,413);
 assert.equal((await call(port,{headers:{'Transfer-Encoding':'chunked'},chunks:[Buffer.alloc(65536,32),Buffer.alloc(65536,32),Buffer.from('x')]})).status,413);
 assert.equal(calls,0);
 const base=JSON.stringify(input());const exact=base+' '.repeat(MAX_BODY_BYTES-Buffer.byteLength(base));
 assert.equal((await call(port,{body:exact})).status,200);
 assert.equal((await call(port,{body:'測'.repeat(50000)})).status,413);
});
test('provider errors and malformed envelopes are sanitized; rate delay survives with no raw errors',async t=>{
 const cases=[['AUTH',503],['CONFIG',503],['NETWORK',503],['TIMEOUT',504],['RATE_LIMIT',429],['MALFORMED_RESPONSE',502],['mystery',503]];
 for(const [kind,status] of cases){const port=await serve(t,{provider:{decide:()=>Promise.reject({kind,message:'private secret key',authorization:'Bearer secret',retryAfterMs:3500})}});
  const r=await call(port);assert.equal(r.status,status);assert.equal(r.json.error.code,kind==='mystery'?'SERVER_ERROR':kind);assert.equal(r.text.includes('secret'),false);
  if(kind==='RATE_LIMIT'){assert.equal(r.headers['retry-after'],'4');assert.equal(r.json.error.retryAfterMs,3500);}else assert.equal(r.json.error.retryAfterMs,undefined);
 }
 const port=await serve(t,{provider:{decide:async()=>({tacticalIntent:'private',orders:[],extra:'secret'})}});assert.equal((await call(port)).json.error.code,'MALFORMED_RESPONSE');
});
test('provider timeout aborts once and discards a noncooperative late rejection',async t=>{
 let rejectLate,aborts=0;const port=await serve(t,{providerTimeoutMs:30,provider:{decide:(_c,signal)=>{signal.addEventListener('abort',()=>aborts++);return new Promise((_resolve,reject)=>rejectLate=reject);}}});
 const r=await call(port);assert.equal(r.status,504);assert.equal(r.json.error.code,'TIMEOUT');assert.equal(aborts,1);rejectLate(Error('late secret'));await new Promise(resolve=>setImmediate(resolve));
});
test('slow body deadline is bounded and client disconnect aborts provider work', {timeout:10000},async t=>{
 const slowPort=await serve(t,{readTimeoutMs:30});
 const r=await new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:slowPort,path:'/api/commander/decide',method:'POST',headers:{'Content-Type':'application/json','Content-Length':'1'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);req.flushHeaders();});assert.equal(r,408);
 let signal,begin;const started=new Promise(resolve=>begin=resolve);let aborted;const cancelled=new Promise(resolve=>aborted=resolve);
 const port=await serve(t,{provider:{decide:(_c,s)=>{signal=s;s.addEventListener('abort',aborted,{once:true});begin();return new Promise(()=>{});}}});
 const req=http.request({hostname:'127.0.0.1',port,path:'/api/commander/decide',method:'POST',headers:{'Content-Type':'application/json'}},res=>res.resume());req.on('error',()=>{});req.end(JSON.stringify(input()));
 await started;req.destroy();await cancelled;assert.equal(signal.aborted,true);
});

test('raw malformed framing and oversized headers receive only fixed parser errors',async t=>{
 const net=require('node:net'),port=await serve(t);
 for(const packet of ['BROKEN secret request\r\n\r\n',`GET / HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nX-Large: ${'secret'.repeat(2000)}\r\n\r\n`]){
  const response=await new Promise((resolve,reject)=>{const socket=net.connect(port,'127.0.0.1',()=>socket.end(packet));let data='';socket.on('data',c=>data+=c);socket.on('end',()=>resolve(data));socket.on('error',reject);});
  assert.ok(response.startsWith('HTTP/1.1 400'));assert.equal(response.includes('secret'),false);
 }
});
