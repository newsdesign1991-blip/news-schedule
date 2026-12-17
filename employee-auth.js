let employeePending=null,employeeBusy=false,employeeAdminPass='',employeeAdminMode='';
const employeeEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function employeeApi(action,extra={}){
 const body={action,token:currentUser?.authToken||employeePending?.authToken||'',...extra};
 return typeof ndMasterNeeds==='function'&&ndMasterNeeds(body)?ndMasterSend(body,employeeSend):employeeSend(body);   // 마스터 요청은 이 컴퓨터의 서명을 붙임(js/master-pc.js)
}
async function employeeSend(body){
 let res;try{res=await fetch(SB_URL+'/functions/v1/employee-auth',{method:'POST',headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});}catch(e){throw new Error(e.message==='Design preview is read-only'?'디자인 시안에서는 로그인할 수 없습니다. 실제 앱에서 로그인해 주세요.':'로그인 서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.')}
 return employeeParse(res);
}
async function employeeParse(res){const r=await res.json();if(!res.ok){const e=Object.assign(new Error(r.error||'연결하지 못했습니다.'),{status:res.status,code:r.code,open:r.open,now:r.now});throw e}return r}
function employeeAdminCredential(mode,password){employeeAdminPass=mode==='test'?'':password;employeeAdminMode=mode==='test'?'':mode}
function employeeClearAdmin(){employeeAdminPass='';employeeAdminMode='';const host=document.getElementById('employee-accounts');if(host)host.replaceChildren()}
function employeeLoginScreen(message=''){
 document.getElementById('employee-loading')?.remove();
 currentUser=null;employeePending=null;localStorage.removeItem(USER_KEY);sessionStorage.removeItem('nd_admin');
 if(typeof adminLogout==='function')adminLogout();
 document.getElementById('employee-change')?.remove();
 const ov=document.getElementById('login-overlay');ov.classList.remove('leaving','bg-leaving');ov.style.display='flex';
 document.getElementById('login-pin-input').value='';document.getElementById('login-name-error').textContent=message;_updateUserHeader();
}
function employeeLegacyNotice(saved){
 const key='nd_login_upgrade_seen_'+(saved.staffId||saved.name||'legacy');
 if(localStorage.getItem(key)){employeeLoginScreen();return}
 document.getElementById('employee-loading')?.remove();
 const el=document.createElement('div');el.className='nd-modal';el.id='employee-upgrade';
 el.innerHTML='<div class="nd-pop employee-dialog" role="dialog" aria-modal="true" aria-labelledby="employee-upgrade-title"><div class="employee-head"><h2 id="employee-upgrade-title">로그인 방식이 변경되었습니다</h2></div><div class="employee-form"><p>근무 교환 등 새로운 기능을 위해 비밀번호 로그인이 적용되었습니다.</p><p>확인을 누르면 기존 로그인이 해제됩니다. 이름과 초기 비밀번호 <b>000000</b>으로 로그인한 뒤, 숫자 6자리 새 비밀번호를 설정해 주세요.</p><button class="btn btn-primary">확인하고 다시 로그인</button></div></div>';
 el.querySelector('button').onclick=()=>{localStorage.setItem(key,'1');el.remove();employeeLoginScreen()};document.body.appendChild(el);el.querySelector('button').focus({preventScroll:true});
}
async function employeeRestore(){
 const saved=currentUser;currentUser=null;document.getElementById('login-overlay').style.display='none';
 if(!saved?.authToken){if(saved)employeeLegacyNotice(saved);else employeeLoginScreen();return}
 try{
  // dashboard.html <head>에서 데이터와 함께 미리 시작한 로그인 확인이 있으면 그 응답을 씀(연결 실패면 지금 다시 요청)
  const b=globalThis.__ndBootSession;globalThis.__ndBootSession=null;let r=null;
  if(b&&b.token===saved.authToken){try{r=await employeeParse(await b.res)}catch(e){if(e.status)throw e;r=null}}
  if(!r)r=await employeeApi('session',{token:saved.authToken});
  const user={...r.user,authToken:saved.authToken};
  document.getElementById('employee-loading')?.remove();
  if(r.mustChange){employeePending=user;localStorage.removeItem(USER_KEY);employeeChangeDialog();return}
  currentUser=user;localStorage.setItem(USER_KEY,JSON.stringify(user));_updateUserHeader();
  if(user.adminRole){_enterAdmin(user.adminRole);showView('admin')}else _recordLogin(false);
 }catch(e){
  if(e.status===401){employeeLoginScreen('비밀번호로 다시 로그인해 주세요.');return}
  // A connection failure must not delete a valid saved login.
  let host=document.getElementById('employee-loading');if(!host){host=document.createElement('div');host.id='employee-loading';document.body.appendChild(host)}
  host.innerHTML='<p>로그인 상태를 확인하지 못했습니다.</p><button class="btn btn-primary">다시 시도</button>';
  host.querySelector('button').onclick=()=>{currentUser=saved;employeeRestore()};
 }
}
function employeeAdminDialog(mode='admin'){
 if(mode==='master')return ndMasterDialog();   // 정해진 컴퓨터에서만(js/master-pc.js)
 document.getElementById('employee-admin-login')?.remove();const el=document.createElement('div');el.id='employee-admin-login';el.className='nd-modal';
 el.innerHTML='<div class="nd-pop employee-dialog" role="dialog" aria-modal="true" aria-labelledby="employee-admin-title"><div class="employee-head"><h2 id="employee-admin-title">관리자 로그인</h2></div><form class="employee-form"><label>비밀번호<input id="employee-admin-pin" type="password" autocomplete="current-password" required></label><p id="employee-admin-login-error" role="status"></p><button class="btn btn-primary" type="submit">로그인</button><button class="btn btn-outline" type="button" onclick="document.getElementById(&quot;employee-admin-login&quot;).remove()">돌아가기</button></form></div>';
 el.querySelector('form').onsubmit=async e=>{e.preventDefault();if(employeeBusy)return;employeeBusy=true;try{const r=await employeeApi('adminLogin',{mode:'admin',password:document.getElementById('employee-admin-pin').value});currentUser=r.user;localStorage.setItem(USER_KEY,JSON.stringify(currentUser));el.remove();document.getElementById('login-overlay').style.display='none';_updateUserHeader();_enterAdmin(currentUser.adminRole);showView('admin')}catch(err){document.getElementById('employee-admin-login-error').textContent=err.message}finally{employeeBusy=false}};
 document.body.appendChild(el);
}
async function employeeLogin(){
 if(employeeBusy)return;const err=document.getElementById('login-name-error'),name=document.getElementById('login-name-input').value.trim(),pin=document.getElementById('login-pin-input').value;
 if(!name||!/^\d{6}$/.test(pin)){err.textContent='이름과 숫자 6자리 비밀번호를 입력하세요.';return}
 employeeBusy=true;err.textContent='로그인 확인 중…';
 try{const r=await employeeApi('login',{name,pin});document.getElementById('login-pin-input').value='';err.textContent='';if(r.mustChange){employeePending=r.user;currentUser=null;employeeChangeDialog()}else employeeEnter(r.user)}catch(e){err.textContent=e.message}finally{employeeBusy=false}
}
function employeeEnter(user){employeePending=null;currentUser=user;localStorage.setItem(USER_KEY,JSON.stringify(user));document.getElementById('employee-change')?.remove();_updateUserHeader();showView('home');_recordLogin(true);_startLoginSequence(user.name)}
function employeeChangeDialog(){
 document.getElementById('employee-change')?.remove();const el=document.createElement('div');el.id='employee-change';el.className='nd-modal';
 el.innerHTML=`<div class="nd-pop employee-dialog" role="dialog" aria-modal="true" aria-labelledby="employee-change-title"><div class="employee-head"><h2 id="employee-change-title">새 비밀번호 설정</h2><p>처음 로그인했거나 비밀번호가 초기화되었습니다.<br>새 비밀번호를 설정해야 이용할 수 있습니다.</p></div><form class="employee-form" onsubmit="event.preventDefault();employeeChange()"><label>새 비밀번호<input id="employee-new-pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required placeholder="숫자 6자리"></label><label>새 비밀번호 확인<input id="employee-confirm-pin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required placeholder="한 번 더 입력"></label><p class="employee-hint">기본 비밀번호 000000은 사용할 수 없습니다.</p><p id="employee-change-error" role="status"></p><button class="btn btn-primary" type="submit">변경하고 시작하기</button><button class="btn btn-outline" type="button" onclick="employeeCancel()">로그인으로 돌아가기</button></form></div>`;
 el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation()}if(e.key==='Tab'){const items=[...el.querySelectorAll('input,button')];if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus()}}});
 document.body.appendChild(el);el.querySelector('button').focus({preventScroll:true});
}
async function employeeCancel(){try{await employeeApi('logout')}catch{}employeeLoginScreen()}
async function employeeChange(){
 if(employeeBusy)return;const pin=document.getElementById('employee-new-pin').value,confirm=document.getElementById('employee-confirm-pin').value,err=document.getElementById('employee-change-error');
 if(!/^\d{6}$/.test(pin)||pin==='000000'){err.textContent='000000을 제외한 숫자 6자리로 입력하세요.';return}if(pin!==confirm){err.textContent='두 비밀번호가 일치하지 않습니다.';return}
 employeeBusy=true;try{const r=await employeeApi('change',{pin});employeeEnter(r.user)}catch(e){err.textContent=e.message}finally{employeeBusy=false}
}
async function employeeCheckSession(){if(document.hidden||!currentUser?.authToken||employeeBusy)return;try{const r=await employeeApi('session');if(r.mustChange)employeeLoginScreen('비밀번호를 다시 설정해 주세요.')}catch(e){if(e.status===401)employeeLoginScreen(e.message);return}if(isMaster)ndMasterCheck()}
async function employeeAccounts(){
 const host=document.getElementById('employee-accounts');if(!host)return;
 if(!isAdmin||isAdminTest){host.textContent='관리자 또는 마스터 계정으로 이용해 주세요.';return}
 if(!employeeAdminPass&&!currentUser?.adminRole&&!isMaster){host.innerHTML='<form class="employee-form" onsubmit="event.preventDefault();employeeUnlock()"><label>관리자 확인<input id="employee-admin-password" type="password" autocomplete="current-password" required placeholder="현재 모드의 비밀번호"></label><button class="btn btn-primary">확인</button><p id="employee-admin-error" role="status"></p></form>';return}
 host.textContent='직원 계정을 불러오는 중…';
 try{
  // PC 근무표 앱 판(10-22 사용자): 로그인 기록(login_log)에서 이 사람이 쓴 근무표 앱 PC 마다 판 — 두 대면 둘 다, 최신 아니면 주황, 7일 넘게 기록 없으면 흐리게
  const logP=fetch(SB_URL+'/rest/v1/login_log?select=device_id,staff_id,name,ua,last_login&order=last_login.desc',{headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY}}).then(x=>x.ok?x.json():[]).catch(()=>[]);
  const r=await employeeApi('accounts',ndAdminAuth());
  const appBy={};let newest='';
  const logRows=await logP, phoneBy={};   // 휴대폰 앱(홈 화면)으로 쓴 사람(10-22) — 7일 넘게 기록 없으면 흐리게
  if(typeof _ndPwa==='function')logRows.filter(x=>_ndPwa(x.ua)).forEach(x=>{phoneBy[x.staff_id]=phoneBy[x.staff_id]||_ndRecentLog(x)});
  if(typeof _ndAppDevices==='function'){Object.assign(appBy,_ndAppDevices(logRows));newest=Object.values(appBy).flat().filter(x=>x.recent).map(x=>x.v).reduce((m,v)=>!m||_ndCmpVer(v,m)>0?v:m,'')}
  const verChips=a=>(appBy[a.staffId]||[]).map(x=>`<em class="ea-ver${!x.recent?' stale':x.v===newest?'':' behind'}" title="근무표 앱(PC) 판${!x.recent?' — 7일 넘게 기록 없음':x.v===newest?'':' — 아직 '+employeeEsc(newest)+' 전'}">PC ${employeeEsc(x.v)}</em>`).join('');
  const groups=[{title:'직원A',type:'employee',accounts:[]},{title:'직원B',type:'freelancer',accounts:[]}];
  r.accounts.forEach(a=>{const person=(data.staff||[]).find(s=>s.id===a.staffId);groups[person?.employmentType==='freelancer'?1:0].accounts.push(a)});
  if(typeof staffOrgSort==='function')groups.forEach(g=>{g.accounts=staffOrgSort(g.accounts,a=>(data.staff||[]).find(s=>s.id===a.staffId))});   // 직원 관리와 같은 건제 순서(10-22)
  // 알림 켠 기기(11-07): PC·모바일 따로 — 서버(employee-auth)가 push_subs 로 세어 줌. 옛 함수거나 못 읽었으면 notify 가 없어 안 보임. PC는 대마다 받아서 2대면 2대로, 모바일은 사람당 1건만 가서 켬·끔만
  const ntChip=(label,n,count)=>`<em class="ea-nt${n?' on':''}" title="${label} 알림 ${n?'켬':'안 켬'}">${label}${count&&n>1?' '+n+'대':''} ${n?'켬':'끔'}</em>`;
  const notifyRow=a=>a.notify?`<div class="ea-notify"><span>알림</span>${ntChip('PC',a.notify.pc,true)}${ntChip('모바일',a.notify.mobile)}</div>`:'';
  const hasNotify=r.accounts.some(a=>a.notify), ntCount=k=>r.accounts.filter(a=>a.notify?.[k]>0).length;
  // 카드 = 직원 관리 카드(css/admin.css .staff-card)와 같은 세로형·부서 색 빛(10-22), 비밀번호 설정 완료는 카드 전체 파랑(글자 표시는 뺌), 칩은 PC 앱 판만
  const card=(a,g)=>`<div class="staff-card ea-card" style="--dc:${typeof staffDeptColor==='function'?staffDeptColor(a.dept):'#64748b'}" data-password-ready="${a.mustChange===false}"><div class="sc-body"><div class="sc-name-row"><span class="sc-name">${employeeEsc(a.name)}</span><span class="dept-badge ${employeeEsc(a.dept)}" style="font-size:9.5px;">${employeeEsc(a.dept)}</span></div><div class="sc-sub">${g.title}</div><div class="sc-tags">${verChips(a)}${a.staffId in phoneBy?`<em class="ea-ver ea-phone${phoneBy[a.staffId]?'':' stale'}" title="휴대폰 앱(홈 화면)으로 써요${phoneBy[a.staffId]?'':' — 7일 넘게 기록 없음'}" aria-label="휴대폰 앱 사용"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg></em>`:''}</div>${notifyRow(a)}${r.master?`<details class="ea-pw"><summary>비밀번호 보기</summary><output>${employeeEsc(a.pin)}</output></details>`:''}<div class="ea-bot"><button class="btn btn-outline" data-reset-id="${employeeEsc(a.staffId)}">초기화</button></div></div></div>`;
  host.innerHTML=`<p class="employee-hint">${r.master?'마스터 모드에서는 직원 비밀번호를 조회하고 초기화할 수 있습니다.':'관리자 모드에서는 직원 비밀번호를 초기화할 수 있습니다.'}</p><p class="employee-hint">파란색 카드는 비밀번호 설정이 완료된 계정입니다.</p>${hasNotify?`<p class="employee-hint">알림을 켠 사람: PC ${ntCount('pc')}명 · 모바일 ${ntCount('mobile')}명 (전체 ${r.accounts.length}명)</p>`:''}<div class="staff-cards-wrap ea-wrap">`+groups.map(g=>`<section class="sc-section" aria-label="${g.title}"><h4 class="sc-sec-h ${g.type}">${g.title} <span class="sc-sec-cnt">${g.accounts.length}명</span></h4><div class="staff-cards">${g.accounts.length?g.accounts.map(a=>card(a,g)).join(''):'<div class="sc-empty">해당 계정이 없습니다.</div>'}</div></section>`).join('')+'</div>';
  if(r.master&&typeof ctrMountGrants==='function')ctrMountGrants(host,r.accounts);   // 파견·프리랜서 명단 볼 수 있는 사람 넣고 빼기(12-17, 마스터만)
  host.querySelectorAll('[data-reset-id]').forEach(button=>button.onclick=()=>employeeReset(button.dataset.resetId,r.accounts.find(a=>a.staffId===button.dataset.resetId)?.name));
 }
 catch(e){employeeClearAdmin();host.textContent=e.message;const retry=document.createElement('button');retry.className='btn';retry.textContent='다시 확인';retry.onclick=employeeAccounts;host.appendChild(retry)}
}
function employeeUnlock(){employeeAdminCredential('admin',document.getElementById('employee-admin-password').value);employeeAccounts()}
async function employeeReset(id,name){
 if(employeeBusy||!confirm(name+'님의 비밀번호를 000000으로 초기화할까요? 기존 로그인은 해제되고, 다음 로그인 시 새 비밀번호를 설정해야 합니다.'))return;
 employeeBusy=true;try{await employeeApi('reset',{staffId:id,...ndAdminAuth()});if(id===currentUser?.staffId)employeeLoginScreen('비밀번호가 000000으로 초기화되었습니다.');else{toast('초기화했습니다. 다음 로그인 시 변경해야 합니다.','success');await employeeAccounts()}}catch(e){toast(e.message,'error')}finally{employeeBusy=false}
}
// 11-21: 30초 → 30분(서버 함수 호출·전송량 줄이기). 다시 볼 때는 마지막 확인 5분 지났을 때만
let _empChkAt=Date.now();
function _empChkDue(){if(Date.now()-_empChkAt<5*60e3)return;_empChkAt=Date.now();employeeCheckSession()}
setInterval(()=>{_empChkAt=Date.now();employeeCheckSession()},30*60e3);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)_empChkDue()});
