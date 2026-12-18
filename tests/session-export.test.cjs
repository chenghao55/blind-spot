'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createSessionLog}=require('../commander/session-log.js');
const {buildSessionExport,downloadSession,renderSettlement}=require('../commander/settlement-view.js');
function session(options={}) {
 const log=createSessionLog({sessionId:'s/unsafe:路徑',startedAt:'2026-12-18T10:00:00.000Z',...options});
 for(let i=0;i<3;i++) {
  const floorEpoch='f'+i;log.beginFloor({floorEpoch,floorId:String(3-i),enemyIds:['e'],startedAt:i*100});
  log.appendReport({sessionId:'s/unsafe:路徑',floorEpoch,eventId:'report'+i,enemyId:'e',timestamp:i*100,payload:{type:'ENEMY_DAMAGED',previousHp:50,currentHp:40},authorization:'secret',hiddenPlayer:{hp:17}});
  log.appendDiagnostic({sessionId:'s/unsafe:路徑',floorEpoch,recordId:'d'+i,timestamp:i*100,kind:'CONTROL',data:{mode:'mock',transport:'local',automatic:true,apiKey:'secret'}});
 }
 return log;
}
function browser() {
 const calls={removed:0,clicks:0,revoked:[],blobs:[],timers:[]};
 const anchor={remove(){calls.removed++;},click(){calls.clicks++;}};
 return {calls,anchor,Blob,URL:{createObjectURL(blob){calls.blobs.push(blob);return 'blob:fixture';},revokeObjectURL(url){calls.revoked.push(url);}},document:{createElement(tag){assert.equal(tag,'a');return anchor;},body:{appendChild(a){assert.equal(a,anchor);}}},setTimeout(fn,delay){assert.equal(delay,1000);calls.timers.push(fn);}};
}
test('session export preserves version/result/all floor segments and sanitized records as UTF-8 JSON',()=>{
 const log=session();log.close('VICTORY');const before=log.snapshot(),archive=buildSessionExport(before);
 assert.equal(archive.ok,true);assert.deepEqual(JSON.parse(archive.json),before);
 assert.equal(JSON.parse(archive.json).floors.length,3);assert.equal(JSON.parse(archive.json).records.length,3);
 assert.equal(archive.json.includes('secret'),false);assert.equal(archive.json.includes('hiddenPlayer'),false);
 assert.equal(Buffer.from(archive.json,'utf8').toString('utf8'),archive.json);
 assert.match(archive.filename,/^blind-spot-[a-zA-Z0-9_-]+\.json$/);assert.equal(archive.filename.includes('/'),false);
 before.records.length=0;assert.equal(JSON.parse(archive.json).records.length,3);
});
test('session export includes retention counters and complete retained data beyond settlement display caps',()=>{
 const log=session({maxRecords:2});log.close('GAME_OVER');const archive=buildSessionExport(log.snapshot()),data=JSON.parse(archive.json);
 assert.equal(data.result,'GAME_OVER');assert.equal(data.floors.length,3);assert.equal(data.dropped,4);assert.equal(data.accepted,6);assert.equal(data.records.length+data.diagnostics.length,2);
 const larger=session();larger.close();const snapshot=larger.snapshot();snapshot.diagnostics=Array.from({length:80},(_,i)=>({kind:'CONTROL',floorEpoch:'f0',timestamp:i,data:{note:'完整中文'.repeat(3000)}}));
 const full=buildSessionExport(snapshot);assert.equal(JSON.parse(full.json).diagnostics.length,80);assert.ok(full.json.length>800000);assert.equal(full.json.includes('顯示已截斷'),false);
});
test('session export rejects open/missing/unserializable data with fixed errors and no download',()=>{
 const b=browser(),log=session();assert.equal(downloadSession(null,b).code,'NO_SESSION');assert.equal(downloadSession(log,b).code,'SESSION_OPEN');assert.equal(b.calls.blobs.length,0);
 log.close();const snapshot=log.snapshot();snapshot.records.push(snapshot);assert.equal(buildSessionExport(snapshot).code,'SERIALIZATION_FAILED');
 assert.equal(downloadSession({snapshot(){throw Error('private details');}},b).code,'SERIALIZATION_FAILED');
 assert.equal(buildSessionExport({...log.snapshot(),schemaVersion:2}).code,'SERIALIZATION_FAILED');
 assert.equal(renderSettlement(null).includes('export-session'),false);assert.ok(renderSettlement(log.snapshot()).includes('export-session'));
});
test('browser session download uses JSON Blob, safe filename, removes anchor and defers URL revocation',async()=>{
 const log=session();log.close('GAME_OVER');const b=browser();
 assert.deepEqual(downloadSession(log,b),{ok:true,code:'DOWNLOAD_STARTED'});
 assert.equal(b.calls.clicks,1);assert.equal(b.calls.removed,1);assert.equal(b.anchor.hidden,true);assert.equal(b.anchor.href,'blob:fixture');assert.match(b.anchor.download,/\.json$/);
 assert.equal(b.calls.blobs[0].type,'application/json;charset=utf-8');assert.deepEqual(JSON.parse(await b.calls.blobs[0].text()),log.snapshot());
 assert.equal(b.calls.revoked.length,0);b.calls.timers[0]();assert.deepEqual(b.calls.revoked,['blob:fixture']);
 downloadSession(log,b);b.calls.timers[1]();assert.equal(b.calls.removed,2);assert.equal(b.calls.revoked.length,2);
});
test('browser session download cleans up on click/scheduling failure and remains retryable',()=>{
 const log=session();log.close();const b=browser();
 b.anchor.click=()=>{throw Error('private browser detail');};assert.deepEqual(downloadSession(log,b),{ok:false,code:'DOWNLOAD_FAILED'});assert.equal(b.calls.removed,1);assert.equal(b.calls.revoked.length,1);
 b.anchor.click=()=>{};b.setTimeout=()=>{throw Error('unavailable');};assert.equal(downloadSession(log,b).code,'DOWNLOAD_FAILED');assert.equal(b.calls.removed,2);assert.equal(b.calls.revoked.length,2);
 assert.equal(downloadSession(log,{Blob:null}).code,'DOWNLOAD_FAILED');
});
