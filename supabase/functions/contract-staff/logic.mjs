// 파견·프리랜서 근무자 명단(js/contract-staff.js)의 권한 규칙만(DB·네트워크 없음). index.ts(실서버)·desktop/dev-contract.js(개발판)·test-contract-staff.mjs 가 같이 씀
// 명단은 여기로 안 옴: 잠근(AES-GCM) 채로 회사 공유 폴더에만 있고, 이 함수는 '볼 수 있는 사람인지'를 확인해 여는 열쇠만 줌
export function fail(status, message) { const e = new Error(message); e.status = status; return e; }

/** who = {staffId, master}(부르는 쪽이 로그인 표로 확인한 값 — 요청에 적힌 이름·번호는 안 믿음)
 *  store = {viewers() → [staffId], grant(id,on,by), active(id) → 재직 중인 직원인지, key() → 명단 열쇠(base64 32바이트)} */
export async function handle(b, who, store) {
  if (b?.action === 'viewers' || b?.action === 'grant') {   // 권한 넣고 빼기 = 마스터만
    if (!who.master) throw fail(403, '마스터 계정으로 이용해 주세요.');
    if (b.action === 'grant') {
      const id = String(b.staffId || '');
      if (b.on && !await store.active(id)) throw fail(400, '직원을 찾을 수 없습니다.');
      await store.grant(id, !!b.on, who.staffId || '@master');
    }
    return { viewers: await store.viewers() };
  }
  // 보기·고치기 = 권한을 받은 직원 본인 로그인만(관리자·마스터 계정이라도 명단은 못 봄 — 권한을 줄 수만 있음)
  const view = !!who.staffId && (await store.viewers()).includes(who.staffId) && await store.active(who.staffId);
  if (b?.action === 'can') return { view };
  if (!view) throw fail(403, '이 명단을 볼 권한이 없습니다.');
  if (b?.action === 'key') return { key: await store.key() };
  throw fail(400, '지원하지 않는 요청입니다.');
}
