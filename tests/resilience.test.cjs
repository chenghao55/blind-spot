'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {bootLegacy:boot}=require('./helpers/game-harness.cjs');
const {createCurrentState}=require('../commander/current-state.js');
const {createEventPriority}=require('../commander/event-priority.js');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};

test('resilience compact priority facts preserve full-snapshot decisions, expiry and retained selection under flood',()=>{
 const scope={sessionId:'s',floorEpoch:'f'};
 const m=createCurrentState({...scope,floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:['a','b'].map(enemyId=>({enemyId,position:{roomId:'0',x:150,y:150},hp:50,alive:true,task:null,behavior:'FALLBACK_PATROL'}))});
 const full=createEventPriority(m.snapshot()),compact=createEventPriority(m.snapshotForPriority());let seq=0;
 const emit=(payload,at,enemyId='a')=>{const before=m.snapshot(),small=m.snapshotForPriority(),r={...scope,eventId:String(++seq),enemyId,timestamp:at,payload};assert.equal(m.applyReport(r,at),'ACCEPTED');full.observe(r,before,m.snapshot());compact.observe(r,small,m.snapshotForPriority());assert.deepEqual(compact.snapshot(),full.snapshot());};
 const sight=(x,at)=>({position:{roomId:'0',x,y:150},observedAt:at});
 emit({type:'PLAYER_SPOTTED',observation:sight(30,0)},0);
 emit({type:'PLAYER_SPOTTED',observation:sight(40,1)},1,'b');
 emit({type:'PLAYER_POSITION_UPDATED',observation:sight(100,2)},2);
 emit({type:'PLAYER_LOST',lastKnown:sight(100,2)},3);
 emit({type:'ENEMY_DIED'},4,'b');
 emit({type:'SOUND_DETECTED',clue:{clueId:'c',soundType:'DASH',detectedAt:5,estimatedPosition:{roomId:'0',x:50,y:60}}},5);
 emit({type:'LOCAL_SEARCH_COMPLETED',result:'COMPLETED'},6);
 m.advance(15005);assert.equal(m.snapshotForPriority().hasActiveClue,false);
 emit({type:'LOCAL_SEARCH_COMPLETED',result:'COMPLETED'},15005);
 const view=m.snapshotForPriority();view.player.lastKnown.position.x=299;assert.notEqual(m.snapshotForPriority().player.lastKnown.position.x,299);
 for(let i=0;i<6000;i++){
  const r={...scope,eventId:'flood'+i,enemyId:'a',timestamp:15006+i,payload:{type:'PLAYER_POSITION_UPDATED',observation:sight(i%299,15006+i)}};
  const before=m.snapshotForPriority();assert.equal(m.applyReport(r,15006+i),'ACCEPTED');compact.observe(r,before,m.snapshotForPriority());
 }
 const history=m.getHistory();assert.equal(history.length,6008);
 const expected=history.toSorted((a,b)=>Number(a.payload.type==='PLAYER_POSITION_UPDATED')-Number(b.payload.type==='PLAYER_POSITION_UPDATED')||b.timestamp-a.timestamp||a.eventId.localeCompare(b.eventId)).slice(0,40).sort((a,b)=>b.timestamp-a.timestamp||a.eventId.localeCompare(b.eventId));
 assert.deepEqual(m.selectRelevant().recentEvents,expected);
 const small=m.snapshotForPriority();assert.ok(JSON.stringify(small).length<1500);assert.equal(small.recentEvents,undefined);assert.equal(small.clues,undefined);assert.equal(compact.snapshot().entries.length<=12,true);
});

