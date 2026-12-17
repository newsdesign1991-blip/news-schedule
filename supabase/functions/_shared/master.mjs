// 마스터 계정은 정해진 컴퓨터 한 대에서만(12-17). employee-auth·contract-staff 가 같이 씀. 표 만들기·컴퓨터 정하기 = swap-backend/master-pc.sql
// 컴퓨터 확인: 그 PC 앱 안의 꺼낼 수 없는 열쇠(js/master-pc.js)로 요청마다 서명(b.pc = {id, at, sig}) → 여기서 등록해 둔 공개 열쇠로 확인. 비밀번호는 서버 전용 표에 되돌릴 수 없게(PBKDF2)만
export const VER = '1217';
export const OTHER = '마스터는 정해진 컴퓨터의 근무표 앱에서만 들어갈 수 있습니다.';
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join(''), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const WINDOW = 5*60e3;   // 서명한 시각과 서버 시각 차이. 넘으면 'clock' 과 서버 시각을 돌려줘 앱이 맞춰서 한 번 더 보냄
export function bad(status, message, code, more) { return Object.assign(new Error(message), { status, code, more }); }
export const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const keyId = async k => (await sha(k.x+'.'+k.y)).slice(0,32);
export async function passHash(pw, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name:'PBKDF2', hash:'SHA-256', salt:enc.encode(salt), iterations:100000 }, k, 256));
}
async function signed(jwk, b) {
  const p = b.pc || {}, now = Date.now();
  if (!(Math.abs(now-Number(p.at))<=WINDOW)) throw bad(401, '컴퓨터 시계가 맞지 않습니다. 시계를 맞춘 뒤 다시 시도해 주세요.', 'clock', { now });
  try {
    const key = await crypto.subtle.importKey('jwk', { kty:'EC', crv:'P-256', x:jwk.x, y:jwk.y }, { name:'ECDSA', namedCurve:'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name:'ECDSA', hash:'SHA-256' }, key, un64(String(p.sig||'')), enc.encode(`nd-master:${b.action}:${p.at}:${await sha(String(b.token||''))}`));
  } catch { return false; }
}
async function config(sb) { const { data, error } = await sb.from('nd_master_config').select('*').eq('id','main').maybeSingle(); if (error) throw error; return data || {}; }
const codeOpen = c => !!c.code && c.code_left>0 && Date.parse(c.code_until)>Date.now();   // SQL 로 등록 코드를 만든 뒤 일주일 동안만
const credential = (c, id) => sha(`master:${c.pass_hash}:${id}`);   // 로그인 표에 적는 값 — 비밀번호나 컴퓨터가 바뀌면 옛 로그인은 끝
async function device(sb, b, status) {
  const id = String(b.pc?.id||'').slice(0,64), { data, error } = id ? await sb.from('nd_master_devices').select('id,jwk').eq('id',id).maybeSingle() : {}; if (error) throw error;
  if (!data || !await signed(data.jwk, b)) throw bad(status, OTHER, 'device', { open:codeOpen(await config(sb)) });
  return data.id;
}
/** 마스터 로그인: 컴퓨터 먼저, 그다음 비밀번호 → 로그인 표에 적을 값 */
export async function masterLogin(sb, b) {
  const id = await device(sb, b, 403), c = await config(sb);
  if (!c.pass_hash || await passHash(String(b.password||''), c.salt)!==c.pass_hash) throw bad(401, '비밀번호가 일치하지 않습니다.');
  return credential(c, id);
}
/** 이미 들어온 마스터의 요청마다: 로그인 표를 다른 컴퓨터로 옮겨도 안 됨 */
export async function masterCheck(sb, b, session) {
  const id = await device(sb, b, 401);
  if (session.credential_hash!==await credential(await config(sb), id)) throw bad(401, '마스터 계정으로 다시 로그인해 주세요.');
  return id;
}
function newPass(pw, c, adminPass) {
  if (pw.length<6) throw bad(400, '마스터 비밀번호는 6자 이상으로 정해 주세요.');
  if (b64(pw)===adminPass) throw bad(400, '관리자 비밀번호와 다르게 정해 주세요.');
  if (c.old_pass && b64(pw)===c.old_pass) throw bad(400, '예전 마스터 비밀번호는 쓸 수 없습니다. 새로 정해 주세요.');
}
const b64 = s => { try { return btoa(s); } catch { return null; } }, salt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
/** 이 컴퓨터로 정하기: SQL 로 만든 등록 코드 + 새 마스터 비밀번호. 코드 하나로 두 번(설치된 앱·개발판), 두 번째는 같은 비밀번호여야 함. 옛 마스터 비밀번호(old_pass, 누구나 읽을 수 있던 것)와 관리자 비밀번호는 안 받음 */
export async function masterRegister(sb, b, adminPass) {
  const c = await config(sb), pw = String(b.password||''), k = b.jwk||{};
  if (!codeOpen(c)) throw bad(403, '등록 시간이 끝났습니다. SQL 로 등록 코드를 새로 만들어 주세요.', 'device', { open:false });
  if (String(b.code||'').trim().toUpperCase()!==c.code) {
    await sb.from('nd_master_config').update({ code_try:(c.code_try||0)+1, ...((c.code_try||0)+1>=10 ? { code_left:0 } : {}) }).eq('id','main').eq('code',c.code);   // 열 번 틀리면 코드 닫음
    throw bad(401, '등록 코드가 맞지 않습니다.');
  }
  if (![k.x,k.y].every(v => /^[\w-]{43}$/.test(String(v||''))) || !await signed(k, b)) throw bad(400, '이 컴퓨터의 열쇠를 확인하지 못했습니다.');
  const again = c.pass_hash && Date.parse(c.pass_at)>=Date.parse(c.code_at); let set = {};
  if (again) { if (await passHash(pw, c.salt)!==c.pass_hash) throw bad(400, '앞에서 정한 마스터 비밀번호와 다릅니다.'); }
  else { newPass(pw, c, adminPass); set = { salt:salt(), pass_at:new Date().toISOString() }; set.pass_hash = await passHash(pw, set.salt); }
  const id = await keyId(k), q = await sb.from('nd_master_config').update({ ...set, code_left:c.code_left-1 }).eq('id','main').eq('code',c.code).eq('code_left',c.code_left).select('id').maybeSingle(); if (q.error) throw q.error;
  if (!q.data) throw bad(409, '다시 시도해 주세요.');
  const { error } = await sb.from('nd_master_devices').upsert({ id, jwk:{ x:k.x, y:k.y }, label:String(b.label||'').slice(0,60) }, { onConflict:'id' }); if (error) throw error;
  return credential({ ...c, ...set }, id);
}
/** 마스터 비밀번호 바꾸기(masterCheck 를 지난 요청만) → 새 로그인 표 값 */
export async function masterSetPass(sb, b, deviceId, adminPass) {
  const pw = String(b.password||''); newPass(pw, await config(sb), adminPass);
  const set = { salt:salt(), pass_at:new Date().toISOString() }; set.pass_hash = await passHash(pw, set.salt);
  const { error } = await sb.from('nd_master_config').update(set).eq('id','main'); if (error) throw error;
  return credential(set, deviceId);
}
