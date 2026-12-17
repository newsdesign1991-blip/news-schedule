// 파견·프리랜서 근무자 명단의 문지기(12-17). 명단(이름·날짜)은 Supabase 에 없고 잠근 채로 회사 공유 폴더에만 있음(js/contract-staff.js) — 이 함수는 로그인과 권한을 확인해 여는 열쇠만 줌
// 로그인 확인은 employee-auth 가 만든 로그인 표(nd_employee_sessions·nd_admin_sessions)를 그대로 봄. 규칙은 logic.mjs, 표 만들기는 swap-backend/contract-staff.sql
import {createClient} from 'npm:@supabase/supabase-js@2';
import {handle,fail} from './logic.mjs';
import {VER,masterCheck} from '../_shared/master.mjs';
const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,prefer','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
async function hash(s:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('')}

async function whoIs(b:any){
 const token=String(b.token||''),again=()=>fail(401,'다시 로그인해 주세요.');
 if(!token)throw again();
 const token_hash=await hash(token),now=new Date().toISOString();
 if(token.startsWith('admin.')){
  const {data:s,error}=await sb.from('nd_admin_sessions').select('mode,expires_at,credential_hash').eq('token_hash',token_hash).maybeSingle();if(error)throw error;
  if(!s||s.expires_at<now)throw again();
  if(s.mode!=='master')return {staffId:'',master:false};
  await masterCheck(sb,b,s);return {staffId:'',master:true};   // 정해진 컴퓨터에서 온 마스터 요청만(12-17)
 }
 const {data:s,error}=await sb.from('nd_employee_sessions').select('staff_id,version,expires_at').eq('token_hash',token_hash).maybeSingle();if(error)throw error;
 if(!s||s.expires_at<now)throw again();
 const {data:a,error:aErr}=await sb.from('nd_employee_accounts').select('version,must_change').eq('staff_id',s.staff_id).maybeSingle();if(aErr)throw aErr;
 if(!a||a.version!==s.version)throw again();
 if(a.must_change)throw fail(403,'비밀번호를 먼저 변경해 주세요.');
 return {staffId:s.staff_id as string,master:false};
}

const store={
 async viewers(){const {data,error}=await sb.from('nd_contract_viewers').select('staff_id');if(error)throw error;return (data||[]).map((x:any)=>x.staff_id)},
 async grant(id:string,on:boolean,by:string){
  const {error}=on?await sb.from('nd_contract_viewers').upsert({staff_id:id,granted_by:by,granted_at:new Date().toISOString()},{onConflict:'staff_id'}):await sb.from('nd_contract_viewers').delete().eq('staff_id',id);
  if(error)throw error;
 },
 // 재직 중인지는 DB 안에서만 확인(직원 명단 전체를 받지 않음 — 전송량)
 async active(id:string){
  if(!id||id.length>100)return false;
  const {data,error}=await sb.from('nd_data').select('id').eq('id','main').filter('payload->staff','cs',JSON.stringify([{id}])).not('payload->staff','cs',JSON.stringify([{id,active:false}]));
  if(error)throw error;return (data||[]).length===1;
 },
 // 명단 열쇠 — 처음 한 번 만들어 두고 계속 같은 것(둘이 동시에 처음 열어도 하나만 남음)
 async key(){
  const get=async()=>{const {data,error}=await sb.from('nd_contract_key').select('k').eq('id','main').maybeSingle();if(error)throw error;return data?.k as string|undefined};
  const old=await get();if(old)return old;
  const k=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const {error}=await sb.from('nd_contract_key').upsert({id:'main',k},{onConflict:'id',ignoreDuplicates:true});if(error)throw error;
  const now=await get();if(!now)throw new Error('key');return now;
 },
};

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return reply({error:'지원하지 않는 요청입니다.'},405);
 try{const b=await req.json();if(b?.action==='ver')return reply({ver:VER});return reply(await handle(b,await whoIs(b),store))}
 catch(e:any){if(!e.status)console.error('contract-staff',e?.message);return reply({error:e.status?e.message:'처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',...(e.status&&e.code?{code:e.code,...e.more}:{})},e.status||500)}
});
