'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createSessionLog}=require('../commander/session-log.js');
const {boot}=require('./helpers/game-harness.cjs');
test('geometry rejection retains only normalized known-enemy order, fixed stage and validation source position',()=>{
 const log=createSessionLog({sessionId:'s'});log.beginFloor({floorEpoch:'f',floorId:'2',enemyIds:['e'],startedAt:0});
 const order={enemyId:'e',type:'GUARD',target:{roomId:'10',x:150,y:170}};
 const add=(id,geometry,value=order)=>log.appendDiagnostic({recordId:id,sessionId:'s',floorEpoch:'f',timestamp:1,kind:'REQUEST_FINISHED',data:{requestId:'r',ok:true,code:'ACCEPTED',durationMs:1,decision:{tacticalIntent:'',orders:[value]},outcomes:[{index:0,status:'REJECTED',enemyId:'e',code:'UNREACHABLE_TARGET',geometry}]}});
 const geometry={stage:'LOCAL_APPROACH',sourcePosition:{roomId:'10',x:110,y:220,secret:'private'},secret:'private'};
 assert.equal(add('a',geometry),'ACCEPTED');const d=log.snapshot().diagnostics[0].data;
 assert.deepEqual(d.decision.orders[0].order,order);assert.equal(d.decision.orders[0].invalid,true);
 assert.equal(d.outcomes[0].geometry.sourcePosition.roomId,'10');assert.equal(JSON.stringify(d).includes('private'),false);
 add('b',{...geometry,stage:'private'});assert.equal(log.snapshot().diagnostics[1].data.decision.orders[0].order,undefined);
 add('c',geometry,{...order,secret:'private'});assert.equal(log.snapshot().diagnostics[2].data.decision.orders[0].order,undefined);
});
test('same recorded seed/position reaches legal centers; missing portal reports exact source and stage without mutating doors/tasks',()=>{
 const run=boot();run('const b=buildBuilding(3527692509);game.floors=b.floors;game.currentFloor=2;const f=floorNow(),e=f.enemies.find(e=>e.id==="2-e10"),c=center(10);Object.assign(e,{x:c.x-150+108.0786929742068,y:c.y-150+166.97709300865313});const validator=createFloorOrderValidator(f);');
 for(const room of ['10','15'])assert.equal(run('validator.validate({tacticalIntent:"",orders:[{enemyId:e.id,type:"MOVE",target:{roomId:'+JSON.stringify(room)+'}}]}).accepted.length'),1);
 run('const next=[...f.rooms[10].links][0];f.doors=f.doors.filter(d=>!((d.roomA===10&&d.roomB===next)||(d.roomB===10&&d.roomA===next)));const before=JSON.stringify(f.doors);const result=validator.validate({tacticalIntent:"",orders:[{enemyId:e.id,type:"MOVE",target:{roomId:String(next)}}]});');
 assert.equal(run('result.rejected[0].code'),'UNREACHABLE_TARGET');assert.equal(run('result.rejected[0].geometry.stage'),'DOOR_MISSING');
 assert.equal(run('result.rejected[0].geometry.sourcePosition.roomId'),'10');assert.equal(run('JSON.stringify(f.doors)===before'),true);assert.equal(run('e.taskExecution'),undefined);
});
