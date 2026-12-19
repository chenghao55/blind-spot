'use strict';

(function (root) {
  const { sanitizeReport } = typeof module === 'object' && module.exports
    ? require('./report-bus.js') : root.BlindSpotReports;
  const { buildCommanderContext } = typeof module === 'object' && module.exports
    ? require('./context-builder.js') : root.BlindSpotContextBuilder;
  const { parseDecision } = typeof module === 'object' && module.exports
    ? require('./order-validator.js') : root.BlindSpotOrderValidator;
  const { normalizeOrder } = typeof module === 'object' && module.exports
    ? require('./task-controller.js') : root.BlindSpotTaskController;
  const code = v => typeof v === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(v);
  const longId = v => typeof v === 'string' && v.length > 0 && v.length <= 4096;
  const statuses = ['ASSIGNED','EXECUTING','INTERRUPTED','COMPLETED','FAILED','CANCELLED'];
  const behaviors = ['COMBAT','PURSUE','LOCAL_SEARCH','SOUND_INVESTIGATION','ASSIGNED_TASK','FALLBACK_PATROL'];
  function cleanContext(c) {
    const built = buildCommanderContext({snapshot:()=>({sessionId:c.sessionId,floorEpoch:c.floorEpoch,
      snapshotAt:c.snapshotAt,revision:c.snapshotVersion,floorMap:c.map,enemies:c.enemies,observers:c.observers}),
      selectRelevant:()=>({recentEvents:c.recentEvents,clues:c.clues,searchRecords:c.searchRecords})},
      {previousTacticalIntent:c.previousTacticalIntent,validationFeedback:c.validationFeedback,triggerReasons:c.triggerReasons});
    if(!built.ok)throw TypeError('diagnostic context');
    const clean=structuredClone(built.context);
    if(c.omitted && ['recentEvents','clues','searchRecords'].every(k=>Number.isSafeInteger(c.omitted[k])&&c.omitted[k]>=0))
      clean.omitted=Object.fromEntries(['recentEvents','clues','searchRecords'].map(k=>[k,c.omitted[k]]));
    return clean;
  }
  function agentState(s,enemies) {
    if(!enemies.has(s?.enemyId)||!time(s.hp)||typeof s.alive!=='boolean'||s.alive!==(s.hp>0)||!behaviors.includes(s.behavior))throw TypeError('agent state');
    let task=null;
    if(s.task!==null){if(!longId(s.task?.taskId)||!statuses.includes(s.task.status))throw TypeError('task');
      task={taskId:s.task.taskId,order:normalizeOrder(s.task.order,s.enemyId),status:s.task.status};}
    return {enemyId:s.enemyId,hp:s.hp,alive:s.alive,behavior:s.behavior,task};
  }
  function tactical(d,enemies){
    if(!enemies.has(d.enemyId)||!id(d.position?.roomId)||!Number.isFinite(d.position.x)||!Number.isFinite(d.position.y))throw TypeError('position');
    let task=null;if(d.task){if(!longId(d.task.taskId)||!statuses.includes(d.task.status))throw TypeError('task');const p=d.task.progress||{},progress={};
      for(const k of ['phase','reason','result','navigation'])if(p[k]!=null){if(!code(p[k]))throw TypeError('progress');progress[k]=p[k];}
      for(const k of ['elapsed','observationElapsed','patrolIndex'])if(p[k]!==undefined){if(!time(p[k]))throw TypeError('progress');progress[k]=p[k];}
      for(const k of ['visitedPoints','searchPoints'])if(Array.isArray(p[k]))progress[k==='visitedPoints'?'visitedCount':'searchPointCount']=Math.min(5,p[k].length);
      task={taskId:d.task.taskId,order:normalizeOrder(d.task.order,d.enemyId),status:d.task.status,progress};}
    if(d.terminationReason!==null&&!code(d.terminationReason))throw TypeError('reason');let endedTask=null;
    if(d.endedTask){if(!longId(d.endedTask.taskId)||!code(d.endedTask.reason))throw TypeError('ended');endedTask={taskId:d.endedTask.taskId,reason:d.endedTask.reason};}
    return {enemyId:d.enemyId,position:{roomId:d.position.roomId,x:d.position.x,y:d.position.y},task,terminationReason:d.terminationReason,endedTask};
  }
  function diagnostic(input,enemies,sessionId,floorEpoch) {
    if(!longId(input.recordId)||!time(input.timestamp))throw TypeError('diagnostic');
    const d=input.data;let data;
    const request=()=>{if(!longId(d.requestId))throw TypeError('request');return d.requestId;};
    switch(input.kind){
      case 'REQUEST_STARTED': {
        const context=cleanContext(d.context);
        if(context.sessionId!==sessionId||context.floorEpoch!==floorEpoch||context.snapshotAt>input.timestamp||context.enemies.length!==enemies.size||context.enemies.some(e=>!enemies.has(e.enemyId))||!['local','http'].includes(d.transport))throw TypeError('context scope');
        data={requestId:request(),decisionId:request(),snapshotVersion:context.snapshotVersion,transport:d.transport,context};break;
      }
      case 'REQUEST_FINISHED': {
        if(typeof d.ok!=='boolean'||!time(d.durationMs)||!Array.isArray(d.outcomes)||d.outcomes.length>128||!code(d.code))throw TypeError('outcome');
        const outcomes=d.outcomes.map(o=>{
          if(!Number.isSafeInteger(o.index)||o.index<0||o.index>=128||!['APPLIED','UNCHANGED','REJECTED'].includes(o.status)||o.code!==undefined&&!code(o.code))throw TypeError('order outcome');
          let geometry;
          const g=o.geometry,p=g?.sourcePosition;
          if(o.status==='REJECTED'&&enemies.has(o.enemyId)&&o.code==='UNREACHABLE_TARGET'&&['PATROL_GRAPH','ROOM_GRAPH','START_PORTAL_MISSING','START_PORTAL','DOOR_MISSING','LOCAL_APPROACH','PORTAL_CROSSING','SEARCH_PLAN','PATROL_PLAN','LOCAL_TARGET'].includes(g?.stage)&&typeof p?.roomId==='string'&&/^(0|[1-9]\d*)$/.test(p.roomId)&&[p.x,p.y].every(Number.isFinite))geometry={stage:g.stage,sourcePosition:{roomId:p.roomId,x:p.x,y:p.y}};
          return {index:o.index,status:o.status,...(geometry?{geometry}:{}),...(enemies.has(o.enemyId)?{enemyId:o.enemyId}:{}),
            ...(longId(o.taskId)?{taskId:o.taskId}:{}),...(o.code===undefined?{}:{code:o.code})};
        });
        const parsed=parseDecision(d.decision);let decision=null;
        if(parsed.ok){decision={tacticalIntent:parsed.decision.tacticalIntent,orders:parsed.decision.orders.map((o,index)=>{
          const outcome=outcomes.find(v=>v.index===index),known=enemies.has(o?.enemyId);
          if(known&&outcome&&(['APPLIED','UNCHANGED'].includes(outcome.status)||outcome.status==='REJECTED'&&outcome.geometry)){
            try{const clean=normalizeOrder(o,o.enemyId);if(outcome.status==='REJECTED'&&(!['MOVE','GUARD','SEARCH','PATROL'].includes(clean.type)||Number(clean.target.roomId)>24))throw TypeError('rejected target');return {index,...(outcome.status==='REJECTED'?{invalid:true}:{}),order:clean};}catch{}
          }
          return {index,invalid:true,...(known?{enemyId:o.enemyId}:{})};
        })};}
        let usage=null;
        if(d.usage!==undefined&&d.usage!==null){
          const keys=['inputTokens','outputTokens','totalTokens'];
          if(typeof d.usage!=='object'||Array.isArray(d.usage)||Object.entries(d.usage).some(([k,v])=>!keys.includes(k)||!Number.isSafeInteger(v)||v<0))throw TypeError('usage');
          if(Object.keys(d.usage).length)usage=Object.fromEntries(Object.entries(d.usage));
        }
        data={requestId:request(),decisionId:request(),ok:d.ok,code:d.code,durationMs:d.durationMs,decision,outcomes,usage};break;
      }
      case 'TASK_ENDED':
        if(!enemies.has(d.enemyId)||!longId(d.taskId)||d.status!=='CANCELLED'||!['FLOOR_CHANGED','MENU','RESTART','VICTORY','GAME_OVER'].includes(d.reason))throw TypeError('task ended');
        data={enemyId:d.enemyId,taskId:d.taskId,status:d.status,reason:d.reason};break;
      case 'TACTICAL_STATE': data=tactical(d,enemies);break;
      case 'AGENT_STATE': data={previous:d.previous===null?null:agentState(d.previous,enemies),current:agentState(d.current,enemies)};if(data.previous&&data.previous.enemyId!==data.current.enemyId)throw TypeError('state identity');break;
      case 'RETRY_STATE':
        if(d.kind!==null&&!code(d.kind)||!Number.isSafeInteger(d.failures)||d.failures<0||typeof d.suspended!=='boolean'||d.retryAt!==null&&!time(d.retryAt))throw TypeError('retry');
        data={kind:d.kind,failures:d.failures,retryAt:d.retryAt,suspended:d.suspended};break;
      case 'CONTROL':
        if(!['off','mock'].includes(d.mode)||!['local','http'].includes(d.transport)||typeof d.automatic!=='boolean')throw TypeError('control');
        data={mode:d.mode,transport:d.transport,automatic:d.automatic};break;
      case 'FLOOR_ENDED':
        if(!['FLOOR_CHANGED','MENU','RESTART','VICTORY','GAME_OVER'].includes(d.reason))throw TypeError('lifecycle');data={reason:d.reason};break;
      case 'ERROR':
        if(!code(d.code)||!['CONTEXT','ADMISSION'].includes(d.stage))throw TypeError('error');data={code:d.code,stage:d.stage};break;
      default:throw TypeError('diagnostic kind');
    }
    return {recordId:input.recordId,sessionId,floorEpoch,timestamp:input.timestamp,kind:input.kind,data};
  }
  const id = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 128;
  const time = v => Number.isFinite(v) && v >= 0;
  // UTF-8 JSON size, including surrogate pairs, without requiring browser APIs.
  function bytes(value) {
    let size = 0;
    for (const c of JSON.stringify(value)) {
      const n = c.codePointAt(0);
      size += n <= 127 ? 1 : n <= 2047 ? 2 : n <= 65535 ? 3 : 4;
    }
    return size;
  }
  function createSessionLog({ sessionId, maxRecords = 5000, maxBytes = 8 * 1024 * 1024, startedAt = new Date().toISOString(), metadata }) {
    if (!id(sessionId) || !Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 5000 ||
        !Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 8 * 1024 * 1024) throw TypeError('log config');
    if(typeof startedAt!=='string'||startedAt.length!==24||!Number.isFinite(Date.parse(startedAt))||new Date(startedAt).toISOString()!==startedAt)throw TypeError('log time');
    let meta;
    if(metadata!==undefined){if(metadata.buildVersion!=='blind-spot-tactical-1'||metadata.mapGenerator!=='mulberry32-v1'||!Number.isInteger(metadata.mapSeed)||metadata.mapSeed<0||metadata.mapSeed>4294967295||metadata.sampleIntervalMs!==1000||metadata.replay!==false)throw TypeError('metadata');meta={buildVersion:metadata.buildVersion,mapGenerator:metadata.mapGenerator,mapSeed:metadata.mapSeed,sampleIntervalMs:1000,replay:false};}
    const floors = [], records = [], seen = new Set();
    let current = null, enemies = new Set(), closed = false, accepted = 0, dropped = 0, recordBytes = 0, result = null;
    // Reserve envelope/counters and future closure metadata. Floor metadata is never evicted.
    let usedBytes = bytes({ schemaVersion: 1, sessionId, startedAt, floors: [], records: [], diagnostics: [], ...(meta?{metadata:meta}:{}) }) + 256;
    const key = r => JSON.stringify([r.floorEpoch, r.eventId]);
    function evict() {
      const old = records.shift(); usedBytes -= old.size; recordBytes -= old.size; seen.delete(old.report?key(old.report):JSON.stringify(['diagnostic',old.diagnostic.floorEpoch,old.diagnostic.recordId])); dropped++;
    }
    function room(size) {
      while (usedBytes + size > maxBytes && records.length) evict();
      return usedBytes + size <= maxBytes;
    }
    function append(clean,isDiagnostic){
      const recordKey=isDiagnostic?JSON.stringify(['diagnostic',clean.floorEpoch,clean.recordId]):key(clean);
      if(seen.has(recordKey))return 'DUPLICATE';
      const size=bytes(clean)+1;
      if(size+usedBytes-recordBytes>maxBytes){dropped++;return 'CAPACITY';}
      while(records.length>=maxRecords)evict();room(size);
      records.push({[isDiagnostic?'diagnostic':'report']:clean,size});usedBytes+=size;recordBytes+=size;seen.add(recordKey);accepted++;return 'ACCEPTED';
    }
    return Object.freeze({
      beginFloor({ floorEpoch, floorId, enemyIds, startedAt }) {
        if (closed) return 'STALE_SCOPE';
        if (![floorEpoch, floorId].every(id) || !time(startedAt) || !Array.isArray(enemyIds) ||
            !enemyIds.every(id) || new Set(enemyIds).size !== enemyIds.length) return 'INVALID_FLOOR';
        if (floors.some(f => f.floorEpoch === floorEpoch)) return 'STALE_SCOPE';
        if (current && startedAt < current.startedAt) return 'INVALID_FLOOR';
        const floor = { floorEpoch, floorId, startedAt };
        const size = bytes(floor) + 1;
        if (floors.length === 5000 || usedBytes + size > maxBytes && !records.length) return 'CAPACITY';
        if (!room(size)) return 'CAPACITY';
        floors.push(floor); usedBytes += size; current = floor; enemies = new Set(enemyIds);
        return 'ACCEPTED';
      },
      appendReport(report) {
        if (closed || !current || report?.sessionId !== sessionId || report?.floorEpoch !== current.floorEpoch) return 'STALE_SCOPE';
        if (!enemies.has(report.enemyId)) return 'UNKNOWN_ENEMY';
        let clean;
        try { clean = sanitizeReport(report); } catch { return 'INVALID_REPORT'; }
        if (clean.timestamp < current.startedAt) return 'INVALID_REPORT';
        if (seen.has(key(clean))) return 'DUPLICATE';
        return append(clean,false);
      },
      appendDiagnostic(input) {
        if(closed||!current||input?.sessionId!==sessionId||input?.floorEpoch!==current.floorEpoch)return 'STALE_SCOPE';
        let clean;try{clean=diagnostic(input,enemies,sessionId,current.floorEpoch);}catch{return 'INVALID_DIAGNOSTIC';}
        if(clean.timestamp<current.startedAt)return 'INVALID_DIAGNOSTIC';
        return append(clean,true);
      },
      snapshot: () => structuredClone({ schemaVersion: 1, sessionId, startedAt, ...(meta?{metadata:meta}:{}), floors,
        records: records.filter(r=>r.report).map(r=>r.report), diagnostics:records.filter(r=>r.diagnostic).map(r=>r.diagnostic), accepted, dropped, closed, result }),
      close(reason='STOPPED') { if(closed)return;closed = true;result=['STOPPED','MENU','RESTART','VICTORY','GAME_OVER'].includes(reason)?reason:'STOPPED';enemies.clear(); }
    });
  }
  if (typeof module === 'object' && module.exports) module.exports = { createSessionLog };
  else root.BlindSpotSessionLog = Object.freeze({ createSessionLog });
})(globalThis);
