/* [모듈] js/nav-admin.js — 탭 전환(showView)·관리자/마스터 로그인 | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== NAV =====
function showView(v) {
  const _prevView = currentView;   // 슬라이드 방향 판단용
  if (v==='contract' && !document.getElementById('view-contract')) v = 'home';   // 파견·프리랜서: 볼 수 있는 사람에게만 화면이 있음(js/contract-staff.js _ctrMount)
  document.querySelectorAll('.view').forEach(el => el.classList.remove('active','nd-slide-r','nd-slide-l'));
  document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));
  const _tv = document.getElementById('view-'+v);
  _tv.classList.add('active');
  // 탭 순서: 홈(1) 근무표(2) 달력(3) 휴가(4) 작성소(5) — 오른쪽 탭이면 오른쪽에서, 왼쪽 탭이면 왼쪽에서 슬라이드
  const _ord = {home:1,table:2,cgassign:2.5,month:3,project:4,leavereq:5,contract:5.5,workshop:6,admin:7};
  if (_ord[v] && _ord[_prevView] && v!==_prevView) {
    _tv.classList.add(_ord[v] > _ord[_prevView] ? 'nd-slide-r' : 'nd-slide-l');
  }
  const labels = {home:'홈',table:'근무표',month:'달력',leavereq:'휴가신청',workshop:'근무표 작성소',admin:'관리자'};
  document.querySelectorAll('.nav-btn').forEach(el => {
    if (el.textContent.trim() === (labels[v]||v)) el.classList.add('active');
  });
  document.querySelectorAll('.fnav-btn').forEach(el => el.classList.toggle('active', el.getAttribute('data-view')===v));
  document.querySelectorAll('.snav-btn').forEach(el => el.classList.toggle('active', el.getAttribute('data-view')===v));
  currentView = v;
  if (ND_APP && typeof _ndTitlebarSync === 'function') _ndTitlebarSync();
  if (v==='home'){ if (_prevView!=='home' && typeof homeDay!=='undefined') homeDay=null; renderHome(); const _lov=document.getElementById('login-overlay'); const _login=(_lov && getComputedStyle(_lov).display!=='none') || _tv.classList.contains('home-enter'); if(!_login){ _tv.classList.remove('home-anim'); void _tv.offsetWidth; _tv.classList.add('home-anim'); setTimeout(function(){_tv.classList.remove('home-anim');},1200); } }
  else if (v==='table') renderTable();
  else if (v==='month') setCalMode('mine');
  else if (v==='project') renderProject();
  else if (v==='cgassign') renderCgAssign();   // CG배정 현황(js/cg-assign.js) — 보는 동안만 NDS 20초마다
  else if (v==='leavereq') renderLeaveReqView();
  else if (v==='contract') renderContract(_prevView!=='contract');   // 파견·프리랜서 관리(js/contract-staff.js) — 권한 없으면 홈으로
  else if (v==='workshop') { if(!isAdmin){showView('home');return;} renderWorkshop(); }
  else if (v==='admin') { if(!isAdmin){ showView('home'); return; } document.getElementById('login-area').style.display='none'; document.getElementById('admin-area').style.display='block'; renderAdminPanel(); }
}
function toggleAdmin() {
  if (currentView === 'admin') { showView('home'); document.getElementById('admin-toggle').classList.remove('active'); return; }
  document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
  document.getElementById('view-admin').classList.add('active');
  document.getElementById('admin-toggle').classList.add('active');
  currentView = 'admin';
  if (!isAdmin) {
    document.getElementById('login-area').style.display='block';
    document.getElementById('admin-area').style.display='none';
    _updateTestPwHint();
  } else { renderAdminPanel(); }
  if (ND_APP) _ndTitlebarSync();
}
function adminLogout() {
  const standalone=!!currentUser?.adminRole;
  employeeClearAdmin();
  ndMasterDrop();   // 직원 로그인 위의 마스터도 끝(js/master-pc.js)
  isAdmin = false; isMaster = false; isAdminTest = false;
  try{ sessionStorage.removeItem('nd_admin'); }catch(e){}
  _setAdminNav(false);
  document.getElementById('login-area').style.display='block';
  document.getElementById('admin-area').style.display='none';
  ['pw-admin','pw-test'].forEach(id=>{ const e=document.getElementById(id); if(e) e.value=''; });
  _updateTestPwHint();
  if(standalone)employeeCancel();
}

// 관리자 테스트 상자 안내: 비밀번호를 그대로 보여 줌(누구나 둘러볼 수 있게 — 테스트 모드는 저장이 안 됨). 마스터가 바꾸면 따라 바뀜, 비우면 꺼짐
function _updateTestPwHint() {
  const el=document.getElementById('test-pw-hint'); if(!el) return;
  let pw=''; try { pw=data.adminTestPass?atob(data.adminTestPass):''; } catch(e) { pw=''; }
  el.textContent='';
  if (!pw) { el.textContent='지금은 꺼져 있습니다'; return; }
  el.append('비밀번호 '); const b=document.createElement('b'); b.textContent=pw; el.append(b);
}
// ===== LOGIN ===== (모드별 명시 로그인: 관리자/관리자테스트 박스. 마스터 = 하단 투명 버튼 → ndMasterDialog, 정해진 컴퓨터에서만·비밀번호는 서버가 확인)
function doLoginMode(mode) {
  const inMap = { admin:'pw-admin', test:'pw-test' };
  const errMap = { admin:'login-err-admin', test:'login-err-test' };
  const passMap = { admin:data.adminPass, test:data.adminTestPass };
  const inEl = document.getElementById(inMap[mode]);
  const errEl = document.getElementById(errMap[mode]);
  if (errEl) errEl.textContent='';
  if (mode==='test' && !data.adminTestPass) { if(errEl) errEl.textContent='관리자 테스트가 비활성화돼 있습니다.'; return; }
  if (btoa(inEl.value) === passMap[mode]) {
    employeeAdminCredential(mode,inEl.value);
    // 관리자 화면으로 전환 후 입장
    document.querySelectorAll('.view').forEach(el=>el.classList.remove('active'));
    document.getElementById('view-admin').classList.add('active');
    document.getElementById('admin-toggle')?.classList.add('active');
    currentView='admin';
    inEl.value='';
    _enterAdmin(mode);
  } else {
    if (errEl) errEl.textContent='비밀번호가 틀렸습니다.';
  }
}
function _enterAdmin(mode) {
  isAdmin = true;
  try{ sessionStorage.setItem('nd_admin', mode); }catch(e){}
  isMaster = (mode === 'master');
  isAdminTest = (mode === 'test');
  _setAdminNav(true);
  document.getElementById('login-area').style.display='none';
  document.getElementById('admin-area').style.display='block';
  renderAdminPanel();
  if (mode === 'master') showAdminTab('settings');
  _updateAdminModeUI();
  // 근무표 앱(설치판): 관리자로 들어오면 관리자 화면 대신 작성소부터(부르는 쪽의 showView('admin') 다음에)
  if (ND_APP) setTimeout(() => { if (isAdmin && (currentView === 'admin' || currentView === 'home')) showView('workshop'); }, 0);
}
function _updateAdminModeUI() {
  const bar = document.getElementById('admin-mode-bar');
  if (bar) bar.innerHTML = (isAdminTest ? '👁 관리자 테스트 모드 — 읽기 전용(수정 저장 안 됨)' : isMaster ? '👑 마스터 모드' : '🔐 관리자 모드') + ' <button onclick="adminLogout()">로그아웃</button>';
  const ab = document.getElementById('admin-pw-box'); if (ab) ab.style.display = (isAdmin && !isMaster && !isAdminTest) ? '' : 'none';
  const mb = document.getElementById('master-pw-box'); if (mb) mb.style.display = isMaster ? '' : 'none';
  const lt = document.getElementById('tab-loginlog'); if (lt) lt.style.display = isMaster ? '' : 'none';  // 로그인 기록 탭은 마스터만
  const av = document.getElementById('tab-avoid'); if (av) av.style.display = isAdminTest ? 'none' : '';  // 관리자 테스트엔 특수근무 제외 탭 숨김
}
async function masterSetPw(which) {
  if (!isMaster) { toast('마스터 모드에서만 변경할 수 있습니다.','error'); return; }
  const map = { admin:'master-pw-admin', test:'master-pw-test', master:'master-pw-master' };
  const el = document.getElementById(map[which]); const v = (el.value||'').trim();
  if (which !== 'test' && v.length < 4) { toast('4자 이상 입력하세요.','error'); return; }   // 테스트는 빈값=비활성 허용
  if (which === 'master') {   // 서버에만 저장(근무표 데이터에는 안 적음)
    try { await ndMasterSetPass(v); el.value=''; toast('마스터 비밀번호 설정됨','success'); } catch(e) { toast(e.message,'error'); }
    return;
  }
  if (which === 'admin') data.adminPass = btoa(v);
  else if (which === 'test') data.adminTestPass = v ? btoa(v) : '';
  saveData(data); el.value='';
  toast((which==='admin'?'관리자':v?'관리자 테스트':'관리자 테스트 비활성화') + ' 비밀번호 ' + (which==='test'&&!v?'됨':'설정됨'),'success');
  if(document.getElementById('master-pw-reveal')?.dataset.shown==='1') revealMasterPws(), revealMasterPws();  // 보기 중이면 갱신
}
function revealMasterPws() {
  if (!isMaster) { toast('마스터 모드에서만 볼 수 있습니다.','error'); return; }
  const el = document.getElementById('master-pw-reveal');
  if (el.dataset.shown === '1') { el.dataset.shown='0'; el.style.display='none'; el.innerHTML=''; return; }
  const dec = v => { try { return v ? atob(v) : ''; } catch(e) { return '(읽기 오류)'; } };
  const esc = s => (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const admin = dec(data.adminPass);
  const test = data.adminTestPass ? dec(data.adminTestPass) : '(비활성)';
  el.innerHTML = `<div style="font-size:13px;line-height:2;font-family:ui-monospace,monospace;">`+
    `🔐 관리자: <b style="color:var(--text);">${esc(admin)}</b><br>`+
    `👁 관리자 테스트: <b style="color:var(--text);">${esc(test)}</b><br>`+
    `👑 마스터: <span style="color:var(--muted);">서버에만 있어 볼 수 없습니다</span></div>`+
    `<div style="font-size:11px;color:var(--muted);margin-top:6px;">※ 마스터만 볼 수 있습니다.</div>`;
  el.dataset.shown='1'; el.style.display='block';
}

