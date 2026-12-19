'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createSessionLog}=require('../commander/session-log.js');
const {buildSessionExport}=require('../commander/settlement-view.js');
const {boot}=require('./helpers/game-harness.cjs');
const metadata={buildVersion:'blind-spot-tactical-1',mapSeed:123,mapGenerator:'mulberry32-v1',sampleIntervalMs:1000,replay:false};
test('tactical metadata and records are copied, bounded, redacted and exported with terminal reasons',()=>{
 const log=createSessionLog({sessionId:'s',metadata:{...metadata,apiKey:'private'},maxRecords:2});
 log.beginFloor({floorEpoch:'f',floorId:'3',enemyIds:['e'],startedAt:0});
 const data={enemyId:'e',position:{roomId:'6',x:150,y:160,playerHP:99},task:{taskId:'t',order:{enemyId:'e',type:'SEARCH',target:{roomId:'6'}},status:'FAILED',progress:{phase:'FAILED',reason:'STUCK',visitedPoints:[0,1],searchPoints:[1,2,3,4,5],secret:'private'}},terminationReason:'STUCK',endedTask:null,apiKey:'private'};
 const append=(id,scope='f')=>log.appendDiagnostic({recordId:id,sessionId:'s',floorEpoch:scope,timestamp:1000,kind:'TACTICAL_STATE',data});
 assert.equal(append('one'),'ACCEPTED');data.position.x=200;
 assert.equal(log.snapshot().diagnostics[0].data.position.x,150);
 assert.equal(append('stale','old'),'STALE_SCOPE');assert.equal(append('two'),'ACCEPTED');assert.equal(append('three'),'ACCEPTED');
 assert.equal(log.snapshot().dropped,1);log.close('GAME_OVER');
 const out=JSON.parse(buildSessionExport(log.snapshot()).json);assert.deepEqual(out.metadata,metadata);
 assert.equal(JSON.stringify(out).includes('private'),false);
 assert.equal(out.diagnostics[0].data.task.progress.visitedCount,2);assert.equal(out.diagnostics[0].data.terminationReason,'STUCK');
 assert.equal(append('late'),'STALE_SCOPE');
});
test('map seed regenerates identical building independently of ambient random state',()=>{
 const run=boot();assert.equal(run("(()=>{const a=JSON.stringify(buildBuilding(123));for(let i=0;i<20;i++)Math.random();return a===JSON.stringify(buildBuilding(123))})()"),true);
 assert.equal(run("JSON.stringify(buildBuilding(123))!==JSON.stringify(buildBuilding(124))"),true);
});
test('shipped game exports map identity, moving task progress, replacement and completion without adding fields to model context',()=>{
 const run=boot();try{
 run("startGame();const f=floorNow(),e=f.enemies[0];f.furniture=[];Object.assign(e,center(6));Object.assign(game.player,{x:-1000,y:-1000});e.cooldown=999;const api=window.BlindSpotCommander;api.configure({mode:'mock'});e.taskExecution.assign({enemyId:e.id,type:'MOVE',target:{roomId:'6',position:{x:165,y:150}}});commanderFloor.pump();const taskId=e.taskExecution.getTask().taskId;");
 run("for(let i=0;i<35;i++){game.runTime+=.04;e.taskExecution.tick(.04);commanderFloor.pump();}");
 assert.equal(run("api.inspect().sessionLog.diagnostics.some(d=>d.kind==='TACTICAL_STATE'&&d.data.task?.taskId===taskId&&d.data.terminationReason==='COMPLETED')"),true);
 run("e.taskExecution.assign({enemyId:e.id,type:'IDLE',target:null});commanderFloor.pump();e.taskExecution.assign({enemyId:e.id,type:'GUARD',target:{roomId:'6',x:170,y:150}});commanderFloor.pump();");
 assert.equal(run("api.inspect().sessionLog.diagnostics.some(d=>d.kind==='TACTICAL_STATE'&&d.data.endedTask?.reason==='REPLACED')"),true);
 assert.equal(run("JSON.stringify(BlindSpotContextBuilder.buildCommanderContext(commanderFloor.memory).context).includes('mapSeed')"),false);
 run('finish(false)');const out=JSON.parse(run('BlindSpotSettlement.buildSessionExport(commanderSession.log.snapshot()).json'));
 assert.equal(out.metadata.mapSeed,run('game.mapSeed'));assert.ok(out.diagnostics.some(d=>d.kind==='TACTICAL_STATE'));
 assert.ok(out.diagnostics.some(d=>d.kind==='FLOOR_ENDED'&&d.data.reason==='GAME_OVER'));
 assert.ok(out.diagnostics.some(d=>d.kind==='TASK_ENDED'&&d.data.reason==='GAME_OVER'));
 }finally{run('menu()');}
});
