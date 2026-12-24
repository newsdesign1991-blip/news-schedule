/* [모듈] js/table-view.js — 근무표(배포) 표·기간 이동·이미지로 저장 | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== EXCEL TABLE VIEW =====
// 근무표 칸에 '무엇으로 보이는지'(VW·CG·XR·PROJECT·SPORTS 열, 조근 부서 제외) — renderTable의 칸 우선순위와 똑같이.
// 근무 통계(js/admin.js)가 이걸로 세므로, 표의 우선순위를 바꾸면 여기도 같이 바꿀 것(검사: swap-backend/test-work-stats.cjs)
// 반환: '당직'·'조근'·'일근'·'휴가'·'퇴근'·'뉴.오'·'뉴.오2'·'8진'·'8진2'·'근무'·''(비어 있음) 또는 엑셀/수동 칸이면 그 글자
function workCellRole(entry, s, ds) {
  const leaves = data.newLeaves?.[ds] || [];
  const byText = t => { const k = (typeof _importWorkKind === 'function') ? _importWorkKind(t) : (typeof WORK_TYPE_MAP !== 'undefined') ? WORK_TYPE_MAP[_normalizeImportedWorkType(t)] : null;   // 그림 번호 일근①② = 일근(11-29)
    if (k === 'rest') return '';   // 휴무·퇴근빵 = 쉬는 날(휴일 근무·근무 중 표시에서도 빠짐)
    const cp = (!k && typeof _dutyCombo === 'function') ? _dutyCombo(t) : null;   // 복합 근무(일/데·일/CG …) = 앞 역할(일근)로 셈(11-28)
    if (cp && cp[0] === 'newsoh') return newsOhName(ds);
    if (cp && typeof COMBO_BASE !== 'undefined' && COMBO_BASE[cp[0]]) return COMBO_BASE[cp[0]].label;
    return k==='danjik' ? '당직' : k==='jogeun' ? '조근' : k==='ilgeun' ? '일근' : k==='leave' ? '휴가' : /^(퇴근|당직퇴근)$/.test(t) ? '퇴근' : String(t||'').trim(); };
  const imported = (typeof _importCellDisplay === 'function') ? _dj2Blank(_importCellDisplay(entry, s.id, leaves), s.id, getDanjik2After(ds, 1), getDanjik2After(ds, 2)) : null;
  if (imported) return byText(imported.text);
  const custom = entry?.customCells?.[s.id];
  if (custom?.text) return byText(custom.text);
  if (!isContractActive(s, ds) || isDispatched(s, ds)) return '';
  const dow = new Date(ds+'T00:00:00').getDay(), isWeekend = dow===0||dow===6, isHoliday = !!(data.holidays && data.holidays[ds]);
  if (s.id === getDanjikExitStaff(ds) || s.id === getDanjik2After(ds, 1)) return '퇴근';
  if (leaves.includes(s.id)) return '휴가';
  if (entry?.satMorning === s.id) return '조근';
  if ((s.id === getDanjikOffStaff(ds) || s.id === getDanjik2After(ds, 2)) && !_hasBrush(entry, s.id, 'work', ds)) return '';
  if (entry && s.id === entry.danjik) return '당직';
  if (entry && s.id === entry.danjik2) return '당직2';   // 당직 배우는 사람(11-29) — 통계 당직 수엔 안 듦, 휴일 근무엔 듦
  if ((entry?.restWorkers||[]).includes(s.id)) return '';
  if ((entry?.jogeunEdu||[]).includes(s.id)) return '조근';
  if (entry?.newsOh === s.id) return newsOhName(ds);   // 뉴.오 · 새 기간부터 '오전'(12-25)
  if (entry?.newsOh2 === s.id) return newsOhName(ds, 2);
  if (entry?.weekend8jin === s.id || entry?.weekday8jin === s.id) return '8진';
  if (entry?.weekend8jin2 === s.id || entry?.weekday8jin2 === s.id) return '8진2';
  const subbed = Object.values(entry?.jogeunSubs||{}).includes(s.id);
  if ((isWeekdayForm(ds) && subbed) || (entry?.jogeunExtra||[]).includes(s.id)) return '조근';
  if (entry && s.id === entry.ilgeun) return '일근';
  if (!entry) return '';
  const all = [...(entry.vw?.workers||[]), ...(entry.cg?.workers||[]), ...(entry.xr||[]), ...(entry.project||[]), ...(entry.sports||[])];
  return all.includes(s.id) ? '근무' : '';
}
// 근무표 탭은 '배포한 기간' 하나씩만 본다(10-30 사용자 — 배포마다 부서 이동 등이 달라 기간을 섞으면 헷갈림). 자유 기간 입력 없음
// 기간 = 배포 기록(deployLog range '(시작 ~ 끝)') + data.pubPeriods(배포 때 남김 — 배포 기록을 지워도 남음)를 오래된 배포부터 겹쳐 나중 배포가 이김
//   (겹친 앞 기간은 남는 쪽만), 근무 데이터가 하루도 없는 기간은 뺌(배포 삭제). at = 그 기간을 마지막으로 배포한 때
function tablePeriods() {
  const ev = [];
  (data.deployLog||[]).forEach((l,i) => { const m = String(l&&l.range||'').match(/(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/); if (m && m[1]<=m[2]) ev.push({ s:m[1], e:m[2], ts:l.ts||'', at:l.at||'', o:-i }); });   // deployLog 는 최근 것이 앞
  (data.pubPeriods||[]).forEach((p,i) => { if (p && p.s && p.e && p.s<=p.e) ev.push({ s:p.s, e:p.e, ts:p.ts||'', at:p.at||'', o:i }); });
  ev.sort((a,b) => a.ts.localeCompare(b.ts) || a.o-b.o);
  let per = [];
  ev.forEach(p => {
    const out = [];
    per.forEach(q => {
      if (q.e<p.s || q.s>p.e) { out.push(q); return; }
      if (q.s<p.s) out.push({ s:q.s, e:addDays(p.s,-1), at:q.at });
      if (q.e>p.e) out.push({ s:addDays(p.e,1), e:q.e, at:q.at });
    });
    out.push({ s:p.s, e:p.e, at:p.at });
    per = out;
  });
  const days = Object.keys(data.schedule||{});
  return per.filter(p => days.some(d => d>=p.s && d<=p.e)).sort((a,b) => a.s.localeCompare(b.s));
}
// 지금 보는 기간의 번호 — 배포 기간과 딱 맞으면 그것, 아니면(옛 자유 기간·다시 배포해 바뀜) ref(없으면 보던 시작일·오늘)가 든 기간, 없으면 바로 다음, 끝을 넘으면 마지막
function _tblPeriodIdx(P, ref) {
  if (!ref) { const i = P.findIndex(p => p.s===tableRangeStart && p.e===tableRangeEnd); if (i>=0) return i; }
  ref = ref || tableRangeStart || _todayStr();
  const j = P.findIndex(p => p.e>=ref); return j>=0 ? j : P.length-1;
}
function _tblGoPeriod(p) { tableRangeStart=p.s; tableRangeEnd=p.e; _saveTableRange(); renderTable(); }
function tableThisPeriod() { const P=tablePeriods(); if (P.length) _tblGoPeriod(P[_tblPeriodIdx(P,_todayStr())]); }
// 좌우 화살표: 이전·다음 배포 기간
function tableRangeNav(dir) {
  const P=tablePeriods(); if (!P.length) return;
  _tblGoPeriod(P[Math.max(0, Math.min(P.length-1, _tblPeriodIdx(P)+dir))]);
}
function _tblPeriodLabel(p) {
  const f = ds => { const d=new Date(ds+'T00:00:00'); return `${d.getFullYear()!==new Date().getFullYear()?d.getFullYear()+'년 ':''}${d.getMonth()+1}월 ${d.getDate()}일 (${DOW_KR[d.getDay()]})`; };
  return `${f(p.s)} ~ ${f(p.e)}`;
}
function importNewLeaves(input) {
  if (!isAdmin) { toast('관리자만 가능합니다.','error'); input.value=''; return; }
  const file=input.files[0]; if(!file) return;
  const reader=new FileReader();
  reader.onload=e=>{
    try {
      const json=JSON.parse(e.target.result);
      if (!data.newLeaves) data.newLeaves={};
      let added=0;
      const arr=Array.isArray(json)?json:Object.entries(json).flatMap(([name,dates])=>(Array.isArray(dates)?dates:[]).map(d=>({name,date:d})));
      arr.forEach(item=>{
        const name=item.name||item.staffName||'';
        const staff=data.staff.find(s=>s.name===name);
        if (!staff) return;
        const dates=item.dates||(item.startDate&&item.endDate?null:null);
        const getDates=()=>{
          if (item.date) return [item.date];
          if (item.dates) return item.dates;
          if (item.startDate&&item.endDate) {
            const out=[]; const cur=new Date(item.startDate+'T00:00:00');
            const end=new Date(item.endDate+'T00:00:00');
            while(cur<=end){ out.push(toDateStr(cur.getFullYear(),cur.getMonth()+1,cur.getDate())); cur.setDate(cur.getDate()+1); }
            return out;
          }
          return [];
        };
        getDates().forEach(ds=>{
          if (!data.newLeaves[ds]) data.newLeaves[ds]=[];
          if (!data.newLeaves[ds].includes(staff.id)) { data.newLeaves[ds].push(staff.id); added++; }
        });
      });
      saveData(data);
      toast(`신휴가 ${added}건 가져왔습니다.`,'success');
      renderTable();
    } catch(err) { toast('JSON 파일 형식이 올바르지 않습니다.','error'); }
    input.value='';
  };
  reader.readAsText(file,'UTF-8');
}
function quickGenerate() {
  // 현재 범위의 시작 월 기준으로 생성
  if (!tableRangeStart) return;
  const d=new Date(tableRangeStart+'T00:00:00');
  const _y=d.getFullYear(),_m=String(d.getMonth()+1).padStart(2,'0'),_day=String(d.getDate()).padStart(2,'0');
  const _lastDay=new Date(_y,d.getMonth()+1,0).getDate();
  document.getElementById('gen-start').value=`${_y}-${_m}-01`;
  document.getElementById('gen-end').value=`${_y}-${_m}-${String(_lastDay).padStart(2,'0')}`;
  generateSchedule(); // 완료 시 콜백에서 renderTable 수행
}

async function captureSchedule() {
  if (typeof html2canvas === 'undefined') { toast('캡쳐 준비 중...',''); try { await ndLoadLib('h2c'); } catch(e) { toast(e.message,'error'); return; } }
  const titleEl = document.getElementById('table-title');
  const tableEl = document.getElementById('excel-table');
  if (!tableEl) { toast('근무표가 없습니다',''); return; }
  toast('캡쳐 중...','');
  try {
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch(e){} }
    // 11-24: 창이 좁아 칸이 찌부돼 있어도 넓은 화면 폭(_tblIdealSize)으로 그림 + 배율 3(인쇄해도 선명). 캔버스 넓이 한도(아이폰 약 1,670만 화소) 안에서
    const _sz = _tblIdealSize(tableEl), W = _sz.w;
    const S = Math.max(1.5, Math.min(3, Math.sqrt(16e6 / ((W + 40) * (_sz.h + 90)))));
    // html2canvas: 화면에 보이는 그대로(색·폰트·테두리) 렌더 — dom-to-image의 뿌옇게/두껍게 나오던 문제 해결
    const canvas = await html2canvas(tableEl, { backgroundColor: '#ffffff', scale: S, useCORS: true, logging: false,
      windowWidth: Math.max(window.innerWidth, W + 160), windowHeight: Math.max(window.innerHeight, 900),   // 휴대폰에서도 넓은 화면 모양(좁은 화면 규칙 안 씀)
      onclone: (doc) => {
        const t = doc.getElementById('excel-table'); if (!t) return;
        doc.documentElement.setAttribute('data-theme', 'light');   // 다크 화면에서도 밝은 표로(인쇄용)
        const st = doc.createElement('style'); st.textContent = _TBL_FLAT_CSS + `#excel-table{width:${W}px!important;min-width:${W}px!important;max-width:none!important}`;
        doc.head.appendChild(st);
        for (let p = t.parentElement; p && p !== doc.body; p = p.parentElement) { p.style.overflow = 'visible'; p.style.maxHeight = 'none'; }
      } });

    // 제목 + 테이블 합치기
    const PAD = 20 * S, titleH = 44 * S;
    const out = document.createElement('canvas');
    out.width = canvas.width + PAD * 2;
    out.height = canvas.height + PAD * 2 + titleH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);

    const titleText = (titleEl.querySelector('#table-title-text')?.textContent || '근무표').trim();
    const deployText = (titleEl.querySelector('span[style*="muted"]')?.textContent || '').trim();
    const _ff = '"Wanted Sans Variable","Wanted Sans","Segoe UI",sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#1e293b';
    ctx.font = '700 ' + (18 * S) + 'px ' + _ff;
    ctx.fillText(titleText, PAD, PAD + 24 * S);
    if (deployText) {
      const titleW = ctx.measureText(titleText).width;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '400 ' + (11 * S) + 'px ' + _ff;
      ctx.fillText(deployText, PAD + titleW + 12 * S, PAD + 22 * S);
    }
    ctx.drawImage(canvas, PAD, PAD + titleH);

    const blob = await new Promise(res => out.toBlob(res, 'image/png'));
    const link = document.createElement('a');
    link.download = titleText.replace(/\s+/g,'_') + '.png';
    link.href = blob ? URL.createObjectURL(blob) : out.toDataURL('image/png');
    link.click();
    if (blob) setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    toast('이미지 저장 완료','success');
  } catch(e) {
    toast('캡쳐 실패: '+e.message,'');
  }
}
// ── 근무표 저장·인쇄 공통(11-24 사용자: 창이 좁으면 찌부된 채 저장됨 / 저장한 그림을 인쇄하면 흐림 / 바로 인쇄·미리보기) ──
// 넓은 화면에서 보는 폭: 짧은 글자 칸(근무·이름)이 칸을 안 넘는 가장 작은 폭, 지금 폭보다 작으면 지금 폭. 화면 밖 복제본으로 잼 → { w, h }
function _tblFitWidth(t, lo) {   // t 의 폭(인라인)을 바꿔 가며 찾음, 칸 나눔은 넓은 화면처럼 fixed
  const cells = [...t.querySelectorAll('thead th, tbody td')].filter(x => { const n = x.textContent.trim().length; return n > 0 && n <= 6 && !x.classList.contains('pr-split'); });   // 비고 같은 긴 글은 빼고, 날짜 칸 옮겨 나눈 부서 머리(.pr-split, 넘치면 잘림)도 빼고. 외곽선(.my-col::after)은 칸 안쪽(left·right 0)이라 폭 재기에 안 걸림
  t.style.tableLayout = 'fixed';
  const fits = w => { t.style.width = t.style.minWidth = w + 'px'; return !cells.some(x => x.scrollWidth > x.clientWidth + 1); };
  let hi = 3600, w; lo = Math.max(700, Math.round(lo || 0));
  if (fits(lo)) w = lo;
  else if (!fits(hi)) w = hi;
  else { while (hi - lo > 12) { const m = (lo + hi) >> 1; if (fits(m)) hi = m; else lo = m; } w = hi; }
  t.style.width = t.style.minWidth = w + 'px';
  return w;
}
function _tblIdealSize(tableEl) {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none;';
  const c = tableEl.cloneNode(true); c.removeAttribute('id'); host.appendChild(c); document.body.appendChild(host);
  try { const w = _tblFitWidth(c, tableEl.offsetWidth); return { w, h: c.offsetHeight }; }
  finally { host.remove(); }
}
// 저장·인쇄에서는 칸 고정(sticky) 없이 — 머리줄·날짜 칸이 화면 스크롤 자리에 붙어 엉뚱하게 그려지지 않게. 칸 나눔은 넓은 화면처럼(fixed)
const _TBL_FLAT_CSS = '#excel-table{table-layout:fixed!important}#excel-table th,#excel-table td{position:relative!important;top:auto!important;left:auto!important;right:auto!important}';
// 인쇄 문서에 넣을 스타일: 근무표에 쓰인 클래스·변수(:root) 규칙만(앱 전체 CSS 는 너무 큼), 다크 규칙은 뺌. 다른 곳 글꼴 CSS 는 링크로.
// @media 묶음(좁은 화면·터치용)은 뺌 — 종이 폭(약 1060px)에서 좁은 화면 규칙이 걸리지 않게, 넓은 화면 모양 그대로
function _tblPrintStyles(tableEl) {
  const used = ['excel-table']; tableEl.querySelectorAll('[class]').forEach(e => e.classList.forEach(c => { if (!used.includes(c)) used.push(c); }));
  const hit = sel => !!sel && !/dark/.test(sel) && (/(^|[\s,(])(:root|html|body)(?![\w-])/.test(sel) || used.some(c => sel.includes('.' + c)));
  const walk = rules => { let out = ''; for (const r of rules) {
    if (r.type === 1) { if (hit(r.selectorText)) out += r.cssText + '\n'; }
    else if (r.type === 5) out += r.cssText + '\n';   // @font-face
  } return out; };
  let css = ''; const links = [];
  for (const sh of document.styleSheets) { try { css += walk(sh.cssRules); } catch (e) { if (sh.href) links.push(sh.href); } }
  return { css, links };
}
const _TBL_PAGE_MM = 8;   // 인쇄 여백(mm, 사방)
const _TBL_MY_INK = '#ea580c';   // 인쇄 '내 근무' 외곽선 기본 색(컬러). 흑백 인쇄면 검정
const _TBL_MY_SW = [['#ea580c', '주황'], ['#e11d48', '빨강'], ['#2563eb', '파랑'], ['#16a34a', '초록'], ['#7c3aed', '보라'], ['#111827', '검정']];   // 선 색 고르기(+ 직접 고르기)
const _TBL_MY_LW = [[2, '얇게'], [3, '보통'], [5, '굵게'], [8, '아주 굵게']];   // 선 두께(인쇄 문서 px — 한 장 맞춤으로 줄어 종이엔 약 0.6배)
// 종이 모양 = 회사 엑셀 일정표처럼(11-24 사용자: '선이 지저분·흐리멍텅 — 엑셀처럼 가로선만, 특정 구역만 세로선, 선·글자 잘 보이게').
// · 화면 규칙 `border: 0 solid var(--border)` 는 복사(cssText)하면 선 모양·색이 빈 값으로 빠짐 → 여기서 모양·색을 다시 줌
// · 줄마다 얇은 검은 가로선, 칸 사이 세로선 없음, 묶음 경계(_tblPrintBlocks 의 .pr-vl)만 검은 세로선, 머리 아래·합계 위·바깥 테두리 굵게, 둥근 모서리 없음
// · 글자색·굵기는 _tblPrintInk(회색 글자 → 검정, 연한 색 → 진하게, 색 칸 위 흰 글자만 굵게)
// 11-30 밤: 선은 테두리(border)가 아니라 안쪽 그림자(inset box-shadow, 흐림 0 = 단색 칠)로 — 한 장 맞춤을 transform 대신 zoom 으로 바꿨는데(아래 _tblPrintHtml),
//   zoom 은 테두리를 1화소 아래로 안 줄여 선이 두 배 두꺼워짐. 그림자 선은 zoom 을 따라 같이 줄어 예전(transform) 두께 그대로.
//   (배경 그러데이션으로 그리면 PDF 에 그러데이션 도형이 칸마다 생겨 파일이 4배·프린터가 그림으로 바꿀 수 있어 버림)
//   칸마다 아래선, 합계 줄 윗선, 묶음 경계(.pr-vl) 왼쪽선 — 필요한 선만(두께 0 그림자도 칸 가장자리에 흐린 실선을 남겨서 안 씀). 칸 바탕색(inline background)은 그대로
const _TBL_PRINT_LINES = '#excel-table th,#excel-table td{border-width:0!important;border-radius:0!important;box-shadow:inset 0 -1px 0 #333!important}'
  + '#excel-table thead tr:last-child th,#excel-table thead th[rowspan]{box-shadow:inset 0 -2px 0 #000!important}'
  + '#excel-table .pr-vl{box-shadow:inset 2px 0 0 #000,inset 0 -1px 0 #333!important}'
  + '#excel-table thead tr:last-child th.pr-vl,#excel-table thead th[rowspan].pr-vl{box-shadow:inset 2px 0 0 #000,inset 0 -2px 0 #000!important}'
  + '#excel-table tbody tr.sum-row td{box-shadow:inset 0 2px 0 #000,inset 0 -1px 0 #333!important}'
  + '#excel-table tbody tr.sum-row td.pr-vl{box-shadow:inset 2px 0 0 #000,inset 0 2px 0 #000,inset 0 -1px 0 #333!important}'
  + '#excel-table tbody td{padding-left:3px!important;padding-right:3px!important}'
  + '#excel-table td[style*="1000px"]{background-color:#eceef1!important}'   // 계약 밖·파견 날 회색(화면은 반투명 inset 그림자 — 종이엔 반투명을 안 씀)
  + '.pr-box .excel-wrap{border:0!important;border-radius:0!important;padding:2px!important;box-sizing:border-box!important;background:#fff!important;box-shadow:inset 0 0 0 2px #000!important}';
// 묶음 경계(날짜·요일 | VW | 조근 | VW합 | CG | PROJECT | SPORTS | CG합 | 당일 | 비고) — 머리 첫 줄 칸들의 시작 열(날짜·요일은 한 묶음) → 그 열 칸마다 .pr-vl
function _tblPrintBlocks(t) {
  const hr = t.tHead && t.tHead.rows; if (!hr || !hr.length) return;
  const S = new Set(), occ = new Set(); let c = 0;
  [...hr[0].cells].forEach(th => { const w = th.colSpan || 1; if (c > 0 && !th.classList.contains('dow-th')) S.add(c); if ((th.rowSpan || 1) > 1) for (let k = 0; k < w; k++) occ.add(c + k); c += w; });
  const walk = (cells, skip) => { let col = 0; cells.forEach(x => { while (skip && skip.has(col)) col++; if (S.has(col)) x.classList.add('pr-vl'); col += x.colSpan || 1; }); };
  walk([...hr[0].cells]);
  for (let r = 1; r < hr.length; r++) walk([...hr[r].cells], occ);
  [...t.tBodies].forEach(tb => [...tb.rows].forEach(tr => walk([...tr.cells])));
}
// ── 내 근무 강조·날짜 칸 옮기기(11-30 사용자: '인쇄할 때 자기 근무를 외곽선으로, 근무표에서도 강조, 인쇄 때 날짜 줄을 자기 이름 바로 오른쪽으로') ──
// 칸마다 실제 열 번호(rowspan·colspan 반영) — 머리 2줄(부서 묶음·이름)·본문 줄 모두
function _tblGridMap(t) {
  const map = new Map(), occ = [];
  [...t.rows].forEach((tr, r) => {
    const o = occ[r] || (occ[r] = new Set()); let c = 0;
    [...tr.cells].forEach(cell => {
      while (o.has(c)) c++;
      map.set(cell, c);
      const cs = cell.colSpan || 1, rs = cell.rowSpan || 1;
      for (let d = 0; d < rs; d++) { const s = occ[r + d] || (occ[r + d] = new Set()); for (let k = 0; k < cs; k++) s.add(c + k); }
      c += cs;
    });
  });
  return map;
}
function _tblMyId() {   // 로그인한 직원(근무표에 있는 사람만)
  const id = typeof currentUser !== 'undefined' && currentUser && currentUser.staffId;
  return id && typeof staffById === 'function' && staffById(id) ? id : null;
}
// sid 열 칸에 외곽선 표시(.my-col, 맨 위 이름 칸 .my-col-top, 맨 아래 줄 .my-col-bot). 부서 묶음 줄은 뺌. 없으면 false
function _tblMarkCol(t, sid) {
  t.querySelectorAll('.my-col').forEach(c => c.classList.remove('my-col', 'my-col-top', 'my-col-bot'));
  const th = sid && [...t.querySelectorAll('thead th.name-th')].find(x => x.dataset.sid === sid); if (!th) return false;
  const map = _tblGridMap(t), mc = map.get(th), cells = [];
  [...t.rows].forEach(tr => { if (tr.classList.contains('dept-row')) return; for (const c of tr.cells) if ((c.colSpan || 1) === 1 && map.get(c) === mc) { cells.push(c); break; } });
  cells.forEach(c => c.classList.add('my-col'));
  if (cells.length) { cells[0].classList.add('my-col-top'); cells[cells.length - 1].classList.add('my-col-bot'); }
  return true;
}
// 날짜·요일 칸(맨 왼쪽 두 열)을 sid 열 바로 왼쪽으로(11-30 저녁 사용자: 오른쪽 → 왼쪽) — 인쇄 복제본에만. 부서 묶음 머리는 그 사람 앞에서 둘로 나눔(칸 적은 쪽은 짧은 이름)
function _tblMoveDate(t, sid, keep) {   // keep = 맨 왼쪽 날짜 칸은 그대로 두고 그 사람 앞에 하나 더(복사본 .pr-date2, 11-30 사용자 '날짜 요일 2개')
  const th = sid && [...t.querySelectorAll('thead th.name-th')].find(x => x.dataset.sid === sid); if (!th || !t.tHead) return false;
  const map = _tblGridMap(t), mc = map.get(th), r0 = t.tHead.rows[0];
  const dth = r0 && r0.querySelector('th.date-th'), wth = r0 && r0.querySelector('th.dow-th');
  if (!dth || !wth || map.get(dth) !== 0 || map.get(wth) !== 1 || mc < 2) return false;
  const g = [...r0.cells].find(c => { const s = map.get(c); return s <= mc && mc < s + (c.colSpan || 1); });
  if (!g || g === dth || g === wth) return false;
  const a = mc - map.get(g), b = (g.colSpan || 1) - a;   // a = 그 사람 앞 칸 수(0 이면 안 나눔), b = 그 사람부터
  const rows = [];   // 본문 줄: [날짜, 요일, 그 사람 칸] — 옮기기 전 열 번호로 찾음
  [...t.tBodies].forEach(tb => [...tb.rows].forEach(tr => {
    const cs = [...tr.cells], d0 = cs.find(c => map.get(c) === 0), d1 = cs.find(c => map.get(c) === 1);
    const at = cs.find(c => { const s = map.get(c); return s <= mc && mc < s + (c.colSpan || 1); });
    if (d0 && d1 && at && at !== d0 && at !== d1) rows.push([d0, d1, at]);
  }));
  if (a > 0) {   // 칸 많은 쪽에 원래 이름('CG (7명)'), 적은 쪽엔 짧은 이름('CG') — 좁으면 잘림(.pr-split)
    const g2 = g.cloneNode(true), full = String(g.textContent || '').trim(), short = full.replace(/\s*\(.*\)\s*$/, '').trim();
    g.colSpan = a; g2.colSpan = b; g.textContent = a >= b ? full : short; g2.textContent = a >= b ? short : full;
    g.classList.add('pr-split'); g2.classList.add('pr-split'); g.after(g2);
  }
  const mv = x => { if (!keep) return x; const c = x.cloneNode(true); c.classList.add('pr-date2'); return c; };
  const dh = mv(dth), wh = mv(wth);
  if (a > 0) g.after(dh, wh); else g.before(dh, wh);
  rows.forEach(([d0, d1, at]) => at.before(mv(d0), mv(d1)));
  const cols = t.querySelector('colgroup') ? [...t.querySelector('colgroup').children] : [];
  if (cols.length > mc) cols[mc].before(keep ? cols[0].cloneNode(true) : cols[0], keep ? cols[1].cloneNode(true) : cols[1]);
  return true;
}
// 근무표 화면: 내 근무 강조 켬/끔(이 기기에 기억)
const _TBL_MYHL_KEY = 'nd_tbl_myhl';
function _tblMyHlOn() { try { return localStorage.getItem(_TBL_MYHL_KEY) === '1'; } catch (e) { return false; } }
function _tblApplyMyHl() {
  const me = _tblMyId(), on = !!me && _tblMyHlOn(), b = document.getElementById('tbl-my-btn'), t = document.getElementById('excel-table');
  if (b) { b.style.display = me ? '' : 'none'; b.setAttribute('aria-pressed', String(on)); }
  if (t) { if (on) _tblMarkCol(t, me); else t.querySelectorAll('.my-col').forEach(c => c.classList.remove('my-col', 'my-col-top', 'my-col-bot')); }
}
function tblToggleMyHl() {
  const on = !_tblMyHlOn();
  try { localStorage.setItem(_TBL_MYHL_KEY, on ? '1' : '0'); } catch (e) {}
  _tblApplyMyHl();
  if (on && _tblMyId()) {   // 내 열이 화면 밖이면 보이게 옆으로
    const c = document.querySelector('#excel-table thead th.my-col'), w = c && c.closest('.excel-wrap');
    if (w) { const wr = w.getBoundingClientRect(), r = c.getBoundingClientRect(), lead = 90; if (r.left < wr.left + lead || r.right > wr.right) w.scrollBy({ left: r.left - wr.left - wr.width / 2 + r.width / 2, behavior: 'smooth' }); }
  }
}
// 인쇄 복제본: 고른 사람 강조·날짜 칸 옮김 + 묶음 경계 세로선. tc 는 글자색을 박은 원본(그대로 둠)
function _tblPrintVariant(tc, o) {
  const t = tc.cloneNode(true);
  t.querySelectorAll('.my-col').forEach(c => c.classList.remove('my-col', 'my-col-top', 'my-col-bot'));
  if (o.dateAt) _tblMoveDate(t, o.dateAt, !!o.dateKeep);   // 날짜 칸을 그 사람 앞으로(이름 왼쪽·끌어서 고른 자리), dateKeep 이면 맨 왼쪽에도 남김
  const hl = !!(o.who && o.hl) && _tblMarkCol(t, o.who);
  _tblPrintBlocks(t);
  if (hl) {   // 내 열 양옆에 붙은 검은 세로선(묶음 경계)은 뺌 — 외곽선과 나란히 붙어 두 줄로 지저분해 보였음(11-30 사용자). 외곽선이 경계 노릇
    const map = _tblGridMap(t), th = t.querySelector('thead th.my-col-top'), mc = th ? map.get(th) : -1;
    if (mc >= 0) [...t.rows].forEach(tr => [...tr.cells].forEach(c => {
      const s = map.get(c);
      if (s === mc || s === mc + 1) c.classList.remove('pr-vl');   // 내 칸·부서 머리(외곽선이 맨 위 부서 줄까지 올라감)·바로 오른쪽 칸(날짜 칸을 옆에 둬도 같음)
    }));
  }
  return t.outerHTML;
}
// 글자색·굵기(인쇄 문서 안 밝은 화면에서 잰 색 기준 — 다크 화면에서 눌러도 같게): src = 인쇄 문서 칸들, dst = 같은 순서의 복제본 칸들
//   글자를 직접 가진 요소만. 흰 글자(색 칸 위 당직·조근) = 굵게 그대로 / 회색·검정 계열 = 검정('-' 만 연회색) / 색 글자 = 같은 색상, 채도↑·밝기↓
//   굵기: 보통 500(엑셀처럼), 날짜 칸 700, 머리 이름 500, 부서 머리 800
function _tblPrintInk(win, src, dst) {
  const hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; }
    return [h, s, l]; };
  src.forEach((e, i) => {
    if (![...e.childNodes].some(x => x.nodeType === 3 && x.textContent.trim())) return;
    const v = (String(win.getComputedStyle(e).color).match(/[\d.]+/g) || []).map(Number); if (v.length < 3) return;
    const [h, sa, l] = hsl(v), cell = e.closest('td,th'), txt = e.textContent.trim(), o = dst[i]; if (!o) return;
    let col = null, w;
    if (txt === '-') col = '#c4c9d1';   // '-'(빈 날)는 색과 상관없이 엑셀의 빈칸처럼 흐리게
    else if (l > 0.85) w = 700;
    else if (sa < 0.22 || l < 0.2) col = '#111827';
    else col = 'hsl(' + Math.round(h) + ' ' + Math.round(Math.max(sa, 0.62) * 100) + '% ' + Math.round(Math.min(l, 0.46) * 100) + '%)';
    if (w === undefined) w = !cell ? 500 : cell.tagName === 'TH' ? (cell.classList.contains('dept-group') ? 800 : cell.classList.contains('name-th') ? 500 : 700) : cell.classList.contains('date-td') ? 700 : 500;
    if (col) o.style.setProperty('color', col, 'important');
    o.style.setProperty('font-weight', String(w), 'important');
  });
}
// 한 장 맞춤 = zoom(11-30 밤 — 11-24 저녁엔 transform scale 이었는데, transform 은 크롬이 표 전체를 '투명 묶음'(PDF transparency group)으로 싸서
// 윈도 프린터가 그 묶음을 통째 그림으로 바꿔 찍음 → 글자·선이 흐려져 흰 막을 씌운 듯(사용자). zoom 은 묶음이 안 생김(printToPDF 로 확인).
// zoom 의 '선이 1화소 아래로 안 줄어 두꺼워짐'은 선을 배경 그림으로 그려 피함(_TBL_PRINT_LINES). 종이에 반투명 색·opacity·filter 쓰지 말 것.
function _tblPrintHtml(o) {   // o = { W(0 = 재기 전, 폭 규칙 없음), K(배율), H(K=1 높이 — 줄인 자리 크기), rh(칸 높이, 0 = 그대로), land, paper('A4'|'A3'), css, links, table(복제본 HTML), title, sub }
  // 바깥 테두리 2px ×2 = 표 폭 + 4(11-25 — 전엔 +2 라 테두리가 상자 밖으로 3px 나가 오른쪽 테두리가 잘림)
  const wCss = o.W ? `.pr-box{width:${o.W + 4}px}.pr-box .excel-wrap{box-sizing:border-box!important;width:${o.W + 4}px!important}#excel-table{width:${o.W}px!important;min-width:${o.W}px!important}` : '.pr-box{width:max-content}';
  const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><title>${esc(o.title)}</title>`
    + o.links.map(h => `<link rel="stylesheet" href="${esc(h)}">`).join('')
    + `<style>${o.css}
@page{size:${o.paper === 'A3' ? 'A3' : 'A4'} ${o.land ? 'landscape' : 'portrait'};margin:${_TBL_PAGE_MM}mm}
html,body{margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important;background:#fff!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${o.K && o.K !== 1 ? `.pr-box{zoom:${o.K}}` : ''}
.pr-title{display:flex;align-items:baseline;gap:10px;margin:0 0 10px 2px;color:#1e293b;font-family:"Wanted Sans Variable","Wanted Sans","Malgun Gothic",sans-serif}
.pr-title b{font-size:20px;font-weight:800}.pr-title span{font-size:11px;color:#94a3b8}
.pr-box .excel-wrap{width:auto;max-width:none!important;max-height:none!important;overflow:visible!important;box-shadow:none!important;border-color:#cbd5e1!important}
${_TBL_FLAT_CSS}#excel-table{max-width:none!important}
${_TBL_PRINT_LINES}
${wCss}
${o.rh ? `#excel-table tbody td{height:${o.rh}px!important}` : ''}
:root{--pr-my:${o.myc || _TBL_MY_INK}}
:root{--pr-mw:${o.myw || 3}px}
:root{--pr-dh:${o.dh || 0}px}
#excel-table th.pr-split{overflow:hidden!important;text-overflow:ellipsis!important}
#excel-table td.my-col,#excel-table th.my-col{position:relative!important}
#excel-table .my-col::after{content:''!important;position:absolute!important;top:-1px!important;bottom:-1px!important;left:0!important;right:0!important;border:0!important;border-radius:0!important;pointer-events:none;z-index:3!important;background:none!important;box-shadow:inset var(--pr-mw) 0 0 var(--pr-my),inset calc(-1 * var(--pr-mw)) 0 0 var(--pr-my)!important}
#excel-table .my-col-top::after{top:calc(-1 * var(--pr-dh))!important;box-shadow:inset var(--pr-mw) 0 0 var(--pr-my),inset calc(-1 * var(--pr-mw)) 0 0 var(--pr-my),inset 0 var(--pr-mw) 0 var(--pr-my)!important}
#excel-table .my-col-bot::after{bottom:0!important;box-shadow:inset var(--pr-mw) 0 0 var(--pr-my),inset calc(-1 * var(--pr-mw)) 0 0 var(--pr-my),inset 0 calc(-1 * var(--pr-mw)) 0 var(--pr-my)!important}
</style></head><body><div class="pr-fit"><div class="pr-box"><div class="pr-title"><b>${esc(o.title)}</b><span>${esc(o.sub)}</span></div><div class="excel-wrap">${o.table}</div></div></div></body></html>`;
}
// 인쇄 미리보기(CG배정 인쇄 창과 같은 모양 .cpv-*): 왼쪽 종이(A4·A3) 한 장 미리보기 / 오른쪽 프린터·매수·방향·색 + [인쇄].
// 표를 글자 그대로(그림 아님) 한 장에 맞춰 찍어 선명. 높이가 넘치면 칸 높이를 먼저 줄여(최소 20px) 글자를 덜 줄임. 고른 설정은 이 PC 에 기억
async function printSchedule() {
  const tableEl = document.getElementById('excel-table');
  if (!tableEl || !tableEl.rows.length) { toast('근무표가 없습니다', ''); return; }
  document.getElementById('tbl-pv')?.remove();
  if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) {} }
  let pref = {}; try { pref = JSON.parse(localStorage.getItem('nd_tbl_print') || '{}') || {}; } catch (e) { pref = {}; }
  const titleEl = document.getElementById('table-title');
  const title = (titleEl?.querySelector('#table-title-text')?.textContent || '근무표').trim();
  const sub = (titleEl?.querySelector('span[style*="muted"]')?.textContent || '').trim();
  const { css, links } = _tblPrintStyles(tableEl);
  const tc = tableEl.cloneNode(true);
  tc.querySelectorAll('.today-row').forEach(r => r.classList.remove('today-row'));   // 종이엔 '오늘' 표시 빼기
  tc.querySelectorAll('.col-hl').forEach(r => r.classList.remove('col-hl'));
  tc.querySelectorAll('*').forEach(e => [...e.attributes].forEach(a => { if (/^on/i.test(a.name)) e.removeAttribute(a.name); }));   // 누르기 동작 빼기(인쇄 문서엔 스크립트 없음)
  // 묶음 경계 세로선·내 근무 강조·날짜 칸 옮기기는 build 마다 _tblPrintVariant 로(tc 는 글자색만 박아 둠)
  const base = { css, links, table: tc.outerHTML, title, sub };
  // 내 근무(11-30): 사람(기본 = 로그인한 나) · 외곽선 강조 · 날짜 칸(맨 왼쪽 / 그 사람 이름 바로 왼쪽)
  const people = [...tc.querySelectorAll('thead th.name-th')].map(th => ({ id: th.dataset.sid, name: th.textContent.trim() })).filter(p => p.id);
  const me = _tblMyId(), escH = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let W = 0, Wk = '';   // 표 폭 — 인쇄 문서 안에서 잼(_tblFitWidth). 날짜 칸이 둘이 되면 칸 수가 달라 다시 잼(Wk)
  const el = document.createElement('div'); el.id = 'tbl-pv'; el.className = 'cpv-pop';
  el.innerHTML = `<div class="cpv-card" role="dialog" aria-modal="true" aria-label="근무표 인쇄">
    <div class="tpv-stage"><div class="cpv-sheetwrap" id="tpv-wrap"><div class="cpv-pagelist" id="tpv-sheets"></div><iframe id="tpv-measure" class="cpv-hidden" title="인쇄용" sandbox="allow-same-origin" aria-hidden="true" tabindex="-1"></iframe></div>
      <div class="tpv-zoom" role="group" aria-label="미리보기 확대"><button type="button" data-z="-" aria-label="축소" title="축소">&minus;</button><button type="button" data-z="fit" class="tpv-zl" id="tpv-zl" title="한 장 맞춤">맞춤</button><button type="button" data-z="+" aria-label="확대" title="확대(Ctrl+휠·두 번 누르기)">+</button></div></div>
    <aside class="cpv-side">
      <div class="cpv-h"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg><b>근무표 인쇄</b><span id="tpv-size">A4 1장</span></div>
      <div class="cpv-fields">
        <label class="cpv-f"><span>프린터</span><select id="tpv-dev"><option value="">프린터 찾는 중…</option></select></label>
        <label class="cpv-f"><span>매수</span><input type="number" id="tpv-copies" min="1" max="50" value="${Math.min(Math.max(Number(pref.copies) || 1, 1), 50)}"></label>
        <div class="cpv-f"><span>용지</span><div class="cpv-seg" id="tpv-paper"><button type="button" data-v="A4">A4</button><button type="button" data-v="A3">A3</button></div></div>
        <div class="cpv-f"><span>방향</span><div class="cpv-seg" id="tpv-orient"><button type="button" data-v="l">가로</button><button type="button" data-v="p">세로</button></div></div>
        <div class="cpv-f"><span>색</span><div class="cpv-seg" id="tpv-color"><button type="button" data-v="c">컬러</button><button type="button" data-v="m">흑백</button></div></div>
        <div class="tpv-mybox">
        <p class="cpv-sec">내 근무 <small>고른 사람 열을 외곽선으로 강조해요. 날짜 칸은 미리보기에서 끌어 원하는 자리에 놓을 수도 있어요</small></p>
        <label class="cpv-f"><span>사람</span><select id="tpv-who"><option value="">없음</option>${people.map(p => `<option value="${escH(p.id)}">${escH(p.name)}${p.id === me ? ' (나)' : ''}</option>`).join('')}</select></label>
        <div class="cpv-f"><span>외곽선 강조</span><div class="cpv-seg" id="tpv-hl"><button type="button" data-v="1">켬</button><button type="button" data-v="0">끔</button></div></div>
        <div class="cpv-f tpv-myopt"><span>선 두께</span><div class="cpv-seg tpv-seg4" id="tpv-lw">${_TBL_MY_LW.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div></div>
        <div class="cpv-f tpv-myopt"><span>선 색 <small id="tpv-mono-note"></small></span><div class="tpv-sw" id="tpv-sw">${_TBL_MY_SW.map(([c, l]) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="${l}" title="${l}"></button>`).join('')}<label class="tpv-swc" title="직접 고르기"><input type="color" id="tpv-cc" aria-label="선 색 직접 고르기"></label></div></div>
        <div class="cpv-f"><span>날짜 칸 <small id="tpv-dnote"></small></span><div class="cpv-seg" id="tpv-date"><button type="button" data-v="left">맨 왼쪽</button><button type="button" data-v="me">이름 왼쪽</button></div></div>
        <div class="cpv-f" id="tpv-keep-f"><span>맨 왼쪽 날짜 칸 <small>날짜 칸을 옮겼을 때</small></span><div class="cpv-seg" id="tpv-keep"><button type="button" data-v="1">그대로 두기</button><button type="button" data-v="0">빼기</button></div></div>
        </div>
        <p class="cpv-note">표를 글자 그대로 고른 용지 한 장에 맞춰 찍어요(그림으로 저장해 찍는 것보다 선명해요). 고른 프린터·설정은 다음에도 그대로예요.</p>
      </div>
      <p class="cpv-st" id="tpv-st" role="status"></p>
      <div class="cpv-foot"><button type="button" class="cpv-cancel">취소</button><button type="button" class="cpv-go" disabled>인쇄</button></div>
    </aside></div>`;
  document.body.appendChild(el);
  const $ = s => el.querySelector(s), measure = $('#tpv-measure');
  const st = { land: pref.landscape !== false, color: pref.color !== false, a3: pref.paper === 'A3',
    who: me && people.some(p => p.id === me) ? me : '', hl: pref.myhl !== false,
    myc: /^#[0-9a-f]{6}$/i.test(pref.myc || '') ? pref.myc : _TBL_MY_INK, mw: _TBL_MY_LW.some(([v]) => v === pref.mw) ? pref.mw : 3,
    dateMode: ['me', 'custom'].includes(pref.datePos) ? pref.datePos : 'left', dateSid: pref.dateSid || '', dateKeep: pref.dateKeep === true };   // 날짜 칸: left 맨 왼쪽 / me 고른 사람 앞 / custom 끌어 놓은 사람 앞
  const paper = () => (st.a3 ? 'A3' : 'A4');
  const myc = () => (st.color ? st.myc : '#000');   // 흑백이면 외곽선도 검정(회색으로 흐려지지 않게)
  const dateAt = () => st.dateMode === 'me' ? st.who : st.dateMode === 'custom' && people.some(p => p.id === st.dateSid) ? st.dateSid : '';
  const variant = () => ({ ...base, table: _tblPrintVariant(tc, { who: st.who, hl: st.hl, dateAt: dateAt(), dateKeep: st.dateKeep }), myc: myc(), myw: st.mw });
  const myVars = h => h.replace(/:root\{--pr-my:[^}]*\}/, ':root{--pr-my:' + myc() + '}').replace(/:root\{--pr-mw:[^}]*\}/, ':root{--pr-mw:' + st.mw + 'px}');   // 선 색·두께는 칸 크기와 상관없어 다시 재지 않고 값만
  $('#tpv-who').value = st.who;
  let html = '', gen = 0, frame = null, sheet = null, inked = Promise.resolve();
  const close = () => { gen++; el.remove(); document.removeEventListener('keydown', onKey, true); removeEventListener('resize', scale); };
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomStep(1); } else if (e.key === '-') { e.preventDefault(); zoomStep(-1); } else if (e.key === '0') { e.preventDefault(); zoomAt(1); }
  };
  document.addEventListener('keydown', onKey, true);
  $('.cpv-cancel').onclick = close; el.addEventListener('click', e => { if (e.target === el) close(); });
  const dims = () => { const mm = 96 / 25.4, L = st.a3 ? 420 : 297, S = st.a3 ? 297 : 210, pw = (st.land ? L : S) * mm, ph = (st.land ? S : L) * mm, m = _TBL_PAGE_MM * mm; return { mm, pw, ph, m, aw: pw - 2 * m, ah: ph - 2 * m }; };
  // 미리보기 확대(11-30 사용자 '작아서 잘 안 보임, 확대하면서 볼 수 있게'): zoom = 한 장 맞춤의 몇 배(1~6). 자리 상자(#tpv-sheets)를 줄인 크기로 잡아
  // 스크롤이 실제 크기대로 되게, 종이(.cpv-sheet)는 transform 으로 줄임. Ctrl+휠(트랙패드 오므리기)·두 번 누르기·[− 맞춤 +]·끌어서 이동
  let zoom = 1, fitK = 1;
  const ZMAX = 6, ZSTEPS = [1, 1.5, 2, 3, 4, 6];
  function scale() {
    const host = $('#tpv-sheets'), wrap = $('#tpv-wrap'); if (!host || !sheet) return;
    const { pw, ph } = dims(); fitK = Math.min(1, (wrap.clientWidth - 48) / pw, (wrap.clientHeight - 56) / ph);
    const k = fitK * zoom;
    host.style.width = Math.round(pw * k) + 'px'; host.style.height = Math.round(ph * k) + 'px';
    sheet.style.transform = `scale(${k})`;
    wrap.classList.toggle('zoomed', zoom > 1.001);
    const zl = $('#tpv-zl'); if (zl) zl.textContent = zoom > 1.001 ? Math.round(k * 100) + '%' : '맞춤';
  }
  function zoomAt(nz, cx, cy) {   // cx·cy = 미리보기 칸 안 화면 자리(없으면 가운데) — 그 점이 그대로 있게
    const host = $('#tpv-sheets'), wrap = $('#tpv-wrap'); if (!host || !sheet) return;
    nz = Math.min(ZMAX, Math.max(1, nz)); if (Math.abs(nz - zoom) < 0.001) return;
    if (cx == null) { cx = wrap.clientWidth / 2; cy = wrap.clientHeight / 2; }
    const k0 = fitK * zoom, px = (wrap.scrollLeft + cx - host.offsetLeft) / k0, py = (wrap.scrollTop + cy - host.offsetTop) / k0;
    zoom = nz; scale();
    const k1 = fitK * zoom; wrap.scrollLeft = px * k1 + host.offsetLeft - cx; wrap.scrollTop = py * k1 + host.offsetTop - cy;
  }
  const zoomStep = d => { const i = d > 0 ? ZSTEPS.findIndex(z => z > zoom + 0.01) : ZSTEPS.length - 1 - [...ZSTEPS].reverse().findIndex(z => z < zoom - 0.01); zoomAt(ZSTEPS[i] ?? (d > 0 ? ZMAX : 1)); };
  // 숨은 칸에 그려 크기 재기(글꼴 다 들어온 뒤). 폭을 아직 모르면 여기서 찾음
  const measureBox = (h, aw) => new Promise(res => {
    measure.onload = async () => {
      const d = measure.contentDocument; try { if (d.fonts && d.fonts.ready) await Promise.race([d.fonts.ready, new Promise(r => setTimeout(r, 3000))]); } catch (e) {}
      const b = d.querySelector('.pr-box'), t = d.getElementById('excel-table');
      if (!W && t) W = _tblFitWidth(t, 700);
      // 화면 배율(125% 등)에선 1px 선이 0.8px 로 재짐 → 종이엔 1px 그대로라 표가 그만큼 길어져 아래 테두리가 잘렸음(11-25). 줄마다 모자란 만큼 더함
      let fix = 0;
      if (t) {
        const cw = d.defaultView, ex = v => { const n = parseFloat(v) || 0; return n > 0 ? Math.ceil(n - 0.01) - n : 0; };
        for (const tr of t.rows) { let mx = 0; for (const c of tr.cells) { const s = cw.getComputedStyle(c); mx = Math.max(mx, ex(s.borderTopWidth) + ex(s.borderBottomWidth)); } fix += mx; }
        const wr = t.closest('.excel-wrap'); if (wr) { const s = cw.getComputedStyle(wr); fix += ex(s.borderTopWidth) + ex(s.borderBottomWidth); }
      }
      const dr = t && t.querySelector('thead tr.dept-row');   // 부서 머리 줄 높이 — 외곽선을 이름 칸에서 맨 위 부서 줄까지 올림(11-30 사용자)
      res({ h: b ? Math.ceil(b.offsetHeight + fix) : 0, n: d.querySelectorAll('#excel-table tbody tr').length, dh: dr ? dr.getBoundingClientRect().height : 0 });
    };
    measure.style.width = aw + 'px'; measure.style.height = '400px'; measure.srcdoc = h;
  });
  const paint = () => {
    $('#tpv-orient').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'l') === st.land)));
    $('#tpv-color').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'c') === st.color)));
    $('#tpv-paper').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === paper())));
    $('#tpv-hl').querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String((b.dataset.v === '1') === st.hl)); b.disabled = !st.who; });
    el.querySelectorAll('.tpv-myopt').forEach(x => x.classList.toggle('off', !st.who || !st.hl));
    $('#tpv-lw').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === st.mw)));
    const preset = _TBL_MY_SW.some(([c]) => c.toLowerCase() === st.myc.toLowerCase());
    $('#tpv-sw').querySelectorAll('button[data-c]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c.toLowerCase() === st.myc.toLowerCase())));
    const cc = $('#tpv-cc'); cc.value = st.myc; cc.parentElement.classList.toggle('on', !preset); cc.parentElement.style.setProperty('--c', st.myc);
    $('#tpv-mono-note').textContent = st.color ? '' : '· 흑백 인쇄는 검정';
    const da = dateAt(), dn = da && st.dateMode === 'custom' ? (people.find(p => p.id === da) || {}).name : '';
    const dsel = dn ? '' : (st.dateMode === 'me' && st.who) ? 'me' : 'left';
    $('#tpv-date').querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.v === dsel)); b.disabled = b.dataset.v === 'me' && !st.who; });
    $('#tpv-dnote').textContent = dn ? '· ' + dn + ' 앞(끌어 놓음)' : '';
    $('#tpv-keep').querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String((b.dataset.v === '1') === st.dateKeep)); b.disabled = !da; });
    $('#tpv-keep-f').classList.toggle('off', !da);
    $('#tpv-size').textContent = paper() + ' 1장';
    $('#tpv-st').textContent = st.a3 && !a3ok ? 'A3로 바로 인쇄는 근무표 앱 1.5.3부터 돼요. 앱을 업데이트해 주세요.' : '';
    if (frame) { frame.classList.toggle('mono', !st.color); try { const r = frame.contentDocument.documentElement.style; r.setProperty('--pr-my', myc()); r.setProperty('--pr-mw', st.mw + 'px'); } catch (e) {} }
  };
  const build = async () => {
    const my = ++gen, go = $('.cpv-go'); go.disabled = true;
    await inked; if (my !== gen) return;
    const wk = st.dateKeep && dateAt() ? '2' : '1'; if (wk !== Wk) { W = 0; Wk = wk; }
    const { pw, ph, m, aw, ah } = dims(), vb = variant();
    let rh = 0, r = await measureBox(_tblPrintHtml({ ...vb, W, K: 1, rh: 0, land: st.land, paper: paper() }), aw);
    if (my !== gen) return;
    const kw = aw / (W + 6);
    if (r.h * kw > ah && r.n) {   // 높이가 넘치면 칸 높이(28px)부터 줄임
      rh = Math.max(20, Math.floor(28 - (r.h - ah / kw) / r.n));
      r = await measureBox(_tblPrintHtml({ ...vb, W, K: 1, rh, land: st.land, paper: paper() }), aw); if (my !== gen) return;
    }
    const K = Math.floor(Math.min(kw, ah / Math.max(1, r.h + 4)) * 0.985 * 1000) / 1000;
    html = _tblPrintHtml({ ...vb, W, K, H: r.h, rh, dh: r.dh, land: st.land, paper: paper() });
    const host = $('#tpv-sheets'); host.innerHTML = '';
    sheet = document.createElement('div'); sheet.className = 'cpv-sheet'; sheet.style.width = pw + 'px'; sheet.style.height = ph + 'px';
    frame = document.createElement('iframe'); frame.setAttribute('sandbox', 'allow-same-origin allow-modals'); frame.title = '인쇄 미리보기';
    Object.assign(frame.style, { width: aw + 'px', height: ah + 'px', margin: m + 'px', pointerEvents: 'none' });   // 누르기·휠은 미리보기 칸이 받음(확대·이동)
    sheet.appendChild(frame); host.appendChild(sheet); frame.srcdoc = html;
    paint(); scale(); go.disabled = false;
  };
  ['#tpv-paper', '#tpv-orient', '#tpv-color'].forEach(id => $(id).addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    if (id === '#tpv-paper') { const v = b.dataset.v === 'A3'; if (v === st.a3) return; st.a3 = v; paint(); build(); }
    else if (id === '#tpv-orient') { const v = b.dataset.v === 'l'; if (v === st.land) return; st.land = v; build(); }
    else { st.color = b.dataset.v === 'c'; paint(); }
  }));
  // 내 근무: 강조는 칸 크기가 안 바뀌지만 다시 그림(같은 길), 날짜 칸 옮기기는 열 순서가 바뀜
  $('#tpv-who').addEventListener('change', e => { st.who = e.target.value; paint(); build(); });
  $('#tpv-hl').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; const v = b.dataset.v === '1'; if (v === st.hl) return; st.hl = v; paint(); build(); });
  $('#tpv-keep').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; const v = b.dataset.v === '1'; if (v === st.dateKeep) return; st.dateKeep = v; paint(); build(); });
  $('#tpv-date').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b || b.disabled) return; const prev = dateAt(); st.dateMode = b.dataset.v; paint(); if (dateAt() !== prev) build(); });
  $('#tpv-lw').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; st.mw = Number(b.dataset.v); paint(); });   // 두께·색은 다시 재지 않음(외곽선은 칸 크기와 상관없음)
  $('#tpv-sw').addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (!b) return; st.myc = b.dataset.c; paint(); });
  $('#tpv-cc').addEventListener('input', e => { st.myc = e.target.value; paint(); });
  addEventListener('resize', scale);
  { // 확대 손잡이: 버튼·Ctrl+휠·두 번 누르기·끌어서 이동
    const wrap = $('#tpv-wrap'), rel = e => { const r = wrap.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    $('.tpv-zoom').addEventListener('click', e => { const b = e.target.closest('button[data-z]'); if (!b) return; const z = b.dataset.z; if (z === 'fit') zoomAt(1); else zoomStep(z === '+' ? 1 : -1); });
    wrap.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); const [x, y] = rel(e); zoomAt(zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025)), x, y); }, { passive: false });
    wrap.addEventListener('dblclick', e => { if (!e.target.closest('#tpv-sheets')) return; const [x, y] = rel(e); zoomAt(zoom > 1.01 ? 1 : 2.5, x, y); });
    // 날짜 칸 끌어 옮기기(11-30 사용자 '날짜 칸을 드래그해서 직접 옮길 수 있게'): 미리보기 안 날짜·요일 칸을 잡아 사람 칸 사이에 놓으면 그 사람 앞으로.
    // 미리보기 iframe 은 누르기를 안 받아(pointer-events none) 이 칸이 받고, iframe 안 칸 자리를 화면 자리로 바꿔(줄인 배율) 맞춤
    const geo = () => { try {
      const d = frame && frame.contentDocument, tb = d && d.getElementById('excel-table'); if (!tb || !tb.tHead) return null;
      const fr = frame.getBoundingClientRect(), s = fr.width / (frame.offsetWidth || 1), m = r => ({ l: fr.left + r.left * s, r: fr.left + r.right * s, t: fr.top + r.top * s, b: fr.top + r.bottom * s });
      const B = [...tb.tHead.querySelectorAll('th.date-th')].map(dt => { const a = m(dt.getBoundingClientRect()), w = dt.nextElementSibling, b = w ? m(w.getBoundingClientRect()) : a; return { l: Math.min(a.l, b.l), r: Math.max(a.r, b.r), copy: dt.classList.contains('pr-date2') }; });
      if (!B.length) return null;
      const T = m(tb.getBoundingClientRect()), D = B.find(x => x.copy) || B[0];   // 옮겨지는 날짜 칸(둘이면 복사본)
      const cands = [{ sid: '', x: T.l }];   // 맨 왼쪽
      tb.tHead.querySelectorAll('th.name-th').forEach(th => { const r = m(th.getBoundingClientRect()); cands.push({ sid: th.dataset.sid, x: Math.abs(r.l - D.r) < 2 ? D.l : r.l }); });
      return { T, D, B, cands };
    } catch (er) { return null; } };
    const onDate = (g, e) => g && e.clientY >= g.T.t && e.clientY <= g.T.b && g.B.some(x => e.clientX >= x.l && e.clientX <= x.r);
    let drag = null, ins = null, ghost = null;
    const nearest = (g, x) => g.cands.reduce((a, c) => (Math.abs(c.x - x) < Math.abs(a.x - x) ? c : a), g.cands[0]);
    wrap.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.target.closest('#tpv-sheets')) return;
      const g = geo();
      if (onDate(g, e)) { drag = { mode: 'date', x0: e.clientX, id: e.pointerId, moved: false, pick: null }; }
      else if (zoom > 1.001) { drag = { mode: 'pan', x: e.clientX, y: e.clientY, l: wrap.scrollLeft, t: wrap.scrollTop, id: e.pointerId }; wrap.classList.add('dragging'); }
      else return;
      e.preventDefault(); try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
    });
    wrap.addEventListener('pointermove', e => {
      if (!drag) { wrap.classList.toggle('on-date', onDate(geo(), e)); return; }
      if (e.pointerId !== drag.id) return;
      if (drag.mode === 'pan') { wrap.scrollLeft = drag.l - (e.clientX - drag.x); wrap.scrollTop = drag.t - (e.clientY - drag.y); return; }
      if (!drag.moved && Math.abs(e.clientX - drag.x0) < 4) return;
      drag.moved = true;
      const wr = wrap.getBoundingClientRect();   // 가장자리에 가면 옆으로 밀어 줌(확대했을 때)
      if (e.clientX < wr.left + 40) wrap.scrollLeft -= 14; else if (e.clientX > wr.right - 40) wrap.scrollLeft += 14;
      const g = geo(); if (!g) return;
      const c = nearest(g, e.clientX); drag.pick = c;
      if (!ins) { ins = document.createElement('div'); ins.className = 'tpv-ins'; wrap.appendChild(ins); }
      Object.assign(ins.style, { left: (c.x - wr.left + wrap.scrollLeft) + 'px', top: (g.T.t - wr.top + wrap.scrollTop) + 'px', height: (g.T.b - g.T.t) + 'px' });
      if (!ghost) { ghost = document.createElement('div'); ghost.className = 'tpv-ghost'; ghost.textContent = '날짜'; el.appendChild(ghost); }
      Object.assign(ghost.style, { left: e.clientX + 'px', top: e.clientY + 'px' });
    });
    const end = e => {
      const d = drag; drag = null; wrap.classList.remove('dragging'); ins && ins.remove(); ghost && ghost.remove(); ins = ghost = null;
      if (!d || d.mode !== 'date' || !d.moved || !d.pick || (e && e.type === 'pointercancel')) return;
      const prev = dateAt(), sid = d.pick.sid;
      if (!sid) st.dateMode = 'left'; else if (sid === st.who) st.dateMode = 'me'; else { st.dateMode = 'custom'; st.dateSid = sid; }
      paint(); if (dateAt() !== prev) build();
    };
    wrap.addEventListener('pointerup', end); wrap.addEventListener('pointercancel', end);
  }
  // 글자색·굵기 한 번(인쇄 문서에서 밝은 화면 색을 재서 복제본에 박음 → base.table 바꾼 뒤 폭·배율 재기)
  const ink = () => new Promise(res => {
    measure.onload = async () => {
      const d = measure.contentDocument; try { if (d.fonts && d.fonts.ready) await Promise.race([d.fonts.ready, new Promise(r => setTimeout(r, 3000))]); } catch (e) {}
      try { const src = [...d.querySelectorAll('#excel-table thead *, #excel-table tbody *')], dst = [...tc.querySelectorAll('thead *, tbody *')];
        if (src.length === dst.length) { _tblPrintInk(measure.contentWindow, src, dst); base.table = tc.outerHTML; } } catch (e) {}
      res();
    };
    measure.style.width = '1200px'; measure.style.height = '400px'; measure.srcdoc = _tblPrintHtml({ ...base, W: 0, K: 1, rh: 0, land: true });
  });
  // 프린터 목록(PC 앱). 앱이 아니면 [인쇄] = 이 브라우저의 인쇄 창
  const sel = $('#tpv-dev'), canApp = !!(window.ndApp && window.ndApp.printers && window.ndApp.printHtml);
  // A3 바로 인쇄 = 앱 1.5.3~(용지 번호까지 프린터에 넘김 — 1.5.1·1.5.2 는 크기만 넘겨 회사 프린터가 A4로 찍었음). 그 전 앱은 막고 안내
  let a3ok = !canApp;
  inked = ink(); paint(); build();
  if (canApp && window.ndApp.version) { const v = String(await window.ndApp.version().catch(() => '') || '').split('.').map(Number); a3ok = (v[0] || 0) * 1e6 + (v[1] || 0) * 1e3 + (v[2] || 0) >= 1005003; if (!el.isConnected) return; paint(); }
  if (canApp) {
    const ps = await window.ndApp.printers().catch(() => []) || [];
    const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    sel.innerHTML = ps.length ? ps.map(p => `<option value="${esc(p.name)}">${esc(p.displayName)}${p.isDefault ? ' (기본)' : ''}</option>`).join('') : '<option value="">기본 프린터</option>';
    sel.value = pref.device && ps.some(p => p.name === pref.device) ? pref.device : ((ps.find(p => p.isDefault) || ps[0] || {}).name || '');
  } else sel.innerHTML = '<option value="">이 PC 기본 프린터</option>';
  $('.cpv-go').onclick = async () => {
    if (!html) return;
    if (st.a3 && !a3ok) { paint(); return; }
    const o = { deviceName: sel.value, copies: Math.min(Math.max(Number($('#tpv-copies').value) || 1, 1), 50), landscape: st.land, color: st.color, duplex: false, pageSize: paper() };
    try { localStorage.setItem('nd_tbl_print', JSON.stringify({ device: o.deviceName, copies: o.copies, landscape: o.landscape, color: o.color, paper: o.pageSize, myhl: st.hl, myc: st.myc, mw: st.mw, datePos: st.dateMode, dateSid: st.dateSid, dateKeep: st.dateKeep })); } catch (e) {}
    if (!canApp) { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { toast('인쇄하지 못했어요.', 'error'); } return; }
    $('#tpv-st').textContent = '';
    const out = myVars(html);   // 미리보기 뒤 색·선 색·두께만 바꿨으면 그 값으로
    const r = await ndPrintSend(el, () => window.ndApp.printHtml(Object.assign({ html: out }, o)));   // 진행 막대(js/cg-assign.js)
    if (r && r.ok) { if (el.isConnected) { close(); toast('인쇄를 보냈어요.', 'success'); } }   // 보내는 중에 닫았으면 조용히(인쇄는 계속)
    else if (!el.isConnected) toast('인쇄하지 못했어요' + (r && r.error ? ': ' + r.error : '.'), 'error');
    else $('#tpv-st').textContent = (r && r.error) || '인쇄하지 못했어요.';
  };
}
function startEditTableTitle() {
  if (!isAdmin) return;   // 제목 고정은 모든 사람 화면·이미지 저장에 반영되므로 관리자만
  const span = document.getElementById('table-title-text');
  if (!span) return;
  const cur = span.textContent;
  const auto = span.dataset.auto || '';   // renderTable이 넣은 이번 기간 자동 제목
  const input = document.createElement('input');
  input.value = cur;
  input.style.cssText = 'font-size:inherit;font-weight:inherit;font-family:inherit;border:none;border-bottom:2px solid #6366f1;outline:none;background:transparent;width:220px;';
  span.replaceWith(input);
  input.focus();
  input.select();
  let fin = false;
  const done = () => {
    if (fin) return; fin = true;
    const val = input.value.trim();
    if (!data.settings) data.settings = {};
    const next = (!val || val === auto) ? null : val;   // 비우거나 자동 제목과 같으면 자동 제목(달마다 바뀜)으로
    if ((data.settings.scheduleTitle || null) !== next) { data.settings.scheduleTitle = next; saveData(data); }   // 안 바꿨으면 저장 안 함
    renderTable();
  };
  input.addEventListener('blur', done);
  input.addEventListener('keydown', e => { if(e.key==='Enter') input.blur(); if(e.key==='Escape'){ input.value=cur; input.blur(); } });
}
function renderTable() {
  const now = new Date();
  const todayStr = toDateStr(now.getFullYear(), now.getMonth()+1, now.getDate());
  { const _dpb=document.getElementById('tbl-del-pub'); if(_dpb) _dpb.style.display = isAdmin ? 'inline-block' : 'none'; }
  { const _sdb=document.getElementById('tbl-sd-btn'); if(_sdb) _sdb.style.display = isAdmin ? 'inline-block' : 'none'; }   // 특수 근무 띄워 두기(11-29)
  if (typeof _tcBadge === 'function' && typeof setTimeout === 'function') setTimeout(_tcBadge, 0);   // 근무 변경 알림 버튼(다 그린 뒤 칸 글자로 셈)

  // 배포된 근무표가 없을 경우 안내
  if (!Object.keys(data.schedule||{}).length) {
    document.getElementById('excel-thead').innerHTML='';
    document.getElementById('excel-tbody').innerHTML=`<tr><td colspan="30" style="text-align:center;padding:60px 20px;color:var(--muted);font-size:14px;">📋 배포된 근무표가 없습니다.<br><span style="font-size:12px;margin-top:6px;display:block;">근무표 작성소에서 근무를 생성하고 🚀 배포 버튼을 눌러주세요.</span></td></tr>`;
    return;
  }

  // 기간 = 배포한 기간 하나(tablePeriods). 처음엔 오늘이 든 기간, 저장해 둔 기간이 배포 기간과 다르면 그 날짜가 든 배포 기간으로
  const _P=tablePeriods(), _pi=_P.length?_tblPeriodIdx(_P):-1, _per=_pi>=0?_P[_pi]:null;
  if (_per && (_per.s!==tableRangeStart || _per.e!==tableRangeEnd)) { tableRangeStart=_per.s; tableRangeEnd=_per.e; _saveTableRange(); }
  if (!tableRangeStart || !tableRangeEnd) {   // 배포 기록이 없을 때만(옛 데이터) 이번 달
    const y=now.getFullYear(), m=now.getMonth()+1;
    tableRangeStart=toDateStr(y,m,1);
    tableRangeEnd=toDateStr(y,m,new Date(y,m,0).getDate());
  }
  document.querySelectorAll('.excel-legend [data-desknm]').forEach(el => { el.textContent = deskName(el.dataset.desknm, tableRangeStart); });   // 범례도 그 기간 이름(12-21)
  { const lb=document.getElementById('tbl-period');
    if (lb) lb.innerHTML = _per ? `${_tblPeriodLabel(_per)}${_per.s<=todayStr&&todayStr<=_per.e?'<span class="tbl-now">지금</span>':''}` : '';
    const pv=document.getElementById('tbl-prev'), nx=document.getElementById('tbl-next');
    if (pv) pv.disabled = _pi<=0; if (nx) nx.disabled = _pi<0 || _pi>=_P.length-1; }

  // 날짜 배열 생성
  const dates=[];
  const cur=new Date(tableRangeStart+'T00:00:00');
  const endDate=new Date(tableRangeEnd+'T00:00:00');
  while(cur<=endDate){ dates.push(new Date(cur)); cur.setDate(cur.getDate()+1); }

  // 제목
  const sd=new Date(tableRangeStart+'T00:00:00'), ed=new Date(tableRangeEnd+'T00:00:00');
  const isSameMonth=sd.getFullYear()===ed.getFullYear()&&sd.getMonth()===ed.getMonth();
  // 범위 내 월별 날수 계산 → 가장 많은 달
  const _monthDays={};
  dates.forEach(d=>{ const k=`${d.getFullYear()}-${d.getMonth()}`; _monthDays[k]=(_monthDays[k]||0)+1; });
  const _topMonthKey=Object.entries(_monthDays).sort((a,b)=>b[1]-a[1])[0]?.[0]||`${sd.getFullYear()}-${sd.getMonth()}`;
  const [_tmY,_tmM]=_topMonthKey.split('-').map(Number);
  const _autoTitle = `${_tmY}년 ${_tmM+1}월 근무표`;
  const _savedTitle = data.settings?.scheduleTitle || null;
  const _titleMain = _savedTitle || _autoTitle;
  const _lastDeploy = (_per && _per.at) || data.deployLog?.[0]?.at || null;   // 이 기간을 마지막으로 배포한 날
  const _deploySpan = _lastDeploy ? ` <span style="font-size:11px;font-weight:400;color:var(--muted);margin-left:8px;">v.${_lastDeploy.split(' ').slice(0,3).join(' ')} 배포</span>` : '';
  document.getElementById('table-title').innerHTML =
    `<span id="table-title-text" data-auto="${_autoTitle}" ondblclick="startEditTableTitle()"${isAdmin?' title="더블클릭하여 제목 수정" style="cursor:pointer;"':''}>${_titleMain}</span>${_deploySpan}`;


  // 직원 먼저, 프리랜서 나중 (드래그 순서 내에서 stable sort)
  function empFirst(arr){ return [...arr].sort((a,b)=>(a.employmentType==='freelancer'?1:0)-(b.employmentType==='freelancer'?1:0)); }
  const _gs = dept => empFirst(getStaff(dept, tableRangeStart).filter(s=>_freelancerActiveInRange(s,dates)));
  const vwStaff=deskFirst(_gs('VW'),tableRangeStart), cgStaff=_gs('CG');   // 주데스크 = 맨 앞(12-24)
  const projectStaff=_gs('PROJECT'), sportsStaff=_gs('SPORTS');
  const xrStaff=_gs('XR');
  const jogeunStaff=_gs('조근');
  // VW 컬럼 그룹 | 조근 컬럼 그룹 | CG+ 컬럼 그룹 분리
  const vwCols=vwStaff.map(s=>({...s,_dept:'vw'}));
  const jogeunCols=jogeunStaff.map(s=>({...s,_dept:'jogeun'}));
  const cgCols=[
    ...cgXrCols(cgStaff,xrStaff,tableRangeStart),   // XR은 CG 원래 자리에(이름만 XR 색, 11-04)
    ...projectStaff.map(s=>({...s,_dept:'project'})),
    ...sportsStaff.map(s=>({...s,_dept:'sports'}))
  ];
  const allCols=[...vwCols,...jogeunCols,...cgCols];

  // 범위 내 평일 수 (공휴일 제외)
  let weekdaysInMonth=0;
  dates.forEach(dt=>{
    const dw=dt.getDay();
    const ds=toDateStr(dt.getFullYear(),dt.getMonth()+1,dt.getDate());
    const isHoli=!!(data.holidays&&data.holidays[ds]);
    if(isWeekdayForm(ds)) weekdaysInMonth++;   // 평일 틀인 날(평일 편성 공휴일 포함)
  });

  // Work count per staff
  const workCount={};
  allCols.forEach(s=>{workCount[s.id]=0;});

  // colgroup — 날짜(36) 요일(26) [VW staff] 조근(56) VW합(32) [CG+] CG합(32) 당일(40)
  let cg='';
  cg+='<col style="width:46px">';
  cg+='<col style="width:36px">';
  vwCols.forEach(()=>{ cg+='<col>'; });
  jogeunCols.forEach(()=>{ cg+='<col>'; });
  cg+='<col style="width:32px">';
  cgCols.forEach(()=>{ cg+='<col>'; });
  cg+='<col style="width:32px">';
  cg+='<col style="width:40px">';
  cg+='<col id="excel-bigo-col">';   // 비고: 내용맞춤 동적폭
  document.getElementById('excel-colgroup').innerHTML=cg;

  // thead row 1 — dept groups
  let thead='<tr class="dept-row">';
  thead+=`<th class="date-th" rowspan="2">날짜</th>`;
  thead+=`<th class="dow-th" rowspan="2">요일</th>`;
  if(vwCols.length) thead+=`<th class="dept-group vw" colspan="${vwCols.length}">VW (${vwCols.length}명)</th>`;
  if(jogeunCols.length) thead+=`<th class="dept-group" colspan="${jogeunCols.length}" style="background:var(--th-jogeun-bg);color:var(--th-jogeun-fg);border-color:var(--th-jogeun-bd);">조근 (${jogeunCols.length}명)</th>`;
  thead+=`<th rowspan="2" class="sum-col" style="font-size:10px;">VW</th>`;
  const cgxrN=cgStaff.length+xrStaff.length;
  if(cgxrN) thead+=`<th class="dept-group cg" colspan="${cgxrN}">CG (${cgxrN}명)</th>`;
  if(projectStaff.length) thead+=`<th class="dept-group project" colspan="${projectStaff.length}">PROJECT</th>`;
  if(sportsStaff.length) thead+=`<th class="dept-group sports" colspan="${sportsStaff.length}">SPORTS</th>`;
  thead+=`<th rowspan="2" class="sum-col" style="font-size:10px;background:var(--th-cgsum-bg);color:var(--th-cgsum-fg);">CG</th>`;
  thead+=`<th rowspan="2" class="sum-col" style="font-size:10px;background:var(--th-daysum-bg);color:var(--th-daysum-fg);">당일</th>`;
  thead+=`<th rowspan="2" style="font-size:10px;font-weight:800;background:var(--th-remark-bg);color:var(--th-remark-fg);padding:4px 6px;white-space:nowrap;">비고</th>`;
  thead+='</tr>';
  // thead row 2 — names (조근/VW합/CG합/당일 은 rowspan=2이므로 생략)
  thead+='<tr>';
  const deptColors={vw:'var(--vw-light)',cg:'var(--cg-light)',project:'var(--project-light)',sports:'var(--sports-light)',xr:'var(--project-light)'};   // XR 이름 = PROJECT 이름 색(11-09 사용자)
  let nameFoot='';   // 표 맨 아래 이름 줄(머리줄 이름과 같은 색) — 열 순서는 합계 줄과 같음
  vwCols.forEach(s=>{
    thead+=`<th class="name-th" data-sid="${s.id}" style="cursor:pointer;color:${deptColors.vw};">${s.name}</th>`;
    nameFoot+=`<td style="color:${deptColors.vw};">${s.name}</td>`;
  });
  jogeunCols.forEach(s=>{
    thead+=`<th class="name-th" data-sid="${s.id}" style="cursor:pointer;background:var(--th-jogeun-bg);color:var(--th-jogeun-fg);">${s.name}</th>`;
    nameFoot+=`<td style="background:var(--th-jogeun-bg);color:var(--th-jogeun-fg);">${s.name}</td>`;
  });
  nameFoot+='<td></td>';   // VW합
  cgCols.forEach((s,_ci)=>{
    const bg=s._dept==='xr'?'background:var(--th-xr-namebg);':'';
    const _gc=s._dept==='project'?'#686dc8':s._dept==='sports'?'#8a6ecf':null;
    let _gb='';
    if(_gc){if(_ci===0||cgCols[_ci-1]._dept!==s._dept)_gb+=`border-left:1px solid ${_gc}55;`;if(_ci===cgCols.length-1||cgCols[_ci+1]._dept!==s._dept)_gb+=`border-right:1px solid ${_gc}55;`;}
    thead+=`<th class="name-th" data-sid="${s.id}" style="cursor:pointer;${bg}color:${deptColors[s._dept]||'var(--text)'};${_gb}">${s.name}</th>`;
    nameFoot+=`<td style="${bg}color:${deptColors[s._dept]||'var(--text)'};${_gb}">${s.name}</td>`;
  });
  thead+='</tr>';
  document.getElementById('excel-thead').innerHTML=thead;

  // tbody
  let tbody='';
  for(const date of dates){
    const dow=date.getDay();
    const dateStr=toDateStr(date.getFullYear(),date.getMonth()+1,date.getDate());
    const isToday=dateStr===todayStr;
    const isWeekend=dow===0||dow===6;
    const isHoliday=!!(data.holidays&&data.holidays[dateStr]);
    const holidayName=isHoliday?data.holidays[dateStr]:'';
    const entry=data.schedule[dateStr];
    const dowClass=dow===0?'sun':dow===6?'sat':'';
    const danjikExitId=getDanjikExitStaff(dateStr);
    const danjikOffId=getDanjikOffStaff(dateStr);
    const danjikId=entry?.danjik||null;
    const danjik2Id=entry?.danjik2||null, _dj2Exit=getDanjik2After(dateStr,1), _dj2Off=getDanjik2After(dateStr,2);   // 당직2 = 당직 배우는 사람(11-29) — 다음 날 퇴근·비번도 같이
    const ilgeunId=entry?.ilgeun||null;

    // VW / CG daily counts (당직·퇴근·SPORTS·조근 제외)
    const _cgExclude=new Set([entry?.danjik,danjik2Id,danjikExitId,_dj2Exit].filter(Boolean));
    const jogeunIds=new Set(jogeunCols.map(s=>s.id));
    const jogeunSubReverse={};Object.entries(entry?.jogeunSubs||{}).forEach(([jId,sId])=>{jogeunSubReverse[sId]=jId;});
    const _ilgeunDept=(entry?.ilgeun?(deptOn(staffById(entry.ilgeun),dateStr)||'').toUpperCase():'');
    const _ilgeunIsVW=_ilgeunDept==='VW';
    // vw.workers에 있는 사람 → VW총계, cg/xr/project에 있는 사람 → CG총계 (중복 방지)
    const _cgWorkersSet=new Set(entry?.cg?.workers||[]);
    const _leaveSet=new Set((data.newLeaves?.[dateStr])||[]);
    const _specialExclude=new Set([entry?.satMorning,entry?.morningDesk].filter(Boolean));
    const _excl=id=>{const _p=staffById(id);return _isVw2(entry,id)||_cgExclude.has(id)||jogeunIds.has(id)||_specialExclude.has(id)||_leaveSet.has(id)||(_p&&!isContractActive(_p,dateStr));};
    const _vwSet=new Set((entry?.vw?.workers||[]).filter(id=>!_excl(id)&&!(_cgWorkersSet.has(id)&&(deptOn(staffById(id),dateStr)||'').toLowerCase()==='vw')));
    const _8jinIds=[entry?.weekend8jin,entry?.weekday8jin,entry?.weekend8jin2,entry?.weekday8jin2].filter(id=>id&&!_specialExclude.has(id)&&!_leaveSet.has(id));
    const _8jinVwAdd=_8jinIds.filter(id=>!_vwSet.has(id)&&!_cgWorkersSet.has(id)&&(deptOn(staffById(id),dateStr)||'').toLowerCase()==='vw').length;
    const _pjOff=id=>(isWeekend||isHoliday)&&(deptOn(staffById(id),dateStr)||'').toLowerCase()==='project'&&!(entry?.project||[]).includes(id);   // 토·일·공휴일 PJ 의 8진·뉴.오도 CG 인원(11-28, PJ 명단에 있으면 _pjAdd 가 셈)
    const _8jinCgAdd=_8jinIds.filter(id=>{if(_vwSet.has(id)||_cgWorkersSet.has(id))return false;const d=(deptOn(staffById(id),dateStr)||'').toLowerCase();return d==='cg'||d==='xr'||_pjOff(id);}).length;
    // 뉴.오/뉴.오2도 부서별로 일일 총계에 포함 (CG부서→CG총계, VW부서→VW총계). 이미 workers에 있으면 중복 제외
    const _newsOhIds=[entry?.newsOh,entry?.newsOh2].filter(id=>id&&!_specialExclude.has(id)&&!_leaveSet.has(id));
    const _newsOhVwAdd=_newsOhIds.filter(id=>!_vwSet.has(id)&&!_cgWorkersSet.has(id)&&(deptOn(staffById(id),dateStr)||'').toLowerCase()==='vw').length;
    const _newsOhCgAdd=_newsOhIds.filter(id=>{if(_vwSet.has(id)||_cgWorkersSet.has(id))return false;const d=(deptOn(staffById(id),dateStr)||'').toLowerCase();return d==='cg'||d==='xr'||_pjOff(id);}).length;
    const _ilgeunOk=entry?.ilgeun&&!_leaveSet.has(entry.ilgeun)&&!_specialExclude.has(entry?.ilgeun)&&!_ilHolOut(dateStr);   // 평일 틀 공휴일 일근 규칙(js/core.js _ilHolOut — 4곳 공통)
    // 토·일·공휴일에 PJ가 근무 칸에 있으면(정근으로 일반 근무) CG 인원 — 엑셀 합계 수식이 그날만 PJ 열까지 정근을 셈(10/5·10/9·10/17). 평일 PJ는 프로젝트 근무라 인원 밖
    const _pjAdd=(isWeekend||isHoliday)?(entry?.project||[]).filter(id=>!_excl(id)&&!_vwSet.has(id)&&!_cgWorkersSet.has(id)).length:0;
    const vwCnt=_vwSet.size+(_ilgeunIsVW&&!_cgWorkersSet.has(entry?.ilgeun)&&_ilgeunOk?1:0)+_8jinVwAdd+_newsOhVwAdd;
    const cgCnt=(entry?.cg?.workers||[]).filter(id=>!_excl(id)&&!_vwSet.has(id)).length+(entry?.xr||[]).filter(id=>!_excl(id)).length+(!_ilgeunIsVW&&_ilgeunOk&&!_vwSet.has(entry.ilgeun)?1:0)+_8jinCgAdd+_newsOhCgAdd+_pjAdd;
    const dailyCnt=vwCnt+cgCnt;
    if(isToday) window._todayCounts={vw:vwCnt,cg:cgCnt};

    tbody+=`<tr class="${isWeekend?'weekend':''} ${isHoliday?'holiday':''} ${isToday?'today-row':''}">`;
    const dd=date.getDate(), dm=date.getMonth()+1;
    const dateLabel=isSameMonth?`${dd}`:`<span style="font-size:9px;color:var(--muted);">${dm}/</span>${dd}`;
    const shortHoli=holidayName.length>4?holidayName.slice(0,4)+'…':holidayName;
    tbody+=`<td class="date-td" onclick="showDayModal('${dateStr}')" style="cursor:pointer;" title="${holidayName}">${dateLabel}${isHoliday?`<br><span style="font-size:8px;color:#a8657f;white-space:nowrap;">${shortHoli}</span>`:''}</td>`;
    tbody+=`<td class="dow-td ${dowClass}">${DOW_KR[dow]}</td>`;

    // VW staff cells
    vwCols.forEach(s=>{
      let bg='',color='',fw='500',text='',extraStyle='';
      const imported=_dj2Blank(_importCellDisplay(entry,s.id,data.newLeaves?.[dateStr]),s.id,_dj2Exit,_dj2Off);
      if(imported){
        if(imported.count)workCount[s.id]++;
        const style=`background:${imported.bg};color:${imported.color};font-weight:${imported.fw};`;
        tbody+=`<td data-sid="${s.id}" ${isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)"`:""} style="${style}">${_importCellHTML(imported.text)||'<span class="cell-off">-</span>'}</td>`;
        return;
      }
      const _custom=entry?.customCells?.[s.id];
      if(_custom?.text){
        {const _ls=_learnStyle(entry,s.id);bg=_ls?_ls.bg:(_custom.bg||'');color=_ls?_ls.color:(_custom.color||'var(--text)');}fw='700';text=_custom.text;workCount[s.id]++;
        const st=bg?`background:${bg};color:${color};font-weight:${fw};`:`color:${color};font-weight:${fw};`;
        const cl=isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)" style="cursor:pointer;${st}"`:`style="${st}"`;
        tbody+=`<td data-sid="${s.id}" ${cl}>${text}</td>`; return;
      }
      const hasNL=(data.newLeaves?.[dateStr]||[]).includes(s.id);
      const contractOut=!isContractActive(s,dateStr);
      const dispatched=isDispatched(s,dateStr);
      if(contractOut){bg='';color='';text=' ';extraStyle='box-shadow:inset 0 0 0 1000px rgba(0,0,0,0.08);';}
      else if(dispatched){bg='';color='';text=' ';extraStyle='box-shadow:inset 0 0 0 1000px rgba(0,0,0,0.08);';}
      else if(s.id===danjikExitId||s.id===_dj2Exit){bg='var(--r-exit-bg)';color='var(--r-exit-fg)';fw='700';text='퇴근';workCount[s.id]++;}
      else if(hasNL){color='#c79a5e';fw='700';text=entry?.leaveLabels?.[s.id]||'신휴가';}
      else if(entry?.satMorning===s.id){workCount[s.id]++;bg='var(--r-jogeun-bg)';color='var(--r-jogeun-fg)';fw='700';text='조근';}
      else if((s.id===danjikOffId||s.id===_dj2Off)&&!_hasBrush(entry,s.id,'work',dateStr)){text='';}
      else if((s.id===danjikId||s.id===danjik2Id)&&entry){workCount[s.id]++;bg='#d65a52';color='#fff';fw='700';text=(s.id===danjik2Id&&s.id!==danjikId)?'당직2':danjik2Id?'당직1':'당직';}
      else if((entry?.restWorkers||[]).includes(s.id)){text=' ';}
      else if((entry?.jogeunEdu||[]).includes(s.id)){workCount[s.id]++;bg='var(--r-edu-bg)';color='var(--r-edu-fg)';fw='700';text='조근';}
      else if(entry?.newsOh===s.id){workCount[s.id]++;bg='var(--r-news-bg)';color='var(--r-news-fg)';fw='700';text=newsOhName(dateStr);}
      else if(entry?.newsOh2===s.id){workCount[s.id]++;bg='var(--r-news2-bg)';color='var(--r-news2-fg)';fw='700';text=newsOhName(dateStr,2);}
      else if(entry?.weekend8jin===s.id||entry?.weekday8jin===s.id){workCount[s.id]++;color='#d65a52';fw='700';text='8진';}
      else if(entry?.weekend8jin2===s.id||entry?.weekday8jin2===s.id){workCount[s.id]++;color='#d65a52';fw='700';text='8진2';}
      else if(((isWeekdayForm(dateStr)&&jogeunSubReverse[s.id])||(entry?.jogeunExtra||[]).includes(s.id))){workCount[s.id]++;bg='var(--r-jogeun-bg)';color='var(--r-jogeun-fg)';fw='700';text='조근';}
      else if(entry){
        const workers=entry.vw?.workers||[],deskId=entry.vw?.desk;
        if(workers.includes(s.id)||s.id===ilgeunId){
          workCount[s.id]++;
          if(s.id===ilgeunId){bg='var(--r-ilgeun-bg)';color='var(--r-ilgeun-fg)';fw='700';text='일근';}
          else if(s.id===deskId){bg='';color='#6366f1';fw='700';text=isWeekdayForm(dateStr)?'VW데':'데스크';}   // 엑셀처럼 평일 VW데·주말 데스크
          else{color='var(--muted)';text='정근';}
        } else if((entry.cg?.workers||[]).includes(s.id)){
          workCount[s.id]++;bg='var(--cg-bg)';color='var(--cg-light)';fw='700';text='CG';
        }
      }
      const st=bg?`background:${bg};color:${color};font-weight:${fw};`:(color?`color:${color};${fw!=='500'?`font-weight:${fw};`:''}`:'');   // 바탕 없는 칸도 굵기 그대로(8진2·VW데 등이 엑셀 칸처럼 굵게 — 10-21)
      const cl=isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)" style="cursor:pointer;${st}${extraStyle}"`:`style="${st}${extraStyle}"`;
      tbody+=`<td data-sid="${s.id}" ${cl}>${text||'<span class="cell-off">-</span>'}</td>`;
    });

    // 조근 dept staff cells
    jogeunCols.forEach(s=>{
      let bg='',color='',fw='500',text='',extraStyle='';
      const imported=_dj2Blank(_importCellDisplay(entry,s.id,data.newLeaves?.[dateStr]),s.id,_dj2Exit,_dj2Off);
      if(imported){
        if(imported.count)workCount[s.id]++;
        const style=`background:${imported.bg};color:${imported.color};font-weight:${imported.fw};`;
        tbody+=`<td data-sid="${s.id}" ${isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)"`:""} style="${style}">${_importCellHTML(imported.text)||'<span class="cell-off">-</span>'}</td>`;
        return;
      }
      const _custom=entry?.customCells?.[s.id];
      if(_custom?.text){
        {const _ls=_learnStyle(entry,s.id);bg=_ls?_ls.bg:(_custom.bg||'');color=_ls?_ls.color:(_custom.color||'var(--text)');}fw='700';text=_custom.text;workCount[s.id]++;
        const st=bg?`background:${bg};color:${color};font-weight:${fw};`:`color:${color};font-weight:${fw};`;
        const cl=isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)" style="cursor:pointer;${st}"`:`style="${st}"`;
        tbody+=`<td data-sid="${s.id}" ${cl}>${text}</td>`; return;
      }
      const hasNL=(data.newLeaves?.[dateStr]||[]).includes(s.id);
      if(isDispatched(s,dateStr)){bg='';color='';text=' ';extraStyle='box-shadow:inset 0 0 0 1000px rgba(0,0,0,0.08);';}
      else if(hasNL){
        color='#c79a5e';fw='700';text=entry?.leaveLabels?.[s.id]||'신휴가';
      } else if(!isWeekdayForm(dateStr)){   // 주말·주말 편성 공휴일: 조근조는 쉼(8진만)
        if(entry?.weekend8jin===s.id){workCount[s.id]++;color='#d65a52';fw='700';text='8진';}
        else if(entry?.weekend8jin2===s.id){workCount[s.id]++;color='#d65a52';fw='700';text='8진2';}
      } else if((entry?.restWorkers||[]).includes(s.id)){text=' ';}
      else if((entry?.jogeunEdu||[]).includes(s.id)){workCount[s.id]++;bg='var(--r-edu-bg)';color='var(--r-edu-fg)';fw='700';text='조근';}
      else if(entry?.newsOh===s.id){workCount[s.id]++;bg='var(--r-news-bg)';color='var(--r-news-fg)';fw='700';text=newsOhName(dateStr);}
      else if(entry?.newsOh2===s.id){workCount[s.id]++;bg='var(--r-news2-bg)';color='var(--r-news2-fg)';fw='700';text=newsOhName(dateStr,2);}
      else if((entry?.vw?.workers||[]).includes(s.id)){workCount[s.id]++;bg='var(--vw-bg)';color='var(--vw-light)';fw='700';text='VW';}
      else if((entry?.cg?.workers||[]).includes(s.id)){workCount[s.id]++;bg='var(--cg-bg)';color='var(--cg-light)';fw='700';text='CG';}
      else if(entry){bg='var(--r-jogeun-bg)';color='var(--r-jogeun-fg)';fw='700';text='조근';workCount[s.id]++;}
      const st=bg?`background:${bg};color:${color};font-weight:${fw};`:(color?`color:${color};${fw!=='500'?`font-weight:${fw};`:''}`:'');   // 바탕 없는 칸도 굵기 그대로(8진2·VW데 등이 엑셀 칸처럼 굵게 — 10-21)
      const cl=isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)" style="cursor:pointer;${st}${extraStyle}"`:`style="${st}${extraStyle}"`;
      tbody+=`<td data-sid="${s.id}" ${cl}>${text||'<span class="cell-off">-</span>'}</td>`;
    });

    // VW합 cell
    tbody+=`<td style="text-align:center;font-size:11px;font-weight:700;color:${vwCnt?'var(--vw-light)':'var(--muted)'};">${vwCnt||'-'}</td>`;

    // CG+ staff cells
    cgCols.forEach((s,_ci)=>{
      const _gc=s._dept==='project'?'#686dc8':s._dept==='sports'?'#8a6ecf':null;
      let _gb='';
      if(_gc){if(_ci===0||cgCols[_ci-1]._dept!==s._dept)_gb+=`border-left:1px solid ${_gc}55;`;if(_ci===cgCols.length-1||cgCols[_ci+1]._dept!==s._dept)_gb+=`border-right:1px solid ${_gc}55;`;}
      let bg='',color='',fw='500',text='',extraStyle='';
      const imported=_dj2Blank(_importCellDisplay(entry,s.id,data.newLeaves?.[dateStr]),s.id,_dj2Exit,_dj2Off);
      if(imported){
        if(imported.count)workCount[s.id]++;
        const style=`background:${imported.bg};color:${imported.color};font-weight:${imported.fw};`;
        tbody+=`<td data-sid="${s.id}" ${isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)"`:""} style="${style}">${_importCellHTML(imported.text)||'<span class="cell-off">-</span>'}</td>`;
        return;
      }
      const _custom=entry?.customCells?.[s.id];
      if(_custom?.text){
        {const _ls=_learnStyle(entry,s.id);bg=_ls?_ls.bg:(_custom.bg||'');color=_ls?_ls.color:(_custom.color||'var(--text)');}fw='700';text=_custom.text;workCount[s.id]++;
        const st=bg?`background:${bg};color:${color};font-weight:${fw};${_gb}`:`color:${color};font-weight:${fw};${_gb}`;
        const cl=isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)" style="cursor:pointer;${st}"`:`style="${st}"`;
        tbody+=`<td data-sid="${s.id}" ${cl}>${text}</td>`; return;
      }
      const hasNL=(data.newLeaves?.[dateStr]||[]).includes(s.id);
      const contractOut=!isContractActive(s,dateStr);
      const dispatched=isDispatched(s,dateStr);
      if(contractOut){bg='';color='';text=' ';extraStyle='box-shadow:inset 0 0 0 1000px rgba(0,0,0,0.08);';}
      else if(dispatched){bg='';color='';text=' ';extraStyle='box-shadow:inset 0 0 0 1000px rgba(0,0,0,0.08);';}
      else if(s.id===danjikExitId||s.id===_dj2Exit){bg='var(--r-exit-bg)';color='var(--r-exit-fg)';fw='700';text='퇴근';workCount[s.id]++;}
      else if(hasNL){color='#c79a5e';fw='700';text=entry?.leaveLabels?.[s.id]||'신휴가';}
      else if(entry?.satMorning===s.id){workCount[s.id]++;bg='var(--r-jogeun-bg)';color='var(--r-jogeun-fg)';fw='700';text='조근';}
      else if((s.id===danjikOffId||s.id===_dj2Off)&&!_hasBrush(entry,s.id,'work',dateStr)){text='';}
      else if((s.id===danjikId||s.id===danjik2Id)&&entry){workCount[s.id]++;bg='#d65a52';color='#fff';fw='700';text=(s.id===danjik2Id&&s.id!==danjikId)?'당직2':danjik2Id?'당직1':'당직';}
      else if((entry?.restWorkers||[]).includes(s.id)){text=' ';}
      else if((entry?.jogeunEdu||[]).includes(s.id)){workCount[s.id]++;bg='var(--r-edu-bg)';color='var(--r-edu-fg)';fw='700';text='조근';}
      else if(entry?.newsOh===s.id){workCount[s.id]++;bg='var(--r-news-bg)';color='var(--r-news-fg)';fw='700';text=newsOhName(dateStr);}
      else if(entry?.newsOh2===s.id){workCount[s.id]++;bg='var(--r-news2-bg)';color='var(--r-news2-fg)';fw='700';text=newsOhName(dateStr,2);}
      else if(entry?.weekend8jin===s.id||entry?.weekday8jin===s.id){workCount[s.id]++;color='#d65a52';fw='700';text='8진';}
      else if(entry?.weekend8jin2===s.id||entry?.weekday8jin2===s.id){workCount[s.id]++;color='#d65a52';fw='700';text='8진2';}
      else if(((isWeekdayForm(dateStr)&&jogeunSubReverse[s.id])||(entry?.jogeunExtra||[]).includes(s.id))){workCount[s.id]++;bg='var(--r-jogeun-bg)';color='var(--r-jogeun-fg)';fw='700';text='조근';}
      else if(entry){
        const dept=s._dept;
        let workers=[];
        if(dept==='cg'){workers=entry.cg?.workers||[];}
        else if(dept==='project')workers=entry.project||[];
        else if(dept==='sports')workers=entry.sports||[];
        else if(dept==='xr')workers=entry.xr||[];
        if(workers.includes(s.id)||s.id===ilgeunId){
          workCount[s.id]++;
          const isDesk8=dept==='cg'&&s.id===(entry.cg?.desk8||entry.cg?.desk||null);
          const isDesk5=dept==='cg'&&s.id===entry.cg?.desk5;
          if(s.id===ilgeunId){bg='var(--r-ilgeun-bg)';color='var(--r-ilgeun-fg)';fw='700';text='일근';}
          else if(dept==='cg'&&s.id===entry.morningDesk){bg='';color='#436bb5';fw='700';text='오전데';}
          else if(isDesk8){bg='';color='#6366f1';fw='700';text=isWeekdayForm(dateStr)?deskName('a',dateStr):'데스크';}   // 엑셀처럼 주말(주말 틀)은 데스크
          else if(isDesk5){bg='';color='#4a9fbd';fw='700';text=isWeekdayForm(dateStr)?deskName('b',dateStr):'데스크';}
          else{color='var(--muted)';text='정근';}
        } else if(dept!=='VW'&&(entry.vw?.workers||[]).includes(s.id)){
          workCount[s.id]++;bg='var(--vw-bg)';color='var(--vw-light)';fw='700';text='VW';
        } else if(dept!=='CG'&&(entry.cg?.workers||[]).includes(s.id)){
          workCount[s.id]++;bg='var(--cg-bg)';color='var(--cg-light)';fw='700';text='CG';
        }
      }
      const st=bg?`background:${bg};color:${color};font-weight:${fw};`:(color?`color:${color};${fw!=='500'?`font-weight:${fw};`:''}`:'');   // 바탕 없는 칸도 굵기 그대로(8진2·VW데 등이 엑셀 칸처럼 굵게 — 10-21)
      const cl=isAdmin?`onclick="cellClick('${s.id}','${dateStr}',event)" style="cursor:pointer;${st}${extraStyle}${_gb}"`:`style="${st}${extraStyle}${_gb}"`;
      tbody+=`<td data-sid="${s.id}" ${cl}>${text||'<span class="cell-off">-</span>'}</td>`;
    });

    // CG합 cell
    tbody+=`<td style="text-align:center;font-size:11px;font-weight:700;color:${cgCnt?'var(--cg-light)':'var(--muted)'};">${cgCnt||'-'}</td>`;
    // 당일근무 합계 cell
    tbody+=`<td style="text-align:center;font-size:11px;font-weight:700;color:${dailyCnt?'var(--vw-light)':'var(--muted)'};">${dailyCnt||'-'}</td>`;

    // 비고 cell — 동일인이 2개 이상 역할(8진/뉴.오/VW대/CG대/일근)일 때만 표시
    const _personRoles={};
    const _addRole=(id,note,color,bg)=>{
      if(!_personRoles[id])_personRoles[id]=[];
      _personRoles[id].push({note,color,bg});
    };
    if(entry){
      const jin8=entry.weekend8jin||entry.weekday8jin;
      if(jin8) _addRole(jin8,'8진','#d65a52','#fce8e8');
      if(entry.newsOh) _addRole(entry.newsOh,newsOhName(dateStr),'#9c6b4a','#f5e2cc');
      if(entry.newsOh2) _addRole(entry.newsOh2,newsOhName(dateStr,2),'#b07d4a','#f3ddc0');
      if(ilgeunId) _addRole(ilgeunId,'일근','#a34873','#f6e0ea');
      (entry.vw?.workers||[]).forEach(id=>{
        const sx=staffById(id); if(!sx)return;
        const dx=(sx.dept||'').toUpperCase();
        if(dx!=='VW'&&dx!=='조근') _addRole(id,'VW대','#565ba4','#dfe4f2');
      });
      (entry.cg?.workers||[]).forEach(id=>{
        const sx=staffById(id); if(!sx)return;
        const dx=(sx.dept||'').toUpperCase();
        if(!['CG','XR','PROJECT','SPORTS','조근'].includes(dx)) _addRole(id,'CG대','#437d93','#d4e8ee');
      });
    }
    // 우선순위: 일근>뉴.오>8진>VW대>CG대 — 첫번째는 셀에, 나머지는 비고에
    const _roleOrder=['일근',newsOhName(dateStr),newsOhName(dateStr,2),'8진','VW대','CG대'];
    const bigoItems=[];
    Object.entries(_personRoles).forEach(([id,roles])=>{
      if(roles.length<2)return; // 1개뿐이면 비고 불필요
      if(typeof _comboCellOf==='function'&&_comboCellOf(entry,id,data.newLeaves?.[dateStr]))return;   // 칸이 이미 '일/CG' 같은 복합 근무(11-28)
      const sx=staffById(id); if(!sx)return;
      const sorted=roles.slice().sort((a,b)=>_roleOrder.indexOf(a.note)-_roleOrder.indexOf(b.note));
      // 첫번째(primary)는 이미 셀에 표시됨 — 나머지만 비고에
      sorted.slice(1).forEach(r=>bigoItems.push({name:sx.name,...r}));
    });
    const bigoHtml=bigoItems.map(b=>`<span style="display:inline-block;font-size:10px;padding:1px 5px;border-radius:4px;background:${b.bg};color:${b.color};font-weight:700;white-space:nowrap;margin:1px;">${b.name}: ${b.note}</span>`).join('');
    const _nesc2=t=>String(t==null?'':t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
    const _nt2 = _notesShown(entry?.notes, entry), _ntHtml2 = _nt2 ? `<span style="display:block;font-size:10px;color:#7c3aed;font-weight:600;margin-top:2px;white-space:nowrap;">${_nesc2(_nt2)}</span>` : '';
    tbody+=`<td style="padding:3px 6px;white-space:nowrap;text-align:left;">${(bigoHtml||_ntHtml2)?(bigoHtml+_ntHtml2):'<span style="color:var(--muted);font-size:10px;">-</span>'}</td>`;

    tbody+='</tr>';
  }

  // Summary row
  tbody+='<tr class="sum-row">';
  tbody+=`<td class="date-td" style="font-size:10px;font-weight:700;color:var(--muted);text-align:center;line-height:1.5;">평일<br>${weekdaysInMonth}일</td>`;
  tbody+=`<td></td>`; // 요일
  vwCols.forEach(s=>{
    const cnt=workCount[s.id]||0;
    const over=cnt>weekdaysInMonth;
    tbody+=`<td style="text-align:center;font-size:11px;font-weight:700;color:${over?'#d65a52':cnt?'var(--text)':'var(--muted)'};">${cnt||'-'}</td>`;
  });
  jogeunCols.forEach(s=>{
    const cnt=workCount[s.id]||0;
    const over=cnt>weekdaysInMonth;
    tbody+=`<td style="text-align:center;font-size:11px;font-weight:700;color:${over?'#d65a52':cnt?'var(--vw-light)':'var(--muted)'};">${cnt||'-'}</td>`;
  });
  tbody+=`<td></td>`; // VW합
  cgCols.forEach(s=>{
    const cnt=workCount[s.id]||0;
    const over=cnt>weekdaysInMonth;
    tbody+=`<td style="text-align:center;font-size:11px;font-weight:700;color:${over?'#d65a52':cnt?'var(--text)':'var(--muted)'};">${cnt||'-'}</td>`;
  });
  tbody+=`<td></td><td></td><td></td>`; // CG합, 당일, 비고
  tbody+='</tr>';
  // 맨 아래 이름 줄(10-31 사용자 — 아래쪽 근무를 볼 때 맨 위 이름이 멀어 보기 힘듦). 작성소 표(js/workshop.js)도 같음
  tbody+=`<tr class="name-foot-row"><td class="date-td">이름</td><td class="dow-td"></td>${nameFoot}<td></td><td></td><td></td></tr>`;

  document.getElementById('excel-tbody').innerHTML=tbody;
  (function(){ var dr=document.querySelector('.excel-table thead tr.dept-row'); if(dr){ var h=dr.getBoundingClientRect().height; var _t=document.getElementById('excel-table'); if(_t&&_t.style) _t.style.setProperty('--tbl-dh', h+'px');   /* 내 근무 외곽선을 부서 머리 줄까지(11-30) */ document.querySelectorAll('.excel-table thead th.name-th').forEach(function(el){ el.style.top=h+'px'; }); } })();
  // 비고 열 폭을 가장 긴 비고 내용에 맞춰 동적 조정(안 잘리게) — 이미지 저장도 렌더된 표 그대로라 함께 반영
  (function(){
    var col=document.getElementById('excel-bigo-col'); var tb=document.getElementById('excel-tbody');
    if(!col||!tb) return;
    col.style.width='1px';
    var maxW=0;
    tb.querySelectorAll('tr').forEach(function(tr){ var last=tr.lastElementChild; if(last) maxW=Math.max(maxW, last.scrollWidth); });
    col.style.width=Math.min(Math.max(maxW+8,130),480)+'px';
  })();
  if(!allCols.length){
    document.getElementById('excel-tbody').innerHTML=`<tr><td colspan="5" style="padding:40px;text-align:center;color:var(--muted);">직원을 먼저 등록해 주세요.</td></tr>`;
  }
  if (typeof _tblFitHeight === 'function') _tblFitHeight();   // 모바일: 표 칸을 하단 메뉴 위까지 딱 맞춤(테스트는 renderTable 만 잘라 씀)
  if (typeof _tblApplyMyHl === 'function') _tblApplyMyHl();   // 내 근무 외곽선 강조(11-30, 켰을 때만)
}

