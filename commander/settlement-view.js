'use strict';

(function (root) {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only render the already-sanitized session snapshot, never engine objects.
  function renderSettlement(log) {
    if (!log?.closed) return '<section class="commander-settlement"><p>AI 診斷：未啟用或無已結束的紀錄。</p></section>';
    const diagnostics=log.diagnostics || [], reports=log.records || [];
    const starts=diagnostics.filter(r=>r.kind==='REQUEST_STARTED');
    const ends=diagnostics.filter(r=>r.kind==='REQUEST_FINISHED');
    const outcomes=ends.flatMap(r=>r.data.outcomes);
    const usages=ends.filter(r=>r.data.usage!==null);
    const sum = key => usages.reduce((n,r)=>n+(r.data.usage[key] || 0),0);
    const ms=ends.length ? Math.round(ends.reduce((n,r)=>n+r.data.durationMs,0)/ends.length)+' ms' : '無資料';
    const text=value=>escape(value);
    const json=(value,limit=8000)=>{const s=JSON.stringify(value,null,2);return `<pre>${text(s.slice(0,limit))}${s.length>limit?'\n… 顯示已截斷':''}</pre>`;};
    const floor = r => {const i=log.floors.findIndex(f=>f.floorEpoch===r.floorEpoch);return i<0?'未知樓層':`第 ${i+1} 段 / ${text(log.floors[i].floorId)}F`;};
    const stamp=r=>`${floor(r)} · ${text(r.timestamp)} ms`;
    const panel=(title,body)=>`<details><summary>${title}</summary>${body}</details>`;
    const stats=`<p>結果：${text(log.result)} · 樓層段落：${log.floors.length}</p>
      <p>以下統計僅計保留紀錄；接受入誌 ${log.accepted} 筆，因容量捨棄 ${log.dropped} 筆，目前保留 ${reports.length+diagnostics.length} 筆。</p>
      <dl><dt>請求開始 / 結束</dt><dd>${starts.length} / ${ends.length}</dd>
      <dt>有效回覆 / 失敗或取消</dt><dd>${ends.filter(r=>r.data.ok).length} / ${ends.filter(r=>!r.data.ok).length}</dd>
      <dt>命令套用 / 相同 / 拒絕</dt><dd>${['APPLIED','UNCHANGED','REJECTED'].map(s=>outcomes.filter(o=>o.status===s).length).join(' / ')}</dd>
      <dt>平均請求耗時（含失敗及取消）</dt><dd>${ms}</dd>
      <dt>有用量資料的請求</dt><dd>${usages.length} / ${ends.length}</dd>
      <dt>回報 token 合計（input / output / total，各欄獨立）</dt><dd>${['inputTokens','outputTokens','totalTokens'].map(k=>usages.some(r=>r.data.usage[k]!==undefined)?sum(k):'未知').join(' / ')}</dd></dl><p>未提供的用量為未知；不推算費用。</p>`;
    const events=[...reports,...diagnostics.filter(r=>!r.kind.startsWith('REQUEST_'))];
    const segments=new Map(log.floors.map((f,i)=>[f.floorEpoch,i]));
    events.sort((a,b)=>(segments.get(a.floorEpoch)??-1)-(segments.get(b.floorEpoch)??-1)||a.timestamp-b.timestamp);
    const eventBody=`<p>保留 ${events.length} 筆，顯示最近 ${Math.min(events.length,60)} 筆（由新至舊）。</p>`+events.slice(-60).reverse().map(r=>panel(`${stamp(r)} · ${text(r.kind || r.payload.type)}`,json(r,2000))).join('');
    const pairs=new Map();
    for(const r of diagnostics) if(r.kind==='REQUEST_STARTED'||r.kind==='REQUEST_FINISHED') {
      const key=JSON.stringify([r.floorEpoch,r.data.requestId]);
      if(!pairs.has(key)) pairs.set(key,{record:r});
      const p=pairs.get(key);p[r.kind==='REQUEST_STARTED'?'start':'end']=r;
    }
    const decisions=[...pairs.values()];
    const decisionBody=`<p>保留 ${decisions.length} 組，顯示最近 ${Math.min(decisions.length,20)} 組。缺少端點可能因容量捨棄；內容顯示上限每端 8000 字元。</p>`+decisions.slice(-20).reverse().map(p=>panel(`${stamp(p.record)} · ${text(p.record.data.requestId)} · ${text(p.end?.data.code || '缺少結束紀錄')}`,
      `<p>輸入快照</p>${p.start?json(p.start.data):'<p>缺少開始紀錄</p>'}<p>回覆、驗證與用量</p>${p.end?json(p.end.data):'<p>缺少結束紀錄</p>'}`)).join('');
    return `<section class="commander-settlement" aria-label="AI 結算診斷"><h3>AI 結算診斷</h3>${panel('AI 統計',stats)}${panel('事件歷史',eventBody)}${panel('決策紀錄',decisionBody)}</section>`;
  }
  const api={renderSettlement};
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.BlindSpotSettlement=api;
})(typeof globalThis==='object'?globalThis:this);
