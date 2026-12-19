'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./fixtures/patrol-01.json');
const {boot}=require('./helpers/game-harness.cjs');
test('six recorded PATROL rejections become executable while SEARCH keeps full coverage',t=>{
 const run=boot();run('startGame();closeCommanderFloor();const b=buildBuilding('+fixture.seed+');game.floors=b.floors;game.currentFloor=1;game.mode="PLAYING";Object.assign(game.player,{x:-1000,y:-1000});');
 for(const [i,row]of fixture.cases.entries()){
  const result=run('(()=>{const row='+JSON.stringify(row)+';const f=floorNow(),e=f.enemies.find(v=>v.id===row.enemyId),room=Number(row.position.roomId),c=center(room);for(const other of f.enemies)if(other!==e)other.hp=0;e.hp=50;Object.assign(e,{x:c.x-150+row.position.x,y:c.y-150+row.position.y});const doors=JSON.stringify(f.doors),validator=createFloorOrderValidator(f);const originalSearch=enemySearchPlan(f,e,room),patrol=enemyPatrolPlan(f,e,room);const accepted=validator.validate({tacticalIntent:"",orders:[row.order]});const strict=validator.validate({tacticalIntent:"",orders:[{enemyId:e.id,type:"SEARCH",target:{roomId:String(room)}}]});const unchanged=doors===JSON.stringify(f.doors);const furniture=f.furniture;f.furniture=[];const clearSearch=enemySearchPlan(f,e,room);f.furniture=furniture;const ex=enableEnemyTasks(f,e,{sessionId:"patrol-test",floorEpoch:"case-'+i+'"});ex.assign(row.order);const allowed=BlindSpotRoomGraph.createRoomGraph(f.rooms).getRoomsWithinRadius(room,1);let safe=true;for(let n=0;n<500;n++){const p={x:e.x,y:e.y};ex.tick(.04);const task=ex.getTask();if(distance(p,e)>43*.04+.001||!canStand(e,e.radius,blockers(f)))safe=false;if(task.progress.phase==="PATROLLING"&&!allowed.includes(roomAt(e.x,e.y)))safe=false;if(task.status==="FAILED"||task.progress.completedLegs>=1)break;}const task=ex.getTask();return {legacyWouldReject:!originalSearch,patrolPoints:patrol?.searchPoints.length||0,accepted:accepted.accepted.length,strictStage:strict.rejected[0]?.geometry?.stage,clearSearchPoints:clearSearch?.searchPoints.length||0,doorsUnchanged:unchanged,safe,status:task.status,legs:task.progress.completedLegs||0};})()');
  t.diagnostic(JSON.stringify({case:i,enemy:row.enemyId,...result}));
  assert.equal(result.legacyWouldReject,true);assert.ok(result.patrolPoints>0&&result.patrolPoints<5);assert.equal(result.accepted,1);assert.equal(result.strictStage,'SEARCH_PLAN');assert.equal(result.clearSearchPoints,5);assert.equal(result.doorsUnchanged,true);assert.equal(result.safe,true);assert.equal(result.status,'EXECUTING');assert.ok(result.legs>=1);
 }
});
test('PATROL still rejects a room with no legal reachable patrol point',()=>{
 const run=boot();assert.equal(run('(()=>{const b=buildBuilding('+fixture.seed+');game.floors=b.floors;game.currentFloor=1;const f=floorNow(),e=f.enemies.find(v=>v.id==="1-e19"),c=center(19);Object.assign(e,c);f.furniture.push({roomId:19,bounds:{x:c.x-150,y:c.y-150,w:300,h:300}});return createFloorOrderValidator(f).validate({tacticalIntent:"",orders:[{enemyId:e.id,type:"PATROL",target:{roomId:"19",radius:0}}]}).rejected[0].geometry.stage;})()'),'PATROL_PLAN');
});

test('PATROL_PLAN telemetry preserves normalized rejected patrol and source coordinates',()=>{
 const {createSessionLog}=require('../commander/session-log.js');const log=createSessionLog({sessionId:'s'});log.beginFloor({floorEpoch:'f',floorId:'1',enemyIds:['e'],startedAt:0});
 const order={enemyId:'e',type:'PATROL',target:{roomId:'19',radius:1}};
 const result=log.appendDiagnostic({recordId:'r',sessionId:'s',floorEpoch:'f',timestamp:1,kind:'REQUEST_FINISHED',data:{requestId:'r',ok:true,code:'ACCEPTED',durationMs:1,decision:{tacticalIntent:'',orders:[order]},outcomes:[{index:0,status:'REJECTED',enemyId:'e',code:'UNREACHABLE_TARGET',geometry:{stage:'PATROL_PLAN',sourcePosition:{roomId:'19',x:150,y:150}}}]}});
 assert.equal(result,'ACCEPTED');const out=log.snapshot().diagnostics[0].data;assert.equal(out.outcomes[0].geometry.stage,'PATROL_PLAN');assert.deepEqual(out.decision.orders[0].order,order);assert.equal(out.decision.orders[0].invalid,true);
});
