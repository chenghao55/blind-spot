'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createMockProvider}=require('../commander/mock-provider.js');
const {createPromptRequest}=require('./commander-prompt.cjs');
const {configError}=require('./config.cjs');
const MAX_FIXTURE_BYTES=128*1024;
function createConfiguredProvider(config,{baseDir=path.resolve(__dirname,'..'),fetchImpl=globalThis.fetch,credentialEnv=process.env,now}={}){
 try{
  if(config.provider==='off'){
   if(config.mockFixture)throw configError();
   return Object.freeze({decide:()=>Promise.reject(configError())});
  }
  if(config.provider==='gemini'){
   const {createGeminiProvider}=require('./gemini-provider.cjs');
   return createGeminiProvider({enabled:config.liveEnabled,freeTierConfirmed:config.freeTierConfirmed,
    apiKey:config.liveEnabled?credentialEnv.GEMINI_API_KEY:undefined,fetchImpl,now,
    timeoutMs:Math.min(30000,config.providerTimeoutMs),maxRequests:config.maxRequests});
  }
  if(config.provider!=='mock')throw configError();
  let decisions=[];
  if(config.mockFixture){
   const file=path.resolve(baseDir,config.mockFixture);
   if(path.extname(file).toLowerCase()!=='.json'||fs.statSync(file).size>MAX_FIXTURE_BYTES)throw configError();
   const data=fs.readFileSync(file);if(data.length>MAX_FIXTURE_BYTES)throw configError();
   decisions=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
  }
  const mock=createMockProvider({decisions});
  return Object.freeze({decide(context,signal){
   // All drivers share a server-owned system/context split. Mock intentionally
   // consumes only explicit fixtures, never synthesizing tactics from the prompt.
   const request=createPromptRequest(context);return mock.decide(request.context,signal);
  }});
 }catch{throw configError();}
}
module.exports={createConfiguredProvider,MAX_FIXTURE_BYTES};
