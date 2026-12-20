/* [모듈] js/publish.js — 작성소 날짜보기·근무표 배포·배포 기록·신휴가 가져오기 | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
function wsShowDay(dateStr) {
  _draftCellMode = true;
  showDayModal(dateStr);
}

function publishSchedule() {
  if (!isAdmin) return;
  // 11-14 사용자: "12월 시안을 짜다가 11월을 고쳐 배포했더니 12월 시안까지 같이 배포됨" — 예전엔 초안 전체(모든 날짜)를 근무표에 붙였음.
  // 이제 작성소 화면의 기간(시작~끝)만 배포 — 그 밖의 날짜(짜던 다음 달 시안·지난 달 초안)는 근무표에 손대지 않음
  const rs = wsRangeStart || data.draft.rangeStart, re = wsRangeEnd || data.draft.rangeEnd;
  if (!rs || !re || rs > re) { toast('배포할 기간(시작~끝)을 먼저 정해 주세요.','error'); return; }
  const draftSched = data.draft.schedule || {}, draftLv = data.draft.newLeaves || {};
  const days = []; for (let d = rs; d <= re; d = addDays(d, 1)) days.push(d);
  if (!days.some(d => draftSched[d])) { toast('이 기간('+rs+' ~ '+re+')에 초안이 없습니다.','error'); return; }
  if (!confirm('이 기간만 배포해요:\n\n'+rs+' ~ '+re+' ('+days.length+'일)\n\n그 밖의 날짜(짜고 있는 다른 달 시안 등)는 배포하지 않아요.')) return;
  data.draft.rangeStart = rs; data.draft.rangeEnd = re;
  // draft → published: 범위 내 기존 데이터 먼저 제거 후 그 기간만 덮어쓰기
  for (const ds of days) {
    delete data.schedule[ds];
    delete data.newLeaves[ds];
    if (draftSched[ds]) data.schedule[ds] = JSON.parse(JSON.stringify(draftSched[ds]));
    if (draftLv[ds]) data.newLeaves[ds] = [...draftLv[ds]];
  }
  // tableRange를 draft 범위로 맞춤
  if (data.draft.rangeStart) { tableRangeStart=data.draft.rangeStart; tableRangeEnd=data.draft.rangeEnd; }
  // 배포 기록 저장
  if (!data.deployLog) data.deployLog = [];
  const now = new Date();
  const pad = n => String(n).padStart(2,'0');
  const label = `${now.getFullYear()}년 ${now.getMonth()+1}월 ${now.getDate()}일 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const rangeLabel = data.draft.rangeStart && data.draft.rangeEnd
    ? ` (${data.draft.rangeStart} ~ ${data.draft.rangeEnd})`
    : '';
  // 데스크 새 이름(8데A·8데B, core.js deskName)은 처음 배포하는 새 기간부터 — 그 시작일로 고정(12-21). 지난 기간을 다시 배포하면(끝이 배포한 기간 안) 안 바뀜
  if (data.draft.rangeStart && data.draft.rangeEnd && !(data.settings && data.settings.deskNameFrom) && data.draft.rangeStart > '2026-12-21' && data.draft.rangeEnd >= deskNameFrom()) {
    if (!data.settings) data.settings = {};
    data.settings.deskNameFrom = data.draft.rangeStart;
  }
  data.deployLog.unshift({ at: label, range: rangeLabel, ts: now.toISOString() });
  // 근무표 탭은 배포한 기간 단위로만 봄(js/table-view.js tablePeriods) — 배포 기록은 지울 수 있고 1년 지나면 빠지니 기간은 따로 남김
  if (data.draft.rangeStart && data.draft.rangeEnd) {
    if (!Array.isArray(data.pubPeriods)) data.pubPeriods = data.deployLog.slice(1).reverse().map(l => { const m = String(l.range||'').match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/); return m ? { s: m[1], e: m[2], ts: l.ts||'', at: l.at||'' } : null; }).filter(Boolean);   // 처음 한 번: 지금까지 배포 기록에서
    data.pubPeriods.push({ s: data.draft.rangeStart, e: data.draft.rangeEnd, ts: now.toISOString(), at: label });
    data.pubPeriods = data.pubPeriods.slice(-120);
  }
  data.deployLog = data.deployLog.filter(l => !l.ts || (Date.now()-new Date(l.ts).getTime()) < 365*24*3600*1000);
  saveData(data);
  renderDeployLog();
  renderHome();
  renderTable();
  // 관리자 테스트(읽기 전용) 모드: 저장도 안 됐으니 전 직원 알림도 보내지 않음
  if (isAdminTest) { toast('관리자 테스트 모드 — 배포·알림을 하지 않았어요.','error'); return; }
  toast('근무표가 배포되었습니다.','success');
  if (typeof _wsMobPublished === 'function') _wsMobPublished();   // 휴대폰 작성소: 초안은 배포할 때만 서버로 → 회사 PC 작성소로(12-14)
  // 배포 알림: 전 직원에게 보낼지 매번 확인
  if (confirm('근무표를 배포했습니다.\n\n전 직원에게 "근무표 업데이트" 알림을 보낼까요?')) {
    _sendPublishPush(label);
  }
}

function renderDeployLog() {
  const el = document.getElementById('ws-deploy-log');
  if (!el) return;
  const logs = data.deployLog || [];
  if (!logs.length) { el.innerHTML = '<span style="color:var(--muted);font-size:11px;">배포 기록 없음</span>'; return; }
  el.innerHTML = logs.map((l,i) => `
    <div style="display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid var(--border);font-size:12px;">
      <span style="color:var(--muted);font-size:10px;min-width:18px;">#${i+1}</span>
      <span style="font-weight:600;">📦 ${l.at}</span>
      <span style="color:var(--muted);">${l.range||''}</span>
    </div>`).join('');
}
function _deployLogs1y(){ return (data.deployLog||[]).filter(l => !l.ts || (Date.now()-new Date(l.ts).getTime()) < 365*24*3600*1000); }
function renderDeployLogHtml(){
  const logs=_deployLogs1y();
  const rows = logs.length ? logs.map((l,i)=>`
    <div style="display:flex;align-items:center;gap:11px;padding:13px 0;border-top:1px solid var(--border);">
      <div style="width:26px;height:26px;border-radius:9px;background:var(--surface2);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:var(--muted);flex-shrink:0;">${i+1}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13.5px;font-weight:700;color:var(--text);word-break:keep-all;">${l.at}</div>
        ${l.range?`<div style="font-size:11.5px;color:var(--muted);margin-top:1px;">${(l.range||'').trim()}</div>`:''}
      </div>
      <button onclick="deleteDeployRecord(${i})" style="flex-shrink:0;background:var(--danger-bg);color:var(--danger);border:1px solid var(--danger-border);border-radius:9px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;">삭제</button>
    </div>`).join('') : '<div style="text-align:center;color:var(--muted);font-size:13px;padding:36px 0;">배포 기록이 없습니다.</div>';
  return `<div class="modal-header"><div class="mh-title">배포 기록</div><button class="modal-close" onclick="closeDeployLog()">✕</button></div>
    <div class="poll-scroll" style="padding:12px 20px 18px;">
      <div style="font-size:12px;color:var(--muted);margin-bottom:2px;">최근 1년간의 배포 내역이 보관됩니다.</div>
      ${rows}
    </div>`;
}
function openDeployLog(){ const c=document.getElementById('deploy-log-card'); if(!c) return; c.innerHTML=renderDeployLogHtml(); const m=document.getElementById('deploy-log-modal'); if(m) m.style.display='flex'; }
function closeDeployLog(){ _animModalClose(document.getElementById('deploy-log-modal')); }
function deleteDeployRecord(i){
  const logs=_deployLogs1y(); const rec=logs[i]; if(!rec) return;
  if(!confirm('이 배포 기록을 삭제할까요?')) return;
  const idx=(data.deployLog||[]).indexOf(rec);
  if(idx>=0){ data.deployLog.splice(idx,1); saveData(data); }
  openDeployLog();
}

function importLeaveToWorkshop() {
  if (!isAdmin) return;
  const entries=data.leaveReq?.entries||{};
  if(!Object.keys(entries).length){toast('가져올 휴가 신청 데이터가 없습니다.','error');return;}
  if(!data.draft.newLeaves) data.draft.newLeaves={};
  // 워크샵 범위 기준으로 필터, entries의 날짜는 완전 덮어쓰기(취소 반영)
  const wsStart=wsRangeStart?new Date(wsRangeStart+'T00:00:00'):null;
  const wsEnd=wsRangeEnd?new Date(wsRangeEnd+'T00:00:00'):null;
  let cnt=0;
  Object.entries(entries).forEach(([dateStr,ids])=>{
    if(wsStart&&wsEnd){
      const d=new Date(dateStr+'T00:00:00');
      if(d<wsStart||d>wsEnd) return;
    }
    // 기존 데이터 완전 교체 (취소된 휴가도 반영)
    data.draft.newLeaves[dateStr]=[...ids];
    cnt+=ids.length;
  });
  saveData(data);
  renderWorkshopTable();
  toast(`신휴가 ${cnt}건 반영했습니다.`,'success');
}

