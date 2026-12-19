'use strict';
(function(root){
 const transient=new Set(['TIMEOUT','NETWORK','RATE_LIMIT','MALFORMED_RESPONSE','SERVER_ERROR']);
 const neutral=new Set(['CANCELLED','PAUSED','INACTIVE','STALE_SCOPE','STALE_REQUEST','OFF','IN_FLIGHT','COOLDOWN']);
 function classifyFailure(input){
  try{
   let kind=input?.kind||input?.code;
   if(['INVALID_ENVELOPE','INVALID_RESPONSE'].includes(kind))kind='MALFORMED_RESPONSE';
   if(['INVALID_CONTEXT','CONTEXT_TOO_LARGE'].includes(kind))kind='CONFIG';
   if(!transient.has(kind)&&!neutral.has(kind)&&!['AUTH','CONFIG','BUDGET_EXHAUSTED'].includes(kind))kind='SERVER_ERROR';
   const delay=input?.retryAfterMs;
   return {kind,...(kind==='RATE_LIMIT'&&Number.isSafeInteger(delay)&&delay>=0?{retryAfterMs:delay}:{})};
  }catch{return {kind:'SERVER_ERROR'};}
 }
 function createFailurePolicy(options={}){
  if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['retryInitialMs','retryMaxMs','maxRetries'].includes(k)))throw TypeError('failure policy config');
  const {retryInitialMs=2000,retryMaxMs=30000,maxRetries=5}=options;
  if(![retryInitialMs,retryMaxMs].every(n=>Number.isFinite(n)&&n>0&&n<=3600000)||retryMaxMs<retryInitialMs||!Number.isSafeInteger(maxRetries)||maxRetries<0||maxRetries>10)throw TypeError('failure policy config');
  let failures=0,retryAt=null,suspended=false,kind=null;
  return Object.freeze({
   record(input,at){
    if(!Number.isFinite(at)||at<0||at>Number.MAX_SAFE_INTEGER)throw TypeError('failure wall time');
    const error=classifyFailure(input);if(neutral.has(error.kind))return;
    kind=error.kind;failures=Math.min(failures+1,maxRetries+1);
    suspended=['AUTH','CONFIG','BUDGET_EXHAUSTED'].includes(kind)||failures>maxRetries;
    retryAt=suspended?null:Math.min(Number.MAX_SAFE_INTEGER,at+Math.max(Math.min(retryMaxMs,retryInitialMs*2**(failures-1)),error.retryAfterMs||0));
   },
   reset(){failures=0;retryAt=null;suspended=false;kind=null;},
   snapshot:()=>({kind,failures,retryAt,suspended})
  });
 }
 const api=Object.freeze({classifyFailure,createFailurePolicy});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.BlindSpotFailurePolicy=api;
})(globalThis);
