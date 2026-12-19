'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {boot}=require('../tests/helpers/game-harness.cjs');
async function investigate(file){
 const raw=fs.readFileSync(file),log=JSON.parse(raw);if(log.metadata?.mapGenerator!=='mulberry32-v1')throw Error('Unsupported generator');
 const run=boot(),seed=log.metadata.mapSeed;if(!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('Invalid seed');
 run('const building=buildBuilding('+seed+');game.floors=building.floors;');
 const cases=[];
 for(const end of log.diagnostics.filter(d=>d.kind==='REQUEST_FINISHED')){
  for(const outcome of end.data.outcomes.filter(o=>o.code==='UNREACHABLE_TARGET')){
   const start=log.diagnostics.find(d=>d.kind==='REQUEST_STARTED'&&d.data.requestId===end.data.requestId);
   const id=outcome.enemyId,floor=Number(start.data.context.map.floorId);
   const before=log.diagnostics.filter(d=>d.kind==='TACTICAL_STATE'&&d.floorEpoch===end.floorEpoch&&d.data.enemyId===id&&d.timestamp<=end.timestamp).at(-1);
   const samples=[{label:'request_snapshot',at:start.timestamp,position:start.data.context.enemies.find(e=>e.enemyId===id).position},...(before?[{label:'last_sample_before_response',at:before.timestamp,position:before.data.position}]:[])];
   for(const sample of samples){
    const p=sample.position;if(!/^(0|[1-9]\d*)$/.test(p.roomId)||Number(p.roomId)>24||![p.x,p.y].every(Number.isFinite)||![1,2,3].includes(floor))throw Error('Invalid probe input');
    const input=JSON.stringify({floor,id,p});
    const result=run('(()=>{const input='+input+';game.currentFloor=input.floor;const f=floorNow(),e=f.enemies.find(e=>e.id===input.id),c=center(Number(input.p.roomId));Object.assign(e,{x:c.x-150+input.p.x,y:c.y-150+input.p.y});const validator=createFloorOrderValidator(f);const checks=[];for(let room=0;room<25;room++){const r=validator.validate({tacticalIntent:"",orders:[{enemyId:e.id,type:"MOVE",target:{roomId:String(room)}}]});checks.push({room,code:r.rejected[0]?.code||"ACCEPTED",stage:r.rejected[0]?.geometry?.stage||null});}const legalStart=canStand(e,e.radius,blockers({...f,doors:f.doors.map(d=>({...d,open:true}))}));return {legalStart,checks,sourceRoomFurniture:f.furniture.filter(o=>o.roomId===Number(input.p.roomId)).map(o=>({id:o.id,type:o.type,bounds:o.bounds}))};})()');
    cases.push({requestId:end.data.requestId,enemyId:id,orderIndex:outcome.index,responseAt:end.timestamp,label:sample.label,sampledAt:sample.at,position:p,originalOrderRetained:!!end.data.decision?.orders.find(o=>o.index===outcome.index)?.order,...result});
   }
  }
 }
 return {schemaVersion:1,source:path.basename(file),sourceSha256:crypto.createHash('sha256').update(raw).digest('hex'),mapSeed:seed,generator:log.metadata.mapGenerator,cases,limitations:['Original rejected orders/target coordinates were stripped from this historical export; exact three causes cannot be recovered.','Response-time positions are last prior 1-second samples, not exact validation coordinates.','Hypothetical MOVE-to-room-center probes are not the original orders or a complete replay.','Original static furniture is retained; validator uses open-door copies as in gameplay. Dynamic game state is not replayed.']};
}
if(require.main===module){
 if(!process.argv[2])throw Error('Explicit exported-log path required; no API is called.');
 investigate(process.argv[2]).then(r=>{if(process.argv[3]==='--write')fs.writeFileSync(path.resolve(__dirname,'../docs/ai-commander/measurements/unreachable-01.json'),JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify({cases:r.cases.length,probes:r.cases.reduce((n,c)=>n+c.checks.length,0),rejected:r.cases.flatMap(c=>c.checks).filter(c=>c.code!=='ACCEPTED').length}));});
}
module.exports={investigate};
