'use strict';
(function(root){
 const {parseDecision}=typeof module==='object'&&module.exports?require('./order-validator.js'):root.BlindSpotOrderValidator;
 let serial=0;const LIMIT=132096;
 const failure=(kind,retryAfterMs)=>Object.assign(new Error(kind),{name:'CommanderTransportError',kind,...(retryAfterMs===undefined?{}:{retryAfterMs})});
 function createHttpProvider({origin=root.location?.origin,baseUrl=origin,fetchImpl=root.fetch,timeoutMs=30000,getAccessCode=()=>'',
   setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),dateNow=()=>Date.now()}={}){
  let endpoint;
  try{const here=new URL(origin),base=new URL(baseUrl);
   const localHttp=here.protocol==='http:'&&['127.0.0.1','localhost'].includes(here.hostname);
   const remoteHttps=here.protocol==='https:'&&Boolean(here.hostname);
   if((!localHttp&&!remoteHttps)||base.origin!==here.origin||
    base.username||base.password||base.pathname!=='/'||base.search||base.hash||typeof fetchImpl!=='function'||
    !Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw Error();endpoint=base.origin+'/api/commander/decide';
  }catch{throw failure('CONFIG');}
  async function read(response){
   const declared=response.headers.get('content-length');if(declared!==null&&Number(declared)>LIMIT)throw failure('MALFORMED_RESPONSE');
   if(!response.body?.getReader)throw failure('MALFORMED_RESPONSE');
   const reader=response.body.getReader(),chunks=[];let size=0;
   try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>LIMIT){await reader.cancel();throw failure('MALFORMED_RESPONSE');}chunks.push(value);}
   }finally{reader.releaseLock();}
   const data=new Uint8Array(size);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}
   try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));}catch{throw failure('MALFORMED_RESPONSE');}
  }
  function errorCode(status,body){
   const allowed=['AUTH','CONFIG','BUDGET_EXHAUSTED','NETWORK','RATE_LIMIT','TIMEOUT','MALFORMED_RESPONSE','SERVER_ERROR'];
   if(allowed.includes(body?.error?.code))return body.error.code;
   return [401,403].includes(status)?'AUTH':status===429?'RATE_LIMIT':[408,504].includes(status)?'TIMEOUT':
    [400,404,405,413,415,421].includes(status)?'CONFIG':status>=500?'SERVER_ERROR':'MALFORMED_RESPONSE';
  }
  return Object.freeze({decide(context,signal,metadata={}){
   const requestId=metadata.requestId??`http-${++serial}`;
   let body;try{if(typeof requestId!=='string'||!requestId||requestId.length>512)throw Error();body=JSON.stringify({requestId,context});
    if(new TextEncoder().encode(body).length>131072)throw Error();}catch{return Promise.reject(failure('CONFIG'));}
   return new Promise((resolve,reject)=>{
    const controller=new AbortController();let settled=false,timer;
    const finish=(error,value)=>{if(settled)return;settled=true;clearTimer(timer);signal?.removeEventListener('abort',abort);controller.abort();if(error)reject(error);else resolve(value);};
    const abort=()=>finish(failure('CANCELLED'));
    if(signal!==undefined&&(!signal||typeof signal.addEventListener!=='function'||typeof signal.removeEventListener!=='function'||typeof signal.aborted!=='boolean')){finish(failure('CONFIG'));return;}
    if(signal?.aborted){abort();return;}signal?.addEventListener('abort',abort,{once:true});
    timer=setTimer(()=>finish(failure('TIMEOUT')),timeoutMs);
    const headers={'Content-Type':'application/json'};
    try{const code=typeof getAccessCode==='function'?getAccessCode():'';if(typeof code==='string'&&code)headers['X-Commander-Code']=code;}catch{}
    Promise.resolve().then(()=>settled?null:fetchImpl(endpoint,{method:'POST',headers,body,signal:controller.signal,
     credentials:'omit',mode:'same-origin',redirect:'error',cache:'no-store'})).then(async response=>{
     if(settled)return;
     const jsonType=/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'');
     if(!jsonType)throw failure(response.ok?'MALFORMED_RESPONSE':errorCode(response.status));
     const value=await read(response);if(settled)return;
     if(!response.ok){const code=errorCode(response.status,value);let delay;
      if(code==='RATE_LIMIT'){
       const raw=value?.error?.retryAfterMs,header=response.headers.get('retry-after');
       let ms=header&&/^\d+$/.test(header)?Number(header)*1000:header?Math.max(0,Date.parse(header)-dateNow()):NaN;
       const waits=[raw,ms].filter(n=>Number.isSafeInteger(n)&&n>=0);if(waits.length)delay=Math.max(...waits);
      }throw failure(code,delay);
     }
     if(!value||typeof value!=='object'||Array.isArray(value)||value.requestId!==requestId||!Object.hasOwn(value,'decision')||
      Object.keys(value).some(k=>!['requestId','decision','usage','provider'].includes(k)))throw failure('MALFORMED_RESPONSE');
     if(value.provider!==undefined&&!['mock','gemini'].includes(value.provider))throw failure('MALFORMED_RESPONSE');
     if(value.usage!==undefined&&(!value.usage||typeof value.usage!=='object'||Array.isArray(value.usage)||
      Object.entries(value.usage).some(([k,v])=>!['inputTokens','outputTokens','totalTokens'].includes(k)||!Number.isSafeInteger(v)||v<0)))throw failure('MALFORMED_RESPONSE');
     const parsed=parseDecision(value.decision);if(!parsed.ok)throw failure('MALFORMED_RESPONSE');
     if(value.usage!==undefined&&typeof metadata.onUsage==='function'){try{metadata.onUsage(Object.freeze({...value.usage}));}catch{}}
     if(value.provider!==undefined&&typeof metadata.onProvider==='function'){try{metadata.onProvider(value.provider);}catch{}}
     finish(null,parsed.decision);
    }).catch(error=>{if(!settled)finish(failure(error?.name==='CommanderTransportError'?error.kind:'NETWORK',error?.name==='CommanderTransportError'?error.retryAfterMs:undefined));});
   });
  }});
 }
 const api=Object.freeze({createHttpProvider});if(typeof module==='object'&&module.exports)module.exports=api;else root.BlindSpotHttpProvider=api;
})(globalThis);
