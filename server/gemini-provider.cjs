'use strict';
const {createPromptRequest}=require('./commander-prompt.cjs');
const {parseDecision}=require('../commander/order-validator.js');
const {validateDecisionRequest}=require('./request-schema.cjs');
const MODEL='gemini-3.5-flash-lite';
const ENDPOINT='https://generativelanguage.googleapis.com/v1beta/models/'+MODEL+':generateContent';
const failure=(kind,retryAfterMs)=>Object.assign(new Error(kind),{kind,...(retryAfterMs===undefined?{}:{retryAfterMs})});
const obj=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const str={type:'string'},num={type:'number'},room={roomId:str},point=obj({x:num,y:num});
const targets={MOVE:obj({...room,position:point},['roomId']),SEARCH:obj(room),GUARD:obj({...room,x:num,y:num}),
 INVESTIGATE:obj({clueId:str}),PATROL:obj({...room,radius:{type:'integer',minimum:0}}),IDLE:{type:'null'}};
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
// Avoid grammar expansion of 128 union items; the prompt/parser enforce the 128 cap.
const DECISION_SCHEMA=freeze(obj({tacticalIntent:str,orders:{type:'array',items:{anyOf:Object.entries(targets).map(([type,target])=>obj({enemyId:str,type:{type:'string',enum:[type]},target}))}}}));
function usageFrom(meta){
 if(meta===undefined)return undefined;
 if(!meta||typeof meta!=='object'||Array.isArray(meta))throw failure('MALFORMED_RESPONSE');
 const keys=['promptTokenCount','candidatesTokenCount','thoughtsTokenCount','totalTokenCount'];
 for(const k of keys)if(meta[k]!==undefined&&(!Number.isSafeInteger(meta[k])||meta[k]<0))throw failure('MALFORMED_RESPONSE');
 const usage={};if(meta.promptTokenCount!==undefined)usage.inputTokens=meta.promptTokenCount;
 // A missing thought count is unknown, not zero. Never fabricate total/output.
 if(meta.candidatesTokenCount!==undefined&&meta.thoughtsTokenCount!==undefined){
  usage.outputTokens=meta.candidatesTokenCount+meta.thoughtsTokenCount;
  if(!Number.isSafeInteger(usage.outputTokens))throw failure('MALFORMED_RESPONSE');
 }
 if(meta.totalTokenCount!==undefined)usage.totalTokens=meta.totalTokenCount;
 return Object.keys(usage).length?Object.freeze(usage):undefined;
}
function createGeminiProvider({enabled=false,freeTierConfirmed=false,apiKey,fetchImpl=globalThis.fetch,timeoutMs=30000,maxRequests=45,now=()=>Date.now()}={}){
 if(typeof enabled!=='boolean'||typeof freeTierConfirmed!=='boolean'||typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000||
  !Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>45||typeof now!=='function'||enabled&&(!freeTierConfirmed||typeof apiKey!=='string'||!apiKey||apiKey.length>512||/[\s\x00-\x1f\x7f]/.test(apiKey)))throw failure('CONFIG');
 const sessions=new Map();let busy=false,paused=false,lastStart=-Infinity;
 return Object.freeze({decide(context,signal,metadata={}){
  if(!enabled||!freeTierConfirmed||paused)return Promise.reject(failure('CONFIG'));
  if(signal!==undefined&&(!signal||typeof signal.addEventListener!=='function'||typeof signal.removeEventListener!=='function'||typeof signal.aborted!=='boolean'))return Promise.reject(failure('CONFIG'));
  if(signal?.aborted)return Promise.reject(failure('CANCELLED'));
  const clean=validateDecisionRequest({requestId:'gemini',context});if(!clean.ok)return Promise.reject(failure('CONFIG'));
  const session=clean.context.sessionId,count=sessions.get(session)||0;
  if(count>=maxRequests||!sessions.has(session)&&sessions.size>=128)return Promise.reject(failure('BUDGET_EXHAUSTED'));
  if(busy||now()-lastStart<10000)return Promise.reject(failure('RATE_LIMIT',Math.max(1,10000-(now()-lastStart))));
  const prompt=createPromptRequest(clean.context);
  const body=JSON.stringify({systemInstruction:{parts:[{text:prompt.system}]},contents:[{role:'user',parts:[{text:JSON.stringify(prompt.context)}]}],
   generationConfig:{candidateCount:1,thinkingConfig:{thinkingLevel:'MINIMAL',includeThoughts:false},maxOutputTokens:4096,responseMimeType:'application/json',responseJsonSchema:DECISION_SCHEMA}});
  // Complete serialized input cap is bytes, not an unsupported token estimate.
  if(Buffer.byteLength(body)>65536)return Promise.reject(failure('CONFIG'));
  sessions.set(session,count+1);busy=true;lastStart=now();
  return new Promise((resolve,reject)=>{
   const controller=new AbortController();let settled=false,timer,activeReader;
   const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);if(activeReader)Promise.resolve(activeReader.cancel()).catch(()=>{});signal?.removeEventListener('abort',abort);controller.abort();busy=false;if(error)reject(error);else resolve(value);};
   const abort=()=>finish(failure('CANCELLED'));signal?.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>finish(failure('TIMEOUT')),timeoutMs);
   Promise.resolve().then(()=>settled?null:fetchImpl(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},body,signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'})).then(async response=>{
    if(settled)return;
    if(!response.ok){
     const kind=[401,403].includes(response.status)?'AUTH':response.status===429?'RATE_LIMIT':[400,404].includes(response.status)?'CONFIG':response.status>=500?'SERVER_ERROR':'MALFORMED_RESPONSE';
     if(['AUTH','CONFIG','RATE_LIMIT'].includes(kind))paused=true;
     const header=response.headers.get('retry-after');let delay;
     if(kind==='RATE_LIMIT'){
      const ms=header&&/^\d+$/.test(header)?Number(header)*1000:header?Math.max(0,Date.parse(header)-now()):60000;
      delay=Number.isSafeInteger(ms)&&ms>=0?Math.max(60000,ms):60000;
     }
     // Never read or expose upstream error bodies (may echo credentials/context).
     await response.body?.cancel();throw failure(kind,delay);
    }
    if(!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||Number(response.headers.get('content-length'))>262144)throw failure('MALFORMED_RESPONSE');
    if(!response.body?.getReader)throw failure('MALFORMED_RESPONSE');
    const reader=response.body.getReader(),chunks=[];activeReader=reader;let size=0;
    try{while(true){const {value,done}=await reader.read();if(settled)return;if(done)break;size+=value.byteLength;
     if(size>262144){await reader.cancel();throw failure('MALFORMED_RESPONSE');}chunks.push(value);}}
    finally{activeReader=undefined;reader.releaseLock();}
    let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw failure('MALFORMED_RESPONSE');}
    const candidates=data?.candidates,c=candidates?.[0];
    if(data?.promptFeedback?.blockReason||!Array.isArray(candidates)||candidates.length!==1||c.finishReason!=='STOP'||!Array.isArray(c.content?.parts)||!c.content.parts.length||
     c.content.parts.some(p=>!p||typeof p.text!=='string'||p.thought!==undefined&&p.thought!==false||p.thoughtSignature!==undefined&&typeof p.thoughtSignature!=='string'||Object.keys(p).some(k=>!['text','thought','thoughtSignature'].includes(k))))throw failure('MALFORMED_RESPONSE');
    // Stateless calls ignore opaque signatures; never retain/replay private metadata.
    const parsed=parseDecision(c.content.parts.map(p=>p.text).join(''));if(!parsed.ok)throw failure('MALFORMED_RESPONSE');
    const usage=usageFrom(data.usageMetadata);if(settled)return;
    if(usage&&typeof metadata.onUsage==='function'){try{metadata.onUsage(usage);}catch{}}
    finish(null,parsed.decision);
   }).catch(error=>{if(!settled)finish(failure(['CONFIG','AUTH','RATE_LIMIT','MALFORMED_RESPONSE','SERVER_ERROR'].includes(error?.kind)?error.kind:'NETWORK',error?.retryAfterMs));});
  });
 }});
}
module.exports={createGeminiProvider,usageFrom,DECISION_SCHEMA,MODEL,ENDPOINT};
