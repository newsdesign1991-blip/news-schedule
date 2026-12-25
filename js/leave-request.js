/* [모듈] js/leave-request.js — 휴가신청(표·팝업·셀 단위 변경 대기열/동기화) | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== 휴가신청 =====
function _fmtLrDeadline(dl) {
  if (!dl) return '';
  const d = new Date(dl);
  if (isNaN(d.getTime())) return dl;
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}
function _checkLeaveReqDeadline() {
  const lr = data.leaveReq;
  if (lr && lr.isOpen && lr.deadline && new Date() >= new Date(lr.deadline)) {
    lr.isOpen = false; // 마감 판정은 로컬 표시만 변경. 신청 저장도 서버 최신 마감 조건을 확인한다.
  }
}
// ── 지난 신청 기간 보기(관리자, 12-03 사용자): ‹ › 로 예전 기간 표를 읽기 전용으로 ──
// 기간을 바꿀 때 바뀌기 전 기간을 leaveReq.history 에 남김(_lrPushHist). 그 전(기록 없던 때) 기간은 신청이 남은 날짜를 묶어 추정(entries 는 지우지 않으니 남아 있음)
let _lrPastKey = null, _lrShowingPast = false;   // null = 지금 기간
function _lrPushHist(lr, s, e){   // OPEN 한 적 없는 준비 기간(prep)은 안 남김
  if(!lr.rangeStart||!lr.rangeEnd||(lr.rangeStart===s&&lr.rangeEnd===e)||lr.prep) return;
  const h=(Array.isArray(lr.history)?lr.history:[]).filter(x=>x&&!(x.rangeStart===lr.rangeStart&&x.rangeEnd===lr.rangeEnd));
  h.push({rangeStart:lr.rangeStart,rangeEnd:lr.rangeEnd,deadline:lr.deadline||'',openedAt:lr.openedAt||''});
  lr.history=h.slice(-80);
}
function _lrPeriods(lr){   // 날짜 순, 지금 기간은 cur:true
  const cur=lr.rangeStart&&lr.rangeEnd?{rangeStart:lr.rangeStart,rangeEnd:lr.rangeEnd,deadline:lr.deadline||'',cur:true}:null;
  const map=new Map();
  (Array.isArray(lr.history)?lr.history:[]).forEach(h=>{ if(h&&h.rangeStart&&h.rangeEnd&&h.rangeStart<=h.rangeEnd) map.set(h.rangeStart+'~'+h.rangeEnd,{rangeStart:h.rangeStart,rangeEnd:h.rangeEnd,deadline:h.deadline||''}); });
  if(cur) map.delete(cur.rangeStart+'~'+cur.rangeEnd);
  const known=[...map.values()].concat(cur?[cur]:[]);
  const ents=lr.entries||{};
  const days=Object.keys(ents).filter(ds=>/^\d{4}-\d{2}-\d{2}$/.test(ds)&&(ents[ds]||[]).length&&!known.some(p=>ds>=p.rangeStart&&ds<=p.rangeEnd)).sort();
  const gap=(a,b)=>Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/864e5);
  // 근무표 배포 기간(tablePeriods)에 든 날은 그 기간 하나로(붙어 있는 두 기간이 한 덩어리가 되지 않게), 아니면 10일 넘게 비면 다른 기간
  let TP=[]; try{ TP=typeof tablePeriods==='function'?tablePeriods():[]; }catch(e){}
  const guess=[], byPub=new Map(), rest=[];
  days.forEach(ds=>{ const tp=TP.find(p=>ds>=p.s&&ds<=p.e); if(!tp){ rest.push(ds); return; } const k=tp.s+'~'+tp.e, o=byPub.get(k); if(o) o.max=ds; else byPub.set(k,{tp,min:ds,max:ds}); });
  byPub.forEach(({tp,min,max})=>{ const hit=known.some(p=>!(tp.e<p.rangeStart||tp.s>p.rangeEnd)); guess.push(hit?{rangeStart:min,rangeEnd:max,guess:true}:{rangeStart:tp.s,rangeEnd:tp.e,guess:true}); });
  let g=null;
  rest.forEach(ds=>{ if(g&&gap(g.rangeEnd,ds)<=10) g.rangeEnd=ds; else { g={rangeStart:ds,rangeEnd:ds,guess:true}; guess.push(g); } });
  return [...map.values(),...guess,...(cur?[cur]:[])].sort((a,b)=>a.rangeStart<b.rangeStart?-1:a.rangeStart>b.rangeStart?1:(a.cur?1:b.cur?-1:0));
}
function lrPeriodGo(dir){   // -1 이전 · 1 다음 · 0 지금 기간
  if(!isAdmin) return;
  const P=_lrPeriods(data.leaveReq||{});
  let i=_lrPastKey?P.findIndex(p=>!p.cur&&p.rangeStart+'~'+p.rangeEnd===_lrPastKey):-1;
  if(i<0) i=P.findIndex(p=>p.cur); if(i<0) i=P.length;   // 지금 기간이 없으면 맨 끝 다음
  const t=dir===0?null:P[i+dir];
  _lrPastKey=t&&!t.cur?t.rangeStart+'~'+t.rangeEnd:null;
  renderLeaveReqView();
}
function _lrMd(ds){ const d=new Date(ds+'T00:00:00'); return `${d.getMonth()+1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})`; }
function renderLeaveReqView() {
  _lrRestorePending();_lrOverlayPending();
  _checkLeaveReqDeadline();   // 마감 시각이 지났으면 자동으로 닫기
  const lr = data.leaveReq || {};
  let isOpen = !!lr.isOpen;
  let rs = lr.rangeStart||'', re = lr.rangeEnd||'';
  let dl = lr.deadline||'';
  const entries = lr.entries||{};
  const hasEntries = Object.keys(entries).some(d=>(entries[d]||[]).length);
  let prep = !isOpen && !!lr.prep;   // OPEN 전 준비(12-03): 관리자가 기간을 새로 고르면 그때부터 OPEN 까지 — 직원에겐 안 보이고 관리자는 미리 휴가를 넣어 둠
  // 관리자: 지난 기간 ‹ › (보는 동안은 읽기 전용 — 표·비고 못 고침, 이름 눌러도 안 열림)
  let perNav = '', past = null;
  if (isAdmin) {
    const P=_lrPeriods(lr);
    let i=_lrPastKey?P.findIndex(p=>!p.cur&&p.rangeStart+'~'+p.rangeEnd===_lrPastKey):-1;
    if(i<0){ _lrPastKey=null; i=P.findIndex(p=>p.cur); }
    past = i>=0&&!P[i].cur ? P[i] : null;
    const ci = i>=0 ? i : P.length, hasPrev = ci>0, hasNext = !!past;   // 지난 기간에서 › = 다음 기간 또는 지금
    if (P.length>(P.some(p=>p.cur)?1:0)) {
      const pastN = P.filter(p=>!p.cur).length, pastI = past ? P.slice(0,i+1).filter(p=>!p.cur).length : 0;
      const mid = past
        ? `<b>지난 신청 · ${_lrMd(past.rangeStart)} ~ ${_lrMd(past.rangeEnd)}</b><span>${past.guess?'예전 기록(신청 남은 날로 기간 추정) · ':''}보기만 · ${pastI}/${pastN}</span>`
        : `<b>지금 기간${rs&&re?` · ${_lrMd(rs)} ~ ${_lrMd(re)}`:''}</b><span>‹ 를 누르면 지난 신청 ${pastN}개를 볼 수 있어요</span>`;
      perNav = `<div class="lr-per-nav${past?' past':''}">
        <button type="button" class="lr-per-btn" onclick="lrPeriodGo(-1)" ${hasPrev?'':'disabled'} aria-label="이전 신청 기간">${LR_SVG('<path d="M14.5 6 8.5 12l6 6"/>')}</button>
        <div class="lr-per-mid">${mid}</div>
        <button type="button" class="lr-per-btn" onclick="lrPeriodGo(1)" ${hasNext?'':'disabled'} aria-label="다음 신청 기간">${LR_SVG('<path d="m9.5 6 6 6-6 6"/>')}</button>
        ${past?`<button type="button" class="lr-per-now" onclick="lrPeriodGo(0)">지금 기간으로</button>`:''}
      </div>`;
    }
    if (past) { isOpen=false; prep=false; rs=past.rangeStart; re=past.rangeEnd; dl=past.deadline||''; }
  }
  _lrShowingPast = !!past;

  // 마감일 배너 (사용자 화면 가장 위)
  let deadlineBanner = '';
  if (isAdmin) {
    // 관리자는 아래 상태 줄(열림·닫힘)이 대신함 — 같은 말 두 번 안 함
  } else if (prep) {
    deadlineBanner = '';
  } else if (isOpen && dl) {
    deadlineBanner = `<div style="display:flex;align-items:center;gap:9px;background:rgba(16,185,129,.09);border:1px solid rgba(16,185,129,.28);border-radius:15px;padding:13px 17px;margin-bottom:14px;font-size:13.5px;font-weight:700;color:#0e9f6e;">📅 휴가 신청 마감: ${_fmtLrDeadline(dl)} 까지</div>`;
  } else if (!isOpen && (hasEntries || dl)) {
    deadlineBanner = `<div style="display:flex;align-items:center;gap:9px;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.28);border-radius:15px;padding:13px 17px;margin-bottom:14px;font-size:13.5px;font-weight:700;color:#e0483c;">⛔ 휴가 신청이 마감되었습니다${dl?` (마감: ${_fmtLrDeadline(dl)})`:''}</div>`;
  }

  deadlineBanner=_lrSyncBanner()+deadlineBanner;
  // 관리자 컨트롤
  let adminCtrl = '';
  if (isAdmin && !past) {
    // 지금 상태를 맨 위에 크게(12-03 사용자: 마감 지나 저절로 닫힌 걸 '열기 버튼'만 보고 몰랐음). 아래 OPEN/CLOSE 는 '할 일' 단추
    const dlTxt = dl ? _fmtLrDeadline(dl) : '';
    const dlPast = !!dl && Date.now() >= new Date(dl).getTime();
    const rng = rs && re ? `${rs} ~ ${re}` : '';
    let stCls, stPill, stDesc;
    if (isOpen) { stCls='on'; stPill='신청 열림'; stDesc=`${rng} · ${dl?`<b>${dlTxt}</b>까지 직원들이 신청할 수 있어요`:'마감 없음 — CLOSE 를 누를 때까지 신청할 수 있어요'}`; }
    else if (prep) { stCls='prep'; stPill='OPEN 전 준비'; stDesc=`${rng} · 직원들에겐 아직 안 보여요. 이름이나 칸을 눌러 미리 휴가를 넣어 두고 OPEN 을 누르세요`; }
    else if (dlPast && rng) { stCls='off'; stPill='닫힘 · 마감 지남'; stDesc=`${rng} · 마감 <b>${dlTxt}</b>이 지나 자동으로 닫혔어요. 다시 받으려면 기간·마감을 새로 고르고 OPEN`; }
    else if (rng) { stCls='off'; stPill='닫힘'; stDesc=`${rng} · CLOSE 로 닫혀 있어요. 다시 열려면 OPEN`; }
    else { stCls='off'; stPill='닫힘'; stDesc='신청 기간을 고르면 OPEN 전에 미리 휴가를 넣어 둘 수 있어요'; }
    const HL = rs&&re ? _lrHolList(rs,re) : [], hwd = HL.filter(ds=>isWeekdayForm(ds)).length;
    const holChip = HL.length ? `<button type="button" class="lr-hol-chip" onclick="lrAskHolidays()" title="공휴일을 평일처럼·주말처럼 다시 정하기">공휴일 ${HL.length}일 · 평일처럼 ${hwd} · 주말처럼 ${HL.length-hwd}</button>` : '';
    adminCtrl = `<div style="background:var(--surface2);border:1px solid var(--border);border-radius:16px;padding:16px;margin-bottom:14px;">
      <div class="lr-adm-head"><span class="lr-adm-pill ${stCls}"><i aria-hidden="true"></i>${stPill}</span><span class="lr-adm-desc">${stDesc}</span>${holChip}</div>
      <div style="display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap;">
        <div class="form-group" style="margin:0;"><label class="form-label">신청 기간</label>
          <div style="display:flex;align-items:center;gap:6px;">
            <input type="date" class="form-input" id="lr-start" value="${rs}" ${isOpen?'disabled':''} style="width:auto;" onchange="lrRangeInput()">
            <span style="color:var(--muted);">~</span>
            <input type="date" class="form-input" id="lr-end" value="${re}" ${isOpen?'disabled':''} style="width:auto;" onchange="lrRangeInput()">
          </div></div>
        <div class="form-group" style="margin:0;"><label class="form-label">신청 마감 (날짜·시간)</label>
          <input type="datetime-local" class="form-input" id="lr-deadline" value="${dl}" ${isOpen?'disabled':''} style="width:auto;" onchange="lrRangeInput()"></div>
        <button type="button" class="lr-adm-btn ${isOpen?'close':'open'}" onclick="toggleLeaveReq()">${isOpen?LR_IC_STOP+'CLOSE':LR_IC_PLAY+'OPEN'}</button>
        <button type="button" class="lr-adm-btn ghost" onclick="importLeaveReq()">${LR_IC_IMPORT}근무표로 가져오기</button>
        ${isOpen?`<button type="button" class="lr-adm-btn soft" onclick="sendLeaveReqNotice()">${LR_IC_BELL}신청 알림 보내기</button>`:''}
      </div>${rs&&re?_lrBlkBar(lr,rs,re):''}
    </div>`;
  }

  // 비관리자: 드롭다운 + 열 클릭 병행
  let userSel = '';
  if (!isAdmin) {
    if (prep) {   // OPEN 전 — 관리자가 미리 넣은 휴가·새 기간은 아직 안 보여 줌
      document.getElementById('leavereq-content').innerHTML = deadlineBanner +
        `<div style="padding:40px 0;text-align:center;color:var(--muted);font-size:14px;">휴가 신청이 아직 열리지 않았어요.</div>`;
      return;
    }
    if (!isOpen && !hasEntries) {
      document.getElementById('leavereq-content').innerHTML = deadlineBanner +
        `<div style="padding:40px 0;text-align:center;color:var(--muted);font-size:14px;">현재 휴가 신청 기간이 아닙니다.</div>`;
      return;
    }
    if (isOpen) {
      const myId = (currentUser && currentUser.staffId) ? currentUser.staffId : '';
      const myStaff = myId ? staffById(myId) : null;
      if (myStaff) {
        // 로그인 사용자: 본인 신청 버튼만 노출 (다른 사람 열은 읽기전용)
        leaveReqUserId = myId; localStorage.setItem('nd_lr_user', myId);
        userSel = `<div style="margin-bottom:14px;display:flex;align-items:center;gap:11px;flex-wrap:wrap;">
          <button class="btn" style="background:linear-gradient(135deg,#4a94ff,#2f77f6);color:#fff;border:none;padding:10px 18px;font-size:13.5px;font-weight:800;border-radius:12px;white-space:nowrap;cursor:pointer;box-shadow:0 3px 9px -3px rgba(49,130,246,.5);" onclick="openLrPopup('${myId}')">내 휴가 신청하기</button>
          <span style="font-size:12px;color:var(--muted);line-height:1.45;"><b style="color:var(--text);">${myStaff.name}</b>님, 본인 열만 신청할 수 있어요 · 표에서 본인 열을 눌러도 됩니다</span>
        </div>`;
      } else {
        // 폴백(이름 미매칭): 기존 드롭다운 유지
        const autoId = leaveReqUserId;
        const opts = data.staff.filter(s=>s.active!==false)
          .map(s=>`<option value="${s.id}" ${s.id===autoId?'selected':''}>${s.name} (${s.dept})</option>`).join('');
        userSel = `<div style="margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span style="font-size:12.5px;font-weight:700;color:var(--muted);">내 이름 선택</span>
          <div style="display:flex;align-items:center;gap:7px;">
            <select class="form-select" id="lr-user-sel" style="width:172px;border-radius:12px;font-size:13px;">
              <option value="">-- 선택하세요 --</option>${opts}
            </select>
            <button class="btn" style="background:linear-gradient(135deg,#4a94ff,#2f77f6);color:#fff;border:none;padding:9px 17px;font-size:13px;font-weight:800;border-radius:12px;white-space:nowrap;cursor:pointer;box-shadow:0 3px 9px -3px rgba(49,130,246,.5);" onclick="(function(){const v=document.getElementById('lr-user-sel').value;if(!v){toast('이름을 선택하세요.','error');return;}setLeaveReqUser(v);openLrPopup(v);})()">확인</button>
          </div>
          <span style="font-size:11.5px;color:var(--muted);">또는 표에서 셀을 클릭</span>
        </div>`;
      }
    }
  }

  // 테이블 생성
  let tableHtml = '';
  if (rs && re) {
    const dates=[];
    let cur=new Date(rs+'T00:00:00'), end=new Date(re+'T00:00:00');
    while(cur<=end){dates.push(new Date(cur));cur.setDate(cur.getDate()+1);}

    const DEPT_ORDER=['VW','조근','CG','PROJECT','SPORTS'];   // XR은 CG 원래 자리에(이름만 XR 색, 11-04 — js/core.js cgXrCols)
    const DEPT_COLOR={VW:'var(--vw)',CG:'var(--cg)',PROJECT:'var(--project)',SPORTS:'var(--sports)',XR:'var(--project)','조근':'var(--vw)'};   // XR 이름 = PROJECT 이름 색(11-09 사용자)
    const DEPT_BG={XR:'var(--xr-bg)','조근':'var(--vw-bg)'};
    const cols=[];
    const _mem=dept=>data.staff.filter(s=>deptOn(s,rs)===dept&&s.active!==false&&_freelancerActiveInRange(s,dates));
    DEPT_ORDER.forEach(dept=>{
      if(dept==='CG'){ cgXrCols(_mem('CG'),_mem('XR'),rs).forEach(s=>cols.push({...s,_dept:s._dept==='xr'?'XR':'CG',_grp:'CG'})); return; }
      const _ms=_mem(dept).sort((a,b)=>(a.employmentType==='freelancer'?1:0)-(b.employmentType==='freelancer'?1:0));
      (dept==='VW'?deskFirst(_ms,rs):_ms).forEach(s=>cols.push({...s,_dept:dept,_grp:dept}));   // VW 주데스크 = 맨 앞(12-24)
    });
    const notes=lr.notes||{};

    let cg='<col style="width:46px"><col style="width:36px">';
    cols.forEach(()=>{ cg+='<col>'; });
    cg+='<col style="width:60px"><col style="width:150px">';   // 확인·비고

    // thead row1 — dept groups
    let th1='<tr class="dept-row"><th class="date-th" rowspan="2">날짜</th><th class="dow-th" rowspan="2">요일</th>';
    DEPT_ORDER.forEach(dept=>{
      const cnt=cols.filter(c=>c._grp===dept).length;
      if(cnt) th1+=`<th class="dept-group" colspan="${cnt}" style="background:${DEPT_BG[dept]||''};color:${DEPT_COLOR[dept]||'var(--text)'};">${dept} (${cnt}명)</th>`;
    });
    th1+=`<th rowspan="2" style="background:#fef2f2;color:#d06b64;font-size:10px;font-weight:800;white-space:nowrap;">확인</th>`;
    th1+=`<th rowspan="2" style="font-size:10px;font-weight:800;background:var(--th-remark-bg);color:var(--th-remark-fg);white-space:nowrap;">비고</th></tr>`;

    // thead row2 — names (클릭하면 팝업)
    let th2='<tr>';
    cols.forEach(s=>{
      th2+=`<th class="name-th" onclick="openLrPopup('${s.id}')" style="background:${DEPT_BG[s._dept]||''};color:${DEPT_COLOR[s._dept]||'var(--text)'};cursor:pointer;" title="${s.name} 클릭하여 신청">${s.name}</th>`;
    });
    th2+='</tr>';

    const DOW_KR=['일','월','화','수','목','금','토'];
    const todayStr=toDateStr(new Date().getFullYear(),new Date().getMonth()+1,new Date().getDate());
    let tb='';
    dates.forEach(dt=>{
      const dow=dt.getDay();
      const dateStr=toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate());
      const isWE=dow===0||dow===6;
      const isHoli=!!(data.holidays&&data.holidays[dateStr]);
      const dowCls=dow===0?'sun':dow===6?'sat':'';
      const dayCount=_lrCountList(dateStr).length, flags=_lrFlags(dateStr), blk=_lrBlocked(dateStr,lr), full=!blk&&dayCount>LR_OVER;   // 근무 인원(PROJECT·SPORTS 뺌) 휴가가 5명 넘으면 줄 빨강(11-04)
      tb+=`<tr class="${isWE||isHoli?'weekend':''} ${dateStr===todayStr?'today-row':''}${full?' lr-full':''}${blk?' lr-blk':''}"${full?` title="휴가 ${dayCount}명 — ${LR_OVER}명 넘음"`:blk?' title="휴가 신청을 받지 않는 날"':''}>`;
      tb+=`<td class="date-td">${dt.getMonth()+1}/${dt.getDate()}</td>`;
      tb+=`<td class="dow-td ${dowCls}">${DOW_KR[dow]}</td>`;
      cols.forEach(s=>{
        const hasLeave=(entries[dateStr]||[]).includes(s.id), fl=hasLeave&&flags[s.id];   // 6번째 이후·데스크 공백 = 주황
        if(blk){ tb+=`<td class="lr-blk-c"${isAdmin?` data-sid="${s.id}"`:''}${hasLeave?' style="background:#FFE0B2;color:#c79a5e;font-weight:700;"':''}>${hasLeave?'신휴가':'<span class="cell-off">-</span>'}</td>`; return; }   // 신청 안 받는 날 = 원래 칸이 투명해진 모습(css), 직원은 data-sid 없음 → 눌러도 창이 안 열림, 관리자는 열림(12-25 사용자: 관리자는 넣을 수 있게)
        if(hasLeave&&_lrNoCount(s.id,dateStr)){ tb+=`<td data-sid="${s.id}" class="lr-nc" style="cursor:pointer;" title="근무 인원에 안 드는 부서 — 휴가 인원에 안 셈">신휴가</td>`; return; }   // PROJECT·SPORTS = 연한 초록
        const bg=fl?'#FCA08A':hasLeave?'#FFE0B2':'';   // 몰린 날 신청 = 붉은 주황(10-17 '약간 더 빨갛게')
        const color=fl?'#9f1d10':hasLeave?'#c79a5e':'';
        const fw=hasLeave?'700':'500';
        const text=hasLeave?'신휴가':'<span class="cell-off">-</span>';
        const st=bg?`background:${bg};color:${color};font-weight:${fw};`:(color?`color:${color};`:'');
        tb+=`<td data-sid="${s.id}" style="cursor:pointer;${st}"${fl?` title="${fl==='desk'?'데스크가 모자라게 되는 신청':'6번째 이후 신청'}"`:''}>${text}</td>`;
      });
      if(blk){
        tb+=`<td class="lr-blk-c" style="font-size:10px;white-space:nowrap;">${dayCount?dayCount+'명':'안 받음'}</td>`;
      } else if(dayCount>=4){
        tb+=`<td style="color:#dc2626;font-weight:800;font-size:10px;white-space:nowrap;background:#fef2f2;border:1px solid #fca5a5;text-align:center;">⚠ ${dayCount}명</td>`;
      } else {
        tb+=`<td style="color:var(--muted);font-size:10px;text-align:center;">${dayCount||''}</td>`;
      }
      // 비고: 관리자만 직접 씀(11-04), 나머지는 보기만
      const nt=notes[dateStr]||'';
      tb+=isAdmin&&!past?`<td class="lr-note"><input class="lr-note-in" value="${_pEsc(nt)}" aria-label="${dt.getMonth()+1}/${dt.getDate()} 비고" onchange="lrNoteSet('${dateStr}',this)" onkeydown="if(event.key==='Enter')this.blur()"></td>`:`<td class="lr-note">${_pEsc(nt)}</td>`;
      tb+='</tr>';
    });

    tableHtml=`<div style="overflow-x:auto;-webkit-overflow-scrolling:touch;width:100%;"><table class="excel-table lreq-table${past?' lr-past':''}">
      <colgroup>${cg}</colgroup>
      <thead>${th1}${th2}</thead>
      <tbody>${tb}</tbody>
    </table></div>`;
  } else if (isAdmin) {
    tableHtml='<div style="color:var(--muted);font-size:13px;padding:20px 0;">날짜 범위를 설정하고 OPEN을 눌러 휴가 신청을 시작하세요.</div>';
  }

  document.getElementById('leavereq-content').innerHTML = deadlineBanner + perNav + adminCtrl + userSel + tableHtml;
}

// 휴가신청 편집 주체: 비관리자는 로그인한 본인(currentUser.staffId)으로 고정
function _lrMyId(){ return (!isAdmin && currentUser && currentUser.staffId) ? currentUser.staffId : leaveReqUserId; }
function setLeaveReqUser(id) {
  if (!isAdmin && currentUser && currentUser.staffId) id = currentUser.staffId;   // 본인만 신청 가능
  leaveReqUserId = id;
  localStorage.setItem('nd_lr_user', id);
  renderLeaveReqView();
  if (id) openLrPopup(id);
}

// 신휴가 팝업 표 행 HTML (셀 클릭 시 팝업 재생성 없이 이 부분만 갱신 → 번쩍임 방지)
function _lrRowsHtml(staffId){
  const lr = data.leaveReq || {};
  const entries = lr.entries || {};
  const rs = lr.rangeStart, re = lr.rangeEnd;
  const staff = staffById(staffId);
  if(!staff || !rs || !re) return '';
  const isOpen = !!lr.isOpen;
  const canEdit = isAdmin || (isOpen && _lrMyId() === staffId);
  const DOW_KR = ['일','월','화','수','목','금','토'];
  const todayStr = toDateStr(new Date().getFullYear(), new Date().getMonth()+1, new Date().getDate());
  const TD = 'height:34px;vertical-align:middle;text-align:center;white-space:nowrap;font-size:12px;border-bottom:1px solid var(--border);';
  const TD_WE = 'height:34px;vertical-align:middle;text-align:center;white-space:nowrap;font-size:12px;border-bottom:1px solid var(--border);background:var(--wk-bg);';
  const dates=[]; let cur=new Date(rs+'T00:00:00'), end=new Date(re+'T00:00:00');
  while(cur<=end){ dates.push(new Date(cur)); cur.setDate(cur.getDate()+1); }
  let rows='';
  dates.forEach(dt=>{
    const dow=dt.getDay();
    const dateStr=toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate());
    const isWE=dow===0||dow===6;
    const isHoli=!!(data.holidays && data.holidays[dateStr]);
    let base=isWE||isHoli?TD_WE:TD;
    const dowColor=dow===0?'color:var(--pop-dow-sun);':dow===6?'color:var(--pop-dow-sat);':'';
    const todayExtra=dateStr===todayStr?'color:#5d6fb0;font-weight:800;':'font-weight:700;';
    const _todayTr=dateStr===todayStr?' style="background:var(--pop-today-bg);"':'';
    const hasLeave=(entries[dateStr]||[]).includes(staffId);
    const dayCount=_lrCountList(dateStr).length;   // PROJECT·SPORTS 뺌(11-04)
    if(_lrBlocked(dateStr,lr)){   // 신청 안 받는 날(12-25): 회색 — 직원은 못 누름, 관리자는 한 번 묻고 넣음
      const bt='color:inherit;';
      rows+=`<tr class="lr-blk-tr"><td style="${base}${bt}padding:0 8px;font-weight:700;">${dt.getMonth()+1}/${dt.getDate()}</td><td style="${base}${bt}${dowColor}padding:0 6px;">${DOW_KR[dow]}</td><td ${isAdmin?`onclick="lrPopupCellClick('${staffId}','${dateStr}')" style="cursor:pointer;${base}${bt}"`:`style="${base}${bt}"`}>${hasLeave?'신휴가 · ':''}신청 안 받음</td><td style="${base}${bt}padding:0 8px;">${dayCount?dayCount+'명':''}</td></tr>`;
      return;
    }
    const over=dayCount>=4;
    if(dayCount>LR_OVER) base+='background:var(--lr-full-bg);';   // 5명 넘은 날 = 빨강
    const leaveBg=hasLeave?'background:#FFE0B2;color:#c79a5e;font-weight:700;':'';
    const clickAttr=canEdit?`onclick="lrPopupCellClick('${staffId}','${dateStr}')" style="cursor:pointer;${base}${leaveBg}"`:`style="${base}${leaveBg}"`;
    const warnCell=over?`<td style="${base}color:#dc2626;font-weight:800;background:#fef2f2;padding:0 8px;">⚠ ${dayCount}명</td>`:`<td style="${base}color:var(--muted);padding:0 8px;">${dayCount||''}</td>`;
    rows+=`<tr${_todayTr}>
      <td style="${base}${todayExtra}padding:0 8px;color:var(--text);">${dt.getMonth()+1}/${dt.getDate()}</td>
      <td style="${base}${dowColor}padding:0 6px;">${DOW_KR[dow]}</td>
      <td ${clickAttr}>${hasLeave?'신휴가':'<span style="color:var(--muted);">-</span>'}</td>
      ${warnCell}
    </tr>`;
  });
  return rows;
}
// 신휴가 팝업 '달력' 보기: 신청 기간 안의 날짜를 달력에서 눌러 신청/취소(목록과 같은 lrPopupCellClick 사용).
// 금색 동그라미 = 내 신휴가, 날짜 아래 숫자 = 그날 신청 인원(4명 이상 빨강). 열 때마다 달력부터(10-17 사용자 요청) — 목록으로 바꾸면 그 창을 닫을 때까지 유지.
let _lrView = 'cal';
let _lrCalYM = null, _lrFocusDs = null;   // _lrFocusDs: 마지막으로 누른 날짜(오른쪽 목록에서 강조)
function lrSetView(v, staffId){
  const nv = v==='cal'?'cal':'list', changed = nv!==_lrView;
  _lrView = nv;
  document.querySelectorAll('#lr-popup-overlay .lr-view-tabs button').forEach(b=>{ const on=b.dataset.v===_lrView; b.classList.toggle('on',on); b.setAttribute('aria-selected',String(on)); });
  const card=document.querySelector('#lr-popup-overlay .lr-pop');
  const apply=()=>{
    const cal=document.getElementById('lr-cal-view'), list=document.getElementById('lr-popup-scroll');
    if(cal){ _lrCalPaint(cal, staffId); cal.style.display=_lrView==='cal'?'':'none'; }
    if(list) list.style.display=_lrView==='cal'?'none':'';
    card?.classList.toggle('lr-cal-mode', _lrView==='cal');
  };
  // 보기 바꿀 때: 내용 블러로 사라짐 → 팝업 크기 슈욱 → 새 내용 또렷하게(js/nd-cal.js ndMorph)
  if(changed && card && typeof ndMorph==='function') ndMorph(card, apply, { parts: ()=>[document.getElementById('lr-cal-view'), document.getElementById('lr-popup-scroll')] });
  else apply();
}
function lrCalNav(d, staffId){
  const lr=data.leaveReq||{}; if(!_lrCalYM||!lr.rangeStart||!lr.rangeEnd) return;
  let [y,m]=_lrCalYM; m+=d; if(m<1){m=12;y--;} if(m>12){m=1;y++;}
  const k=y*12+m, [sy,sm]=lr.rangeStart.split('-').map(Number), [ey,em]=lr.rangeEnd.split('-').map(Number);
  if(k<sy*12+sm||k>ey*12+em) return;
  _lrCalYM=[y,m]; const cal=document.getElementById('lr-cal-view'); if(cal) _lrCalPaint(cal, staffId);
}
// 달력을 다시 그려도 키보드 포커스(눌렀던 날짜·이전/다음 달 버튼)를 유지
function _lrCalPaint(cal, staffId){
  const fa=document.activeElement, fk=cal.contains(fa)&&fa.dataset?fa.dataset.f:'';
  cal.innerHTML=_lrCalHtml(staffId);
  if(fk){ let t=cal.querySelector('[data-f="'+fk+'"]'); if(!t||t.disabled) t=cal.querySelector(fk.indexOf('d:')===0?'.lr-day:not(.out):not(:disabled)':'[data-f="next"]:not(:disabled), [data-f="prev"]:not(:disabled)'); if(t) t.focus(); }
}
function _lrCalHtml(staffId){
  const lr=data.leaveReq||{}, entries=lr.entries||{}, rs=lr.rangeStart, re=lr.rangeEnd;
  if(!rs||!re) return '';
  const canEdit = isAdmin || (!!lr.isOpen && _lrMyId() === staffId);
  const now=new Date(), todayStr=toDateStr(now.getFullYear(),now.getMonth()+1,now.getDate());
  const [sy,sm]=rs.split('-').map(Number), [ey,em]=re.split('-').map(Number);
  if(!_lrCalYM || _lrCalYM[0]*12+_lrCalYM[1]<sy*12+sm || _lrCalYM[0]*12+_lrCalYM[1]>ey*12+em){
    const ty=now.getFullYear(), tm=now.getMonth()+1;   // 오늘이 기간 안이면 이번 달, 아니면 기간 첫 달
    _lrCalYM = (todayStr>=rs && todayStr<=re) ? [ty,tm] : [sy,sm];
  }
  const [y,m]=_lrCalYM, k=y*12+m, lead=new Date(y,m-1,1).getDay(), days=new Date(y,m,0).getDate();
  const chev=d=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7'}"/></svg>`;
  let cells='<span></span>'.repeat(lead), mine=0, anyBlk=false;
  for(let d=1; d<=days; d++){
    const ds=toDateStr(y,m,d), inR=ds>=rs&&ds<=re, dow=(lead+d-1)%7;
    const list=entries[ds]||[], on=list.includes(staffId), cnt=_lrCountList(ds).length;   // 숫자 = 근무 인원 휴가(PROJECT·SPORTS 뺌)
    if(on && inR) mine++;
    const holi=!!(data.holidays&&data.holidays[ds]);
    if(inR && _lrBlocked(ds,lr)){   // 신청 안 받는 날(12-25): 회색·반투명 — 직원은 아예 안 눌림(disabled), 관리자는 한 번 묻고 넣음
      anyBlk=true;
      cells+=`<button type="button" data-f="d:${ds}" class="lr-day blk${on?' on':''}"${isAdmin?` onclick="lrPopupCellClick('${staffId}','${ds}')"`:' disabled'} aria-label="${m}월 ${d}일 신청 안 받는 날${on?' · 신휴가 신청됨':''}"><b>${d}</b><i>${cnt||''}</i></button>`;
      continue;
    }
    const cls='lr-day'+(on?' on':'')+(ds===todayStr?' today':'')+(dow===0||holi?' sun':dow===6?' sat':'')+(cnt>=4?' over':'')+(cnt>LR_OVER?' full':'');   // 5명 넘은 날 = 빨간 상자(11-04)
    const lbl=`${m}월 ${d}일${on?' 신휴가 신청됨':''}${cnt?' · 신청 '+cnt+'명':''}`;
    cells += inR
      ? `<button type="button" data-f="d:${ds}" class="${cls}"${canEdit?` onclick="lrPopupCellClick('${staffId}','${ds}')"`:' disabled'} aria-pressed="${on}" aria-label="${lbl}"><b>${d}</b><i>${cnt||''}</i></button>`
      : `<span class="lr-day out"><b>${d}</b><i></i></span>`;
  }
  const DOW=['일','월','화','수','목','금','토'], DEPT_C={VW:'var(--vw)',CG:'var(--cg)',PROJECT:'var(--project)',SPORTS:'var(--sports)',XR:'var(--xr)'};
  const myDays=Object.keys(entries).filter(ds=>ds>=rs&&ds<=re&&(entries[ds]||[]).includes(staffId)).sort();
  const sideRows=myDays.map(ds=>{
    const dt=new Date(ds+'T00:00:00'), others=(entries[ds]||[]).filter(id=>id!==staffId), cnt=_lrCountList(ds).length;
    const chips=others.map(id=>{ const st=staffById(id), nc=_lrNoCount(id,ds); return st?`<span class="lr-side-chip${nc?' nc':''}" style="--c:${DEPT_C[st.dept]||'var(--muted)'}"${nc?' title="휴가 인원에 안 셈"':''}>${st.name}<small>${st.dept||''}</small></span>`:''; }).join('');
    return `<div class="lr-side-row${ds===_lrFocusDs?' focus':''}${cnt>=4?' over':''}${cnt>LR_OVER?' full':''}"><div class="lr-side-date"><b>${dt.getMonth()+1}/${dt.getDate()}</b><small>(${DOW[dt.getDay()]})</small></div><div class="lr-side-names">${chips||'<span class="lr-side-none">나 혼자 신청</span>'}</div><span class="lr-side-cnt">${cnt>=4?'⚠ ':''}총 ${cnt}명</span></div>`;
  }).join('');
  const side=`<aside class="lr-cal-side" aria-label="내 신휴가와 같은 날 신청한 사람">
    <div class="lr-side-hd">내 신휴가 <b>${myDays.length}일</b><span>같은 날 신청한 사람</span></div>
    <div class="lr-side-list">${sideRows||'<div class="lr-side-empty">달력에서 날짜를 누르면 신휴가가 신청되고,<br>그날 함께 신청한 사람이 여기에 보여요.</div>'}</div>
  </aside>`;
  return `<div class="lr-cal-wrap"><div class="lr-cal">
    <div class="lr-cal-head"><b>${y}년 ${m}월</b><div class="lr-cal-nav">
      <button type="button" data-f="prev" onclick="lrCalNav(-1,'${staffId}')" aria-label="이전 달"${k<=sy*12+sm?' disabled':''}>${chev(-1)}</button>
      <button type="button" data-f="next" onclick="lrCalNav(1,'${staffId}')" aria-label="다음 달"${k>=ey*12+em?' disabled':''}>${chev(1)}</button></div></div>
    <div class="lr-cal-week">${['일','월','화','수','목','금','토'].map(w=>`<span>${w}</span>`).join('')}</div>
    <div class="lr-cal-grid">${cells}</div>
    <div class="lr-cal-legend"><span><i class="lg-on"></i>내 신휴가</span>${anyBlk?'<span><i class="lg-blk">흐린 숫자</i>= 신청 안 받는 날</span>':''}<span>숫자 = 그날 신청 인원</span></div>
  </div>${side}</div>`;
}
function openLrPopup(staffId, noAnim) {
  if (isAdmin && _lrShowingPast) return;   // 지난 기간 보는 중 = 보기만
  if (!noAnim) { _lrView = 'cal'; _lrSkipped = false; }   // 새로 열면 달력(다시 그리기 noAnim 은 고른 보기 그대로)
  const lr = data.leaveReq || {};
  const entries = lr.entries || {};
  const rs = lr.rangeStart, re = lr.rangeEnd;
  const staff = staffById(staffId);
  if (!staff || !rs || !re) return;
  document.getElementById('lr-popup-root')?.remove();   // 이전 팝업이 남아 있으면 제거(두 번 열려 겹치는 문제 방지)
  // 비관리자: 로그인한 본인으로 고정 (다른 열은 읽기전용으로 열람)
  if (!isAdmin) { const mine=(currentUser&&currentUser.staffId)?currentUser.staffId:staffId; leaveReqUserId=mine; localStorage.setItem('nd_lr_user',mine); }

  const dates = [];
  let cur = new Date(rs+'T00:00:00'), end = new Date(re+'T00:00:00');
  while (cur <= end) { dates.push(new Date(cur)); cur.setDate(cur.getDate()+1); }

  const DOW_KR = ['일','월','화','수','목','금','토'];
  const DEPT_COLOR = {VW:'var(--vw)',CG:'var(--cg)',PROJECT:'var(--project)',SPORTS:'var(--sports)',XR:'var(--project)','조근':'var(--vw)'};   // XR 이름 = PROJECT 이름 색(11-09 사용자)
  const nameColor = DEPT_COLOR[staff.dept] || 'var(--text)';
  const isOpen = !!lr.isOpen;
  const canEdit = isAdmin || (isOpen && _lrMyId() === staffId);
  const todayStr = toDateStr(new Date().getFullYear(), new Date().getMonth()+1, new Date().getDate());

  // 실제 테이블과 동일한 셀 스타일 상수
  const TD = 'height:34px;vertical-align:middle;text-align:center;white-space:nowrap;font-size:12px;border-bottom:1px solid var(--border);';
  const TD_WE = 'height:34px;vertical-align:middle;text-align:center;white-space:nowrap;font-size:12px;border-bottom:1px solid var(--border);background:var(--wk-bg);';

  const rows = _lrRowsHtml(staffId);

  const TH = 'padding:10px 8px;font-size:11px;font-weight:700;text-align:center;background:var(--surface);position:sticky;top:0;z-index:1;border-bottom:1.5px solid var(--border);';
  const html = `
  <div id="lr-popup-overlay" onclick="dismissLrPopup()" style="position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9000;display:flex;align-items:center;justify-content:center;">
    <div onclick="event.stopPropagation()" class="nd-pop lr-pop${noAnim?' no-anim':''}${_lrView==='cal'?' lr-cal-mode':''}" style="background:var(--surface);border-radius:20px;box-shadow:0 16px 50px -12px rgba(15,23,42,0.32);max-height:82vh;display:flex;flex-direction:column;width:340px;">
      <div class="lr-pop-head">
        <div style="min-width:0;">
          <div class="lr-pop-title">${staff.name}<span class="lr-pop-dept" style="color:${nameColor};">${staff.dept}</span></div>
          <div class="lr-pop-sub">${canEdit?'신휴가 신청 · 날짜를 눌러 신청/취소':'신휴가 신청 현황 · 읽기 전용'}</div>
        </div>
        <button type="button" class="lr-pop-close" onclick="dismissLrPopup()" aria-label="닫기">✕</button>
      </div>
      <div class="lr-view-tabs" role="tablist" aria-label="보기 방식">
        <button type="button" role="tab" data-v="list" class="${_lrView==='list'?'on':''}" aria-selected="${_lrView==='list'}" onclick="lrSetView('list','${staffId}')"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>목록</button>
        <button type="button" role="tab" data-v="cal" class="${_lrView==='cal'?'on':''}" aria-selected="${_lrView==='cal'}" onclick="lrSetView('cal','${staffId}')"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>달력</button>
      </div>
      <div id="lr-cal-view" style="${_lrView==='cal'?'':'display:none;'}overflow-y:auto;padding:4px 16px 10px;">${_lrCalHtml(staffId)}</div>
      <div id="lr-popup-scroll" style="${_lrView==='cal'?'display:none;':''}overflow-y:auto;padding:0 16px 12px;">
        <table style="border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed;">
          <colgroup><col style="width:60px"><col style="width:44px"><col><col style="width:72px"></colgroup>
          <thead>
            <tr>
              <th style="${TH}color:var(--muted);">날짜</th>
              <th style="${TH}color:var(--muted);">요일</th>
              <th style="${TH}color:${nameColor};">${staff.name}</th>
              <th style="${TH}color:#d06b64;">확인</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="padding:10px 16px 14px;border-top:1px solid var(--border);flex-shrink:0;">
        ${canEdit
          ? `<div style="font-size:11px;color:var(--muted);text-align:center;margin-bottom:8px;">날짜를 눌러 신휴가를 신청/취소하세요</div>
             <button type="button" class="lr-pop-save" onclick="lrSaveAndClose()">저장하고 닫기</button>`
          : `<div style="font-size:11px;color:var(--muted);text-align:center;">읽기 전용</div>`}
      </div>
    </div>
  </div>`;

  const el = document.createElement('div');
  el.id = 'lr-popup-root';
  el.innerHTML = html;
  document.body.appendChild(el);
}

function closeLrPopup() {
  const el = document.getElementById('lr-popup-root');
  if (el) el.remove();
}
// 사용자가 닫을 때(✕·배경·저장): 닫힘 애니메이션 후 제거 (셀 클릭 재생성은 즉시 closeLrPopup 사용)
function dismissLrPopup() {
  _lrFlushSync();   // 미저장 토글이 있으면 즉시 병합 저장
  const ov = document.getElementById('lr-popup-overlay');
  if (!ov) { closeLrPopup(); return; }
  ov.classList.add('nd-closing');
  setTimeout(closeLrPopup, 360);
}

// ── 휴가 조정 알림(10-17 요청): 특정 날에 휴가가 몰리면 부담을 주는 장치(신청을 막지는 않음) ──
// ① 그 날 이미 5명 이상 신청 → 6번째부터는 확인 팝업 → 먼저 신청한 사람들에게 '휴가 조정 요청' 알림
// ② 데스크 가능한 사람(같은 부서 deskPriority)이 필요 수(_lrDeskNeed: 평일 VW·CG 2, 주말·공휴일 1)보다 적게 남으면 → 확인 팝업 → 그날 휴가인 다른 데스크에게 '데스크 조정 요청' 알림
// 신청 순서 = entries[날짜] 배열 순서(뒤에 붙음). 알림은 서버 notify mode 'direct'(알림함 nd_data 'alarms' + 휴대폰·PC 알림, js/alarms.js)
const LR_OVER = 5;
// 근무 인원에 안 드는 부서(PROJECT·SPORTS, 11-04 사용자): 몰리는 날 팝업·인원 셈·주황 칸에서 빼고, 표에선 연한 초록
function _lrNoCount(id, ds){ const s=staffById(id), d=s?String(deptOn(s,ds)||''):''; return d==='PROJECT'||d==='SPORTS'; }
function _lrCountList(ds){ return (data.leaveReq?.entries?.[ds]||[]).filter(id=>!_lrNoCount(id,ds)); }
// 그날 부서에 남아 있어야 할 데스크 가능자 수(12-04 사용자): 평일 VW 2·CG 2, 주말 각 1. 공휴일은 평일 큐시트면 평일(근무 생성과 같은 isWeekdayForm —
// settings.specialDays[날짜].news, 휴가 신청 기간을 고를 때 lrAskHolidays 로 날마다 정함). 그 밖 부서 1(예전처럼 0명 될 때만)
function _lrDeskNeed(dept, ds){ if(dept!=='VW'&&dept!=='CG') return 1; return isWeekdayForm(ds)?2:1; }
function _lrDeskSet(dept, ds){ return data.staff.filter(s=>s.active!==false && s.employmentType!=='freelancer' && deskOn(s,ds) && String(deptOn(s,ds)||'')===dept); }
function _lrConflicts(staffId, ds){
  const list=_lrCountList(ds).filter(id=>id!==staffId), out={ over:null, desk:null };
  if(_lrNoCount(staffId, ds)) return out;   // PROJECT·SPORTS 는 팝업 없음
  if(list.length>=LR_OVER) out.over=list.slice();
  const me=staffById(staffId);
  if(me && deskOn(me,ds) && me.employmentType!=='freelancer'){
    const dept=String(deptOn(me,ds)||''), D=_lrDeskSet(dept, ds), offD=list.filter(id=>D.some(s=>s.id===id)), need=_lrDeskNeed(dept, ds), left=D.length-offD.length-1;
    if((need>1||D.length>1) && left<need) out.desk={ dept, ids:offD, left:Math.max(0,left), need };   // 알림은 먼저 신청한 데스크가 있을 때만(ids)
  }
  return out;
}
// 표 주황 칸: 그 날 6번째 이후 신청자, 데스크를 비게 만든(데스크 중 마지막으로 신청한) 사람
function _lrFlags(ds){
  const list=_lrCountList(ds), f={};
  list.forEach((id,i)=>{ if(i>=LR_OVER) f[id]='over'; });
  const byDept={};
  list.forEach(id=>{ const s=staffById(id); if(s&&deskOn(s,ds)&&s.employmentType!=='freelancer'){ const d=String(deptOn(s,ds)||''); (byDept[d]=byDept[d]||[]).push(id); } });
  Object.entries(byDept).forEach(([d,ids])=>{ const n=_lrDeskSet(d, ds).length, need=_lrDeskNeed(d, ds); if(need>1||n>1) ids.forEach((id,i)=>{ if(n-(i+1)<need && !f[id]) f[id]='desk'; }); });   // 남는 데스크가 필요 수보다 적어지게 한 신청
  return f;
}
function _lrMdLabel(ds){ const d=new Date(ds+'T00:00:00'); return `${d.getMonth()+1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; }
// 확인 팝업(토스 모달, 주황 머리) — 확인하면 onOk
function _lrConfirmPop(c, ds, onOk){
  document.getElementById('lr-adj')?.remove();
  const md=_lrMdLabel(ds), parts=[];
  // 누가 신청했는지는 보여 주지 않음(10-17 요청) — 몇 명인지·알림이 간다는 것만
  // 알림이 간다는 말·'막히지 않아요'는 뺌(11-04 사용자) — 알림은 그대로 감
  if(c.over) parts.push(`<div class="lra-sec"><b>${md}에는 이미 ${c.over.length}명이 신휴가를 신청했어요.</b></div>`);
  if(c.desk) parts.push(`<div class="lra-sec desk"><b>${c.desk.left?`이 날 ${_pEsc(c.desk.dept)} 데스크 가능 인원이 ${c.desk.left}명만 남아요.`:`이 날 ${_pEsc(c.desk.dept)} 데스크를 설 사람이 없어요.`}</b><p>${md} — ${c.desk.need>1?'평일':'주말'} 근무라 ${_pEsc(c.desk.dept)} 데스크가 ${c.desk.need}명 필요해요.</p></div>`);
  const el=document.createElement('div'); el.id='lr-adj'; el.className='lr-adj';
  el.innerHTML=`<div class="lra-card" role="alertdialog" aria-modal="true" aria-labelledby="lra-t"><div class="lra-head" id="lra-t">${c.over?'휴가가 몰리는 날이에요':'데스크가 모자라는 날이에요'}</div><div class="lra-body">${parts.join('')}<p class="lra-note">다른 날로 바꿀 수 있으면 조정해 주세요.</p></div><div class="lra-foot"><button type="button" class="lra-cancel">취소</button><button type="button" class="lra-ok">무시하고 신청</button></div></div>`;
  document.body.appendChild(el);
  const close=()=>el.remove();
  el.querySelector('.lra-cancel').onclick=close;
  el.addEventListener('click',e=>{ if(e.target===el) close(); });
  el.querySelector('.lra-ok').onclick=()=>{ close(); onOk(); };
  el.querySelector('.lra-ok').focus();
}
// 같은 (신청자, 날짜, 종류) 알림은 이 기기에서 한 번만(취소했다가 다시 신청해도 또 안 감). localStorage nd_lr_alarm_sent, 지난 날짜는 정리
function _lrAlarmOnce(staffId, ds, kind){
  const K='nd_lr_alarm_sent', key=staffId+'|'+ds+'|'+kind;
  try{
    const m=JSON.parse(localStorage.getItem(K)||'{}'), n=new Date(), today=toDateStr(n.getFullYear(),n.getMonth()+1,n.getDate());
    if(m[key]) return false;
    Object.keys(m).forEach(k=>{ if((k.split('|')[1]||'')<today) delete m[k]; });
    m[key]=1; localStorage.setItem(K, JSON.stringify(m));
  }catch(e){}
  return true;
}
// 먼저 신청한 사람들에게 알림(서버가 알림함에 쌓고 휴대폰·PC 로)
async function _lrSendAlarms(c, staffId, ds){
  if(isAdminTest) return;
  // 12-14: 같은 날짜 '휴가 조정 요청'은 받는 사람마다 한 번만 — 전엔 보낸 기기에서만 막아서, 6번째가 취소했다 다른 기기로 다시 신청하거나
  // 누가 빠지고 다른 사람이 6번째가 되면 날마다 또 감. 알림함(nd_data alarms, js/alarms.js _alData)에 이미 있는 사람은 뺌
  const total=c.over?c.over.length+1:0;   // 문구의 'N명' = 이 사람 포함 그날 신청 수(받는 사람을 빼도 그대로)
  let to=c.over;
  if(to && typeof alarmLoad==='function'){
    try{ await alarmLoad(true); }catch(e){}
    if(_alData) to=to.filter(id=>!(Array.isArray(_alData[id])&&_alData[id].some(x=>x&&x.kind==='leave'&&x.date===ds)));
  }
  const md=_lrMdLabel(ds), post=o=>fetch(NOTIFY_FN_URL,{ method:'POST', headers:{ 'Content-Type':'application/json', 'apikey':SB_KEY, 'Authorization':'Bearer '+SB_KEY }, body:JSON.stringify({ mode:'direct', from:staffId, date:ds, ...o }) }).catch(()=>{});   // 받는 사람에게도 신청자 이름은 안 보냄
  if(to && to.length && _lrAlarmOnce(staffId, ds, 'leave')) post({ kind:'leave', to, text:`${md} 신휴가 신청이 ${total}명이 됐어요. 가능하면 휴가 날짜 조정을 부탁드려요.` });   // 누가 신청했는지는 안 씀
  // 데스크 부족은 경고창만(12-04 사용자 '조정 알림은 안 가도 됨') — 데스크 알림(kind 'desk')은 안 보냄
}
// 알림은 그 신청이 서버에 실제로 저장된 뒤에만 보냄(마감·기간 변경으로 저장이 거부되거나, 저장 전에 다시 눌러 취소했으면 안 보냄). 450ms 기다리지 않고 바로 저장
async function _lrAlarmAfterSave(c, staffId, ds){
  const ok=await _lrSyncMyColumn(_lrMyId());
  if(ok===true && (data.leaveReq?.entries?.[ds]||[]).includes(staffId)) _lrSendAlarms(c, staffId, ds);
}
function lrPopupCellClick(staffId, dateStr) {
  const adding=!(data.leaveReq?.entries?.[dateStr]||[]).includes(staffId);
  if(_lrBlocked(dateStr)){   // 신청 안 받는 날(12-25)
    if(!isAdmin){ _lrPopupPaint(staffId); toast('신청을 받지 않는 날이에요.','error'); return; }   // 창을 연 뒤에 막힌 날 → 회색으로 다시 그림
    if(adding){ _lrAskPop('신청을 받지 않는 날이에요', `<div class="lra-sec info"><b>${_lrMd(dateStr)}</b><p>직원들은 이 날을 누를 수 없어요. 관리자로 신휴가를 넣을까요?</p></div>`, [{t:'취소'},{t:'그래도 넣기',cls:'lra-ok',fn:()=>_lrPopupApply(staffId,dateStr)}], 'blue'); return; }
  }
  if(adding && !isAdmin && !isAdminTest){
    const c=_lrConflicts(staffId, dateStr);
    if(c.over||c.desk){ _lrConfirmPop(c, dateStr, ()=>{ _lrPopupApply(staffId, dateStr); _lrAlarmAfterSave(c, staffId, dateStr); }); return; }
  }
  _lrPopupApply(staffId, dateStr);
}
function _lrPopupApply(staffId, dateStr) {
  _lrFocusDs = dateStr;
  lrCellClick(staffId, dateStr);   // 토글 + 저장 + 배경 갱신
  _lrPopupPaint(staffId);
}
function _lrPopupPaint(staffId) {
  // 팝업을 재생성하지 않고 표(tbody)만 교체 → 번쩍임 없음, 스크롤 위치 유지
  const tb = document.querySelector('#lr-popup-overlay tbody');
  if (tb) tb.innerHTML = _lrRowsHtml(staffId);
  else { closeLrPopup(); openLrPopup(staffId, true); return; }   // 폴백
  const cal = document.getElementById('lr-cal-view');
  if (cal) _lrCalPaint(cal, staffId);
}
async function lrSaveAndClose() {
  if (_lrSyncTimer) { clearTimeout(_lrSyncTimer); _lrSyncTimer=null; }
  let ok = true;
  ok = await _lrSyncMyColumn(_lrMyId());   // 서버 최신본에 내 열 병합 (동시 저장 안전)
  renderLeaveReqView();
  if (ok) dismissLrPopup();
  if (ok) toast(_lrSkipped?'신청을 받지 않는 날은 빼고 저장했어요.':'휴가 신청이 저장되었습니다.','success');
  else toast('저장에 실패했습니다. 네트워크 확인 후 다시 시도해 주세요.','error');
  _lrSkipped = false;
}

// ── 관리자: 기간·마감·OPEN/CLOSE(12-03 사용자) ──
// 기간·마감을 고르면 바로 서버에 맞춤(표가 그 기간으로) — 닫혀 있을 때만. 새 기간이면 'OPEN 전 준비'(prep): 직원에겐 안 보이고 관리자는 미리 휴가를 넣어 둠
// 저장은 모두 서버 최신본에 leaveReq 의 그 칸만 병합(_ndCommit) — 40명이 신청 중이어도 남의 신청을 덮지 않음(예전 saveData 통째 저장은 신청을 지울 수 있었음)
const LR_SVG = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const LR_IC_PLAY = LR_SVG('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>');
const LR_IC_STOP = LR_SVG('<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none"/>');
const LR_IC_IMPORT = LR_SVG('<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>');
const LR_IC_BELL = LR_SVG('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>');
// 1년 지난 날짜의 신청·비고·기간 기록은 버림(12-04 사용자 '오래된 건 정리') — 관리자가 기간·OPEN·CLOSE 를 저장할 때 같이(따로 저장 안 함)
function _lrPruneOld(lr){
  const cut=addDays(_todayStr(),-365);
  ['entries','notes'].forEach(k=>{ const o=lr[k]; if(o&&typeof o==='object') Object.keys(o).forEach(ds=>{ if(ds<cut) delete o[ds]; }); });
  if(Array.isArray(lr.history)) lr.history=lr.history.filter(h=>h&&h.rangeEnd>=cut);
  if(Array.isArray(lr.blocks)) lr.blocks=lr.blocks.filter(b=>b&&b.e>=cut);
}
async function _lrMetaCommit(mutate){   // 신청이 몰려 저장 번호가 자주 바뀌어도 몇 번 더 해 봄
  for(let i=0;i<4;i++){ const r=await _ndCommit(rp=>{ if(!rp.leaveReq||typeof rp.leaveReq!=='object') rp.leaveReq={}; const lr=rp.leaveReq; if(!lr.entries) lr.entries={}; if(!lr.notes) lr.notes={}; const m=mutate(lr); if(m!==false) _lrPruneOld(lr); return m; }, ['leaveReq']); if(r!==false) return r; await new Promise(res=>setTimeout(res,300+i*400)); }
  return false;
}
// ── 신청 안 받는 날(12-25 사용자): 관리자가 신청 기간 안에서 '며칠~며칠'을 막아 둠 → 표·신청 창에서 회색, 직원은 못 누름 ──
// leaveReq.blocks=[{s,e}] — 날짜 그대로라 지난 기간을 다시 봐도 회색. 판정 _lrBlocked·저장 때 거르기 _lrDropBlocked 는 아래 저장 쪽에, 서버 함수도 같은 검사(migrations/202612250001)
function _lrBlkNorm(L){   // 날짜 순, 겹치거나 붙은 것은 하나로
  const out=[]; L.map(b=>({s:b.s,e:b.e})).sort((a,b)=>a.s<b.s?-1:a.s>b.s?1:0).forEach(b=>{ const p=out[out.length-1]; if(p&&b.s<=addDays(p.e,1)){ if(b.e>p.e) p.e=b.e; } else out.push(b); });
  return out;
}
function _lrBlkIn(lr,rs,re){ return _lrBlkNorm(_lrBlocks(lr).filter(b=>b.e>=rs&&b.s<=re).map(b=>({s:b.s<rs?rs:b.s,e:b.e>re?re:b.e}))); }
function _lrBlkPut(lr,rs,re,L){   // 이 기간 것만 바꾸고 다른 기간(지난 기록)은 그대로
  const out=[]; _lrBlocks(lr).forEach(b=>{ if(b.s<rs) out.push({s:b.s,e:b.e<rs?b.e:addDays(rs,-1)}); if(b.e>re) out.push({s:b.s>re?b.s:addDays(re,1),e:b.e}); });
  lr.blocks=_lrBlkNorm(out.concat(L));
}
function _lrBlkTxt(b){ return b.s===b.e?_lrMd(b.s):`${_lrMd(b.s)} ~ ${_lrMd(b.e)}`; }
function _lrBlkDays(b){ return _lrDateList(b.s,b.e).length; }
const LR_IC_CAL = LR_SVG('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M9.5 13.5l5 4.5M14.5 13.5l-5 4.5"/>');
function _lrBlkBar(lr,rs,re){
  const L=_lrBlkIn(lr,rs,re);
  return `<div class="lr-blk-bar"><span class="lr-blk-lb">신청 안 받는 날</span>${L.length?L.map(b=>`<span class="lr-blk-chip">${_lrBlkTxt(b)}<small>${_lrBlkDays(b)}일</small></span>`).join(''):'<span class="lr-blk-none">없음 — 기간 안 모든 날을 신청할 수 있어요</span>'}<button type="button" class="lr-adm-btn ghost lr-blk-btn" onclick="lrBlockPop()">${LR_IC_CAL}${L.length?'바꾸기':'날짜 정하기'}</button></div>`;
}
function lrBlockPop(){
  if(!isAdmin||_lrShowingPast) return;
  const lr=data.leaveReq||{}, rs=lr.rangeStart, re=lr.rangeEnd; if(!rs||!re) return;
  document.getElementById('lr-blk-modal')?.remove();
  let L=_lrBlkIn(lr,rs,re), from='', busy=false;
  const two=window.matchMedia('(min-width:1001px)').matches&&rs.slice(0,7)!==re.slice(0,7);
  const ov=document.createElement('div'); ov.id='lr-blk-modal'; ov.className='nd-modal nd-toolbar-calendar lr-blk-modal'+(two?' two':'');
  ov.innerHTML=`<div class="nd-pop" role="dialog" aria-modal="true" aria-labelledby="lr-blk-t"><div class="modal-header"><div><div id="lr-blk-t" class="lr-blk-t">신청 안 받는 날 정하기</div><div class="lr-blk-sub">신청 기간 ${_lrMd(rs)} ~ ${_lrMd(re)} · 띄엄띄엄 여러 기간을 막을 수 있어요</div></div><button type="button" class="modal-close" aria-label="닫기">✕</button></div>
    <div class="nd-toolbar-body"><div class="lr-blk-cols"><div class="lr-blk-cal"></div><div class="lr-blk-side"><div class="lr-blk-hd">막은 날 <b></b></div><div class="lr-blk-list"></div></div></div><div class="nd-toolbar-error" role="alert"></div></div>
    <div class="nd-toolbar-actions"><button type="button" class="btn lr-blk-no">취소</button><button type="button" class="btn btn-primary lr-blk-ok">저장</button></div></div>`;
  document.body.appendChild(ov);
  const $=q=>ov.querySelector(q), close=()=>{ if(!busy) ov.remove(); };
  const cal=ndCal($('.lr-blk-cal'),{ range:true, months:two?2:1, min:rs, max:re, at:rs, get:()=>({from,to:''}), set:v=>{ if(v.to) add(v.from,v.to); else { from=v.from; list(); } }, cls:ds=>L.some(b=>ds>=b.s&&ds<=b.e)?'is-blk':'', emptyText:'막을 첫 날을 눌러 주세요' });
  function add(s,e){ L=_lrBlkNorm(L.concat({s,e})); from=''; list(); }
  function list(){
    const n=L.reduce((a,b)=>a+_lrBlkDays(b),0), ents=(data.leaveReq||{}).entries||{};
    $('.lr-blk-hd b').textContent=n?(L.length>1?`${L.length}개 기간 · `:'')+n+'일':'';
    $('.lr-blk-list').innerHTML=(from?`<div class="lr-blk-row draft"><div><b>${_lrMd(from)} ~</b><span>마지막 날을 눌러 주세요</span></div><button type="button" class="lr-blk-one">하루만</button></div>`:'')+
      L.map((b,i)=>{ const had=_lrDateList(b.s,b.e).reduce((a,ds)=>a+(ents[ds]||[]).length,0); return `<div class="lr-blk-row"><div><b>${_lrBlkTxt(b)}</b><span>${_lrBlkDays(b)}일${had?` · 이미 신청한 휴가 ${had}건은 그대로 남아요`:''}</span></div><button type="button" class="lr-blk-x" data-i="${i}" aria-label="${_lrBlkTxt(b)} 빼기">${LR_SVG('<path d="M6 6l12 12M18 6L6 18"/>')}</button></div>`; }).join('')+
      (!from&&!L.length?'<div class="lr-blk-empty">달력에서 첫 날과 마지막 날을<br>차례로 누르면 여기에 들어가요.</div>':'')+
      (!from&&L.length?'<div class="lr-blk-empty more">더 막을 기간이 있으면<br>달력에서 이어서 눌러 주세요.</div>':'');   // 여러 기간 됨(12-25 사용자: 띄엄띄엄 여러 개)
  }
  list();
  ov.addEventListener('click',e=>{
    if(e.target===ov||e.target.closest('.modal-close,.lr-blk-no')){ close(); return; }
    const x=e.target.closest('.lr-blk-x'); if(x){ L.splice(+x.dataset.i,1); list(); cal.render(); return; }
    if(e.target.closest('.lr-blk-one')){ add(from,from); cal.render(); }
  });
  ov.addEventListener('keydown',e=>{
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); close(); }
    if(e.key==='Tab'){ const a=[...ov.querySelectorAll('button')].filter(n=>!n.disabled&&n.tabIndex>=0&&n.getClientRects().length), f=a[0], z=a[a.length-1]; if(e.shiftKey&&document.activeElement===f){ e.preventDefault(); z.focus(); } else if(!e.shiftKey&&document.activeElement===z){ e.preventDefault(); f.focus(); } }
  });
  $('.lr-blk-ok').onclick=async()=>{
    if(busy) return; if(from) add(from,from);   // 첫 날만 누르고 저장 = 그 하루
    busy=true; const b=$('.lr-blk-ok'); b.disabled=true; b.textContent='저장 중';
    const ok=await _lrMetaCommit(r=>{ if(r.rangeStart!==rs||r.rangeEnd!==re) return false; _lrBlkPut(r,rs,re,L); });
    busy=false;
    if(ok===true){ close(); renderLeaveReqView(); toast(L.length?`신청 안 받는 날 ${L.reduce((a,x)=>a+_lrBlkDays(x),0)}일을 저장했어요.`:'이제 모든 날을 신청할 수 있어요.','success'); return; }
    b.disabled=false; b.textContent='저장'; cal.render();
    $('.nd-toolbar-error').textContent=ok==='gone'?'그사이 신청 기간이 바뀌었어요. 닫고 다시 열어 주세요.':'저장하지 못했어요. 연결을 확인하고 다시 눌러 주세요.';
  };
  $('.modal-close').focus();
}
let _lrRangeTimer=null;
function lrRangeInput(){   // 기간 달력 [선택 완료]는 시작·끝 두 칸에 change 를 연달아 보냄 → 한 번만
  if(!isAdmin) return;
  clearTimeout(_lrRangeTimer); _lrRangeTimer=setTimeout(_lrRangeApply,200);
}
async function _lrRangeApply(){
  _lrPastKey=null;
  const s=document.getElementById('lr-start')?.value||'', e=document.getElementById('lr-end')?.value||'', dl=document.getElementById('lr-deadline')?.value||'';
  const cur=data.leaveReq||{};
  if(cur.isOpen) return;
  if(!s||!e) return;
  if(s>e){ toast('끝 날짜가 시작 날짜보다 앞이에요.','error'); return; }
  if(s===cur.rangeStart&&e===cur.rangeEnd&&dl===(cur.deadline||'')) return;
  const newRange=s!==cur.rangeStart||e!==cur.rangeEnd;
  // 화면은 바로 그 기간으로(서버 저장은 뒤따라)
  data.leaveReq={...cur,entries:cur.entries||{},notes:cur.notes||{},rangeStart:s,rangeEnd:e,deadline:dl,...(newRange?{prep:true}:{})};
  renderLeaveReqView();
  // 서버엔 isOpen 이 남아 있어도 마감이 지났으면 닫힌 것(화면과 같음, 위 renderLeaveReqView 첫 줄) → 이번에 진짜로 닫아 둠
  const ok=await _lrMetaCommit(lr=>{ const exp=lr.deadline&&Date.now()>=new Date(lr.deadline).getTime(); if(lr.isOpen&&!exp) return false; if(newRange) _lrPushHist(lr,s,e); lr.isOpen=false; lr.rangeStart=s; lr.rangeEnd=e; lr.deadline=dl; if(newRange) lr.prep=true; });
  if(ok===true) toast(newRange?`기간을 ${s} ~ ${e}로 맞췄어요. OPEN 전에 미리 휴가를 넣을 수 있어요.`:'마감 시각을 바꿨어요.','success');
  if(ok===true){ if(newRange && _lrHolList(s,e).length) setTimeout(()=>lrAskHolidays(s,e), 350); }   // 기간 안 평일 공휴일 — 평일처럼·주말처럼
  else if(ok==='gone') toast('휴가 신청이 진행 중이라 기간을 바꾸지 않았어요. 먼저 CLOSE 해 주세요.','error');
  else toast('기간을 저장하지 못했어요. 연결 확인 후 다시 골라 주세요.','error');
  renderLeaveReqView();
}
// 토스 확인 창(머리 색 + 내용 + 단추들). btns = [{t, cls, fn}] — fn 이 없으면 닫기만
function _lrAskPop(title, bodyHtml, btns, tone){
  document.getElementById('lr-adj')?.remove();
  const el=document.createElement('div'); el.id='lr-adj'; el.className='lr-adj'+(tone?' '+tone:'');
  el.innerHTML=`<div class="lra-card" role="alertdialog" aria-modal="true" aria-labelledby="lra-t"><div class="lra-head" id="lra-t">${title}</div><div class="lra-body">${bodyHtml}</div><div class="lra-foot${btns.length>2?' three':''}">${btns.map((b,i)=>`<button type="button" class="${b.cls||'lra-cancel'}" data-i="${i}">${b.t}</button>`).join('')}</div></div>`;
  document.body.appendChild(el);
  const close=()=>el.remove();
  el.addEventListener('click',e=>{ if(e.target===el){ close(); return; } const b=e.target.closest('button[data-i]'); if(!b) return; const f=btns[+b.dataset.i].fn; close(); if(f) f(el); });
  el.addEventListener('keydown',e=>{ if(e.key==='Escape'){ e.preventDefault(); close(); } });
  (el.querySelector('.lra-ok')||el.querySelector('button')).focus();
}
// ── 휴가 신청 기간 안의 평일 공휴일: 평일처럼(평일 큐시트)·주말처럼 날마다 묻기(12-04 사용자) ──
// 값은 근무 생성과 같은 settings.specialDays[날짜].news('weekday'|'weekend') — isWeekdayForm 이 봄(데스크 필요 수 _lrDeskNeed 도). 저장은 _ndCommit 병합
function _lrHolList(rs,re){ return _lrDateList(rs,re).filter(ds=>{ const w=new Date(ds+'T00:00:00').getDay(); return w>=1&&w<=5&&!!(data.holidays&&data.holidays[ds]); }); }
function lrAskHolidays(rs,re,from){   // from 'ws' = 작성소(날짜 칸 칩·도구 줄 단추)에서 엶
  if(!isAdmin) return;
  rs=rs||data.leaveReq?.rangeStart; re=re||data.leaveReq?.rangeEnd;
  const L=_lrHolList(rs,re); if(!L.length) return;
  const rows=L.map(ds=>{ const wd=isWeekdayForm(ds); return `<div class="lrh-row" data-ds="${ds}"><div class="lrh-d"><b>${_lrMd(ds)}</b><span>${_pEsc(String(data.holidays[ds]))}</span></div><div class="lrh-seg" role="radiogroup"><button type="button" data-v="weekday" class="${wd?'on':''}" aria-pressed="${wd}">평일처럼</button><button type="button" data-v="weekend" class="${wd?'':'on'}" aria-pressed="${!wd}">주말처럼</button></div></div>`; }).join('');
  const body=`<p class="lra-note lrh-lead">이 기간에 공휴일이 있어요. 날마다 골라 주세요.<br><b>평일처럼</b> = 평일 큐시트(데스크 VW·CG 각 2명) · <b>주말처럼</b> = 데스크 각 1명${from==='ws'?'<br>휴가 신청 탭에서 고른 값과 같아요. 이미 짠 날은 근무 생성을 다시 해야 바뀌어요.':''}</p>${rows}`;
  _lrAskPop(`공휴일 ${L.length}일, 평일처럼 할까요?`, body, [{t:'나중에'},{t:'저장',cls:'lra-ok',fn:el=>_lrHolSave(el,from)}], 'blue');
  document.getElementById('lr-adj')?.querySelectorAll('.lrh-seg button').forEach(b=>b.addEventListener('click',()=>{ b.parentElement.querySelectorAll('button').forEach(x=>{ x.classList.toggle('on',x===b); x.setAttribute('aria-pressed',String(x===b)); }); }));
}
function _lrHolRefresh(){   // 휴가 신청 표·작성소 표 다시 그림(보고 있는 쪽만)
  const v=typeof currentView!=='undefined'?currentView:'';
  if(v==='leavereq') renderLeaveReqView();
  if(v==='workshop'&&typeof renderWorkshopTable==='function'&&wsRangeStart&&wsRangeEnd) renderWorkshopTable();
}
async function _lrHolSave(el,from){
  const pick={}; el.querySelectorAll('.lrh-row').forEach(r=>{ const b=r.querySelector('.lrh-seg button.on'); if(b) pick[r.dataset.ds]=b.dataset.v; });
  if(!Object.keys(pick).length) return;
  const put=st=>{ const sd=st.specialDays=(st.specialDays&&typeof st.specialDays==='object')?st.specialDays:{}; Object.entries(pick).forEach(([ds,v])=>{ sd[ds]={...(sd[ds]||{}),news:v}; }); };
  if(!data.settings) data.settings={}; put(data.settings); _lrHolRefresh();   // 화면 먼저
  const ok=await _ndCommit(rp=>{ if(!rp.settings||typeof rp.settings!=='object') rp.settings={}; put(rp.settings); }, ['settings']);
  _lrHolRefresh();
  const n=Object.values(pick).filter(v=>v==='weekday').length;
  if(ok===true) toast(`공휴일 ${Object.keys(pick).length}일을 정했어요(평일처럼 ${n} · 주말처럼 ${Object.keys(pick).length-n}).${from==='ws'?' 이미 짠 날은 다시 생성하면 반영돼요.':''}`,'success');
  else toast('저장하지 못했어요. 연결 확인 후 다시 골라 주세요.','error');
}
function _lrNoticeMsg(lr){ const dlTxt=lr.deadline?_fmtLrDeadline(lr.deadline):''; return `휴가 신청이 시작되었습니다. 신청 기간 ${lr.rangeStart} ~ ${lr.rangeEnd}.${dlTxt?` 마감: ${dlTxt}`:''}`; }
function _lrSendNotice(lr){ _sendNoticePush(_lrNoticeMsg(lr), '📋 휴가 신청 안내'); toast('전 직원에게 휴가 신청 알림을 보냈어요.','success'); }
function toggleLeaveReq() {
  if (!isAdmin) return;
  const lr = data.leaveReq || {};
  if (!lr.isOpen) {
    const s=document.getElementById('lr-start').value;
    const e=document.getElementById('lr-end').value;
    const dl=document.getElementById('lr-deadline')?.value||'';
    if(!s||!e){toast('날짜 범위를 입력하세요.','error');return;}
    if(s>e){toast('종료일이 시작일보다 앞섭니다.','error');return;}
    if(dl&&new Date(dl)<=new Date()){toast('마감 시각이 이미 지났어요. 마감을 다시 정해 주세요.','error');return;}
    const md=ds=>{const d=new Date(ds+'T00:00:00');return `${d.getMonth()+1}월 ${d.getDate()}일(${'일월화수목금토'[d.getDay()]})`;};
    const blk=_lrBlkIn(lr,s,e);
    const pre=_lrDateList(s,e).reduce((n,ds)=>n+((lr.entries||{})[ds]||[]).length,0);
    const body=`<div class="lra-sec info"><b>${md(s)} ~ ${md(e)}</b><p>${dl?`마감 ${_fmtLrDeadline(dl)}`:'마감 시각 없음 — 닫을 때까지 신청 가능'}${pre?` · 미리 넣은 휴가 ${pre}건`:''}</p>${blk.length?`<p>신청 안 받는 날 <em>${blk.map(_lrBlkTxt).join(', ')}</em></p>`:''}</div><p class="lra-note">열면 직원들이 바로 자기 휴가를 신청할 수 있어요. 전 직원에게 알림을 보낼까요?</p>`;
    const open=async notify=>{
      const ok=await _lrMetaCommit(r=>{ _lrPushHist(r,s,e); r.isOpen=true; r.rangeStart=s; r.rangeEnd=e; r.deadline=dl; delete r.prep; r.openedAt=new Date().toISOString(); });
      renderLeaveReqView();
      if(ok!==true){ toast('휴가 신청을 열지 못했어요. 연결 확인 후 다시 눌러 주세요.','error'); return; }
      if(notify&&!isAdminTest) _lrSendNotice(data.leaveReq); else toast('휴가 신청을 열었어요.','success');
    };
    _lrAskPop('휴가 신청을 열까요?', body, [{t:'취소'},{t:'알림 없이 열기',cls:'lra-cancel',fn:()=>open(false)},{t:'열고 알림 보내기',cls:'lra-ok',fn:()=>open(true)}], 'blue');
  } else {
    _lrAskPop('휴가 신청을 닫을까요?', `<div class="lra-sec"><b>닫으면 직원들은 더 신청·취소할 수 없어요.</b><p>아직 저장 중이던 신청은 저장되지 않아요.</p></div>`, [{t:'취소'},{t:'닫기',cls:'lra-ok',fn:async()=>{
      const ok=await _lrMetaCommit(r=>{ if(!r.isOpen) return false; r.isOpen=false; });
      renderLeaveReqView();
      if(ok===false) toast('휴가 신청을 닫지 못했어요. 연결 확인 후 다시 눌러 주세요.','error'); else toast('휴가 신청을 닫았어요.','success');
    }}]);
  }
}
function sendLeaveReqNotice() {
  if (!isAdmin) return;
  if (isAdminTest) { toast('관리자 테스트 모드에서는 알림을 보내지 않아요.','error'); return; }
  const lr = data.leaveReq;
  if (!lr?.isOpen) { toast('휴가 신청이 열려 있을 때만 보낼 수 있습니다.','error'); return; }
  _lrAskPop('휴가 신청 알림을 보낼까요?', `<div class="lra-sec info"><b>전 직원에게 보내요</b><p>${_pEsc(_lrNoticeMsg(lr))}</p></div>`, [{t:'취소'},{t:'보내기',cls:'lra-ok',fn:()=>_lrSendNotice(lr)}], 'blue');
}

// ===== 휴가신청: 셀 단위 변경 대기열 + 조건부 저장 =====
let _lrSyncTimer=null, _lrInFlight=null, _lrPending={}, _lrScope=null, _lrSerial=0, _lrSaveError='', _lrMergeChain=null;
function _lrPendingKey(){return STORE_KEY+':leave-pending:'+(isAdmin?'admin':(_lrMyId()||'guest'));}
function _lrRestorePending(){
  const key=_lrPendingKey();if(_lrScope===key)return;
  _lrScope=key;_lrPending={};
  try{const saved=JSON.parse(localStorage.getItem(key)||'{}');for(const [k,op]of Object.entries(saved))if(op&&op.id&&/^\d{4}-\d{2}-\d{2}$/.test(op.ds)&&(isAdmin||op.id===_lrMyId()))_lrPending[k]={...op,version:++_lrSerial};}catch{}
  _lrOverlayPending();
  if(Object.keys(_lrPending).length)_lrSaveError='restored';
}
function _lrPersistPending(){try{localStorage.setItem(_lrScope,JSON.stringify(_lrPending));return true;}catch{toast('기기 보관 공간이 부족합니다. 저장 완료 전 창을 닫지 마세요.','error');return false;}}
function _lrOverlayPending(){
  if(!data.leaveReq)data.leaveReq={entries:{}};if(!data.leaveReq.entries)data.leaveReq.entries={};
  for(const op of Object.values(_lrPending)){
    const list=(data.leaveReq.entries[op.ds]||[]).filter(id=>id!==op.id);
    if(op.selected)list.push(op.id);data.leaveReq.entries[op.ds]=list;
  }
}
// 신청 안 받는 날(leaveReq.blocks) 판정 — 관리자가 정함(위 lrBlockPop)
function _lrBlocks(lr){return (lr&&Array.isArray(lr.blocks)?lr.blocks:[]).filter(b=>b&&b.s&&b.e&&b.s<=b.e);}
function _lrBlocked(ds,lr){return _lrBlocks(lr||data.leaveReq).some(b=>ds>=b.s&&ds<=b.e);}
// 저장 대기 중에 막힌 날(직원): 그 칸만 빼고 화면도 되돌림 — 나머지 날은 그대로 저장. 뺀 게 있으면 true
let _lrSkipped=false;
function _lrDropBlocked(lr){
  const hit=Object.entries(_lrPending).filter(([,op])=>_lrBlocked(op.ds,lr));if(!hit.length)return false;
  for(const [k,op]of hit){
    delete _lrPending[k];
    const list=(data.leaveReq?.entries?.[op.ds]||[]).filter(id=>id!==op.id);if(!op.selected)list.push(op.id);
    if(data.leaveReq?.entries)data.leaveReq.entries[op.ds]=list;
  }
  if(data.leaveReq)data.leaveReq.blocks=lr.blocks;
  _lrPersistPending();_lrSkipped=true;toast('신청을 받지 않는 날은 빠졌어요.','error');return true;
}
function _lrHasPending(){_lrRestorePending();return !!_lrInFlight||Object.keys(_lrPending).length>0;}
function _lrSyncBanner(){
  if(!_lrHasPending())return '';
  return '<div role="status" style="padding:12px 16px;margin-bottom:12px;border-radius:12px;background:var(--vw-bg);color:var(--text);font-size:13px;line-height:1.7;">'+(_lrSaveError?'아직 서버에 저장되지 않았습니다. 변경 내용은 이 기기에 보관되어 있습니다.':'휴가 변경 사항을 저장 중입니다. 저장 완료 전에는 신청이 확정되지 않습니다.')+' <button class="btn" onclick="_lrSyncMyColumn(_lrMyId())">다시 저장</button> <button class="btn" onclick="_lrDiscardPending()">미저장 변경 취소</button></div>';
}
async function _lrDiscardPending(){
  if(_lrInFlight){toast('저장 중입니다. 잠시 후 다시 시도해 주세요.');return;}
  if(!confirm('서버에 저장되지 않은 휴가 변경을 취소하고 최신 내용을 불러올까요?'))return;
  _lrPending={};_lrPersistPending();_lrSaveError='';await _reloadRemoteData();renderLeaveReqView();
}
function _lrDateList(rs,re){const out=[];if(!rs||!re)return out;let cur=new Date(rs+'T00:00:00'),end=new Date(re+'T00:00:00');while(cur<=end){out.push(toDateStr(cur.getFullYear(),cur.getMonth()+1,cur.getDate()));cur.setDate(cur.getDate()+1);}return out;}
async function _lrSyncMyColumn(myId){
  _lrRestorePending();if(_lrSyncTimer){clearTimeout(_lrSyncTimer);_lrSyncTimer=null;}
  if(_lrInFlight)return _lrInFlight;
  if(!Object.keys(_lrPending).length)return true;
  const scope=_lrScope,admin=isAdmin;
  _lrSaveError='';
  _lrInFlight=_lrDrainChanges(scope,admin);
  let ok=false;
  try{ok=await _lrInFlight;return ok;}finally{
    _lrInFlight=null;
    // 병합 저장 뒤 서버 리비전 따라가기(공지·투표와 같게) — 저장 중 표시(_lrInFlight)가 풀린 뒤라야 ndAdoptMergedSave가 '대기 중'으로 보지 않음.
    // 이번 저장 사이에 남이 저장했으면(사슬 끊김) 내 기기는 뒤처진 것 → 리비전은 그대로 두고 전체 다시 불러오기
    const mc=_lrMergeChain;_lrMergeChain=null;
    if(mc){if(mc.broken)setTimeout(()=>{_reloadRemoteData(_ndSrv.ua);},0);else{ndAdoptMergedSave(mc.base,mc.saved);_ndSaveLocal();}}
    if(_lrScope===scope){_lrSaveError=ok?'':'unsaved';renderLeaveReqView();if(_lrSkipped&&typeof _lrPopupPaint==='function'&&document.getElementById('lr-popup-overlay'))_lrPopupPaint(_lrMyId());/* 막힌 날이 빠졌으면 열린 신청 창도 회색으로 */if(!ok)toast('휴가 변경을 저장하지 못했습니다. 연결 확인 후 다시 저장해 주세요.','error');}
  }
}
async function _lrRequest(url,options){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{return await fetch(url,{...options,signal:controller.signal});}finally{clearTimeout(timer);}
}
// 12-03(40명 동시 신청): 서버 함수 nd_lr_apply(swap-backend/supabase/migrations/202612030001_leave_apply_rpc.sql)가 있으면 바꾼 칸만 보냄 —
// 서버가 문서를 잠그고 그 칸만 바꿔서 겹쳐도 다시 하기 없음(예전 방식은 문서 전체 430KB 를 받고 올려 몰리면 1분 넘게 '저장 중'). 함수가 없으면(SQL 실행 전) 예전 방식
let _lrRpcOn=true;
async function _lrRpcApply(batch,admin){
  const ops=batch.map(([,op])=>op),rs=ops[0].rs,re=ops[0].re;
  if(ops.some(op=>op.rs!==rs||op.re!==re))return 'reject';
  const headers={...SB_HEADERS};delete headers.Prefer;
  const r=await _lrRequest(`${SB_URL}/rest/v1/rpc/nd_lr_apply`,{method:'POST',headers,body:JSON.stringify({p_ops:ops.map(op=>({id:op.id,ds:op.ds,selected:!!op.selected})),p_rs:rs,p_re:re,p_admin:!!admin})});
  let j=null;try{j=await r.json();}catch{}
  if(r.status===404||(j&&/^PGRST20/.test(String(j.code||''))))return 'missing';
  if(!r.ok)throw Error('rpc '+r.status);
  if(j&&j.ok===true&&j.leaveReq&&j.updated_at)return j;
  if(j&&j.ok===false)return 'reject';   // 닫힘·마감·기간 바뀜 — 예전 방식처럼 대기 그대로 두고 false
  throw Error('rpc');
}
// 서버 함수로 저장한 뒤 이 기기 서버 사본(_ndSrv, data-save.js) 맞추기(12-07 사용자 '저장하고 닫기 뒤 표에서 없어져 보임, 새로고침해야 나옴').
// 사본이 저장 직전 판(base)이면 → leaveReq·저장 번호만 바꿔 저장 뒤 판을 그대로 만듦(다시 안 받음).
// 그보다 옛것이면(그사이 남이 저장) → 사본을 비움 → 다음 다시 불러오기는 서버에서 새로 받음(옛 사본으로 되돌리지 않음)
function _lrSrvAfterRpc(j,base){
  try{
    if(_ndSrv.json){ const p=JSON.parse(_ndSrv.json); if(p&&(Number(p._dataRevision)||0)===base){ p.leaveReq=j.leaveReq; p._dataRevision=Number(j.rev)||0; _ndSrvSet(j.updated_at,JSON.stringify(p)); return; } }
    _ndSrv={ua:null,json:null};
  }catch(e){ try{_ndSrv={ua:null,json:null};}catch(_){} }
}
async function _lrDrainChanges(scope,admin){
  if(isAdminTest){_lrPending={};_lrPersistPending();return true;}
  let failures=0;
  while(Object.keys(_lrPending).length && failures<80){
    if(scope!==_lrPendingKey()||scope!==_lrScope)return false;
    if(!admin&&_lrDropBlocked(data.leaveReq))continue;
    const batch=Object.entries(_lrPending).map(([key,op])=>[key,{...op}]);
    try{
      if(_lrRpcOn){
        const j=await _lrRpcApply(batch,admin);
        if(j==='missing'){_lrRpcOn=false;continue;}
        if(j==='reject')return false;
        if(scope!==_lrPendingKey()||scope!==_lrScope)return false;
        if(!admin&&j.skipped>0)_lrDropBlocked(j.leaveReq);   // 서버가 뺀 칸(이 기기는 아직 막힌 줄 몰랐음)
        for(const [key,op]of batch)if(_lrPending[key]?.version===op.version)delete _lrPending[key];
        const base=Number(j.base)||0,saved={updated_at:j.updated_at,payload:{_dataRevision:Number(j.rev)||0,leaveReq:j.leaveReq}};
        _lrSrvAfterRpc(j,base);   // 서버 사본(_ndSrv)도 저장 뒤 판으로 — 안 맞추면 뒤이은 다시 불러오기가 저장 전 사본을 써서 방금 신청이 사라져 보임(12-07)
        if((data._dataRevision||0)<saved.payload._dataRevision)data.leaveReq=j.leaveReq;_lrOverlayPending();_lrPersistPending();
        if(!_lrMergeChain)_lrMergeChain={base,saved};else{if(base!==(_lrMergeChain.saved.payload._dataRevision||0))_lrMergeChain.broken=true;_lrMergeChain.saved=saved;}
        try{localStorage.setItem(STORE_KEY,JSON.stringify(data));}catch{}
        _localBackup(data);failures=0;continue;
      }
      const remote=await ndGetMainFresh(_lrRequest);   // 수정시각만 물어 이 기기 서버 사본과 같으면 다시 받지 않음(data-save.js)
      if(!remote?.payload||!remote.updated_at)throw Error('missing version');
      const rp=remote.payload,lr=rp.leaveReq,base=rp._dataRevision||0;
      if(!lr || (!admin&&(!lr.isOpen||(lr.deadline&&Date.now()>=new Date(lr.deadline).getTime()))))return false;
      if(!admin&&_lrDropBlocked(lr))continue;
      if(batch.some(([,op])=>op.rs!==lr.rangeStart||op.re!==lr.rangeEnd||op.ds<lr.rangeStart||op.ds>lr.rangeEnd))return false;
      if(!lr.entries)lr.entries={};
      for(const [,op]of batch){const list=(lr.entries[op.ds]||[]).filter(id=>id!==op.id);if(op.selected)list.push(op.id);lr.entries[op.ds]=list;}
      const p=await ndPatchMain('&updated_at=eq.'+encodeURIComponent(remote.updated_at),{payload:rp},_lrRequest);   // 응답은 수정시각·저장 번호만
      if(!p.ok){if(p.status===409){failures++;}else throw Error('write');}
      else{
        const saved=p.saved;
        if(saved?.payload){
          if(scope!==_lrPendingKey()||scope!==_lrScope)return false;
          for(const [key,op]of batch)if(_lrPending[key]?.version===op.version)delete _lrPending[key];
          if((data._dataRevision||0)<(saved.payload._dataRevision||0))data.leaveReq=saved.payload.leaveReq;_lrOverlayPending();   /* 이미 더 새 판을 받았으면 덮지 않음(11-08 점검) */_lrPersistPending();
          // 문서 리비전은 여기서 올리지 않고 드레인이 끝난 뒤 _lrSyncMyColumn에서 따라감(병합 전 리비전 base부터 이어진 저장인지 기록)
          if(!_lrMergeChain)_lrMergeChain={base,saved};else{if(base!==(_lrMergeChain.saved.payload._dataRevision||0))_lrMergeChain.broken=true;_lrMergeChain.saved=saved;}
          try{localStorage.setItem(STORE_KEY,JSON.stringify(data));}catch{}
          _localBackup(data);failures=0;continue;
        }
        failures++;
      }
    }catch{failures++;if(failures>=3)return false;}
    await new Promise(resolve=>setTimeout(resolve,80+Math.random()*Math.min(1600,120*failures)));
  }
  return !Object.keys(_lrPending).length;
}
function _lrScheduleSync(myId){if(_lrSyncTimer)clearTimeout(_lrSyncTimer);_lrSyncTimer=setTimeout(()=>{_lrSyncTimer=null;_lrSyncMyColumn(myId);},450);}
function _lrFlushSync(){if(_lrHasPending())return _lrSyncMyColumn(_lrMyId());}
function lrCellClick(staffId,dateStr){
  _lrRestorePending();_lrOverlayPending();
  if(!isAdmin&&(_lrMyId()!==staffId||!data.leaveReq?.isOpen))return;
  const lr=data.leaveReq;if(!lr||dateStr<lr.rangeStart||dateStr>lr.rangeEnd)return;
  if(!isAdmin&&_lrBlocked(dateStr))return;   // 신청 안 받는 날
  const selected=!(lr.entries?.[dateStr]||[]).includes(staffId);
  _lrPending[JSON.stringify([staffId,dateStr])]={id:staffId,ds:dateStr,selected,rs:lr.rangeStart,re:lr.rangeEnd,version:++_lrSerial};
  _lrOverlayPending();_lrPersistPending();_lrSaveError='';_lrScheduleSync(_lrMyId());renderLeaveReqView();
}
window.addEventListener('online',()=>{if(_lrHasPending())_lrSyncMyColumn(_lrMyId());});
window.addEventListener('beforeunload',event=>{if(_lrHasPending()){_lrPersistPending();event.preventDefault();event.returnValue='';}});

// 휴가 신청 표 비고(관리자, 11-04): 서버 최신본에 그 날 비고만 병합 저장(_ndCommit) — 사용자 신청과 겹쳐도 안 덮음. 다시 그리지 않음(다음 칸 입력 중일 수 있어서)
async function lrNoteSet(ds, el){
  if(!isAdmin) return;
  const v=String(el.value||'').trim().slice(0,200);
  const ok=await _ndCommit(rp=>{ const lr=rp.leaveReq; if(!lr||typeof lr!=='object') return false; const n=lr.notes&&typeof lr.notes==='object'?lr.notes:{}; if((n[ds]||'')===v) return false; if(v) n[ds]=v; else delete n[ds]; lr.notes=n; }, ['leaveReq']);
  _lrOverlayPending();
  if(ok===false) toast('비고를 저장하지 못했어요. 연결 확인 후 다시 입력해 주세요.','error');
}
function importLeaveReq() {
  if (!isAdmin) return;
  // 작성소 탭으로 이동하여 가져오기
  toast('작성소 탭의 "신휴가 가져오기" 버튼을 사용하세요.','info');
}


