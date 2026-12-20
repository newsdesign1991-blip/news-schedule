/* [모듈] js/generation.js — 특수근무 제외쌍·근무 자동 생성·검증/재시도 | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== 특수근무 제외쌍 (만나면 안 되는 사람) =====
// data.settings.specialAvoid = [[staffIdA, staffIdB], ...]
// 같은 날 특수근무(당직·조근대체·토요조근·일근·주말8진)에 두 사람이 함께 배정되지 않도록 소프트 제약.
function _specialAvoidList(){ return (data.settings && Array.isArray(data.settings.specialAvoid)) ? data.settings.specialAvoid : []; }
function _isSpecialAvoid(a,b){
  if(!a||!b||a===b) return false;
  return _specialAvoidList().some(pr=>Array.isArray(pr)&&((pr[0]===a&&pr[1]===b)||(pr[0]===b&&pr[1]===a)));
}
function _avoidStaffOptions(){
  return (data.staff||[]).filter(x=>x.active!==false)
    .slice().sort((a,b)=>String(a.dept||'').localeCompare(String(b.dept||''))||String(a.name||'').localeCompare(String(b.name||'')))
    .map(x=>`<option value="${x.id}">${_pEsc(x.name)} · ${_pEsc(x.dept||'')}</option>`).join('');
}
function renderAvoidTab(){
  const opts=_avoidStaffOptions();
  const a=document.getElementById('avoid-a'), b=document.getElementById('avoid-b');
  if(a) a.innerHTML=opts;
  if(b) b.innerHTML=opts;
  _renderAvoidList();
}
function _renderAvoidList(){
  const box=document.getElementById('avoid-list'); if(!box) return;
  const list=_specialAvoidList();
  if(!list.length){ box.innerHTML='<div style="font-size:12.5px;color:var(--muted);padding:12px 2px;">아직 지정된 제외쌍이 없습니다.</div>'; return; }
  const chip=(st)=>st?`<span class="avoid-chip">${_pEsc(st.name)}<span class="avoid-dept">${_pEsc(st.dept||'')}</span></span>`:`<span class="avoid-chip" style="color:var(--muted);">(삭제된 직원)</span>`;
  box.innerHTML=list.map((pr,i)=>`<div class="avoid-row">${chip(staffById(pr[0]))}<span class="avoid-x">✕</span>${chip(staffById(pr[1]))}<button class="avoid-del" onclick="_avoidRemovePair(${i})" title="삭제">✕</button></div>`).join('');
}
function _avoidAddPair(){
  const a=document.getElementById('avoid-a').value, b=document.getElementById('avoid-b').value;
  if(!a||!b){ toast('두 사람을 선택하세요','error'); return; }
  if(a===b){ toast('서로 다른 사람을 선택하세요','error'); return; }
  if(!data.settings) data.settings={};
  if(!Array.isArray(data.settings.specialAvoid)) data.settings.specialAvoid=[];
  if(_isSpecialAvoid(a,b)){ toast('이미 등록된 쌍입니다','error'); return; }
  data.settings.specialAvoid.push([a,b]);
  saveData(data);
  _renderAvoidList();
  toast('제외쌍이 추가됐어요','success');
}
function _avoidRemovePair(i){
  if(!Array.isArray(data.settings && data.settings.specialAvoid)) return;
  data.settings.specialAvoid.splice(i,1);
  saveData(data);
  _renderAvoidList();
  toast('삭제됨','success');
}

// ===== SCHEDULE GENERATION =====
// 쉬는 글자(손입력 칸이 이 글자면 근무일로 안 셈)
function _genRestText(t){ return /^(휴무|휴|쉼|대휴|비번|당직비번|퇴근|당직퇴근|신휴가|휴가|연차|반차|Jr\.?휴가|경조|공가|-|0)$/i.test(String(t||'').replace(/\s/g,'')); }
// 그날 근무일로 세는 사람: 근무자 명단·데스크·토조·일근·8진·뉴.오·조근 대타·교육 2인 칸·당직·퇴근(전날 당직)·쉬는 글자가 아닌 손입력 칸
// fresh=false면 생성 때마다 새로 뽑는 XR·PROJECT는 뺌(앞으로 정해진 근무 셀 때)
// 범위 밖 날의 근무: 초안에 근무자·당직이 있으면 초안, 없으면(손입력 칸만 있는 날 등) 배포본 + 초안 손입력 칸
function _genSchedOn(targetSchedule, d){
  const t=targetSchedule&&targetSchedule[d], p=data.schedule&&data.schedule[d];
  if(t&&(t.vw?.workers?.length||t.cg?.workers?.length||t.danjik)) return t;
  if(!p) return t||null;
  return (t&&t.customCells&&t!==p) ? Object.assign({},p,{customCells:Object.assign({},p.customCells||{},t.customCells)}) : p;
}
// 근무표 VW·CG 칸(= 엑셀 합계 수식)과 같은 셈 — table-view.js·workshop.js의 vwCnt·cgCnt와 같게 유지
//  일근은 자기 부서 쪽(평일 틀 공휴일 일근은 빼고), XR·명단 밖 8진·뉴.오(CG·XR 부서)·토·일·공휴일 PJ는 CG 쪽. 당직·퇴근·조근조·토요 조근·오전데·휴가·VW2 칸은 안 셈
//  사람 근무표의 주말 VW 4·CG 6/7엔 일근·XR이 들어 있음 → 생성기 주말 목표도 이 셈으로 맞춤(예전엔 둘을 빼고 따로 채워 주말마다 1~2명을 더 씀)
function _genVC(e, ds, pe){
  e=e||{};
  const dep=id=>String(deptOn(staffById(id),ds)||'').toLowerCase();
  const dw=new Date(ds+'T00:00:00').getDay(), we=dw===0||dw===6, hol=!!(data.holidays&&data.holidays[ds]);
  const lv=new Set((data.newLeaves&&data.newLeaves[ds])||[]), sp=new Set([e.satMorning,e.morningDesk].filter(Boolean));
  const ex=id=>{ const p=staffById(id); return id===e.danjik||id===e.danjik2||(!!pe&&(id===pe.danjik||id===pe.danjik2))||dep(id)==='조근'||sp.has(id)||lv.has(id)||String(e.customCells?.[id]?.text||'').replace(/\s/g,'').replace(/②/g,'2').toUpperCase().match(/^(VW|정근)2$/)||(!!p&&!isContractActive(p,ds)); };
  const cgW=new Set(e.cg?.workers||[]);
  const vw=new Set((e.vw?.workers||[]).filter(id=>!ex(id)&&!(cgW.has(id)&&dep(id)==='vw')));
  let v=vw.size, c=[...cgW].filter(id=>!ex(id)&&!vw.has(id)).length+(e.xr||[]).filter(id=>!ex(id)).length;
  [e.weekend8jin,e.weekday8jin,e.weekend8jin2,e.weekday8jin2,e.newsOh,e.newsOh2].filter(id=>id&&!sp.has(id)&&!lv.has(id)&&!vw.has(id)&&!cgW.has(id)).forEach(id=>{ const d=dep(id); if(d==='vw') v++; else if(d==='cg'||d==='xr'||((we||hol)&&d==='project'&&!(e.project||[]).includes(id))) c++; });   // 토·일·공휴일 PJ 8진·뉴.오도 CG(11-28)
  const il=e.ilgeun; if(il&&!lv.has(il)&&!sp.has(il)&&!_ilHolOut(ds)){ if(dep(il)==='vw'){ if(!cgW.has(il)) v++; } else if(!vw.has(il)) c++; }
  if(we||hol) c+=(e.project||[]).filter(id=>!ex(id)&&!vw.has(id)&&!cgW.has(id)).length;
  return {vw:v, cg:c};
}
function _genDayUnits(e, pe, fresh){
  const s=new Set(); e=e||{};
  [...(e.vw?.workers||[]),...(e.cg?.workers||[]),...(fresh===false?[]:[...(e.xr||[]),...(e.project||[])]),...(e.sports||[]),
   e.vw?.desk,e.cg?.desk8,e.cg?.desk5,e.morningDesk,e.satMorning,e.ilgeun,e.weekend8jin,e.weekend8jin2,e.weekday8jin,e.weekday8jin2,e.newsOh,e.newsOh2,
   ...Object.values(e.jogeunSubs||{}),...(e.jogeunExtra||[]),...(e.jogeunEdu||[]),e.danjik,pe?.danjik].filter(Boolean).forEach(id=>s.add(id));
  Object.keys(e.customCells||{}).forEach(id=>{ if(!_genRestText(e.customCells[id]?.text)) s.add(id); });
  return s;
}
// 엑셀 복합 근무 칸(손입력 칸 없이 가져온 '일/데'·'8진/CG' 등, 글자가 아직 보일 때) → 손입력 복합 근무 칸으로(11-29 r3)
//  다시 생성·평일 기본 채우기는 엑셀 칸 기록(importedCells)을 안 남겨 글자·자리·인원을 잃었음 → 손입력처럼 남게. 그 엑셀 칸 기록은 뺌, 색은 표에 보이던 그대로
function _genXlCombos(e, ds){
  if(!e?.importedCells||typeof _dutyCombo!=='function'||typeof _importCellDisplay!=='function') return;
  const add={}, cc=e.customCells||{};
  Object.keys(e.importedCells).forEach(id=>{ const c=cc[id];
    if(c?.text){ if(typeof _comboOk==='function'&&_comboOk(c.parts)){ add[id]=c; delete e.importedCells[id]; } return; }   // (11-29 r4) 팝업으로 색·모양만 바꾼 엑셀 칸(parts + 엑셀 칸 남음, _ccComboEdit)도 같은 엑셀 묶음 — 예전엔 cc 뒤에 남아 '나중 칸'이 되어 첫째·데스크를 가져갔음
    for(const l of [data.draft?.newLeaves?.[ds],data.newLeaves?.[ds]]){ const d=_importCellDisplay(e,id,l||[]), p=d&&d.text?_dutyCombo(d.text):null; if(!p) continue;
      add[id]={text:d.text,bg:d.bg,color:d.color,parts:[...p]}; delete e.importedCells[id]; return; } });
  if(!Object.keys(add).length) return;
  Object.keys(add).forEach(id=>delete cc[id]);
  // 엑셀 칸끼리 순서 = 지금 자리를 다시 넣기(빈 판에서 '나중 칸이 첫째', 앞 칸이 내려 앉으면 둘째, 그 뒤는 명단)가 그대로 만들게(11-29 r4):
  //  같은 역할 [둘째 자리(ilgeun2·…8jin2·newsOh2) 주인] → [자리 없음] → [첫째 자리 주인], '2' 붙은 글자(8진2/CG 등)는 첫째 주인 뒤(둘째 자리를 먼저 채우지 않게),
  //  같은 데스크(VW데·8데스) 'X/데' 칸끼리는 데스크 주인이 맨 뒤. 둘이 어긋나면(드묾) 역할 자리 먼저. 예전엔 첫째 주인만 뒤로 → 셋이면 둘째·명단이, 'X/데' 둘이면 데스크가 뒤바뀌었음
  const ks=Object.keys(add), r8=(typeof isWeekdayForm!=='function'||isWeekdayForm(ds))?'weekday8jin':'weekend8jin', E=[];   // [앞, 뒤, 역할 자리면 1]
  const n2=id=>typeof _combo2nd==='function'&&!!_combo2nd(add[id].text);
  [['ilgeun','ilgeun','ilgeun2'],['8jin',r8,r8+'2'],['newsoh','newsOh','newsOh2']].forEach(([r,k,k2])=>{
    const m=ks.filter(id=>add[id].parts?.[0]===r), F=m.includes(e[k])?e[k]:null, S=m.includes(e[k2])&&e[k2]!==F?e[k2]:null;
    if(S&&F) E.push([S,F,1]);
    m.forEach(id=>{ if(id===S||id===F) return; if(S) E.push([S,id,1]); if(F) E.push(n2(id)?[F,id,1]:[id,F,1]); }); });
  const dg=id=>{ const s=typeof staffById==='function'?staffById(id):null; return String(((typeof deptOn==='function'&&s)?deptOn(s,ds):s?.dept)||'').toUpperCase()==='VW'?'vw':'cg'; };   // _dutyComboApply 와 같은 데스크(VW 사람 = VW데, 나머지 = 8데스)
  [['vw',e.vw?.desk],['cg',e.cg?.desk8]].forEach(([g,O])=>{ if(!O||add[O]?.parts?.[1]!=='desk'||dg(O)!==g) return;
    ks.forEach(id=>{ if(id!==O&&add[id].parts?.[1]==='desk'&&dg(id)===g) E.push([id,O,0]); }); });
  const left=new Set(ks), out=[], blk=(id,r)=>E.some(([u,v,t])=>v===id&&left.has(u)&&(!r||t));
  while(left.size){ const n=ks.find(id=>left.has(id)&&!blk(id))||ks.find(id=>left.has(id)&&!blk(id,1))||ks.find(id=>left.has(id)); out.push(n); left.delete(n); }
  const ord={}; out.forEach(id=>ord[id]=add[id]);
  e.customCells=Object.assign(ord,cc);   // 엑셀 칸은 앞 키로(11-29) — 엑셀 가져오기는 그날을 새로 짜서 늘 더 오래됨 → 다시 넣기 '나중 칸이 첫째·데스크'에서 나중 손입력 'X/데'·'일/X'가 이김(나중 손입력 우선)
}
// 복합 근무 칸 사람은 명단(vw·cg·xr·PJ·SPORTS)에서 빼고 _dutyComboReapply 만 자리 잡음(11-29 r3) — 손으로 넣은 직후와 같은 명단.
//  생성기가 데스크·손입력 명단·PJ 명단으로 또 넣어 cg+project 두 줄, 평일 PJ 'X/데' 인원이 상태 따라 0↔1 이던 것. deskWin = _dutyComboReapply 셋째 값
function _genComboPut(e, ds, deskWin){
  if(!e||typeof _dutyComboReapply!=='function'||typeof _comboOk!=='function') return;
  const x=new Set(Object.keys(e.customCells||{}).filter(id=>_comboOk(e.customCells[id]?.parts))); if(!x.size) return;
  // 둘째 자리(8진2·뉴.오2)로 내려 앉았던 '8진/X'·'뉴.오/X'('2' 안 붙은 글자)는 첫째 자리가 비면 올림(11-29) — 데스크 단계가 첫째(붓·엑셀 8진·앞 생성)를 지운 뒤
  //  생성기가 딴 사람을 첫째로 뽑아 8진이 둘이던 것(다시 넣기는 이미 둘째면 그대로). 같은 역할 다른 칸('2' 없는)이 있으면 그 칸이 첫째를 받으니 그대로
  const _2nd=t=>typeof _combo2nd==='function'&&!!_combo2nd(t), _r1=(id,r)=>{ const c=e.customCells[id]; return x.has(id)&&c.parts[0]===r&&!_2nd(c.text); };
  [[isWeekdayForm(ds)?'weekday8jin':'weekend8jin','8jin'],['newsOh','newsoh']].forEach(([k,r])=>{ const p=e[k+'2'];
    if(!e[k]&&p&&_r1(p,r)&&![...x].some(id=>id!==p&&_r1(id,r))){ e[k]=p; e[k+'2']=null; } });
  ['vw','cg'].forEach(g=>{ if(Array.isArray(e[g]?.workers)) e[g].workers=e[g].workers.filter(id=>!x.has(id)); });
  ['xr','project','sports'].forEach(f=>{ if(Array.isArray(e[f])) e[f]=e[f].filter(id=>!x.has(id)); });
  _dutyComboReapply(e, ds, deskWin);
}
function generateDraftSchedule(phase) {
  _pushWsHistory();
  // 작성소 인원 설정을 생성 전에 즉시 반영 (onchange 미발동 방지)
  saveWsSettings();
  const startVal=document.getElementById('ws-start').value;
  const endVal=document.getElementById('ws-end').value;
  if(!startVal||!endVal){ showResult('ws-gen-result','❌ 시작일과 종료일을 입력하세요.',false); return; }
  _generateWithRetry(startVal, endVal, data.draft.schedule, 'ws-gen-result', ()=>{
    data.draft.rangeStart = startVal;
    data.draft.rangeEnd = endVal;
    wsRangeStart = startVal; wsRangeEnd = endVal;
    saveData(data);
    renderWorkshopTable();
  }, { phase: (typeof phase==='string' ? phase : 'all') });
}
// ===== 평일 기본 채우기(11-09 사용자: "1번 데스크는 월~금 데스크, 나머지는 토일 빼고 다 정근, 조근도 다 — 버튼 하나로, 그다음 조금씩 바꿔서 근무를 만듦") =====
// 평일 틀 날(월~금, 설·추석 같은 주말 편성 공휴일 빼고)마다: 1순위 데스크(deskPriority 1 — VW=VW데, CG=8데스) + 그 밖의 VW·CG·XR·PROJECT·SPORTS 전원 정근.
// 조근조는 그날 줄만 있으면 표에 '조근'이 자동으로 뜸. 토·일·주말 편성 공휴일은 빈 날. 신휴가·계약 밖·파견·손으로 쓴 칸인 사람은 안 넣음.
// 기간 안 다른 배정(당직·8진 등)은 지우고 다시 시작 — 손으로 쓴 칸·휴가 이름표·비고만 남김(되돌리기 가능)
// 생성기 안의 데스크 순위는 모두 이것으로(12-20 데스크 예약 — core.js deskOn). 부서(getStaff(…, startVal))처럼 만드는 기간 첫날 기준
let _genDeskDay=null;
const _genDesk=p=>p?deskOn(p,_genDeskDay):undefined;
function fillBasicWeekdays() {
  if (!isAdmin) return;
  saveWsSettings();
  const startVal=document.getElementById('ws-start').value, endVal=document.getElementById('ws-end').value;
  if(!startVal||!endVal){ showResult('ws-gen-result','❌ 시작일과 종료일을 입력하세요.',false); return; }
  if(startVal>endVal){ showResult('ws-gen-result','❌ 종료일이 시작일보다 앞섭니다.',false); return; }
  _pushWsHistory();
  if(!data.draft) data.draft={schedule:{},newLeaves:{}};
  const sch=(data.draft.schedule ||= {}), lv=data.draft.newLeaves||{};
  let days=0;
  for(let ds=startVal; ds<=endVal; ds=addDays(ds,1)){
    const pv=JSON.parse(JSON.stringify(sch[ds]||{})); if(typeof _genXlCombos==='function') _genXlCombos(pv, ds);   // 엑셀 복합 근무 칸도 손입력 칸처럼 남김(11-29 r3, typeof = 이 함수만 잘라 쓰는 검사용)
    const cc=pv.customCells||{};
    const e={vw:{workers:[],desk:null},cg:{workers:[],desk8:null,desk5:null},project:[],sports:[],xr:[],danjik:null,morningDesk:null,notes:pv.notes||''};
    if(Object.keys(cc).length) e.customCells=JSON.parse(JSON.stringify(cc));
    if(pv.leaveLabels&&Object.keys(pv.leaveLabels).length) e.leaveLabels=JSON.parse(JSON.stringify(pv.leaveLabels));
    if(pv.danjik2) e.danjik2=pv.danjik2;   // 당직2(배우는 사람, 11-29)는 손입력 칸처럼 남김
    if(isWeekdayForm(ds)){
      const off=new Set(lv[ds]||[]);
      const ok=p=>!off.has(p.id)&&isContractActive(p,ds)&&!isDispatched(p,ds)&&!cc[p.id]&&p.id!==pv.danjik2;
      const put=(dept,arr)=>getStaff(dept,ds).filter(ok).forEach(p=>arr.push(p.id));
      put('VW',e.vw.workers); put('CG',e.cg.workers); put('XR',e.xr); put('PROJECT',e.project); put('SPORTS',e.sports);
      const desk1=dept=>getStaff(dept,ds).find(p=>deskOn(p,ds)===1&&ok(p));
      e.vw.desk=desk1('VW')?.id||null; e.cg.desk8=desk1('CG')?.id||null;
      days++;
    } else if((pv.sports||[]).length) e.sports=[...pv.sports];   // 주말 SPORTS 손배정은 그대로(자동생성과 같게)
    if(typeof _genComboPut==='function') _genComboPut(e, ds, true);   // 손입력 복합 근무(일/데 등, 11-28)는 진짜 근무(일근·데스크·지원)도 그대로 — 데스크는 1순위보다 먼저(방금 뽑은 기본 데스크 = deskWin, 11-29 r3)
    sch[ds]=e;
  }
  data.draft.rangeStart=startVal; data.draft.rangeEnd=endVal;
  wsRangeStart=startVal; wsRangeEnd=endVal;
  saveData(data);
  renderWorkshopTable();
  showResult('ws-gen-result',`✅ ${startVal} ~ ${endVal} 평일 ${days}일 기본 채우기 완료 — 이제 칸을 고쳐 근무를 만드세요(되돌리기 가능)`,true);
  toast('평일 기본 근무를 채웠어요','success');
}
function generateSchedule() {
  // 어드민 패널의 기존 gen-start/gen-end 사용 (하위 호환)
  const startVal=document.getElementById('gen-start').value;
  const endVal=document.getElementById('gen-end').value;
  if(!startVal||!endVal){ showResult('gen-result','❌ 시작일과 종료일을 입력하세요.',false); return; }
  _generateWithRetry(startVal, endVal, data.schedule, 'gen-result', ()=>{
    saveData(data);
    renderTable();
  });
}
function _generateScheduleCore(startVal, endVal, targetSchedule, resultElId, opts) {
  _genDeskDay=startVal;   // 데스크 순위 = 만드는 기간 첫날 기준(예약 반영, 부서 vwPool·cgPool 과 같은 날)
  opts = opts || {};
  const startDate=new Date(startVal+'T00:00:00');
  const endDate=new Date(endVal+'T00:00:00');
  if(startDate>endDate){ showResult(resultElId,'❌ 종료일이 시작일보다 앞섭니다.',false); return null; }
  const s=data.settings;
  const vwPool=getStaff('VW', startVal), cgPool=getStaff('CG', startVal);
  const projectPool=getStaff('PROJECT', startVal), sportsPool=getStaff('SPORTS', startVal), xrPool=getStaff('XR', startVal);
  if (vwPool.length<(s.weekdayVW||7)) { showResult(resultElId,`❌ VW 직원 부족: ${vwPool.length}명 / ${s.weekdayVW||7}명 필요`,false); return null; }
  if (cgPool.length<(s.weekdayCG||19)) { showResult(resultElId,`❌ CG 직원 부족: ${cgPool.length}명 / ${s.weekdayCG||19}명 필요`,false); return null; }
  // 날짜 범위 내 날짜 목록
  const genDates=[];
  {let cur=new Date(startDate);while(cur<=endDate){genDates.push(new Date(cur));cur.setDate(cur.getDate()+1);}}
  const genDateStrs=genDates.map(dt=>toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate()));
  const totalDays=genDates.length;
  // 재생성 시 해당 범위 초안 초기화 (수동 입력값 보존)
  const isDraftTarget = targetSchedule === (data.draft?.schedule);
  const _prevSnap = {}; // 수동 입력 보존용 스냅샷
  genDates.forEach(dt=>{
    const ds=toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate());
    // 기존 초안 전체 스냅샷 (수동 입력 보존)
    _prevSnap[ds] = JSON.parse(JSON.stringify(targetSchedule[ds] || {}));
    _genXlCombos(_prevSnap[ds], ds);   // 엑셀 복합 근무 칸 = 손입력 복합 근무 칸처럼 남김(11-29 r3, 데스크 단계가 엑셀 칸·명단을 지우기 전에)
    // 데스크 단계('desk')는 누를 때마다 자동배정(데스크·당직·8진·뉴오·일근 등)을 새로 굴린다.
    // 수동 편집(셀 직접입력·조근 교육/추가·뉴오2·메모)만 보존하고 나머지 자동 필드는 스냅샷에서 제거.
    if (opts.phase==='desk' && _prevSnap[ds]) {
      const _pv=_prevSnap[ds];
      _prevSnap[ds] = { customCells:_pv.customCells, jogeunEdu:_pv.jogeunEdu, jogeunExtra:_pv.jogeunExtra, newsOh2:_pv.newsOh2, weekend8jin2:_pv.weekend8jin2, weekday8jin2:_pv.weekday8jin2, danjik2:_pv.danjik2, notes:_pv.notes };   // 당직2(배우는 사람, 11-29)도 손입력이라 남김
    }
    // 손으로 넣은 복합 근무 '일/데'·'8진/CG'·'뉴.오/VW' 등(11-28)은 그 사람이 그날 그 역할 + 어디서 — 생성기가 그 자리에 다른 사람을 뽑지 않게 미리 넣음
    //  (11-29: 예전엔 일근만 → 데스크 단계에서 8진·뉴.오를 딴 사람이 받았다가 끝의 다시 넣기에 덮이고, 그 사람은 같은 주 8진·뉴.오를 또 받음. 끝과 같은 함수로 역할·명단·데스크 모두)
    //  (11-29 r3: 명단은 다시 넣기만 — 데스크는 비었던 것만 받음 = 데스크 단계는 늘 'X/데' 칸이, 다른 단계는 나중 손입력 데스크 그대로)
    _genComboPut(_prevSnap[ds], ds);
    const draftSports = targetSchedule[ds]?.sports||[];
    const publishedSports = isDraftTarget ? (data.schedule[ds]?.sports||[]) : [];
    const savedSports = draftSports.length ? draftSports : publishedSports;
    if (targetSchedule[ds]) delete targetSchedule[ds];
    if (savedSports.length) targetSchedule[ds]={sports:savedSports};
  });
  let weekdaysInMonth=0;
  genDates.forEach(dt=>{
    const ds=toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate());
    if(isWeekdayForm(ds)) weekdaysInMonth++;   // 평일 틀인 날(8뉴스 평일 편성 공휴일 포함)
  });
  // 프리랜서별 평일 목표 근무일 = 평일 수 - 평일 신휴가 수 (나중에 isOnLeave 정의 후 재계산)
  const freelancerWeekdayTarget = {};
  const workDays={};
  [...vwPool,...cgPool,...projectPool,...sportsPool,...xrPool].forEach(p=>{workDays[p.id]=0;});
  const monthCount={};
  const weekdayCount={}; // 프리랜서 평일 근무일만 별도 집계
  [...vwPool,...cgPool,...projectPool,...sportsPool,...xrPool].forEach(p=>{monthCount[p.id]=0; weekdayCount[p.id]=0;});
  // weekly count: weekKey -> staffId -> count
  const weekCount={};
  // 앞으로 정해진 근무: wk -> id -> [날짜...] — 그 주 '오늘 다음' 날짜 몫까지 getWC에 더함
  //  (단계별 '나머지 채우기'에서 토요 당직·일요 일근이 이미 정해진 사람을 평일에 다 채워 주 7일이 되던 것, 주 뒤쪽 출장·교육 칸을 못 보던 것 방지)
  const _commitWk={};
  let _curDS='';
  genDateStrs.forEach((ds,i)=>{
    const pv=_prevSnap[ds]; if(!pv) return;
    const k=getWeekKey(ds);
    const _u=_genDayUnits(pv, i>0?_prevSnap[genDateStrs[i-1]]:null, false); (pv.xr||[]).forEach(id=>_u.add(id));   // 손·엑셀·앞 판 xr 명단도 이제 남김(11-29 r4) → 앞으로 정해진 근무로 셈(주말 엑셀 XR 정근 + 평일 5일 = 주 7일 막기)
    _u.forEach(id=>{ ((_commitWk[k]=_commitWk[k]||{})[id]=_commitWk[k][id]||[]).push(ds); });
  });
  const _outR=d=>d<genDateStrs[0]||d>genDateStrs[genDateStrs.length-1];   // 생성 범위 밖 날
  const _weOrHol=d=>{ const w=new Date(d+'T00:00:00').getDay(); return w===0||w===6||!!(data.holidays&&data.holidays[d]); };
  // 생성기 명단(vwPicked·cgPicked·xrPicked)엔 안 드는데 근무표 칸(_genVC)은 세는 복합 근무 칸 사람(11-29 r4) → [[id,'vw'|'cg'],...] — 날마다 인원 목표에서 미리 뺌(_ilWd 처럼)
  //  (주말 근무조 크기까지 빼 보니 주 4일·6일이 오히려 늘어 근무조는 그대로 둠)
  //  · 둘째 자리(8진2·뉴.오2)로만 세는 'X/데'(나중 손입력에 자리·데스크를 준 사람), · 내려 앉아 xr·PJ 명단으로 가는 사람(생성기는 손입력 칸 사람을 그 명단에 안 뽑고 끝의 다시 넣기가 다시 넣음)
  //  · 첫째 자리라도 명단과 바꿔 넣지 못하는 사람(XR·PJ 부서 = xr·PJ 명단에 더해짐, 공휴일·주말 뉴.오 = 명단 밖). 셈은 _genVC 그대로(PJ·SPORTS 셈은 건드리지 않음)
  //  예전엔 다시 생성하면 평일 VW 8·당일 23(상한 22)·토 CG 7/6 — 점검은 하한만 봐서 경고도 없었음. ps = 그날 보존 판(_genComboPut 뒤)
  const _cxOut=(ps,ds,pe)=>{ const cc=(ps&&ps.customCells)||{}, r=[]; if(typeof _comboOk!=='function') return r;
    const tWE=!isWeekdayForm(ds), hWE=_weOrHol(ds);
    const inPk=new Set([...(ps.vw?.workers||[]),...(ps.cg?.workers||[]),ps.vw?.desk,ps.cg?.desk8,ps.cg?.desk5,ps.morningDesk,ps.ilgeun].filter(Boolean));   // 손 명단·데스크는 생성기 명단으로, 일근은 _ilWd·_ilX 로 셈
    Object.keys(cc).forEach(id=>{ if(!_comboOk(cc[id]?.parts)||inPk.has(id)) return;
      const x={vw:{workers:[]},cg:{workers:[]},xr:[],project:[],customCells:cc,danjik:ps.danjik,danjik2:ps.danjik2,satMorning:ps.satMorning,morningDesk:ps.morningDesk}; let hit=false;
      ['weekday8jin2','weekend8jin2','newsOh2'].forEach(k=>{ if(ps[k]===id){ x[k]=id; hit=true; } });
      ['xr','project'].forEach(f=>{ if((ps[f]||[]).includes(id)){ x[f].push(id); hit=true; } });
      const dp=String(deptOn(staffById(id),ds)||'').toUpperCase();
      [['weekday8jin',!tWE],['weekend8jin',tWE],['newsOh',!hWE]].forEach(([k,sw])=>{ if(ps[k]===id&&!(sw&&(dp==='VW'||dp==='CG'))){ x[k]=id; hit=true; } });   // _swapIn 이 VW·CG 명단 사람과 바꾸는 첫째 자리는 이미 셈
      if(!hit) return;
      const v=_genVC(x,ds,pe); if(v.vw) r.push([id,'vw']); else if(v.cg) r.push([id,'cg']); });
    // (11-29 r4) 복합 근무 아닌 손 8진2·뉴.오2(교육 붓 등, 명단·데스크 밖)도 표는 자리로 셈 — 생성기는 그 사람을 명단에 안 뽑아(presetRoleIds) 목표에 빠졌음(평일 VW 8/7·일 CG 8/7·토 VW 5/4).
    //  토·일·공휴일에 남은 엑셀·손 뉴.오(명단과 안 바꿈)도 같음(일 CG 8/7)
    ['weekday8jin2','weekend8jin2','newsOh2',...(hWE?['newsOh']:[])].forEach(k=>{ const id=ps[k]; if(!id||inPk.has(id)||_comboOk(cc[id]?.parts)||r.some(([q])=>q===id)) return;
      const v=_genVC({vw:{workers:[]},cg:{workers:[]},xr:[],project:[],customCells:cc,danjik:ps.danjik,danjik2:ps.danjik2,satMorning:ps.satMorning,morningDesk:ps.morningDesk,[k]:id},ds,pe);
      if(v.vw) r.push([id,'vw']); else if(v.cg) r.push([id,'cg']); });
    return r; };
  // 범위가 주 중간에 끝나면 같은 주 뒷날(이미 있는 초안·배포본 근무)도 앞으로 정해진 근무로 셈 — 그 주 7일 방지
  { const _eN=genDateStrs[genDateStrs.length-1], _wkE=getWeekKey(_eN);
    for (let d=addDays(_eN,1), first=true; getWeekKey(d)===_wkE; d=addDays(d,1), first=false)
      _genDayUnits(_genSchedOn(targetSchedule,d), first?null:_genSchedOn(targetSchedule,addDays(d,-1))).forEach(id=>{ ((_commitWk[_wkE]=_commitWk[_wkE]||{})[id]=_commitWk[_wkE][id]||[]).push(d); });
  }
  function _futureN(staffId, wk){ const l=_commitWk[wk]?.[staffId]; if(!l) return 0; let n=0; for(const d of l) if(d>_curDS) n++; return n; }
  function _wkndCommitted(staffId, wk){ const l=_commitWk[wk]?.[staffId]; if(!l) return false; const sa=addDays(wk,5), su=addDays(wk,6); return l.some(d=>d>_curDS&&(d===sa||d===su)); }
  function getWC(staffId, wk) { return (weekCount[staffId]?.[wk]||0)+_futureN(staffId,wk); }
  function addWC(staffId, wk, amt=1) {
    if (!weekCount[staffId]) weekCount[staffId]={};
    weekCount[staffId][wk]=(weekCount[staffId][wk]||0)+amt;
  }
  const holidayWorkCount={};
  const danjikCount={};
  const lastWkndDj={};   // 사람별 마지막 주말(토·일) 당직 날 — 사람 근무표는 주말 당직을 2주 연속 거의 안 줌(2~6%)
  const wkndDanjik = {};   // 이번 생성 기간(+시작 전 2주) 주말(토·일) 당직 횟수 — 주말 당직이 한 사람에게 몰리지 않게
  [...vwPool,...cgPool,...projectPool,...sportsPool].forEach(p=>{holidayWorkCount[p.id]=0;danjikCount[p.id]=0;});

  // 조근 자동배정 관련
  const jogeunPool=getStaff('조근', startVal);
  const freelancerPool=data.staff.filter(s=>s.employmentType==='freelancer'&&s.active!==false);
  // 프리랜서 평일 목표 = 평일 수 - 평일 신휴가(연차+신휴가) 수
  [...vwPool,...cgPool].filter(p=>p.employmentType==='freelancer').forEach(p=>{
    const leaveCount=genDates.filter(dt=>{
      const ds=toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate());
      if(!isWeekdayForm(ds)) return false;
      return isOnLeave(p.id,ds);
    }).length;
    freelancerWeekdayTarget[p.id]=Math.max(0,weekdaysInMonth-leaveCount);
  });
  const ilgeunPool=data.staff.filter(s=>s.canIlgeun&&s.employmentType!=='freelancer'&&s.active!==false);
  const newsOhPool=freelancerPool.filter(s=>s.canNewsOh);
  const weekend8jinPool=freelancerPool.filter(s=>s.canWeekend8jin);
  const weekday8jinPool=data.staff.filter(s=>s.canWeekday8jin&&s.employmentType!=='freelancer'&&s.active!==false);
  const morningSubCount={};
  const jogeunSubCount={};   // #2: 평일 조근 대체 횟수 → 그달 뉴.오 덜 배정, 조근 대타끼리 공정 배분
  const satMorningCount={};   // 토요 조근 횟수(조근 대타와 따로 셈)
  const specialMonth={};      // 이번 생성 기간의 일근+토요 조근 횟수 — 사람처럼 한 사람 월 1회로 돌림
  const newsOhWeekDone={};    // wk -> Set<id> : 뉴.오 한 사람 주 1회
  // 조근 대타: 사람 근무표는 정해진 몇 명(경험자)만 맡음 → 직원 정보의 '조근 대타 가능' 표시자. 아무도 없으면 예전처럼 프리랜서 전체
  const jogeunSubFlagged=data.staff.filter(s=>s.canJogeunSub&&s.active!==false);
  const jogeunSubPool=jogeunSubFlagged.length?jogeunSubFlagged:freelancerPool;
  const ilgeunCount={};
  const newsOhCount={};
  const weekend8jinCount={};
  const weekday8jinCount={};
  const weekday8jinWeekDone={}; // wk -> Set<id> : 이번 주 이미 평일8진 배정된 사람
  freelancerPool.forEach(p=>{morningSubCount[p.id]=0;});
  freelancerPool.forEach(p=>{jogeunSubCount[p.id]=0;});
  ilgeunPool.forEach(p=>{ilgeunCount[p.id]=0;});
  newsOhPool.forEach(p=>{newsOhCount[p.id]=0;});
  weekend8jinPool.forEach(p=>{weekend8jinCount[p.id]=0;});
  weekday8jinPool.forEach(p=>{weekday8jinCount[p.id]=0;});
  const _gW8={}, _gNo={}, _gE8={};   // 이번 생성 기간 평일 8진·뉴.오·주말 8진 횟수 — 1순위(사람은 달마다 고르게, 지난달 부족분을 몰아 주지 않음)

  // 과거 2개월 실적으로 카운터 초기화 — 토조근·일근·당직이 골고루 배정되도록
  const lastDanjikDate = {}; // staffId -> 마지막 당직 날짜(dateStr)
  const genDanjikCount = {}; // 이번 생성 기간 내 당직 횟수 (당월 공정배분용)
  const prevMonthDanjik = {}; // #3: 전달(직전 달) 당직 횟수 → 이번달 소프트 후순위
  {
    const histDate = new Date(startVal+'T00:00:00');
    histDate.setMonth(histDate.getMonth() - 2);
    const histStart = toDateStr(histDate.getFullYear(), histDate.getMonth()+1, 1);
    // #3: 직전 달 범위 [prevMonthStart, startMonthStart) — 전달 당직 횟수 집계
    const _sMon=new Date(startVal+'T00:00:00');
    const _pMon=new Date(_sMon.getFullYear(), _sMon.getMonth()-1, 1);
    const prevMonthStart=toDateStr(_pMon.getFullYear(), _pMon.getMonth()+1, 1);
    const startMonthStart=toDateStr(_sMon.getFullYear(), _sMon.getMonth()+1, 1);
    // 과거 데이터를 날짜 오름차순으로 처리해야 lastDanjikDate가 최신값으로 기록됨
    const _hs=Object.assign({},data.schedule||{});
    for(let d=histStart; d<startVal; d=addDays(d,1)){ const e=_genSchedOn(targetSchedule,d); if(e) _hs[d]=e; }   // 초안에만 있는 앞 블록 당직도 이력으로
    const histEntries = Object.entries(_hs)
      .filter(([d]) => d >= histStart && d < startVal)
      .sort(([a],[b]) => a.localeCompare(b));
    histEntries.forEach(([d, entry]) => {
      if (entry.danjik) {
        danjikCount[entry.danjik]     = (danjikCount[entry.danjik]||0) + 1;
        lastDanjikDate[entry.danjik]  = d;
        { const _w=new Date(d+'T00:00:00').getDay(); if(_w===0||_w===6){ lastWkndDj[entry.danjik]=d; if(d>=addDays(startVal,-14)) wkndDanjik[entry.danjik]=(wkndDanjik[entry.danjik]||0)+1; } }   // 주말 당직 2주 연속 막기(달 경계 포함), 최근 2주 주말 당직은 주말 당직 횟수에 넣어 2주 뒤 반복도 줄임
      }
      if (entry.danjik && d>=prevMonthStart && d<startMonthStart) prevMonthDanjik[entry.danjik]=(prevMonthDanjik[entry.danjik]||0)+1;
      if (entry.satMorning)  morningSubCount[entry.satMorning]   = (morningSubCount[entry.satMorning]||0) + 1;
      if (entry.satMorning)  satMorningCount[entry.satMorning]   = (satMorningCount[entry.satMorning]||0) + 1;
      Object.values(entry.jogeunSubs||{}).forEach(id=>{ if(id) jogeunSubCount[id]=(jogeunSubCount[id]||0)+1; });
      if (entry.ilgeun)      ilgeunCount[entry.ilgeun]           = (ilgeunCount[entry.ilgeun]||0) + 1;
      if (entry.newsOh)      newsOhCount[entry.newsOh]           = (newsOhCount[entry.newsOh]||0) + 1;
      if (entry.weekend8jin) weekend8jinCount[entry.weekend8jin] = (weekend8jinCount[entry.weekend8jin]||0) + 1;
      if (entry.weekday8jin) weekday8jinCount[entry.weekday8jin] = (weekday8jinCount[entry.weekday8jin]||0) + 1;
    });
  }

  // 배열을 한 번 랜덤 셔플한 뒤 카운트 오름차순 정렬 (같은 카운트 내 순서 랜덤화)
  function shuffleSort(arr, countFn) {
    const a = [...arr];
    for (let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
    return a.sort((x,y)=>countFn(x)-countFn(y));
  }

  // 주말 중복 방지: 토요일 근무자는 일요일 제외, 일요일 근무자는 토요일 제외
  const weekendWorked = {}; // weekKey -> Set<staffId>
  // 주말근무 후 다음주 대휴
  const restDays = {}; // dateStr -> Set<staffId>
  // 토요일 당직 중복 방지: 이미 토요일 당직을 한 사람은 다시 배정 안 함
  const satDanjikDone = new Set();
  // 주말 당직 예약: 그 주 다른 주말 역할(데스크·일근·토조·XR·다른 당직 예약) 아닌 사람, 그날·다음날(퇴근) 휴가 아님, 수습은 주말·공휴일 근무 안 됨, 간격 7일·월 상한
  // byWC: 주 중간에 다시 예약할 때는 그 주에 덜 일한 사람 먼저(평일을 쉬어야 주말에 설 수 있음)
  // 당직날 다음날(퇴근)·다다음날(비번)에 이미 정해진 근무가 있는 사람: 범위 밖은 지금 근무표, 범위 안은 보존된 칸·앞 단계 역할
  function _busyAfter(day){ const b=new Set(); [1,2].forEach(k=>{ const d=addDays(day,k); const e=_outR(d)?_genSchedOn(targetSchedule,d):_prevSnap[d]; if(e) _genDayUnits(e,null,false).forEach(id=>b.add(id)); }); return b; }
  function _planDuty(P, day, excludeIds, byWC){
    const taken=[P.vw,P.vw2,P.cg,P.cg2,P.ilgeun,P.sat,P.dj,P.dj2,...(P.xr||[]),...(excludeIds||[])].filter(Boolean), nx=addDays(day,1), wkD=getWeekKey(day), busy=_busyAfter(day);
    const ok=p=>p.canDanjik&&!busy.has(p.id)&&p.morningDeskPriority!==1&&!taken.includes(p.id)&&!isOnLeave(p.id,day)&&!isOnLeave(p.id,nx)
      &&isContractActive(p,day)&&!isDispatched(p,day)&&!isProbation(p,day)&&!(_weOrHol(nx)&&isProbation(p,nx))&&(genDanjikCount[p.id]||0)<MAX_DANJIK_MONTH
      &&(!lastDanjikDate[p.id]||(new Date(day+'T00:00:00').getTime()-new Date(lastDanjikDate[p.id]+'T00:00:00').getTime())/86400000>=MIN_DANJIK_GAP)
      &&!(new Date(day+'T00:00:00').getDay()===6&&satDanjikDone.has(p.id))
      &&!(_weOrHol(day)&&lastWkndDj[p.id]&&getWeekKey(lastWkndDj[p.id])>=addDays(wkD,-7));   // 지난주 주말 당직자는 이번 주말 당직 안 함
    const key=p=>(byWC?getWC(p.id,wkD)*2000:0)+(lastDanjikDate[p.id]===addDays(day,-7)?3000:0)+(genDanjikCount[p.id]||0)*1000+(wkndDanjik[p.id]||0)*600+(prevMonthDanjik[p.id]||0)*80+(_genDesk(p)?40:0)+(danjikCount[p.id]||0);
    return shuffleSort([...vwPool,...cgPool].filter(ok),key)[0]?.id||null;
  }
  // 주말 CG 데스크 배정 횟수 (2순위/3순위 공정 배분)
  const weekendDeskCount = {};
  // XR 주말 근무 횟수 (전원 공정 로테이션용)
  const xrWeekendCount = {};
  // 주별 주말 데스크 담당 예약 (VW/CG 각 1명, XR 로테이션 일부 — 평일 1일 휴식 후 주말 투입)
  const weekendDeskPlan = {}; // wk -> {vw:id|null, cg:id|null, xr:[id...]}
  const MIN_DANJIK_GAP = 7; // 당직 최소 간격: 1주일
  const MAX_DANJIK_MONTH = Math.max(3, Math.ceil(genDates.length / Math.max(1,[...vwPool,...cgPool].filter(p=>p.canDanjik).length)));
  // 연속 근무일 추적 (6일 연속 방지)
  const consecutiveDays = {}; // id → 현재 연속 근무일수
  const lastWorkDate = {};    // id → 마지막 근무 날짜
  // 연속 6일 차단: 전날 실제 근무했고 연속 5일 이상일 때만 (쉬면 자동 해제)
  function consecBlocked(id, prevDS){ return lastWorkDate[id]===prevDS && (consecutiveDays[id]||0)>=5; }
  // 주말 예약자: 실제 주말 근무는 1일(weekendBlock으로 토/일 중복 차단)
  // → 평일 4일 허용, WC≥4 시 차단 (대휴 1일 확보). 신휴가 있는 주는 자동으로 대휴 없이 소화됨
  function reservedForWeekend(id, wk){
    const plan=weekendDeskPlan[wk]; if(!plan) return false;
    if(plan.resvIds&&!plan.resvIds.has(id)) return false;   // 생성 범위 밖 주말 역할은 평일에 안 쉬게
    if(plan.restOn&&plan.restOn[id]&&plan.restOn[id].has(_curDS)) return true;   // 주 초에 정해 둔 평일 쉬는 날
    if(_wkndCommitted(id,wk)) return false;   // 주말 몫이 앞 단계에서 이미 정해짐 → getWC가 그 몫까지 셈
    // 토요 당직 예약자: 토 당직+일 퇴근 = 주말 이틀 → 평일 3일까지(사람 근무표도 당직 주는 낮근무 3일+당직+퇴근)
    if(plan.dj===id) return getWC(id,wk)>=3;
    if(plan.djFri===id) return _curDS<addDays(wk,4) && getWC(id,wk)>=3;   // 금요 당직 예약자: 월~목 낮근무 3일까지
    // 예비 일근자(ilgeun2)는 평일에 미리 쉬게 하지 않음 — 대부분 안 쓰여 그냥 주 4일이 됐음(일근은 6일째 허용·근무자에서 돌림으로 채워짐)
    const inPlan=plan.vw===id||plan.vw2===id||plan.cg===id||plan.cg2===id||plan.ilgeun===id||plan.sat===id||plan.dj2===id||(plan.xr&&plan.xr.includes(id))||!!(plan.crew&&plan.crew.has(id));   // 토·일 근무조도
    return inPlan && getWC(id,wk)>=4;
  }

  // 데스크 순위 선택: 1번 우선, 휴가/비번이면 2→3→4→5번 순서대로
  function findDeskByPriority(pool, dateStr, blockedIds) {
    for (const pri of [1,2,3,4,5]) {
      const cand=pool.find(p=>_genDesk(p)===pri&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id));
      if (cand) return cand;
    }
    return null;
  }

  const sortPool=(pool,date,wk,skipIds,isHoliOrWE,tmplWE)=>{
   if(tmplWE===undefined) tmplWE=isHoliOrWE;
   const prevDS=addDays(date,-1);
   return [...pool].filter(p=>{
    if (skipIds&&skipIds.includes(p.id)) return false;
    if (isOnLeave(p.id,date)) return false;
    if (!isContractActive(p,date)) return false;
    if (isDispatched(p,date)) return false;
    if (isHoliOrWE && isProbation(p,date)) return false; // 수습기간: 주말/휴일 근무 배제
    if (getWC(p.id,wk)>=5) return false; // 주5일 상한 (전원 동일)
    if (consecBlocked(p.id,prevDS)) return false; // 연속 6일 방지
    if (!tmplWE && reservedForWeekend(p.id,wk)) return false; // 주말 데스크 예약자 평일 휴식
    if (p.employmentType==='freelancer'&&!tmplWE&&(weekdayCount[p.id]||0)>=(freelancerWeekdayTarget[p.id]??weekdaysInMonth)) return false;
    return true;
  }).sort((a,b)=>{
    if (isHoliOrWE) {
      const hdiff=(holidayWorkCount[a.id]||0)-(holidayWorkCount[b.id]||0);
      if (hdiff!==0) return hdiff;
    }
    if (!tmplWE) {
      // 목표 대비 달성률로 정렬 → 프리랜서·직원 자연스럽게 혼합
      const tA=a.employmentType==='freelancer'?(freelancerWeekdayTarget[a.id]||weekdaysInMonth):weekdaysInMonth;
      const tB=b.employmentType==='freelancer'?(freelancerWeekdayTarget[b.id]||weekdaysInMonth):weekdaysInMonth;
      const rA=(weekdayCount[a.id]||0)/tA;
      const rB=(weekdayCount[b.id]||0)/tB;
      if (Math.abs(rA-rB)>0.001) return rA-rB;
    }
    const diff=workDays[a.id]-workDays[b.id];
    return diff;
  });
  };

  // ===== 특수근무 제외쌍(만나면 안 되는 사람): 실제 근무 시간대 겹침 기반 소프트 제약 =====
  // 근무를 절대분 구간으로 보고, '만나면 안 되는' 상대와 시간이 겹치면 후보에서 제외.
  // 당직 21:00~익10:00 / 조근·토요조근 04:00~13:00 / 일근 10:00~21:00 / 일반(주말포함) 12:00~21:00.
  const _avoidOn = _specialAvoidList().length>0;
  const _avoidIv = {};
  const _SIVOFF = { danjik:[1260,2040], jogeun:[240,780], ilgeun:[600,1260], work:[720,1260] };
  const _dayMin = ds => Math.round(new Date(ds+'T00:00:00').getTime()/60000);
  const _ivOf = (kind, ds) => { const b=_dayMin(ds), off=_SIVOFF[kind]||_SIVOFF.work; return [b+off[0], b+off[1]]; };
  const _addIv = (id, kind, ds) => { if(!_avoidOn||!id) return; (_avoidIv[id]=_avoidIv[id]||[]).push(_ivOf(kind,ds)); };
  const _meets = (id, kind, ds) => {
    if(!_avoidOn||!id) return false;
    const iv=_ivOf(kind,ds);
    for(const pr of _specialAvoidList()){
      const partner = pr[0]===id ? pr[1] : (pr[1]===id ? pr[0] : null);
      if(!partner) continue;
      const list=_avoidIv[partner]; if(!list) continue;
      for(const q of list){ if(iv[0]<q[1] && q[0]<iv[1]) return true; }
    }
    return false;
  };
  if(_avoidOn){
    // 조근 부서 평일 기본근무(고정) 미리 등록 → 당직↔조근 겹침을 순서 무관하게 판정
    for(const ds of genDateStrs){
      const dw=new Date(ds+'T00:00:00').getDay();
      if(isWeekdayForm(ds)){
        jogeunPool.forEach(jp=>{ if(!isOnLeave(jp.id,ds)) _addIv(jp.id,'jogeun',ds); });
      }
    }
    // 범위 마지막날 다음날(경계)의 조근 기본근무 등록 → 마지막날 당직이 다음 블록 첫날 조근과 겹침 판정(4주 이음새)
    const _post=addDays(genDateStrs[genDateStrs.length-1],1);
    { if(isWeekdayForm(_post)) jogeunPool.forEach(jp=>{ if(!isOnLeave(jp.id,_post)) _addIv(jp.id,"jogeun",_post); }); }
    // 범위 첫날 전날(경계)의 배포된 당직도 등록 → 첫날 아침 조근 겹침 반영
    const _pre=addDays(genDateStrs[0],-1);
    const _preDj=(data.draft&&data.draft.schedule&&data.draft.schedule[_pre]&&data.draft.schedule[_pre].danjik)||(data.schedule[_pre]&&data.schedule[_pre].danjik)||null;
    if(_preDj) _addIv(_preDj,'danjik',_pre);
  }
  // 범위가 주 중간에 시작하면, 같은 주 앞날(초안·배포본)의 근무도 주 근무일·연속 근무에 넣음(경계 주 7일 방지)
  {
    const _s0=genDateStrs[0], _wk0=getWeekKey(_s0), _src=d=>_genSchedOn(targetSchedule,d);
    for(let d=_wk0; d<_s0; d=addDays(d,1)) _genDayUnits(_src(d),_src(addDays(d,-1))).forEach(id=>addWC(id,_wk0));
    // 연속 근무: 시작 전날부터 거꾸로 이어진 근무일(퇴근 날은 생성 규칙처럼 연속에 안 셈)
    const _ws=[]; for(let k=1;k<=6;k++) _ws.push(_genDayUnits(_src(addDays(_s0,-k)),null));
    _ws[0].forEach(id=>{ let n=0; while(n<_ws.length&&_ws[n].has(id)) n++; consecutiveDays[id]=n; lastWorkDate[id]=addDays(_s0,-1); });
    // 일요일에 시작하면 같은 주 토요일(범위 밖) 근무자는 일요일에 안 뽑음(토·일 하루만). 금요 당직자의 토요 퇴근은 빼고 셈
    { const _sat0=addDays(_wk0,5); if(_sat0<_s0){ const ww=(weekendWorked[_wk0]=weekendWorked[_wk0]||new Set()); _genDayUnits(_src(_sat0),null).forEach(id=>ww.add(id)); } }
  }
  // 평일 8진·뉴.오 주 1회: 같은 주 범위 밖 날(앞·뒤)과 보존된 칸(손입력·복합 근무 뉴.오/X 등)의 8진·뉴.오도 그 주 배정으로 셈(11-29: 뉴.오도 — 예전엔 안 세서 같은 주 또 받음)
  { const _cb=(e,id,r)=>{ const c=id&&e.customCells?.[id]; return !!c&&typeof _comboOk==='function'&&_comboOk(c.parts)&&c.parts[0]===r; };   // 2번째 자리로 간 '8진/X'·'뉴.오/X'도 그날 8진·뉴.오
    const _add8=(d,e)=>{ if(!e) return; const k=getWeekKey(d);
      [e.weekday8jin,_cb(e,e.weekday8jin2,'8jin')&&e.weekday8jin2].forEach(id=>{ if(id) (weekday8jinWeekDone[k]=weekday8jinWeekDone[k]||new Set()).add(id); });
      [e.newsOh,_cb(e,e.newsOh2,'newsoh')&&e.newsOh2].forEach(id=>{ if(id) (newsOhWeekDone[k]=newsOhWeekDone[k]||new Set()).add(id); }); };
    const _s0=genDateStrs[0], _eN=genDateStrs[genDateStrs.length-1];
    for(let d=getWeekKey(_s0); d<_s0; d=addDays(d,1)) _add8(d,_genSchedOn(targetSchedule,d));
    for(let d=addDays(_eN,1); getWeekKey(d)===getWeekKey(_eN); d=addDays(d,1)) _add8(d,_genSchedOn(targetSchedule,d));
    genDateStrs.forEach(d=>_add8(d,_prevSnap[d]));
  }
  for (const date of genDates) {
    const dow=date.getDay();
    const isWeekend=dow===0||dow===6;
    const dateStr=toDateStr(date.getFullYear(),date.getMonth()+1,date.getDate());
    const isHoliday=!!(data.holidays&&data.holidays[dateStr]);
    const isHoliOrWE=isWeekend||isHoliday;   // 휴일 근무 공정성·수습 배제 기준
    const wdForm=isWeekdayForm(dateStr);       // 평일 틀(평일 인원·데스크 3개·조근·평일 8진) — 8뉴스 평일 편성(50분) 공휴일 포함
    const tmplWE=!wdForm;                      // 주말 틀 — 토·일, 설·추석처럼 주말 편성인 공휴일
    const wk=getWeekKey(dateStr);
    _curDS=dateStr;
    const prevDateStr=addDays(dateStr,-1);
    const countedSet=new Set();
    const countWork=(id)=>{
      if(!id||countedSet.has(id)) return; countedSet.add(id);
      workDays[id]=(workDays[id]||0)+1;
      addWC(id,wk);
      monthCount[id]=(monthCount[id]||0)+1;
      if (!tmplWE) weekdayCount[id]=(weekdayCount[id]||0)+1;
      if (isHoliOrWE) holidayWorkCount[id]=(holidayWorkCount[id]||0)+1;
      // 연속 근무일 업데이트
      consecutiveDays[id]=lastWorkDate[id]===prevDateStr?(consecutiveDays[id]||0)+1:1;
      lastWorkDate[id]=dateStr;
    };
    const _cap=(id,n=1)=>getWC(id,wk)+n<=6;   // 주 7일 금지(하드): 이 배정 뒤에도 그 주 근무가 6일을 넘지 않을 때만 — 모든 '최후 수단'에도 적용
    const _rsv=id=>!tmplWE&&reservedForWeekend(id,wk);   // 주말 예약자 평일 휴식
    const _okAvail=p=>!!p&&p.active!==false&&isContractActive(p,dateStr)&&!isDispatched(p,dateStr);   // 계약 기간 안·파견 아님
    // 손입력 칸(출장·Jr.캠프·교육 같은 외부 일정, 회색 '특별 작업', N, VW2 등)이 있는 사람은 그날 어떤 근무에도 뽑지 않음
    const customIds=Object.keys(_prevSnap[dateStr]?.customCells||{});
    // 이번 주 주말 데스크 담당 예약 (데스크 순위자 중 가장 적게 맡은 사람, 공정 로테이션)
    if(!weekendDeskPlan[wk]){
      // 1순위(평일 데스크 담당)는 주말 데스크를 덜 맡게 1.5배로 셈 — 예전엔 동률이면 1순위가 먼저라 김원일이 주말 데스크 60%(사람 40%)
      const _wdk=(p,top)=>(weekendDeskCount[p.id]||0)*(top?1.5:1)+(top?0.5:0);
      const vwCand=vwPool.filter(p=>_genDesk(p)>=1&&_genDesk(p)<=5)
        .sort((a,b)=>(_wdk(a,_genDesk(a)===1)-_wdk(b,_genDesk(b)===1))||((_genDesk(a)||9)-(_genDesk(b)||9)));
      // CG 주말 데스크: 2~5순위 + 오전데 1순위(정회윤 — 사람 근무표 주말 데스크 13번). 예전엔 2·3순위 3명이 매주 데스크만 서서 주말 당직을 못 섬
      const cgCand=cgPool.filter(p=>(_genDesk(p)>=2&&_genDesk(p)<=5)||p.morningDeskPriority===1)
        .sort((a,b)=>(_wdk(a,a.morningDeskPriority===1)-_wdk(b,b.morningDeskPriority===1))||((_genDesk(a)||9)-(_genDesk(b)||9)));
      // XR 전원 로테이션: 주말 근무 적은 순으로 이번 주 담당(절반, 최소1) 예약 — 평일 1일 쉬고 주말 투입
      // 지난 일요일에 일한 XR(일근 포함)을 이번 주 주말 담당으로 먼저 — 일요 근무 다음 주는 '연속 6일 금지'로 금요일을 쉬게 되는데,
      // 그 주 주말 근무가 없으면 주 4일로 끝났음(일요일 → 다음 주 월~목 → 금 쉼 → 주말 근무로 5일)
      const _satX = dow===0 ? addDays(dateStr,-1) : addDays(dateStr,6-dow);
      const _prevSunU = _genDayUnits(_genSchedOn(targetSchedule, addDays(_satX,-6)), null);
      const xrSorted=[...xrPool].sort((a,b)=>((_prevSunU.has(b.id)?1:0)-(_prevSunU.has(a.id)?1:0))||((xrWeekendCount[a.id]||0)-(xrWeekendCount[b.id]||0))||((workDays[a.id]||0)-(workDays[b.id]||0)));
      const xrReserveN=xrPool.length?Math.max(1,Math.floor(xrPool.length/2)):0;
      // 일근(일요일) 담당 예약: 일근 적게 한 사람 우선 — 평일 1일 쉬고 일요일 일근 투입
      const _sun0=addDays(dateStr,(7-dow)%7), _sun0Cells=(_prevSnap[_sun0]||(_outR(_sun0)?_genSchedOn(targetSchedule,_sun0):null)||{}).customCells||{};
      const ilgeunCandPlan=[...ilgeunPool].filter(p=>!isOnLeave(p.id,_sun0)&&!_sun0Cells[p.id]&&isContractActive(p,_sun0)).sort((a,b)=>((specialMonth[a.id]||0)-(specialMonth[b.id]||0))||((ilgeunCount[a.id]||0)-(ilgeunCount[b.id]||0))||((workDays[a.id]||0)-(workDays[b.id]||0)));   // 일근+토조 월 1회 먼저, 그 주 일요일 휴가자 제외
      // 토요 데스크(vw·cg)는 그 주 토요일 휴가자 말고, 일요 데스크(vw2·cg2)는 일요일 휴가자 말고
      const _satD = dow===0 ? addDays(dateStr,-1) : addDays(dateStr,6-dow), _sunD = dow===0 ? dateStr : addDays(dateStr,7-dow);
      const _pair = c => { const a=c.find(p=>!isOnLeave(p.id,_satD)&&isContractActive(p,_satD))||null; const b=c.find(p=>p!==a&&!isOnLeave(p.id,_sunD)&&isContractActive(p,_sunD))||null;
        if(a&&b&&!isOnLeave(a.id,_sunD)&&isContractActive(a,_sunD)&&!isOnLeave(b.id,_satD)&&isContractActive(b,_satD)&&Math.random()<0.5) return [b,a];   // 토·일 고정 안 되게
        return [a,b]; };
      const [_vwA,_vwB]=_pair(vwCand), [_cgA,_cgB]=_pair(cgCand);
      const _ss=_prevSnap[_satD]||(_outR(_satD)?_genSchedOn(targetSchedule,_satD):null)||{}, _su=_prevSnap[_sunD]||(_outR(_sunD)?_genSchedOn(targetSchedule,_sunD):null)||{};   // 앞 단계·이전 초안에서 이미 정한 토·일 데스크·일요 일근
      // 일근 예약은 주말 데스크 예약자 말고(같은 사람이면 일근 보류에 막혀 그 주말 데스크가 빔)
      const _dsk=[_ss.vw?.desk||_vwA?.id, _su.vw?.desk||_vwB?.id, _ss.cg?.desk8||_cgA?.id, _su.cg?.desk8||_cgB?.id].filter(Boolean);
      const _ilPick=_su.ilgeun||ilgeunCandPlan.find(p=>!_dsk.includes(p.id))?.id||ilgeunCandPlan[0]?.id||null;
      // (11-29 r4) 토·일 손·엑셀·앞 판 xr 명단(이제 그대로 남김) 사람은 그 주 주말 XR 몫 — 먼저 넣고 모자란 만큼만 예약(예전 몫 수 그대로). 따로 더 뽑으면 그날 XR 이 늘어 CG 목표를 넘었음
      const _xrMan=[...new Set([...(_ss.xr||[]).filter(id=>!_ss.customCells?.[id]),...(_su.xr||[]).filter(id=>!_su.customCells?.[id])])].filter(id=>xrPool.some(p=>p.id===id));
      weekendDeskPlan[wk]={
        vw:_ss.vw?.desk||_vwA?.id||null, vw2:_su.vw?.desk||_vwB?.id||null,
        cg:_ss.cg?.desk8||_cgA?.id||null, cg2:_su.cg?.desk8||_cgB?.id||null,
        xr:[...new Set([..._xrMan,...xrSorted.map(p=>p.id)])].slice(0,Math.max(xrReserveN,_xrMan.length)),   // 손·엑셀·앞 판 토·일 xr 명단 사람 먼저(11-29 r4)
        ilgeun:_ilPick, ilgeun2:ilgeunCandPlan.find(p=>p.id!==_ilPick&&!_dsk.includes(p.id))?.id||ilgeunCandPlan.find(p=>p.id!==_ilPick)?.id||null
      };
      // 토요 조근 담당도 주 초에 예약 → 평일 하루 쉬게(reservedForWeekend) 해서 토요일에 주 5일이 남게. 일근 예약·토요 데스크·토요일 휴가자 제외
      { const _P=weekendDeskPlan[wk];
        const _sc=data.staff.filter(p=>p.canSatMorning&&p.active!==false&&!isOnLeave(p.id,_satD)&&![_P.ilgeun,_P.ilgeun2,_P.vw,_P.cg].includes(p.id)&&!isProbation(p,_satD)&&isContractActive(p,_satD))
          .sort((a,b)=>((specialMonth[a.id]||0)-(specialMonth[b.id]||0))||((satMorningCount[a.id]||0)-(satMorningCount[b.id]||0))||((workDays[a.id]||0)-(workDays[b.id]||0)));
        _P.sat=_ss.satMorning||_sc[0]?.id||null; }
      // 토·일 당직도 주 초에 예약 → 토요 당직은 평일 이틀, 일요 당직은 평일 하루 쉬게(reservedForWeekend)
      //  (예전엔 토요일에 그날 당직을 고르다 보니 평일 5일 다 일한 사람밖에 없어 '평일 5일+토 당직+일 퇴근' = 주 7일이 생김)
      { const _P=weekendDeskPlan[wk];
        _P.dj=_ss.danjik||_planDuty(_P,_satD);
        _P.dj2=_su.danjik||_planDuty(_P,_sunD);
        // 금요 당직도 주 초에 예약(사람 근무표: 당직 주 = 낮근무 3일+당직+퇴근) — 토·일 근무조는 목~일 당직을 못 서서 금요일 후보가 1~4명뿐이라,
        //  예전엔 주말 당직 예약자가 금요 당직으로 빨려가고 그 자리를 주말 근무조에서 다시 뽑아 근무조 자리가 비었음. 금요 당직자는 주말 근무조에서 빼고 월~목에 하루 쉼
        { const _fD=addDays(wk,4); _P.djFri=(!_outR(_fD)&&isWeekdayForm(_fD))?((_prevSnap[_fD]?.danjik)||_planDuty(_P,_fD)):null; }
      }
      // 토·일 일반 근무조도 주 초에 정함(사람 근무표처럼 주말 우선) → 평일 하루 쉬게(reservedForWeekend), 일요일 조는 토요일 근무에서 뺌
      //  예전엔 토요일이 평일에 쉰 사람을 먼저 데려가 일요일 VW·CG가 늘 모자랐음. 인원 = 목표 - 데스크 1. 평일은 근무조를 빼고 채워 휴가 많은 주엔 19~20명까지 내려감
      { const _P=weekendDeskPlan[wk];
        const _hold=new Set([_P.vw,_P.vw2,_P.cg,_P.cg2,_P.ilgeun,_P.sat,_P.dj,_P.dj2,_P.djFri,...(_P.xr||[])].filter(Boolean));
        const _cells=d=>(_prevSnap[d]||(_outR(d)?_genSchedOn(targetSchedule,d):null)||{}).customCells||{};
        const _sn=x=>_prevSnap[x]||(_outR(x)?_genSchedOn(targetSchedule,x):null)||{};
        const _crew=(day,pool,n,extra,preset)=>{
          n=Math.max(0,n);
          const pre=(preset||[]).filter(id=>!_hold.has(id)&&!extra.has(id)); if(pre.length>=n) return pre.slice(0,n);   // 앞 단계·이전 초안에서 이미 정한 근무자(모자라면 아래에서 채움 — 단계별 '나머지'에서 주말 8진 1명만 남던 것)
          const c=_cells(day);
          // 앞 단계에서 정한 당직의 그날·퇴근·비번인 사람, 일요일 조라면 토요일에 이미 역할이 있는 사람은 뺌(정해 놓고 못 쓰던 자리)
          const _dj=new Set([0,1,2].map(k=>_sn(addDays(day,-k)).danjik).filter(Boolean));
          const _satU=day===_sunD?_genDayUnits(_sn(_satD),null):new Set();
          const ok=p=>!_hold.has(p.id)&&!extra.has(p.id)&&!pre.includes(p.id)&&!c[p.id]&&!_dj.has(p.id)&&!_satU.has(p.id)&&!isOnLeave(p.id,day)&&isContractActive(p,day)&&!isDispatched(p,day)&&!isProbation(p,day)&&p.active!==false&&!p.morningDeskPriority&&_genDesk(p)!==1;
          return [...pre, ...shuffleSort(pool.filter(ok),p=>(holidayWorkCount[p.id]||0)*100+(workDays[p.id]||0)).slice(0,n-pre.length).map(p=>p.id)];   // 주말 근무 적은 사람부터
        };
        const _tg=(d,k,def)=>((s.specialDays||{})[d]||{})[k] ?? def;
        const _vwP=getStaff('VW',_satD), _cgP=getStaff('CG',_satD);
        const _wkd=w=>(w||[]).filter(id=>id!==_ss.vw?.desk&&id!==_ss.cg?.desk8&&id!==_su.vw?.desk&&id!==_su.cg?.desk8);
        const _inSat=!_outR(_satD), _inSun=!_outR(_sunD);   // 생성 범위 밖 주말은 근무조를 정하지 않음(평일만 생성할 때 평일에 괜히 쉬던 것)
        // 인원 = 근무표 칸 셈(엑셀과 같음) - 데스크 1 - 그날 XR(CG 쪽) - 일요 일근(자기 부서 쪽). XR 예약은 주마다 토/일 번갈아(아래 XR 배정과 같은 규칙)
        const _xrN=(_P.xr||[]).length, _wI=Math.floor((Math.round(new Date(_satD+'T00:00:00').getTime()/864e5)+3)/7), _xrSat=(_wI%2===0)?Math.ceil(_xrN/2):Math.floor(_xrN/2);
        const _ilV=!!_P.ilgeun&&String(deptOn(staffById(_P.ilgeun),_sunD)||'').toUpperCase()==='VW', _ilC=!!_P.ilgeun&&!_ilV;
        _P.crewSunVW=_inSun?_crew(_sunD,_vwP,_tg(_sunD,'vw',s.sunVW||s.weekendVW||4)-1-(_ilV?1:0),new Set(),_wkd(_su.vw?.workers)):[];
        _P.crewSunCG=_inSun?_crew(_sunD,_cgP,_tg(_sunD,'cg',s.sunCG||7)-1-(_xrN-_xrSat)-(_ilC?1:0),new Set(_P.crewSunVW),_wkd(_su.cg?.workers)):[];
        const _sunSet=new Set([..._P.crewSunVW,..._P.crewSunCG]);
        _P.crewSatVW=_inSat?_crew(_satD,_vwP,_tg(_satD,'vw',s.satVW||s.weekendVW||4)-1,_sunSet,_wkd(_ss.vw?.workers)):[];
        _P.crewSatCG=_inSat?_crew(_satD,_cgP,_tg(_satD,'cg',s.satCG||6)-1-_xrSat,new Set([..._sunSet,..._P.crewSatVW]),_wkd(_ss.cg?.workers)):[];
        _P.crew=new Set([..._P.crewSatVW,..._P.crewSatCG,..._P.crewSunVW,..._P.crewSunCG]);
      }
      // 주말 예약자(데스크·일근·토조·당직·XR·근무조)의 평일 쉬는 날을 주 초에 미리 정해 월~금에 고르게 나눔
      //  (예전엔 모두 '평일 4일 차면 쉼'이라 금요일에 몰려 금요일만 크게 모자랐음). 토요 당직은 이틀, 나머지는 하루. 그 주 휴가·손입력 칸 날은 이미 쉬는 날로 셈
      { const _P=weekendDeskPlan[wk], _e=genDateStrs[genDateStrs.length-1];
        const wkd=[0,1,2,3,4].map(i=>addDays(wk,i)).filter(d=>d>=dateStr&&d<=_e&&isWeekdayForm(d));
        const _gOf=id=>String(deptOn(staffById(id),wk)||'').toUpperCase()==='VW'?'V':'C', _offN=(pl,d)=>pl.filter(p=>isOnLeave(p.id,d)||!!_prevSnap[d]?.customCells?.[p.id]).length;
        const load={V:{},C:{}}; wkd.forEach(d=>{ load.V[d]=_offN(vwPool,d); load.C[d]=_offN([...cgPool,...xrPool],d); });   // 휴가·손입력으로 이미 빠진 사람이 많은 날은 덜 쉬게(부서별)
        const _s0=genDateStrs[0], _s1=genDateStrs[genDateStrs.length-1];
        const offOn=(id,d)=>isOnLeave(id,d)||!!(_prevSnap[d]?.customCells?.[id])||(addDays(d,-2)<dateStr&&(_genSchedOn(targetSchedule,addDays(d,-2))||{}).danjik===id)   // 지난 주말 당직 뒤 비번||(!isWeekdayForm(d)&&(_P.crew?.has(id)||(_P.xr||[]).includes(id)))   // 설·추석 같은 주말 틀 평일은 일반 근무조·XR엔 대부분 쉬는 날(데스크·당직·일근·토조 예약자는 그날도 일할 수 있어 빼고)
          ||((d<_s0||d>_s1)&&!_genDayUnits(_genSchedOn(targetSchedule,d),_genSchedOn(targetSchedule,addDays(d,-1))).has(id));   // 범위 밖 같은 주에 이미 안 일한 날
        const _iS=!_outR(_satD), _iU=!_outR(_sunD);
        const ids=[...new Set([...(_iS?[_P.dj,_P.vw,_P.cg,_P.sat]:[]),...(_iU?[_P.vw2,_P.cg2,_P.ilgeun,_P.dj2]:[]),...((_iS||_iU)?(_P.xr||[]):[]),...(_P.crew||[]),_P.djFri].filter(Boolean))];
        _P.resvIds=new Set(ids);   // 평일에 쉬게 할 주말 예약자(범위 밖 주말 역할은 빼고)
        _P.restOn={};
        // 평일 데스크 1·2순위 짝(VW데, CG 8데스): 한쪽이 쉬는 날 다른 쪽도 쉬면 3순위로 내려감 → 짝이 휴가·손입력·쉬는 날인 평일은 피함
        const _dpPair=id=>{ const p=staffById(id); if(!p||!(_genDesk(p)>=1&&_genDesk(p)<=2)) return null; const pl=vwPool.includes(p)?vwPool:(cgPool.includes(p)?cgPool:null); return pl?pl.find(x=>_genDesk(x)===(_genDesk(p)===1?2:1)):null; };
        const _pairBad=(id,d)=>{ const q=_dpPair(id); return !!q&&(isOnLeave(q.id,d)||!!_prevSnap[d]?.customCells?.[q.id]||!!_P.restOn[q.id]?.has(d)); };
        for(const id of ids){
          const need=(id===_P.dj?2:1)-[0,1,2,3,4].map(i=>addDays(wk,i)).filter(d=>offOn(id,d)).length;
          if(need<=0||!wkd.length) continue;
          const picks=shuffleSort(wkd.filter(d=>!(id===_P.djFri&&d>=addDays(wk,4))&&!offOn(id,d)&&!_genDayUnits(_prevSnap[d],_prevSnap[addDays(d,-1)]).has(id)),d=>load[_gOf(id)][d]+(_pairBad(id,d)?100:0)).slice(0,need);   // 앞 단계 역할(데스크·8진·당직·퇴근 등)이 있는 날은 쉬는 날로 못 고름
          picks.forEach(d=>load[_gOf(id)][d]++); _P.restOn[id]=new Set(picks);
        }
      }
    }
    const _sp = (s.specialDays||{})[dateStr];   // 특정일 수동 목표(있으면 우선 적용)
    let vwTarget=_sp?.vw ?? (tmplWE?(dow!==0?(s.satVW||s.weekendVW||4):(s.sunVW||s.weekendVW||4)):(s.weekdayVW||7));   // 주말 틀 평일(설·추석)은 토요일 목표
    const cgTarget=_sp?.cg ?? (tmplWE?(dow!==0?(s.satCG||6):(s.sunCG||7)):(s.weekdayCG||19));
    // 당직 constraints — targetSchedule(초안) 우선, 없으면 배포본 참조
    const _prevDay1 = addDays(dateStr,-1);
    const _prevDay2 = addDays(dateStr,-2);
    const danjikExitId = targetSchedule[_prevDay1]?.danjik || data.schedule[_prevDay1]?.danjik || null;
    const danjikOffId  = targetSchedule[_prevDay2]?.danjik || data.schedule[_prevDay2]?.danjik || null;
    const _dj2Exit = targetSchedule[_prevDay1]?.danjik2 || data.schedule[_prevDay1]?.danjik2 || null;   // 당직2(배우는 사람)도 다음 날 퇴근·그다음 날 비번(11-29)
    const _dj2Off  = targetSchedule[_prevDay2]?.danjik2 || data.schedule[_prevDay2]?.danjik2 || null;
    const existingXr=(data.schedule[dateStr]?.xr||[]);
    let existingDanjik=_prevSnap[dateStr]?.danjik||targetSchedule[dateStr]?.danjik||null;
    const weekendBlock = (dow===6||dow===0) ? [...(weekendWorked[wk]||[])] : [];
    const restToday = restDays[dateStr] ? [...restDays[dateStr]] : [];
    // 일근 예약자는 토요일 일반근무에서 제외 → 일요일 일근용으로 보존 (토요일 소진 방지)
    const ilgeunHold = ((dow===6||dow===0) && weekendDeskPlan[wk]?.ilgeun) ? [weekendDeskPlan[wk].ilgeun] : [];
    // 일요 데스크 담당(예약 백업 vw2·cg2)은 토요일 일반 근무에서 빼 둠 — 토요일에 일하면 '주말 하루만' 규칙으로 일요일 데스크를 못 맡음
    const sunDeskHold = (dow===6) ? [weekendDeskPlan[wk]?.vw2, weekendDeskPlan[wk]?.cg2, weekendDeskPlan[wk]?.dj2, ...(weekendDeskPlan[wk]?.crewSunVW||[]), ...(weekendDeskPlan[wk]?.crewSunCG||[])].filter(Boolean) : [];   // 일요 당직 예약자·일요일 근무조도
    // 앞 단계(데스크·당직)나 이전 초안에서 이미 정한 역할(일근·토요 조근·조근 대타·교육 2인 칸 등)을 맡은 사람은 일반 근무자로 또 뽑지 않음
    //  (예전엔 '나머지 채우기'에서 일요일 일근 담당이 그날 근무자로 또 들어감)
    const _ps=_prevSnap[dateStr]||{};
    const presetRoleIds=[_ps.ilgeun,_ps.ilgeun2,_ps.satMorning,...Object.values(_ps.jogeunSubs||{}),...(_ps.jogeunExtra||[]),...(_ps.jogeunEdu||[]),_ps.newsOh2,_ps.weekday8jin2,_ps.weekend8jin2,_ps.danjik2].filter(Boolean);   // 2번째 일근(ilgeun2, 11-29)도
    // 손입력 '일/X'(복합 근무) 일근은 일근 자리로 한 번 셈 — '일/데'의 데스크라도 자기 부서 명단엔 안 넣음(넣으면 표·엑셀 셈에서 두 번, 11-29). 다른 부서 명단(일/CG·일/VW)에 든 사람은 그 명단으로 셈
    const _ilC=(id=>{ const c=id&&_ps.customCells?.[id]; return c&&typeof _comboOk==='function'&&_comboOk(c.parts)&&c.parts[0]==='ilgeun'?id:null; })(_ps.ilgeun);
    const _ilCvw=!!_ilC&&String(deptOn(staffById(_ilC),dateStr)||'').toUpperCase()==='VW', _ilCx=!!_ilC&&(_ilCvw?(_ps.cg?.workers||[]):(_ps.vw?.workers||[])).includes(_ilC);
    // 토요일: 다음날(일요일)에 이미 정해진 일근·주말 8진·당직·데스크·근무자(단계별 생성의 앞 단계, 수동 입력)는 토요일에 안 뽑음 — 주말 하루만
    const _nx=(dow===6)?(_prevSnap[addDays(dateStr,1)]||(_outR(addDays(dateStr,1))?_genSchedOn(targetSchedule,addDays(dateStr,1)):null)||{}):{};
    const _nxCustom=(dow===6)?Object.keys(_nx.customCells||{}).filter(id=>!/^(휴무|휴|쉼|대휴|비번|당직비번|퇴근|당직퇴근|신휴가|휴가|연차|반차|Jr\.?휴가|경조|공가|-|0)$/i.test(String(_nx.customCells[id]?.text||'').replace(/\s/g,''))):[];
    const nextDayHold=(dow===6)?[_nx.ilgeun,_nx.weekend8jin,_nx.weekend8jin2,_nx.danjik,_nx.vw?.desk,_nx.cg?.desk8,_nx.cg?.desk5,...(_nx.vw?.workers||[]),...(_nx.cg?.workers||[]),...(_nx.jogeunExtra||[]),...(_nx.jogeunEdu||[]),..._nxCustom,...(_nx.xr||[])].filter(Boolean):[];   // XR 주말 분배는 weekendBlock·토/일 몫이 맡음. 일요일 손·엑셀·앞 판 xr 명단 사람도 토요일에 안 뽑음(그날 그대로 남김, 11-29 r4)
    const baseBlocked=[danjikOffId,danjikExitId,_dj2Off,_dj2Exit,...weekendBlock,...restToday,...customIds,...presetRoleIds,...nextDayHold].filter(Boolean);
    const extraBlocked=[];   // 아래에서 정해지는 당직·평일 공휴일 일근·토요 조근
    const blockedIds=[...baseBlocked,...ilgeunHold,...sunDeskHold];
    // 손입력 칸(출장·교육·회색 특별 작업·N·VW2 등 — 쉬는 글자는 빼고)과 조근 추가·교육 인원은 명단엔 안 넣지만 근무일로는 셈(주 5일·연속)
    const _restTxt=t=>/^(휴무|휴|쉼|대휴|비번|당직비번|퇴근|당직퇴근|신휴가|휴가|연차|반차|Jr\.?휴가|경조|공가|-|0)$/i.test(String(t||'').replace(/\s/g,''));
    customIds.filter(id=>!_restTxt(_ps.customCells?.[id]?.text)).forEach(countWork);
    [...(_ps.jogeunExtra||[]),...(_ps.jogeunEdu||[]),_ps.newsOh2,_ps.weekday8jin2,_ps.weekend8jin2].filter(Boolean).forEach(countWork);
    // 평일 공휴일(설·추석 주말 틀, 8뉴스 평일 편성 모두) 일근 1명: 근무자·당직을 뽑기 전에 먼저 정해 빼 둠
    // (평일 틀이면 직원 대부분이 근무자로 먼저 뽑혀 일근 할 사람이 안 남음). 데스크·오전데 1순위는 그날 데스크를 맡아야 해서 제외
    let holIlgeun=null, holIlgeunNew=false;
    const _preU=_genDayUnits(_ps,null,false);   // 앞 단계·손입력으로 그날 이미 든 사람(명단·데스크·역할) — 일근으로 또 뽑으면 두 번 셈(11-29 r3)
    // (11-29 r4) 손·엑셀·앞 판 VW·CG 명단 사람 — 토요 조근·당직은 이 사람 말고 먼저(표는 토조·당직을 명단에서 안 셈 → 생성기만 셈해 토 CG 5/6·평일 VW 6/7), 그래도 뽑으면 명단에서 뺌(한 번만)
    const _manL=new Set([...(_ps.vw?.workers||[]),...(_ps.cg?.workers||[])]);
    const _manOut=id=>{ if(!id||!_manL.has(id)) return; ['vw','cg'].forEach(g=>{ if(_ps[g]?.workers) _ps[g].workers=_ps[g].workers.filter(x=>x!==id); }); _manL.delete(id); };
    if (isHoliday && !isWeekend && ilgeunPool.length) {
      holIlgeun = _prevSnap[dateStr]?.ilgeun || null;
      if (!holIlgeun) {
        const _c = ilgeunPool.filter(p=>p.id!==weekendDeskPlan[wk]?.ilgeun&&_okAvail(p)&&!_rsv(p.id)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_preU.has(p.id)&&!_meets(p.id,'ilgeun',dateStr)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!isProbation(p,dateStr)&&_genDesk(p)!==1&&p.morningDeskPriority!==1);
        holIlgeun = shuffleSort(_c, p=>(specialMonth[p.id]||0)*1000+(ilgeunCount[p.id]||0)+(_genDesk(p)?500:0))[0]?.id || null;
        if (!holIlgeun && opts.phase!=='danjik') {   // 모두 손입력 명단(엑셀 전원 정근·평일 기본 채우기)이면 명단의 그냥 근무자 1명을 명단에서 빼고 일근으로 — 한 번만 셈, 일근 빈칸 금지(11-29). 당직 단계는 앞 판 그대로 써서 안 함(빼면 사람이 없어짐)
          const _wl=new Set([...(_ps.vw?.workers||[]),...(_ps.cg?.workers||[])]), _rl=_genDayUnits(Object.assign({},_ps,{vw:{..._ps.vw,workers:[]},cg:{..._ps.cg,workers:[]}}),null,false);   // 데스크·역할·손입력 칸 사람은 빼고
          const _c2=ilgeunPool.filter(p=>_wl.has(p.id)&&!_rl.has(p.id)&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_meets(p.id,'ilgeun',dateStr)&&!isProbation(p,dateStr));
          holIlgeun = shuffleSort(_c2, p=>(specialMonth[p.id]||0)*1000+(ilgeunCount[p.id]||0)+(_genDesk(p)===1||p.morningDeskPriority===1?5000:0)+(_genDesk(p)?500:0)+(p.id===weekendDeskPlan[wk]?.ilgeun?300:0)+(p.can3D?100:0))[0]?.id || null;
          if (holIlgeun) ['vw','cg'].forEach(g=>{ if(_ps[g]?.workers) _ps[g].workers=_ps[g].workers.filter(x=>x!==holIlgeun); });   // manualVw/CgWorkers 가 이 명단을 읽음
        }
        holIlgeunNew = !!holIlgeun;
      }
      if (holIlgeun) { blockedIds.push(holIlgeun); extraBlocked.push(holIlgeun); _addIv(holIlgeun,'ilgeun',dateStr); }
    }
    // 토요 조근: 근무자·당직을 뽑기 전에 먼저 정해 빼 둠(나중에 고르면 쉬는 날 있던 사람이 토요 일반 근무로 먼저 뽑혀 후보가 안 남음 — 사람 근무표는 38/38 토요일 모두 있음)
    let satPre=null, satPreNew=false;
    if (dow===6) {
      satPre = _prevSnap[dateStr]?.satMorning || null;
      if (!satPre) {
        const _plan=weekendDeskPlan[wk]||{};
        const _hold=[_plan.ilgeun,_plan.ilgeun2,_plan.vw,_plan.cg,_plan.dj,_plan.dj2].filter(Boolean);   // 일근 예약·토요 데스크·주말 당직 예약 제외
        const _pe0=targetSchedule[_prevDay1]||data.schedule[_prevDay1]||{};
        const _eve0=new Set([_pe0.weekday8jin,_pe0.weekday8jin2,_pe0.newsOh,_pe0.newsOh2,_pe0.weekend8jin,_pe0.weekend8jin2].filter(Boolean));   // 금요일 8진·뉴.오 다음날 금지
        const _ok=p=>p.canSatMorning&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_eve0.has(p.id)&&!_hold.includes(p.id)&&!isProbation(p,dateStr);
        const _planSat=_plan.sat;
        let _c=data.staff.filter(p=>_ok(p)&&!_meets(p.id,'jogeun',dateStr)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1));
        if(_planSat && _c.some(p=>p.id===_planSat) && !(_manL.has(_planSat)&&_c.some(p=>!_manL.has(p.id)))) _c=_c.filter(p=>p.id===_planSat);   // 예약자 우선(손 명단에 든 예약자는 다른 사람이 있으면 말고, 11-29 r4)
        if(!_c.length) _c=data.staff.filter(p=>_ok(p)&&getWC(p.id,wk)<5);
        if(!_c.length) _c=data.staff.filter(p=>p.canSatMorning&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_eve0.has(p.id)&&!isProbation(p,dateStr)&&getWC(p.id,wk)<5);   // 일근 2순위·토요 데스크 제외도 풂
        if(!_c.length) _c=data.staff.filter(p=>p.canSatMorning&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_eve0.has(p.id)&&!isProbation(p,dateStr)&&!consecBlocked(p.id,_prevDay1)&&_cap(p.id));   // 최후: 주 5일 찬 사람도(비우지 않음) — 단 주 7일은 안 됨
        // 일근+토요 조근을 합쳐 한 사람 월 1회(이번 생성 기간) 먼저, 그다음 토요 조근 누적 횟수, 데스크 순위자는 뒤로. 손 명단 사람은 맨 뒤(11-29 r4)
        satPre = shuffleSort(_c, p=>(_manL.has(p.id)?1e7:0)+(specialMonth[p.id]||0)*1000+(satMorningCount[p.id]||0)*10)[0]?.id || null;
        satPreNew = !!satPre;
        _manOut(satPre);   // (11-29 r4) 손 명단 사람을 토요 조근으로 → 그 명단에서 뺌(표는 토조를 안 셈)
      }
      if (satPre) { blockedIds.push(satPre); extraBlocked.push(satPre); }
    }
    if (danjikExitId) { addWC(danjikExitId,wk,0); }
    // (특수근무 제외쌍: 시간겹침 판정 _meets / 등록 _addIv — 코어 상단서 정의)
    // 당직 자동배정 (워커 픽 전) — 데스크 담당자 제외, 당직자는 일반 근무 인원에서 제외
    if (!existingDanjik) {
      const curMs = new Date(dateStr+'T00:00:00').getTime();
      // 주말 데스크 담당 예약자는 그 주말 당직 제외 → 주말 데스크 공백 방지
      // (오전데 순위자는 항상 당직 제외 / 데스크 순위자는 평일 당직 가능 — 다른 순위가 데스크 커버)
      // 사람 근무표: 주말 데스크 2~5순위도 그 주말 데스크를 안 맡으면 주말 당직을 섬(83건 중 24건) → 그 주 예약자(1순위·백업)만 제외
      const _wPlan=weekendDeskPlan[wk]||{};
      // 당직 다음날 퇴근·그다음 날 비번이 주말 데스크 날에 걸리지 않게: 토요 데스크(vw·cg)는 목~토, 일요 데스크(vw2·cg2)는 금~일 당직 제외
      const _satDesk=[_wPlan.vw,_wPlan.cg].filter(Boolean), _sunDesk=[_wPlan.vw2,_wPlan.cg2].filter(Boolean);
      const isWeekendDeskPerson=(id)=>((dow===4||dow===5||dow===6)&&_satDesk.includes(id))||((dow===5||dow===6||dow===0)&&_sunDesk.includes(id))||((dow===4||dow===5||dow===6)&&(_wPlan.ilgeun===id||_wPlan.sat===id))||(dow===6&&_wPlan.dj2===id)||((dow===4||dow===5||dow===6)&&[...(_wPlan.crewSatVW||[]),...(_wPlan.crewSatCG||[])].includes(id))||((dow===5||dow===6||dow===0)&&[...(_wPlan.crewSunVW||[]),...(_wPlan.crewSunCG||[])].includes(id));   // 토요일 조는 목~토, 일요일 조는 금~일 당직 제외(퇴근·비번이 주말 근무날에 걸림)   // 일근 예약자는 목~토 당직 제외(일요일 비번·퇴근, 목 당직이면 주 5일이 차서 일근 불가)
      // 당직(월~토)은 다음날 퇴근까지 그 주 이틀, 일요 당직은 이번 주 하루(퇴근은 다음 주) — 이걸 더해도 주 6일 이하인 사람만(주 7일 금지)
      const _dx=addDays(dateStr,1), _dxWE=_weOrHol(_dx);
      const _postBusy=_busyAfter(dateStr);
      const _djNo=new Set([_ps.vw?.desk,_ps.cg?.desk8,_ps.cg?.desk5,_ps.morningDesk,_ps.weekday8jin,_ps.weekend8jin,_ps.newsOh].filter(Boolean));   // (11-29 r4) 그날 이미 정한(손입력·앞 단계) 데스크·오전데·8진·뉴.오 사람은 당직 못 함 — 예전엔 손 VW데 붓 사람을 같은 날 당직으로 뽑아 표 VW 6/7
      const _dU=dow===0?1:2, _djHard=p=>_okAvail(p)&&_cap(p.id,_dU)&&!(isHoliOrWE&&isProbation(p,dateStr))&&!(_dxWE&&isProbation(p,_dx))&&!_postBusy.has(p.id)&&!_djNo.has(p.id);
      const basePool = [...vwPool,...cgPool].filter(p=>
        _djHard(p)&&p.canDanjik&&p.morningDeskPriority!==1&&!isWeekendDeskPerson(p.id)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_meets(p.id,'danjik',dateStr)
        &&!(dow===6&&satDanjikDone.has(p.id))
        &&(genDanjikCount[p.id]||0) < MAX_DANJIK_MONTH
      );
      // MAX 초과자 포함 fallback (오전데·주말데스크 가능자 제외 유지)
      let basePoolFull = basePool.length ? basePool : [...vwPool,...cgPool].filter(p=>
        _djHard(p)&&p.canDanjik&&p.morningDeskPriority!==1&&!isWeekendDeskPerson(p.id)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_meets(p.id,'danjik',dateStr)
        &&!(dow===6&&satDanjikDone.has(p.id))
      );
      // 최후 fallback: 그래도 없으면 예약자도 허용 (당직 공백 방지)
      if(!basePoolFull.length) basePoolFull = [...vwPool,...cgPool].filter(p=>
        _djHard(p)&&p.canDanjik&&p.morningDeskPriority!==1&&!isOnLeave(p.id,dateStr)&&![...baseBlocked,...extraBlocked,...ilgeunHold].includes(p.id)
        &&!(dow===6&&satDanjikDone.has(p.id))
      );
      const withGap = basePoolFull.filter(p=>{
        if (!lastDanjikDate[p.id]) return true;
        return (curMs - new Date(lastDanjikDate[p.id]+'T00:00:00').getTime()) / 86400000 >= MIN_DANJIK_GAP;
      });
      // 당직날+다음날 퇴근 = 이틀 근무로 셈(엑셀과 같음) → 그 주 근무가 5일을 넘지 않을 사람 우선(일요일 당직의 퇴근은 다음 주)
      const _weekOk=p=>getWC(p.id,wk)+(dow===0?1:2)<=5;
      const _gapWeek=withGap.filter(_weekOk);
      // gap 조건 + 당월횟수 기준 정렬 (당월 횟수 우선, 전체 누적 횟수 보조)
      // 공정성(이번 생성 당직수)×1000이 지배적 → 모두 1회 먼저 채움. 같은 레벨에선 데스크 순위자(+500)를
      // 뒤로 미뤄 비데스크 인원이 당직을 먼저 맡게 함 → 데스크 인원 확보(데스크 최우선). 누적 당직수는 보조.
      // 주 5일 안에 들 사람이 없으면(모두 평일을 다 일한 주) 그 주에 가장 덜 일한 사람부터 — 주 6·7일 최소화
      const _byWeek=!_gapWeek.length;
      // 데스크를 비우게 하는 당직은 뒤로: 데스크 순위자가 당직을 서면 그날(당직)·다음날(퇴근) 그 그룹 데스크 칸을 채울 순위자가 모자라는지
      const _deskNeedOn=(g,d)=>g==='VW'?1:(isWeekdayForm(d)?2:(((s.specialDays||{})[d]||{}).deskPair?2:1));
      const _deskAvailOn=(g,d,excl)=>(g==='CG'?cgPool:vwPool).filter(q=>_genDesk(q)>=((g==='CG'&&!isWeekdayForm(d))?2:1)&&_genDesk(q)<=5&&!excl.includes(q.id)&&_okAvail(q)&&!isOnLeave(q.id,d)&&!(_weOrHol(d)&&isProbation(q,d))).map(q=>q.id);
      const _xCells=Object.keys((_prevSnap[_dx]||{}).customCells||{});
      const _dToday={CG:_deskAvailOn('CG',dateStr,blockedIds), VW:_deskAvailOn('VW',dateStr,blockedIds)};
      const _dTom={CG:_deskAvailOn('CG',_dx,[danjikExitId,..._xCells].filter(Boolean)), VW:_deskAvailOn('VW',_dx,[danjikExitId,..._xCells].filter(Boolean))};
      // 1·2순위 짝: 한쪽이 그날·다음날 휴가·손입력·예약 휴식·퇴근·비번이면 다른 쪽이 데스크를 맡아야 함(3순위로 내려가지 않게)
      const _pairOff=(q,d)=>!q||isOnLeave(q.id,d)||!!(_prevSnap[d]?.customCells?.[q.id])||!!_wPlan.restOn?.[q.id]?.has(d)||(d===dateStr&&(q.id===danjikExitId||q.id===danjikOffId))||(d===_dx&&q.id===danjikExitId);
      const _breaksDesk=p=>{ if(!_genDesk(p)) return false; const g=cgPool.includes(p)?'CG':(vwPool.includes(p)?'VW':null); if(!g) return false;
        if(_genDesk(p)<=2){ const q=(g==='CG'?cgPool:vwPool).find(x=>_genDesk(x)===(_genDesk(p)===1?2:1)&&_okAvail(x)); if((isWeekdayForm(dateStr)&&_pairOff(q,dateStr))||(isWeekdayForm(_dx)&&_pairOff(q,_dx))) return true; }
        return (_dToday[g].includes(p.id)&&_dToday[g].length-1<_deskNeedOn(g,dateStr))||(_dTom[g].includes(p.id)&&_dTom[g].length-1<_deskNeedOn(g,_dx)); };
      const _isWkndRes=p=>dow>=1&&dow<=5&&(_wPlan.dj===p.id||_wPlan.dj2===p.id||(dow<=4&&_wPlan.djFri===p.id));   // 주말 당직 예약자는 평일 당직을 데스크를 비우게 할 때만 대신 맡음
      // 이 당직을 서면 그 주가 5일(휴가는 그만큼 뺌)에 못 미치는 날 수 — 사람 근무표 당직 주는 92%가 5일(낮근무 3일+당직+퇴근)
      const _sat0=addDays(wk,5), _sun0=addDays(wk,6);
      const _under=p=>{ if(dow===0||dow===6) return 0;
        let n=getWC(p.id,wk)+2, lv=0;
        for(let i=0;i<5;i++){ const d=addDays(wk,i); if(isOnLeave(p.id,d)) lv++; else if(d>addDays(dateStr,2)&&isWeekdayForm(d)) n++; }
        const _sR=[_wPlan.vw,_wPlan.cg,_wPlan.sat,_wPlan.dj,...(_wPlan.crewSatVW||[]),...(_wPlan.crewSatCG||[])], _uR=[_wPlan.vw2,_wPlan.cg2,_wPlan.ilgeun,_wPlan.dj2,...(_wPlan.crewSunVW||[]),...(_wPlan.crewSunCG||[])];
        if((addDays(dateStr,2)<_sat0&&_sR.includes(p.id))||(addDays(dateStr,2)<_sun0&&_uR.includes(p.id))) n++;
        return Math.max(0,(5-lv)-n); };
      const _pe1=targetSchedule[_prevDay1]||data.schedule[_prevDay1]||{};
      const _wkRep=p=>(dow===0||dow===6)&&lastWkndDj[p.id]&&getWeekKey(lastWkndDj[p.id])>=addDays(wk,-7);
      const danjikEligible = shuffleSort(_gapWeek.length ? _gapWeek : (withGap.length ? withGap : basePoolFull),
        p=>(_manL.has(p.id)?1e7:0)+(_byWeek?getWC(p.id,wk)*100000:0)+(_breaksDesk(p)?50000:0)+(_isWkndRes(p)?20000:0)+(_wkRep(p)?3000:0)+(lastDanjikDate[p.id]===addDays(dateStr,-7)?3000:0)+(_byWeek?0:_under(p)*700)+(genDanjikCount[p.id]||0)*1000+((dow===0||dow===6)?(wkndDanjik[p.id]||0)*600:0)+(prevMonthDanjik[p.id]||0)*80+(_genDesk(p)?40:0)+(p.id===_pe1.ilgeun?400:0)-(p.id===_pe1.weekday8jin?300:0)+(danjikCount[p.id]||0));   // 손 VW·CG 명단 사람(_manL)은 맨 뒤(11-29 r4)
      // 이번 주 토·일 당직 예약자가 그날 설 수 있으면(주 5일 안) 그 사람
      const _planDj = dow===6 ? _wPlan.dj : (dow===0 ? _wPlan.dj2 : (dow===5 ? _wPlan.djFri : null));
      const _pp = _planDj ? basePoolFull.find(p=>p.id===_planDj&&_weekOk(p)&&!(_breaksDesk(p)&&danjikEligible.some(q=>!_breaksDesk(q)))&&!(_under(p)>0&&danjikEligible.some(q=>!_under(q)&&!_breaksDesk(q)))&&!(_manL.has(p.id)&&danjikEligible.some(q=>!_manL.has(q.id)))) : null;   // 예약자도 데스크를 비우게 하면(다른 후보가 있을 때) 안 씀, 손 명단에 들었어도(11-29 r4)
      if (_pp || danjikEligible.length) {
        existingDanjik = (_pp||danjikEligible[0]).id;
        _manOut(existingDanjik);   // (11-29 r4) 손 명단 사람밖에 없어 당직으로 → 그 명단에서 뺌(표는 당직을 명단에서 안 셈, 생성기는 셈해 그날 VW 6/7)
        danjikCount[existingDanjik] = (danjikCount[existingDanjik]||0) + 1;
        genDanjikCount[existingDanjik] = (genDanjikCount[existingDanjik]||0) + 1;
        lastDanjikDate[existingDanjik] = dateStr;
        if (dow===6) satDanjikDone.add(existingDanjik);
        if (dow===0||dow===6) { wkndDanjik[existingDanjik]=(wkndDanjik[existingDanjik]||0)+1; lastWkndDj[existingDanjik]=dateStr; }
        if (dow>=1&&dow<=4) { const _ro=_wPlan.restOn?.[existingDanjik]; if(_ro) [..._ro].forEach(x=>{ if(x>dateStr) _ro.delete(x); }); }   // 비번이 그 주 쉬는 날 몫
        // 주말 당직 예약자가 평일 당직을 맡았으면 그 주말 자리를 다른 사람으로 다시 예약
        if (dow>=1&&dow<=5&&(_wPlan.dj===existingDanjik||_wPlan.dj2===existingDanjik||(dow<=4&&_wPlan.djFri===existingDanjik))) {
          const _slot=_wPlan.dj===existingDanjik?'dj':(_wPlan.dj2===existingDanjik?'dj2':'djFri');
          _wPlan[_slot]=null; _wPlan[_slot]=_planDuty(_wPlan, addDays(wk,_slot==='dj'?5:(_slot==='dj2'?6:4)), [existingDanjik,...(_wPlan.crew||[])], true)||_planDuty(_wPlan, addDays(wk,_slot==='dj'?5:(_slot==='dj2'?6:4)), [existingDanjik], true);   // 근무조 말고 먼저
        }
      }
    }
    // 당직자는 일반 근무 인원에 포함하지 않음 (데스크 포함)
    if (existingDanjik) { blockedIds.push(existingDanjik); extraBlocked.push(existingDanjik); _addIv(existingDanjik,'danjik',dateStr); countWork(existingDanjik); }   // 당직날도 근무일(주 5일·연속 근무에 셈)
    // 일요일 일근도 근무자보다 먼저 정함 — 사람 근무표에선 일근이 그날 VW 4·CG 7 안의 한 명(자기 부서 쪽)이라, 누가 맡는지 알아야 나머지 인원을 맞춤
    let sunIl=null;
    if (dow===0 && !holIlgeun && ilgeunPool.length) {
      sunIl=_prevSnap[dateStr]?.ilgeun||null;
      if (!sunIl) {
        const _blk=[...baseBlocked,...extraBlocked];   // 일근 예약 보류(ilgeunHold)만 풀고 비번·퇴근·당직·손입력·앞 단계 역할은 그대로 막음
        const _ilOk=p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!_blk.includes(p.id)&&!_preU.has(p.id)&&!isProbation(p,dateStr);   // 손입력 명단·데스크 사람은 일근으로 또 안 뽑음(두 번 셈, 11-29 r3)
        let _c=ilgeunPool.filter(p=>_ilOk(p)&&!_meets(p.id,'ilgeun',dateStr)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1));
        if(!_c.length) _c=ilgeunPool.filter(p=>_ilOk(p)&&getWC(p.id,wk)<5);
        if(!_c.length) _c=ilgeunPool.filter(p=>_ilOk(p)&&_cap(p.id));   // 일근은 비우지 않음: 그 주 6일째까지 허용(7일은 안 됨)
        const _pl=weekendDeskPlan[wk]?.ilgeun;   // 이번 주 예약된 일근 담당 우선, 아니면 일근+토요 조근 월 1회·일근 누적 횟수 순
        sunIl=(_c.find(p=>p.id===_pl&&!(specialMonth[p.id]>0))||shuffleSort(_c,p=>(specialMonth[p.id]||0)*1000+(ilgeunCount[p.id]||0))[0])?.id||null;
        if (!sunIl && opts.phase!=='danjik') {   // (11-29 r4) 일근 가능자가 모두 손 명단(엑셀 정근 등)이면 holIlgeun 처럼 명단의 그냥 근무자 1명을 명단에서 빼고 일근으로 — 한 번만 셈, 일근 빈칸 금지(3차에서 손 명단 사람을 빼 일요 일근이 비던 것). 당직 단계는 앞 판 그대로라 안 함(빼면 사람이 없어짐)
          const _wl=new Set([...(_ps.vw?.workers||[]),...(_ps.cg?.workers||[])]), _rl=_genDayUnits(Object.assign({},_ps,{vw:{..._ps.vw,workers:[]},cg:{..._ps.cg,workers:[]}}),null,false);   // 데스크·역할·손입력(복합 근무) 칸 사람은 빼고
          const _wb=new Set(weekendBlock), _blkX=_blk.filter(id=>!_wb.has(id)||[danjikOffId,danjikExitId,_dj2Off,_dj2Exit,...restToday,...customIds,...presetRoleIds,...extraBlocked].includes(id));   // 토요일에도 일한 사람(손 명단 두 날)은 명단→일근이라 주말 날 수가 그대로 — 맨 나중엔 씀
          // (11-29 r4) 그날 이미 명단에 든 사람이라 일근으로 옮겨도 근무 날 수는 그대로 → 주 7일 막기(_cap)는 안 봄(예전엔 손입력만으로 주 7일인 판에서 일근이 비었음).
          //  다른 부서 명단에 든 사람(CG 명단의 VW 사람 = CG대 등)은 맨 나중 — 일근은 자기 부서 쪽으로 세서 옮기면 셈 부서가 바뀌어 일요 VW 5/4 처럼 넘쳤음
          const _xd=p=>(String(deptOn(p,dateStr)||'').toUpperCase()==='VW')!==(_ps.vw?.workers||[]).includes(p.id);
          const _c2=ilgeunPool.filter(p=>_wl.has(p.id)&&!_rl.has(p.id)&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!_blkX.includes(p.id)&&!_meets(p.id,'ilgeun',dateStr)&&!isProbation(p,dateStr));
          sunIl=(_c2.find(p=>p.id===_pl&&!_wb.has(p.id)&&!_xd(p)&&!(specialMonth[p.id]>0))||shuffleSort(_c2,p=>(_xd(p)?300000:0)+(_wb.has(p.id)?100000:0)+(specialMonth[p.id]||0)*1000+(ilgeunCount[p.id]||0)+(_genDesk(p)===1||p.morningDeskPriority===1?5000:0)+(_genDesk(p)?500:0)+(p.can3D?100:0))[0])?.id||null;
          if (sunIl) ['vw','cg'].forEach(g=>{ if(_ps[g]?.workers) _ps[g].workers=_ps[g].workers.filter(x=>x!==sunIl); });   // manualVw/CgWorkers 가 이 명단을 읽음(아래) — 명단엔 안 남김(두 번 셈 막기)
          if (!sunIl) {   // (11-29 r4) 그래도 없으면(토요일 손 명단에 일근 가능자가 다 듦 등) 토요일에도 일한 사람 — '주말 하루만'(부드러운 규칙)보다 일근 빈칸 금지가 먼저, 주 7일은 안 됨(_cap)
            const _c3=ilgeunPool.filter(p=>_wb.has(p.id)&&!_preU.has(p.id)&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!_blkX.includes(p.id)&&!_meets(p.id,'ilgeun',dateStr)&&!isProbation(p,dateStr)&&_cap(p.id));
            sunIl=shuffleSort(_c3,p=>getWC(p.id,wk)*10000+(consecBlocked(p.id,_prevDay1)?5000:0)+(specialMonth[p.id]||0)*1000+(ilgeunCount[p.id]||0))[0]?.id||null;
          }
        }
        if (sunIl) { ilgeunCount[sunIl]=(ilgeunCount[sunIl]||0)+1; specialMonth[sunIl]=(specialMonth[sunIl]||0)+1; }
      }
      if (sunIl) { blockedIds.push(sunIl); extraBlocked.push(sunIl); _addIv(sunIl,'ilgeun',dateStr); }
    }
    // 주말 틀 목표는 근무표 칸(엑셀 합계)과 같은 셈: 그날 일근은 자기 부서 인원에 들어감(CG 쪽 일근·XR은 아래 CG 목표에서 뺌)
    // 토요일처럼 일근 날 아닌 주말 틀 날에 남긴 손입력·엑셀 일근(복합 아님, D1)도 근무표 칸은 자기 부서로 셈 → 주말 목표에 넣음(11-29 r4: 예전엔 토요 VW 5/4·CG 7/6). 조건은 아래 평일 _ilWd 와 같게
    const _ilKp=(tmplWE&&!sunIl&&!holIlgeun&&!_ilC&&_ps.ilgeun&&_ps.ilgeun!==_ps.satMorning&&!isOnLeave(_ps.ilgeun,dateStr)&&![_ps.vw?.workers,_ps.cg?.workers,_ps.xr].some(a=>(a||[]).includes(_ps.ilgeun))&&![_ps.vw?.desk,_ps.cg?.desk8,_ps.cg?.desk5].includes(_ps.ilgeun))?_ps.ilgeun:null;
    const _ilX=tmplWE?(sunIl||holIlgeun||_ilC||_ilKp):null, _ilD=(_ilX&&!(_ilX===_ilC&&_ilCx))?_ilX:null, _ilVW=!!_ilD&&String(deptOn(staffById(_ilD),dateStr)||'').toUpperCase()==='VW';   // 다른 부서 명단에 든 '일/CG·일/VW'는 그 명단으로 셈, 토요일 '일/X'도 일근 자리로(11-29)
    if (tmplWE && _ilVW) vwTarget=Math.max(0,vwTarget-1);
    // 평일(공휴일 아님)에 남긴 일근(손입력·엑셀·복합 '일/데' 등, 11-29)이 명단 밖이면 표는 자기 부서로 한 명 셈 → 평일 VW 7·당일 인원에도 넣어 셈(예전엔 VW 8·당일 +1). 공휴일 일근은 원래대로 따로
    const _ilWd=(!tmplWE&&!isHoliday&&_ps.ilgeun&&_ps.ilgeun!==_ps.morningDesk&&!isOnLeave(_ps.ilgeun,dateStr)&&![_ps.vw?.workers,_ps.cg?.workers,_ps.xr].some(a=>(a||[]).includes(_ps.ilgeun))
      &&(_ps.ilgeun===_ilC||![_ps.vw?.desk,_ps.cg?.desk8,_ps.cg?.desk5].includes(_ps.ilgeun)))?_ps.ilgeun:null;   // 손 데스크 + 일근(복합 아님)은 데스크로 명단에 듦
    if (_ilWd && String(deptOn(staffById(_ilWd),dateStr)||'').toUpperCase()==='VW') vwTarget=Math.max(0,vwTarget-1);
    // 생성기 명단엔 안 드는데 근무표 칸은 세는 복합 근무 칸 사람(_cxOut, 11-29 r4) — _ilWd 처럼 VW 목표·당일 인원(주말 CG 목표)에 미리 넣어 셈
    const _cxL=_cxOut(_ps,dateStr,targetSchedule[_prevDay1]||data.schedule[_prevDay1]||null);
    const _cxVW=_cxL.filter(x=>x[1]==='vw').length, _cxCG=_cxL.length-_cxVW;
    if (_cxVW) vwTarget=Math.max(0,vwTarget-_cxVW);
    // 조근 대타도 근무자보다 먼저 정함 — 나중에 고르면 표시자(방민주·조수인 등)가 이미 일반 근무자로 들어가 표시 없는 사람(스포츠까지)에게 갔음
    const _jgPre={};
    if (!tmplWE && jogeunPool.length) {
      const _jgIds0=new Set(jogeunPool.map(p=>p.id)), _pe0=targetSchedule[_prevDay1]||data.schedule[_prevDay1]||{};
      const _eve=new Set([_pe0.weekday8jin,_pe0.weekday8jin2,_pe0.newsOh,_pe0.newsOh2,_pe0.weekend8jin,_pe0.weekend8jin2].filter(Boolean));   // 전날 저녁 근무 → 새벽 조근 금지
      jogeunPool.forEach(jp=>{
        if (!isOnLeave(jp.id,dateStr) || _prevSnap[dateStr]?.jogeunSubs?.[jp.id]) return;
        const _yest=_pe0.jogeunSubs?.[jp.id];   // 연속 휴가면 어제 대타를 이어 씀
        const _b=p=>!_jgIds0.has(p.id)&&!isOnLeave(p.id,dateStr)&&_okAvail(p)&&!blockedIds.includes(p.id)&&!_eve.has(p.id)&&!(isHoliOrWE&&isProbation(p,dateStr));
        let c=jogeunSubPool.filter(p=>_b(p)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!_rsv(p.id));
        if(!c.length) c=jogeunSubPool.filter(p=>_b(p)&&_cap(p.id));   // 주 7일은 안 됨
        if(!c.length) c=freelancerPool.filter(p=>['VW','CG'].includes(String(deptOn(p,dateStr)||'').toUpperCase())&&_b(p)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1));
        c=shuffleSort(c,p=>(jogeunSubCount[p.id]||0)-(p.id===_yest?1000:0)+(_meets(p.id,'jogeun',dateStr)?500:0));
        if (c.length) { _jgPre[jp.id]=c[0].id; blockedIds.push(c[0].id); extraBlocked.push(c[0].id); _addIv(c[0].id,'jogeun',dateStr); }
      });
    }
    // (11-29 r5) 손·엑셀·앞 판 xr 명단에 남을 사람(아래 _mXr 와 같은 조건 — 손 VW·CG 명단·데스크 사람은 빼고)은 그날 VW·CG 자동 뽑기(데스크·오전데·근무자·교차·3D·프리랜서)에서 뺌.
    //  부서 이동이 손 정근을 xr 명단으로 옮긴 사람이 범위 첫날 부서 풀(cgPool·vwPool)에 남아 CG 명단에도 또 뽑혀 두 번 셈(기여 2), VW 로 뽑히면 손 xr 명단이 사라졌음(D1) (11-29 r5)
    const _xrHold=new Set((_ps.xr||[]).filter(id=>{ const p=staffById(id); return !!p&&_okAvail(p)&&!isOnLeave(id,dateStr)&&![danjikOffId,danjikExitId,_dj2Off,_dj2Exit,...customIds,...presetRoleIds,...extraBlocked].includes(id)   // (11-29 r5)
      &&![...(_ps.vw?.workers||[]),_ps.vw?.desk,...(_ps.cg?.workers||[]),_ps.cg?.desk8,_ps.cg?.desk5,_ps.morningDesk].includes(id); }));   // (11-29 r5)
    // (11-29 r5) VW 쪽(VW데·근무자·교차 VW) 보류는 그날 보존 판에 그 xr 자리가 들어갈 틈이 있을 때만(평일 VW 목표 + CG 쪽 ≤ 하루 상한, 주말 틀 CG 쪽 ≤ CG 목표).
    //  앞 판 명단이 꽉 찬 날(생성 → VW→XR 부서 이동 → 다시 생성 = 손입력 없는 판)에 보류하면 앞 판 CG 를 못 빼 평일 VW 6/7·주말 CG 목표 넘침 → 그날은 고치기 전처럼 VW 로도 뽑힘. CG 쪽 보류(두 번 셈 막기)는 그대로 (11-29 r5)
    const _v0=_genVC(_ps,dateStr,targetSchedule[_prevDay1]||data.schedule[_prevDay1]||null), _xrHoldV=(tmplWE?_v0.cg<=cgTarget:vwTarget+_v0.cg<=(_sp?.cap??(s.wdDailyCap||s.dailyCap||22)))?_xrHold:new Set();   // (11-29 r5)
    // VW 데스크: WC<5 전용 풀 사용 (sortPool의 WC<4 캡에 막히지 않게)
    const _crewDay=(dow===6||dow===0)?new Set([...((dow===6?weekendDeskPlan[wk]?.crewSatVW:weekendDeskPlan[wk]?.crewSunVW)||[]),...((dow===6?weekendDeskPlan[wk]?.crewSatCG:weekendDeskPlan[wk]?.crewSunCG)||[])]):new Set();
    const _crewFirst=l=>_crewDay.size?[...l.filter(p=>_crewDay.has(p.id)),...l.filter(p=>!_crewDay.has(p.id))]:l;   // 그날 근무조 먼저
    const sVW=_crewFirst(sortPool(vwPool,dateStr,wk,[...blockedIds,..._xrHoldV],isHoliOrWE,tmplWE));   // 손 xr 명단 사람 빼고(11-29 r5, 틈 있는 날만 _xrHoldV)
    const _cgHand=new Set([...(_ps.cg?.workers||[]),_ps.cg?.desk8,_ps.cg?.desk5,_ps.morningDesk].filter(Boolean));   // (11-29 r4) 손·앞 판으로 CG 명단·데스크에 든 사람(VW 사람의 8데스 붓 등)은 VW데로 안 뽑음 — 두 명단에 들면 표는 CG 로 한 번만 셈(일요 VW 3/4)
    const vwDeskPool=vwPool.filter(p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_cgHand.has(p.id)&&!_xrHoldV.has(p.id)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&(tmplWE||!reservedForWeekend(p.id,wk))&&!(isHoliOrWE&&isProbation(p,dateStr)));   // (11-29 r5)
    let vwDeskCand=null;
    // 주말 틀: 예약 1순위 → 백업 2순위 → 우선순위 탐색
    if(tmplWE){
      const plan=weekendDeskPlan[wk]||{};
      vwDeskCand=vwDeskPool.find(p=>p.id===plan.vw)||vwDeskPool.find(p=>p.id===plan.vw2)||null;
    }
    if(!vwDeskCand) vwDeskCand=findDeskByPriority(vwDeskPool,dateStr,blockedIds);
    // 토요일: 예약 담당이 휴가 등으로 없으면 일요 데스크 보류자(vw2)도 토요 데스크로는 허용
    const _blkDesk=[...baseBlocked,...extraBlocked,...ilgeunHold];
    if(!vwDeskCand && dow===6){ const _rx=vwPool.filter(p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!_blkDesk.includes(p.id)&&!_cgHand.has(p.id)&&!_xrHoldV.has(p.id)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!isProbation(p,dateStr)); vwDeskCand=_rx.find(p=>p.id===weekendDeskPlan[wk]?.vw2)||findDeskByPriority(_rx,dateStr,_blkDesk); }   // 손 CG 명단·데스크 사람 말고(11-29 r4), 손 xr 명단 사람 말고(11-29 r5)
    // 마지막 수단: 전체 풀 (주말 포함, WC 무시)
    if(!vwDeskCand){
      const vwFull=vwPool.filter(p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_cgHand.has(p.id)&&!_xrHoldV.has(p.id)&&_cap(p.id)&&!(isHoliOrWE&&isProbation(p,dateStr)));   // 주 7일은 안 됨. 손 CG 명단·데스크 사람 말고(11-29 r4), 손 xr 명단 사람 말고(11-29 r5)
      vwDeskCand=findDeskByPriority(vwFull,dateStr,blockedIds);
    }
    if(tmplWE && vwDeskCand) weekendDeskCount[vwDeskCand.id]=(weekendDeskCount[vwDeskCand.id]||0)+1;
    // 수동 입력 보존: 스냅샷에 vw.desk/workers가 있으면 우선 사용
    const manualVwDesk = _prevSnap[dateStr]?.vw?.desk || null;
    const manualVwWorkers = _prevSnap[dateStr]?.vw?.workers || [];
    if (manualVwDesk) vwDeskCand = { id: manualVwDesk };
    const vwPicked=[...new Set([...(vwDeskCand?[vwDeskCand.id]:[]), ...manualVwWorkers])].filter(id=>!(_ilCvw&&id===_ilC));   // 'VW 사람 일/데'는 데스크 칸만(일근으로 셈, 11-29)
    if(isHoliOrWE) vwPicked.forEach(id=>_addIv(id,'work',dateStr));
    // (11-29 r4) 손·엑셀·앞 판 명단·데스크에 남았는데 근무표 칸(_genVC)은 안 세는 사람(그날 손 당직·당직2, 전날 당직 퇴근, 토요 조근, 휴가, VW2·정근2 칸, 계약 밖, 조근 부서) —
    //  생성기 명단엔 들어 인원이 찬 것으로 보였음(평일 VW 6/7·토 VW 3/4·CG 5/6) → 그 수만큼 목표를 올림. 셈은 _genVC 그대로, 오전데는 아래 원래 식(+1)이 셈
    const _uncE={vw:{workers:[]},cg:{workers:[]},xr:[],project:[],customCells:_ps.customCells,danjik:existingDanjik,danjik2:_ps.danjik2,satMorning:satPre}, _uncP={danjik:danjikExitId,danjik2:_dj2Exit};
    //  사람마다 생성기가 셈한 쪽(VW 명단·데스크 / CG 명단·데스크)과 표 셈(_genVC — 그 사람 명단·자리만 넣은 판)을 견줘, 생성기가 더 센 만큼만 올림(VW·CG 두 명단에 든 VW 사람 = 표는 CG 한 번)
    const _gAs=new Map(), _gA=(id,i)=>{ if(id) (_gAs.get(id)||_gAs.set(id,[0,0]).get(id))[i]=1; };
    [_ps.vw?.desk,...(_ps.vw?.workers||[])].forEach(id=>{ if(!(_ilCvw&&id===_ilC)) _gA(id,0); });
    [_ps.cg?.desk8,_ps.cg?.desk5,...(_ps.cg?.workers||[])].forEach(id=>{ if(id!==_ps.morningDesk&&!(_ilC&&!_ilCvw&&id===_ilC)) _gA(id,1); });
    let _uVW=0, _uCG=0;
    _gAs.forEach(([a,b],id)=>{ const x=Object.assign({},_uncE);
      if(typeof _comboOk==='function'&&_comboOk(_ps.customCells?.[id]?.parts)){ ['vw','cg'].forEach(k=>{ if((_ps[k]?.workers||[]).includes(id)) x[k]={workers:[id]}; }); ['xr','project'].forEach(f=>{ if((_ps[f]||[]).includes(id)) x[f]=[id]; }); }   // 복합 근무 칸 사람은 끝의 다시 넣기가 정한 그대로(데스크는 명단 없이 데스크 칸만, 내려 앉으면 그 명단·xr·PJ 명단)
      else { if(a) x.vw={workers:[id]}; if(b) x.cg={workers:[id]}; }   // 데스크도 생성기 명단에 들어감
      ['weekday8jin','weekday8jin2','weekend8jin','weekend8jin2','newsOh','newsOh2','ilgeun'].forEach(k=>{ if(_ps[k]===id) x[k]=id; });   // 표는 8진·뉴.오 자리는 당직 퇴근이어도 셈
      const v=_genVC(x,dateStr,_uncP); _uVW+=a-v.vw; _uCG+=b-v.cg; });   // 표가 다른 쪽으로 세면(퇴근 날 'X/VW' CG 사람 = 자리로 CG) 그쪽 목표는 줄임
    _uVW=Math.max(0,_uVW);   // VW 목표는 올리기만(줄이면 평일 VW 7 아래로 — 다른 쪽 셈은 CG 목표가 맞춤)
    vwTarget+=_uVW;
    // 앞 단계(데스크 단계의 8진·뉴.오 등)·손입력으로 CG 쪽에 이미 들어간 사람 — VW 명단에 또 넣지 않음(예전엔 단계별 생성에서 교차 VW로 두 명단 중복)
    const _preCG=new Set([...(_prevSnap[dateStr]?.cg?.workers||[]),_prevSnap[dateStr]?.cg?.desk8,_prevSnap[dateStr]?.cg?.desk5,_prevSnap[dateStr]?.morningDesk].filter(Boolean));
    for (const p of sVW) { if(vwPicked.length>=vwTarget) break; if(!vwPicked.includes(p.id) && !_preCG.has(p.id) && !(isHoliOrWE&&_meets(p.id,'work',dateStr))) { vwPicked.push(p.id); if(isHoliOrWE)_addIv(p.id,'work',dateStr); } }
    // VW 부족 시 canVW 교차 지원 인원 보충
    if (vwPicked.length < vwTarget) {
      const crossVW = data.staff
        .filter(p=>p.canVW&&p.dept!=='VW'&&_okAvail(p)&&!_rsv(p.id)&&!_genDesk(p)&&!p.morningDeskPriority&&!isOnLeave(p.id,dateStr)&&!vwPicked.includes(p.id)&&!_preCG.has(p.id)&&!_xrHoldV.has(p.id)&&!blockedIds.includes(p.id)&&!(isHoliOrWE&&isProbation(p,dateStr))&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1))   // 손 xr 명단 사람 말고(11-29 r5, 틈 있는 날만 _xrHoldV)
        .sort((a,b)=>(workDays[a.id]||0)-(workDays[b.id]||0));
      for (const p of crossVW) { if(vwPicked.length>=vwTarget) break; if(isHoliOrWE&&_meets(p.id,'work',dateStr))continue; vwPicked.push(p.id); if(isHoliOrWE)_addIv(p.id,'work',dateStr); }
    }
    // CG pool (주말은 오전데 전담·데스크1 제외)
    const cgPoolFiltered = tmplWE
      ? cgPool.filter(p=>!p.morningDeskPriority && _genDesk(p)!==1)
      : cgPool;
    const sCG=_crewFirst(sortPool(cgPoolFiltered,dateStr,wk,[...blockedIds,...vwPicked,..._xrHold],isHoliOrWE,tmplWE));   // VW로 이미 들어간 사람은 CG에서 다시 안 뽑음, 손 xr 명단 사람도(11-29 r5)
    // 오전데 배정 (평일만) — CG 데스크보다 먼저 정함: 오전데 사람은 5데스·8데스에서 빠짐(사람 근무표 0/105일 겹침). cgPicked 초기화 전에 확정하여 workers에 포함 보장
    let morningDeskAssign = _prevSnap[dateStr]?.morningDesk || null;
    if (!isHoliOrWE && !morningDeskAssign) {
      const mdAll = data.staff
        .filter(p=>p.morningDeskPriority&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!(data.draft?.newLeaves?.[dateStr]||[]).includes(p.id)&&!blockedIds.includes(p.id)&&!vwPicked.includes(p.id)&&!_xrHold.has(p.id)&&_cap(p.id))   // 손 xr 명단 사람 말고(11-29 r5)
        .sort((a,b)=>(a.morningDeskPriority||9)-(b.morningDeskPriority||9));
      const mdCand = mdAll.filter(p=>getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!_rsv(p.id));   // 순위 지키되 주 5일 안 사람 먼저, 없으면 주 6일까지
      if (mdCand.length || mdAll.length) morningDeskAssign = (mdCand[0]||mdAll[0]).id;
    }
    if (isHoliOrWE) morningDeskAssign = null;
    // CG 데스크 배정 (WC<5 전용 풀 사용)
    let cgDesk8=null, cgDesk5=null;
    if (!tmplWE) {
      // 평일 틀: 1순위→8데스, 2순위→5데스(8뉴스 2번 데스크) (WC<5 보장)
      const _dOk=p=>_genDesk(p)>=1&&_genDesk(p)<=5&&p.id!==morningDeskAssign&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!vwPicked.includes(p.id)&&!_xrHold.has(p.id), _byPri=(x,y)=>_genDesk(x)-_genDesk(y);   // 손 xr 명단 사람 말고(11-29 r5)
      const deskCands=cgPool.filter(p=>_dOk(p)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!reservedForWeekend(p.id,wk)).sort(_byPri);
      // fallback: WC·연속 무시
      const deskCandsFull=cgPool.filter(p=>_dOk(p)&&_cap(p.id)).sort(_byPri);   // 주 7일은 안 됨
      cgDesk8=(deskCands[0]||deskCandsFull[0])||null;
      cgDesk5=deskCands.find(p=>p!==cgDesk8)||deskCandsFull.find(p=>p!==cgDesk8)||null;   // 8데스와 같은 사람 안 됨
      if(cgDesk8&&cgDesk5&&(_genDesk(cgDesk5)||9)<(_genDesk(cgDesk8)||9)){ const _t=cgDesk8; cgDesk8=cgDesk5; cgDesk5=_t; }   // 순위 높은 사람이 8데스(예비 풀에서 온 2순위가 5데스로 가던 역전)
    } else {
      // 주말: 2/3순위 WC<5 우선, 없으면 전체 풀
      let wkDeskCands=cgPool.filter(p=>((_genDesk(p)>=2&&_genDesk(p)<=5)||p.morningDeskPriority===1)&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!vwPicked.includes(p.id)&&!_xrHold.has(p.id)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!isProbation(p,dateStr));   // 손 xr 명단 사람 말고(11-29 r5, 아래 둘도)
      if(!wkDeskCands.length) wkDeskCands=cgPool.filter(p=>((_genDesk(p)>=2&&_genDesk(p)<=5)||p.morningDeskPriority===1)&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!vwPicked.includes(p.id)&&!_xrHold.has(p.id)&&!isProbation(p,dateStr)&&_cap(p.id));   // (11-29 r5)
      // 토요일: 그래도 없으면 일요 데스크 보류자(cg2)도 토요 데스크로는 허용
      if(!wkDeskCands.length && dow===6) wkDeskCands=cgPool.filter(p=>((_genDesk(p)>=2&&_genDesk(p)<=5)||p.morningDeskPriority===1)&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!_blkDesk.includes(p.id)&&!vwPicked.includes(p.id)&&!_xrHold.has(p.id)&&!isProbation(p,dateStr)&&_cap(p.id));   // (11-29 r5)
      if(wkDeskCands.length){
        const plan=weekendDeskPlan[wk]||{};
        cgDesk8=wkDeskCands.find(p=>p.id===plan.cg)||wkDeskCands.find(p=>p.id===plan.cg2)||shuffleSort(wkDeskCands,p=>(weekendDeskCount[p.id]||0))[0];
        weekendDeskCount[cgDesk8.id]=(weekendDeskCount[cgDesk8.id]||0)+1;
        // 특정일 'CG 데스크 2명' 지정 시 5데스도 배정 (휴일/주말 기본은 8데스 1명)
        if (_sp?.deskPair) {
          const rest = wkDeskCands.filter(p=>p.id!==cgDesk8.id);
          cgDesk5 = shuffleSort(rest, p=>(weekendDeskCount[p.id]||0))[0] || null;
          if (cgDesk5) weekendDeskCount[cgDesk5.id]=(weekendDeskCount[cgDesk5.id]||0)+1;
        }
      }
    }
    // XR·Project 먼저 배정 (CG 총계에 포함되므로 CG 목표 계산 전에 확정)
    const projectPicked=isHoliOrWE?[]:projectPool.filter(p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&getWC(p.id,wk)<5&&!vwPicked.includes(p.id)&&!_preCG.has(p.id)&&!_xrHold.has(p.id)).map(p=>p.id);   // 손으로 CG 명단·데스크에 넣은 사람은 PJ 명단에 또 안 넣음(두 줄, 11-29 r3), 손·엑셀 xr 명단에 남을 사람(그날 XR 로 옮긴 PJ 사람)도(11-29 r5 — xr·PJ 두 명단, 주 근무일 2)
    // XR 배정: 평일은 예약 휴식자 제외, 주말은 이번 주 예약 XR을 토·일로 분배
    let xrPicked;
    // (11-29 r4) 손·엑셀·앞 판 xr 명단(엑셀 일요 XR 정근 등)은 VW·CG 명단처럼 남김 — 예전엔 주말은 주 초 XR 예약만, 평일은 주 5일 등에 걸리면 빠져 엑셀 일요 XR 정근이 다시 생성 뒤 사라졌음.
    //  손입력 칸(복합 근무 포함)·휴가·그날 역할·당직 퇴근/비번인 사람과 VW·CG 명단에 든 사람은 빼고. 주말 하루만 규칙(weekendBlock)은 손으로 정한 것이라 안 봄
    const _mXr=(_ps.xr||[]).filter(id=>{ const p=staffById(id); return !!p&&_okAvail(p)&&!isOnLeave(id,dateStr)&&![danjikOffId,danjikExitId,_dj2Off,_dj2Exit,...customIds,...presetRoleIds,...extraBlocked].includes(id)&&!vwPicked.includes(id)&&!_preCG.has(id); });
    if(tmplWE){
      const plan=weekendDeskPlan[wk]?.xr||[];
      const avail=plan.filter(id=>_okAvail(staffById(id))&&!isOnLeave(id,dateStr)&&getWC(id,wk)<5&&!blockedIds.includes(id)&&!weekendBlock.includes(id)&&!_meets(id,'work',dateStr)&&!isProbation(staffById(id),dateStr)&&!vwPicked.includes(id)&&!_preCG.has(id));   // 손으로 VW·CG 명단에 넣은 XR 사람은 xr 명단에 또 안 넣음(두 번 셈, 11-29 r3)
      // 토요일엔 예약 XR 절반, 일요일엔 나머지(토요일 근무자는 weekendBlock으로 자동 제외)
      // 토요일엔 예약 XR 일부, 일요일엔 나머지(토요일 근무자는 weekendBlock으로 자동 제외). 주마다 토·일 몫을 번갈아 → 1명이면 격주로 토/일
      const _wIdx=Math.floor((Math.round(new Date(dateStr+'T00:00:00').getTime()/864e5)+3)/7);
      const _satN=(_wIdx%2===0)?Math.ceil(avail.length/2):Math.floor(avail.length/2);
      xrPicked = [...new Set([..._mXr, ...((dow===6) ? avail.slice(0, _satN) : avail)])];   // 손·엑셀·앞 판 xr 명단 사람은 그대로(11-29 r4)
      xrPicked.forEach(id=>_addIv(id,'work',dateStr));
    } else {
      xrPicked=[...new Set([..._mXr, ...xrPool.filter(p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&getWC(p.id,wk)<5&&!blockedIds.includes(p.id)&&!consecBlocked(p.id,_prevDay1)&&!reservedForWeekend(p.id,wk)&&!vwPicked.includes(p.id)&&!_preCG.has(p.id)).map(p=>p.id)])];   // 손으로 CG 명단에 넣은 XR 사람(CG대 등)은 xr 명단에 또 안 넣음(두 번 셈, 11-29 r3), 손 xr 명단은 그대로(11-29 r4)
    }
    const sportsPicked=targetSchedule[dateStr]?.sports||[];

    // CG 유효 목표: 당일 최대 인원(평일/토/일 구분)에서 VW·XR·Project를 뺀 나머지
    const dailyCap = _sp?.cap ?? (tmplWE
      ? (dow!==0 ? (s.satDailyCap||s.dailyCap||11) : (s.sunDailyCap||s.dailyCap||11))
      : (s.wdDailyCap||s.dailyCap||22));
    const effectiveCgTarget = tmplWE
      ? Math.max(0, cgTarget-xrPicked.length-(_ilD&&!_ilVW?1:0)-_cxCG)+_uCG   // 주말 틀: 근무표 칸 셈 — XR·CG 쪽 일근은 CG 인원에 들어감, 명단 밖 복합 근무 CG 쪽도(11-29 r4), 명단에 남았는데 표가 안 세는 사람만큼 더(_uCG, 11-29 r4)
      : _sp?.cg!=null ? _sp.cg+_uCG : (Math.max(
          (cgDesk8?1:0)+(cgDesk5?1:0),
          // 하루 인원 = 근무표 "당일" 칸·엑셀 합계와 같은 셈: VW + CG + XR, 오전데·평일 PJ는 빼고 셈(10월 엑셀 평일 20~21명)
          dailyCap - vwPicked.length - xrPicked.length - (isHoliOrWE ? projectPicked.length : 0) + (morningDeskAssign ? 1 : 0) - (_ilWd ? 1 : 0) - _cxL.length   // 명단 밖 복합 근무 사람(VW 쪽은 VW 목표에서 이미 뺌, 11-29 r4)
            + _uVW + _uCG   // 명단에 남았는데 표가 안 세는 사람(당직·퇴근·토조 등, 11-29 r4)은 인원에서 빼고 셈
        ));

    // 수동 입력 보존: 스냅샷에 cg.desk8/desk5/workers가 있으면 우선 사용
    const manualCgDesk8 = _prevSnap[dateStr]?.cg?.desk8 || null;
    const manualCgDesk5 = _prevSnap[dateStr]?.cg?.desk5 || null;
    const manualCgWorkers = _prevSnap[dateStr]?.cg?.workers || [];
    if (manualCgDesk8) cgDesk8 = { id: manualCgDesk8 };
    if (manualCgDesk5) cgDesk5 = { id: manualCgDesk5 };
    if (cgDesk8 && cgDesk5 && cgDesk8.id===cgDesk5.id) {   // 손으로 정한 데스크와 자동 데스크가 같은 사람 → 자동 쪽을 다른 순위자로
      const _x=cgDesk8.id, _alt=(tmplWE?[2,3,4,5]:[1,2,3,4,5]).map(pri=>cgPool.find(p=>_genDesk(p)===pri&&p.id!==_x&&p.id!==morningDeskAssign&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!vwPicked.includes(p.id)&&!_xrHold.has(p.id)&&_cap(p.id)&&!(isHoliOrWE&&isProbation(p,dateStr)))).filter(Boolean);   // 손 xr 명단 사람 말고(11-29 r5)
      const _a=_alt.find(p=>getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1))||_alt[0]||null;
      if (manualCgDesk5 && !manualCgDesk8) cgDesk8=_a; else cgDesk5=_a;
    }
    const cgPicked=[...new Set([cgDesk8?.id, cgDesk5?.id, morningDeskAssign, ...manualCgWorkers].filter(Boolean))].filter(id=>!(_ilC&&!_ilCvw&&id===_ilC));   // 'CG 사람 일/데'는 8데스크 칸만(일근으로 셈, 11-29)
    if(isHoliOrWE) cgPicked.forEach(id=>_addIv(id,'work',dateStr));
    for (const p of sCG) { if(cgPicked.length>=effectiveCgTarget) break; if(!cgPicked.includes(p.id) && !vwPicked.includes(p.id) && !(isHoliOrWE&&_meets(p.id,'work',dateStr))) { cgPicked.push(p.id); if(isHoliOrWE)_addIv(p.id,'work',dateStr); } }
    // CG 부족 시 canCG 교차 지원 인원 보충
    if (cgPicked.length < effectiveCgTarget) {
      const crossCG = data.staff
        .filter(p=>p.canCG&&p.dept!=='CG'&&_okAvail(p)&&!_rsv(p.id)&&!isOnLeave(p.id,dateStr)&&!cgPicked.includes(p.id)&&!vwPicked.includes(p.id)&&!xrPicked.includes(p.id)&&!projectPicked.includes(p.id)&&!sportsPicked.includes(p.id)&&!blockedIds.includes(p.id)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!(isHoliOrWE&&isProbation(p,dateStr)))
        .sort((a,b)=>(workDays[a.id]||0)-(workDays[b.id]||0));
      for (const p of crossCG) { if(cgPicked.length>=effectiveCgTarget) break; if(isHoliOrWE&&_meets(p.id,'work',dateStr))continue; cgPicked.push(p.id); if(isHoliOrWE)_addIv(p.id,'work',dateStr); }
    }
    // 3D가능 최소 2명 보장 (평일 틀, effectiveCgTarget 범위 내)
    if (!tmplWE) {
      const cur3D = cgPicked.filter(id=>staffById(id)?.can3D);
      if (cur3D.length < 2) {
        const need = 2 - cur3D.length;
        const extra3D = data.staff
          .filter(p=>p.can3D&&p.dept==='CG'&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!cgPicked.includes(p.id)&&!vwPicked.includes(p.id)&&!xrPicked.includes(p.id)&&!blockedIds.includes(p.id)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!(isHoliOrWE&&isProbation(p,dateStr)))   // 그날 xr 명단 사람 말고(11-29 r5)
          .sort((a,b)=>((_rsv(a.id)?1:0)-(_rsv(b.id)?1:0))||((workDays[a.id]||0)-(workDays[b.id]||0)));   // 주말 예약자(그날 쉬는 날)는 다른 3D 가능자가 없을 때만 — 평일 3D 2명은 꼭 필요
        // 인원 목표가 이미 찼으면 3D 아닌 일반 근무자(데스크·오전데·보존 칸 빼고 마지막에 뽑힌 사람)와 바꿈 — 평일 총인원(21명)이 넘지 않게
        const _fix3=new Set([cgDesk8?.id,cgDesk5?.id,morningDeskAssign,...manualCgWorkers].filter(Boolean));
        for (let i=0;i<need&&i<extra3D.length;i++){
          if(cgPicked.length>=effectiveCgTarget){
            let j=cgPicked.length-1; while(j>=0&&(_fix3.has(cgPicked[j])||staffById(cgPicked[j])?.can3D)) j--;
            if(j>=0){ const q=cgPicked[j]; if(isHoliOrWE&&_avoidIv[q]) _avoidIv[q].pop(); cgPicked.splice(j,1,extra3D[i].id); continue; }
          }
          cgPicked.push(extra3D[i].id);
        }
      }
    }
    // 프리랜서 평일 근무 보장: 목표 인원 미달 시에만 추가 (목표 초과 방지). 그날 xr 명단 사람은 말고(11-29 r5 — 손 xr 명단 VW·CG 프리랜서가 두 명단)
    if (!tmplWE) {
      vwPool.filter(p=>p.employmentType==='freelancer'&&!_rsv(p.id)&&!isDispatched(p,dateStr)&&!vwPicked.includes(p.id)&&!cgPicked.includes(p.id)&&!xrPicked.includes(p.id)&&!blockedIds.includes(p.id)&&!(isHoliOrWE&&isProbation(p,dateStr))&&!consecBlocked(p.id,_prevDay1)&&!isOnLeave(p.id,dateStr)&&isContractActive(p,dateStr)&&getWC(p.id,wk)<5&&(weekdayCount[p.id]||0)<(freelancerWeekdayTarget[p.id]??weekdaysInMonth)).forEach(p=>{if(vwPicked.length<vwTarget)vwPicked.push(p.id);});   // (11-29 r5)
      cgPool.filter(p=>p.employmentType==='freelancer'&&!_rsv(p.id)&&!isDispatched(p,dateStr)&&!cgPicked.includes(p.id)&&!vwPicked.includes(p.id)&&!xrPicked.includes(p.id)&&!blockedIds.includes(p.id)&&!(isHoliOrWE&&isProbation(p,dateStr))&&!consecBlocked(p.id,_prevDay1)&&!isOnLeave(p.id,dateStr)&&isContractActive(p,dateStr)&&getWC(p.id,wk)<5&&(weekdayCount[p.id]||0)<(freelancerWeekdayTarget[p.id]??weekdaysInMonth)).forEach(p=>{if(cgPicked.length<effectiveCgTarget)cgPicked.push(p.id);});   // (11-29 r5)
    }
    // ── 8진·뉴.오: 근무자를 세기 전에 정함. 사람 근무표처럼 '그날 근무자 안의 한 명'(엑셀 VW 7·CG 14 합계에 포함) ──
    // 그날 데스크·오전데·당직·퇴근·비번·손입력 칸인 사람은 제외. 근무자 명단에 없으면 같은 부서 일반 근무자 1명과 자리를 바꿈(인원 유지)
    const _deskIds=new Set([vwDeskCand?.id, cgDesk8?.id, cgDesk5?.id, morningDeskAssign].filter(Boolean));
    const _fixedIds=new Set([..._deskIds, ...manualVwWorkers, ...manualCgWorkers]);
    const _inLists=id=>vwPicked.includes(id)||cgPicked.includes(id)||xrPicked.includes(id)||projectPicked.includes(id)||sportsPicked.includes(id);
    const _freeOk=p=>_inLists(p.id) || (_okAvail(p) && !_rsv(p.id) && getWC(p.id,wk)<5 && !consecBlocked(p.id,_prevDay1) && !(isHoliOrWE&&isProbation(p,dateStr)));
    const _swapIn=(id)=>{
      if(!id || _inLists(id)) return;
      const p=staffById(id); const dpt=((typeof deptOn==='function'?deptOn(p,dateStr):p?.dept)||'').toUpperCase();
      // VW·CG가 아닌 부서는 근무자와 바꾸지 않고 그 부서 명단에 넣음(근무일·주말 기록에 들어가게)
      if(dpt==='XR'){ if(!xrPicked.includes(id)) xrPicked.push(id); return; }
      if(dpt==='PROJECT'){ if(!projectPicked.includes(id)) projectPicked.push(id); return; }
      if(dpt!=='VW' && dpt!=='CG'){ countWork(id); if(dow===0||dow===6){ (weekendWorked[wk]=weekendWorked[wk]||new Set()).add(id); } return; }
      const list = dpt==='VW' ? vwPicked : cgPicked;
      const n3d = list.filter(x=>staffById(x)?.can3D).length;
      for(let j=list.length-1;j>=0;j--){
        const q=list[j]; if(_fixedIds.has(q)) continue;
        if(!tmplWE && staffById(q)?.can3D && n3d<=2) continue;   // 3D 최소 2명 유지
        list.splice(j,1,id); return;
      }
      list.push(id);   // 바꿀 일반 근무자가 없으면 추가
    };
    // 평일 8진 (평일 틀, canWeekday8jin 직원, 공평 순환, 주 1회 제한)
    const _no8XR=p=>String(deptOn(p,dateStr)||'').toUpperCase()!=='XR';   // XR 부서(그날 기준)는 8진 안 맡음 — 8진 표시가 남아 있어도
    let weekday8jinAssign = _prevSnap[dateStr]?.weekday8jin || null;
    if (!weekday8jinAssign && !tmplWE && weekday8jinPool.length > 0) {
      if (!weekday8jinWeekDone[wk]) weekday8jinWeekDone[wk] = new Set();
      const weekDone = weekday8jinWeekDone[wk];
      const _ok=p=>!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_deskIds.has(p.id)&&isContractActive(p,dateStr)&&_freeOk(p)&&!(dow===5&&weekendDeskPlan[wk]?.sat===p.id);   // 금요일엔 토요 조근 예약자 제외
      // 이번 주 미배정자 우선, 없으면 전체 허용. 같은 횟수면 이미 그날 근무자인 사람 우선
      const _m8=p=>!(isHoliOrWE&&!_inLists(p.id)&&_meets(p.id,'work',dateStr));   // 평일 틀 공휴일: 만나면 안 되는 쌍
      let cand = weekday8jinPool.filter(p=>_ok(p)&&!weekDone.has(p.id)&&_no8XR(p)&&_m8(p));
      // 한 사람 주 1회는 지킴(같은 주 두 번 없음): 후보가 없으면 '주 5일·연속' 같은 부드러운 규칙만 풀고(주 6일까지), 그래도 없으면 비워 두고 재시도
      if (!cand.length) cand = weekday8jinPool.filter(p=>_no8XR(p)&&_m8(p)&&!weekDone.has(p.id)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_deskIds.has(p.id)&&_okAvail(p)&&(_inLists(p.id)||_cap(p.id))&&!(dow===5&&weekendDeskPlan[wk]?.sat===p.id));
      const sorted = shuffleSort(cand, p=>(_gW8[p.id]||0)*100+(weekday8jinCount[p.id]||0)*2+(_inLists(p.id)?0:1));
      if (sorted.length) {
        weekday8jinAssign = sorted[0].id;
        weekday8jinCount[sorted[0].id]=(weekday8jinCount[sorted[0].id]||0)+1;
        weekDone.add(sorted[0].id);
      }
    }
    if (weekday8jinAssign && !tmplWE) { if(isHoliOrWE&&!_inLists(weekday8jinAssign)) _addIv(weekday8jinAssign,'work',dateStr); _swapIn(weekday8jinAssign); }
    if (weekday8jinAssign) { _fixedIds.add(weekday8jinAssign); if(!tmplWE) _gW8[weekday8jinAssign]=(_gW8[weekday8jinAssign]||0)+1; }   // 다음 뉴.오 바꿔 넣기에서 밀려나지 않게(예전엔 명단에서 빠져 근무일로 안 셈)
    // 뉴.오 (평일, 공휴일 아님 — 사람 근무표는 공휴일에 뉴.오 없음, canNewsOh 프리랜서, 한 사람 주 1회)
    let newsOhAssign = _prevSnap[dateStr]?.newsOh || null;
    if (newsOhAssign) (newsOhWeekDone[wk]=newsOhWeekDone[wk]||new Set()).add(newsOhAssign);   // 미리 정해진 뉴.오(손입력·복합 근무)도 그 주 1회로 셈(11-29)
    const _ns2 = _prevSnap[dateStr]?.newsOh2 || null;   // 수동 입력한 뉴.오2(교육)는 자동 뉴.오 후보에서 제외
    if (!newsOhAssign && !isHoliOrWE && newsOhPool.length > 0) {
      if (!newsOhWeekDone[wk]) newsOhWeekDone[wk] = new Set();
      const nDone = newsOhWeekDone[wk];
      const _ok=p=>!isOnLeave(p.id,dateStr)&&p.id!==_ns2&&p.id!==weekday8jinAssign&&!_mXr.includes(p.id)&&!blockedIds.includes(p.id)&&!_deskIds.has(p.id)&&isContractActive(p,dateStr)&&_freeOk(p)&&!(dow===5&&weekendDeskPlan[wk]?.sat===p.id);   // 손·엑셀·앞 판 xr 명단에 남은 사람(_mXr)은 뉴.오로 안 뽑음 — 뽑히면 끝의 _sl 이 xr 에서 빼 손 정근이 뉴.오로 바뀜(D1) (11-29 r5)
      let cand = newsOhPool.filter(p=>_ok(p)&&!nDone.has(p.id));
      if (!cand.length) cand = newsOhPool.filter(_ok);
      const sorted = shuffleSort(cand, p=>(_gNo[p.id]||0)*100+((newsOhCount[p.id]||0)+(jogeunSubCount[p.id]||0))*2+(_inLists(p.id)?0:1));   // #2: 평일 조근 대체자는 뉴.오 후순위
      if (sorted.length) { newsOhAssign=sorted[0].id; newsOhCount[sorted[0].id]=(newsOhCount[sorted[0].id]||0)+1; nDone.add(sorted[0].id); }
    }
    if (newsOhAssign && !isHoliOrWE) _swapIn(newsOhAssign);
    if (newsOhAssign) { _fixedIds.add(newsOhAssign); if(!isHoliOrWE) _gNo[newsOhAssign]=(_gNo[newsOhAssign]||0)+1; }
    // 주말 8진 (주말 틀 — 토·일, 설·추석 같은 주말 편성 공휴일, 토·일 공휴일 포함. canWeekend8jin 프리랜서, 공평 순환)
    let weekend8jinAssign = _prevSnap[dateStr]?.weekend8jin || null;
    if (!weekend8jinAssign && tmplWE && weekend8jinPool.length > 0) {
      const _ok=p=>!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&!_deskIds.has(p.id)&&isContractActive(p,dateStr)&&!(isHoliOrWE&&_meets(p.id,'work',dateStr))&&_freeOk(p);
      const cand = weekend8jinPool.filter(p=>_ok(p)&&_no8XR(p)&&String(deptOn(p,dateStr)||'')!=='조근');   // 조근조는 주말 8진 안 맡음
      const _fNo=dow===6?(targetSchedule[_prevDay1]||data.schedule[_prevDay1]||{}).newsOh:null;   // 금요 뉴.오 → 토요 8진(같은 횟수 안에서 앞으로)
      const sorted = shuffleSort(cand, p=>(_gE8[p.id]||0)*100+(weekend8jinCount[p.id]||0)*2+(_inLists(p.id)?0:1)-(_fNo&&p.id===_fNo?50:0));
      if (sorted.length) { weekend8jinAssign=sorted[0].id; weekend8jinCount[sorted[0].id]=(weekend8jinCount[sorted[0].id]||0)+1; _addIv(weekend8jinAssign,'work',dateStr); }
    }
    if (weekend8jinAssign && tmplWE) { _swapIn(weekend8jinAssign); _gE8[weekend8jinAssign]=(_gE8[weekend8jinAssign]||0)+1; }
    // 평일 인원 하한(20명, 하루 상한이 더 작으면 상한): 주말 예약·주 5일·연속 같은 '부드러운' 규칙 때문에 모자라면 주 6일 안(하드)에서 채움
    //  — 사용자: "21명이 20명까지 줄어도 되지만 주 7일은 안 됨". 주말 예약자는 맨 나중, VW는 VW 목표 안에서만
    if (!tmplWE) {
      const _floor=Math.min(dailyCap,20);
      const _wp=weekendDeskPlan[wk]||{}, _planIds=new Set([_wp.vw,_wp.vw2,_wp.cg,_wp.cg2,_wp.dj,_wp.dj2,...(_wp.crew||[])].filter(Boolean));
      // 토요 조근·일근 예약자는 대신할 사람이 적어 여기서 안 씀(토요 조근이 비던 것)
      const _ok=p=>p.id!==_wp.sat&&!_rsv(p.id)&&!_inLists(p.id)&&p.id!==weekday8jinAssign&&p.id!==newsOhAssign&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&_cap(p.id)&&!(isHoliOrWE&&(isProbation(p,dateStr)||_meets(p.id,'work',dateStr)));
      const _tier=p=>p.id===_wp.ilgeun?3:((getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1)&&!_rsv(p.id))?0:(_planIds.has(p.id)?2:1));   // 일근 예약자는 맨 마지막(일근은 6일째·돌림으로도 채워짐)
      const _byTier=([a],[b])=>(_tier(a)-_tier(b))||(getWC(a.id,wk)-getWC(b.id,wk))||((workDays[a.id]||0)-(workDays[b.id]||0));
      // 근무표 "당일" 칸과 같은 셈(오전데·평일 PJ 제외)
      let _tot=vwPicked.length+cgPicked.length-(morningDeskAssign&&cgPicked.includes(morningDeskAssign)?1:0)+xrPicked.length+(isHoliOrWE?projectPicked.length:0)+(_ilWd?1:0)+_cxL.filter(([id])=>!_inLists(id)).length-_uVW-_uCG;   // 명단 밖 평일 일근도(11-29), 명단 밖 복합 근무 사람도(xr·PJ 명단에 더해진 첫째 자리 XR·PJ 사람은 이미 셈, 11-29 r4), 명단에 남았는데 표가 안 세는 사람은 빼고(11-29 r4)
      // VW 목표(7명) 먼저 — 사람 근무표는 평일 VW 7명 고정(39/39주). 하루 상한을 넘으면 CG 일반 근무자 1명과 바꿈(3D 2명·데스크·8진·뉴오는 유지)
      if (vwPicked.length<vwTarget) {
        const _vc=[...vwPool.filter(_ok),...data.staff.filter(p=>p.canVW&&deptOn(p,dateStr)!=='VW'&&!_genDesk(p)&&!p.morningDeskPriority&&_ok(p))].map(p=>[p]).sort(_byTier);
        for (const [p] of _vc) {
          if (vwPicked.length>=vwTarget) break;
          if (_inLists(p.id)) continue;
          if (isHoliOrWE&&_meets(p.id,'work',dateStr)) continue;   // 앞에서 넣은 사람과 만나면 안 되는 쌍
          if (_tot>=dailyCap) {
            const n3d=cgPicked.filter(x=>staffById(x)?.can3D).length;
            let j=cgPicked.length-1; while(j>=0&&(_fixedIds.has(cgPicked[j])||(staffById(cgPicked[j])?.can3D&&n3d<=2))) j--;
            if (j<0) break;
            const q=cgPicked[j]; if(isHoliOrWE&&_avoidIv[q]) _avoidIv[q].pop(); cgPicked.splice(j,1); _tot--;
          }
          vwPicked.push(p.id); _tot++; if (isHoliOrWE) _addIv(p.id,'work',dateStr);
        }
      }
      if (_tot<_floor && _sp?.cg==null) {   // 특정일에 CG 인원을 정했으면 그 수를 따름(CG로 채우지 않음)
        const _fc=[...cgPoolFiltered.filter(_ok).map(p=>[p,'cg']),...data.staff.filter(p=>p.canCG&&deptOn(p,dateStr)!=='CG'&&_ok(p)).map(p=>[p,'cg']),...vwPool.filter(_ok).map(p=>[p,'vw'])].sort(_byTier);
        for (const [p,to] of _fc) {
          if (_tot>=_floor) break;
          if (_inLists(p.id)) continue;
          if (isHoliOrWE&&_meets(p.id,'work',dateStr)) continue;
          if (to==='vw') { if (vwPicked.length>=vwTarget) continue; vwPicked.push(p.id); } else cgPicked.push(p.id);
          _tot++; if (isHoliOrWE) _addIv(p.id,'work',dateStr);
        }
      }
      // (11-29 r4) 하루 상한: 손·앞 판 명단이 이미 많은 날(생성 뒤 다른 부서 지원 'X/CG'·CG대 붓 등을 넣고 다시 생성) 위에서 VW 목표·XR 을 채우다 상한을 넘으면
      //  이번에 새로 뽑은 일반 근무자를 뺌(CG → XR → VW 차례) — 손·앞 판 명단·데스크·오전데·8진·뉴.오·3D 2명은 그대로. 예전엔 당일 23/22. 특정일 CG 인원을 정한 날은 그 수를 따름
      if (_tot>dailyCap && _sp?.cg==null) {
        const _man=new Set([...manualVwWorkers,...manualCgWorkers,manualVwDesk,manualCgDesk8,manualCgDesk5,...(_ps.xr||[])].filter(Boolean));
        const _drop=(l,can)=>{ for(let j=l.length-1;j>=0&&_tot>dailyCap;j--){ const q=l[j]; if(_fixedIds.has(q)||_man.has(q)||q===morningDeskAssign||!can(q)) continue; if(isHoliOrWE&&_avoidIv[q]) _avoidIv[q].pop(); l.splice(j,1); _tot--; } };
        _drop(cgPicked, q=>!(staffById(q)?.can3D&&cgPicked.filter(x=>staffById(x)?.can3D).length<=2));
        _drop(xrPicked, ()=>true);
        _drop(vwPicked, ()=>true);
      }
    }
    // 주말 틀 인원 하한: 근무조로 못 채우면(휴가·당직 등) 그 주 5일 안인 사람으로 더 채움(6일째는 안 씀 — 사람 근무표도 주 6일 5% 안팎). 연속 6일째는 맨 뒤
    if (tmplWE) {
      const _okW=p=>!_inLists(p.id)&&p.id!==weekend8jinAssign&&_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!blockedIds.includes(p.id)&&getWC(p.id,wk)<5&&!isProbation(p,dateStr)&&!_meets(p.id,'work',dateStr)&&!p.morningDeskPriority;
      const _tW=p=>(getWC(p.id,wk)<5?0:1)+(consecBlocked(p.id,_prevDay1)?2:0);
      const _ordW=l=>shuffleSort(l,p=>_tW(p)*10000+(holidayWorkCount[p.id]||0)*100+(workDays[p.id]||0));
      if (vwPicked.length<vwTarget) for (const p of _ordW(vwPool.filter(_okW))) { if (vwPicked.length>=vwTarget) break; if (_inLists(p.id)) continue; vwPicked.push(p.id); _addIv(p.id,'work',dateStr); }
      if (cgPicked.length<effectiveCgTarget) for (const p of _ordW(cgPoolFiltered.filter(_okW))) { if (cgPicked.length>=effectiveCgTarget) break; if (_inLists(p.id)) continue; cgPicked.push(p.id); _addIv(p.id,'work',dateStr); }
    }
    [...vwPicked,...cgPicked,...projectPicked,...sportsPicked,...xrPicked].forEach(countWork);
    if (tmplWE) xrPicked.forEach(id=>{ xrWeekendCount[id]=(xrWeekendCount[id]||0)+1; });
    // 그날 이미 맡은 사람(근무자·8진·뉴.오) — 조근 대타·토요 조근·일근은 이 사람들 말고
    const todayBusy=new Set([...vwPicked,...cgPicked,...projectPicked,...sportsPicked,...xrPicked,weekday8jinAssign,newsOhAssign,weekend8jinAssign].filter(Boolean));
    // 전날 저녁 근무(8진·뉴.오)한 사람은 다음날 새벽 조근 금지(사람 근무표 0건)
    const _pe=targetSchedule[_prevDay1]||data.schedule[_prevDay1]||{};
    const prevEvening=new Set([_pe.weekday8jin,_pe.weekday8jin2,_pe.newsOh,_pe.newsOh2,_pe.weekend8jin,_pe.weekend8jin2].filter(Boolean));
    if (danjikExitId) addWC(danjikExitId, wk);
    // 주말 중복 방지: 이번 주 토/일 근무자 기록 (공휴일 포함)
    if (dow===6||dow===0) {
      if (!weekendWorked[wk]) weekendWorked[wk] = new Set();
      [...vwPicked,...cgPicked,...xrPicked].forEach(id => weekendWorked[wk].add(id));
      if (existingDanjik) weekendWorked[wk].add(existingDanjik);
      customIds.filter(id=>!_restTxt(_ps.customCells?.[id]?.text)).forEach(id=>weekendWorked[wk].add(id));   // 토요 출장·교육 같은 손입력 근무 칸
      [...(_ps.jogeunExtra||[]),...(_ps.jogeunEdu||[]),_ps.newsOh2,_ps.weekday8jin2,_ps.weekend8jin2].filter(Boolean).forEach(id=>weekendWorked[wk].add(id));
    }
    // 조근 자동배정 - 각 조근직원별 처리
    const jogeunSubs={};
    const _jgIds=new Set(jogeunPool.map(p=>p.id));
    if (!tmplWE && jogeunPool.length > 0) {   // 주말 편성 공휴일(설·추석)엔 조근조 쉼
      jogeunPool.forEach(jp => {
        if (isOnLeave(jp.id, dateStr)) {
          // 앞 단계(데스크)·수동으로 이미 정한 대타가 있으면 그 사람을 근무일로 세고 끝(예전엔 새로 뽑아 세고 결과는 앞 단계 대타로 덮어 '유령 근무일'이 생김)
          const _preSub=_prevSnap[dateStr]?.jogeunSubs?.[jp.id];
          if (_preSub) { countWork(_preSub); todayBusy.add(_preSub); _addIv(_preSub,'jogeun',dateStr); return; }
          if (_jgPre[jp.id]) { const _x=_jgPre[jp.id]; jogeunSubs[jp.id]=_x; morningSubCount[_x]=(morningSubCount[_x]||0)+1; jogeunSubCount[_x]=(jogeunSubCount[_x]||0)+1; countWork(_x); todayBusy.add(_x); return; }   // 근무자보다 먼저 정한 대타
          // 신휴가/휴가 → '조근 대타 가능' 표시자(없으면 프리랜서) 공평 배분.
          // 그날 근무자·8진·뉴.오, 당직·퇴근·비번, 손입력 칸, 전날 8진/뉴.오는 제외. 주 5일·연속 근무도 지킴
          const alreadySub = new Set(Object.values(jogeunSubs));
          const _base = p => !_jgIds.has(p.id) && !isOnLeave(p.id, dateStr) && _okAvail(p) && !alreadySub.has(p.id) && !todayBusy.has(p.id) && !blockedIds.includes(p.id) && !(isHoliOrWE&&isProbation(p,dateStr));   // 그날 자기 조근을 서는 조근 부서원은 제외
          let subCand = jogeunSubPool.filter(p => _base(p) && !prevEvening.has(p.id) && getWC(p.id,wk)<5 && !consecBlocked(p.id,_prevDay1) && !_rsv(p.id));
          if (!subCand.length) subCand = jogeunSubPool.filter(p => _base(p) && !prevEvening.has(p.id) && _cap(p.id));   // 주 7일은 안 됨
          if (!subCand.length) subCand = freelancerPool.filter(p => ['VW','CG'].includes(String(deptOn(p,dateStr)||'').toUpperCase()) && _base(p) && !prevEvening.has(p.id) && getWC(p.id,wk)<5);   // 스포츠·PJ는 대타 안 함
          subCand = shuffleSort(subCand, p=>jogeunSubCount[p.id]||0);
          if (subCand.length) {
            const _sc = subCand.find(p=>!_meets(p.id,'jogeun',dateStr)) || subCand[0];
            jogeunSubs[jp.id] = _sc.id;
            morningSubCount[_sc.id]=(morningSubCount[_sc.id]||0)+1;
            jogeunSubCount[_sc.id]=(jogeunSubCount[_sc.id]||0)+1;   // #2
            countWork(_sc.id); todayBusy.add(_sc.id);
            _addIv(_sc.id,'jogeun',dateStr);
          }
        }
      });
    }
    // 토요일 조근: 근무자·당직보다 먼저 정한 사람(satPre) — 보존된 값이면 그대로
    let satMorningAssign = (dow===6) ? satPre : null;
    if (satPreNew) { morningSubCount[satPre]=(morningSubCount[satPre]||0)+1; satMorningCount[satPre]=(satMorningCount[satPre]||0)+1; specialMonth[satPre]=(specialMonth[satPre]||0)+1; }
    if (dow!==6) satMorningAssign=null;
    // 토요일 조근 배정자도 주말 근무자로 기록 + 근무 카운트
    if (dow===6 && satMorningAssign) {
      if (!weekendWorked[wk]) weekendWorked[wk] = new Set();
      weekendWorked[wk].add(satMorningAssign);
      countWork(satMorningAssign); _addIv(satMorningAssign,'jogeun',dateStr);
    }
    // morningDeskAssign은 위 cgPicked 초기화 전에 이미 배정됨
    // 일근 배정 (일요일, 직원만, 공평 순환)
    let ilgeunAssign = _prevSnap[dateStr]?.ilgeun || null;   // 앞 단계(데스크·당직)에서 정한 일근은 그대로 — 예전엔 '나머지 채우기'에서 다시 뽑혀 바뀌었음. 일근 날 아닌 날(토·평일)의 손입력·엑셀 일근도 그대로(11-29 r3, 데스크 단계는 앞 판을 비우고 다시 짬)
    const ilgeunDay = (dow===0 || (isHoliday && !isWeekend));   // 사람 근무표: 일요일 + 평일 공휴일(설·추석·평일 편성 공휴일 모두) 일근 1명
    if (holIlgeun) { ilgeunAssign = holIlgeun; if (holIlgeunNew) { ilgeunCount[holIlgeun]=(ilgeunCount[holIlgeun]||0)+1; specialMonth[holIlgeun]=(specialMonth[holIlgeun]||0)+1; } }   // 평일 공휴일은 앞에서 정한 사람
    if (sunIl) ilgeunAssign = sunIl;   // 일요일은 근무자보다 먼저 정한 사람(횟수는 그때 셈)
    if (!ilgeunAssign && ilgeunDay && ilgeunPool.length > 0) {
      const _blk = [...baseBlocked,...extraBlocked,...sunDeskHold];   // 일근 예약 보류(ilgeunHold)만 풀고 비번·퇴근·당직·손입력·앞 단계 역할은 그대로 막음
      // 주5일 준수: WC<5(평일 하루 쉰 사람) + 연속 제약, 그날 근무자·손입력 칸 제외
      const _ilOk=p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!_blk.includes(p.id)&&!todayBusy.has(p.id)&&!isProbation(p,dateStr);
      let ilgeunCand = ilgeunPool.filter(p=>_ilOk(p)&&!_meets(p.id,'ilgeun',dateStr)&&getWC(p.id,wk)<5&&!consecBlocked(p.id,_prevDay1));
      if(!ilgeunCand.length) ilgeunCand = ilgeunPool.filter(p=>_ilOk(p)&&getWC(p.id,wk)<5);
      if(!ilgeunCand.length) ilgeunCand = ilgeunPool.filter(p=>_ilOk(p)&&_cap(p.id));   // 일근은 비우지 않음: 그 주 6일째까지 허용(7일은 안 됨)
      // 일근+토요 조근을 합쳐 한 사람 월 1회 먼저, 그다음 일근 누적 횟수
      const ilgeunSorted = shuffleSort(ilgeunCand, p=>(specialMonth[p.id]||0)*1000+(ilgeunCount[p.id]||0));
      // 이번 주 예약된 일근 담당 우선(일요일)
      const planIlgeun=dow===0?weekendDeskPlan[wk]?.ilgeun:null;
      const preferred=ilgeunCand.find(p=>p.id===planIlgeun&&!(specialMonth[p.id]>0));
      if (preferred || ilgeunSorted.length) {
        ilgeunAssign=(preferred||ilgeunSorted[0]).id;
        ilgeunCount[ilgeunAssign]=(ilgeunCount[ilgeunAssign]||0)+1;
        specialMonth[ilgeunAssign]=(specialMonth[ilgeunAssign]||0)+1;
      }
    }
    // 그래도 없으면(일근 가능자가 모두 그날 근무자) 그날 일반 근무자 중 일근 가능자 1명을 일근으로 돌리고, 빈자리는 쉬는 사람으로 채움(못 채우면 근무자 1명 줄어듦)
    if (!ilgeunAssign && ilgeunDay && ilgeunPool.length > 0) {
      const _fixedW=new Set([vwDeskCand?.id,cgDesk8?.id,cgDesk5?.id,morningDeskAssign,weekday8jinAssign,newsOhAssign,weekend8jinAssign,...manualVwWorkers,...manualCgWorkers].filter(Boolean));
      const _ilIds=new Set(ilgeunPool.filter(p=>_okAvail(p)&&!isOnLeave(p.id,dateStr)&&!isProbation(p,dateStr)&&!_meets(p.id,'ilgeun',dateStr)).map(p=>p.id));
      for (const [list,pool] of [[cgPicked,cgPoolFiltered],[vwPicked,vwPool],[xrPicked,null]]) {
        const _can=id=>_ilIds.has(id)&&!_fixedW.has(id);
        let j=(!tmplWE&&list===cgPicked)?list.findIndex(id=>_can(id)&&!staffById(id)?.can3D):-1;   // 평일 틀이면 3D 아닌 사람 먼저
        if (j<0) j=list.findIndex(_can);
        if (j<0) continue;
        const _was3D=!!staffById(list[j])?.can3D;
        ilgeunAssign=list[j]; list.splice(j,1);
        ilgeunCount[ilgeunAssign]=(ilgeunCount[ilgeunAssign]||0)+1; specialMonth[ilgeunAssign]=(specialMonth[ilgeunAssign]||0)+1;
        if (!pool) break;   // XR은 빈자리 채우지 않음
        const _rfs=sortPool(pool,dateStr,wk,[...blockedIds,...todayBusy,...vwPicked,...cgPicked],isHoliOrWE,tmplWE).filter(p=>!(isHoliOrWE&&_meets(p.id,'work',dateStr)));
        const _need3D=!tmplWE&&list===cgPicked&&_was3D&&cgPicked.filter(id=>staffById(id)?.can3D).length<2;
        const _rf=(_need3D&&_rfs.find(p=>p.can3D))||_rfs[0];
        if (_rf) { list.push(_rf.id); countWork(_rf.id); todayBusy.add(_rf.id); if (dow===0||dow===6) { (weekendWorked[wk]=weekendWorked[wk]||new Set()).add(_rf.id); } if (isHoliOrWE) _addIv(_rf.id,'work',dateStr); }
        break;
      }
    }
    if (ilgeunAssign) {
      if (dow===0||dow===6) { if (!weekendWorked[wk]) weekendWorked[wk] = new Set(); weekendWorked[wk].add(ilgeunAssign); }
      countWork(ilgeunAssign); _addIv(ilgeunAssign,'ilgeun',dateStr);
    }
    // 주5일 보장은 주간 WC 상한(월~일 5일)으로 처리 — 평일에 하루 쉰 사람만 그 주 주말 근무 가능.
    // (과거의 "다음 주 대휴" 방식은 주6일을 유발해 제거함)
    // 수동 입력 보존: jogeunSubs는 자동생성에 수동 스냅샷 병합 (수동 우선)
    const finalJogeunSubs = { ...jogeunSubs, ...(_prevSnap[dateStr]?.jogeunSubs||{}) };
    const _full={
      vw:{workers:vwPicked, desk:manualVwDesk||vwDeskCand?.id||null},
      cg:{workers:cgPicked, desk8:manualCgDesk8||cgDesk8?.id||null, desk5:manualCgDesk5||cgDesk5?.id||null},
      project:projectPicked,
      sports:sportsPicked,
      xr:xrPicked,
      danjik:existingDanjik,
      danjik2:_prevSnap[dateStr]?.danjik2||null,   // 당직2(배우는 사람) — 손입력 그대로
      jogeunSubs:finalJogeunSubs,
      ilgeun:ilgeunAssign,
      ...(_prevSnap[dateStr]?.ilgeun2?{ilgeun2:_prevSnap[dateStr].ilgeun2}:{}),   // 2번째 일근 표시(11-29, r5: 없으면 키도 안 만듦 — 빈 ilgeun2:null 이 날마다 저장되던 것) — 그대로 두어야 끝의 다시 넣기가 두 '일/X'의 앞뒤를 안 바꿈
      morningDesk:morningDeskAssign,
      satMorning:satMorningAssign,
      newsOh:newsOhAssign,
      newsOh2:_prevSnap[dateStr]?.newsOh2||null,
      weekend8jin:weekend8jinAssign,
      weekday8jin:weekday8jinAssign,
      weekend8jin2:_prevSnap[dateStr]?.weekend8jin2||null,
      weekday8jin2:_prevSnap[dateStr]?.weekday8jin2||null,
      restWorkers:restDays[dateStr]?[...restDays[dateStr]]:[],
      // 수동 입력 필드 보존
      customCells:_prevSnap[dateStr]?.customCells||undefined,
      jogeunEdu:_prevSnap[dateStr]?.jogeunEdu||[],
      jogeunExtra:_prevSnap[dateStr]?.jogeunExtra||undefined,
      notes:_prevSnap[dateStr]?.notes||targetSchedule[dateStr]?.notes||''
    };
    { const _i2=_full.ilgeun2, _c2=_i2&&_full.customCells?.[_i2]; if(_i2&&!(_c2&&typeof _comboOk==='function'&&_comboOk(_c2.parts)&&_c2.parts[0]==='ilgeun')) delete _full.ilgeun2; }   // 일/X 칸 아닌 두 번째 일근 표시(엑셀 일근② — 칸은 다시 생성이 버림)는 다시 넣기 전에 지움 → 내려 앉은 '일/X' 칸이 그 표시를 받음(11-29 r3)
    _genComboPut(_full, dateStr);   // 손입력 복합 근무 칸의 진짜 근무(일근·데스크·지원)를 다시 — 글자만 남고 인원에서 빠지지 않게(11-28). 생성기 명단엔 안 둠(11-29 r3)
    { const _sl=new Set([_full.weekday8jin,_full.weekday8jin2,_full.weekend8jin,_full.weekend8jin2,_full.newsOh,_full.newsOh2].filter(Boolean)); if(_sl.size) _full.xr=_full.xr.filter(id=>!_sl.has(id)); }   // 8진·뉴.오 자리를 쥔 XR 사람은 자리로 셈 — xr 명단에도 두면 두 번(11-29 r3)
    { const _i2=_full.ilgeun2, _c2=_i2&&_full.customCells?.[_i2]; if(_i2&&(_i2===_full.ilgeun||!(_c2&&typeof _comboOk==='function'&&_comboOk(_c2.parts)&&_c2.parts[0]==='ilgeun')||![_full.vw.workers,_full.cg.workers,_full.xr,_full.project,_full.sports].some(a=>(a||[]).includes(_i2)))) delete _full.ilgeun2; }   // ilgeun2 는 알아보기만 — 손입력 '일/X' 칸이 명단으로 셀 때만 남김(11-29 r3: 엑셀 일근② 칸은 다시 생성이 버리는데 표시가 남아 정근 칸을 일근으로 알아봄)
    const _phase = opts.phase || 'all';
    if (_phase==='desk') {
      // 고정 역할 전부(데스크·오전데·당직·8진·뉴오·일근·조근) + 그 인원만. 일반 근무자·XR·PROJECT·SPORTS는 '나머지 채우기'에서.
      const fixed = new Set([
        _full.vw.desk, _full.cg.desk8, _full.cg.desk5, _full.morningDesk,
        _full.danjik, _full.ilgeun, _full.newsOh, _full.newsOh2,
        _full.weekend8jin, _full.weekday8jin, _full.satMorning, _full.ilgeun2,
        ...(_full.jogeunExtra||[]), ...Object.values(_full.jogeunSubs||{}),
        ...Object.keys(_full.customCells||{}).filter(id=>typeof _comboOk==='function'&&_comboOk(_full.customCells[id]?.parts))   // 손입력 복합 근무(2번째 자리로 간 사람 포함)는 그 명단 그대로(11-29)
      ].filter(Boolean));
      const e = JSON.parse(JSON.stringify(_full));
      e.vw.workers = (e.vw.workers||[]).filter(id=>fixed.has(id));
      e.cg.workers = (e.cg.workers||[]).filter(id=>fixed.has(id));
      ['xr','project','sports'].forEach(f=>e[f]=(e[f]||[]).filter(id=>typeof _comboOk==='function'&&_comboOk(e.customCells?.[id]?.parts)));   // 복합 근무 칸 사람은 남김 — 내려 앉아 xr·PJ 명단으로 세던 사람이 데스크 단계 뒤 0(11-29 r3)
      targetSchedule[dateStr]=e;
    } else if (_phase==='danjik') {
      // 당직만 추가, 데스크 등 기존은 보존
      const pv=_prevSnap[dateStr];
      const e=pv?JSON.parse(JSON.stringify(pv)):{vw:{workers:[],desk:null},cg:{workers:[],desk8:null,desk5:null},project:[],sports:[],xr:[],morningDesk:null,notes:''};
      e.danjik=_full.danjik;
      targetSchedule[dateStr]=e;
    } else {
      // 'all' / 'rest' — 기존 데스크·당직·근무자 보존하며 나머지 전부 채움
      targetSchedule[dateStr]=_full;
    }
  }
  // ===== 마무리 맞바꾸기(사람이 손으로 하듯) =====
  // 하루씩 순서대로 채우다 보면 평일에 사람을 다 써서 일요일이 빔 → 주말 VW·CG가 목표보다 모자라면, 그 주 평일에 일반 근무한 사람을
  // 그 평일에서 빼고(그날 쉼) 주말로 옮김 — 주 근무일 수는 그대로. 옮길 수 있는 경우만:
  //  · 그 사람: 그 주말날 다른 역할·휴가·손입력·퇴근/비번 없음, 같은 주 다른 주말날 근무 안 함, 계약·수습 OK, 만나면 안 되는 쌍 없음, 옮긴 뒤 연속 6일 안 됨
  //  · 빼는 평일: 일반 근무자일 때만(데스크·오전데·8진·뉴.오·손으로 넣은 근무자 아님), 그날 인원 하한(20)·VW 목표·3D 2명 유지
  if (opts.phase!=='desk' && opts.phase!=='danjik') {
    const _inG=new Set(genDateStrs), _E=d=>(_inG.has(d)?targetSchedule[d]:_genSchedOn(targetSchedule,d))||{};   // 범위 밖 날은 배포본과 손입력 칸을 합쳐 봄(토·일 하루만·연속 근무 판정)
    const _plain=(id,d)=>_genDayUnits(_E(d),null).has(id);   // 그날 근무(퇴근 제외 — 연속 근무 셈과 같게)
    const _busy=(id,d)=>_genDayUnits(_E(d),_E(addDays(d,-1))).has(id)||(_E(addDays(d,-2)).danjik===id);   // 근무·퇴근·비번
    const _tbl=(e,d)=>{ const v=_genVC(e,d,_E(addDays(d,-1))); return v.vw+v.cg; };   // 근무표 "당일" 칸 셈 — 자리로만 세는 8진·뉴.오, 평일 일근도(11-29)
    const _floorOn=d=>{ const sd=(s.specialDays||{})[d]||{}; return Math.min(20, sd.cap ?? (s.wdDailyCap||s.dailyCap||22)); };
    const _vwT=d=>{ const sd=(s.specialDays||{})[d]||{}; return sd.vw ?? (s.weekdayVW||7); };
    const _wkndN={}; genDateStrs.forEach(d=>{ const w=new Date(d+'T00:00:00').getDay(); if(w===0||w===6) _genDayUnits(_E(d),null).forEach(id=>_wkndN[id]=(_wkndN[id]||0)+1); });
    const _avoidHit=(id,d)=>{ const u=_genDayUnits(_E(d),null); return _specialAvoidList().some(pr=>(pr[0]===id&&u.has(pr[1]))||(pr[1]===id&&u.has(pr[0]))); };
    const _run=(id,d,skip)=>{ let n=1; for(let x=addDays(d,-1);x!==skip&&_plain(id,x);x=addDays(x,-1)){ n++; if(n>7) break; } for(let x=addDays(d,1);x!==skip&&_plain(id,x);x=addDays(x,1)){ n++; if(n>7) break; } return n; };
    for (const d of genDateStrs) {
      const dw=new Date(d+'T00:00:00').getDay(); if (dw!==0&&dw!==6) continue; if (isWeekdayForm(d)) continue;
      const e=targetSchedule[d]; if (!e||!e.vw||!e.cg) continue;
      const sd=(s.specialDays||{})[d]||{};
      const _vc=_genVC(e,d,_E(addDays(d,-1)));   // 근무표 칸 셈(일근·XR 포함)
      const need={ vw:(sd.vw ?? (dw===6?(s.satVW||s.weekendVW||4):(s.sunVW||s.weekendVW||4)))-_vc.vw, cg:(sd.cg ?? (dw===6?(s.satCG||6):(s.sunCG||7)))-_vc.cg };
      const wk=getWeekKey(d), other=addDays(d, dw===6?1:-1);
      const wkd=[0,1,2,3,4].map(i=>addDays(wk,i)).filter(x=>genDateStrs.includes(x)&&isWeekdayForm(x));
      for (const L of ['cg','vw']) {
        let guard=0;
        while (need[L]>0 && guard++<12) {
          let best=null;
          const pool=data.staff.filter(p=>p.active!==false&&(L==='cg' ? (deptOn(p,d)==='CG'&&!p.morningDeskPriority&&_genDesk(p)!==1) || (p.canCG&&deptOn(p,d)!=='CG') : deptOn(p,d)==='VW' || (p.canVW&&deptOn(p,d)!=='VW'&&!_genDesk(p)&&!p.morningDeskPriority)));
          for (const p of pool) {
            if (_busy(p.id,d)||_busy(p.id,other)&&_genDayUnits(_E(other),null).has(p.id)||isOnLeave(p.id,d)||!isContractActive(p,d)||isDispatched(p,d)||isProbation(p,d)) continue;
            if (_genDayUnits(_E(other),null).has(p.id)) continue;   // 토·일 하루만
            if ((_E(d).customCells||{})[p.id]||_avoidHit(p.id,d)) continue;
            for (const w of wkd) {
              const ew=targetSchedule[w]; if (!ew) continue;
              const inV=(ew.vw?.workers||[]).includes(p.id), inC=(ew.cg?.workers||[]).includes(p.id); if (!inV&&!inC) continue;
              if ([ew.vw?.desk,ew.cg?.desk8,ew.cg?.desk5,ew.morningDesk,ew.weekday8jin,ew.newsOh].includes(p.id)) continue;
              if ([...(_prevSnap[w]?.vw?.workers||[]),...(_prevSnap[w]?.cg?.workers||[])].includes(p.id)) continue;   // 손으로 넣은 근무자
              if (_tbl(ew,w)-1<_floorOn(w)) continue;
              if (inV && (ew.vw.workers.length-1)<_vwT(w)) continue;
              { const _sdw=(s.specialDays||{})[w]||{}; if (inC && _sdw.cg!=null && ew.cg.workers.length-1<_sdw.cg) continue; }   // 평일 특정일 CG 인원
              if (_genDayUnits(Object.assign({},ew,{vw:Object.assign({},ew.vw,{workers:(ew.vw?.workers||[]).filter(x=>x!==p.id)}),cg:Object.assign({},ew.cg,{workers:(ew.cg?.workers||[]).filter(x=>x!==p.id)})}),null).has(p.id)) continue;   // 그 평일에 XR·PJ 등 다른 역할이 남으면 안 옮김
              if (inC && staffById(p.id)?.can3D && ew.cg.workers.filter(x=>staffById(x)?.can3D).length<=2) continue;
              if (_run(p.id,d,w)>5) continue;   // 옮긴 뒤 연속 6일 안 됨
              const score=(_tbl(ew,w)-_floorOn(w))*10-(_wkndN[p.id]||0);   // 인원 여유 큰 평일·주말 근무 적은 사람 먼저
              if (!best||score>best.score) best={p,w,inV,score};
            }
          }
          if (!best) break;
          const ew=targetSchedule[best.w];
          if (best.inV) ew.vw.workers=ew.vw.workers.filter(x=>x!==best.p.id); else ew.cg.workers=ew.cg.workers.filter(x=>x!==best.p.id);
          e[L].workers.push(best.p.id); need[L]--; _wkndN[best.p.id]=(_wkndN[best.p.id]||0)+1;
        }
      }
    }
  }
  if (!opts.silent) {
    showResult(resultElId,`✅ ${startVal} ~ ${endVal} 근무표 생성 완료 (${totalDays}일)`,true);
    toast('근무표 초안이 생성되었습니다.','success');
  }
  return { genDateStrs, totalDays };
}
// 데스크 누락 점검: VW데스/CG데스(매일), 평일 5데스·오전데
function _validateScheduleRange(targetSchedule, genDateStrs, phase) {
  phase = phase || 'all';
  const issues=[];
  const ilgeunHasPool=data.staff.some(s=>s.canIlgeun&&s.employmentType!=='freelancer'&&s.active!==false);
  const satHasPool=data.staff.some(s=>s.canSatMorning&&s.active!==false);
  const djHasPool=data.staff.some(s=>s.canDanjik&&s.active!==false);
  const w8HasPool=data.staff.some(s=>s.canWeekday8jin&&s.employmentType!=='freelancer'&&s.active!==false);
  for (const ds of genDateStrs) {
    const entry=targetSchedule[ds];
    const d=new Date(ds+'T00:00:00');
    const dow=d.getDay();
    const isWeekend=dow===0||dow===6;
    const isHoliday=!!(data.holidays&&data.holidays[ds]);
    if(!entry){ issues.push({date:ds,what:'전체'}); continue; }
    if(!entry.vw?.desk) issues.push({date:ds,what:'VW데스'});
    if(djHasPool&&!entry.danjik) issues.push({date:ds,what:'당직'});
    if((entry.vw?.workers||[]).some(id=>(entry.cg?.workers||[]).includes(id))) issues.push({date:ds,what:'VW·CG 중복'});
    if(!(entry.cg?.desk8||entry.cg?.desk)) issues.push({date:ds,what:'CG데스'});
    if(entry.cg?.desk8&&entry.cg.desk8===entry.cg.desk5) issues.push({date:ds,what:'CG데스 중복'});
    if(entry.morningDesk&&[entry.cg?.desk8,entry.cg?.desk5,entry.vw?.desk].includes(entry.morningDesk)) issues.push({date:ds,what:'오전데 중복'});
    if(isWeekdayForm(ds)&&w8HasPool&&!entry.weekday8jin&&phase!=='danjik') issues.push({date:ds,what:'8진'});
    if(isWeekdayForm(ds)&&phase!=='desk'&&phase!=='danjik'&&((data.settings.specialDays||{})[ds]||{}).cg==null){   // 평일 인원 하한(20명, 하루 상한이 더 작으면 상한) — 특정일 CG 인원을 정한 날은 그 수를 따름
      const _c0=((data.settings.specialDays||{})[ds]||{}).cap ?? (data.settings.wdDailyCap||data.settings.dailyCap||22);
      const _v0=_genVC(entry,ds,targetSchedule[addDays(ds,-1)]||data.schedule[addDays(ds,-1)]), _t0=_v0.vw+_v0.cg;   // 근무표 "당일" 칸과 같은 셈(_genVC = 표 셈) — 자리로만 세는 8진·뉴.오, 평일 일근(복합 '일/X'·손입력·엑셀, 11-29)도
      if(_t0<Math.min(20,_c0)) issues.push({date:ds,what:'인원 '+_t0+'명'});
    }
    if(!isWeekdayForm(ds)&&phase!=='desk'&&phase!=='danjik'){   // 주말 틀 VW·CG 목표(특정일 인원 우선)
      const _st=data.settings||{}, _sd=(_st.specialDays||{})[ds]||{};
      const _vt=_sd.vw ?? (dow!==0?(_st.satVW||_st.weekendVW||4):(_st.sunVW||_st.weekendVW||4)), _ct=_sd.cg ?? (dow!==0?(_st.satCG||6):(_st.sunCG||7));
      const _vc=_genVC(entry,ds,targetSchedule[addDays(ds,-1)]||data.schedule[addDays(ds,-1)]), _vn=_vc.vw, _cn=_vc.cg;   // 근무표 칸 셈(일근·XR 포함, 엑셀과 같음)
      if(_vn<_vt) issues.push({date:ds,what:'VW '+_vn+'/'+_vt}); if(_cn<_ct) issues.push({date:ds,what:'CG '+_cn+'/'+_ct});
    }
    if(isWeekdayForm(ds)){   // 평일 틀: 8데스+5데스(8뉴스 2번 데스크), 공휴일이 아니면 오전데
      if(!entry.cg?.desk5) issues.push({date:ds,what:deskName('b',ds)});
      if(!isHoliday&&!entry.morningDesk) issues.push({date:ds,what:'오전데'});
    }
    // 토요 조근 누락 점검(canSatMorning 직원이 있을 때만) — 비면 재시도
    if(dow===6&&satHasPool&&!entry.satMorning&&phase!=='danjik') issues.push({date:ds,what:'토요조근'});
    // 일근 누락 점검: 일요일 + 평일 공휴일 (canIlgeun 직원이 있을 때만)
    if((dow===0||(isHoliday&&!isWeekend))&&ilgeunHasPool&&!entry.ilgeun&&phase!=='danjik') issues.push({date:ds,what:'일근'});
  }
  // 평일 8진 한 사람 주 2회 이상
  { const w8={}; genDateStrs.forEach(ds=>{ const e=targetSchedule[ds]; if(e&&e.weekday8jin){ const k=getWeekKey(ds)+'|'+e.weekday8jin; (w8[k]=w8[k]||[]).push(ds); } });
    Object.entries(w8).forEach(([k,l])=>{ if(l.length>1){ const st=staffById(k.split('|')[1]); issues.push({date:l[1],what:'8진 주2회 '+(st?.name||'')}); } }); }
  // 주 7일(월~일 매일 근무) — 생성 결과가 낀 경우만(그 주 7일이 모두 손입력 칸이면 사용자가 정한 것). 조근 부서는 평일 기본 근무가 칸에 없어 제외
  const _inR=new Set(genDateStrs), _src=d=>_inR.has(d)?(targetSchedule[d]||null):_genSchedOn(targetSchedule,d);
  for (const wk of [...new Set(genDateStrs.map(getWeekKey))]) {
    const cnt={}, gen={};
    for (let i=0;i<7;i++){ const d=addDays(wk,i), e=_src(d); if(!e) continue;
      _genDayUnits(e,_src(addDays(d,-1))).forEach(id=>{ cnt[id]=(cnt[id]||0)+1; if(!(e.customCells&&e.customCells[id])) gen[id]=1; }); }
    Object.keys(cnt).forEach(id=>{ if(cnt[id]<7||!gen[id]) return; const st=staffById(id); if(st&&st.dept==='조근') return; issues.push({date:wk,what:'주7일 '+(st?.name||id)}); });
  }
  return issues;
}
function _snapshotRange(targetSchedule, dateStrs){
  const snap={};
  dateStrs.forEach(ds=>{ if(targetSchedule[ds]) snap[ds]=JSON.parse(JSON.stringify(targetSchedule[ds])); });
  return snap;
}
function _restoreRange(targetSchedule, dateStrs, snap){
  dateStrs.forEach(ds=>{ if(snap[ds]) targetSchedule[ds]=JSON.parse(JSON.stringify(snap[ds])); });
}
// 생성 전 상태로 정확히 되돌림(그때 없던 날은 지움)
function _restoreExact(targetSchedule, dateStrs, snap){
  dateStrs.forEach(ds=>{ if(snap[ds]) targetSchedule[ds]=JSON.parse(JSON.stringify(snap[ds])); else delete targetSchedule[ds]; });
}
// 누락 점수: 주 7일·일근·당직 빈칸은 데스크 빈칸보다 훨씬 무겁게(최선안 고를 때)
function _issueScore(issues){ return issues.reduce((s,i)=>s+(/^(주7일|일근$|당직$|VW·CG 중복)/.test(i.what)?100:(i.what==='토요조근'?10:1)),0); }
// 생성 중(여러 setTimeout에 나눠 도는 동안) 표시 — js/sync-init.js 동기화가 그동안 data를 바꾸지 않음(바꾸면 결과가 옛 객체에 들어가 저장에서 빠짐)
let _ndGenBusy=0;
// 백그라운드 자동 재생성: 데스크 누락 없을 때까지 반복 (최대 시도 후 최선안 채택)
function _generateWithRetry(startVal, endVal, targetSchedule, resultElId, onDone, opts){
  opts = opts || {};
  const MAX_ATTEMPTS=50;
  let _fin=false;
  const _end=()=>{ if(!_fin){ _fin=true; _ndGenBusy=Math.max(0,_ndGenBusy-1); } };
  const _done=ok=>{ _end(); if(onDone)onDone(ok); };
  let attempt=0, bestSnap=null, bestIssues=null, bestCount=Infinity, bestScore=Infinity, lastDateStrs=null, lastTotal=0;
  // 매 시도는 생성 전 상태(수동 입력·앞 단계 결과)에서 새로 굴림 — 예전엔 앞 시도 결과가 '보존'돼 재시도가 거의 같은 결과를 냈음
  const _rangeDates=[]; for(let d=startVal; d<=endVal && _rangeDates.length<400; d=addDays(d,1)) _rangeDates.push(d);
  const _base=_snapshotRange(targetSchedule,_rangeDates);
  showResult(resultElId,'⏳ 근무표 계산 중...',true);
  function step(){ try{ _step(); }catch(e){ _end(); throw e; } }   // 오류로 멈춰도 생성 중 표시는 풀기
  function _step(){
    attempt++;
    if(attempt>1) _restoreExact(targetSchedule,_rangeDates,_base);
    const res=_generateScheduleCore(startVal,endVal,targetSchedule,resultElId,{silent:true, phase:opts.phase});
    if(!res){ _done(false); return; } // 하드 에러(직원부족 등) — 이미 메시지 표시됨
    lastDateStrs=res.genDateStrs; lastTotal=res.totalDays;
    const issues=_validateScheduleRange(targetSchedule,res.genDateStrs, opts.phase);
    const score=_issueScore(issues);
    if(score<bestScore){
      bestScore=score; bestCount=issues.length;
      bestSnap=_snapshotRange(targetSchedule,res.genDateStrs);
      bestIssues=issues;
    }
    if(issues.length===0){
      showResult(resultElId,`✅ ${startVal} ~ ${endVal} 근무표 생성 완료 (${res.totalDays}일 · ${attempt}회 시도)`,true);
      toast('근무표 초안이 생성되었습니다.','success');
      _done(true);
      return;
    }
    if(attempt<MAX_ATTEMPTS){
      showResult(resultElId,`⏳ 데스크 누락 보정 중... (${attempt}회 · 부족 ${bestCount}건)`,true);
      setTimeout(step,0);
    } else {
      // 최선안 복원 후 잔여 누락 보고
      _restoreRange(targetSchedule,lastDateStrs,bestSnap);
      const summ=bestIssues.slice(0,8).map(i=>`${i.date.slice(5)} ${i.what}`).join(', ')+(bestIssues.length>8?' 외':'');
      showResult(resultElId,`⚠️ ${attempt}회 시도 후 완료 — 잔여 부족 ${bestCount}건: ${summ}`,false);
      toast('일부 자리를 채우지 못했습니다. 결과 메시지와 직원 설정·휴가를 확인하세요.','error');
      _done(false);
    }
  }
  _ndGenBusy++;
  setTimeout(step,0);
}
function showResult(id,msg,ok) {
  const el=document.getElementById(id);
  el.style.display='block'; el.className='gen-result '+(ok?'success':'error'); el.textContent=msg;
}