// 모바일: 근무표 표 칸 높이를 화면에 딱 맞춤(위 = 표 칸 시작, 아래 = 하단 메뉴 바로 위) → 화면 전체는 안 움직이고 표 칸만 스크롤
//   10-30~31엔 표 끝에서 화면 전체를 손짓으로 이어 움직이고(window.scrollBy) 방향 고정(overflow 바꾸기)을 했는데, 아이폰에서 '끝까지 내린 뒤 툭 바뀜'·버벅임 → 둘 다 버림.
//   그때 화면을 움직이고 싶었던 이유 = 표 끝이 하단 메뉴에 가려짐(아이폰 앱은 위 안전영역만큼 표가 내려가는데 높이는 100dvh-270px 고정이었음) → 높이를 재서 맞춤
//   조건은 css/gantt-etc.css 의 표 칸 높이 제한(.excel-wrap max-height)과 같음. 그 밖(넓은 화면·태블릿)은 CSS 그대로
const _TBL_FIT_MQ='(max-width: 600px), (orientation: landscape) and (max-height: 500px)';
function _tblFitHeight() {
  const v=document.getElementById('view-table'), w=v&&v.querySelector('.excel-wrap'); if (!w) return;
  if (!v.classList.contains('active') || !matchMedia(_TBL_FIT_MQ).matches) { w.style.maxHeight=''; return; }
  const nav=document.getElementById('floating-nav'), cs=nav&&getComputedStyle(nav);
  const navTop = cs&&cs.display!=='none'&&nav.offsetHeight ? innerHeight-(parseFloat(cs.bottom)||0)-nav.offsetHeight : innerHeight;   // 팝업 때 메뉴가 아래로 숨어도(transform) 원래 자리 기준
  const top=w.getBoundingClientRect().top+scrollY;   // 화면 맨 위로 올렸을 때 표 칸 시작
  w.style.maxHeight=Math.max(220, Math.floor(navTop-8-top))+'px';
}
addEventListener('resize', ()=>_tblFitHeight(), { passive:true });
try { document.fonts && document.fonts.ready.then(()=>_tblFitHeight()); } catch(e) {}
// 가로 스크롤(11-29 사용자 '마우스·트랙패드 가로 스크롤이 안 돼 불편'): 트랙패드 옆으로 밀기·틸트 휠·Shift+휠 → 근무표·작성소 표가 옆으로.
// 표 위면 그 표, 도구 줄·여백 위면 지금 보는 탭의 표. 다른 가로 상자(탭 줄 등) 위는 원래대로, 세로가 더 크면 원래대로(위아래 스크롤)
addEventListener('wheel', e => {
  if (e.ctrlKey || e.defaultPrevented) return;
  let dx = e.deltaX, dy = e.deltaY;
  if (e.shiftKey && !dx) { dx = dy; dy = 0; }   // 보통 마우스: Shift+휠
  if (!dx || Math.abs(dx) <= Math.abs(dy)) return;
  const t = e.target instanceof Element ? e.target : null;
  if (t && t.closest('input,textarea,select,.special-duty-overlay,.modal-overlay,.nd-modal,.staff-modal-overlay,#lr-popup-overlay')) return;
  for (let n = t; n && n !== document.body; n = n.parentElement) {   // 표가 아닌 가로 상자 위 → 원래대로
    if (n.classList.contains('excel-wrap')) break;
    if (n.scrollWidth > n.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return;
  }
  const v = typeof currentView === 'string' ? currentView : '';
  const w = t?.closest('.excel-wrap') || (v === 'table' || v === 'workshop' ? document.querySelector('#view-' + v + ' .excel-wrap') : null);
  if (!w || w.scrollWidth <= w.clientWidth + 1) return;
  const px = dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? w.clientWidth : 1);
  const to = Math.max(0, Math.min(w.scrollWidth - w.clientWidth, w.scrollLeft + px));
  if (Math.abs(to - w.scrollLeft) < 1) return;   // 끝까지 갔으면 원래대로
  e.preventDefault(); w.scrollLeft = to;
}, { passive: false });

