'use strict';
// Deterministic offline simulation measurements, never a gameplay/provider strategy.
const {bootLegacy:boot}=require('../tests/helpers/game-harness.cjs');
const {createCurrentState}=require('../commander/current-state.js');
const {createEventPriority,DEFAULTS:priorityDefaults}=require('../commander/event-priority.js');
const {createDecisionScheduler,DEFAULTS}=require('../commander/decision-scheduler.js');
const {createLocalNavigation,DEFAULTS:navigationDefaults}=require('../commander/local-navigation.js');
const round=n=>Math.round(n*1000)/1000;
async function schedulerCase({workload='motion',movementThreshold=60,hpThreshold=10,latencyMs=250,config={}}={}) {
 const scope={sessionId:'measurement',floorEpoch:'f'};
 const memory=createCurrentState({...scope,floorMap:{floorId:'1',rooms:[{id:'0',neighbors:[]}],exits:[]},enemies:[{enemyId:'e',position:{roomId:'0',x:150,y:150},hp:50,alive:true,task:null,behavior:'FALLBACK_PATROL'}]});
 const priority=createEventPriority(memory.snapshot(),{movementThreshold,hpThreshold});
 let wall=0,seq=0,pending=null;const starts=[],cancels=[];
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 function emit(payload){const before=memory.snapshot(),r={...scope,eventId:String(++seq),enemyId:'e',timestamp:wall,payload};if(memory.applyReport(r,wall)!=='ACCEPTED')throw Error('measurement report');priority.observe(r,before,memory.snapshot());}
 const scheduler=createDecisionScheduler({wallNow:()=>wall,isActive:()=>true,canStart:()=>!pending,getPending:priority.snapshot,
  start:()=>{starts.push(wall);const revision=priority.snapshot().revision;return new Promise(resolve=>pending={due:wall+latencyMs,revision,resolve});},
  cancel:code=>{if(pending){cancels.push({at:wall,code});pending=null;}},config});
 for(wall=0;wall<=60000;wall+=50){
  if(pending&&wall>=pending.due){const p=pending;pending=null;priority.acknowledge(p.revision);p.resolve({ok:true});await flush();}
  if(['motion','mixed'].includes(workload)&&wall%250===0)emit({type:wall===0?'PLAYER_SPOTTED':'PLAYER_POSITION_UPDATED',observation:{position:{roomId:'0',x:150+80*Math.sin(wall/2000),y:150},observedAt:wall}});
  if(['sound','mixed'].includes(workload)&&wall%500===0)emit({type:'SOUND_DETECTED',clue:{clueId:'c'+wall,soundType:'SPRINT',detectedAt:wall,estimatedPosition:{roomId:'0',x:150,y:150}}});
  if(workload==='damage'&&wall>0&&wall%1500===0){const hp=memory.snapshot().enemies[0].hp;emit({type:'ENEMY_DAMAGED',previousHp:hp,currentHp:hp-1});}
  scheduler.tick();await flush();
 }
 const snapshot=scheduler.snapshot();scheduler.dispose();
 return {workload,movementThreshold,hpThreshold,latencyMs,config:snapshot.config,starts:starts.length,minSpacingMs:starts.length>1?Math.min(...starts.slice(1).map((t,i)=>t-starts[i])):null,periodicChecks:snapshot.periodicChecks,timeouts:cancels.filter(c=>c.code==='TIMEOUT').length,suspended:snapshot.suspended};
}
function obstructionCase(stuckSeconds,blockedSeconds){
 const a={x:0,y:0};let elapsed=0;
 const nav=createLocalNavigation(a,{x:100,y:0},{stuckSeconds,plan:(_,b)=>[{...b}],clear:()=>true,move:(actor,dx,dy)=>{if(elapsed+1e-9>=blockedSeconds){actor.x+=dx;actor.y+=dy;}}});
 for(let i=0;i<400&&nav.getResult().status==='MOVING';i++){nav.tick(.04);elapsed+=.04;}
 return {stuckSeconds,blockedSeconds,...nav.getResult(),elapsedSeconds:round(elapsed)};
}
async function measure(){
 const run=boot(20261218);
 const perception=run(`(()=>{
  game.floors=[{number:1,walls:[],doors:[],furniture:[],enemies:[]}];game.currentFloor=1;game.mode='PLAYING';
  game.player={x:800,y:750,radius:10,hp:100,facing:0,weapon:'knife'};
  const f=floorNow(),e={id:'probe',x:750,y:750,radius:11,hp:50,angle:0};f.enemies=[e];
  const scope={sessionId:'measurement',floorEpoch:'f'};
  const stats=values=>{const sorted=values.toSorted((a,b)=>a-b);return {mean:values.reduce((a,b)=>a+b,0)/values.length,p95:sorted[Math.floor((sorted.length-1)*.95)]};};
  const hearing=[];
  function sample(threshold,sigmaSpan,type,distance,occlusion='none'){
   let seed=20261218;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
   const sensor=enableEnemyHearing(f,e,scope,rng,{threshold,sigmaSpan});
   const errors=[],xs=[],ys=[],source={x:e.x+distance,y:e.y};
   const barrier={x:780,y:730,w:10,h:40},boxes=occlusion==='none'?[]:[barrier],hard=occlusion==='hard'?boxes:[];
   for(let i=0;i<512;i++)if(sensor.hear(type,source,hard,boxes)){
    const point=sensor.takeReports()[0].payload.clue.estimatedPosition;
    const x=Number(point.roomId)%5*300+point.x-source.x,y=Math.floor(Number(point.roomId)/5)*300+point.y-source.y;
    errors.push(Math.hypot(x,y));xs.push(x);ys.push(y);
   }
   return {threshold,sigmaSpan,type,distance,occlusion,samples:512,detected:errors.length,meanError:errors.length?stats(errors).mean:null,p95Error:errors.length?stats(errors).p95:null,meanX:xs.length?stats(xs).mean:null,meanY:ys.length?stats(ys).mean:null};
  }
  for(const threshold of [.05,.1,.2])for(const [type,distances] of [['SPRINT',[60,180,300]],['GUNFIRE',[60,300,600]]])for(const distance of distances)hearing.push(sample(threshold,78,type,distance));
  for(const sigmaSpan of [48,108])hearing.push(sample(.1,sigmaSpan,'SPRINT',180));
  for(const kind of ['furniture','hard'])hearing.push(sample(.1,78,'SPRINT',180,kind));
  const vision=[];
  for(const intervalMs of [100,250,500]){
   const sensor=enableEnemyVision(f,e,scope,intervalMs);let updates=0,spotted=0;
   Object.assign(game.player,{x:800,y:750});
   for(let i=0;i<=100;i++){game.runTime=i*.02;sensor.sample([]);for(const r of sensor.takeReports()){if(r.payload.type==='PLAYER_SPOTTED')spotted++;else updates++;}}
   const latest=sensor.getState().lastObservation;Object.assign(game.player,{x:400,y:750});game.runTime=2.02;sensor.sample([]);
   const loss=sensor.takeReports()[0];vision.push({intervalMs,spotted,updates,lossAtMs:loss.timestamp,lastObservedAt:loss.payload.lastKnown.observedAt,latestObservedAt:latest.observedAt});
  }
  const visualBoundary=[];
  for(const [range,angleDegrees,blocked] of [[299,0,false],[300,0,false],[301,0,false],[200,59,false],[200,61,false],[200,0,true]]){
   const a=angleDegrees*Math.PI/180;Object.assign(game.player,{x:e.x+Math.cos(a)*range,y:e.y+Math.sin(a)*range});
   visualBoundary.push({range,angleDegrees,blocked,visible:inEnemyVision(e,game.player,blocked?[{x:780,y:730,w:10,h:40}]:[])});
  }
  return {hearing,vision,visualBoundary,defaults:{hearing:HEARING,tuning:COMMANDER_TUNING,viewRange:CONFIG.enemyViewRooms*CONFIG.room,viewAngleDegrees:CONFIG.enemyViewAngle*180/Math.PI}};
 })()`);
 const navigation=[];
 for(const seed of [20261218,20261219,20261220]){
  const game=boot(seed);
  navigation.push(...game(`(()=>{
   const f=makeFloor(1);placeFurniture(f);game.floors=[f];game.currentFloor=1;game.mode='PLAYING';game.player={x:-1000,y:-1000,radius:10,hp:100};
   const rows=[];
   for(const roomId of [0,6,12,18,24])for(const arrival of [2,4,8]){
    const door=f.doors.find(d=>d.roomA===roomId||d.roomB===roomId),start=doorApproach(door,roomId),target=center(roomId);
    const actor={...start,id:'route',roomId,radius:11,hp:50};f.enemies=[actor];
    const nav=localEnemyNavigation(f,roomId,actor,target,arrival);let ticks=0,collisions=0;
    while(nav.getResult().status==='MOVING'&&ticks<4000){nav.tick(.04);ticks++;if(!canStand(actor,11,blockers(f)))collisions++;}
    rows.push({seed:${seed},roomId,arrival,status:nav.getResult().status,ticks,seconds:ticks*.04,error:distance(actor,target),collisions});
   }
   const graph=BlindSpotRoomGraph.createRoomGraph(f.rooms),goal=f.rooms.reduce((a,r)=>graph.getDistance(0,r.id)>graph.getDistance(0,a)?r.id:a,0);
   for(const [from,to] of [[0,goal],[goal,0]]){
    for(const d of f.doors)d.open=false;
    const actor={...center(from),id:'cross',roomId:from,radius:11,hp:50,angle:0};f.enemies=[actor];
    const nav=routeEnemy(f,actor,to);let ticks=0,collisions=0;
    while(nav.getResult().status==='MOVING'&&ticks<12000){nav.tick(.04);ticks++;if(!canStand(actor,11,blockers(f)))collisions++;}
    rows.push({seed:${seed},from,to,graphSteps:graph.getDistance(from,to),arrival:4,status:nav.getResult().status,ticks,seconds:ticks*.04,error:distance(actor,center(to)),collisions});
   }
   return rows;
  })()`));
 }
 const scheduler=[];
 for(const workload of ['quiet','sound'])scheduler.push(await schedulerCase({workload}));
 for(const movementThreshold of [30,60,90])scheduler.push(await schedulerCase({movementThreshold}));
 for(const hpThreshold of [5,10,20])scheduler.push(await schedulerCase({workload:'damage',hpThreshold}));
 for(const latencyMs of [1500,12000])scheduler.push(await schedulerCase({workload:'mixed',latencyMs}));
 for(const minRequestIntervalMs of [1000,4000])scheduler.push(await schedulerCase({movementThreshold:30,config:{minRequestIntervalMs}}));
 for(const apiTimeoutMs of [5000,10000,15000])scheduler.push(await schedulerCase({workload:'mixed',latencyMs:12000,config:{apiTimeoutMs}}));
 const report={measurementVersion:1,scope:'Offline seeded simulation; synthetic provider latency; no human/real-model/cost/CPU benchmark',seeds:[20261218,20261219,20261220],...perception,navigation,obstructions:[1,2,3].flatMap(s=>[.5,3.5,6.5].map(b=>obstructionCase(s,b))),scheduler,priorityDefaults,navigationDefaults,confirmedSchedulerDefaults:DEFAULTS};
 return JSON.parse(JSON.stringify(report,(_,v)=>typeof v==='number'?round(v):v));
}
module.exports={measure,schedulerCase,obstructionCase};
if(require.main===module)measure().then(report=>{
 const json=JSON.stringify(report,null,2)+'\n';
 if(process.argv[2]==='--write'){
  const fs=require('node:fs'),path=require('node:path'),target=path.join(__dirname,'../docs/ai-commander/measurements/m12-2.json');
  fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,json);console.log(target);
 }else process.stdout.write(json);
}).catch(error=>{console.error(error);process.exitCode=1;});
