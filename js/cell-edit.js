/* [모듈] js/cell-edit.js — 토스트·근무표 셀 인라인 편집 | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== TOAST =====
function toast(msg,type) {
  const el=document.getElementById('toast');
  el.textContent=msg; el.className='toast show '+(type||'');
  setTimeout(()=>el.classList.remove('show'),2500);
}

// ===== INLINE CELL EDITING =====
function cellClick(staffId, dateStr, event) {
  if (!isAdmin) return;
  if (typeof _tcMark === 'function') _tcMark(dateStr, event);   // 근무 변경 알림: 고치기 전 그날 줄 기억(js/table-view.js, 근무표 탭만)
  const s=staffById(staffId); if(!s) return;
  event.stopPropagation();
  if (_sdFloatOn() && _sdPickKey()) { _sdApplyCell(_sdPickKey(), staffId, dateStr, !!_draftCellMode); return; }   // 특수 근무 창을 띄워 두고 고른 근무 → 누른 칸에 바로(11-29)
  const pop=document.getElementById('cell-popover');
  const opts=document.getElementById('cell-pop-opts');
  const dept=s.dept.toLowerCase();
  const curMorning=data.schedule[dateStr]?.morningDesk;
  const isMorning=curMorning===staffId;
  let optHtml=`<div style="font-size:10px;color:#888;font-weight:700;padding:2px 4px 4px;">${s.name}</div>`;
  const _hasCustom=!!((_draftCellMode?data.draft?.schedule:data.schedule)?.[dateStr]?.customCells?.[staffId]);
  optHtml+=`<button class="pop-opt" onclick="event.stopPropagation();openSpecialDutyPicker('${staffId}','${dateStr}')">특수 근무 선택</button>`;
  optHtml+=`<button class="pop-opt" style="background:${_hasCustom?'#6366f1':'#f0f3f8'};color:${_hasCustom?'#fff':'#64748b'};border:1px solid #c5cce8;" onclick="event.stopPropagation();openCustomCell('${staffId}','${dateStr}')">${_hasCustom?'직접입력(수정)':'직접입력'}</button>`;
  opts.innerHTML=optHtml;
  const rect=event.currentTarget.getBoundingClientRect();
  pop.style.display='block';
  pop.style.left=Math.min(rect.right,window.innerWidth-170)+'px';
  pop.style.top=Math.min(rect.bottom+2,window.innerHeight-220)+'px';
  setTimeout(()=>{document.addEventListener('click',closeCellPop,{once:true});},0);
}

function morningCellClick(dateStr, event) {
  if (!isAdmin) return;
  if (typeof _tcMark === 'function') _tcMark(dateStr, event);
  event.stopPropagation();
  const pop=document.getElementById('cell-popover');
  const opts=document.getElementById('cell-pop-opts');
  const morningStaff=data.staff.filter(s=>s.morningDeskPriority&&s.active!==false);
  const curMorning=data.schedule[dateStr]?.morningDesk||null;
  let optHtml=`<div style="font-size:11px;color:#64748b;font-weight:700;padding:2px 4px;margin-bottom:4px;">조근 지정</div>`;
  optHtml+=`<button class="pop-opt" style="background:#f0f3f8;color:#64748b;" onclick="setMorningDesk('${dateStr}',null)">✕ 없음</button>`;
  morningStaff.sort((a,b)=>(a.morningDeskPriority||9)-(b.morningDeskPriority||9)).forEach(s=>{
    const sel=s.id===curMorning?'★ ':'';
    optHtml+=`<button class="pop-opt" style="background:#E2EFDA;color:#1a3d1a;" onclick="setMorningDesk('${dateStr}','${s.id}')">${sel}${s.name}</button>`;
  });
  opts.innerHTML=optHtml;
  const rect=event.currentTarget.getBoundingClientRect();
  pop.style.display='block';
  pop.style.left=Math.min(rect.right,window.innerWidth-160)+'px';
  pop.style.top=rect.bottom+2+'px';
  setTimeout(()=>{document.addEventListener('click',closeCellPop,{once:true});},0);
}

function closeCellPop() { document.getElementById('cell-popover').style.display='none'; }

// Excel imports and manual choices use the same assignment fields and palette.
// '2' 붙은 근무(정근2·VW2·CG2·조근2·일근2, 11-10 사용자) = 칸에만 보이고 근무 인원엔 안 셈(VW2 와 같은 방식 — 손입력 칸이라 근무자 명단에 안 들어감)
// 당직1·당직2(11-29 사용자: 당직2 = 당직을 배우는 사람) = 진짜 당직 자리 — 당직1 = 그날 당직(entry.danjik), 당직2 = entry.danjik2(같이 서고 다음 날 퇴근, 인원·당직 순번 X)
const SPECIAL_DUTIES = [
  {key:'dj1',text:'당직1',group:'당직',kind:'danjik',bg:'#d65a52',color:'#fff',tip:'그날 당직(당직2가 같이 배우는 날엔 칸에 당직1)'},
  {key:'dj2',text:'당직2',group:'당직',kind:'danjik2',bg:'#d65a52',color:'#fff',tip:'당직을 배우는 사람 — 당직1과 같이 서고 다음 날 퇴근, 인원·당직 순번엔 안 셈'},
  {key:'excluded-work',text:'정근',label:'정근 · 집계 제외',group:'인원 집계 제외',bg:'#d9d9d9',color:'#333333',excl:true},
  {key:'n',text:'N',group:'인원 집계 제외',bg:'var(--surface2)',color:'var(--muted)',excl:true},
  {key:'jg2',text:'정근2',group:'인원 집계 제외',bg:'var(--surface2)',color:'var(--text)'},
  {key:'vw2',text:'VW2',group:'인원 집계 제외',bg:'var(--vw-bg)',color:'var(--vw-light)'},
  {key:'cg2',text:'CG2',group:'인원 집계 제외',bg:'var(--cg-bg)',color:'var(--cg-light)'},   // CG 배우는 중(11-10) — VW2 와 같은 방식
  {key:'jo2',text:'조근2',group:'인원 집계 제외',bg:'var(--r-jogeun-bg)',color:'var(--r-jogeun-fg)'},
  {key:'il2',text:'일근2',group:'인원 집계 제외',bg:'var(--r-ilgeun-bg)',color:'var(--r-ilgeun-fg)'},
  ...['출장','Jr.캠프','AI 교육','교육','면접관','대의원','주.캠','NDS'].map(text=>({key:text,text,group:'출장 · 교육 · 기타',bg:'#ffc1df',color:'#000000'})),
  ...['Jr.휴가','경조','공가'].map(text=>({key:text,text,group:'휴가',kind:'leave'})),
  {key:'ojende8',text:'오전8데',group:'복합 근무',kind:'ojende8'},
  // 근무에 세는 복합 근무(11-28 사용자) — 엑셀 일정표의 노란 일근 칸 '일/데'(일근+데스크)·'일/CG'(VW 사람이 일근으로 CG 지원), 반대로 '일/VW'
  {key:'il-desk',text:'일/데',group:'복합 근무',kind:'combo',parts:['ilgeun','desk'],bg:'var(--r-ilgeun-bg)',color:'var(--r-ilgeun-fg)',tip:'일근 + 데스크(VW 사람 = VW데스크, CG 사람 = 8데A)'},
  {key:'il-cg',text:'일/CG',group:'복합 근무',kind:'combo',parts:['ilgeun','cg-sub'],bg:'var(--r-ilgeun-bg)',color:'var(--r-ilgeun-fg)',tip:'일근 + CG 지원(CG 인원으로 셈)'},
  {key:'il-vw',text:'일/VW',group:'복합 근무',kind:'combo',parts:['ilgeun','vw-sub'],bg:'var(--r-ilgeun-bg)',color:'var(--r-ilgeun-fg)',tip:'일근 + VW 지원(VW 인원으로 셈)'}
];
// 복합 근무(kind 'combo') = 한 칸에 두 근무, 근무 인원에 셈. parts = [그날 역할, 어디서]
//  역할: 일근·8진·뉴.오 / 어디서: 데스크(부서대로 VW데스크·8데스크) · CG 지원 · VW 지원
//  진짜 근무 칸(ilgeun·desk·workers)에 넣어 인원·홈 목록·통계가 그대로 세고, 칸 글자는 손입력 칸(customCells, parts 같이 — 다시 생성해도 남음)
const COMBO_BASE = {
  ilgeun:{label:'일근',short:'일',bg:'var(--r-ilgeun-bg)',color:'var(--r-ilgeun-fg)'},
  '8jin':{label:'8진',short:'8진',bg:'',color:'#d65a52'},
  newsoh:{get label(){ return newsOhName(typeof wsRangeStart!=='undefined'?wsRangeStart:undefined); },get short(){ return this.label; },bg:'var(--r-news-bg)',color:'var(--r-news-fg)'}
};
const COMBO_PLACE = { desk:{label:'데스크',short:'데'}, 'cg-sub':{label:'CG 지원',short:'CG'}, 'vw-sub':{label:'VW 지원',short:'VW'} };
const _COMBO_TOK = {'일':'ilgeun','일근':'ilgeun','8진':'8jin','뉴오':'newsoh','뉴.오':'newsoh','오전':'newsoh','오전1':'newsoh','오전2':'newsoh','데':'desk','데스':'desk','데스크':'desk','cg':'cg-sub','vw':'vw-sub',
  '8진1':'8jin','8진2':'8jin','뉴오1':'newsoh','뉴오2':'newsoh','뉴.오1':'newsoh','뉴.오2':'newsoh','일근1':'ilgeun','일근2':'ilgeun',   // 숫자 붙은 역할 = 같은 역할(자리는 넣을 때 빈 곳, 11-29)
  'cg대':'cg-sub','cg대체':'cg-sub','vw대':'vw-sub','vw대체':'vw-sub'};   // 엑셀 낱말 CG대·VW대(11-29). 8데스·VW데 같은 데스크 낱말은 뜻이 갈려 안 넣음(사용자 결정)
// 'A/B' 글자 → parts(앞뒤 순서 상관없음, 역할 하나 + 어디서 하나일 때만) | null — 가운뎃점(뉴·오)·전각 ／ 도 같게(11-29)
function _comboParse(t){
  const p=String(t||'').replace(/\s+/g,'').replace(/[①-⑨]/g,'').replace(/[·・．]/g,'.').replace(/／/g,'/').toLowerCase().split('/'); if(p.length!==2) return null;
  const a=p.map(x=>_COMBO_TOK[x]), b=a.find(x=>COMBO_BASE[x]), pl=a.find(x=>COMBO_PLACE[x]);
  return b&&pl?[b,pl]:null;
}
// '8진2/CG'·'뉴.오②/VW'·'일근2/데'처럼 역할에 2가 붙은 글자 = 두 번째 자리(11-29) → '2nd'(_dutyComboApply keep): 그날 자리가 차 있으면 안 덮고 8진2·뉴.오2(일근은 ilgeun2 + 명단)
function _combo2nd(t){ return String(t||'').replace(/\s+/g,'').replace(/[·・．]/g,'.').split(/[\/／]/).some(x=>/^(8진|뉴\.?오|오전|일근)[2②]$/.test(x))?'2nd':undefined; }
function _comboOk(parts){ return Array.isArray(parts)&&parts.length===2&&!!COMBO_BASE[parts[0]]&&!!COMBO_PLACE[parts[1]]; }
// 칸 글자 → 복합 근무 parts(목록에 있는 이름 먼저, 없으면 'A/B' 풀어 읽기) | null — 엑셀 가져오기·표 칸·통계 공통
function _dutyCombo(t){
  const d=(typeof data!=='undefined'&&data)?_dutyByText(t):null;
  if(d) return d.kind==='combo'&&_comboOk(d.parts)?d.parts:null;
  return _comboParse(t);
}
// 복합 근무를 그날 칸에 넣기(먼저 비우는 건 부르는 쪽). 일근 사람은 자기 부서 쪽 명단엔 안 넣음 — 일근으로 이미 한 명이라 두 번 세지 않게
// keep true(엑셀 가져오기, 11-29 점검): 그날 다른 사람이 든 일근·8진·뉴.오·데스크 자리는 안 덮음 — 8진·뉴.오는 두 번째 자리로, 일근 자리가 차 있으면 자기 부서 명단으로(한 번만 셈).
//  손으로 넣기(keep 없음)는 예전처럼 그 자리를 바꿈(보통 8진·일근 칸 바꾸기와 같게) — 단 원래 주인이 같은 역할 복합 근무 칸이면 두 번째 자리로(_comboDemote, 11-29). 다시 넣기는 _dutyComboReapply 참고
//  keep '2nd'(손으로 친 '8진2/CG' 등, _combo2nd) = 역할 자리만 keep 처럼, 데스크는 손입력처럼 바꿈
//  일근 자리가 차서 명단으로 간 사람 = 두 번째 일근 표시 entry.ilgeun2(11-29, 알아보기만 — 인원은 명단으로 셈, ilgeun2 는 안 셈)
//  desk0(다시 넣기만, 11-29 r3) = 다시 넣기 전 데스크 주인 {vw,cg}: 그때 비었던 데스크만 받음 — 남이 쥔 데스크는 안 뺏음(나중 손입력 우선). 지금 비었거나 자기 것이면 늘 받음
function _dutyComboApply(entry,id,ds,parts,keep,desk0){
  if(!_comboOk(parts)) return false;
  const [base,place]=parts, s=staffById(id), dep=String(((typeof deptOn==='function'&&s)?deptOn(s,ds):s?.dept)||''), vwDept=dep.toUpperCase()==='VW';
  entry.vw ||= {workers:[],desk:null}; entry.vw.workers ||= [];
  entry.cg ||= {workers:[],desk8:null,desk5:null}; entry.cg.workers ||= [];
  const rs=[];   // 내려 앉힌 엑셀 칸 서명 다시 — 데스크까지 다 바뀐 끝에서(11-29)
  // 역할 자리를 새로 받을 때(첫째 자리·명단에서 8진2·뉴.오2로) = 그 사람 명단(vw·cg·xr·PJ·SPORTS)을 먼저 비우고 아래 '어디서'가 한 번만 다시 넣음(11-29: 내려 앉아 든 명단이 남아 두 번 셈)
  const strip=()=>{ ['vw','cg'].forEach(k=>entry[k].workers=entry[k].workers.filter(x=>x!==id)); ['xr','project','sports'].forEach(f=>{ if(Array.isArray(entry[f])) entry[f]=entry[f].filter(x=>x!==id); }); };
  const take=(k,k2)=>{
    if(entry[k]===id||(k2&&entry[k2]===id)) return true;   // 이미 그 자리(두 번째 자리로 내려 앉은 사람은 그대로 — 다시 넣어도 두 자리에 안 듦, 11-29) — 명단도 그대로
    if(entry[k]&&keep){ if(k2&&!entry[k2]){ strip(); entry[k2]=id; return true; } return false; }
    if(entry[k]){ const f=_comboDemote(entry,ds,k,id); if(f) rs.push(f); }   // 손으로 남의 자리를 줄 때(11-29)
    strip(); entry[k]=id; return true; };
  let held=true;
  if(base==='ilgeun'){
    held=!(entry.ilgeun2===id&&entry.ilgeun&&entry.ilgeun!==id)&&take('ilgeun',null);   // 두 번째 일근으로 내려 앉은 사람은 그대로
    if(held&&entry.ilgeun2===id){ delete entry.ilgeun2; strip(); }   // 두 번째 일근 → 진짜 일근: 내려 앉을 때 든 명단은 빼고 아래 '어디서'가 다시(보통은 take 가 이미 비움, 11-29)
    else if(!held&&!entry.ilgeun2) entry.ilgeun2=id;   // 두 번째 일근 표시(11-29)
  }
  else if(base==='8jin'){ const wd=isWeekdayForm(ds), k=wd?'weekday8jin':'weekend8jin', o=wd?'weekend8jin':'weekday8jin';
    [o,o+'2'].forEach(x=>{ if(entry[x]===id) entry[x]=null; });   // (11-29 r4) 그날 틀이 바뀐 뒤(설·추석 공휴일·특정일 뉴스 틀) 다시 넣으면 반대쪽 틀 키에 남은 자기 자리를 먼저 비움 — 두 키에 들어 두 번 셈하던 것
    held=take(k,k+'2'); }
  else if(base==='newsoh') held=take('newsOh','newsOh2');
  const asIl=base==='ilgeun'&&held;   // 진짜 일근 자리에 든 사람만 자기 부서 쪽 명단에서 뺌(두 번 안 세게)
  if(held&&Array.isArray(entry.xr)) entry.xr=entry.xr.filter(x=>x!==id);   // 역할 자리(첫째·둘째)로 이미 셈 — xr 명단에도 있으면 표가 두 번 셈(생성기가 역할 맡은 XR 사람을 xr 명단에, 11-29 r3)
  if(place==='desk'){
    if(!held&&!(dep.toUpperCase()==='XR'&&entry.cg.workers.includes(id))){ if(typeof _brushAddWorker==='function') _brushAddWorker(entry,id,dep); else (vwDept?entry.vw.workers:entry.cg.workers).includes(id)||(vwDept?entry.vw.workers:entry.cg.workers).push(id); }   // 역할 자리가 없으면 명단으로 셈 — XR 사람이 이미 CG 명단이면(생성기가 8데스크를 CG 명단에) xr 명단엔 또 안 넣음(표는 둘 다 셈, 11-29)
    const dk=vwDept?'vw':'cg', f=vwDept?'desk':'desk8', p=entry[dk][f];
    if((desk0?!desk0[dk]:keep!==true)||!p||p===id){ entry[dk][f]=id; if(p&&p!==id) rs.push(()=>_comboResign(entry,ds,p)); }   // 데스크 칸만(명단엔 안 넣음 — 역할로 이미 셈). 데스크를 뺏긴 엑셀 'X/데' 칸은 끝에서 서명 다시(글자 그대로, 11-29)
  }
  else if(place==='cg-sub'){ if(!(asIl&&!vwDept)&&!entry.cg.workers.includes(id)) entry.cg.workers.push(id); }
  else if(place==='vw-sub'){ if(!(asIl&&vwDept)&&!entry.vw.workers.includes(id)) entry.vw.workers.push(id); }
  rs.forEach(f=>f());
  return true;
}
// 손으로 역할 자리 entry[key](weekday8jin·weekend8jin·newsOh·ilgeun)를 newId 에게 주기 바로 전에(11-29): 원래 주인 P 가 같은 역할 복합 근무 칸(8진/CG·일/데 …)이면
//  두 번째 자리(8진2·뉴.오2·ilgeun2)가 비었을 때 그리로 내려 앉히고, 인원엔 한 번 셈 — 8진2·뉴.오2 는 그 자리로, 아니면 '어디서' 쪽 명단으로(엑셀 keep 과 같은 결과). 칸 글자는 그대로
//  엑셀 칸(손입력 칸 없이 가져온 글자가 같은 역할 복합 근무, 11-29)도 같게 — 칸 글자가 계속 보이게 엑셀 칸 서명을 다시 맞춤(_deptMoveLists 와 같은 방식).
//  → 엑셀 칸이면 서명 다시 맞추는 함수(그 뒤 그 사람 칸이 또 바뀌면 다시 부르기 — _dutyComboApply 는 끝에서), 아니면 null
//  key 'vw.desk'·'cg.desk8' = 데스크를 newId 에게 주기 바로 전(11-29): 둘째 자리는 없음 — 원래 주인이 엑셀 복합 근무 칸이면 서명 다시 맞추는 함수만(데스크를 넘긴 뒤 부르기, 칸 글자 그대로)
//   (11-29 r3: 데스크만 바꾸는 곳은 넘긴 뒤 _comboResign(entry,ds,원래 주인) 하나로 — 예전 부르는 쪽을 위해 남김)
function _comboDemote(entry,ds,key,newId){
  const dk=/^(vw|cg)\.(desk8?)$/.exec(key||''), P=dk?entry?.[dk[1]]?.[dk[2]]:entry?.[key], role=dk?'desk':{weekday8jin:'8jin',weekend8jin:'8jin',newsOh:'newsoh',ilgeun:'ilgeun'}[key];
  if(!P||P===newId||!role) return null;
  const c=entry.customCells?.[P], x=c&&_comboOk(c.parts)?null:_comboResign(entry,ds,P,true);   // 엑셀 칸 = 서명이 맞을 때만(데스크만 다른 'X/데' 도 — 예전 데스크 붓이 글자를 잃게 한 칸, 11-29 r3)
  const parts=x?x.parts:c&&_comboOk(c.parts)?c.parts:null, lv=x?x.lv:null;
  if(!parts||(!dk&&parts[0]!==role)) return null;
  const sig=lv?()=>{ const ic=entry.importedCells?.[P]; if(ic) ic.signature=_importCellSignature(entry,P,lv); }:null;
  if(dk) return sig;
  const fin=()=>{ if(!sig) return null; entry[key]=newId; sig(); return sig; };   // 서명은 자리를 넘긴 뒤 모습으로(부르는 쪽도 곧 같은 값을 넣음)
  const k2=key==='newsOh'?'newsOh2':key==='ilgeun'?'ilgeun2':key+'2', got=!entry[k2]||entry[k2]===P;
  if(got) entry[k2]=P;
  if(got&&key!=='ilgeun') return fin();   // 8진2·뉴.오2 = 그 자리로 셈(명단에도 넣으면 XR 은 두 번 셈)
  // 명단으로 = _dutyComboApply keep(역할 자리 없음)과 같게: CG 지원 → CG 명단, VW 지원 → VW 명단, 데스크 → 자기 부서 명단(PROJECT·XR 사람의 일/CG 도 CG 로, 11-29)
  const s=staffById(P), pl=parts[1];
  if(pl==='desk'){ const d=String(((typeof deptOn==='function'&&s)?deptOn(s,ds):s?.dept)||''); if(!(d.toUpperCase()==='XR'&&(entry.cg?.workers||[]).includes(P))) _brushAddWorker(entry,P,d); }   // XR 사람이 이미 CG 명단이면 xr 엔 또 안 넣음(11-29)
  else { const w=pl==='cg-sub'?((entry.cg ||= {workers:[],desk8:null,desk5:null}).workers ||= []):((entry.vw ||= {workers:[],desk:null}).workers ||= []); if(!w.includes(P)) w.push(P); }
  return fin();
}
// 엑셀 복합 근무 칸(손입력 칸 없이 가져온 글자가 '8진/데' 등) id 의 서명을 지금 모습으로 다시 맞춤 → 칸 글자 그대로(11-29 r3).
//  데스크(VW데·8데스크)를 남에게 준 뒤·되찾은 뒤에 부름 — 데스크 붓·붙여넣기·손입력 'X/데'·오전8데 공용. 손입력 칸·엑셀 아닌 칸·다른 근무로 바뀐 칸은 그대로(null)
//  서명이 지금과 같거나, 'X/데' 칸이고 데스크만 다를 때만. peek = 다시 맞추지 않고 알아보기만 → {parts,lv}(맞춘 휴가 목록) | null
function _comboResign(entry,ds,id,peek){
  const ic=entry?.importedCells?.[id]; if(!ic||entry.customCells?.[id]?.text||typeof _importCellSignature!=='function'||typeof data==='undefined'||!data) return null;
  const parts=_dutyCombo(ic.text); if(!parts) return null;
  const nd=s=>{ try{ const o=JSON.parse(s); [['vw','desk'],['cg','desk8']].forEach(([g,f])=>{ if(o[g]){ delete o[g][f]; if(!Object.keys(o[g]).length) delete o[g]; } }); return JSON.stringify(o); }catch(e){ return null; } };
  for(const l of [data.draft?.newLeaves?.[ds],data.newLeaves?.[ds]]){ const lv=l||[], cur=_importCellSignature(entry,id,lv), a=parts[1]==='desk'&&cur!==ic.signature?nd(cur):null;
    if(cur===ic.signature||(a&&a===nd(ic.signature))){ if(!peek) ic.signature=cur; return {parts,lv}; } }
  return null;
}
// 그 사람 칸이 지금 복합 근무로 보이나(손입력 칸 또는 엑셀 칸) — 표 비고에 'CG대' 등을 또 쓰지 않으려고
function _comboCellOf(entry,id,leaves){
  const c=entry?.customCells?.[id]; if(c&&c.text) return _comboOk(c.parts);
  const imp=(typeof _importCellDisplay==='function')?_importCellDisplay(entry,id,leaves||[]):null;
  return !!(imp&&imp.text&&_dutyCombo(imp.text));
}
// 손입력 복합 근무 칸을 다시 넣기 — 자동 생성·평일 기본 채우기가 손입력 칸(customCells)만 남기고 다시 짠 뒤
//  이미 복합 근무가 든 판(생성의 앞 단계 판 등)에 다시 넣어도 그대로(11-29): 다시 넣기 전에 그 역할 첫째 자리를 남이 가진 사람 = 내려 앉은 사람 → keep —
//  그 뒤 손으로 그 자리·데스크를 받은 사람(붓·특수 근무)을 그대로 둠(사용자 결정: 나중에 손으로 정한 것 우선), 둘째 자리·명단으로 한 번.
//  명단은 안 봄: 생성기가 xr·PJ 명단을 새로 뽑으며 손입력 칸 사람을 빼도 그대로(생성기는 8진·뉴.오, 일근 날의 일근 자리를 앞 단계 판 주인 그대로 둠 — 남이 가졌으면 내려 앉은 것).
//  첫째 자리가 비었으면(새로 짠 판·주인을 지움) keep 없이 받음. 같은 역할 둘이면 나중 칸이 첫째
//  데스크(11-29 r3): 다시 넣기 전에 누가 쥔 데스크는 안 뺏음(내려 앉은 사람·아닌 사람 모두 — 나중 손입력 우선, 생성 데스크 단계는 생성기가 'X/데' 데스크를 먼저 줌),
//   비었던 데스크만 'X/데' 칸이 받음(둘이면 나중 칸). deskWin = 그 판 데스크가 방금 기본으로 뽑은 것(평일 기본 채우기 1순위 등) → 'X/데' 칸이 가져감(예전 방식)
function _dutyComboReapply(entry,ds,deskWin){
  const h0={}; ['ilgeun','newsOh','weekday8jin','weekend8jin'].forEach(k=>h0[k]=entry?.[k]||null);   // 다시 넣기 전 첫째 자리 주인
  const d0=deskWin?null:{vw:entry?.vw?.desk||null,cg:entry?.cg?.desk8||null};   // 다시 넣기 전 데스크 주인
  Object.keys(entry?.customCells||{}).forEach(id=>{ const c=entry.customCells[id]; if(!c||!_comboOk(c.parts)) return;
    const k=c.parts[0]==='ilgeun'?'ilgeun':c.parts[0]==='newsoh'?'newsOh':isWeekdayForm(ds)?'weekday8jin':'weekend8jin', dem=!!h0[k]&&h0[k]!==id&&!!entry[k]&&entry[k]!==id;
    _dutyComboApply(entry,id,ds,c.parts,dem?true:_combo2nd(c.text),d0); });
}
// (11-29 r4) 첫째 자리(8진·뉴.오·일근)가 비었는데 둘째 자리(8진2·뉴.오2·ilgeun2)에 같은 역할 복합 근무 칸('8진/CG'·'일/데' … 글자에 2 없음) 사람이 남았으면 첫째로 올림.
//  손으로 첫째 자리 주인을 지우거나 다른 근무로 바꾼 뒤(작성소 지우기·붓·오른쪽 메뉴·타이핑·붙여넣기, 직접입력·특수 근무 팝업 — 근무표 탭 포함) 부름. 다시 넣기·생성·8진2 붓은 이미 올림.
//  손입력 칸(customCells.parts) 또는 글자가 보이는 엑셀 칸(서명이 맞는 importedCells — 올린 뒤 서명 다시, 칸 글자 그대로). 일근은 _dutyComboApply 규칙 그대로(ilgeun2 → ilgeun, 명단 정리).
//  둘째 자리 표시 칸('8진2/CG'·'일근2/데')·복합 근무 아닌 둘째(교육용 8진2·뉴오2 붓·엑셀 '8진2' 칸)는 그대로. 데스크는 지금 비었거나 자기 것만(남이 쥔 데스크는 안 뺏음)
function _comboPromote(entry,ds){
  if(!entry||typeof isWeekdayForm!=='function') return;
  const k8=isWeekdayForm(ds)?'weekday8jin':'weekend8jin';
  [[k8,k8+'2','8jin'],['newsOh','newsOh2','newsoh'],['ilgeun','ilgeun2','ilgeun']].forEach(([k,k2,r])=>{
    const P=entry[k2]; if(!P||entry[k]) return;
    const c=entry.customCells?.[P]; let parts=null, x=null;
    if(c&&c.text){ if(_comboOk(c.parts)&&!_combo2nd(c.text)) parts=c.parts; }
    else { x=_comboResign(entry,ds,P,true); if(x&&!_combo2nd(entry.importedCells[P].text)) parts=x.parts; else x=null; }
    if(!parts||parts[0]!==r) return;
    if(k!=='ilgeun'){ entry[k]=P; entry[k2]=null; }   // 8진2·뉴.오2 = 그 자리로 셈(명단 그대로) → 첫째로 옮김. 일근은 아래 _dutyComboApply 가 ilgeun2 → ilgeun
    _dutyComboApply(entry,P,ds,parts,undefined,{vw:entry.vw?.desk||null,cg:entry.cg?.desk8||null});
    if(x){ const ic=entry.importedCells?.[P]; if(ic&&typeof _importCellSignature==='function') ic.signature=_importCellSignature(entry,P,x.lv); }
  });
}
// (11-29 r4) 그날 손입력 복합 근무 칸(customCells) 키 순서를 지금 자리에 맞춤 — 다시 넣기(_dutyComboReapply)는 '나중 칸이 첫째·데스크'라 키 순서가 자리와 어긋나면
//  평일 기본 채우기·생성(desk·단계별)에서 첫째·둘째가 뒤바뀜(작성소 붙여넣기는 첫째 자리 사람부터 써서 첫째 칸 키가 앞이었음). 붙여넣기 뒤 부름.
//  같은 역할: 첫째 자리 복합 근무 칸이 있으면 둘째 자리 → 명단만 → 첫째 → 명단만인 2 표시 칸('8진2/CG'), 없으면 명단만 → 둘째(둘째가 나중 = 다시 넣으면 첫째).
//  같은 데스크('X/데'): 데스크를 안 쥔 칸 → 쥔 칸. 그 밖(다른 칸·보통 글자 칸)은 원래 차례 그대로. 객체는 그대로(키만 다시 꽂음)
function _comboKeySort(entry,ds){
  const cc=entry?.customCells; if(!cc||typeof isWeekdayForm!=='function') return;
  const ks=Object.keys(cc), ids=ks.filter(id=>cc[id]?.text&&_comboOk(cc[id].parts)); if(ids.length<2) return;
  const k8=isWeekdayForm(ds)?'weekday8jin':'weekend8jin', K={ilgeun:['ilgeun','ilgeun2'],'8jin':[k8,k8+'2'],newsoh:['newsOh','newsOh2']};
  const top={}; ids.forEach(id=>{ const r=cc[id].parts[0]; if(entry[K[r][0]]===id) top[r]=true; });
  const rk=id=>{ const r=cc[id].parts[0], [k,k2]=K[r]; if(entry[k]===id) return 2; if(entry[k2]===id) return top[r]?0:3; return top[r]&&_combo2nd(cc[id].text)?4:1; };
  const dg=id=>cc[id].parts[1]!=='desk'?null:String(deptOn(staffById(id),ds)||'').toUpperCase()==='VW'?'vw':'cg';
  const hd=id=>dg(id)==='vw'?entry.vw?.desk===id:entry.cg?.desk8===id;
  const pre=(a,b)=>{ if(cc[a].parts[0]===cc[b].parts[0]){ const x=rk(a),y=rk(b); if(x!==y) return x<y; } const g=dg(a); return !!g&&g===dg(b)&&!hd(a)&&hd(b); };   // a 가 b 앞이어야
  const left=ids.slice(), out=[];
  while(left.length){ let i=left.findIndex(a=>!left.some(b=>b!==a&&pre(b,a))); if(i<0) i=0; out.push(left.splice(i,1)[0]); }   // 원래 차례 우선(어긋나 돌면 앞 칸부터)
  if(out.every((id,j)=>id===ids[j])) return;
  let j=0; const n=ks.map(k=>ids.includes(k)?out[j++]:k), o={...cc};
  ks.forEach(k=>delete cc[k]); n.forEach(k=>cc[k]=o[k]);
}
// (11-29 r5) 붙여넣기(손 동작) 뒤: 그날 같은 역할 복합 근무 칸이 엑셀 칸(글자가 보이는 importedCells·팝업으로 색만 바꾼 엑셀 칸)과 손입력 칸(customCells.parts, 엑셀 칸 없음)에
//  같이 있으면 그 엑셀 칸도 손입력 칸으로(글자·색 그대로, parts, 엑셀 칸 기록은 뺌). 평일 기본 채우기·생성의 _genXlCombos 는 엑셀 칸을 손입력 칸 앞(더 오래된 입력)에 둬서
//  엑셀 '8진/데' 첫째 + 손입력 '8진/데' 둘째 줄을 붙인 날 손입력 칸이 '나중 칸'이 되어 첫째·둘째가 뒤바뀌었음. 키 순서는 부르는 쪽이 _comboKeySort 로 지금 자리에 맞춤.
//  2 표시 엑셀 칸('8진2/CG'·'일근2/VW' 등)은 그대로(같은 역할 둘 다 2 표시인 순서는 결정 대기). 새 손입력 칸 키는 맨 앞(엑셀 칸 = 더 오래된 입력, _genXlCombos 와 같게)
//  (11-29 r5) lvs = 붙여넣기 사본의 휴가 목록(draft.newLeaves) — 붙일 때 그 사람 휴가를 지운 뒤라 이것부터 봄(초안·배포 둘 다 휴가였던 엑셀 칸 주인도 서명이 맞게)
function _comboXlHand(entry,ds,lvs){
  const ic=entry?.importedCells, cc=entry?.customCells; if(!ic||!cc||typeof _importCellDisplay!=='function') return;
  const hand=new Set(); Object.keys(cc).forEach(id=>{ const c=cc[id]; if(c?.text&&_comboOk(c.parts)&&!ic[id]) hand.add(c.parts[0]); }); if(!hand.size) return;
  const add={}, del=[];
  Object.keys(ic).forEach(id=>{ const c=cc[id];
    if(c?.text){ if(_comboOk(c.parts)&&hand.has(c.parts[0])&&!_combo2nd(c.text)) del.push(id); return; }   // 팝업으로 색만 바꾼 엑셀 칸 = 손입력 칸 그대로, 엑셀 칸 기록만 뺌
    for(const l of [lvs?.[ds],data.draft?.newLeaves?.[ds],data.newLeaves?.[ds]]){ const d=_importCellDisplay(entry,id,l||[]), p=d&&d.text?_dutyCombo(d.text):null; if(!p) continue;   // (11-29 r5) 붙여넣기 사본 휴가 먼저
      if(hand.has(p[0])&&!_combo2nd(d.text)){ add[id]={text:d.text,bg:d.bg,color:d.color,parts:[...p]}; del.push(id); } return; } });
  if(!del.length) return;
  del.forEach(id=>delete ic[id]);
  const ks=[...Object.keys(add),...Object.keys(cc)], o={...cc,...add};
  Object.keys(cc).forEach(k=>delete cc[k]); ks.forEach(k=>cc[k]=o[k]);
}
// 직접 만든 특수 근무(11-10 사용자: "명칭이 너무 다양 — 똑같이 계산되는데 이름만 내가 원하는 대로"): 분류만 고르면 색·계산은 분류대로, 이름은 마음대로.
// 저장 = data.settings.customDuties [{cat, text}], 키 = 'c:<분류>:<이름>'(목록에 없어도 키만으로 넣을 수 있음 — 오른쪽 클릭 '이름 직접 입력')
const DUTY_CATS = {
  offsite:{group:'출장 · 교육 · 기타',label:'출장·교육·기타',bg:'#ffc1df',color:'#000000'},
  leave:{group:'휴가',label:'휴가',kind:'leave'},
  nocount:{group:'인원 집계 제외',label:'집계 제외',bg:'#d9d9d9',color:'#333333',excl:true},
  combo:{group:'복합 근무',label:'복합 근무',kind:'combo',bg:'var(--r-ilgeun-bg)',color:'var(--r-ilgeun-fg)'}   // 근무에 셈(11-28) — 이름 + 역할·어디서(parts)
};
const _sdEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function _customDuties(){ const a=(data.settings&&Array.isArray(data.settings.customDuties))?data.settings.customDuties:[]; return a.filter(c=>c&&DUTY_CATS[c.cat]&&String(c.text||'').trim()&&(c.cat!=='combo'||_comboOk(c.parts)||_comboParse(c.text))); }
function _dutyFromKey(key){
  const b=SPECIAL_DUTIES.find(d=>d.key===key); if(b) return b;
  const m=/^c:(offsite|leave|nocount|combo):(.+)$/.exec(String(key||'')); if(!m) return null;
  const c=DUTY_CATS[m[1]], text=m[2].trim().slice(0,12); if(!text) return null;
  if(m[1]==='combo'){   // 복합 근무: 이름이 '8진/CG'처럼 읽히면 그 글자대로(11-29: 이름과 다른 역할이 저장돼 있어도), 아니면 목록에 저장한 parts
    const saved=((typeof data!=='undefined'&&data?.settings?.customDuties)||[]).find(x=>x&&x.cat==='combo'&&x.text===text);
    const parts=_comboParse(text)||(_comboOk(saved?.parts)?saved.parts:null); if(!parts) return null;
    const bs=COMBO_BASE[parts[0]];
    return {key:'c:combo:'+text,text,group:c.group,cat:'combo',custom:true,kind:'combo',parts,bg:bs.bg,color:bs.color,tip:bs.label+' + '+COMBO_PLACE[parts[1]].label};
  }
  return {key:'c:'+m[1]+':'+text,text,group:c.group,cat:m[1],custom:true,...(c.kind?{kind:c.kind}:{bg:c.bg,color:c.color}),...(c.excl?{excl:true}:{})};
}
function _allDuties(){ return [...SPECIAL_DUTIES, ..._customDuties().map(c=>_dutyFromKey('c:'+c.cat+':'+c.text)).filter(Boolean)]; }
// 칸 글자로 찾기(타이핑) — 기본 목록·직접 만든 목록에서 같은 이름. 목록에 없어도 '8진/CG' 같은 복합 근무 글자면 그것으로
function _dutyByText(t){ const k=String(t||'').replace(/\s+/g,'').toLowerCase(); if(!k) return null; return _allDuties().find(d=>String(d.text).replace(/\s+/g,'').toLowerCase()===k&&d.kind!=='ojende8')||(_comboParse(t)?_dutyFromKey('c:combo:'+String(t).replace(/\s+/g,'')):null)||null; }
function _dutySwatch(d){ return d.kind==='leave'?{bg:'rgba(199,154,94,.14)',color:'#b07d3c'}:d.kind==='ojende8'?{bg:'rgba(67,107,181,.12)',color:'#436bb5'}:(d.kind==='combo'&&!d.color)?{bg:DUTY_CATS.combo.bg,color:DUTY_CATS.combo.color}:{bg:d.bg||'var(--surface2)',color:d.color||'var(--text)'}; }
function _customDutyAdd(cat,text,parts){
  text=String(text||'').trim().slice(0,12); if(!DUTY_CATS[cat]||!text) return null;
  const pp=cat==='combo'?_comboParse(text):null; if(pp) parts=pp;   // 이름이 복합 근무 글자면 그 글자대로(고른 칸보다 먼저 — 이름과 역할이 다르게 저장되지 않게, 11-29)
  if(cat==='combo'&&!_comboOk(parts)) return null;
  data.settings ||= {};
  const list=(data.settings.customDuties=Array.isArray(data.settings.customDuties)?data.settings.customDuties:[]);
  const ex=list.find(c=>c.cat===cat&&c.text===text);
  if(ex&&pp&&String(ex.parts)!==String(pp)){ ex.parts=[...pp]; saveData(data); }   // 예전에 다르게 저장된 것도 바로잡음
  if(!SPECIAL_DUTIES.some(d=>d.text===text&&(DUTY_CATS[cat].group===d.group))&&!ex){ list.push(cat==='combo'?{cat,text,parts:[...parts]}:{cat,text}); saveData(data); }
  return 'c:'+cat+':'+text;
}
function _customDutyDel(cat,text){
  const list=(data.settings&&Array.isArray(data.settings.customDuties))?data.settings.customDuties:[];
  const i=list.findIndex(c=>c.cat===cat&&c.text===text); if(i<0) return;
  if(!confirm(`'${text}'를 목록에서 뺄까요?\n(이미 넣은 칸은 그대로예요)`)) return;
  list.splice(i,1); saveData(data);
}
let _specialDutyTarget = null;
function _assignSpecialDuty(entry, staffId, ds, key, leaves) {
  const duty=_dutyFromKey(key);
  if(!duty)return false;
  _brushClearStaff(entry,staffId,ds,leaves);
  if(duty.kind==='leave'){
    (leaves[ds] ||= []).push(staffId);
    (entry.leaveLabels ||= {})[staffId]=duty.text;
  }else if(duty.kind==='danjik'){
    entry.danjik=staffId;   // 당직1 = 그날 당직(있던 사람 대신)
  }else if(duty.kind==='danjik2'){
    entry.danjik2=staffId;   // 당직2 = 배우는 사람(칸은 표가 '당직2' 빨강으로, 다음 날 퇴근도 표가)
  }else if(duty.kind==='ojende8'){
    entry.morningDesk=staffId;
    _brushAddWorker(entry,staffId,'cg');
    const p8=entry.cg.desk8; entry.cg.desk8=staffId; if(p8&&p8!==staffId) _comboResign(entry,ds,p8);   // 8데스크 주인이 엑셀 'X/데' 칸이면 칸 글자 그대로(서명 다시, 11-29)
  }else if(duty.kind==='combo'){
    if(!_dutyComboApply(entry,staffId,ds,duty.parts,_combo2nd(duty.text))) return false;
    (entry.customCells ||= {})[staffId]={text:duty.text,bg:duty.bg,color:duty.color,parts:[...duty.parts]};   // 글자는 손입력 칸, 근무는 진짜 칸(인원에 셈)
  }else{
    (entry.customCells ||= {})[staffId]={text:duty.text,bg:duty.bg,color:duty.color,...(duty.excl?{excl:true}:{})};
  }
  return true;
}
// 띄워 둔 창(11-29 사용자: "창을 따로 띄워 계속 띄워진 상태에서 근무표에 입력"): 근무를 고르면 그 근무가 '넣는 중'이 되고, 창은 열린 채로
//  근무표 탭·작성소의 칸을 누를 때마다 그 칸에 들어감. 창을 닫으면 넣기도 끝. 제목 줄을 잡고 옮길 수 있음(자리는 이 기기에 기억)
// 띄워 둔 창은 넓은 화면이면 앱(브라우저) 밖으로도 옮길 수 있는 진짜 창(_sdWin, 11-29) — 근무표 앱 = 늘 위 새 창(window.open), 크롬·엣지 = 문서 PiP. 좁은 화면·안 되면 화면 안 창
let _sdWin=null;
const _sdModal=()=>{ try{ if(_sdWin&&!_sdWin.closed){ const m=_sdWin.document.getElementById('special-duty-modal'); if(m) return m; } }catch(e){} return document.getElementById('special-duty-modal'); };
const _sdFloatOn=()=>!!_sdModal()?.classList.contains('sd-float');
const _sdPickKey=()=>(typeof wsBrushType==='string'&&wsBrushType.startsWith('special:'))?wsBrushType.slice(8):null;
function _sdSaveWinPos(w){ try{ if(w&&Number.isFinite(w.screenX)&&(w.screenX||w.screenY)) localStorage.setItem('nd_sd_win',JSON.stringify({dx:w.screenX-screenX,dy:w.screenY-screenY,h:w.outerHeight})); }catch(e){} }
function closeSpecialDutyPicker(keepBrush){
  const m=_sdModal(), fl=!!m&&m.classList.contains('sd-float'), w=_sdWin;
  _sdWin=null;
  m?._offRs?.(); m?.remove();
  if(w&&!w.closed){ _sdSaveWinPos(w); try{ w.close(); }catch(e){} }
  _specialDutyTarget=null;
  document.body.classList.remove('sd-painting');
  if(fl&&!keepBrush&&_sdPickKey()&&typeof setWsBrush==='function') setWsBrush(wsBrushType);   // 띄워 둔 창을 닫으면 넣기 끝
}
function _sdBody(){
  const t=_specialDutyTarget, all=_allDuties(), groups=['당직','인원 집계 제외','출장 · 교육 · 기타','휴가','복합 근무'], on=t?null:_sdPickKey();
  const catOf=g=>Object.keys(DUTY_CATS).find(k=>DUTY_CATS[k].group===g);
  const note={'당직':'당직2 = 배우는 사람(다음 날 퇴근, 인원 X)','인원 집계 제외':'칸에만 보이고 인원엔 안 셈','출장 · 교육 · 기타':'인원에서 빠짐','복합 근무':'근무 인원에 셈'};
  const onD=on?_dutyFromKey(on):null;
  return (t?`<p>선택한 날짜의 근무를 바꿔요. <b>띄워 두기</b>를 누르면 창을 열어 둔 채로 여러 칸에 넣을 수 있어요.</p>`
      :`<p class="sd-now">${onD?`넣는 중: <b>${_sdEsc(onD.label||onD.text)}</b> — 근무표의 칸을 누르면 들어가요(다시 누르면 그만)`:'근무를 고르고 근무표의 칸을 누르면 들어가요. 창은 띄워 둔 채로 계속 넣을 수 있어요.'}</p>`)
    +`<p>출장·교육은 엑셀처럼 인원 집계에서 빠지고, <b>복합 근무</b>(일/데·일/CG 등)는 근무 인원에 들어가요. <b>+ 직접 추가</b>로 이름을 마음대로 만들 수 있어요(색·계산은 그 묶음대로).</p>`
    +groups.map(g=>{ const cat=catOf(g);
      return `<h3>${g}${note[g]?`<small class="sd-note">${note[g]}</small>`:''}</h3><div class="special-duty-grid">`+all.filter(d=>d.group===g).map(d=>{ const sw=_dutySwatch(d);
        return `<button type="button" data-key="${_sdEsc(d.key)}"${on===d.key?' class="sd-on" aria-pressed="true"':''} style="--sd-bg:${sw.bg};--sd-fg:${sw.color}"${d.tip?` title="${_sdEsc(d.tip)}"`:''}>${_sdEsc(d.label||d.text)}${d.kind==='combo'?`<small class="sd-sub">${_sdEsc(COMBO_BASE[d.parts[0]].label+' + '+COMBO_PLACE[d.parts[1]].label)}</small>`:''}${d.custom?`<span class="sd-del" data-del-cat="${d.cat}" data-del-text="${_sdEsc(d.text)}" role="button" aria-label="${_sdEsc(d.text)} 목록에서 빼기" title="목록에서 빼기">×</span>`:''}</button>`; }).join('')
        +(cat?`<button type="button" class="sd-add" data-add-cat="${cat}">+ 직접 추가</button>`:'')+`</div>`; }).join('');
}
// staffId 없이 열면(작성소 '특수 근무 ▾'·근무표 탭 '특수 근무') = 띄워 두는 창. 칸을 눌러 연 창은 예전처럼 그 칸만(제목 줄 '띄워 두기'로 바꿀 수 있음)
function openSpecialDutyPicker(staffId,ds){
  if(!isAdmin)return;
  closeCellPop();
  if(!staffId&&_sdWin&&!_sdWin.closed){ try{ _sdWin.focus(); }catch(e){} return; }   // 이미 띄운 창이 있으면 그 창을 앞으로
  closeSpecialDutyPicker(true);
  _specialDutyTarget=staffId?{staffId,ds,draft:!!_draftCellMode}:null;
  const modal=document.createElement('div');
  modal.id='special-duty-modal'; modal.className='special-duty-overlay';
  modal.innerHTML=`<section class="special-duty-panel" tabindex="-1" role="dialog" aria-modal="true" aria-labelledby="special-duty-title">
    <div class="modal-header"><div class="mh-title" id="special-duty-title">특수 근무 선택</div><button type="button" class="sd-pin" title="창을 띄워 둔 채로 여러 칸에 넣기">띄워 두기</button><button type="button" class="modal-close" data-sd-close aria-label="닫기">✕</button></div>
    <div class="special-duty-body">${_sdBody()}</div></section>`;
  modal.addEventListener('click',e=>{   // 창 안 단추는 모두 여기서(따로 띄운 창으로 옮겨도 이 앱의 함수가 불림 — onclick 글자는 그 창에서 못 찾음)
    if(e.target.closest('[data-sd-close]')){ closeSpecialDutyPicker(); return; }
    if(e.target.closest('.sd-pin')){ e.stopPropagation(); _sdFloat(modal); return; }
    const del=e.target.closest('[data-del-cat]');
    if(del){ e.stopPropagation(); _customDutyDel(del.dataset.delCat,del.dataset.delText); const body=modal.querySelector('.special-duty-body'); if(body) body.innerHTML=_sdBody(); return; }
    const add=e.target.closest('[data-add-cat]');
    if(add){ _sdAddInput(modal,add); return; }
    const b=e.target.closest('button[data-key]');
    if(b){ chooseSpecialDuty(b.dataset.key); return; }
    if(e.target===modal) closeSpecialDutyPicker();   // 바깥 누르면 닫기(띄워 둔 창은 바깥이 표라 안 닫힘)
  });
  modal.addEventListener('keydown',e=>{ if(e.key==='Escape'&&!e.target.closest('.sd-add-input')) closeSpecialDutyPicker(); });
  document.body.appendChild(modal);
  if(!staffId) _sdFloat(modal);
  if(_sdWin) return;
  modal.querySelector('.special-duty-panel').focus({preventScroll:true});   // 닫기 버튼에 바로 초점 테가 생기지 않게 판 자체에(Esc 는 그대로)
}
// 모달 → 띄워 둔 창(바깥 클릭이 표로 통함). 넓은 화면은 앱 밖으로 옮길 수 있는 진짜 창, 아니면 화면 안(제목 줄로 옮기기, 자리 기억)
function _sdFloat(modal){
  modal.classList.add('sd-float');
  _specialDutyTarget=null;
  modal.querySelector('.sd-pin')?.remove();
  const p=modal.querySelector('.special-duty-panel'); p.setAttribute('aria-modal','false');
  const body=modal.querySelector('.special-duty-body'); if(body) body.innerHTML=_sdBody();
  document.body.classList.add('sd-painting');
  if(!_sdPopOut(modal)) _sdInPage(modal);
}
// 진짜 창으로 — 앱: window.open(about:blank) = 늘 위 작은 창(desktop/main.js, 참고 자료 창과 같은 방식), 브라우저: 문서 PiP. 창 자리는 앱 창 기준으로 기억
function _sdPopOut(modal){
  if(innerWidth<=1000) return false;
  const app=!!window.ndApp, pip=!app&&!!window.documentPictureInPicture;
  if(!app&&!pip) return false;
  let pos=null; try{ pos=JSON.parse(localStorage.getItem('nd_sd_win')||'null'); }catch(e){}
  const W=440, H=Math.max(480,Math.min(pos?.h||820,(screen.availHeight||900)-40));
  if(pip){
    documentPictureInPicture.requestWindow({width:W,height:H}).then(w=>_sdMount(w,modal)).catch(()=>{ if(modal.isConnected&&!_sdWin) _sdInPage(modal); });
    return true;   // 열리는 동안은 화면 안에 그대로(안 되면 화면 안 창으로)
  }
  let w=null; try{ w=window.open('','nd_sd_win','popup,width='+W+',height='+H); }catch(e){ w=null; }
  if(!w) return false;
  try{
    w.resizeTo(W,H);
    let x=screenX+outerWidth-W-28, y=screenY+96;
    if(pos&&Number.isFinite(pos.dx)&&Math.abs(pos.dx)<6000&&Math.abs(pos.dy)<4000){ x=screenX+pos.dx; y=screenY+pos.dy; }
    w.moveTo(Math.round(x),Math.round(y));
  }catch(e){}
  _sdMount(w,modal);
  return true;
}
function _sdMount(w,modal){
  const d=w.document;
  if(window.ndApp) d.body.innerHTML='';
  d.title='특수 근무';
  document.querySelectorAll('link[rel="stylesheet"],style').forEach(n=>d.head.appendChild(n.cloneNode(true)));   // 앱 스타일 그대로
  const th=document.documentElement.getAttribute('data-theme'); if(th) d.documentElement.setAttribute('data-theme',th);
  if(window.ndApp) d.documentElement.classList.add('nd-app');   // 앱: 윈도 제목줄 없는 창 — 파란 머리로 끌기(css/table.css)
  d.body.style.cssText='margin:0;padding:0;background:var(--surface);';
  modal.classList.add('sd-win');
  d.body.appendChild(d.adoptNode(modal));   // 단추 처리(addEventListener)는 그대로 따라감
  _sdWin=w;
  w.addEventListener('pagehide',()=>{ if(_sdWin!==w) return; _sdSaveWinPos(w); _sdWin=null; document.body.classList.remove('sd-painting'); if(_sdPickKey()&&typeof setWsBrush==='function') setWsBrush(wsBrushType); });   // 창 ✕ = 넣기 끝
  try{ w.focus(); }catch(e){}
}
addEventListener('pagehide',()=>{ const w=_sdWin; if(w&&!w.closed){ _sdSaveWinPos(w); try{ w.close(); }catch(e){} } });   // 앱을 새로 고치거나 닫으면 같이 닫음
function _sdInPage(modal){
  if(!modal.isConnected) document.body.appendChild(modal);
  const p=modal.querySelector('.special-duty-panel');
  let pos=null; try{ pos=JSON.parse(localStorage.getItem('nd_sd_pos')||'null'); }catch(e){}
  const place=(x,y)=>{ const w=p.offsetWidth, h=p.offsetHeight; x=Math.max(8,Math.min(innerWidth-w-8,x)); y=Math.max(8,Math.min(innerHeight-Math.min(h,120),y)); p.style.left=x+'px'; p.style.top=y+'px'; return {x,y}; };
  place(pos&&Number.isFinite(pos.x)?pos.x:innerWidth-p.offsetWidth-24, pos&&Number.isFinite(pos.y)?pos.y:88);
  const onRs=()=>{ const r=p.getBoundingClientRect(); place(r.left,r.top); };   // 창 크기가 바뀌면 화면 안으로(작은 화면·다른 모니터)
  addEventListener('resize',onRs); modal._offRs=()=>removeEventListener('resize',onRs);
  const head=p.querySelector('.modal-header');
  head.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('button')) return;
    const r=p.getBoundingClientRect(), dx=e.clientX-r.left, dy=e.clientY-r.top; let last=null;
    head.setPointerCapture?.(e.pointerId);
    const mv=ev=>{ last=place(ev.clientX-dx, ev.clientY-dy); };
    const up=()=>{ head.removeEventListener('pointermove',mv); head.removeEventListener('pointerup',up); head.removeEventListener('pointercancel',up); if(last){ try{ localStorage.setItem('nd_sd_pos',JSON.stringify(last)); }catch(e){} } };
    head.addEventListener('pointermove',mv); head.addEventListener('pointerup',up); head.addEventListener('pointercancel',up);
    e.preventDefault();
  });
}
// 띄워 둔 창: 고른 근무 표시만 다시
function _sdRefresh(){ const body=_sdModal()?.querySelector('.special-duty-body'); if(body) body.innerHTML=_sdBody(); }
// 한 칸에 특수 근무 넣기(칸을 골라 연 창 · 띄워 둔 창 + 근무표 탭 칸 누름 공용)
function _sdApplyCell(key,staffId,ds,draft){
  const duty=_dutyFromKey(key); if(!duty) return false;
  const staff=staffById(staffId);
  if(!staff||!isContractActive(staff,ds)||isDispatched(staff,ds)){toast('계약 외 기간 또는 파견 기간에는 지정할 수 없습니다.','error');return false;}
  if(draft)_pushWsHistory();
  const entry=draft?_ensureDraftEntry(ds):(data.schedule[ds] ||= {vw:{workers:[],desk:null},cg:{workers:[],desk8:null,desk5:null}});
  const leaves=draft?(data.draft.newLeaves ||= {}):(data.newLeaves ||= {});   // 날짜별 휴가(11-29: 배포 표가 직원별 예전 data.leaves 를 넘겨 휴가가 안 지워졌음)
  _assignSpecialDuty(entry,staffId,ds,duty.key,leaves);
  _comboPromote(entry,ds);   // 첫째 자리 주인을 바꿨으면 둘째 자리 복합 근무 사람을 첫째로(11-29 r4)
  if(!draft&&data.leaves){ const L=data.leaves; if(Array.isArray(L[staffId])) L[staffId]=L[staffId].filter(d=>d!==ds); if(Array.isArray(L[ds])){ L[ds]=L[ds].filter(id=>id!==staffId); if(!L[ds].length) delete L[ds]; } }   // 예전 직원별 휴가(isOnLeave 가 봄)도 그날은 빼고, 위 버그가 남긴 날짜 키도 정리
  saveData(data);if(draft)renderWorkshopTable();else{renderTable();renderHome();}
  toast((duty.label||duty.text)+' 적용됨','success');
  return true;
}
// '+ 직접 추가' → 그 자리에 이름 칸. Enter = 목록에 넣고(칸을 골라 연 팝업이면 그 칸에 바로 넣음), Esc = 취소
function _sdAddInput(modal,btn){
  if(btn.dataset.addCat==='combo') return _sdAddCombo(modal,btn);
  const cat=btn.dataset.addCat, c=DUTY_CATS[cat], sw=_dutySwatch(c.kind?{kind:c.kind}:c);
  const inp=modal.ownerDocument.createElement('input');
  inp.className='sd-add-input'; inp.maxLength=12; inp.placeholder='이름 입력 후 Enter'; inp.setAttribute('aria-label',c.label+' 이름');
  inp.style.cssText=`--sd-bg:${sw.bg};--sd-fg:${sw.color}`;
  btn.replaceWith(inp); inp.focus();
  let done=false;
  const fin=ok=>{ if(done) return; done=true; const v=inp.value.trim();
    const key=ok&&v?_customDutyAdd(cat,v):null;
    if(key&&_specialDutyTarget){ chooseSpecialDuty(key); return; }
    if(key&&_sdFloatOn()){ if(_sdPickKey()!==key) chooseSpecialDuty(key); else _sdRefresh(); toast(`'${v}' 추가 — 칸을 누르면 들어가요`,'success'); return; }   // 띄워 둔 창: 만든 걸 바로 '넣는 중'으로
    const body=modal.querySelector('.special-duty-body'); if(body) body.innerHTML=_sdBody();
    if(key) toast(`'${v}' 추가했어요 — 눌러서 넣으세요`,'success'); };
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); fin(true); } else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); fin(false); } });
  inp.addEventListener('blur',()=>fin(!!inp.value.trim()));
}
// 복합 근무 '+ 직접 추가'(11-28): 이름 + [그날 역할] + [어디서]. 이름을 '8진/CG'처럼 치면 고르는 칸이 저절로 따라감, 이름을 비우면 '일/데'처럼 지어 줌
function _sdAddCombo(modal,btn){
  const opt=o=>Object.keys(o).map(k=>`<option value="${k}">${_sdEsc(o[k].label)}</option>`).join('');
  const box=modal.ownerDocument.createElement('div'); box.className='sd-add-combo';
  box.innerHTML=`<input class="sd-add-input" maxlength="12" placeholder="이름 (예: 일/데)" aria-label="복합 근무 이름">
    <div class="sd-add-row"><select aria-label="그날 역할">${opt(COMBO_BASE)}</select><span>+</span><select aria-label="어디서">${opt(COMBO_PLACE)}</select></div>
    <div class="sd-add-row"><button type="button" class="sd-add-no">취소</button><button type="button" class="sd-add-ok">추가</button></div>`;
  btn.replaceWith(box);
  const inp=box.querySelector('input'), [bs,ps]=box.querySelectorAll('select');
  const sw=()=>{ const b=COMBO_BASE[bs.value]; box.style.cssText=`--sd-bg:${b.bg||'var(--surface2)'};--sd-fg:${b.color}`; inp.placeholder=`이름 (비우면 ${b.short}/${COMBO_PLACE[ps.value].short})`; };
  sw(); inp.focus();
  inp.addEventListener('input',()=>{ const p=_comboParse(inp.value); if(p){ bs.value=p[0]; ps.value=p[1]; sw(); } });
  bs.addEventListener('change',sw); ps.addEventListener('change',sw);
  const again=()=>{ const body=modal.querySelector('.special-duty-body'); if(body) body.innerHTML=_sdBody(); };
  const fin=()=>{
    const parts=_comboParse(inp.value)||[bs.value,ps.value], v=inp.value.trim()||(COMBO_BASE[parts[0]].short+'/'+COMBO_PLACE[parts[1]].short);   // 이름이 '8진/CG'처럼 읽히면 그 글자대로(11-29)
    const key=_customDutyAdd('combo',v,parts); if(!key) return;
    if(_specialDutyTarget){ chooseSpecialDuty(key); return; }
    if(_sdFloatOn()){ if(_sdPickKey()!==key) chooseSpecialDuty(key); else _sdRefresh(); toast(`'${v}' 추가 — 칸을 누르면 들어가요`,'success'); return; }
    again(); toast(`'${v}' 추가했어요 — 눌러서 넣으세요`,'success');
  };
  box.addEventListener('keydown',e=>{ if(e.key==='Enter'&&e.target===inp){ e.preventDefault(); fin(); } else if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); again(); } });
  box.querySelector('.sd-add-ok').addEventListener('click',e=>{ e.stopPropagation(); fin(); });
  box.querySelector('.sd-add-no').addEventListener('click',e=>{ e.stopPropagation(); again(); });
}
function chooseSpecialDuty(key){
  if(!isAdmin)return;
  const duty=_dutyFromKey(key); if(!duty)return;
  const target=_specialDutyTarget;
  if(!target){   // 띄워 둔 창: 그 근무를 '넣는 중'으로(작성소 브러쉬와 같은 것) — 창은 그대로, 같은 걸 다시 누르면 그만
    const bkey='special:'+duty.key;
    WS_BRUSH_LABELS[bkey]=duty.label||duty.text;
    const btn=document.getElementById('ws-special-duty');
    if(btn){btn.dataset.brush=bkey;btn.textContent='특수 근무 ▾';btn.title='선택: '+(duty.label||duty.text);}
    setWsBrush(bkey); if(_sdFloatOn()) _sdRefresh(); else closeSpecialDutyPicker(true); return;
  }
  const {staffId,ds,draft}=target;
  closeSpecialDutyPicker(true);_draftCellMode=false;
  _sdApplyCell(duty.key,staffId,ds,draft);
}

function openCustomCell(staffId, dateStr) {
  const pop=document.getElementById('cell-popover');
  const opts=document.getElementById('cell-pop-opts');
  const s=staffById(staffId);
  const _targetSched = _draftCellMode ? (data.draft?.schedule||{}) : data.schedule;
  const ex=_targetSched[dateStr]?.customCells?.[staffId]||{};
  opts.innerHTML=`
    <div style="font-size:10px;color:#888;font-weight:700;padding:2px 4px 6px;">${s?.name||''} 직접입력</div>
    <input type="text" id="cctxt" value="${(ex.text||'').replace(/"/g,'&quot;')}" placeholder="표시 텍스트 (최대 8자)" maxlength="8"
      style="width:100%;padding:5px 8px;border:1px solid #dce3ed;border-radius:6px;font-size:12px;box-sizing:border-box;margin-bottom:6px;">
    <div style="display:flex;gap:6px;margin-bottom:8px;align-items:center;font-size:11px;color:#555;flex-wrap:wrap;">
      <label style="display:flex;align-items:center;gap:3px;cursor:pointer;">
        <input type="checkbox" id="ccnobg" ${!ex.bg?'checked':''} onchange="document.getElementById('ccbg').disabled=this.checked"> 배경없음
      </label>
      <input type="color" id="ccbg" value="${ex.bg||'#fffde7'}" ${!ex.bg?'disabled':''} style="width:34px;height:24px;border:none;cursor:pointer;border-radius:4px;padding:1px;">
      <span>글자</span>
      <input type="color" id="cccol" value="${ex.color||'#333333'}" style="width:34px;height:24px;border:none;cursor:pointer;border-radius:4px;padding:1px;">
    </div>
    <div style="display:flex;gap:4px;">
      <button class="pop-opt" style="flex:1;background:#f0f3f8;color:#64748b;" onclick="closeCellPop()">취소</button>
      <button class="pop-opt" style="flex:1;background:#6366f1;color:#fff;" onclick="saveCustomCell('${staffId}','${dateStr}')">저장</button>
      ${ex.text?`<button class="pop-opt" style="background:#fce8e8;color:#d65a52;" onclick="clearCustomCell('${staffId}','${dateStr}')">삭제</button>`:''}
    </div>`;
  pop.style.display='block';
  setTimeout(()=>document.getElementById('cctxt')?.focus(),50);
  setTimeout(()=>{document.addEventListener('click',closeCellPop,{once:true});},0);
}

// 직접입력 팝업에서 복합 근무 칸(parts 있음)을 지우거나 바꿀 때(11-29): 그 칸이 넣은 근무(일근·8진·뉴.오·데스크·명단)도 같이 빼기(붓 지우기와 같게) → true.
//  같은 복합 근무로 읽히는 글자면(색만 바꿈 등) 근무는 그대로 글자·색만, 다른 복합 근무 글자면 그것으로 다시 넣음. 보통 글자 칸은 false(예전처럼)
//  엑셀 복합 근무 칸(손입력 칸 없이 가져온 글자가 보이는 칸, 11-29 r3)도 같게 — 손입력 복합 근무 칸으로 바뀌어 다시 생성·평일 기본 채우기에서 남음. 팝업이 빈 칸으로 열려 빈 글자는 예전처럼(안 지움)
function _ccComboEdit(entry,staffId,ds,draft,text,bg,color){
  let ex=entry?.customCells?.[staffId], sh=ex, xl=false;   // sh = 팝업 색 칸이 처음 보여 준 값(엑셀 칸 = 빈 칸으로 열림), xl = 엑셀 칸에서 옴(11-29 r4)
  if(!ex||!_comboOk(ex.parts)){
    const x=text?_comboResign(entry,ds,staffId,true):null; if(!x) return false;
    const d=(typeof _importCellDisplay==='function'&&_importCellDisplay(entry,staffId,x.lv))||COMBO_BASE[x.parts[0]];
    ex={text:entry.importedCells[staffId].text,bg:d.bg,color:d.color,parts:x.parts}; sh={}; xl=true;   // 엑셀 칸에서 옴(11-29 r4)
  }
  const np=text?_dutyCombo(text):null, nb=(np&&String(np)!==String(ex.parts))?COMBO_BASE[np[0]]:ex;
  // 팝업 색 칸이 처음 보여 준 값 그대로(안 고름) → 같은 복합 근무·보통 글자 = 원래 색, 다른 복합 근무 = 그 역할 색. var(--…) 색은 색 칸이 #000000 으로 보여 검정 바탕·검정 글자가 됐음(11-29)
  const kv=(o,n,d,v)=>String(n||'').toLowerCase()===(!o?d:/^#[0-9a-f]{6}$/i.test(o)?o.toLowerCase():'#000000')?v:n;
  bg=kv(sh.bg,bg,'',nb.bg||''); color=kv(sh.color,color,'#333333',nb.color||color);
  if(np&&String(np)===String(ex.parts)&&_combo2nd(text)===_combo2nd(ex.text)){   // '8진/CG' ↔ '8진2/CG'(둘째 자리 글자)는 아래처럼 다시 넣어 자리를 글자에 맞춤(11-29). 엑셀 칸 = 근무 그대로 손입력 칸으로
    const v={text,bg,color,parts:[...ex.parts]};
    // (11-29 r4) 틀이 바뀐 뒤(설·추석 공휴일·특정일 주말 틀) 같은 근무로 저장 = 옛 틀 키(weekday8jin·…2 ↔ weekend8jin·…2)에 남은 자리를 그날 틀 키로 옮김.
    //  색만 바꾼 저장이라 첫째·둘째 차례 그대로: 새 틀 두 키가 비었으면 그날 옛 틀 두 키를 통째로 옮김(같이 남은 다른 8진 주인도 — 자리만 이름 바꿈, 인원 그대로),
    //  새 틀에 이미 누가 들었으면 이 사람만 keep 으로(남의 자리·데스크는 안 덮음 — 빈 곳·명단). 칸은 아래에서 손입력 칸이 되어 글자 그대로
    if(ex.parts[0]==='8jin'){ const wd=isWeekdayForm(ds), o=wd?'weekend8jin':'weekday8jin', k=wd?'weekday8jin':'weekend8jin';
      if(entry[o]===staffId||entry[o+'2']===staffId){
        if(!entry[k]&&!entry[k+'2']){
          const mv=[entry[o],entry[o+'2']].filter(id=>id&&id!==staffId), sg=mv.map(id=>{ const ic=entry.importedCells?.[id]; if(!ic||typeof _importCellSignature!=='function') return null;   // 같이 옮기는 엑셀 칸 = 서명 다시(칸 글자 그대로)
            return [data.draft?.newLeaves?.[ds],data.newLeaves?.[ds]].map(l=>l||[]).find(l=>_importCellSignature(entry,id,l)===ic.signature)||null; });
          entry[k]=entry[o]||null; entry[k+'2']=entry[o+'2']||null; entry[o]=null; entry[o+'2']=null;
          mv.forEach((id,i)=>{ if(sg[i]) entry.importedCells[id].signature=_importCellSignature(entry,id,sg[i]); }); }
        else _dutyComboApply(entry,staffId,ds,ex.parts,true); } }
    if(!xl){ (entry.customCells ||= {})[staffId]=v; return true; }
    // (11-29 r4) 엑셀 칸 → 손입력 칸(색·모양만) = 엑셀 칸은 손입력보다 오래된 입력: customCells 순서에서 기존 손입력 칸 앞(엑셀에서 온 칸들 뒤)에 넣음 — 맨 뒤에 붙어
    //  '가장 나중 칸'이 되면 데스크 단계 생성·평일 기본 채우기(나중 칸이 첫째·데스크)에서 나중에 손으로 첫째 자리를 가져간 칸보다 이겼음. 같은 역할 엑셀 칸끼리는 지금 첫째 자리 주인이 뒤
    //  엑셀에서 온 칸 = parts 있고 엑셀 칸(importedCells)도 남은 칸(손으로 넣은 칸은 넣을 때 엑셀 칸을 지움). customCells 는 새 객체로(키 순서), 붙잡아 둔 곳 없음(부르는 쪽은 경로로 다시 읽음)
    const cc=entry.customCells||{}, ks=Object.keys(cc).filter(k=>k!==staffId), isXl=k=>_comboOk(cc[k]?.parts)&&!!entry.importedCells?.[k];
    const r=ex.parts[0], k1=r==='ilgeun'?'ilgeun':r==='newsoh'?'newsOh':isWeekdayForm(ds)?'weekday8jin':'weekend8jin';
    let at=ks.findIndex(k=>!isXl(k)); if(at<0) at=ks.length;
    const top=ks.slice(0,at).findIndex(k=>k===entry[k1]&&cc[k].parts[0]===r); if(top>=0) at=top;   // 같은 역할 엑셀 칸이 첫째 자리 주인이면 그 앞(주인이 뒤)
    const n={}; ks.slice(0,at).forEach(k=>n[k]=cc[k]); n[staffId]=v; ks.slice(at).forEach(k=>n[k]=cc[k]);
    entry.customCells=n; return true;
  }
  _brushClearStaff(entry,staffId,ds,draft?(data.draft.newLeaves ||= {}):(data.newLeaves ||= {}));
  if(np&&_dutyComboApply(entry,staffId,ds,np,_combo2nd(text))) (entry.customCells ||= {})[staffId]={text,bg,color,parts:[...np]};
  else if(text) (entry.customCells ||= {})[staffId]={text,bg,color};
  return true;
}
function saveCustomCell(staffId, dateStr) {
  const text=(document.getElementById('cctxt')?.value||'').trim();
  const noBg=document.getElementById('ccnobg')?.checked;
  const bg=noBg?'':( document.getElementById('ccbg')?.value||'#fffde7');
  const color=document.getElementById('cccol')?.value||'#333333';
  const isDraft = _draftCellMode;
  closeCellPop();
  if (isDraft) {
    if (!data.draft) data.draft = { schedule: {}, newLeaves: {} };
    if (!data.draft.schedule[dateStr]) data.draft.schedule[dateStr] = {vw:{workers:[],desk:null},cg:{workers:[],desk8:null,desk5:null},project:[],sports:[],xr:[],danjik:null,morningDesk:null,notes:''};
    if (!data.draft.schedule[dateStr].customCells) data.draft.schedule[dateStr].customCells = {};
    if (_ccComboEdit(data.draft.schedule[dateStr],staffId,dateStr,true,text,bg,color)) {}   // 복합 근무 칸(11-29)
    else if (text) { data.draft.schedule[dateStr].customCells[staffId] = {text,bg,color}; }
    else { delete data.draft.schedule[dateStr].customCells[staffId]; }
    _comboPromote(data.draft.schedule[dateStr],dateStr);   // 첫째 자리 복합 근무 칸을 보통 글자로 바꿨으면 둘째 자리 복합 근무 사람을 첫째로(11-29 r4)
    saveData(data); renderWorkshopTable(); toast(text?'저장됨':'삭제됨','success');
  } else {
    if(!data.schedule[dateStr]) data.schedule[dateStr]={vw:{workers:[],desk:null},cg:{workers:[],desk8:null,desk5:null},project:[],sports:[],xr:[],danjik:null,morningDesk:null,notes:''};
    if(!data.schedule[dateStr].customCells) data.schedule[dateStr].customCells={};
    if(_ccComboEdit(data.schedule[dateStr],staffId,dateStr,false,text,bg,color)){}   // 복합 근무 칸(11-29)
    else if(text){ data.schedule[dateStr].customCells[staffId]={text,bg,color}; }
    else { delete data.schedule[dateStr].customCells[staffId]; }
    _comboPromote(data.schedule[dateStr],dateStr);   // (11-29 r4) 위와 같게(근무표 탭)
    saveData(data); renderTable(); toast(text?'저장됨':'삭제됨','success');
  }
}

function clearCustomCell(staffId, dateStr) {
  const isDraft = _draftCellMode;
  closeCellPop();
  _ccComboEdit(isDraft?data.draft?.schedule?.[dateStr]:data.schedule[dateStr],staffId,dateStr,isDraft,'');   // 복합 근무 칸이면 넣은 근무도 같이(11-29)
  _comboPromote(isDraft?data.draft?.schedule?.[dateStr]:data.schedule[dateStr],dateStr);   // 첫째 자리 복합 근무 칸을 지웠으면 둘째 자리 복합 근무 사람을 첫째로(11-29 r4)
  if (isDraft) {
    if(data.draft?.schedule?.[dateStr]?.customCells) delete data.draft.schedule[dateStr].customCells[staffId];
    saveData(data); renderWorkshopTable();
  } else {
    if(data.schedule[dateStr]?.customCells) delete data.schedule[dateStr].customCells[staffId];
    saveData(data); renderTable();
  }
  toast('삭제됨','success');
}

function setMorningDesk(dateStr, staffId) {
  closeCellPop();
  if (!data.schedule[dateStr]) data.schedule[dateStr]={vw:{workers:[],desk:null},cg:{workers:[],desk:null},project:[],sports:[],xr:[],danjik:null,morningDesk:null,notes:''};
  data.schedule[dateStr].morningDesk=staffId;
  saveData(data); renderTable(); toast('조근 지정됨','success');
}

function setCell(staffId, dateStr, type) {
  closeCellPop();
  const s=staffById(staffId); if(!s) return;
  const isDraft=_draftCellMode;
  _draftCellMode=false;
  if (isDraft) {
    _pushWsHistory();
    if (!data.draft) data.draft={schedule:{},newLeaves:{}};
    if (!data.draft.schedule) data.draft.schedule={};
  }
  const targetSched=isDraft?data.draft.schedule:data.schedule;
  if (!targetSched[dateStr]) {
    targetSched[dateStr]={vw:{workers:[],desk:null},cg:{workers:[],desk8:null,desk5:null},project:[],sports:[],xr:[],danjik:null,morningDesk:null,notes:''};
  }
  const entry=targetSched[dateStr];
  const dept=s.dept.toLowerCase();
  // 기존 상태 모두 초기화
  if (entry.vw?.workers) entry.vw.workers=entry.vw.workers.filter(id=>id!==staffId);
  if (entry.vw?.desk===staffId) entry.vw.desk=null;
  if (entry.cg?.workers) entry.cg.workers=entry.cg.workers.filter(id=>id!==staffId);
  if (entry.cg?.desk8===staffId) entry.cg.desk8=null;
  if (entry.cg?.desk5===staffId) entry.cg.desk5=null;
  if (entry.cg?.desk===staffId) entry.cg.desk=null;
  entry.project=(entry.project||[]).filter(id=>id!==staffId);
  entry.sports=(entry.sports||[]).filter(id=>id!==staffId);
  entry.xr=(entry.xr||[]).filter(id=>id!==staffId);
  if (entry.danjik===staffId) entry.danjik=null;
  if (entry.danjik2===staffId) entry.danjik2=null;
  if (entry.morningDesk===staffId) entry.morningDesk=null;
  entry.jogeunEdu=(entry.jogeunEdu||[]).filter(id=>id!==staffId);
  if (data.leaves[staffId]) data.leaves[staffId]=data.leaves[staffId].filter(d=>d!==dateStr);

  if (type==='off') {
    // 커스텀 셀도 초기화
    if(entry.customCells) delete entry.customCells[staffId];
  } else if (type==='vw-work') {
    if (!entry.vw) entry.vw={workers:[],desk:null};
    if (!entry.vw.workers.includes(staffId)) entry.vw.workers.push(staffId);
  } else if (type==='vw-desk') {
    if (!entry.vw) entry.vw={workers:[],desk:null};
    if (!entry.vw.workers.includes(staffId)) entry.vw.workers.push(staffId);
    entry.vw.desk=staffId;
  } else if (type==='cg-work') {
    if (!entry.cg) entry.cg={workers:[],desk8:null,desk5:null};
    if (!entry.cg.workers.includes(staffId)) entry.cg.workers.push(staffId);
  } else if (type==='cg-desk8') {
    if (!entry.cg) entry.cg={workers:[],desk8:null,desk5:null};
    if (!entry.cg.workers.includes(staffId)) entry.cg.workers.push(staffId);
    entry.cg.desk8=staffId;
  } else if (type==='cg-desk5') {
    if (!entry.cg) entry.cg={workers:[],desk8:null,desk5:null};
    if (!entry.cg.workers.includes(staffId)) entry.cg.workers.push(staffId);
    entry.cg.desk5=staffId;
  } else if (type==='prj') {
    if (!entry.project.includes(staffId)) entry.project.push(staffId);
  } else if (type==='spt') {
    if (!entry.sports.includes(staffId)) entry.sports.push(staffId);
  } else if (type==='xr') {
    if (!entry.xr.includes(staffId)) entry.xr.push(staffId);
  } else if (type==='morning') {
    // 조근: 기존 조근 해제 후 이 사람으로 설정 (토글)
    if (data.schedule[dateStr]?.morningDesk===staffId) {
      entry.morningDesk=null; // 토글 off
    } else {
      // 조근이면 해당 dept 근무에도 추가
      if (dept==='vw') { if(!entry.vw)entry.vw={workers:[],desk:null}; if(!entry.vw.workers.includes(staffId))entry.vw.workers.push(staffId); }
      else if (dept==='cg') { if(!entry.cg)entry.cg={workers:[],desk:null}; if(!entry.cg.workers.includes(staffId))entry.cg.workers.push(staffId); }
      entry.morningDesk=staffId;
    }
  } else if (type==='danjik') {
    entry.danjik=staffId;
    // 당직자는 해당 dept 근무에도 추가
    if (dept==='vw') { if(!entry.vw)entry.vw={workers:[],desk:null}; if(!entry.vw.workers.includes(staffId))entry.vw.workers.push(staffId); }
    else if (dept==='cg') { if(!entry.cg)entry.cg={workers:[],desk:null}; if(!entry.cg.workers.includes(staffId))entry.cg.workers.push(staffId); }
    else if (dept==='xr') { if(!entry.xr.includes(staffId))entry.xr.push(staffId); }
  } else if (type==='jogeun-edu') {
    if (!entry.jogeunEdu) entry.jogeunEdu=[];
    if (!entry.jogeunEdu.includes(staffId)) entry.jogeunEdu.push(staffId);
  } else if (type==='leave') {
    if (isDraft) {
      if (!data.draft.newLeaves) data.draft.newLeaves={};
      if (!data.draft.newLeaves[dateStr]) data.draft.newLeaves[dateStr]=[];
      if (!data.draft.newLeaves[dateStr].includes(staffId)) data.draft.newLeaves[dateStr].push(staffId);
    } else {
      if (!data.leaves[staffId]) data.leaves[staffId]=[];
      if (!data.leaves[staffId].includes(dateStr)) data.leaves[staffId].push(dateStr);
      data.leaves[staffId].sort();
    }
  }
  saveData(data);
  if (isDraft) renderWorkshopTable(); else renderTable();
  toast('저장됨','success');
}