// ===== 근무 변경 알림(12-14 사용자): 관리자가 근무표 탭에서 배포된 칸을 고친 뒤(휴대폰 포함) 전 직원에게 알림 =====
// 칸을 누를 때(cellClick·morningCellClick — 근무표 탭 #excel-tbody 만, 작성소 아님) 그날 줄의 '고치기 전' 글자를 이 기기에 남김(localStorage nd_tbl_chg).
// [변경 알림]을 누르면 지금 글자와 비교해 바뀐 칸만 글로 만들어 보여 주고(고칠 수 있음) 서버 notify mode 'notice'로 보냄(공지 알림 끈 사람은 안 받음, 10분 12번). 보내면 기록 지움.
// 비교: 표에 그날 줄이 보이면 칸 글자(VW데·정근 …), 안 보이면 workCellRole.
const TC_KEY = 'nd_tbl_chg', TC_TITLE = '📅 근무표가 바뀌었어요';
function _tcLoad(){ try{ const o=JSON.parse(localStorage.getItem(TC_KEY)||'null'); return (o&&o.days&&typeof o.days==='object')?o:{ days:{} }; }catch(e){ return { days:{} }; } }
function _tcStore(o){ try{ if(Object.keys(o.days).length) localStorage.setItem(TC_KEY, JSON.stringify(o)); else localStorage.removeItem(TC_KEY); }catch(e){} }
function _tcDom(ds){
  const tb=document.getElementById('excel-tbody'); if(!tb) return null;
  const d=[...tb.querySelectorAll('td.date-td')].find(x=>(x.getAttribute('onclick')||'').includes("'"+ds+"'")); if(!d) return null;
  const m={}; d.parentElement.querySelectorAll('td[data-sid]').forEach(c=>{ const t=c.textContent.replace(/\s+/g,' ').trim(); m[c.dataset.sid]=(t==='-'?'':t); });
  return m;
}
function _tcRoles(ds){ const e=data.schedule?.[ds], m={}; (data.staff||[]).forEach(s=>{ let r=''; try{ r=workCellRole(e,s,ds)||''; }catch(x){} m[s.id]=r; }); return m; }
// 칸을 누를 때 — 그날 처음 고치기 전 것만 남김
function _tcMark(ds, ev){
  if(!isAdmin || !ds) return;
  const t=ev&&ev.currentTarget; if(!(t&&t.closest&&t.closest('#excel-tbody'))) return;
  const o=_tcLoad(); if(o.days[ds]) return;
  o.days[ds]={ dom:_tcDom(ds), role:_tcRoles(ds) }; _tcStore(o);
}
function _tcChanges(){
  const o=_tcLoad(), out=[];
  Object.keys(o.days).sort().forEach(ds=>{
    const b=o.days[ds]||{}, now=b.dom?_tcDom(ds):null, A=now?b.dom:(b.role||{}), B=now||_tcRoles(ds);
    Object.keys({ ...A, ...B }).forEach(sid=>{ const x=A[sid]||'', y=B[sid]||''; if(x===y) return; const s=staffById(sid); if(s) out.push({ ds, sid, name:s.name, from:x, to:y }); });
  });
  return out;
}
function _tcMd(ds){ const d=new Date(ds+'T00:00:00'); return `${d.getMonth()+1}/${d.getDate()}(${DOW_KR[d.getDay()]})`; }
function _tcLine(c){ return `${_tcMd(c.ds)} ${c.name} ${c.from||'빈칸'}→${c.to||'빈칸'}`; }
function _tcText(L){ if(!L.length) return ''; const head=L.slice(0,8).map(_tcLine).join(' · '); return L.length>8?`${head} 외 ${L.length-8}칸`:head; }
// 근무표 탭 [변경 알림] 버튼: 관리자만, 바뀐 칸이 있으면 파랗게 + 개수
function _tcBadge(){
  const b=document.getElementById('tbl-chg-btn'); if(!b) return;
  b.style.display=isAdmin?'':'none'; if(!isAdmin) return;
  const n=_tcChanges().length, c=document.getElementById('tbl-chg-n');
  b.classList.toggle('has', n>0); if(c) c.textContent=n?String(n):'';
  b.title=n?`바뀐 칸 ${n}개 — 전 직원에게 알림 보내기`:'근무표를 고친 뒤 전 직원에게 알림 보내기';
}
function openTblChangeNotify(){
  if(!isAdmin) return;
  document.getElementById('tc-pop')?.remove();
  const L=_tcChanges(), esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const list=L.length
    ? `<div class="lra-sec info"><b>바뀐 칸 ${L.length}개</b><ul class="tc-list">${L.slice(0,30).map(c=>`<li><span>${esc(_tcMd(c.ds))} ${esc(c.name)}</span><em>${esc(c.from||'빈칸')} → ${esc(c.to||'빈칸')}</em></li>`).join('')}${L.length>30?`<li class="tc-more">외 ${L.length-30}칸</li>`:''}</ul></div>`
    : `<div class="lra-sec info"><b>찾은 변경이 없어요</b><p>근무표 탭에서 칸을 고치면 여기에 모여요. 아래에 직접 써서 보낼 수도 있어요.</p></div>`;
  const el=document.createElement('div'); el.id='tc-pop'; el.className='lr-adj blue';
  el.innerHTML=`<div class="lra-card" role="dialog" aria-modal="true" aria-labelledby="tc-t"><div class="lra-head" id="tc-t">근무 변경 알림 보내기</div>
    <div class="lra-body">${list}<label class="tc-lbl" for="tc-text">알림 내용 — 전 직원에게 가요</label><textarea id="tc-text" class="tc-ta" maxlength="300" rows="4" placeholder="예: 12/15(월) 근무가 바뀌었어요. 근무표를 확인해 주세요.">${esc(_tcText(L))}</textarea>
    <p class="lra-note">알림 제목은 '${esc(TC_TITLE)}'예요. 공지 알림을 끈 사람은 받지 않아요.</p></div>
    <div class="lra-foot${L.length?' three':''}"><button type="button" class="lra-cancel tc-close">닫기</button>${L.length?'<button type="button" class="lra-cancel tc-clear">기록 지우기</button>':''}<button type="button" class="lra-ok tc-send">보내기</button></div></div>`;
  document.body.appendChild(el);
  const close=()=>{ el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey=e=>{ if(e.key==='Escape'){ e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', e=>{ if(e.target===el) close(); });
  el.querySelector('.tc-close').onclick=close;
  const clr=el.querySelector('.tc-clear');
  if(clr) clr.onclick=()=>{ if(!confirm('모아 둔 변경 기록을 지울까요? (근무표는 그대로예요)')) return; _tcStore({ days:{} }); close(); _tcBadge(); toast('변경 기록을 지웠어요.'); };
  const send=el.querySelector('.tc-send');
  send.onclick=async()=>{
    const text=el.querySelector('#tc-text').value.trim();
    if(!text){ toast('알림 내용을 써 주세요.','error'); return; }
    if(isAdminTest){ toast('관리자 테스트 모드에서는 알림을 보내지 않아요.','error'); return; }
    send.disabled=true; send.textContent='보내는 중…';
    try{
      const r=await fetch(NOTIFY_FN_URL,{ method:'POST', headers:{ 'Content-Type':'application/json', 'apikey':SB_KEY, 'Authorization':'Bearer '+SB_KEY }, body:JSON.stringify({ mode:'notice', kind:'notice', title:TC_TITLE, text }) });
      if(r.status===429){ toast('알림을 너무 자주 보냈어요. 10분 뒤에 다시 보내 주세요.','error'); send.disabled=false; send.textContent='보내기'; return; }
      if(!r.ok) throw new Error('HTTP '+r.status);
      const j=await r.json().catch(()=>({}));
      _tcStore({ days:{} }); close(); _tcBadge();
      toast(`변경 알림을 보냈어요${Number.isFinite(j.sent)?` (${j.sent}대)`:''}.`,'success');
    }catch(e){ toast('알림을 보내지 못했어요. 잠시 뒤 다시 보내 주세요.','error'); send.disabled=false; send.textContent='보내기'; }
  };
  el.querySelector('#tc-text').focus();
}
