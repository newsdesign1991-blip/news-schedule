/* [모듈] js/contract-staff.js — 파견·프리랜서 근무자 관리(왼쪽 메뉴, 권한 받은 사람만) | 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// 12-17 사용자: 엑셀 '파견·프리랜서 근무자 관리대장'을 앱에서. 민감한 정보라 권한 받은 직원만 보고, 마스터가 계정 관리 카드에서 볼 수 있는 사람을 넣고 뺌.
// · 명단은 회사 공유 폴더에 잠근(AES-GCM) 채로만 있음 → PC 앱에서만. 여는 열쇠는 서버 함수 contract-staff 가 로그인·권한을 확인하고 줌(Supabase 엔 권한·열쇠만, 이름·날짜 없음).
//   풀린 명단은 화면을 쓰는 동안 메모리에만 — 이 파일·nd_data·localStorage(잠근 예비본 nd_ctr_bak 만) 에 절대 안 둠.
// · 사람은 줄 id 로만 구분: 재입사로 같은 이름이 여러 줄일 수 있고, 전임자 칸에도 다른 줄의 이름이 나옴.
// · 모양은 디지털 트윈 AssetMap 자산관리 화면(큰 제목·글 요약·크기 조절·검색·편집 잠금·엑셀식 표). 스타일 css/contract-staff.css
// · 서버 원본: swap-backend/supabase/functions/contract-staff + swap-backend/contract-staff.sql. 개발판(127.0.0.1)은 함수 배포 전까지 desktop/dev-contract.js 연습 저장소
const CTR_COLS = [['kind','구분'],['name','이름'],['start','입사일'],['end','퇴사일'],['prev','전임자'],['note','비고']];
const CTR_KINDS = ['파견','프리랜서'];
const CTR_ZOOMS = [.7,.8,.9,1,1.1,1.25,1.4];
const _ctrBlank = token => ({ token, asked:false, ok:false, rows:null, edit:false, q:'', sort:{ k:'end', d:1 }, gone:new Set(), order:null, cur:'', undo:[], sending:0, chain:Promise.resolve(), later:false, dev:false, key:null, keyAt:0, msg:'', err:'' });
let _ctr = _ctrBlank('');
let _ctrReal = false;   // 개발판에서 진짜 함수가 배포된 걸 알면 true
const _ctrWide = () => matchMedia('(min-width:1001px)').matches;
const _ctrNewId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2,10);
const _ctrRow = id => (_ctr.rows||[]).find(r => r.id===id);
const _ctrE = v => employeeEsc(v||'');

// ===== 권한 서버 =====
const _ctrLocal = () => ['127.0.0.1','localhost'].includes(location.hostname);
const _ctrSay = async (res) => { let r = {}; try { r = await res.json(); } catch(e) {} if (!res.ok) throw Object.assign(_ctrBad(res.status, r.error || '권한을 확인하지 못했어요.'), { code:r.code, now:r.now }); return r; };
const _ctrPost = (body) => fetch('/__dev/contract-staff', { method:'POST', headers:{'Content-Type':'application/json'}, body });
const _ctrDev = async (action) => _ctrSay(await _ctrPost(JSON.stringify({ action, token:_ctr.token })));
async function _ctrApi(action, extra={}) {
  const body = { action, token:currentUser?.authToken || '', ...extra };
  return ndMasterNeeds(body) ? ndMasterSend(body, _ctrWire) : _ctrWire(body);   // 마스터 요청은 이 컴퓨터의 서명을 붙임(js/master-pc.js)
}
async function _ctrWire(b) {
  const body = JSON.stringify(b);
  let res;
  try {
    if (!_ctrReal && _ctrLocal()) {
      res = await _ctrPost(body);
      if (res.status===421 || res.status===404 || res.status===405) { _ctrReal = true; return _ctrWire(b); }   // 진짜 함수가 배포됨(또는 개발판 서버가 아님)
    } else res = await fetch(SB_URL+'/functions/v1/contract-staff', { method:'POST', headers:{ apikey:SB_KEY, Authorization:'Bearer '+SB_KEY, 'Content-Type':'application/json' }, body });
  } catch(e) { throw new Error('권한을 확인하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  const r = await _ctrSay(res);
  if (_ctr.dev !== !!r.dev) { _ctr.dev = !!r.dev; _ctr.key = null; }   // 연습 ↔ 진짜가 바뀌면 열쇠도 새로
  return r;
}

// ===== 명단 규칙·잠그기 — test-contract-staff.mjs 가 <ctr-core> 구간만 떼어 시험 =====
// <ctr-core>
const CTR_MAX_ROWS = 500, CTR_TEXT = { name:60, prev:60, note:300 };
const _ctrBad = (status, msg) => Object.assign(new Error(msg), { status });
function _ctrCleanField(k, v) {
  const s = String(v ?? '').replace(/\s+/g,' ').trim();
  if (k==='kind') { if (s && !CTR_KINDS.includes(s)) throw _ctrBad(400,'구분은 파견·프리랜서 중에서 골라 주세요.'); return s; }
  if (k==='start' || k==='end') {
    if (!s) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s), d = m && new Date(Date.UTC(+m[1], m[2]-1, +m[3]));
    if (!m || +m[1]<1950 || +m[1]>2200 || d.getUTCMonth()!==m[2]-1 || d.getUTCDate()!==+m[3]) throw _ctrBad(400,'날짜를 확인해 주세요.');
    return s;
  }
  if (!CTR_TEXT[k]) throw _ctrBad(400,'지원하지 않는 칸입니다.');
  if (s.length>CTR_TEXT[k]) throw _ctrBad(400,`${CTR_TEXT[k]}자까지 적을 수 있어요.`);
  return s;
}
// 고친 것(ops)을 지금 명단에 차례로 — 원본은 그대로 두고 새 배열. 하나라도 잘못이면 통째로 안 함. 사람은 줄 id 로만 구분
function ctrApplyOps(rows, ops) {
  const out = rows.map(r => ({ ...r })), idx = id => out.findIndex(r => r.id===id);
  for (const o of ops) {
    if (o.op==='set') {
      const i = idx(o.id); if (i<0) throw _ctrBad(409,'다른 사람이 지운 줄이에요. 명단을 새로 불러왔어요.');
      for (const k of Object.keys(o.patch)) out[i][k] = _ctrCleanField(k, o.patch[k]);
      if ('end' in o.patch) delete out[i].out;
    } else if (o.op==='add') {
      if (!/^[\w-]{4,60}$/.test(o.row.id) || idx(o.row.id)>=0) throw _ctrBad(409,'이미 있는 줄이에요.');
      if (out.length>=CTR_MAX_ROWS) throw _ctrBad(400,`${CTR_MAX_ROWS}명까지 넣을 수 있어요.`);
      const r = { id:o.row.id }; for (const k of ['kind','name','start','end','prev','note']) r[k] = _ctrCleanField(k, o.row[k]);
      out.splice(Number.isInteger(o.at) && o.at>=0 && o.at<out.length ? o.at : out.length, 0, r);
    } else if (o.op==='del') { const i = idx(o.id); if (i>=0) out.splice(i,1); }
    else throw _ctrBad(400,'지원하지 않는 요청입니다.');
  }
  return out;
}
// 퇴사자: 퇴사일 다음 날부터 아래 '최근 퇴사자' 표로, 한 달 뒤 저절로 지움. out = 세기 시작한 날 — 보통 퇴사일, 이미 한 달 넘게 지난 날짜를 적었으면 그걸 처음 본 날(연도를 잘못 쳐도 바로 안 사라지게)
function ctrPlusMonth(ds) { const [y,m,d] = ds.split('-').map(Number); return new Date(Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y,m+1,0)).getUTCDate()))).toISOString().slice(0,10); }
const ctrGone = (r, t) => !!r.end && r.end<t;
const ctrOutDay = (r, t) => ctrPlusMonth(r.out || (ctrPlusMonth(r.end)>t ? r.end : t));   // 지워지는 날
function ctrTidy(rows, t) {
  return rows.map(r => { const { out, ...x } = r; return ctrGone(r,t) ? { ...x, out:out || (ctrPlusMonth(r.end)>t ? r.end : t) } : x; }).filter(r => !r.out || ctrPlusMonth(r.out)>t);
}
// 잠근 명단 = AES-GCM(누가 손대면 안 열림). 열쇠는 권한 있는 로그인에만 서버가 줌
const _ctrAad = new TextEncoder().encode('nd-contract-staff');
const _ctrTo64 = u => { let s = ''; for (let i=0; i<u.length; i+=8192) s += String.fromCharCode(...u.subarray(i, i+8192)); return btoa(s); };
const _ctrFrom64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ctrKeyOf = b64 => crypto.subtle.importKey('raw', _ctrFrom64(b64), 'AES-GCM', false, ['encrypt','decrypt']);
async function ctrSeal(rows, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv:_ctrTo64(iv), ct:_ctrTo64(new Uint8Array(await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:_ctrAad }, key, new TextEncoder().encode(JSON.stringify(rows))))) };
}
async function ctrOpen(book, key) {
  let rows; try { rows = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name:'AES-GCM', iv:_ctrFrom64(book.iv), additionalData:_ctrAad }, key, _ctrFrom64(book.ct)))); } catch(e) {}
  if (!Array.isArray(rows)) throw _ctrBad(0,'공유 네트워크의 명단을 열지 못했어요. 파일이 손상됐을 수 있어요.');   // 못 열면 덮어쓰지도 않음
  return rows;
}
// 새 판: 날마다 마지막 판을 최근 10개·30일까지 같이 둠(잘못 지웠을 때 되살리기용, 합쳐 60KB 안)
function ctrNextBook(prev, sealed, at) {
  let old = (prev && prev.old || []).slice();
  if (prev && prev.ct && String(prev.at).slice(0,10)!==at.slice(0,10)) old.unshift({ at:prev.at, iv:prev.iv, ct:prev.ct });
  const lim = new Date(Date.parse(at)-30*864e5).toISOString(); old = old.filter(x => String(x.at)>lim).slice(0,10); while (old.length && JSON.stringify(old).length>60000) old.pop();
  return { v:1, at, ...sealed, old };
}
// </ctr-core>

// ===== 명단이 있는 곳 = 회사 공유 폴더의 공용 기록 'cgman'(desktop/share-store.js, CG배정과 같은 파일) 안의 ctr 칸 =====
// 새 이름을 만들면 앱 새 판을 깔아야 해서, 지금 설치된 앱이 아는 기록에 잠근 채로 얹음. CG배정 쪽(js/cg-assign.js _cgmCommit)은 모르는 칸을 그대로 둠
const _ctrPc = () => !!(window.ndApp && typeof window.ndApp.shareRead==='function' && typeof window.ndApp.shareWrite==='function');
async function _ctrKey() {   // 5분마다 권한을 다시 확인
  const c = _ctr; if (c.key && Date.now()-c.keyAt<300000) return c.key;
  const r = await _ctrApi('key'), k = await ctrKeyOf(r.key); c.key = k; c.keyAt = Date.now(); return k;
}
async function _ctrShare(save, ver) {
  if (_ctr.dev) return _ctrApi(save ? 'book-save' : 'book', save ? { data:save, ver } : {});
  let r = null; try { r = await (save ? window.ndApp.shareWrite('cgman', save, ver) : window.ndApp.shareRead('cgman')); } catch(e) {}
  if (!r || (!r.ok && !r.conflict)) throw new Error(save ? '회사 공유 네트워크에 저장하지 못했어요. 네트워크 연결을 확인해 주세요.' : '회사 공유 네트워크에 연결하지 못했어요. 회사 PC에서만 볼 수 있어요.');
  return r;
}
async function _ctrGet() {
  const key = await _ctrKey(), r = await _ctrShare(), pay = r.data && typeof r.data==='object' ? r.data : {};
  if (pay.ctr) { const rows = await ctrOpen(pay.ctr, key); _ctrBak(pay.ctr); return { key, pay, ver:r.ver||0, rows, found:true }; }
  // 공유 폴더에 명단이 없음(파일이 지워짐 등) → 이 PC에 잠근 채로 둔 마지막 판으로
  let rows = null; if (!_ctr.dev) try { rows = await ctrOpen(JSON.parse(localStorage.getItem('nd_ctr_bak')), key); } catch(e) {}
  return { key, pay, ver:r.ver||0, rows:rows||[], found:false, bak:!!rows };
}
function _ctrBak(b) { if (!_ctr.dev) try { localStorage.setItem('nd_ctr_bak', JSON.stringify({ at:b.at, iv:b.iv, ct:b.ct })); } catch(e) {} }
async function _ctrCommit(change) {   // 읽은 판 그대로일 때만 씀 — 그새 누가 썼으면 새 판에 다시 얹음(서로 다른 칸이면 둘 다 남음)
  for (let i=0; i<10; i++) {
    const g = await _ctrGet(), rows = ctrTidy(change(g.rows, g), _ctrToday()), book = ctrNextBook(g.pay.ctr, await ctrSeal(rows, g.key), new Date().toISOString());
    const w = await _ctrShare({ ...g.pay, days:g.pay.days||{}, ctr:book }, g.ver);
    if (w.ok) { _ctrBak(book); return rows; }
    await new Promise(r => setTimeout(r, 50+i*80+Math.random()*120));
  }
  throw new Error('동시에 고치는 사람이 많아요. 다시 시도해 주세요.');
}
async function _ctrRead() {
  const g = await _ctrGet();
  if (g.found || _ctr.dev) {   // 퇴사한 지 한 달 된 사람은 이때 지움
    const now = ctrTidy(g.rows, _ctrToday()); if (JSON.stringify(now)===JSON.stringify(g.rows)) return now;
    return _ctrCommit(rows => rows).catch(() => now);
  }
  if (g.bak) return _ctrCommit((rows, x) => x.found ? rows : g.rows);
  // 개발판에서 처음 진짜로 바뀔 때: 연습 저장소의 명단을 한 번 옮기고 연습 쪽은 지움
  if (!_ctrLocal()) return g.rows;
  let was = []; try { const d = await _ctrDev('carry'); if (d.data) was = await ctrOpen(d.data.ctr, await ctrKeyOf(d.key)); } catch(e) {}
  if (!was.length) return g.rows;
  const rows = await _ctrCommit((now, x) => x.found ? now : was); _ctrDev('carried').catch(() => {}); return rows;
}

// ===== 볼 수 있는 사람인지(로그인할 때 한 번) — js/login-ui.js _updateUserHeader 에서 부름 =====
const _ctrMe = () => (currentUser && currentUser.staffId && !currentUser.adminRole && currentUser.authToken) || '';
function ctrAccess(force) {
  const token = _ctrMe();
  if (token !== _ctr.token) { _ctrSetOk(false); _ctr = _ctrBlank(token); }   // 다른 사람으로 로그인·로그아웃 → 받아 둔 명단을 바로 버림
  if (!token || !_ctrPc() || !_ctrWide() || (_ctr.asked && !force)) return;   // PC 앱에서만(공유 폴더) — 휴대폰·브라우저는 안 물음
  _ctr.asked = true;
  _ctrApi('can').then(r => {
    if (token!==_ctr.token) return;
    if (token!==_ctrMe()) { _ctr.asked = false; return; }   // 묻는 사이 로그인이 바뀜 — 앞사람의 답으로는 안 만듦
    if (_ctr.ok && !r.view) toast('이 명단을 볼 권한이 없어졌어요.','error');
    _ctrSetOk(!!r.view);
  }).catch(e => { if (token!==_ctr.token) return; _ctr.asked = false; if (e.status===401 || e.status===403) _ctrSetOk(false); });   // 못 물었으면 다음 로그인 확인 때 다시
}
setInterval(() => { if (_ctr.ok) ctrAccess(true); }, 300000);   // 보이는 사람만 5분마다 다시 물음 — 켜 둔 채 권한을 빼면 항목도 사라지게
function _ctrSetOk(ok) {
  _ctr.ok = ok; document.body.classList.toggle('ctr-ok', ok);
  if (ok) return _ctrMount();
  _ctr.rows = null; _ctr.undo = [];
  if (currentView==='contract') showView('home');
  document.querySelectorAll('.snav-ctr, .ctr-glow, #view-contract').forEach(x => x.remove());
}
// 메뉴 항목·화면·배경 빛은 페이지에 아예 없다가, 서버가 '볼 수 있는 사람'이라고 답했을 때만 만듦(12-17 사용자: 지정된 사람이 아니면 항목 자체가 없어야 함)
function _ctrMount() {
  if (document.querySelector('.snav-ctr')) return;
  const b = document.createElement('button'); b.className = 'snav-btn snav-ctr'; b.dataset.view = 'contract'; b.onclick = () => showView('contract');
  b.innerHTML = '<svg class="snav-ic" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M9.5 2.5a1 1 0 0 0-1 1V4H5.5A3.5 3.5 0 0 0 2 7.5v10A3.5 3.5 0 0 0 5.5 21h13a3.5 3.5 0 0 0 3.5-3.5v-10A3.5 3.5 0 0 0 18.5 4h-3v-.5a1 1 0 1 0-2 0V4h-3v-.5a1 1 0 0 0-1-1zM8.7 8.600a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM5 16.7c.35-1.75 1.85-2.7 3.7-2.7s3.350.95 3.7 2.7a.7.7 0 0 1-.7.8h-6a.7.7 0 0 1-.7-.8zM14.8 9.5a1 1 0 1 0 0 2h3.2a1 1 0 1 0 0-2h-3.2zm0 4a1 1 0 1 0 0 2h3.2a1 1 0 1 0 0-2h-3.2z"/></svg><span>파견·프리랜서</span>';
  document.querySelector('#side-nav .snav-btn[data-view="leavereq"]').after(b);
  const v = document.createElement('div'); v.className = 'view'; v.id = 'view-contract'; v.innerHTML = '<div id="ctr-root"></div>'; document.querySelector('main').append(v);
  const g = document.createElement('div'); g.className = 'ctr-glow'; g.setAttribute('aria-hidden','true'); document.querySelector('main').before(g);   // 배경 빛은 .view 밖에 — 안에 두면 밀려 들어오는 동안 네모로 잘림
}
if (!_ctr.ok) document.querySelectorAll('.snav-ctr, .ctr-glow, #view-contract').forEach(x => x.remove());   // 배포 직후 옛 페이지(항목이 박혀 있던 판)와 섞여도 안 남게
matchMedia('(min-width:1001px)').addEventListener('change', () => { if (typeof currentUser!=='undefined') ctrAccess(); });
if (typeof currentUser!=='undefined' && currentUser) ctrAccess();   // 로그인 확인이 이 파일보다 먼저 끝났을 때(빠른 부팅)

// ===== 날짜 =====
// 퇴사일 = 입사일 + 2년 − 1일(엑셀 관리대장의 수식과 같음)
function ctrAutoEnd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s||''); if (!m) return '';
  return new Date(Date.UTC(+m[1]+2, m[2]-1, +m[3]-1)).toISOString().slice(0,10);
}
const _ctrToday = () => { const n = new Date(); return toDateStr(n.getFullYear(), n.getMonth()+1, n.getDate()); };
const _ctrShort = ds => { const [y,m,d] = ds.split('-').map(Number); return `${y===new Date().getFullYear()?'':y+'년 '}${m}월 ${d}일`; };

// ===== 정렬: 머리글을 누를 때마다 앞에서부터 ↔ 뒤에서부터. 빈칸은 어느 쪽이든 맨 아래, 같은 값은 넣은 순서. 처음과 '#' = 먼저 퇴사하는 순 =====
const _ctrColl = new Intl.Collator('ko', { numeric:true, sensitivity:'base' });
function ctrSortRows(rows, sort) {
  if (!sort) return rows.slice();
  const k = sort.k, dir = sort.d, cmp = k==='start'||k==='end' ? (x,y) => x<y?-1:x>y?1:0 : _ctrColl.compare;
  return rows.map((r,i) => [r,i]).sort(([a,i],[b,j]) => {
    const x = a[k]||'', y = b[k]||'';
    if (!x || !y) return x===y ? i-j : x ? -1 : 1;
    return dir*cmp(x,y) || i-j;
  }).map(x => x[0]);
}
function _ctrReorder() { _ctr.order = ctrSortRows(_ctr.rows||[], _ctr.sort).map(r => r.id); _ctrSplit(); }
function _ctrSplit() { const t = _ctrToday(); _ctr.gone = new Set((_ctr.rows||[]).filter(r => ctrGone(r,t)).map(r => r.id)); }
// 위 표(근무 중)·아래 최근 퇴사자(퇴사한 순). 편집하는 동안엔 값을 고쳐도 줄이 안 튀게 정한 순서를 그대로 둠 — 머리글을 다시 누르거나 편집을 끝내면 다시 정렬
function _ctrLists(q='') {
  const by = new Map((_ctr.rows||[]).map(r => [r.id,r])), all = [];
  (_ctr.order||[]).forEach(id => { if (by.has(id)) { all.push(by.get(id)); by.delete(id); } });
  all.push(...by.values()); q = q.trim().toLowerCase();
  const hit = q ? all.filter(r => CTR_COLS.some(([k]) => String(r[k]||'').toLowerCase().includes(q))) : all;
  return { main:hit.filter(r => !_ctr.gone.has(r.id)), left:ctrSortRows(hit.filter(r => _ctr.gone.has(r.id)), { k:'end', d:1 }) };
}
function _ctrSortBy(k) {
  _ctr.sort = k==='#' ? { k:'end', d:1 } : _ctr.sort.k===k ? { k, d:-_ctr.sort.d } : { k, d:1 };
  _ctrReorder(); _ctrHead(); _ctrRows();
  document.querySelector(`#ctr-head [data-sort="${k}"]`)?.focus({ preventScroll:true });
}

// ===== 그리기 =====
const _ctrSvg = (d, w=2.1) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const _ctrI = {
  page:_ctrSvg('<rect x="3" y="5" width="18" height="15" rx="3"/><circle cx="8.6" cy="11" r="2"/><path d="M5.8 16.4c.4-1.5 1.5-2.3 2.8-2.3s2.4.8 2.8 2.3M14.5 10.2h3.6M14.5 14h3.6M9.5 5V3.4M14.5 5V3.4"/>', 1.8),
  minus:_ctrSvg('<path d="M5 12h14"/>', 2.2),
  plus:_ctrSvg('<path d="M12 5v14M5 12h14"/>', 2.2),
  search:_ctrSvg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'),
  undo:_ctrSvg('<path d="M8.5 5 4.5 9l4 4"/><path d="M4.5 9h9.2a5.3 5.3 0 0 1 0 10.6H9"/>'),
  trash:_ctrSvg('<path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.8 12.2h9.4L17.5 7M10.2 10.8v5M13.8 10.8v5"/>', 2),
  sheet:_ctrSvg('<path d="M12 4v10M8 10.2l4 4 4-4M5 16.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5"/>', 2),
  pencil:_ctrSvg('<path d="m5 19 .8-3.8L16 5a2.1 2.1 0 0 1 3 3L8.8 18.2 5 19z"/>'),
  check:_ctrSvg('<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.4),
  x:_ctrSvg('<path d="M6 6l12 12M18 6 6 18"/>', 2.2),
  sort:'<svg class="ctr-ar" viewBox="0 0 12 16" aria-hidden="true"><path class="u" d="M6 2.2 9.4 6.6H2.6z"/><path class="d" d="M6 13.8 2.6 9.4h6.8z"/></svg>',
};
function _ctrZoom() { const z = Number(localStorage.getItem('nd_ctr_zoom')); return CTR_ZOOMS.includes(z) ? z : 1; }
function _ctrZoomStep(d) {
  const z = d===0 ? 1 : CTR_ZOOMS[Math.max(0, Math.min(CTR_ZOOMS.length-1, CTR_ZOOMS.indexOf(_ctrZoom())+d))];
  localStorage.setItem('nd_ctr_zoom', z); _ctrZoomPaint();
}
function _ctrZoomPaint() {
  const z = _ctrZoom(), root = document.getElementById('ctr-root'), v = root && root.querySelector('.ctr-gz-v'); if (!v) return;
  root.style.setProperty('--ctr-z', z); v.textContent = Math.round(z*100)+'%';
  root.querySelector('[data-z="-1"]').disabled = z===CTR_ZOOMS[0]; root.querySelector('[data-z="1"]').disabled = z===CTR_ZOOMS[CTR_ZOOMS.length-1];
}
function _ctrFit() {   // 페이지는 안 구르고 표 안에서만 구르게(AssetMap 과 같음)
  const root = document.getElementById('ctr-root'); if (!root || !root.offsetParent) return;
  root.style.setProperty('--ctr-h', Math.max(360, innerHeight - root.getBoundingClientRect().top - scrollY - 16) + 'px');
}
addEventListener('resize', () => { if (typeof currentView!=='undefined' && currentView==='contract') _ctrFit(); });

function renderContract(entering) {   // js/nav-admin.js showView
  if (!_ctr.ok) { showView('home'); return; }
  const root = document.getElementById('ctr-root'); if (!root) return;
  if (entering) { _ctr.edit = false; _ctr.undo = []; _ctr.msg = ''; _ctr.q = ''; _ctrReorder(); }   // 다른 화면에 갔다 오면 다시 잠금
  if (!root.dataset.built) _ctrBuild(root);
  root.querySelector('#ctr-search').value = _ctr.q;
  _ctrPaint(); _ctrFit();
  if (entering) _ctrLoad();
}
async function _ctrLoad() {
  const token = _ctr.token;
  try {
    await _ctr.chain;   // 저장 중인 것이 먼저
    const rows = await _ctrRead(); if (token!==_ctr.token || _ctr.sending) return;
    _ctr.err = ''; _ctrTake(rows);
  } catch(e) { if (token===_ctr.token) _ctrFail(e); }
}
function _ctrTake(rows) {   // 공유 폴더의 최신 명단(다른 사람이 고친 것 포함)
  const ids = a => (a||[]).map(x => x.id).join(), same = ids(_ctr.rows)===ids(rows), first = !_ctr.rows;
  _ctr.rows = rows;
  if (first || !_ctr.edit) _ctrReorder();
  if (same && _ctrTyping()) _ctrSync(); else _ctrPaint();
  const root = first && document.getElementById('ctr-root'); if (root) { root.classList.add('in'); setTimeout(() => root.classList.remove('in'), 600); }   // 처음 받은 명단은 부드럽게 나타나게
}
function _ctrFail(e) {
  if (e.status===403) { toast('이 명단을 볼 권한이 없어졌어요.','error'); _ctrSetOk(false); return; }
  if (e.status===401) { employeeLoginScreen('비밀번호로 다시 로그인해 주세요.'); return; }
  if (_ctr.rows) { toast(e.message,'error'); return; }   // 보던 명단은 그대로
  _ctr.err = e.message; _ctrPaint();
}
const _ctrTyping = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('.ctr-tb') && a.matches('input,select')); };

function _ctrBuild(root) {
  root.dataset.built = '1';
  root.innerHTML = `<div class="ctr-hero"><span class="ctr-ic">${_ctrI.page}</span>
      <div class="ctr-actions"><span class="ctr-stat" id="ctr-stat" role="status"></span>
        <div class="ctr-gz" role="group" aria-label="표 크기"><button type="button" data-z="-1" title="표 작게 (Ctrl + 휠)" aria-label="표 작게">${_ctrI.minus}</button><button type="button" class="ctr-gz-v" data-z="0" title="표 원래 크기(100%)로"></button><button type="button" data-z="1" title="표 크게 (Ctrl + 휠)" aria-label="표 크게">${_ctrI.plus}</button></div>
        <label class="ctr-search">${_ctrI.search}<input id="ctr-search" type="text" placeholder="이름, 전임자, 비고 검색" autocomplete="off" spellcheck="false" aria-label="검색"></label>
        <button type="button" class="ctr-btn icon ctr-e" data-do="undo" title="되돌리기 (Ctrl+Z)" aria-label="되돌리기">${_ctrI.undo}</button>
        <button type="button" class="ctr-btn ctr-e" data-do="del" title="고른 줄 지우기">${_ctrI.trash}<span>행 삭제</span></button>
        <button type="button" class="ctr-btn" data-do="add">${_ctrI.plus}<span>사람 추가</span></button>
        <button type="button" class="ctr-btn" data-do="save" title="지금 명단을 엑셀 파일로 저장">${_ctrI.sheet}<span>엑셀로 저장</span></button>
        <button type="button" class="ctr-btn ctr-editbtn" data-do="edit"></button></div>
      <div class="ctr-text"><h1 class="ctr-title">파견 · 프리랜서</h1><div class="ctr-sum" id="ctr-sum"></div></div>
    </div>
    <div class="ctr-scroll" id="ctr-grid">
      <div class="ctr-grid"><table><thead><tr class="ctr-letters"><th></th>${CTR_COLS.map((_,i) => `<th>${'ABCDEF'[i]}</th>`).join('')}</tr>
        <tr id="ctr-head"></tr></thead><tbody id="ctr-body" class="ctr-tb"></tbody></table></div>
      <section class="ctr-left" aria-label="최근 퇴사자"><h2>최근 퇴사자</h2><p>퇴사한 순서예요. 한 달이 지나면 저절로 지워져요.</p>
        <div class="ctr-grid"><table><thead><tr><th>#</th>${CTR_COLS.map(([,t]) => `<th><span>${t}</span></th>`).join('')}<th></th></tr></thead><tbody id="ctr-lbody" class="ctr-tb"></tbody></table></div></section></div>`;
  _ctrZoomPaint();
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) { if (!_ctr.edit && e.detail===2 && e.target.closest('.ctr-tb tr[data-id]')) _ctrHint(); return; }   // 잠긴 칸을 두 번 누르면 편집 단추를 알려 줌
    if (b.dataset.z) return _ctrZoomStep(+b.dataset.z);
    if (b.dataset.sort) return _ctrSortBy(b.dataset.sort);
    const d = b.dataset.do;
    if (d==='edit') _ctrSetEdit(!_ctr.edit); else if (d==='add') _ctrAdd(); else if (d==='del') _ctrDel(); else if (d==='undo') _ctrUndo();
    else if (d==='save') _ctrSave(); else if (d==='drop') _ctrDrop(b.closest('tr').dataset.id); else if (d==='reload') { _ctr.err = ''; _ctrPaint(); _ctrLoad(); }
  });
  root.querySelector('#ctr-search').oninput = e => { _ctr.q = e.target.value; _ctrRows(); };
  let wheelAt = 0;
  root.querySelector('#ctr-grid').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); if (performance.now()-wheelAt<120 || !e.deltaY) return; wheelAt = performance.now(); _ctrZoomStep(e.deltaY<0?1:-1); }, { passive:false });
  const body = root.querySelector('.ctr-scroll'), pick = e => { const tr = _ctr.edit && e.target.closest('tr[data-id]'); if (tr) _ctrCur(tr.dataset.id); };
  body.addEventListener('focusin', pick); body.addEventListener('mousedown', pick);
  body.addEventListener('change', e => { if (e.target.dataset.k) _ctrCell(e.target); });
  body.addEventListener('focusout', () => setTimeout(() => { if (_ctr.later && !_ctrTyping()) { _ctrSplit(); _ctrPaint(); } }, 0));
  body.addEventListener('keydown', e => {   // Enter = 아래 칸으로(엑셀처럼). 날짜·고르기 칸의 Enter 는 달력·목록을 엶(공통 부품)
    const t = e.target; if (e.key!=='Enter' || e.isComposing || !t.matches('input[type=text][data-k]')) return;
    e.preventDefault(); const next = t.closest('tr').nextElementSibling?.querySelector(`[data-k="${t.dataset.k}"]`); t.blur(); next?.focus();
  });
}
// Ctrl+Z: 글자를 치던 칸이면 그 칸의 되돌리기(브라우저 기본), 아니면 마지막으로 고친 것
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey||e.metaKey) || e.shiftKey || e.key.toLowerCase()!=='z' || typeof currentView==='undefined' || currentView!=='contract' || !_ctr.edit) return;
  const a = document.activeElement; if (a && a.matches('input[type=text]') && a.value !== (a.dataset.was ?? '')) return;
  e.preventDefault(); _ctrUndo();
});
function _ctrCur(id) { _ctr.cur = id; document.querySelectorAll('.ctr-tb tr[data-id]').forEach(x => x.classList.toggle('cur', x.dataset.id===id)); }
function _ctrHint() { const b = document.querySelector('#ctr-root .ctr-editbtn'); if (b) { b.classList.remove('nudge'); void b.offsetWidth; b.classList.add('nudge'); } toast('위의 편집 단추를 눌러야 고칠 수 있어요.','info'); }

function _ctrPaint() {
  const root = document.getElementById('ctr-root'); if (!root || !root.dataset.built) return;
  root.classList.toggle('edit', _ctr.edit); root.classList.toggle('wait', !_ctr.rows && !_ctr.err);
  const b = root.querySelector('.ctr-editbtn'); b.setAttribute('aria-pressed', _ctr.edit); b.innerHTML = _ctr.edit ? `${_ctrI.check}<span>편집 끝</span>` : `${_ctrI.pencil}<span>편집</span>`; b.disabled = !_ctr.rows;
  _ctrHead(); _ctrSum(); _ctrRows(); _ctrStat();
}
function _ctrStat() {
  const st = document.getElementById('ctr-stat'); if (!st) return;
  st.textContent = _ctr.sending ? '저장 중…' : _ctr.msg || (_ctr.dev ? '개발판 연습 저장소(이 PC에만 저장)' : '');
  document.querySelector('#ctr-root [data-do="undo"]').disabled = !_ctr.undo.length;
}
function _ctrHead() {
  const tr = document.getElementById('ctr-head'); if (!tr) return;
  const s = _ctr.sort;
  tr.innerHTML = '<th><button type="button" data-sort="#" title="먼저 퇴사하는 순서로" aria-label="먼저 퇴사하는 순서로">#</button></th>' + CTR_COLS.map(([k,t]) => {
    const on = s.k===k, up = on && s.d>0;
    return `<th aria-sort="${on ? up?'ascending':'descending' : 'none'}"><button type="button" data-sort="${k}" class="${on ? up?'asc':'desc' : ''}" title="${up ? '누르면 뒤에서부터 정렬' : '누르면 앞에서부터 정렬'}">${t}${_ctrI.sort}</button></th>`;
  }).join('');
}
// 제목 아래 글: 현황 요약(총원·구분별) + 곧 퇴사하는 사람. 퇴사자는 안 셈
function _ctrSum() {
  const el = document.getElementById('ctr-sum'); if (!el) return;
  if (!_ctr.rows) { el.innerHTML = _ctr.err ? '' : '<p>명단을 불러오는 중이에요…</p>'; return; }
  const t = _ctrToday(), rows = _ctr.rows.filter(r => !ctrGone(r,t)), n = k => rows.filter(r => r.kind===k).length, lim = ctrPlusMonth(ctrPlusMonth(ctrPlusMonth(t)));
  const soon = ctrSortRows(rows.filter(r => r.end && r.end<=lim), { k:'end', d:1 }), who = soon.slice(0,5).map(r => `${_ctrE(r.name||'이름 없음')} ${_ctrShort(r.end)}`).join(' · ') + (soon.length>5 ? ` 외 ${soon.length-5}명` : '');
  el.innerHTML = `<p class="ctr-now">총 <b>${rows.length}명</b>${CTR_KINDS.map(k => `<span class="ctr-tag" data-kind="${k}">${k} <b>${n(k)}명</b></span>`).join('')}</p>
    <p>${soon.length ? `석 달 안에 퇴사일이 오는 사람은 <b>${soon.length}명</b>이에요 <span class="ctr-dim">(${who})</span>.` : '석 달 안에 퇴사일이 오는 사람은 없어요.'}</p>`;
}
function _ctrRows() {
  const body = document.getElementById('ctr-body'), lb = document.getElementById('ctr-lbody'); if (!body) return;
  _ctr.later = _ctr.edit && !!_ctr.rows && _ctrTyping(); if (_ctr.later) return;   // 치고 있는 칸을 지우지 않게 — 칸에서 나가면 다시 그림
  const full = html => `<tr class="ctr-empty"><td></td><td colspan="6">${html}</td></tr>`, q = _ctr.q.trim();
  if (_ctr.err || !_ctr.rows) { lb.innerHTML = ''; body.innerHTML = full(_ctr.err ? `${_ctrE(_ctr.err)} <button type="button" class="ctr-link" data-do="reload">다시 불러오기</button>` : '불러오는 중…'); return; }
  const t = _ctrToday(), { main, left } = _ctrLists(q);
  body.innerHTML = main.length ? main.map((r,i) => `<tr ${_ctrAttr(r,t)}><td>${i+1}</td>${CTR_COLS.map(([k]) => _ctrTd(r,k)).join('')}</tr>`).join('') : full(q ? '찾는 사람이 없어요.' : '아직 등록된 사람이 없어요. <button type="button" class="ctr-link" data-do="add">사람 추가</button>');
  lb.innerHTML = left.length ? left.map((r,i) => `<tr ${_ctrAttr(r,t)}><td>${i+1}</td>${CTR_COLS.map(([k]) => _ctrTd(r,k)).join('')}<td><button type="button" class="ctr-drop" data-do="drop" title="${_ctrShort(ctrOutDay(r,t))}에 저절로 지워져요">지우기</button></td></tr>`).join('')
    : `<tr class="ctr-empty"><td></td><td colspan="7">${q ? '찾는 사람이 없어요.' : '최근 한 달 안에 퇴사한 사람이 없어요.'}</td></tr>`;
}
const _ctrSoon = (r, t) => !!r.end && r.end>=t && r.end<=ctrPlusMonth(t);   // 퇴사일이 한 달 안 → 날짜 칸을 붉게
const _ctrAttr = (r, t) => `data-id="${_ctrE(r.id)}" data-kind="${_ctrE(r.kind)}" class="${_ctr.edit && r.id===_ctr.cur ? 'cur' : ''}${_ctrSoon(r,t) ? ' soon' : ''}"`;
function _ctrTd(r, k) {   // 잠겨 있을 땐 글자만, 편집 중에만 입력 칸
  const v = _ctrE(r[k]), t = CTR_COLS.find(c => c[0]===k)[1];
  if (!_ctr.edit) return `<td><span>${v}</span></td>`;
  if (k==='kind') return `<td><select data-k="kind" aria-label="구분">${(CTR_KINDS.includes(r.kind) ? CTR_KINDS : ['',...CTR_KINDS]).map(x => `<option value="${x}"${x===(r.kind||'') ? ' selected' : ''}>${x||'고르기'}</option>`).join('')}</select></td>`;
  if (k==='start' || k==='end') return `<td><label><span class="ctr-sr">${t}</span><input type="date" data-k="${k}"${v ? '' : ' class="mt"'} value="${v}" min="1950-01-01" max="2199-12-31"></label></td>`;
  return `<td><input type="text" data-k="${k}" value="${v}" data-was="${v}" maxlength="${k==='note'?300:60}" aria-label="${t}" autocomplete="off" spellcheck="false"></td>`;
}
// 치고 있는 칸은 두고 나머지 칸만 새 값으로
function _ctrSync() {
  const t = _ctrToday();
  document.querySelectorAll('.ctr-tb tr[data-id]').forEach(tr => {
    const r = _ctrRow(tr.dataset.id); if (!r) return; tr.dataset.kind = r.kind||''; tr.classList.toggle('soon', _ctrSoon(r,t));
    tr.querySelectorAll('[data-k]').forEach(x => { const v = r[x.dataset.k]||''; if (x===document.activeElement) return; if (x.value!==v) x.value = v; if (x.type==='text') x.dataset.was = v; else x.classList.toggle('mt', !v); });
  });
  _ctrSum(); _ctrStat();
}

// ===== 고치기 =====
function _ctrSetEdit(on) {
  if (!_ctr.rows) return;
  if (!on && _ctrTyping()) document.activeElement.blur();   // 치던 칸을 저장하고 잠금
  _ctr.edit = on; _ctr.cur = ''; _ctr.undo = []; if (!on) _ctr.msg = '';
  _ctrReorder(); _ctrPaint();
}
// 화면에 먼저 넣고 차례로 공유 폴더에. 저장된 최신 명단으로 맞추고, 실패하면 공유 폴더의 명단으로 되돌림
function _ctrSend(ops, undoOps) {
  const c = _ctr; ops.forEach(_ctrApplyLocal);
  if (undoOps) { c.undo.push(undoOps); if (c.undo.length>50) c.undo.shift(); }
  c.sending++; _ctrSync();
  return c.chain = c.chain.then(async () => {
    try {
      const rows = await _ctrCommit(now => ctrApplyOps(now, ops)); c.sending--; if (c!==_ctr) return false;
      c.msg = `${new Date().toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'})} 저장됨`;
      if (!c.sending) _ctrTake(rows);   // 뒤에 기다리는 저장이 있으면 마지막 것만 화면에
      return true;
    } catch(e) {
      c.sending--; if (c!==_ctr) return false;
      if (e.status===401 || e.status===403) { _ctrFail(e); return false; }
      toast(e.message,'error'); c.msg = '저장하지 못했어요'; c.undo = [];
      if (!c.sending) { if (_ctrTyping()) document.activeElement.blur(); try { const rows = await _ctrRead(); if (c===_ctr && !c.sending) _ctrTake(rows); } catch(_) {} }
      _ctrStat(); return false;
    }
  });
}
function _ctrApplyLocal(o) {
  if (o.op==='set') { const r = _ctrRow(o.id); if (r) { Object.assign(r, o.patch); if ('end' in o.patch) delete r.out; } }
  else if (o.op==='add') _ctr.rows.splice(o.at ?? _ctr.rows.length, 0, { ...o.row });
  else if (o.op==='del') _ctr.rows = _ctr.rows.filter(r => r.id!==o.id);
}
function _ctrCell(x) {
  const id = x.closest('tr')?.dataset.id, k = x.dataset.k, r = _ctrRow(id); if (!r) return;
  const v = x.value.replace(/\s+/g,' ').trim();
  if (x.type==='text') { x.value = v; x.dataset.was = v; }
  if ((r[k]||'')===v || (x.type==='date' && v && (v<'1950' || v>='2200'))) return;   // 연도를 치는 중(0002년…)이면 다 쳤을 때 다시 불림
  const patch = { [k]:v };
  if (k==='start' && (r.end||'')===ctrAutoEnd(r.start)) patch.end = ctrAutoEnd(v);   // 퇴사일이 저절로 넣은 값(또는 둘 다 빈칸)일 때만 따라감 — 따로 적은 날짜·일부러 비운 칸은 그대로
  const was = Object.fromEntries(Object.keys(patch).map(p => [p, r[p]||'']));
  _ctrSend([{ op:'set', id, patch }], [{ op:'set', id, patch:was }]);
  const t = _ctrToday(); if ('end' in patch && ctrGone(r,t)!==_ctr.gone.has(id)) {   // 퇴사일을 지난 날(또는 앞으로 올 날)로 고침 → 칸에서 나가면 다른 표로
    toast(ctrGone(r,t) ? '퇴사일이 지난 날짜라 최근 퇴사자로 옮겨요.' : '다시 명단으로 옮겨요.','info');
    if (_ctrTyping()) _ctr.later = true; else { _ctrSplit(); _ctrPaint(); }
  }
}
function _ctrDel() {
  const r = _ctrRow(_ctr.cur); if (!r) { toast('지울 줄의 칸을 먼저 눌러 주세요.','info'); return; }
  const at = _ctr.rows.indexOf(r), row = { ...r }; _ctr.cur = '';
  _ctrSend([{ op:'del', id:r.id }], [{ op:'add', row, at }]); _ctrPaint();
  toast(`${row.name||'빈'} 줄을 지웠어요. 되돌리려면 Ctrl+Z`,'info');
}
function _ctrDrop(id) {   // 퇴사자 바로 지우기(한 달을 안 기다리고)
  const r = _ctrRow(id); if (!r) return; const at = _ctr.rows.indexOf(r), row = { ...r };
  _ctrAsk('퇴사자 지우기', `<p><b>${_ctrE(r.name||'이름 없는 줄')}</b> 기록을 지금 지울까요?<br>그대로 두면 ${_ctrShort(ctrOutDay(r, _ctrToday()))}에 저절로 지워져요.</p>`, '지우기', () => {
    _ctrSend([{ op:'del', id }], [{ op:'add', row, at }]).then(ok => { if (ok) toast(`${row.name} 기록을 지웠어요.`.trim(),'info'); }); _ctrPaint();
  });
}
function _ctrUndo() {
  if (_ctrTyping()) document.activeElement.blur();
  const ops = _ctr.undo.pop(); if (!ops) return;
  _ctrSend(ops); _ctrSplit(); _ctrPaint();
}

// ===== 사람 추가 팝업: 구분·이름·입사일·퇴사일(기본 = 입사일 + 2년 − 1일)·전임자·비고. 왼쪽 달력은 지금 고른 날짜 칸을 바꿈 =====
function _ctrPop(title, cls, html) {
  document.getElementById('ctr-ov')?.remove();
  const ov = document.createElement('div'); ov.id = 'ctr-ov'; ov.className = 'nd-modal';
  ov.innerHTML = `<div class="nd-pop ctr-pop ${cls}" role="dialog" aria-modal="true" aria-label="${title}"><div class="ctr-pop-h"><span>${title}</span><button type="button" data-x="no" aria-label="닫기">${_ctrI.x}</button></div>${html}</div>`;
  const key = e => { if (e.key==='Escape') { e.stopPropagation(); close(); } }, close = () => { ov.remove(); document.removeEventListener('keydown', key, true); };
  ov.addEventListener('click', e => { if (e.target.closest('[data-x="no"]')) close(); });
  document.addEventListener('keydown', key, true); document.body.appendChild(ov); return { ov, close };
}
function _ctrAsk(title, html, ok, go) {
  const { ov, close } = _ctrPop(title, 'ask', `<div class="ctr-pop-b">${html}</div><div class="ctr-pop-f"><button type="button" class="btn btn-outline" data-x="no">취소</button><button type="button" class="btn btn-primary" data-x="ok">${ok}</button></div>`);
  const y = ov.querySelector('[data-x="ok"]'); y.onclick = () => { close(); go(); }; y.focus({ preventScroll:true });
}
function _ctrAdd() {
  if (!_ctr.rows) return;
  if (_ctrTyping()) document.activeElement.blur();
  const t = _ctrToday(), f = { kind:'', name:'', start:t, end:ctrAutoEnd(t), prev:'', note:'' }; let on = 'start', auto = true;
  // 전임자 후보 = 퇴사한 사람(최근 순) → 곧 퇴사할 사람 순. 같은 이름은 한 번만, 목록에 없으면 직접 적음
  const { main, left } = _ctrLists(), hint = [...new Set([...left.slice().reverse(), ...ctrSortRows(main, { k:'end', d:1 })].map(r => r.name).filter(Boolean))].slice(0,10);
  const { ov, close } = _ctrPop('사람 추가', 'add', `<div class="ctr-pop-two"><div class="ctr-pop-cal"><div class="ctr-seg"><button type="button" data-on="start">입사일</button><button type="button" data-on="end">퇴사일</button></div><div class="ctr-cal"></div></div>
    <div class="ctr-form"><div class="ctr-f"><span>구분</span><div class="ctr-kinds">${CTR_KINDS.map(k => `<button type="button" data-kind="${k}" aria-pressed="false">${k}</button>`).join('')}</div></div>
      <label class="ctr-f"><span>이름</span><input type="text" class="form-input" data-f="name" maxlength="60" autocomplete="off" spellcheck="false" placeholder="이름"></label>
      <div class="ctr-f2"><div class="ctr-f"><span>입사일</span><button type="button" class="ctr-date" data-on="start"></button></div><div class="ctr-f"><span>퇴사일</span><button type="button" class="ctr-date" data-on="end"></button></div></div>
      <p class="ctr-help" aria-live="polite"></p>
      <label class="ctr-f"><span>전임자</span><input type="text" class="form-input" data-f="prev" maxlength="60" autocomplete="off" spellcheck="false" placeholder="누구 자리로 오는지"></label>
      ${hint.length ? `<div class="ctr-chips">${hint.map(n => `<button type="button" data-prev="${_ctrE(n)}">${_ctrE(n)}</button>`).join('')}</div>` : ''}
      <label class="ctr-f"><span>비고</span><input type="text" class="form-input" data-f="note" maxlength="300" autocomplete="off" spellcheck="false" placeholder="없으면 비워 두세요"></label></div></div>
    <div class="ctr-pop-f"><button type="button" class="btn btn-outline" data-x="no">취소</button><button type="button" class="btn btn-primary" data-x="ok">추가</button></div>`);
  const q = s => ov.querySelector(s), all = s => ov.querySelectorAll(s), W = '일월화수목금토';
  const say = () => {
    all('[data-on]').forEach(b => { b.classList.toggle('on', b.dataset.on===on); if (b.classList.contains('ctr-date')) { const v = f[b.dataset.on]; b.textContent = v ? `${v} (${W[new Date(v+'T00:00:00').getDay()]})` : '없음'; b.classList.toggle('mt', !v); } });
    all('[data-kind]').forEach(b => { b.classList.toggle('on', b.dataset.kind===f.kind); b.setAttribute('aria-pressed', b.dataset.kind===f.kind); });
    all('[data-prev]').forEach(b => b.classList.toggle('on', b.dataset.prev===f.prev));
    const bad = f.start && f.end && f.end<f.start;
    q('.ctr-help').innerHTML = (bad ? '<b>퇴사일이 입사일보다 빨라요.</b>' : auto ? (f.start ? '퇴사일은 입사일 + 2년 − 1일로 넣었어요.' : '날짜 없이 추가해요.') : '퇴사일을 따로 정했어요.') + (auto ? '' : ' <button type="button" class="ctr-link" data-d="auto">기본으로</button>') + (f[on] ? ` <button type="button" class="ctr-link" data-d="none">${on==='start' ? '입사일' : '퇴사일'} 비우기</button>` : '');
    q('[data-x="ok"]').disabled = !f.kind || !f.name.trim() || !!bad;
  };
  const set = v => { f[on] = v; if (on==='start' && auto) f.end = ctrAutoEnd(v); if (on==='end') auto = v===ctrAutoEnd(f.start); say(); };
  const cal = ndCal(q('.ctr-cal'), { get:() => f[on], set });
  const go = () => {
    const one = s => s.replace(/\s+/g,' ').trim(), row = { id:_ctrNewId(), ...f, name:one(f.name), prev:one(f.prev), note:one(f.note) };
    close(); if (_ctr.q) { _ctr.q = ''; document.getElementById('ctr-search').value = ''; }
    _ctr.cur = row.id; _ctrSend([{ op:'add', row }], [{ op:'del', id:row.id }]).then(ok => { if (ok) toast(`${row.name} 님을 추가했어요.`,'success'); });
    _ctrReorder(); _ctrPaint();
    const tr = document.querySelector(`.ctr-tb tr[data-id="${row.id}"]`); if (tr) { tr.scrollIntoView({ block:'nearest' }); tr.classList.add('new'); }
  };
  ov.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.on) { on = d.on; say(); cal.sync(); } else if (d.kind) { f.kind = d.kind; say(); } else if (d.prev) { f.prev = f.prev===d.prev ? '' : d.prev; q('[data-f="prev"]').value = f.prev; say(); }
    else if (b.matches('.ctr-link')) { if (d.d==='auto') { auto = true; f.end = ctrAutoEnd(f.start); say(); } else set(''); cal.sync(); } else if (d.x==='ok') go();
  });
  ov.addEventListener('input', e => { const k = e.target.dataset.f; if (k) { f[k] = e.target.value; say(); } });
  ov.addEventListener('keydown', e => { if (e.key==='Enter' && !e.isComposing && e.target.matches('input') && !q('[data-x="ok"]').disabled) { e.preventDefault(); go(); } });
  say(); q('[data-f="name"]').focus({ preventScroll:true });
}

// ===== 엑셀로 저장 — 원래 관리대장과 같은 모양(제목·현황 요약·색 규칙·퇴사일 수식). 화면에 보이는 정렬 순서대로 전체 명단, 최근 퇴사자는 두 줄 띄고 아래에 =====
// <ctr-xlsx>
function _ctrZip(files) {   // 압축 없는 zip([이름, 글]…)
  const enc = new TextEncoder(), T = Array.from({ length:256 }, (_,n) => { for (let k=0; k<8; k++) n = n&1 ? 0xEDB88320^(n>>>1) : n>>>1; return n>>>0; });
  const crc = u => { let c = ~0; for (const b of u) c = T[(c^b)&255]^(c>>>8); return ~c>>>0; }, le = (n,v) => Array.from({ length:n }, (_,i) => (v>>>(8*i))&255);
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const nm = enc.encode(name), d = enc.encode(text), h = [...le(2,20), ...le(2,0x800), ...le(2,0), ...le(2,0), ...le(2,0x21), ...le(4,crc(d)), ...le(4,d.length), ...le(4,d.length), ...le(2,nm.length), ...le(2,0)];
    parts.push(Uint8Array.from([0x50,0x4B,3,4, ...h]), nm, d);
    dir.push(Uint8Array.from([0x50,0x4B,1,2, ...le(2,20), ...h, ...le(2,0), ...le(2,0), ...le(2,0), ...le(4,0), ...le(4,at)]), nm); at += 30+nm.length+d.length;
  }
  const size = dir.reduce((n,x) => n+x.length, 0), all = [...parts, ...dir, Uint8Array.from([0x50,0x4B,5,6, 0,0,0,0, ...le(2,files.length), ...le(2,files.length), ...le(4,size), ...le(4,at), 0,0])];
  const out = new Uint8Array(all.reduce((n,x) => n+x.length, 0)); let p = 0; for (const x of all) { out.set(x,p); p += x.length; } return out;
}
function ctrXlsx(rows, left=[]) {
  const E = s => String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const day = s => { const [y,m,d] = s.split('-').map(Number); return Math.round(Date.UTC(y,m-1,d)/864e5)+25569; }, last = left.length ? Math.max(5, rows.length+4) : Math.max(30, rows.length+4), top = rows.length+7, cell = {};   // top = 퇴사자 제목 줄
  const put = (ref, s, v, f) => { const r = +ref.replace(/\D/g,''); (cell[r] = cell[r]||{})[ref.replace(/\d/g,'')] = f!==undefined ? `<c r="${ref}" s="${s}"${typeof v==='string' ? ' t="str"' : ''}><f>${E(f)}</f><v>${E(v)}</v></c>` : v==='' || v==null ? `<c r="${ref}" s="${s}"/>` : typeof v==='number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${E(v)}</t></is></c>`; };
  'ABCDEF'.split('').forEach((c,i) => { put(c+1, 1, i ? '' : '파견 · 프리랜서 근무자 관리대장'); put(c+2, 2, i ? '' : '※ 모두 현재 근무자 기준입니다. 입사일을 입력하면 퇴사일이 자동으로 ‘입사일 + 2년 - 1일’로 계산됩니다. 전임자에는 해당 인원이 대체한 이전 근무자 이름을 적습니다.'); put(c+4, 3, CTR_COLS[i][1]); });
  const line = (r,n) => {
    const auto = `IF(C${n}="","",DATE(YEAR(C${n})+2,MONTH(C${n}),DAY(C${n}))-1)`;
    put('A'+n, 4, r.kind); put('B'+n, 5, r.name); put('C'+n, 6, r.start ? day(r.start) : '');
    if ((r.end||'')===ctrAutoEnd(r.start)) put('D'+n, 6, r.end ? day(r.end) : '', auto); else put('D'+n, 6, r.end ? day(r.end) : '');   // 저절로 계산된 날짜는 수식으로, 따로 적은 날짜는 값으로
    put('E'+n, 7, r.prev); put('F'+n, 8, r.note);
  };
  rows.forEach((r,i) => line(r, i+5));
  if (left.length) { 'ABCDEF'.split('').forEach((c,i) => { put(c+top, 12, i ? '' : '최근 퇴사자 (퇴사한 순서)'); put(c+(top+1), 3, CTR_COLS[i][1]); }); left.forEach((r,i) => line(r, top+2+i)); }
  const end = left.length ? top+1+left.length : rows.length+4;
  const n = k => rows.filter(r => r.kind===k).length;
  put('H1',9,'현황 요약'); put('I1',9,''); put('H2',10,'총 등록 인원'); put('I2',11,rows.filter(r => r.name).length,`COUNTIF(B5:B${last},"?*")`);
  CTR_KINDS.forEach((k,i) => { put('H'+(3+i),10,k); put('I'+(3+i),11,n(k),`COUNTIF(A5:A${last},"${k}")`); put('H'+(7+i),13+i,k); put('I'+(7+i),13+i,''); });
  put('H6',12,'색상 구분'); put('I6',12,'');
  const H = { 1:30 }, data = Object.keys(cell).map(Number).sort((a,b) => a-b).map(r => `<row r="${r}" ht="${H[r]||(r<5?15:20)}" customHeight="1">${Object.keys(cell[r]).sort().map(c => cell[r][c]).join('')}</row>`).join('');
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006';
  const font = (w,sz,b,c) => `<font>${b?'<b/>':''}<sz val="${sz}"/>${c?`<color rgb="FF${c}"/>`:''}<name val="Yoon 윤고딕 ${w}"/></font>`, fill = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
  const xf = (f,l,h,o='') => `<xf numFmtId="${o==='d'?164:0}" fontId="${f}" fillId="${l}" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"${o==='d'?' applyNumberFormat="1"':''}><alignment${h?` horizontal="${h}"`:''} vertical="center"${o==='w'?' wrapText="1"':''}/></xf>`;
  const dxf = (l,c,b='<b/>') => `<dxf>${c?`<font>${b}<color rgb="FF${c}"/></font>`:''}<fill><patternFill patternType="solid"><bgColor rgb="FF${l}"/></patternFill></fill></dxf>`, rule = (i,k,ref,n=5) => `<cfRule type="expression" dxfId="${i}" priority="${i+1}"><formula>${ref}${n}="${k}"</formula></cfRule>`;
  const list = (tag,a) => `<${tag} count="${a.length}">${a.join('')}</${tag}>`;
  const styles = `${X}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts>`
    + list('fonts',[font(740,11),font(780,16,1,'FFFFFF'),font(740,8,0,'44546A'),font(720,8,1,'FFFFFF'),font(740,9),font(770,11),font(750,10),font(740,10,1,'FFFFFF'),font(740,11,1,'203864'),font(740,9,1),font(740,10,1,'1F4E78'),font(740,10,1,'7F6000')])
    + list('fills',['<fill><patternFill patternType="none"/></fill>','<fill><patternFill patternType="gray125"/></fill>',...['17365D','EAF0F8','2F5597','D9E2F3','F7F9FC','F2F2F2','BDD7EE','FFE699'].map(fill)])
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + list('cellXfs',['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',xf(1,2,'center'),xf(2,3,'center'),xf(3,4,'center'),xf(4,0,'center'),xf(5,0,'center'),xf(6,0,'center','d'),xf(6,0,'center','w'),xf(0,0,'','w'),xf(7,2,'center'),xf(8,5,'left'),xf(0,6,'center'),xf(9,7,'center'),xf(10,8,''),xf(11,9,'')])
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' + list('dxfs',[dxf('BDD7EE','1F4E78'),dxf('FFE699','7F6000'),dxf('EAF3F8'),dxf('FFF2CC'),dxf('F4F9FC','9AA3AF',''),dxf('FFFAEB','9AA3AF','')]) + '</styleSheet>';
  const sheet = `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:I${Math.max(8,end)}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>`
    + [12.6,10.6,15.6,15.6,10.6,30.8,1.8,16,10].map((w,i) => `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('') + `</cols><sheetData>${data}</sheetData>`
    + list('mergeCells',['A1:F1','A2:F2','H1:I1','H6:I6','H7:I7','H8:I8', ...(left.length ? [`A${top}:F${top}`] : [])].map(r => `<mergeCell ref="${r}"/>`))
    + `<conditionalFormatting sqref="A5:A${last}">${rule(0,'파견','A')}${rule(1,'프리랜서','A')}</conditionalFormatting><conditionalFormatting sqref="A5:F${last}">${rule(2,'파견','$A')}${rule(3,'프리랜서','$A')}</conditionalFormatting>${left.length ? `<conditionalFormatting sqref="A${top+2}:F${end}">${rule(4,'파견','$A',top+2)}${rule(5,'프리랜서','$A',top+2)}</conditionalFormatting>` : ''}`
    + `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="A5:A${last}"><formula1>"파견,프리랜서"</formula1></dataValidation></dataValidations><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToHeight="0"/></worksheet>`;
  const T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', rel = (id,t,to) => `<Relationship Id="${id}" Type="${R}/${t}" Target="${to}"/>`;
  return _ctrZip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships">${rel('rId1','officeDocument','xl/workbook.xml')}</Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="근무자 관리대장" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships">${rel('rId1','worksheet','worksheets/sheet1.xml')}${rel('rId2','styles','styles.xml')}</Relationships>`],
    ['xl/styles.xml', styles], ['xl/worksheets/sheet1.xml', sheet],
  ]);
}
// </ctr-xlsx>
async function _ctrSave() {
  if (!_ctr.rows) return;
  if (_ctrTyping()) document.activeElement.blur();   // 치던 칸까지 담음
  if (!_ctr.rows.length) { toast('저장할 사람이 없어요.','info'); return; }
  const { main, left } = _ctrLists();
  const url = URL.createObjectURL(new Blob([ctrXlsx(main, left)], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a');
  a.href = url; a.download = `파견_프리랜서_근무자_관리대장_${_ctrToday().replace(/-/g,'')}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// ===== 계정 관리 카드(마스터만): 볼 수 있는 권한 넣고 빼기 — employee-auth.js employeeAccounts 가 부름 =====
async function ctrMountGrants(host, accounts) {
  const line = document.createElement('p'); line.className = 'employee-hint'; line.textContent = '파견·프리랜서 명단 권한을 확인하는 중…';
  host.querySelector('.ea-wrap')?.before(line);
  let on;
  const say = () => { const names = accounts.filter(a => on.has(a.staffId)).map(a => employeeEsc(a.name)); line.innerHTML = `파견·프리랜서 명단을 볼 수 있는 사람: <b>${names.join(', ')||'없음'}</b> — 아래 카드에서 켜고 꺼요.`; };
  try { on = new Set((await _ctrApi('viewers', ndAdminAuth())).viewers); }
  catch(e) { line.textContent = '파견·프리랜서 명단 권한을 확인하지 못했어요. ' + (e.status===404 ? '권한 서버가 아직 준비되지 않았어요.' : e.message); return; }
  if (!line.isConnected) return;
  say();
  host.querySelectorAll('[data-reset-id]').forEach(btn => {
    const id = btn.dataset.resetId, a = accounts.find(x => x.staffId===id), bot = btn.closest('.ea-bot'); if (!bot || !a) return;
    const lab = document.createElement('label'); lab.className = 'ctr-grant';
    lab.innerHTML = `<span>파견·프리랜서 보기</span><input type="checkbox" role="switch"${on.has(id) ? ' checked' : ''}><i aria-hidden="true"></i>`;
    const x = lab.querySelector('input');
    x.onchange = async () => {
      const want = x.checked; x.disabled = true;
      try { on = new Set((await _ctrApi('grant', { ...ndAdminAuth(), staffId:id, on:want })).viewers); toast(want ? `${a.name} 님이 파견·프리랜서 명단을 볼 수 있어요.` : `${a.name} 님은 이제 파견·프리랜서 명단을 못 봐요.`, want?'success':'info'); if (currentUser?.staffId===id) ctrAccess(true); }
      catch(e) { toast(e.message,'error'); }
      x.checked = on.has(id); x.disabled = false; say();
    };
    bot.before(lab);
  });
}
