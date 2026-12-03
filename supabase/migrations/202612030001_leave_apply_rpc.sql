-- 2026-12-03: 휴가 신청 칸 저장을 서버 안에서 한 번에(40명이 동시에 신청할 때).
-- 예전: 휴대폰이 근무표 문서 전체(약 430KB)를 받아 내 칸만 바꿔 통째로 다시 올림 → 그사이 남이 저장하면 처음부터 다시.
--       40명 흉내에서 '저장하고 닫기'가 보통 7~28초, 늦으면 1~3분 걸림(잃어버리는 건 없음).
-- 이 함수: 신청한 칸(누가·어느 날·넣기/빼기)만 보내면 서버가 문서를 잠그고 그 칸만 바꿈 → 겹쳐도 기다렸다 차례로, 다시 하기 없음.
-- 검사는 앱과 같음: 기간이 같아야 하고, 직원은 신청이 열려 있고 마감 전이어야 함(관리자는 닫혀 있어도 미리 넣기 가능).
-- 저장 번호 검사(nd_guard_data_revision)는 그대로 지나감(번호는 안 건드림 → 트리거가 +1·수정시각).
-- 이 함수가 없으면 앱은 예전 방식으로 저장함(그래서 SQL 실행 전에도 앱은 그대로 동작).
create or replace function public.nd_lr_apply(p_ops jsonb, p_rs text, p_re text, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_payload jsonb; v_lr jsonb; v_entries jsonb; v_list jsonb; v_cur jsonb; op jsonb;
 v_id text; v_ds text; v_dl timestamptz; v_base bigint; v_ua timestamptz; v_rev bigint; v_out jsonb;
begin
 if p_ops is null or jsonb_typeof(p_ops)<>'array' or jsonb_array_length(p_ops)=0 or jsonb_array_length(p_ops)>500 then
  return jsonb_build_object('ok',false,'reason','bad');
 end if;
 select payload into v_payload from nd_data where id='main' for update;   -- 동시에 온 신청은 여기서 차례로
 v_lr:=v_payload->'leaveReq';
 if v_lr is null or jsonb_typeof(v_lr)<>'object' then return jsonb_build_object('ok',false,'reason','missing'); end if;
 if coalesce(v_lr->>'rangeStart','')<>coalesce(p_rs,'') or coalesce(v_lr->>'rangeEnd','')<>coalesce(p_re,'') then
  return jsonb_build_object('ok',false,'reason','range');
 end if;
 if not coalesce(p_admin,false) then
  if coalesce(v_lr->>'isOpen','false')<>'true' then return jsonb_build_object('ok',false,'reason','closed'); end if;
  begin v_dl:=(nullif(v_lr->>'deadline','')::timestamp) at time zone 'Asia/Seoul'; exception when others then v_dl:=null; end;
  if v_dl is not null and v_dl<=now() then return jsonb_build_object('ok',false,'reason','closed'); end if;
 end if;
 v_entries:=case when jsonb_typeof(v_lr->'entries')='object' then v_lr->'entries' else '{}'::jsonb end;
 for op in select value from jsonb_array_elements(p_ops) loop
  v_id:=op->>'id'; v_ds:=op->>'ds';
  if coalesce(v_id,'')='' or coalesce(v_ds,'') !~ '^\d{4}-\d{2}-\d{2}$' or v_ds<p_rs or v_ds>p_re then
   return jsonb_build_object('ok',false,'reason','bad');
  end if;
  v_cur:=case when jsonb_typeof(v_entries->v_ds)='array' then v_entries->v_ds else '[]'::jsonb end;
  select coalesce(jsonb_agg(x order by n),'[]'::jsonb) into v_list from jsonb_array_elements(v_cur) with ordinality as t(x,n) where x<>to_jsonb(v_id);
  if coalesce(op->>'selected','false')='true' then v_list:=v_list||jsonb_build_array(v_id); end if;   -- 신청 순서 = 뒤에 붙임(앱과 같음)
  v_entries:=jsonb_set(v_entries,array[v_ds],v_list,true);
 end loop;
 v_base:=coalesce((v_payload->>'_dataRevision')::bigint,0);
 update nd_data set payload=jsonb_set(payload,'{leaveReq,entries}',v_entries,true) where id='main'
  returning updated_at,coalesce((payload->>'_dataRevision')::bigint,0),payload->'leaveReq' into v_ua,v_rev,v_out;
 return jsonb_build_object('ok',true,'base',v_base,'rev',v_rev,'updated_at',v_ua,'leaveReq',v_out);
end $$;
revoke all on function public.nd_lr_apply(jsonb,text,text,boolean) from public;
grant execute on function public.nd_lr_apply(jsonb,text,text,boolean) to anon, authenticated, service_role;
notify pgrst, 'reload schema';   -- 앱이 바로 이 함수를 알아보게
