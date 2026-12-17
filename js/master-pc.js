/* [모듈] js/master-pc.js — 마스터 계정은 정해진 컴퓨터 한 대에서만(12-17): 이 PC 앱 안의 꺼낼 수 없는 열쇠로 마스터 요청마다 서명, 마스터 로그인·컴퓨터 정하기 창 | 서버 확인 = swap-backend/supabase/functions/_shared/master.mjs, 컴퓨터 정하기·풀기 = swap-backend/master-pc.sql */
// 열쇠는 이 PC 근무표 앱의 IndexedDB(nd-master)에만 있고 화면 코드로도 값을 못 꺼냄(extractable:false). 설치된 앱과 개발판은 저장 자리가 달라 각각 한 번씩 등록.
const MASTER_OTHER = '마스터는 정해진 컴퓨터의 근무표 앱에서만 들어갈 수 있습니다.', MASTER_TOK = 'nd_master';
let _mpKeyP = null, _mpSkew = 0;
const _mpBytes = s => new TextEncoder().encode(s);
const _mpSha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', _mpBytes(s)))].map(x => x.toString(16).padStart(2,'0')).join('');
function _mpDb(mode, run) {
  return new Promise((ok, bad) => {
    const o = indexedDB.open('nd-master', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('k');
    o.onerror = () => bad(o.error);
    o.onsuccess = () => { const t = o.result.transaction('k', mode), q = run(t.objectStore('k')); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = t.onabort = () => { o.result.close(); bad(t.error); }; };
  });
}
/** 이 PC 의 열쇠 {x,y,id,key} — 없으면 null, make 면 새로 만듦 */
async function _mpKey(make) {
  let k = await (_mpKeyP ||= _mpDb('readonly', s => s.get('key')).catch(() => null));
  if (!k && make) {
    const p = await crypto.subtle.generateKey({ name:'ECDSA', namedCurve:'P-256' }, false, ['sign','verify']), j = await crypto.subtle.exportKey('jwk', p.publicKey);
    k = { x:j.x, y:j.y, id:(await _mpSha(j.x+'.'+j.y)).slice(0,32), key:p.privateKey };
    await _mpDb('readwrite', s => s.put(k, 'key')); _mpKeyP = Promise.resolve(k);
    try { navigator.storage?.persist?.(); } catch(e) {}
  }
  return k || null;
}
/** 서명을 붙여 보낼 요청인지: 마스터 로그인 표('admin.m.')를 쓰는 것과 마스터로 들어가는 것 */
function ndMasterNeeds(body) { return String(body.token||'').startsWith('admin.m.') ? body.action!=='logout' : body.action==='masterRegister' || (body.action==='adminLogin' && body.mode==='master'); }
/** send(본문)에 이 컴퓨터의 서명을 붙여 보냄. PC 시계가 틀리면 서버 시각에 맞춰 한 번 더 */
async function ndMasterSend(body, send) {
  for (let n = 0; ; n++) {
    const k = await _mpKey(), at = Date.now() + _mpSkew;
    if (k) body = { ...body, pc:{ id:k.id, at, sig:btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign({ name:'ECDSA', hash:'SHA-256' }, k.key, _mpBytes(`nd-master:${body.action}:${at}:${await _mpSha(body.token||'')}`))))) } };
    try { return await send(body); } catch(e) { if (n || e.code!=='clock' || !e.now) throw e; _mpSkew = e.now - Date.now(); }
  }
}
/** 지금 마스터 로그인 표: 마스터 계정으로 로그인했거나, 직원 로그인 위에 마스터로 들어온 것(이 창을 닫으면 끝) */
function ndMasterToken() { if (currentUser?.adminRole==='master') return currentUser.authToken; try { return sessionStorage.getItem(MASTER_TOK)||''; } catch(e) { return ''; } }
/** 관리 요청에 붙일 것 — 마스터는 로그인 표, 관리자는 전처럼 */
function ndAdminAuth() { return isMaster ? { token:ndMasterToken() } : { adminPassword:employeeAdminPass, mode:employeeAdminMode }; }
function ndMasterDrop() { let t = ''; try { t = sessionStorage.getItem(MASTER_TOK)||''; sessionStorage.removeItem(MASTER_TOK); } catch(e) {} if (t) employeeApi('logout', { token:t }).catch(() => {}); }
/** 직원 로그인 위의 마스터: 새로고침 뒤 이어 가기·오래 켜 둔 창 확인. 서버가 아니라고 하면 끝 */
async function ndMasterCheck() {
  let t = ''; try { t = sessionStorage.getItem(MASTER_TOK)||''; } catch(e) {}
  if (!t || !currentUser || currentUser.adminRole) return;
  try { const r = await employeeApi('session', { token:t }); if (r.user?.adminRole==='master' && !isMaster) _enterAdmin('master'); }
  catch(e) { if (e.status===401 || e.status===403) { try { sessionStorage.removeItem(MASTER_TOK); } catch(x) {} if (isMaster) { adminLogout(); toast(e.message,'error'); } } }
}
function _mpEnter(user) {
  if (currentUser && !currentUser.adminRole) { try { sessionStorage.setItem(MASTER_TOK, user.authToken); } catch(e) {} }   // 직원 로그인은 그대로 두고 그 위에
  else { currentUser = user; localStorage.setItem(USER_KEY, JSON.stringify(user)); document.getElementById('login-overlay').style.display = 'none'; _updateUserHeader(); }
  _enterAdmin('master'); showView('admin'); document.getElementById('admin-toggle')?.classList.add('active');
}