test('resilience game keeps tasks and input through event flood, network failure, malformed reply and bounded export',async t=>{
 const run=boot();
 run(`let wall=1000,fullSnapshots=0;performance.now=()=>wall;
  const originalMemory=BlindSpotCurrentState.createCurrentState;
  BlindSpotCurrentState={createCurrentState(...args){const memory=originalMemory(...args);return {...memory,snapshot(){fullSnapshots++;return memory.snapshot();}};}};
  startGame();for(const floor of game.floors){floor.furniture=[];floor.enemies=[];}
  const f=floorNow(),e={id:'probe',...center(6),roomId:6,radius:11,hp:50,angle:0,cooldown:999,aim:0,flash:0};f.enemies=[e];Object.assign(game.player,center(24));
  const api=window.BlindSpotCommander;api.configure({mode:'mock',automatic:true});e.taskExecution.assign({enemyId:e.id,type:'IDLE',target:null});const taskId=e.taskExecution.getTask().taskId;
  let calls=0,rejectFirst;const requests=[];
  commanderProvider={decide(context){requests.push(context);calls++;
   if(calls===1)return new Promise((_,reject)=>rejectFirst=reject);
   if(calls===2)return Promise.resolve({tacticalIntent:42,orders:[],private:'private-marker'});
   return Promise.resolve({tacticalIntent:'<img src=x onerror=alert(1)>',orders:[{enemyId:e.id,type:'IDLE',target:null},{enemyId:'unknown',type:'GUARD',target:{secret:'private-marker'}}]});
  }};
  const scope=commanderFloor.scope;`);
 const pending=run('api.decide()');await flush();assert.equal(run('calls'),1);
 run(`for(let i=0;i<6000;i++)f.reportBus.publish({...scope,eventId:'flood'+i,enemyId:e.id,timestamp:0,
   payload:{type:'SOUND_DETECTED',clue:{clueId:'c'+i,soundType:'DASH',detectedAt:0,estimatedPosition:{roomId:'6',x:100+i%100,y:150},trueSource:'private-marker'}},authorization:'private-marker'});
  const beforePump=fullSnapshots;`);
 const before=performance.now();run('commanderFloor.pump()');const pumpMs=performance.now()-before;
 assert.equal(run('fullSnapshots===beforePump'),true);
 assert.equal(run('f.reportBus.getStats().dropped'),1000);
 assert.equal(run('commanderFloor.memory.getHistory().length'),5000);
 run(`window.dispatch('keydown',{code:'KeyD',repeat:false,preventDefault(){}});const priorX=game.player.x;
  for(let i=0;i<10;i++)frame(wall+=20);window.dispatch('keyup',{code:'KeyD'});`);
 assert.equal(run('game.player.x>priorX && game.runTime>0'),true);assert.equal(run('calls'),1);
 assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
 run("rejectFirst({kind:'NETWORK',message:'private-marker',headers:{authorization:'private-marker'}})");
 assert.equal((await pending).code,'NETWORK');await flush();
 assert.equal(run('api.inspect().scheduler.failure.failures'),1);
 run('wall=api.inspect().scheduler.failure.retryAt;frame(wall)');await flush();
 assert.equal(run('calls'),2);assert.equal(run('api.inspect().scheduler.failure.kind'),'MALFORMED_RESPONSE');assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
 run('wall=api.inspect().scheduler.failure.retryAt;frame(wall)');await flush();
 assert.equal(run('calls'),3);assert.equal(run('api.inspect().scheduler.failure.failures'),0);
 assert.equal(run('e.taskExecution.getTask().taskId===taskId'),true);
 assert.equal(run("requests.every(c=>new TextEncoder().encode(JSON.stringify(c)).length<=65536)"),true);
 assert.equal(run("JSON.stringify(api.inspect()).includes('private-marker')"),false);
 run(`const down=f.stairs.find(s=>s.toFloor<game.currentFloor);Object.assign(game.player,{x:down.x,y:down.y});interact();finish(false);
  const archive=BlindSpotSettlement.buildSessionExport(commanderSession.log.snapshot());const data=JSON.parse(archive.json);const html=$('panel').innerHTML;`);
 assert.equal(run('data.floors.length'),2);assert.equal(run('data.result'),'GAME_OVER');
 assert.ok(run('data.dropped')>0);assert.ok(run('data.records.length+data.diagnostics.length')<=5000);assert.ok(run('new TextEncoder().encode(archive.json).length')<=8*1024*1024);
 assert.equal(run("archive.json.includes('private-marker')"),false);assert.equal(run("html.includes('<img')"),false);
 assert.ok(run('html.length')<500000);assert.equal(run('data.closed'),true);
 run("$('screen').dispatchClick('start')");assert.equal(run('game.mode'),'PLAYING');
 t.diagnostic(`6000 published / 1000 bus drops / 5000 floor-history entries; pump ${Math.round(pumpMs)} ms on this host; ${run('archive.json.length')} JSON characters; 3 bounded request starts. Not a frame-rate guarantee.`);
});


test('resilience compact clue availability keeps medium recovery only until actual expiry without visual history',()=>{
 const scope={sessionId:'s',floorEpoch:'f'},m=createCurrentState({...scope,floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[{enemyId:'a',position:{roomId:'0',x:50,y:50},hp:50,alive:true,task:null,behavior:'FALLBACK_PATROL'}]});
 const p=createEventPriority(m.snapshotForPriority());p.acknowledge(p.snapshot().revision);
 function emit(payload,timestamp,id){const before=m.snapshotForPriority(),r={...scope,enemyId:'a',eventId:id,timestamp,payload};assert.equal(m.applyReport(r,timestamp),'ACCEPTED');p.observe(r,before,m.snapshotForPriority());}
 emit({type:'SOUND_DETECTED',clue:{clueId:'c',soundType:'DASH',detectedAt:10,estimatedPosition:{roomId:'0',x:50,y:50}}},10,'c');p.acknowledge(p.snapshot().revision);
 emit({type:'LOCAL_SEARCH_COMPLETED',result:'COMPLETED'},11,'a');assert.equal(p.snapshot().priority,'MEDIUM');p.acknowledge(p.snapshot().revision);
 emit({type:'LOCAL_SEARCH_COMPLETED',result:'COMPLETED'},15010,'b');assert.equal(p.snapshot().meaningful,false);assert.equal(m.snapshotForPriority().hasActiveClue,false);
 assert.equal(m.snapshot().player.status,'UNKNOWN');assert.equal(m.getHistory().length,3);
});
