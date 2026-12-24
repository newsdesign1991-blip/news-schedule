/* [모듈] js/staff-modal.js — 직원 편집 모달·부서 이동 예약 | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== 부서·데스크 예약(effective-dated) 편집 상태 — 항목 {start, dept, desk?}(desk 0 = 데스크 없음, 1~5 = 순위, 없으면 그대로 · 12-20) =====
let _modalDeptSched = [];
function _renderDeptSched(){
  const box=document.getElementById('modal-deptsched-list'); if(!box) return;
  const base=(document.getElementById('modal-staff-dept')||{}).value||'';
  _modalDeptSched.sort((a,b)=>a.start<b.start?-1:1);
  _smFoldSummary();
  if(!_modalDeptSched.length){ box.innerHTML='<div style="font-size:12px;color:var(--muted);padding:2px;">예약 없음 — 지금 부서('+_pEsc(base)+')·데스크 그대로.</div>'; return; }
  const _dk=h=>h.desk==null?'':` <span style="color:var(--muted);margin:0 2px;">·</span> <b style="color:#527dc4;">${h.desk?'데스크 '+h.desk+'번':'데스크 없음'}</b>`;
  box.innerHTML=_modalDeptSched.map((h,i)=>h.start==='0000-01-01' ? `<div class="avoid-row" style="margin-bottom:6px;"><span class="avoid-chip" title="이동 전 부서(지난 근무표용) — 지우지 않아요">처음부터 <b style="color:var(--muted);margin-left:3px;">${_pEsc(h.dept)}</b></span></div>` : `<div class="avoid-row" style="margin-bottom:6px;"><span class="avoid-chip">${_pEsc(h.start)} 부터 <b style="color:var(--accent);margin-left:3px;">${_pEsc(h.dept)}</b>${_dk(h)}</span><button class="avoid-del" onclick="_deptSchedRemove(${i})" title="삭제">✕</button></div>`).join('');
}
function _deptSchedAdd(){
  const d=(document.getElementById('modal-deptsched-date')||{}).value;
  const dp=(document.getElementById('modal-deptsched-dept')||{}).value;
  const dk=(document.getElementById('modal-deptsched-desk')||{}).value;
  if(!d){ toast('바뀌는 날짜를 고르세요','error'); return; }
  if(_modalDeptSched.some(h=>h.start===d)){ toast('같은 날짜 예약이 이미 있어요','error'); return; }
  const h={start:d,dept:dp}; if(dk!=='') h.desk=+dk;
  _modalDeptSched.push(h);
  document.getElementById('modal-deptsched-date').value='';
  _renderDeptSched();
}
function _deptSchedRemove(i){ _modalDeptSched.splice(i,1); _renderDeptSched(); }
// ===== 직원 편집 모달 =====
function openStaffModal(id) {
  const p = data.staff.find(x => x.id === id); if (!p) return;
  const ov = document.getElementById('staff-edit-modal');
  ov.querySelector('#modal-edit-staff-id').value = p.id;
  const _mt=document.getElementById('staff-modal-title'); if(_mt) _mt.textContent = (p.name||'직원');
  ov.querySelector('#modal-staff-dept').value = p.dept;
  ov.querySelector('#modal-staff-desk-priority').value = p.deskPriority || '';
  ov.querySelector('#modal-staff-morning-desk-priority').value = p.morningDeskPriority || '';
  ov.querySelector('#modal-staff-employment-type').value = p.employmentType || 'employee';
  updateStaffModalForm();
  ov.querySelector('#modal-contract-start').value = p.contractStart || '';
  ov.querySelector('#modal-contract-end').value = p.contractEnd || '';
  ov.querySelector('#modal-dispatch-start').value = p.dispatchStart || '';
  ov.querySelector('#modal-dispatch-end').value = p.dispatchEnd || '';
  ov.querySelector('#modal-probation-start').value = p.probationStart || '';
  ov.querySelector('#modal-probation-end').value = p.probationEnd || '';
  ov.querySelectorAll('.modal-tag-sel-item').forEach(el => {
    const v = el.dataset.val; let on = false;
    if (v==='danjik') on=!!p.canDanjik;
    else if (v==='satMorning') on=!!p.canSatMorning;
    else if (v==='ilgeun') on=!!p.canIlgeun;
    else if (v==='canVW') on=!!p.canVW;
    else if (v==='canCG') on=!!p.canCG;
    else if (v==='can3D') on=!!p.can3D;
    else if (v==='canNewsOh') on=!!p.canNewsOh;
    else if (v==='canWeekend8jin') on=!!p.canWeekend8jin;
    else if (v==='canWeekday8jin') on=!!p.canWeekday8jin;
    else if (v==='canJogeunSub') on=!!p.canJogeunSub;
    else if (v.startsWith('day-')) on=(p.availableDays||[]).includes(parseInt(v.replace('day-','')));
    _setModalTag(el, on);
  });
  _wlStaffModalRefresh(p.id);
  _modalDeptSched = Array.isArray(p.deptSchedule) ? p.deptSchedule.map(h=>Object.assign({start:h.start,dept:h.dept}, h.desk!=null?{desk:h.desk}:{}, h.was!=null?{was:h.was}:{})) : [];
  { const _sd=document.getElementById('modal-deptsched-dept'), _sk=document.getElementById('modal-deptsched-desk'); if(_sd) _sd.value=p.dept==='팀장'?'VW':p.dept; if(_sk) _sk.value=''; }   // 데스크만 바꾸는 예약이 쉽게: 부서 칸은 지금 부서로
  _renderDeptSched();
  ov.querySelectorAll('details.sm-fold').forEach(d=>{ d.open=false; });   // 계약·파견·수습·부서 이동 예약은 접어서 열기(필요할 때만 펼침)
  const _ab=document.getElementById('modal-active-btn'); if(_ab) _ab.textContent = p.active===false ? '활성화' : '비활성화';
  ov.classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeStaffModal() {
  const el = document.getElementById('staff-edit-modal');
  if (el && el.classList.contains('open')) {
    el.classList.add('nd-closing');
    setTimeout(()=>{ el.classList.remove('open'); el.classList.remove('nd-closing'); }, 360);
  }
  document.body.style.overflow = '';
}
function _setModalTag(el, on) {
  if (on) { el.classList.add('selected'); el.style.background=el.dataset.bg; el.style.color=el.dataset.dark==='true'?'#000':'#fff'; el.style.borderColor=el.dataset.bg; }
  else { el.classList.remove('selected'); el.style.background=''; el.style.color=''; el.style.borderColor=''; }
}
function updateStaffModalForm() {
  const ov = document.getElementById('staff-edit-modal');
  const dept = ov.querySelector('#modal-staff-dept').value;
  const employmentType = ov.querySelector('#modal-staff-employment-type').value;
  ov.querySelector('#modal-desk-group').style.display = ((dept==='VW'||dept==='CG') && employmentType!=='freelancer') ? 'block' : 'none';
  ov.querySelector('#modal-morning-desk-group').style.display = (dept==='CG' && employmentType!=='freelancer') ? 'block' : 'none';
  ov.querySelector('#modal-contract-group').style.display = employmentType==='freelancer' ? 'block' : 'none';
  ov.querySelector('#modal-dispatch-group').style.display = employmentType==='employee' ? 'block' : 'none';
  const _wg=ov.querySelector('#modal-wise-group'); if(_wg) _wg.style.display = employmentType==='freelancer' ? 'block' : 'none';   // WISE 휴가 내역은 직원B만
  ov.querySelector('.staff-modal')?.classList.toggle('sm-one', employmentType!=='freelancer');   // 직원A는 오른쪽 칸이 비므로 넓은 화면에서도 한 칸 창
  const defs = _tagDefs(dept, employmentType);
  const pool = ov.querySelector('#modal-staff-tag-pool');
  pool.innerHTML = defs.map(t => `<div class="tag-sel-item modal-tag-sel-item" data-val="${t.val}" data-bg="${t.bg}" data-dark="${t.dark||false}" onclick="_setModalTag(this,!this.classList.contains('selected'))">${t.label}</div>`).join('');
}
function _readModalTags(ov) {
  const sel = [...ov.querySelectorAll('.modal-tag-sel-item.selected')].map(t=>t.dataset.val);
  return {
    canDanjik: sel.includes('danjik'),
    canSatMorning: sel.includes('satMorning'),
    canIlgeun: sel.includes('ilgeun'),
    canVW: sel.includes('canVW'),
    canCG: sel.includes('canCG'),
    can3D: sel.includes('can3D'),
    canNewsOh: sel.includes('canNewsOh'),
    canWeekend8jin: sel.includes('canWeekend8jin'),
    canWeekday8jin: sel.includes('canWeekday8jin'),
    canJogeunSub: sel.includes('canJogeunSub'),
    availableDays: sel.filter(v=>v.startsWith('day-')).map(v=>parseInt(v.replace('day-','')))
  };
}
function saveStaffModal() {
  const ov = document.getElementById('staff-edit-modal');
  const id = ov.querySelector('#modal-edit-staff-id').value;
  const p = data.staff.find(x=>x.id===id); if (!p) return;
  const _old = { dept: p.dept, deptSchedule: Array.isArray(p.deptSchedule) ? p.deptSchedule.map(h=>({start:h.start,dept:h.dept})) : undefined };   // 부서 이동 전(근무 목록 옮기기용)
  const tags = _readModalTags(ov);
  p.dept = ov.querySelector('#modal-staff-dept').value;
  p.employmentType = ov.querySelector('#modal-staff-employment-type').value;
  p.deskPriority = parseInt(ov.querySelector('#modal-staff-desk-priority').value)||null;
  p.morningDeskPriority = parseInt(ov.querySelector('#modal-staff-morning-desk-priority').value)||null;
  if(p.employmentType==='freelancer'){ p.deskPriority=null; p.morningDeskPriority=null; }
  p.contractStart = p.employmentType==='freelancer' ? (ov.querySelector('#modal-contract-start').value||null) : null;
  p.contractEnd   = p.employmentType==='freelancer' ? (ov.querySelector('#modal-contract-end').value||null)   : null;
  p.dispatchStart = p.employmentType==='employee'   ? (ov.querySelector('#modal-dispatch-start').value||null) : null;
  p.dispatchEnd   = p.employmentType==='employee'   ? (ov.querySelector('#modal-dispatch-end').value||null)   : null;
  p.probationStart = ov.querySelector('#modal-probation-start').value||null;
  p.probationEnd   = ov.querySelector('#modal-probation-end').value||null;
  Object.assign(p, tags);
  if (p.dept === '팀장') _ndLeadClear(p);   // 팀장 = 근무표 밖(로그인만) — 근무 생성에 안 들어가게
  const _ds=_modalDeptSched.filter(h=>h.start&&h.dept).map(h=>{ const x={start:h.start,dept:h.dept}; if(h.desk!=null&&p.employmentType!=='freelancer'&&h.start!=='0000-01-01') x.desk=h.desk; if(h.was!=null) x.was=h.was; return x; }).sort((a,b)=>a.start<b.start?-1:1);   // 직원B는 데스크 없음
  if(_ds.length) p.deptSchedule=_ds; else delete p.deptSchedule;
  const _moved = _deptMoveLists(p, _old), _to = String(deptOn(p, _todayStr())||'').toUpperCase();
  saveData(data); renderStaffTable(); closeStaffModal(); toast(_moved ? `저장됨 · 오늘부터 근무 ${_moved}일을 ${_to} 근무로 옮겼어요` : '저장됨','success');
  if(typeof wsInfoRefresh==='function') wsInfoRefresh();   // 참고 자료 창이 열려 있으면 바뀐 계약·부서 반영
}
// 팀장(10-21): 근무표에 안 나오고 로그인·계정만 있는 사람 — 표는 부서별로 그려서 저절로 빠지고, 근무 생성에 안 들어가게 할 수 있는 근무 태그·데스크 우선순위를 비움
function _ndLeadClear(p) {
  ['canDanjik', 'canSatMorning', 'canIlgeun', 'canVW', 'canCG', 'can3D', 'canNewsOh', 'canWeekend8jin', 'canWeekday8jin', 'canJogeunSub'].forEach((k) => { p[k] = false; });
  p.availableDays = []; p.deskPriority = null; p.morningDeskPriority = null;
}
// 부서를 옮기면 오늘부터 그날 근무 목록(VW·CG·XR)도 새 부서로(10-21) — 표는 부서 줄을 따르는데 홈 '오늘 근무'·CG배정·인원 셈은 이 목록을 따라서 어긋났음.
// 옮기는 칸: 오늘 이후(배포·작성소 둘 다) 중 ① 이번 저장으로 그날 부서가 바뀐 날 ② 이미 부서를 옮겼는데 엑셀 칸이 그냥 '정근'인 채 예전 부서 목록에 남은 날
// ③ 이미 옮겼는데 오늘 이후 근무 대부분(3일 이상·제 부서보다 많이)이 다른 한 부서 목록에 남아 있으면 그 목록 = 예전 부서로 봄(가끔 하는 대체 근무와 구분).
// 'VW대'·'CG대'·VW2(대체 근무)와 데스크는 그대로. 엑셀 칸 글자는 계속 보이게 서명을 다시 맞춤. 반환 = 옮긴 날 수
// 복합 근무 칸(11-29 점검 — 손입력 parts·엑셀 'X/CG' 등)은 명단을 그냥 옮기지 않고 새 부서로 다시 넣음: 역할(일근·8진·뉴.오) 자리는 두고 그 사람 명단·데스크만 비운 뒤
//  _dutyComboApply(keep). 일/X 는 명단에 없어도(일근은 자기 부서 명단에 안 넣음) 부서가 바뀐 날이면 다시 넣음 — PROJECT·SPORTS·조근으로 옮겨도.
//  부서가 그대로인 날은 셈 부서(VW·CG(+XR)·PJ·SPORTS·데스크)가 어긋났을 때만(역할 자리가 바뀌면 둠). X/데 는 예전 부서 데스크를 비우고 새 부서 데스크가 비었을 때만 앉힘
function _deptMoveLists(p, old) {
  const key = d => ({ vw: 'vw', cg: 'cg', xr: 'xr' })[String(d || '').toLowerCase()];
  const list = (e, k, make) => k === 'xr' ? (make ? (e.xr ||= []) : e.xr) : (make ? ((e[k] ||= {}).workers ||= []) : (e[k] && e[k].workers));
  const today = _todayStr(), both = [[data.schedule, data.newLeaves], [data.draft && data.draft.schedule, data.draft && data.draft.newLeaves]];
  const cnt = { vw: 0, cg: 0, xr: 0 }, moved = new Set(); let own = 0;
  const comboOf = (e, lv) => {   // 그 사람 칸이 복합 근무면 parts(손입력 칸 먼저 — _comboCellOf 와 같은 순서) | null
    if (typeof _dutyComboApply !== 'function') return null;
    const c = e.customCells && e.customCells[p.id]; if (c && c.text) return _comboOk(c.parts) ? c.parts : null;
    const imp = _importCellDisplay(e, p.id, lv); return imp && imp.text ? _dutyCombo(imp.text) : null;
  };
  const reCombo = (e, ds, parts) => {   // 명단(vw·cg·xr·PJ·SPORTS)·데스크만 비우고 그날 부서로 다시 넣기(역할 자리는 그대로)
    ['vw', 'cg'].forEach(f => { if (e[f] && Array.isArray(e[f].workers)) e[f].workers = e[f].workers.filter(x => x !== p.id); });
    ['xr', 'project', 'sports'].forEach(f => { if (Array.isArray(e[f])) e[f] = e[f].filter(x => x !== p.id); });
    if (e.vw && e.vw.desk === p.id) e.vw.desk = null;
    if (e.cg) ['desk8', 'desk', 'desk5'].forEach(f => { if (e.cg[f] === p.id) e.cg[f] = null; });
    _dutyComboApply(e, p.id, ds, parts, true);
  };
  const RK = ['ilgeun', 'ilgeun2', 'weekday8jin', 'weekday8jin2', 'weekend8jin', 'weekend8jin2', 'newsOh', 'newsOh2'];
  both.forEach(([sch, lvs]) => sch && Object.keys(sch).forEach(ds => {
    const e = sch[ds], k = key(deptOn(p, ds)); if (ds < today || !e || !k || comboOf(e, lvs && lvs[ds])) return;   // 복합 근무 날은 예전 부서 판단에서 뺌(X/CG 지원이 많아도 예전 부서 아님)
    let mine = RK.some(r => r !== 'ilgeun2' && e[r] === p.id);   // 역할 자리(8진·뉴.오·일근, 두 번째 자리 포함) 날 = 제 부서 날(11-29 r3) — 아래에서 자리+xr 명단의 xr 을 빼도 다음 저장 판단이 그대로(VW대 날이 xr 로 안 감)
    ['vw', 'cg', 'xr'].forEach(f => { const L = list(e, f); if (L && L.includes(p.id)) { if (f === k) mine = true; else cnt[f]++; } });
    if (mine) own++;
  }));
  const stale = Object.keys(cnt).find(f => cnt[f] >= 3 && cnt[f] > own);
  both.forEach(([sch, lvs]) => {
    if (!sch) return;
    Object.keys(sch).forEach(ds => {
      const e = sch[ds]; if (ds < today || !e) return;
      const lv = lvs && lvs[ds], parts = comboOf(e, lv);
      if (parts) {   // 복합 근무(11-29): 사본에 다시 넣어 보고 달라질 때만 진짜로 — PROJECT·SPORTS·조근으로 옮겨도(부서 글자 그대로 비교)
        const up = s => String(deptOn(s, ds) || '').toUpperCase(), same = up(old) === up(p);
        const sig = x => _importCellSignature(x, p.id, lv), role = x => RK.map(r => x[r] === p.id ? r : '').join();
        const xrK = x => RK.some(r => r !== 'ilgeun2' && x[r] === p.id) ? 'X' : 'C';   // xr 명단 = 역할 자리(8진·뉴.오·일근, 두 번째 자리 포함)가 있으면 표·홈이 자리+명단 두 번 셈 ↔ cg 명단은 한 번(11-29) — 다르게 봄
        const at = x => [x.vw && x.vw.workers, x.cg && x.cg.workers, x.xr, x.project, x.sports].map((L, i) => Array.isArray(L) && L.includes(p.id) ? ['V', 'C', xrK(x), 'P', 'S'][i] : '').join('')   // 셈 부서(XR=CG 합)·데스크
          + (x.vw && x.vw.desk === p.id ? 'v' : '') + (x.cg && ['desk8', 'desk', 'desk5'].some(f => x.cg[f] === p.id) ? 'c' : '');
        const t = JSON.parse(JSON.stringify(e)); reCombo(t, ds, parts);
        if (sig(t) === sig(e) || (same && (role(t) !== role(e) || at(t) === at(e)))) return;   // 부서 그대로인 날 = 셈 부서가 어긋났을 때만(역할 자리 없는 XR 의 xr↔cg 명단만 다름은 둠 — 예전 이동이 8진/CG 를 xr 로 옮긴 건 바로잡음)
        const fromImp = !(e.customCells && e.customCells[p.id] && e.customCells[p.id].text) && e.importedCells && e.importedCells[p.id];
        reCombo(e, ds, parts);
        if (fromImp) e.importedCells[p.id].signature = sig(e);   // 엑셀 칸 글자 계속 보이게
        moved.add(ds); return;
      }
      const to = key(deptOn(p, ds)); if (!to) return;   // 그냥 칸은 VW·CG·XR 명단만 옮김(예전 그대로)
      const was = key(deptOn(old, ds));
      // 역할 자리로 이미 새 부서 쪽 한 번(11-29 r2): XR 의 8진·8진2·뉴.오·뉴.오2(표·홈·_genVC 는 xr 명단 + 자리 = 두 번, cg·vw 명단 + 자리 = 한 번), 일근(자기 부서 명단 + 일근 = 두 번)
      //  → 예전 명단에서 빼기만 하고 새 명단엔 안 넣음. 부서 그대로인 XR 날도 xr 명단 + 자리(뉴.오 붓·다시 생성·예전 이동이 만든 두 번 셈)면 xr 명단만 뺌
      const dbl = (to === 'xr' && RK.some(r => r !== 'ilgeun' && r !== 'ilgeun2' && e[r] === p.id)) || (e.ilgeun === p.id && !_ilHolOut(ds));
      ['vw', 'cg', 'xr'].forEach(from => {
        const L = from === to && !(to === 'xr' && dbl) ? null : list(e, from); if (!L || !L.includes(p.id)) return;
        if ((from === 'vw' && e.vw.desk === p.id) || (from === 'cg' && [e.cg.desk8, e.cg.desk, e.cg.desk5].includes(p.id))) return;
        const imp = _importCellDisplay(e, p.id, lv), k = imp ? WORK_TYPE_MAP[_normalizeImportedWorkType(imp.text)] : null;
        if (k === 'vw-sub' || k === 'cg-sub' || _isVw2(e, p.id)) return;
        if (from !== to && !(from === was && was !== to) && k !== 'work' && from !== stale) return;
        L.splice(L.indexOf(p.id), 1);
        if (!dbl) { const T = list(e, to, true); if (!T.includes(p.id)) T.push(p.id); }
        if (imp) e.importedCells[p.id].signature = _importCellSignature(e, p.id, lv);
        moved.add(ds);
      });
      // 일근 + 같은 쪽 명단(11-29 r3): 일근은 이미 그 부서 쪽 한 명(VW → VW, CG·XR → CG) — 지원 명단(VW 사람 CG대·CG·XR 사람 VW대)이 옮긴 뒤 제 쪽이 되면 두 번 셈
      //  → 그 쪽 명단(VW → vw, CG·XR → cg·xr)만 뺌(일근 붓·_dutyComboApply 와 같게). 데스크·VW2·엑셀 'VW'·'CG' 칸은 그대로, 엑셀 칸은 서명 다시
      if (e.ilgeun === p.id && !_ilHolOut(ds)) (to === 'vw' ? ['vw'] : ['cg', 'xr']).forEach(f => {
        const L = list(e, f); if (!L || !L.includes(p.id) || (f === 'vw' && e.vw.desk === p.id) || (f === 'cg' && [e.cg.desk8, e.cg.desk, e.cg.desk5].includes(p.id)) || _isVw2(e, p.id)) return;
        const imp = _importCellDisplay(e, p.id, lv), k = imp ? WORK_TYPE_MAP[_normalizeImportedWorkType(imp.text)] : null; if (k === 'vw-sub' || k === 'cg-sub') return;
        L.splice(L.indexOf(p.id), 1); if (imp) e.importedCells[p.id].signature = _importCellSignature(e, p.id, lv);
        moved.add(ds);
      });
    });
  });
  return moved.size;   // 옮긴 날 수(배포·작성소에 같은 날이 있어도 하루로)
}
function _modalToggleActive(){
  const id=(document.getElementById('modal-edit-staff-id')||{}).value;
  const p=data.staff.find(x=>x.id===id); if(!p) return;
  p.active = p.active===false;   // false→활성, true/undefined→비활성
  saveData(data); renderStaffTable();
  const b=document.getElementById('modal-active-btn'); if(b) b.textContent = p.active===false ? '활성화' : '비활성화';
  toast(p.active===false?'비활성 처리됨':'활성화됨','success');
}
function _modalDeleteStaff(){
  const id=(document.getElementById('modal-edit-staff-id')||{}).value;
  const p=data.staff.find(x=>x.id===id); if(!p) return;
  const nm=document.getElementById('staff-del-name'); if(nm) nm.textContent=p.name;
  const ov=document.getElementById('staff-del-confirm'); if(ov) ov.style.display='flex';
}
function _hideDelConfirm(){ const ov=document.getElementById('staff-del-confirm'); if(ov) ov.style.display='none'; }
function _confirmDeleteStaff(){
  const id=(document.getElementById('modal-edit-staff-id')||{}).value;
  const p=data.staff.find(x=>x.id===id); if(!p){ _hideDelConfirm(); return; }
  data.staff=data.staff.filter(x=>x.id!==id);
  saveData(data); renderStaffTable(); _hideDelConfirm(); closeStaffModal(); toast('삭제됨','success');
}
document.getElementById('staff-edit-modal').addEventListener('click', function(e){
  if (e.target === this) closeStaffModal();
});

// 휴가신청 테이블 — 열 클릭 시 팝업
document.addEventListener('click', function(e){
  const cell = e.target.closest('.lreq-table [data-sid]');
  if (!cell) return;
  e.stopPropagation();
  openLrPopup(cell.dataset.sid);
});
// 근무표 테이블 — 열(사람) 아무 셀이나 클릭 시 그 사람 근무 팝업 (관리자는 셀 편집 우선이라 제외)
document.addEventListener('click', function(e){
  if (isAdmin) return;
  const cell = e.target.closest('.excel-table [data-sid]');
  if (!cell || !document.getElementById('view-table')?.classList.contains('active')) return;
  openPersonSchedule(cell.dataset.sid);
});

// 열 호버 하이라이트 — getBoundingClientRect 방식으로 colspan/rowspan 무관하게 정확히 동작
(function(){
  let lastTable=null, lastMidX=-1;
  function clearHl(table){
    (table||document).querySelectorAll('.col-hl').forEach(el=>el.classList.remove('col-hl'));
  }
  function hlColumn(table, midX){
    table.querySelectorAll('tr').forEach(tr=>{
      [...tr.cells].forEach(c=>{
        if(c.colSpan>1) return; // 부서 그룹 헤더 스킵
        const r=c.getBoundingClientRect();
        if(r.left<=midX && r.right>midX) c.classList.add('col-hl');
      });
    });
  }
  document.addEventListener('mouseover',function(e){
    const cell=e.target.closest('.excel-table td,.excel-table th');
    if(!cell){clearHl(lastTable);lastTable=null;lastMidX=-1;return;}
    const table=cell.closest('.excel-table');
    const r=cell.getBoundingClientRect();
    const midX=(r.left+r.right)/2;
    if(table===lastTable && Math.abs(midX-lastMidX)<2) return;
    clearHl(lastTable);
    lastTable=table; lastMidX=midX;
    hlColumn(table, midX);
  });
  document.addEventListener('mouseout',function(e){
    if(!e.relatedTarget?.closest('.excel-table')){clearHl(lastTable);lastTable=null;lastMidX=-1;}
  });
})();
// 직원B 편집 창의 WISE 휴가 내역(가져오기 버튼·붙여넣기 포함) — 내용은 js/workshop.js _wlListHTML·_wlBar
let _wlModalId=null;
function _wlStaffModalRefresh(id){
  if(id) _wlModalId=id; const box=document.getElementById('modal-wise-leave'); if(!box||!_wlModalId) return;
  box.innerHTML=_wlListHTML(_wlModalId);   // 가져오기 버튼은 관리자 패널 '휴가' 탭에만
}
// 접어 둔 칸(계약·파견·수습·부서 이동 예약) 제목 옆 요약 — 접혀 있어도 값이 있는지 보이게
function _smFoldSummary(){
  const v=id=>(document.getElementById(id)||{}).value||'', rng=(a,b)=>{ const x=v(a), y=v(b); return x||y ? (x||'…')+' ~ '+(y||'…') : '없음'; };
  const sum={ contract:rng('modal-contract-start','modal-contract-end'), dispatch:rng('modal-dispatch-start','modal-dispatch-end'), probation:rng('modal-probation-start','modal-probation-end'),
    dsched:_modalDeptSched.some(h=>h.start!=='0000-01-01') ? _modalDeptSched.filter(h=>h.start!=='0000-01-01').map(h=>h.start.slice(2).replace(/-/g,'.')+' '+h.dept+(h.desk==null?'':h.desk?'·데스크'+h.desk:'·데스크 없음')).join(', ') : '없음' };   // '처음부터'(이동 전 부서, 10-27)는 요약에서 뺌
  document.querySelectorAll('#staff-edit-modal .sm-fold-sum').forEach(el=>{ const t=sum[el.dataset.sum]||''; el.textContent=t; el.classList.toggle('empty', t==='없음'); });
}