/** 마스터 로그인 창: 컴퓨터부터 확인 → 정해진 컴퓨터면 비밀번호, SQL 로 등록을 열어 둔 때면 이 컴퓨터로 정하기, 아니면 안내만 */
async function ndMasterDialog() {
  document.getElementById('employee-admin-login')?.remove();
  const el = document.createElement('div'); el.id = 'employee-admin-login'; el.className = 'nd-modal';
  el.innerHTML = '<div class="nd-pop employee-dialog" role="dialog" aria-modal="true" aria-labelledby="mp-title"></div>';   // 창은 그대로 두고 속만 바꿈(다시 깜빡이지 않게)
  const draw = (title, sub, inner, run) => {
    el.firstChild.innerHTML = `<div class="employee-head"><h2 id="mp-title">${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><form class="employee-form">${inner}<p class="mp-err" role="status"></p>${run ? `<button class="btn btn-primary" type="submit">${run.label}</button>` : ''}<button class="btn btn-outline" type="button" data-x>${run ? '돌아가기' : '닫기'}</button></form>`;
    el.querySelector('[data-x]').onclick = () => el.remove();
    const err = el.querySelector('.mp-err'), b = el.querySelector('[type=submit]');
    el.querySelector('form').onsubmit = async e => {
      e.preventDefault(); if (!run || b.disabled) return; b.disabled = true; err.textContent = '';
      try { const u = await run.go(el); if (el.isConnected) { el.remove(); _mpEnter(u); } } catch(x) { if (x.code==='device') show(x); else { err.textContent = x.message; b.disabled = false; } }
    };
    el.querySelector('input')?.focus({ preventScroll:true });
  };
  const val = k => el.querySelector(`[data-k=${k}]`).value;
  const show = x => {
    if (!x) return draw('마스터 로그인', '', '<label>비밀번호<input data-k="pw" type="password" autocomplete="current-password" required></label>', { label:'로그인', go:async () => (await employeeApi('adminLogin', { mode:'master', password:val('pw') })).user });
    if (!x.open || !ND_APP) return draw('마스터 로그인', '', `<p>${employeeEsc(x.message || MASTER_OTHER)}</p>`);
    draw('이 컴퓨터로 정하기', '앞으로 마스터는 이 컴퓨터에서만 들어갈 수 있습니다.',
      '<label>등록 코드<input data-k="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" required placeholder="SQL 을 실행하면 나온 8자리"></label><label>새 마스터 비밀번호<input data-k="pw" type="password" autocomplete="new-password" minlength="6" required placeholder="6자 이상"></label><label>새 비밀번호 확인<input data-k="pw2" type="password" autocomplete="new-password" required placeholder="한 번 더 입력"></label><p class="employee-hint">예전 마스터 비밀번호는 쓸 수 없습니다. 개발판과 설치된 앱에서 각각 한 번씩, 같은 비밀번호로 정해 주세요.</p>',
      { label:'이 컴퓨터로 정하기', go:async () => {
        if (val('pw')!==val('pw2')) throw new Error('두 비밀번호가 일치하지 않습니다.');
        const k = await _mpKey(true);
        return (await employeeApi('masterRegister', { code:val('code'), password:val('pw'), jwk:{ x:k.x, y:k.y }, label:location.hostname==='127.0.0.1' ? '개발판' : '설치된 앱' })).user;
      } });
  };
  if (!ND_APP) show({ code:'device' });   // 휴대폰·브라우저는 묻지도 않음
  else draw('마스터 로그인', '', '<p>이 컴퓨터를 확인하는 중…</p>');
  document.body.appendChild(el);
  if (!ND_APP) return;
  try { await employeeApi('adminLogin', { mode:'master', password:'' }); } catch(e) { if (el.isConnected) show(e.code==='device' || !e.status ? e : null); }   // 빈 비밀번호로 컴퓨터만 물어봄: 정해진 컴퓨터면 '비밀번호가 다름'
}
/** 설정 > 비밀번호 관리: 마스터 비밀번호는 서버에만 — 근무표 데이터에는 안 적음 */
async function ndMasterSetPass(v) {
  const { user } = await employeeApi('masterPass', { token:ndMasterToken(), password:v });
  if (currentUser?.adminRole==='master') { currentUser = user; localStorage.setItem(USER_KEY, JSON.stringify(user)); } else sessionStorage.setItem(MASTER_TOK, user.authToken);
}
