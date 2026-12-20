/* [모듈] js/excel-import.js — 이미지/엑셀 가져오기(파싱·적용) | dashboard.html 메인 스크립트에서 분리됨. 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것) */
// ===== 이미지/엑셀 가져오기 =====
let _imgBase64 = null, _imgMediaType = 'image/jpeg', _imgParsedData = null, _unknownNames = [];
let _xlArrayBuffer = null, _currentImportTab = 'excel';

function switchImportTab(tab) {
  _currentImportTab = 'excel';
  const ex = document.getElementById('img-section-excel'); if (ex) ex.style.display = '';
  const im = document.getElementById('img-section-image'); if (im) im.style.display = 'none';
  const btn = document.getElementById('img-analyze-btn'); if (btn) btn.textContent = '📊 파싱하기';
  const ra = document.getElementById('img-result-area'); if (ra) ra.style.display = 'none';
  const ab = document.getElementById('img-apply-btn'); if (ab) ab.style.display = 'none';
}
function openImageImport() {
  document.getElementById('img-result-area').style.display = 'none';
  document.getElementById('img-apply-btn').style.display = 'none';
  document.getElementById('img-import-modal').style.display = 'flex';
  document.body.style.overflow = 'hidden';
  _imgParsedData = null; _xlArrayBuffer = null;
  switchImportTab('excel');
  if (typeof ndLoadLib==='function') ndLoadLib('xlsx').catch(()=>{});   // 엑셀 라이브러리는 이 창을 열 때 받기 시작(첫 화면에선 안 받음)
}
function closeImageImport() {
  _animModalClose(document.getElementById('img-import-modal'));
  document.body.style.overflow = '';
}
function runImport() {
  parseExcelSchedule();
}
// ---- 엑셀 파일 처리 ----
function handleXlFile(input) {
  const file = input.files[0]; if (!file) return;
  document.getElementById('xl-file-name').textContent = '📄 ' + file.name;
  document.getElementById('xl-file-name').style.display = 'block';
  document.getElementById('xl-drop-label').style.display = 'none';
  const reader = new FileReader();
  reader.onload = async e => {
    _xlArrayBuffer = e.target.result;
    if (typeof XLSX==='undefined') { try { await ndLoadLib('xlsx'); } catch(err) { toast(err.message,'error'); return; } }
    _xlFillSheets();
  };
  reader.readAsArrayBuffer(file);
}
// 시트 목록(기본: "최종" 포함 시트) — 파일을 고를 때, 또는 그때 라이브러리를 못 받았으면 '파싱하기'에서
function _xlFillSheets() {
  try {
    const wb = XLSX.read(_xlArrayBuffer, {type:'array'});
    const sel = document.getElementById('xl-sheet-select');
    sel.innerHTML = wb.SheetNames.map((n,i)=>`<option value="${i}">${n}</option>`).join('');
    const preferred = wb.SheetNames.findIndex(n=>n.includes('최종'));
    if (preferred>=0) sel.value = preferred;
    document.getElementById('xl-sheet-select-wrap').style.display = '';
  } catch(e) { /* ignore */ }
}
function handleXlDrop(e) {
  e.preventDefault();
  document.getElementById('xl-drop-zone').style.borderColor = '';
  const file = e.dataTransfer.files[0]; if (!file) return;
  const dt = new DataTransfer(); dt.items.add(file);
  document.getElementById('xl-file-input').files = dt.files;
  handleXlFile(document.getElementById('xl-file-input'));
}
function parseExcelSchedule() {
  if (!_xlArrayBuffer) { toast('엑셀 파일을 먼저 올려주세요','error'); return; }
  if (typeof XLSX==='undefined') { ndLoadLib('xlsx').then(()=>{ if(typeof XLSX==='undefined'){ toast('엑셀 라이브러리를 불러오지 못했습니다','error'); return; } if(!document.getElementById('xl-sheet-select')?.options?.length) _xlFillSheets(); parseExcelSchedule(); }, err=>toast(err.message,'error')); return; }   // 라이브러리를 아직 못 받았으면 받은 뒤(시트 목록부터) 다시
  // 칸 위 동그라미 숫자 그림(①②)을 먼저 읽고 다시(파일마다 한 번, 그림을 못 읽는 환경이면 건너뜀)
  if (typeof createImageBitmap === 'function' && _xlPicsBuf !== _xlArrayBuffer) { _xlScanPics(_xlArrayBuffer).then(()=>parseExcelSchedule()); return; }
  try {
    const wb = XLSX.read(_xlArrayBuffer, {type:'array', cellStyles:true});   // cellStyles: 칸 바탕색(회색 = 특별 작업, 총인원 제외)을 읽기 위해
    const sheetIdx = parseInt(document.getElementById('xl-sheet-select')?.value||'0');
    const sheetName = wb.SheetNames[sheetIdx] || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, {header:1, defval:''});
    const _pics = (_xlPicsBuf === _xlArrayBuffer && _xlPics && _xlPics[sheetName]) || {};   // 칸 위 동그라미 숫자 그림 { '행,열': '①'|'②' }
    const _withPic = (txt, r, c) => { const n = _pics[r + ',' + c]; if (!n || !txt || /[①-⑨]$/.test(txt)) return txt; const t = txt + n; return WORK_TYPE_MAP[_normalizeImportedWorkType(t)] !== undefined || /^[가-힣]{1,5}\s*[:：]?\s*\S+$/.test(t) ? t : txt; };

    // 연도/월 추출: 시트명 또는 상단 행에서 "YYYY년 M월" 검색
    let year = new Date().getFullYear(), month = new Date().getMonth()+1;
    const srcText = [sheetName, ...rows.slice(0,5).map(r=>r.join(' '))].join(' ');
    const ymMatch = srcText.match(/(\d{4})[년\s]*\s*(\d{1,2})[월]/);
    if (ymMatch) { year=parseInt(ymMatch[1]); month=parseInt(ymMatch[2]); }

    const staffNames = new Set((data.staff||[]).map(s=>s.name));
    const knownStaffByName = {};
    (data.staff||[]).forEach(s=>{ knownStaffByName[s.name]=s; });

    // 이름 헤더 행 찾기 (직원 이름이 3개 이상 있는 첫 행)
    let nameRowIdx = -1;
    for (let r=0; r<Math.min(10,rows.length); r++) {
      let cnt=0;
      rows[r].forEach(v=>{ if(staffNames.has(String(v).trim())) cnt++; });
      if (cnt>=3) { nameRowIdx=r; break; }
    }
    if (nameRowIdx===-1) { toast('직원 이름 헤더 행을 찾을 수 없습니다.','error'); return; }

    const nameRow = rows[nameRowIdx];

    // 날짜 열 자동 감지
    // 1순위: 요일 열(월~일)을 찾고 그 바로 왼쪽의 숫자 열을 날짜로 (가장 확실)
    const _isDateCol = c => {
      if (c<0 || c>=nameRow.length) return false;
      if (staffNames.has(String(nameRow[c]).trim())) return false;
      let numCount=0, total=0;
      for (let r=nameRowIdx+1; r<Math.min(nameRowIdx+12,rows.length); r++) {
        const v=String(rows[r][c]).trim();
        if(v){total++; if(/^\d{1,2}$/.test(v)&&parseInt(v)>=1&&parseInt(v)<=31) numCount++;}
      }
      return total>0 && numCount/total>=0.7;
    };
    const _DOW = new Set(['월','화','수','목','금','토','일']);
    let dateColIdx = -1, dowColIdx = -1;
    for (let c=1; c<nameRow.length; c++) {
      let dowCount=0, total=0;
      for (let r=nameRowIdx+1; r<Math.min(nameRowIdx+12,rows.length); r++) {
        const v=String(rows[r][c]).trim();
        if(v){total++; if(_DOW.has(v)) dowCount++;}
      }
      if(total>0 && dowCount/total>=0.6){ dowColIdx=c; break; }
    }
    if (dowColIdx > 0) {
      // 요일 열 왼쪽 1~3칸 내 숫자 열 = 날짜
      for (let c=dowColIdx-1; c>=0 && c>=dowColIdx-3; c--) {
        if (_isDateCol(c)) { dateColIdx=c; break; }
      }
    }
    // 2순위 폴백: 1~31 순차 증가(연속 day) 점수가 가장 높은 숫자 열
    if (dateColIdx < 0) {
      let best=-1, bestScore=-1;
      for (let c=0; c<nameRow.length; c++) {
        if (staffNames.has(String(nameRow[c]).trim())) continue;
        const nums=[];
        for (let r=nameRowIdx+1; r<rows.length; r++) {
          const v=String(rows[r][c]).trim();
          if(/^\d{1,2}$/.test(v)&&parseInt(v)>=1&&parseInt(v)<=31) nums.push(parseInt(v));
        }
        if(nums.length<5) continue;
        let inc=0; for(let i=1;i<nums.length;i++) if(nums[i]-nums[i-1]===1) inc++;
        const score=inc/(nums.length-1);
        if(score>bestScore){ bestScore=score; best=c; }
      }
      if(best>=0 && bestScore>=0.5) dateColIdx=best;
    }

    // 실제 날짜/요일이 연속되는 본문만 읽는다. 하단 집계/메모는 근무행이 아니다.
    const isBodyRow=row=>{
      if(!row) return false;
      if(dowColIdx>=0 && !_DOW.has(String(row[dowColIdx]||'').trim())) return false;
      if(dateColIdx>=0) {
        const day=String(row[dateColIdx]||'').trim();
        return /^\d{1,2}$/.test(day) && Number(day)>=1 && Number(day)<=31;
      }
      return /^(?:\d{1,2}[/.]\d{1,2}|\d{1,2}월\d{1,2}일?|\d{5})$/.test(String(row[0]||'').trim());
    };
    let bodyStart=nameRowIdx+1;
    while(bodyStart<rows.length && !isBodyRow(rows[bodyStart])) bodyStart++;
    let bodyEnd=bodyStart;
    while(bodyEnd<rows.length && isBodyRow(rows[bodyEnd])) bodyEnd++;
    const hasWorkValues=c=>{
      let filled=0, recognized=0;
      for(let r=bodyStart;r<bodyEnd;r++) {
        const value=_normalizeImportedWorkType(rows[r][c]);
        if(!value || value==='-' || value==='0') continue;
        filled++;
        if(Object.prototype.hasOwnProperty.call(WORK_TYPE_MAP,value)) recognized++;
      }
      return filled>0 && recognized/filled>=0.5;
    };

    // 부서 병합 헤더의 범위만 직원 열로 사용한다. 표 밖 메모는 이름으로 읽지 않는다.
    const candidateNames = nameRow.map((v,c)=>{
      const nm=String(v||'').trim();
      if(!nm || c===dateColIdx || c===dowColIdx) return '';
      if(knownStaffByName[nm]) return nm;
      if(/\d|\s/.test(nm) || nm in WORK_TYPE_MAP || nm.length>5) return '';
      if(/^(비고|편성|길이|진입|합계|총원|인원|일반|근무|요일|날짜)$/.test(nm)) return '';
      return nm;
    });
    const sheetStart=XLSX.utils.decode_range(ws['!ref']||'A1').s;
    const staffColumns=new Set(), colGroup={};   // colGroup: 열 → 그 위 부서 병합 헤더 글자(부서 이동 감지용)
    (ws['!merges']||[]).forEach(range=>{
      const headerRow=range.s.r-sheetStart.r;
      if(headerRow<0 || headerRow>=nameRowIdx || range.e.r>=nameRowIdx+sheetStart.r) return;
      const start=range.s.c-sheetStart.c, end=range.e.c-sheetStart.c;
      const header=String((rows[headerRow]||[])[start]||'');
      if(!/VW|CG|XR|P\.?J|PROJECT|SPORTS|조근|스포츠/i.test(header)) return;
      for(let c=Math.max(0,start);c<=Math.min(end,nameRow.length-1);c++){ staffColumns.add(c); if(!(c in colGroup) || headerRow>colGroup[c].r) colGroup[c]={r:headerRow,h:header}; }   // 겹치면 이름 줄에 가까운 헤더
    });
    // 병합 안 된 부서 헤더(실제 일정표: C3 'VW 11명 / 조근 2명', S3 'CG/3D/XR 22명', AO3 'PJ/XR', AQ3 '스포츠') — 그 칸부터 다음 헤더 칸 앞까지가 그 부서(부서 이동 감지용만)
    for(let hr=Math.max(0,nameRowIdx-2); hr<nameRowIdx; hr++){
      const hrow=rows[hr]||[], heads=[];
      hrow.forEach((v,c)=>{ if(String(v||'').trim()) heads.push(c); });
      heads.forEach((c,i)=>{
        const h=String(hrow[c]); if(!/VW|CG|XR|P\.?J|PROJECT|SPORTS|조근|스포츠/i.test(h)) return;
        const end=i+1<heads.length ? heads[i+1]-1 : nameRow.length-1;
        for(let k=c;k<=end;k++) if(!(k in colGroup) || hr>colGroup[k].r) colGroup[k]={r:hr,h};
      });
    }
    // 병합 헤더가 없는 형식: 등록 직원에서 이어지는 이름 열까지만 허용한다.
    // 빈 열/합계/숫자 메모를 만나면 멈추므로 떨어져 있는 메모 영역은 제외된다.
    candidateNames.forEach((nm,c)=>{
      if(!knownStaffByName[nm] || staffColumns.has(c) || !hasWorkValues(c)) return;
      staffColumns.add(c);
      for(const step of [-1,1]) {
        for(let next=c+step;next>=0 && next<candidateNames.length && candidateNames[next] && hasWorkValues(next);next+=step) staffColumns.add(next);
      }
    });
    const colMap = [];
    candidateNames.forEach((name,colIdx)=>{
      if(name && staffColumns.has(colIdx)) colMap.push({name,colIdx});
    });

    // 비고 열 감지: 이름행 위(병합 헤더행) 또는 이름행 헤더에 '8뉴스/진입/편성/길이/비고' 포함 → 날짜별 메모로 수집
    const _noteHdr = nameRowIdx>0 ? (rows[nameRowIdx-1]||[]) : [];
    const noteCols = [];
    const _hdrMaxC = Math.max(nameRow.length, _noteHdr.length);
    // 비고도 표에 이어지는 헤더만 수집하고 빈 열 너머의 별도 메모는 제외한다.
    let tableLeft=Math.min(...staffColumns), tableRight=Math.max(...staffColumns);
    const hasHeader=c=>String(nameRow[c]||_noteHdr[c]||'').trim()!=='';
    while(tableLeft>0 && hasHeader(tableLeft-1)) tableLeft--;
    while(tableRight+1<_hdrMaxC && hasHeader(tableRight+1)) tableRight++;
    for (let c=tableLeft; c<=tableRight; c++) {
      if (c===dateColIdx || c===dowColIdx) continue;
      const h = (String(_noteHdr[c]||'')+String(nameRow[c]||'')).replace(/\s+/g,'');
      let label=null;
      if (/8뉴스|뉴스진입|진입/.test(h)) label='8뉴스';
      else if (/편성|길이/.test(h)) label='편성';
      else if (/비고/.test(h)) label='';
      if (label!==null) noteCols.push({colIdx:c, label});
    }

    const unknown = new Set();
    colMap.forEach(({name})=>{ if(!knownStaffByName[name]) unknown.add(name); });

    // 날짜별 근무 파싱 — 근무표는 월~일 주 단위라 시트가 월을 넘어감(예: 6월 끝에 7월 첫 주).
    // 날짜 열에는 '일'만 있으므로, 날짜가 역행하면(예: 30→1) 자동으로 다음 달로 이어서 인식한다.
    // 회색 바탕 칸 = 특별 작업으로 따로 빼 둔 사람(예: 회색 '정근') → 총인원에서 제외. 테마 흰색을 어둡게(-15% 등) 또는 회색 RGB(80~E6)
    const _isGrayCell = cell => {
      const st = cell && cell.s; if (!st || st.patternType !== 'solid') return false;
      const f = st.fgColor || {};
      if (f.theme === 0 && typeof f.tint === 'number' && f.tint <= -0.1) return true;
      const hex = String(f.rgb || '').replace(/^FF(?=[0-9A-F]{6}$)/i, '');
      if (/^[0-9A-F]{6}$/i.test(hex)) { const r=parseInt(hex.slice(0,2),16), g=parseInt(hex.slice(2,4),16), b=parseInt(hex.slice(4,6),16); if (r===g && g===b && r>=0x80 && r<=0xE6) return true; }
      return false;
    };
    // 분홍 바탕 칸 = 출장·교육·기타(10-27 사용자) → 글자는 엑셀 그대로, 인원 집계 제외. 특수 근무 '출장 · 교육 · 기타'(#ffc1df)와 같은 계열(빨강 많고 초록이 파랑보다 낮은 밝은 색)
    const _isPinkCell = cell => {
      const st = cell && cell.s; if (!st || st.patternType !== 'solid') return false;
      const f = st.fgColor || {};
      let hex = String(f.rgb || '').replace(/^FF(?=[0-9A-F]{6}$)/i, '');
      if (!hex && f.index === 45) hex = 'FF99CC';   // 옛 색표의 '장미색'
      if (!/^[0-9A-F]{6}$/i.test(hex)) return false;
      const r=parseInt(hex.slice(0,2),16), g=parseInt(hex.slice(2,4),16), b=parseInt(hex.slice(4,6),16);
      return r>=0xE6 && b>=0x99 && b-g>=12 && r-g>=30;
    };
    // 연보라 바탕 칸(CCCCFF) = 근무는 하지만 근무자로 안 셈(11-28 사용자 — 12월 초판 최하늘 ' 정근 ', 11월 개편수정 황세연. 엑셀은 글자를 띄어 써서 합계에서 뺌).
    //  이름 칸 색은 안 봄(날짜 줄의 근무 칸만)
    const _isLavCell = cell => {
      const st = cell && cell.s; if (!st || st.patternType !== 'solid') return false;
      const hex = String((st.fgColor || {}).rgb || '').replace(/^FF(?=[0-9A-F]{6}$)/i, '');
      if (!/^[0-9A-F]{6}$/i.test(hex)) return false;
      const r=parseInt(hex.slice(0,2),16), g=parseInt(hex.slice(2,4),16), b=parseInt(hex.slice(4,6),16);
      return Math.abs(r-g)<=8 && r>=0xB0 && b>=0xF0 && b-r>=0x20;
    };
    const schedule = [];
    let _prevDay = 0, _curMon = month, _curYear = year;
    for (let r=bodyStart; r<bodyEnd; r++) {
      const row = rows[r];
      let dayNum=null, explicitMon=null;   // explicitMon: col0에서 '월'이 직접 적힌 경우만

      if (dateColIdx>=0) {
        // 날짜 열에서 일(day) 숫자 읽기
        const dv=String(row[dateColIdx]).trim();
        if(/^\d{1,2}$/.test(dv)) dayNum=parseInt(dv);
      }
      if (!dayNum) {
        // col0에서 "6/1", "6월1일", 엑셀 시리얼 등 파싱 시도 (월이 명시됨)
        const dc=String(row[0]).trim();
        const s=dc.match(/^(\d{1,2})[\/.](\d{1,2})$/);
        const k=dc.match(/(\d{1,2})월(\d{1,2})일?/);
        if(s){explicitMon=parseInt(s[1]);dayNum=parseInt(s[2]);}
        else if(k){explicitMon=parseInt(k[1]);dayNum=parseInt(k[2]);}
        else if(/^\d+$/.test(dc)&&parseInt(dc)>31){
          const jd=new Date(Math.round((parseInt(dc)-25569)*86400*1000));
          explicitMon=jd.getUTCMonth()+1;dayNum=jd.getUTCDate();
        }
      }
      if (!dayNum) continue;

      let useYear, useMon;
      if (explicitMon !== null) {
        // 월이 직접 적힌 경우 그대로 사용 + 추적값 동기화
        useMon = explicitMon; useYear = year;
        _curMon = explicitMon; _curYear = year;
      } else {
        // 날짜 열(일만): 역행하면(30→1) 다음 달로 넘어감 (월~일 주 단위라 월경계를 넘어감: 예 9/7~10/4)
        if (_prevDay && dayNum < _prevDay) {
          _curMon++;
          if (_curMon > 12) { _curMon = 1; _curYear++; }
        }
        useMon = _curMon; useYear = _curYear;
      }
      _prevDay = dayNum;

      const dateStr=`${useYear}-${String(useMon).padStart(2,'0')}-${String(dayNum).padStart(2,'0')}`;
      const entries=[], _nNotes=[];
      colMap.forEach(({name,colIdx})=>{
        // 셀 안의 공백·줄바꿈을 제거해 표기 변형 흡수 ('오전 데'→'오전데', '뉴.오 2'→'뉴.오2' 등)
        let val=_withPic(String(row[colIdx]||'').replace(/\s+/g,'').trim(), r+sheetStart.r, colIdx+sheetStart.c);   // 'VW'+그림② → 'VW②'
        const _nv=_xlSplitN(val); if(_nv){ val=_nv; _nNotes.push(name+' N'); }   // 'N/8진' 등 → 칸엔 8진, N은 비고
        if(val&&val!=='-'&&val!=='0'){
          const _cell = (XLSX.utils.encode_cell && ws) ? ws[XLSX.utils.encode_cell({r:r+sheetStart.r, c:colIdx+sheetStart.c})] : null;   // 칸 주소로 바탕색 읽기
          entries.push(_isGrayCell(_cell) ? {name,workType:val,gray:true} : _isPinkCell(_cell) ? {name,workType:val,pink:true} : _isLavCell(_cell) ? {name,workType:val,lav:true} : {name,workType:val});
        }
      });
      // 비고 열 값 수집(8뉴스 진입 시간·편성 길이 등) → 날짜별 note
      let _note='';
      if (noteCols.length) {
        const _parts=[];
        noteCols.forEach(nc=>{
          let v=row[nc.colIdx], sv='';
          if (typeof v==='number' && v>0 && v<1) {         // 시간 셀(하루의 분수) → HH:MM
            const _tm=Math.round(v*24*60); sv=String(Math.floor(_tm/60)%24).padStart(2,'0')+':'+String(_tm%60).padStart(2,'0');
          } else { sv=String(v==null?'':v).trim(); }   // 텍스트(복수시간 '21:40/22:00' 등)는 그대로
          if (sv && sv!=='-' && sv!=='0') _parts.push(nc.label? `${nc.label} ${sv}` : sv);
        });
        _note=_parts.join(' · ');
      }
      // 표 오른쪽 바깥 메모 '이름 근무'(실제 일정표 11월: AV7 '양기태 8진' — 표 칸은 N) → 그 사람 칸은 메모 근무로, 원래 칸 글자는 비고에(10-27 사용자 'N보다 8진이 중요')
      for (let c=Number.isFinite(tableRight)?tableRight+1:row.length; c<row.length; c++) {
        // 날짜 서식이 걸린 글자 칸은 sheet_to_json 이 'Invalid Date'로 줌 → 칸 글자 그대로 읽음(11-29 점검: 11월 개편수정 AV7 '양기태 8진2'가 통째로 빠졌음)
        const _mc=(XLSX.utils.encode_cell&&ws)?ws[XLSX.utils.encode_cell({r:r+sheetStart.r, c:c+sheetStart.c})]:null, _mv=(_mc&&_mc.t==='s')?_mc.v:row[c];
        const m=_withPic(String(_mv||'').trim(), r+sheetStart.r, c+sheetStart.c).match(/^([가-힣]{1,5})\s*[:：]?\s*(\S+)$/); if(!m) continue;   // '양기태 8진'+그림② → 8진②
        const k=WORK_TYPE_MAP[_normalizeImportedWorkType(m[2])]; if(!k||k==='skip'||!colMap.some(x=>x.name===m[1])) continue;
        const i=entries.findIndex(e=>e.name===m[1]), was=i>=0?entries[i].workType:'';
        if (was===m[2]) continue;
        // 칸이 N(또는 빈 칸)일 때만 메모 근무로 칸을 바꿈(10-27 'N보다 8진이 중요'). 다른 근무가 적힌 칸은 엑셀 그대로 두고 메모는 비고로 — 비고 '이름 8진'은 홈·알림이 그날 8진으로 앎, 인원은 엑셀대로(11-17)
        if (was && WORK_TYPE_MAP[_normalizeImportedWorkType(was)]!=='nocount') { _nNotes.push(m[1]+' '+m[2]); continue; }
        if (i>=0) entries[i]={name:m[1],workType:m[2]}; else entries.push({name:m[1],workType:m[2]});
        if (was) _nNotes.push(m[1]+' '+was);
      }
      if (_nNotes.length) _note=[_note, ..._nNotes].filter(Boolean).join(' · ');
      schedule.push({date:dateStr,entries,note:_note});
    }

    if (!schedule.length) { toast('파싱된 근무 데이터가 없습니다. 엑셀 구조를 확인해주세요.','error'); return; }
    const _dsAll = schedule.map(d=>d.date).sort();
    const deptMoves = _xlDeptMoves(colMap.map(c=>({name:c.name, header:(colGroup[c.colIdx]||{}).h||''})), _dsAll[0], _dsAll[_dsAll.length-1]);
    _imgParsedData = {year,month,unknownNames:[...unknown],schedule,source:'excel',staffNames:colMap.map(c=>c.name),deptMoves};
    _renderImgResult(_imgParsedData);
  } catch(err) {
    toast('엑셀 파싱 오류: '+err.message, 'error');
  }
}
// 칸 위에 올린 동그라미 숫자 그림(10-27 사용자 '문자가 아니라 다른 걸로 붙어 있어') — 실제 일정표는 8진①②(빨강)·뉴.오①②·VW②(검정)를 그림으로 붙임.
// SheetJS 는 그림을 안 읽어서 xlsx 안의 drawing·그림 파일을 직접 읽어 시트별 { '행,열'(0부터, 시트 기준): '①'|'②' } 를 만듦(그림 글자는 1·2만 가려냄)
let _xlPics = null, _xlPicsBuf = null;
async function _xlScanPics(buf) {
  const out = {};
  try {
    const wb = XLSX.read(buf, { type: 'array', bookFiles: true, sheetRows: 1 }), files = wb.files || {};
    const bin = p => { const f = files[p] || files['/' + p]; return f && f.content ? (f.content instanceof Uint8Array ? f.content : new Uint8Array(f.content)) : null; };
    const txt = p => { const b = bin(p); return b ? new TextDecoder().decode(b) : ''; };
    const rels = p => { const m = {}; (txt(p).match(/<Relationship\b[^>]*>/g) || []).forEach(t => { const id = (t.match(/\bId="([^"]+)"/) || [])[1], tg = (t.match(/\bTarget="([^"]+)"/) || [])[1]; if (id && tg) m[id] = tg; }); return m; };
    const join = (base, tg) => { if (tg[0] === '/') return tg.slice(1); const p = base.split('/').slice(0, -1); tg.split('/').forEach(s => { if (s === '..') p.pop(); else if (s !== '.') p.push(s); }); return p.join('/'); };
    const wrel = rels('xl/_rels/workbook.xml.rels'), digit = {};
    for (const t of (txt('xl/workbook.xml').match(/<sheet\b[^>]*>/g) || [])) {
      const name = ((t.match(/\bname="([^"]*)"/) || [])[1] || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
      const sp = wrel[(t.match(/\br:id="([^"]+)"/) || [])[1]]; if (!sp) continue;
      const sheet = join('xl/workbook.xml', sp), srel = rels(sheet.replace(/[^/]+$/, m => '_rels/' + m + '.rels'));
      for (const dp of Object.values(srel).filter(v => /drawings\/[^/]+\.xml$/.test(v))) {
        const dpath = join(sheet, dp), drel = rels(dpath.replace(/[^/]+$/, m => '_rels/' + m + '.rels'));
        for (const a of (txt(dpath).match(/<xdr:(twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/xdr:\1>/g) || [])) {
          const fr = (a.match(/<xdr:from>([\s\S]*?)<\/xdr:from>/) || [])[1] || '', emb = (a.match(/r:embed="([^"]+)"/) || [])[1];
          const col = +((fr.match(/<xdr:col>(\d+)<\/xdr:col>/) || [])[1]), row = +((fr.match(/<xdr:row>(\d+)<\/xdr:row>/) || [])[1]);
          if (!emb || !drel[emb] || isNaN(col) || isNaN(row)) continue;
          const ip = join(dpath, drel[emb]);
          if (!(ip in digit)) digit[ip] = await _xlPicDigit(bin(ip));
          if (digit[ip]) (out[name] ||= {})[row + ',' + col] = digit[ip];
        }
      }
    }
  } catch (e) { /* 그림을 못 읽으면 숫자 없이 */ }
  _xlPics = out; _xlPicsBuf = buf;
  return out;
}
// 작은 정사각 그림 속 동그라미 숫자가 1인지 2인지: 고리 안쪽 잉크의 맨 아래 줄 폭(2는 밑변이 넓고 1은 좁음). 아니면 ''
async function _xlPicDigit(bytes) {
  try {
    if (!bytes) return '';
    const bmp = await createImageBitmap(new Blob([bytes])), W = bmp.width, H = bmp.height;
    if (!W || !H || W > 120 || H > 120 || W / H < .75 || W / H > 1.33) return '';
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, W, H).data, ink = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2]; if ((r + gg + b) / 3 < 170 || (r > 150 && gg < 130 && b < 130)) ink.push([x, y]); }
    if (ink.length < 10) return '';
    const xs = ink.map(p => p[0]), ys = ink.map(p => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, R = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
    const inner = ink.filter(p => Math.hypot(p[0] - cx, p[1] - cy) < .62 * R); if (inner.length < 5) return '';
    const iy = inner.map(p => p[1]), y0 = Math.min(...iy), y1 = Math.max(...iy), h = y1 - y0 + 1;
    const bot = inner.filter(p => p[1] >= y1 - h * .2).map(p => p[0]), bw = Math.max(...bot) - Math.min(...bot) + 1;
    return bw / h < .25 ? '①' : bw / h > .35 ? '②' : '';
  } catch (e) { return ''; }
}
// N(적응 중)과 다른 근무가 한 칸에 같이 적힘(예: 'N/8진'·'8진(N)'·줄바꿈 'N 8진') → 칸엔 그 근무, N은 그날 비고에(10-27 사용자 'N보다 8진이 더 중요').
// 그 자체로 아는 글자(N·NDS 등)는 그대로. 남은 글자가 아는 근무일 때만 나눔(반환 = 칸에 쓸 글자, 아니면 null)
function _xlSplitN(v) {
  v = String(v || ''); if (!v || WORK_TYPE_MAP[_normalizeImportedWorkType(v)] !== undefined) return null;
  const r = v.replace(/^N[\/,·+]?/i, '').replace(/[\/,·+]?\(?N\)?$/i, '');
  if (!r || r === v) return null;
  const k = WORK_TYPE_MAP[_normalizeImportedWorkType(r)];
  return (k && k !== 'skip' && k !== 'nocount') ? r : null;
}
// 엑셀 부서 칸 위치로 부서 이동 찾기(10-27 사용자 '엑셀에서 양기태가 VW 쪽에 있으면 이 기간부터 그 부서로'). 이름 위 부서 병합 헤더(VW·CG/3D/XR·PJ·SPORTS·조근)가 그 사람 부서.
// CG/3D/XR 묶음은 CG·XR·PJ·SPORTS 누구든 그대로(열만으론 구분 불가), 조근 헤더가 따로 없으면 VW 묶음 속 조근원도 그대로. 적용 전 미리보기에서 빼고 고를 수 있음
function _xlHeaderDept(h, hasJogeun) {
  const u = String(h || '').toUpperCase().replace(/\s+/g, '');
  if (!u) return null;
  const vw = /VW/.test(u), cg = /CG|3D|XR/.test(u), jg = /조근/.test(u);
  if (/SPORTS|스포츠/.test(u)) return { to: 'SPORTS', ok: ['SPORTS'] };
  if (/P\.?J|PROJECT/.test(u)) return { to: 'PROJECT', ok: ['PROJECT', 'XR'] };
  if (vw && !cg) return { to: 'VW', ok: (jg || !hasJogeun) ? ['VW', '조근'] : ['VW'] };   // 'VW 11명 / 조근 2명' = VW 묶음 안에 조근원
  if (cg && !vw) return { to: 'CG', ok: ['CG', 'XR', 'PROJECT', 'SPORTS'] };
  if (jg && !vw && !cg) return { to: '조근', ok: ['조근'] };
  return null;
}
function _xlDeptMoves(cols, start, end) {
  if (!start) return [];
  // 지난 시트(이번 기간이 오늘 전에 끝남)는 안 봄 — 옛 엑셀 위치로 지금 부서가 되돌아가지 않게
  if (end && typeof _todayStr === 'function' && end < _todayStr()) return [];
  const hasJ = cols.some(c => { const u = String(c.header || '').toUpperCase(); return /조근/.test(u) && !/VW|CG|3D|XR/.test(u); }), out = [];
  cols.forEach(({ name, header }) => {
    const g = _xlHeaderDept(header, hasJ); if (!g) return;
    const s = (data.staff || []).find(x => x.name === name); if (!s || s.active === false || s.dept === '팀장') return;
    const cur = (typeof deptOn === 'function') ? deptOn(s, start) : s.dept; if (!cur || g.ok.includes(cur) || out.some(m => m.id === s.id)) return;
    out.push({ id: s.id, name, from: cur, to: g.to, start });
  });
  return out;
}
// 고른 부서 이동을 그 기간 첫날부터 예약(직원 관리의 부서 이동 예약과 같은 deptSchedule) — 오늘이 지났으면 지금 부서도 바로, 오늘 이후 근무 목록도 새 부서로(_deptMoveLists)
function _xlApplyDeptMoves(moves) {
  let n = 0;
  (moves || []).forEach(m => {
    const p = staffById(m.id); if (!p || deptOn(p, m.start) === m.to) return;
    const old = { dept: p.dept, deptSchedule: Array.isArray(p.deptSchedule) ? p.deptSchedule.map(h => ({ start: h.start, dept: h.dept })) : undefined };
    const h = (p.deptSchedule || []).filter(x => x && x.start !== m.start);
    h.push({ start: m.start, dept: m.to });
    p.deptSchedule = h.sort((a, b) => a.start < b.start ? -1 : 1);
    _deptApplyDue(data);
    if (typeof _deptMoveLists === 'function') _deptMoveLists(p, old);
    n++;
  });
  return n;
}
// ---- 이미지(AI) 처리 ----
function handleImgFile(input) {
  const file = input.files[0]; if (!file) return;
  _imgMediaType = file.type || 'image/jpeg';
  const reader = new FileReader();
  reader.onload = e => {
    _imgBase64 = e.target.result.split(',')[1];
    document.getElementById('img-preview').src = e.target.result;
    document.getElementById('img-preview').style.display = 'block';
    document.getElementById('img-drop-label').style.display = 'none';
  };
  reader.readAsDataURL(file);
}
function handleImgDrop(e) {
  e.preventDefault();
  document.getElementById('img-drop-zone').style.borderColor = '';
  const file = e.dataTransfer.files[0]; if (!file) return;
  const dt = new DataTransfer(); dt.items.add(file);
  document.getElementById('img-file-input').files = dt.files;
  handleImgFile(document.getElementById('img-file-input'));
}
async function analyzeScheduleImage() {
  const apiKey = document.getElementById('img-api-key').value.trim();
  if (!apiKey) { toast('API Key를 입력하세요','error'); return; }
  if (!_imgBase64) { toast('이미지를 먼저 업로드하세요','error'); return; }
  localStorage.setItem('nd_gemini_key', apiKey);
  const btn = document.getElementById('img-analyze-btn');
  btn.textContent = '⏳ 분석 중...'; btn.disabled = true;
  document.getElementById('img-result-area').style.display = 'none';
  document.getElementById('img-apply-btn').style.display = 'none';
  try {
    const staffNames = (data.staff||[]).map(s=>s.name).join(', ');
    const prompt = `이 근무표 이미지를 분석해서 JSON으로 반환해주세요.

등록된 직원 이름 목록: ${staffNames}

규칙:
- 각 날짜(date: "YYYY-MM-DD")별로 직원별 근무유형을 추출
- 연도와 월은 이미지의 제목에서 추출 (예: "2026년 6월")
- 근무유형 코드: 정근, 신휴가, Jr.휴가, 출장, Jr.캠프, AI 교육, 당직, VW대, 8데스크(=8데A), 5데스크(=8데B), 오전데스크, 조근, 8진, 뉴오(=오전), 일근, 데스크, CG
- 이미지에서 셀 내용이 "정근"이면 workType을 "정근"으로, "신휴가"이면 "신휴가"로 등 그대로 사용
- 빈 셀(근무 없음)은 포함하지 마세요
- 등록된 직원 목록에 없는 이름은 unknownNames 배열에 추가

반드시 아래 JSON 형식으로만 응답하세요 (다른 텍스트 없이):
{"year":2026,"month":6,"unknownNames":[],"schedule":[{"date":"2026-06-01","entries":[{"name":"홍길동","workType":"정근"}]}]}`;

    const MODELS = ['gemini-2.0-flash','gemini-1.5-flash','gemini-1.5-pro','gemini-pro-vision'];
    const body = JSON.stringify({
      contents: [{ parts: [
        { inline_data: { mime_type: _imgMediaType, data: _imgBase64 } },
        { text: prompt }
      ]}],
      generationConfig: { temperature: 0, maxOutputTokens: 8192 }
    });
    let rawText = '', lastErr = '';
    for (const model of MODELS) {
      btn.textContent = `⏳ 시도 중 (${model})...`;
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body
        });
        const resp = await res.json();
        if (!res.ok) { lastErr = resp.error?.message || res.statusText; continue; }
        rawText = resp.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (rawText) break;
      } catch(e) { lastErr = e.message; }
    }
    if (!rawText) throw new Error('모든 모델 시도 실패. 마지막 오류: ' + lastErr);
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('JSON 파싱 실패: ' + rawText.substring(0, 200));
    _imgParsedData = JSON.parse(jsonMatch[0]);
    _renderImgResult(_imgParsedData);
  } catch(e) {
    toast('분석 실패: ' + e.message, 'error');
    document.getElementById('img-result-content').innerHTML = `<div style="color:#d65a52;font-size:12px;line-height:1.6;">오류: ${e.message}<br><br>💡 <b>이미지 대신 엑셀 파일 탭을 이용하면 API 키 없이 바로 가져올 수 있습니다.</b></div>`;
    document.getElementById('img-result-area').style.display = 'block';
  } finally {
    btn.textContent = '🔍 AI 분석하기'; btn.disabled = false;
  }
}
function _renderImgResult(parsed) {
  const area = document.getElementById('img-result-area');
  const content = document.getElementById('img-result-content');
  const totalEntries = (parsed.schedule||[]).reduce((s,d)=>s+d.entries.length,0);
  const days = (parsed.schedule||[]).length;
  let html = `<div style="background:var(--surface2);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:12px;">
    <b>${parsed.year}년 ${parsed.month}월</b> — ${days}일, ${totalEntries}개 근무 항목 추출됨
  </div>`;
  if (parsed.unknownNames?.length) {
    html += `<div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:12px;color:#92400e;">
      <b>⚠️ 미등록 인원 ${parsed.unknownNames.length}명:</b> ${parsed.unknownNames.join(', ')}<br>
      <span style="font-size:11px;">적용 시 등록 팝업이 표시됩니다.</span>
    </div>`;
  }
  if (parsed.deptMoves?.length) {   // 엑셀 부서 칸 위치가 지금 부서와 다른 사람 → 그 기간 첫날부터 부서 이동(뺄 사람은 체크 해제)
    const _md = ds => { const p = parseDateStr(ds); return `${p.m}/${p.d}`; };
    html += `<div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:12px;">
      <b>부서 이동 ${parsed.deptMoves.length}명</b> <span style="color:var(--muted);font-size:11px;">엑셀 부서 칸 기준 · 적용하면 ${_md(parsed.deptMoves[0].start)}부터 옮겨요</span>
      ${parsed.deptMoves.map((m, i) => `<label style="display:flex;align-items:center;gap:6px;margin-top:6px;cursor:pointer;"><input type="checkbox" id="xl-dm-${i}" checked> <b>${m.name}</b> ${m.from} → ${m.to}</label>`).join('')}
    </div>`;
  }
  // 샘플 미리보기 (최대 5일)
  html += `<div style="font-size:11px;color:var(--muted);margin-bottom:6px;">미리보기 (최대 5일)</div>`;
  const preview = parsed.schedule.slice(0,5);
  preview.forEach(day => {
    const {y,m,d,date} = parseDateStr(day.date);
    const dow = ['일','월','화','수','목','금','토'][date.getDay()];
    html += `<div style="margin-bottom:6px;"><span style="font-size:11px;font-weight:700;color:var(--text);">${m}/${d}(${dow})</span> `;
    html += day.entries.map(e=>`<span style="font-size:11px;padding:1px 6px;border-radius:8px;background:var(--surface2);margin-right:3px;">${e.name}<span style="color:var(--muted);margin-left:2px;">${e.workType}</span></span>`).join('');
    html += `</div>`;
  });
  if (parsed.schedule.length > 5) html += `<div style="font-size:11px;color:var(--muted);">... 외 ${parsed.schedule.length-5}일</div>`;
  content.innerHTML = html;
  area.style.display = 'block';
  document.getElementById('img-apply-btn').style.display = 'block';
}

function _isVw2(entry,id) { return _isLearnText(entry?.customCells?.[id]?.text); }
// VW2·VW②·정근② = 배우는 중(인원 X). 정근② = 부서 옮기고 배우는 기간의 엑셀 표기(11-05 사용자, 양기태 11/2~13)
function _isLearnText(t) { return !!_learnKind(t); }
// 배우는 중 종류: 'vw'(VW2·정근2) | 'cg'(CG2, 11-10 사용자 — VW2 와 같은 방식: 칸에만 보이고 인원 수엔 안 셈) | ''
function _learnKind(t) { const k = _normalizeImportedWorkType(t).toUpperCase(); return (k === 'VW2' || k === '정근2') ? 'vw' : k === 'CG2' ? 'cg' : ''; }
// 손입력 배우는 중 칸의 색(VW2=VW 색, CG2=CG 색) | null
function _learnStyle(entry,id) { const k = _normalizeImportedWorkType(entry?.customCells?.[id]?.text).toUpperCase(); return k === 'CG2' ? {bg:'var(--cg-bg)',color:'var(--cg-light)'} : k === 'VW2' ? {bg:'var(--vw-bg)',color:'var(--vw-light)'} : null; }   // 정근2 등은 칸에 저장된 색 그대로
// 홈 목록 쪽: VW2=VW, CG2=CG, 정근2=그 사람 그날 부서(CG·XR 이면 CG)
function _learnKindFor(t,id,ds) { const k = _learnKind(t); if (k && _normalizeImportedWorkType(t).toUpperCase() === '정근2') { const d = String((typeof deptOn==='function'&&deptOn(staffById(id),ds))||'').toUpperCase(); return (d === 'CG' || d === 'XR') ? 'cg' : 'vw'; } return k; }
function _normalizeImportedWorkType(value,keepNum){return String(value||'').replace(/\s+/g,'').replace(/[①-⑨]/g,c=>keepNum?c:String(c.charCodeAt(0)-0x245F)).replace(/^jr[.．]?/i,'Jr.').replace(/^ai교육$/i,'AI 교육');}   // 동그라미 숫자(VW②·뉴.오①·8진②)는 보통 숫자로 읽음(10-27) — keepNum 이면 칸에 보일 글자라 그대로 둠(사용자: 작성소에도 그 번호를 붙여서)
const WORK_TYPE_MAP = {
  '정근': 'work', '신휴가': 'leave', 'Jr.휴가': 'leave', '출장': 'offsite', 'Jr.캠프': 'offsite', 'AI 교육': 'offsite', '당직': 'danjik',
  'VW데': 'vw-desk', '데스크': 'desk-auto',
  'VW대': 'vw-sub', 'VW대체': 'vw-sub', 'VW대체자': 'vw-sub',
  'CG대': 'cg-sub', 'CG대체': 'cg-sub', 'CG대체자': 'cg-sub',
  '8데스크': 'desk8', '8데스': 'desk8', '5데스크': 'desk5', '5데스': 'desk5',
  '8데A': 'desk8', '8데a': 'desk8', '8데B': 'desk5', '8데b': 'desk5',   // 12-20 새 이름(8데스 → 8데A, 5데스 → 8데B)
  '오전데스크': 'ojende', '오전데': 'ojende', '오데': 'ojende', '오데/반차': 'ojende',
  '조근': 'jogeun', '8진': '8jin', '8진1': '8jin', '8진2': '8jin2', '8진②': '8jin2',
  '뉴오': 'newsoh', '뉴.오': 'newsoh', '뉴오1': 'newsoh', '뉴.오1': 'newsoh',
  '뉴오2': 'newsoh2', '뉴.오2': 'newsoh2', '뉴오②': 'newsoh2',
  '오전': 'newsoh', '오전1': 'newsoh', '오전2': 'newsoh2',   // 12-20 엑셀 새 이름(뉴.오 → 오전). 오전데·오데는 그대로 오전데스크
  '일근': 'ilgeun',
  'XR': 'work', '정': 'work',
  'N': 'nocount',   // 신입 적응 기간 등 — 칸에 N으로 보이고 총인원(엑셀 합계)에는 안 셈
  '경조': 'leave', '공가': 'leave',
  '교육': 'offsite', '면접관': 'offsite', '대의원': 'offsite', '주.캠': 'offsite', 'NDS': 'offsite',
  '오전8데': 'ojende8', '오전8데스': 'ojende8', '오전8데A': 'ojende8', '오전8데a': 'ojende8',
  // 부서명 라벨 = "그 부서에서 근무". 같은 부서면 정근, 타부서 사람이면 대체로 자동 표시(cg.workers/vw.workers).
  'CG': 'cg-sub', 'VW': 'vw-sub', 'VW1': 'vw-sub', 'VW2': 'vw2', 'vw2': 'vw2', '정근2': 'vw2', 'CG2': 'cg2', 'cg2': 'cg2',
  '당직2': 'danjik2',   // 당직2 = 당직 배우는 사람(11-29 사용자, 12월 초판 당직1 + 당직2) — 빨간 당직 칸, 다음 날 퇴근, 인원 X
  '조근2': 'jo2', '일근2': 'il2',   // 2 붙은 근무(11-10) = 칸에만 보이고 근무 인원엔 안 셈(8진2·뉴.오2 는 진짜 두 번째 근무라 따로)   // VW2(VW②) = 배우는 중(깍두기) — 칸에만 보이고 인원 수엔 안 셈
  '당직1': 'danjik', '일근1': 'ilgeun', '조근1': 'jogeun', '정근1': 'work',   // 1 붙은 근무 = 그 근무(8진1·뉴.오1 처럼, 11-29 점검: 12월 초판 '당직1'이 빨간 당직)
  '휴무': 'rest', '퇴근빵': 'rest',   // 쉬는 날(휴가 아님) — 칸엔 엑셀 글자, 근무일·인원 X(11-29 점검: 12월 초판 엑셀 주황 글자)
  // 당직 지정 시 자동 계산되는 항목 → 가져오기에서 무시
  '퇴근': 'skip', '당직퇴근': 'skip', '비번': 'skip', '당직비번': 'skip'
};
// 엑셀 칸 글자 → 근무 종류. 칸 위 그림 번호(①②)는 '그날 몇 번째'(엑셀 합계는 글자만 셈, 11-29 점검): 일근①② = 둘 다 일근(손으로 친 '일근2'=안 셈과 다름),
//  표에 없는 'X①'(데스크①·5데스② …) = X. 8진②·뉴.오②(두 번째 자리)·VW②·정근②(배우는 중)는 표에 있는 그대로
function _importWorkKind(t) {
  const s = String(t || ''), k = WORK_TYPE_MAP[_normalizeImportedWorkType(s)];
  if (!/[①-⑨]\s*$/.test(s)) return k;
  const base = _normalizeImportedWorkType(s.replace(/[①-⑨]\s*$/, ''));
  if ((base === '일근' || k === undefined) && WORK_TYPE_MAP[base] !== undefined) return WORK_TYPE_MAP[base];
  return k;
}

// 예전 가져오기가 남긴 '이름:글자(수동입력 필요)' 중 지금은 아는 글자는 안 보이게(저장 값은 그대로)
//  entry 를 주면 그 사람이 그날 실제로 들어가 있을 때만 숨김(11-29 점검: 11/28 가져온 12월은 일/CG·일/데·당직1 이 비고에만 있고 배정은 없음 → 다시 가져오거나 손으로 넣을 때까지 알림 유지). 휴무처럼 넣을 자리가 없는 글자는 숨김
function _notesShown(n,entry){ return String(n||'').replace(/(?:^|,\s*)([^,:]+):([^,()]+)\(수동입력 필요\)/g,(m,nm,t)=>{
  const k=_importWorkKind(t), cb=!k&&typeof _dutyCombo==='function'&&_dutyCombo(t);
  if(!k&&!cb) return m;   // 아직 모르는 글자
  if(!entry||k==='rest'||k==='skip') return '';
  const s=(data.staff||[]).find(x=>x.name===nm.trim());
  return (!s||_entryHas(entry,s.id))?'':m;
}).replace(/^,\s*/,''); }
// 그 사람이 그날 칸에 무엇으로든 들어가 있나(역할 자리·명단·손입력 칸)
function _entryHas(e,id){
  if(!e||!id) return false;
  if([e.ilgeun,e.ilgeun2,e.danjik,e.danjik2,e.weekday8jin,e.weekday8jin2,e.weekend8jin,e.weekend8jin2,e.newsOh,e.newsOh2,e.morningDesk,e.satMorning,e.vw?.desk,e.cg?.desk8,e.cg?.desk5].includes(id)) return true;
  return [e.vw?.workers,e.cg?.workers,e.xr,e.project,e.sports,e.restWorkers,e.jogeunExtra,e.jogeunEdu].some(a=>(a||[]).includes(id))||!!e.customCells?.[id]?.text;
}

function applyImageSchedule() {
  if (!_imgParsedData) return;
  _unknownNames = _imgParsedData.unknownNames || [];
  if (_unknownNames.length) {
    _showUnknownStaffPopup(_unknownNames);
  } else {
    _doApplyImageSchedule([]);
  }
}
// 모르는 이름과 한 글자만 다른 지금 직원(엑셀 오타 후보, 11-29: 12월 초판 '한민희' = 현민희) — 고르기만 권함, 저절로 잇지 않음(이소정·이종정처럼 진짜 다른 사람도 있음)
function _xlSimilarStaff(name) {
  const n = [...String(name||'')];
  return (data.staff||[]).filter(s => s.active !== false && s.name && s.name !== name && [...s.name].length === n.length && [...s.name].filter((ch,i) => ch !== n[i]).length === 1);
}
// 고른 연결대로 가져온 이름을 기존 직원 이름으로 바꿈 → 연결한 이름 Set
function _xlLinkNames() {
  const linked = new Set();
  (_unknownNames||[]).forEach(name => {
    const to = document.getElementById('un-link-'+name)?.value; if (!to) return;
    (_imgParsedData.schedule||[]).forEach(d => (d.entries||[]).forEach(e => { if (e.name === name) e.name = to; }));
    _imgParsedData.staffNames = (_imgParsedData.staffNames||[]).map(n => n === name ? to : n);
    linked.add(name);
  });
  return linked;
}
function _showUnknownStaffPopup(names) {
  let html = names.map(name => { const sim = _xlSimilarStaff(name); return `
    <div style="margin-bottom:10px;padding:8px;border:1px solid var(--border);border-radius:8px;">
    <div style="display:flex;align-items:center;gap:8px;">
      <span style="font-weight:600;font-size:13px;min-width:70px;">${name}</span>
      <select class="form-select" id="un-dept-${name}" style="flex:1;font-size:12px;">
        <option value="VW">VW</option><option value="CG" selected>CG</option>
        <option value="조근">조근</option><option value="XR">XR</option>
        <option value="PROJECT">PROJECT</option><option value="SPORTS">SPORTS</option>
      </select>
      <select class="form-select" id="un-type-${name}" style="flex:1;font-size:12px;">
        <option value="employee">직원</option>
        <option value="freelancer">프리랜서</option>
      </select>
      <label style="font-size:12px;white-space:nowrap;"><input type="checkbox" id="un-skip-${name}"> 건너뜀</label>
    </div>${sim.length ? `
    <div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--muted);">
      <span style="white-space:nowrap;">비슷한 이름이 있어요</span>
      <select class="form-select" id="un-link-${name}" style="flex:1;font-size:12px;">
        <option value="">새 직원으로 등록</option>
        ${sim.map(s => `<option value="${s.name}">${s.name}(${s.dept}) 와 같은 사람 — 엑셀 오타</option>`).join('')}
      </select>
    </div>` : ''}
    </div>`; }).join('');
  document.getElementById('unknown-staff-list').innerHTML = html;
  document.getElementById('unknown-staff-modal').style.display = 'flex';
}
function registerUnknownStaff() {
  const skip = [], linked = _xlLinkNames(); let added = 0;
  _unknownNames.forEach(name => {
    if (linked.has(name)) return;   // 기존 직원으로 연결 → 등록 안 함
    if (document.getElementById('un-skip-'+name)?.checked) { skip.push(name); return; }
    const dept = document.getElementById('un-dept-'+name)?.value || 'CG';
    const type = document.getElementById('un-type-'+name)?.value || 'employee';
    const newId = Date.now().toString(36)+Math.random().toString(36).substr(2,4);
    data.staff.push({id:newId,name,dept,deskPriority:null,morningDeskPriority:null,canDanjik:false,canSatMorning:false,canIlgeun:false,canVW:false,canCG:true,can3D:false,canNewsOh:false,canWeekend8jin:false,canWeekday8jin:false,active:true,availableDays:[],employmentType:type});
    added++;
  });
  if (added) saveData(data);
  document.getElementById('unknown-staff-modal').style.display = 'none';
  _doApplyImageSchedule(skip);
  toast('등록 완료 후 근무표에 적용했습니다','success');
}
function skipUnknownStaff() {
  const linked = _xlLinkNames();   // 연결을 고른 이름은 건너뛰지 않고 그 직원으로
  document.getElementById('unknown-staff-modal').style.display = 'none';
  _doApplyImageSchedule(_unknownNames.filter(n => !linked.has(n)));
}
// 엑셀 원문은 계산된 근무와 별도로 보존한다. 이후 수동 수정/교환된 셀은 현재 배정을 표시한다.
function _importCellSignature(entry,id,leaves) {
  const roles={};
  Object.keys(entry||{}).sort().forEach(key=>{
    if(['importedCells','notes','leaveLabels'].includes(key)) return;
    const v=entry[key];
    if(Array.isArray(v)){if(v.includes(id))roles[key]=true;}
    else if(v && typeof v==='object'){
      const own={};Object.keys(v).sort().forEach(k=>{if(k===id)own[k]=v[k];else if(v[k]===id || (Array.isArray(v[k])&&v[k].includes(id)))own[k]=true;});
      if(Object.keys(own).length)roles[key]=own;
    } else if(v===id)roles[key]=true;
  });
  roles.leave=(leaves||[]).includes(id);
  return JSON.stringify(roles);
}
function _importCellDisplay(entry,id,leaves) {
  const cell=entry?.importedCells?.[id];
  if(!cell || cell.signature!==_importCellSignature(entry,id,leaves)) return null;
  let text=cell.text; const type=_importWorkKind(text);
  if(type==='danjik'&&entry.danjik===id&&entry.danjik2&&_normalizeImportedWorkType(text)==='당직') text='당직1';   // 엑셀 '당직' 날에 당직2(배우는 사람)를 손으로 넣으면 당직1로(11-29)
  let bg='',color='var(--muted)',fw='500';
  const palette={nocount:['var(--surface2)','var(--muted)'],ojende8:['','#436bb5'],danjik:['#d65a52','#fff'],danjik2:['#d65a52','#fff'],jogeun:['var(--r-jogeun-bg)','var(--r-jogeun-fg)'],ilgeun:['var(--r-ilgeun-bg)','var(--r-ilgeun-fg)'],offsite:['#ffc1df','#000000'],'vw-sub':['var(--vw-bg)','var(--vw-light)'],vw2:['var(--vw-bg)','var(--vw-light)'],cg2:['var(--cg-bg)','var(--cg-light)'],dj2:['#fdf0ef','#d65a52'],jo2:['var(--r-jogeun-bg)','var(--r-jogeun-fg)'],il2:['var(--r-ilgeun-bg)','var(--r-ilgeun-fg)'],'cg-sub':['var(--cg-bg)','var(--cg-light)'],newsoh:['var(--r-news-bg)','var(--r-news-fg)'],newsoh2:['var(--r-news2-bg)','var(--r-news2-fg)']};
  if(palette[type]) [bg,color]=palette[type];
  if(_normalizeImportedWorkType(text).toUpperCase()==='정근2'){ bg='var(--surface2)'; color='var(--text)'; }   // 정근② = 부서 상관없이 회색(손으로 넣은 정근2와 같게, 11-29 점검)
  if(type==='rest') color='#c79a5e';   // 휴무·퇴근빵 = 엑셀처럼 휴가색 글자
  else if(!type&&typeof _dutyCombo==='function'){ const cp=_dutyCombo(text); if(cp&&COMBO_BASE[cp[0]]){ bg=COMBO_BASE[cp[0]].bg; color=COMBO_BASE[cp[0]].color; } }   // 복합 근무(일/데 등) = 역할(일근) 색
  if(type==='leave')color='#c79a5e';
  if(type==='8jin'||type==='8jin2')color='#d65a52';
  if(['desk8','vw-desk','desk-auto'].includes(type))color='#6366f1';
  if(type==='desk5')color='#4a9fbd';
  if(type==='ojende')color='#436bb5';
  if(/^(퇴근|당직퇴근)$/.test(text)){bg='var(--r-exit-bg)';color='var(--r-exit-fg)';}
  if(cell.gray){bg='#d9d9d9';color='#333333';}   // 회색 바탕 = 특별 작업(총인원 제외)
  if(cell.pink){bg='#ffc1df';color='#000000';}   // 분홍 바탕 = 출장·교육·기타(총인원 제외, 글자는 엑셀 그대로)
  if(cell.lav){bg='#ccccff';color='#333333';fw='700';}   // 연보라 바탕 = 근무자로 안 셈(11-28, 글자는 엑셀 그대로)
  if(text && (type!=='work'||cell.pink))fw='700';
  const count=!!text && text!=='-' && text!=='0' && type!=='leave' && type!=='rest' && !/^(비번|당직비번)$/.test(text);
  return {text,bg,color,fw,count};
}
// 그날 VW에서 배우는 사람 — 인원엔 안 세고 홈 VW 목록에만 나옴. 엑셀 칸(손댄 칸 제외)과 손입력 칸 둘 다 봄(이미 가져온 11/2~13은 엑셀 칸에만 있음)
function _vwLearnerIds(entry,ds,kind='vw'){   // kind 'cg' = CG2(홈 CG 목록, 11-10)
  const lv=data.newLeaves?.[ds]||[], ids=new Set();
  Object.keys(entry?.customCells||{}).forEach(id=>{ if(_learnKindFor(entry.customCells[id]?.text,id,ds)===kind) ids.add(id); });
  Object.keys(entry?.importedCells||{}).forEach(id=>{ const c=_importCellDisplay(entry,id,lv); if(c&&_learnKindFor(c.text,id,ds)===kind) ids.add(id); });
  return [...ids].filter(id=>!lv.includes(id));
}
function _importCellHTML(text){return String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

function _doApplyImageSchedule(skipNames) {
  if (!_imgParsedData) return;
  const skipSet = new Set(skipNames);
  if (!data.draft.schedule) data.draft.schedule = {};
  let applied = 0;
  if (!data.draft.newLeaves) data.draft.newLeaves = {};
  // 엑셀에 열(데이터)이 있는 사람 이름 집합 — 조근 휴무 판정에 사용(열 자체가 없는 사람은 건드리지 않음)
  const _impNames = new Set();
  (_imgParsedData.schedule||[]).forEach(d=>(d.entries||[]).forEach(e=>_impNames.add(e.name)));
  // 엑셀 부서 칸 기준 부서 이동(미리보기에서 체크한 사람만) — 날짜별 부서(deptOn)를 쓰는 아래 배정보다 먼저
  const _movedN = (typeof _xlApplyDeptMoves !== 'function') ? 0 : _xlApplyDeptMoves((_imgParsedData.deptMoves||[]).filter((m,i)=>{ const cb=document.getElementById('xl-dm-'+i); return !cb || cb.checked; }));
  (_imgParsedData.schedule||[]).forEach(day => {
    const ds = day.date;
    // 파싱된 날짜는 기존 내용을 비우고 새로 덮어씀 (재파싱 시 누적 방지)
    data.draft.schedule[ds] = { vw:{workers:[],desk:null}, cg:{workers:[],desk8:null,desk5:null}, danjik:null, jogeunSubs:{}, satMorning:null, ilgeun:null, project:[], sports:[], xr:[], notes:'' };
    delete data.draft.newLeaves[ds];
    const entry = data.draft.schedule[ds];
    if (day.note) entry.notes = day.note;   // 엑셀 비고(8뉴스 진입·편성 길이)
    const _cmbLater = [];   // 복합 근무는 그날 다른 칸을 다 넣은 뒤에(아래)
    day.entries.forEach(({name, workType, gray, pink, lav}) => {
      if (skipSet.has(name)) return;
      const s = (data.staff||[]).find(x=>x.name===name);
      if (!s) return;
      const dOn = (typeof deptOn==='function') ? deptOn(s, ds) : (s.dept||'');   // 시점부서(부서이동 예약 반영) — 기준부서 s.dept 대신 사용
      const shown = _normalizeImportedWorkType(workType, true);   // 칸에 보일 글자(엑셀 번호 ①② 그대로)
      workType = _normalizeImportedWorkType(workType);
      const wt = _importWorkKind(shown);   // 그림 번호 규칙 포함(일근①② = 일근)
      if (wt === 'skip') return;   // 당직퇴근·비번 등 자동 계산 항목은 가져오지 않음
      if (pink && wt !== 'leave') {
        // 분홍 바탕(출장·교육·기타, 10-27 사용자): 무슨 글자든 엑셀에 적힌 그대로 분홍 칸으로, 근무 목록엔 안 넣음 = 인원 집계 제외(특수 근무 '출장 · 교육 · 기타'와 같음)
        if (!entry.customCells) entry.customCells = {};
        entry.customCells[s.id] = {text:shown, bg:'#ffc1df', color:'#000000'};
        applied++; return;
      }
      if (lav && wt !== 'leave' && wt !== 'skip') {
        // 연보라 바탕(11-28 사용자): 무슨 근무든 칸엔 엑셀 글자 그대로(연보라), 근무 목록엔 안 넣음 = 근무자로 안 셈(특수 근무 '정근 · 집계 제외'와 같은 계산)
        if (!entry.customCells) entry.customCells = {};
        entry.customCells[s.id] = {text:shown, bg:'#ccccff', color:'#333333', excl:true};
        applied++; return;
      }
      // 복합 근무(11-28) '일/데'·'일/CG'·'일/VW' 등 — 한 칸에 두 근무, 근무 인원에 셈(엑셀 합계 수식과 같게). 칸 글자는 아래 importedCells 가 엑셀 그대로
      //  그림 번호 붙은 '일/CG②'도(번호는 _comboParse 가 뗌). 같은 날 일근·8진 칸을 먼저 넣고 맨 뒤에(다른 사람 일근·8진·뉴.오 자리를 덮지 않게 — 11-29 점검)
      const _combo = (wt === undefined && typeof _dutyCombo === 'function') ? _dutyCombo(shown) : null;
      if (_combo) { _cmbLater.push([s.id, _combo, typeof _combo2nd === 'function' && !!_combo2nd(shown)]); applied++; return; }
      if (wt === undefined) {      // 매핑 안 된 표기(면접관 등) → 자동 배정 않고 메모에 '수동입력 필요' 기록
        entry.notes = (entry.notes ? entry.notes + ', ' : '') + `${name}:${workType}(수동입력 필요)`;
        applied++; return;
      }
      if (gray && (wt === 'work' || wt === 'nocount')) {
        // 회색 바탕(특별 작업으로 따로 빼 둔 사람): 칸에는 그 글자를 회색으로, 총인원(근무자 명단)에는 넣지 않음
        if (!entry.customCells) entry.customCells = {};
        entry.customCells[s.id] = {text:shown, bg:'#d9d9d9', color:'#333333', excl:true};
        applied++; return;
      }
      if (wt === 'leave') {
        if (!data.draft.newLeaves) data.draft.newLeaves = {};
        if (!data.draft.newLeaves[ds]) data.draft.newLeaves[ds] = [];
        if (!data.draft.newLeaves[ds].includes(s.id)) data.draft.newLeaves[ds].push(s.id);
        if(workType!=='신휴가'){if(!entry.leaveLabels)entry.leaveLabels={};entry.leaveLabels[s.id]=workType;}   // Jr.휴가·경조·공가 등은 그 이름으로 표시
      } else if (wt === 'offsite') {
        if(!entry.customCells)entry.customCells={};
        entry.customCells[s.id]={text:shown,bg:'#ffc1df',color:'#000000'};
      } else if (wt === 'danjik') {
        entry.danjik = s.id;
      } else if (wt === 'danjik2') {
        entry.danjik2 = s.id;   // 당직 배우는 사람(당직1과 같이)
      } else if (wt === 'desk8') {
        if (!entry.cg.workers.includes(s.id)) entry.cg.workers.push(s.id);
        entry.cg.desk8 = s.id;
      } else if (wt === 'desk5') {
        if (!entry.cg.workers.includes(s.id)) entry.cg.workers.push(s.id);
        entry.cg.desk5 = s.id;
      } else if (wt === 'vw-desk') {
        if (!entry.vw.workers.includes(s.id)) entry.vw.workers.push(s.id);
        entry.vw.desk = s.id;
      } else if (wt === 'desk-auto') {
        // 그냥 '데스크' — 직원 부서로 판별: VW 직원이면 VW데스크, 그 외(CG 등)는 8데스 (토·일 포함)
        if ((dOn||'').toUpperCase()==='VW') {
          if (!entry.vw.workers.includes(s.id)) entry.vw.workers.push(s.id);
          entry.vw.desk = s.id;
        } else {
          if (!entry.cg.workers.includes(s.id)) entry.cg.workers.push(s.id);
          entry.cg.desk8 = s.id;
        }
      } else if (wt === 'nocount') {
        // N 등 — 칸에는 보이되 총인원(근무자 명단)에는 넣지 않음
        if (!entry.customCells) entry.customCells = {};
        entry.customCells[s.id] = {text:shown, bg:'var(--surface2)', color:'var(--muted)', excl:true};
      } else if (wt === 'ojende8') {
        // 오전데 + 8데스를 한 사람이 함께(1·2순위 데스크가 모두 없을 때)
        entry.morningDesk = s.id;
        if (!entry.cg.workers.includes(s.id)) entry.cg.workers.push(s.id);
        entry.cg.desk8 = s.id;
      } else if (wt === 'ojende') {
        entry.morningDesk = s.id;
        _brushAddWorker(entry, s.id, dOn || '');   // cg.workers에 넣어야 렌더에서 '오전데'로 표시됨
      } else if (wt === 'cg-sub') {
        // CG 대체자(타부서 사람이 CG 자리) → cg.workers에만 추가(데스크 건드리지 않음). 렌더가 자동으로 'CG'/'CG대' 표시
        if (!entry.cg.workers.includes(s.id)) entry.cg.workers.push(s.id);
      } else if (wt === 'dj2' || wt === 'jo2' || wt === 'il2') {
        const sd = (typeof SPECIAL_DUTIES!=='undefined'&&SPECIAL_DUTIES.find(d => d.key === wt)) || {};   // 당직2·조근2·일근2 — 인원 X
        if (!entry.customCells) entry.customCells = {};
        entry.customCells[s.id] = {text:shown, bg:sd.bg||'var(--surface2)', color:sd.color||'var(--text)'};
      } else if (wt === 'vw2' || wt === 'cg2') {
        // Display this assignment without adding it to staffing headcounts.
        if (!entry.customCells) entry.customCells = {};
        entry.customCells[s.id] = wt === 'cg2' ? {text:shown, bg:'var(--cg-bg)', color:'var(--cg-light)'} : _normalizeImportedWorkType(shown).toUpperCase() === '정근2' ? {text:shown, bg:'var(--surface2)', color:'var(--text)'} : {text:shown, bg:'var(--vw-bg)', color:'var(--vw-light)'};   // 정근2 = 부서 상관없이 회색 바탕(11-10)
      } else if (wt === 'vw-sub') {
        // VW 대체자(타부서 사람이 VW 자리) → vw.workers에만 추가(메인데스크로 만들지 않음)
        if (!entry.vw.workers.includes(s.id)) entry.vw.workers.push(s.id);
      } else if (wt === 'jogeun') {
        // 토요일 조근(직원)→satMorning, 평일 조근 대체(비조근 부서/프리랜서)→jogeunExtra, 평일 조근부서원은 기본 자동
        const _dow = new Date(ds+'T00:00:00').getDay();
        if (_dow===6 && !entry.satMorning) entry.satMorning = s.id;
        if (dOn!=='조근' || _imgParsedData.source==='excel') {
          if (!entry.jogeunExtra) entry.jogeunExtra = [];
          if (!entry.jogeunExtra.includes(s.id)) entry.jogeunExtra.push(s.id);
        }
      } else if (wt === 'ilgeun') {
        // 하루 일근 두 명(엑셀 11월 개편수정 12/6 일근①②, 합계는 둘 다 셈): 일근 칸은 한 자리라 두 번째는 자기 부서 명단으로(한 번만 셈, 11-29 점검)
        if (!entry.ilgeun || entry.ilgeun === s.id) entry.ilgeun = s.id;
        else if (!_ilHolOut(ds)) { _brushAddWorker(entry, s.id, dOn || ''); if (!entry.ilgeun2) entry.ilgeun2 = s.id; }   // 두 번째 일근 표시 ilgeun2(11-29) — 알아보기만(홈·알림·달력이 일근으로), 인원은 명단으로
      } else if (wt === 'rest') {
        // 휴무·퇴근빵 = 쉬는 날(휴가 아님): 칸엔 엑셀 글자(importedCells), 근무 명단엔 안 넣음
        if (!entry.restWorkers) entry.restWorkers = [];
        if (!entry.restWorkers.includes(s.id)) entry.restWorkers.push(s.id);
      } else if (wt === 'newsoh') {
        if (!entry.newsOh) entry.newsOh = s.id;
        else if (entry.newsOh !== s.id && !entry.newsOh2) entry.newsOh2 = s.id;   // 같은 날 두 번째 뉴.오 → 뉴.오2
      } else if (wt === 'newsoh2') {
        entry.newsOh2 = s.id;
      } else if (wt === '8jin') {
        const dow = new Date(ds+'T00:00:00').getDay();
        if (!isWeekdayForm(ds)) { if(!entry.weekend8jin) entry.weekend8jin=s.id; else if(entry.weekend8jin!==s.id&&!entry.weekend8jin2) entry.weekend8jin2=s.id; }   // 주말 틀(토·일, 설·추석) = 주말 8진
        else { if(!entry.weekday8jin) entry.weekday8jin=s.id; else if(entry.weekday8jin!==s.id&&!entry.weekday8jin2) entry.weekday8jin2=s.id; }
      } else if (wt === '8jin2') {
        const dow = new Date(ds+'T00:00:00').getDay();
        if (!isWeekdayForm(ds)) entry.weekend8jin2 = s.id;
        else entry.weekday8jin2 = s.id;
      } else if (wt === 'work') {
        // 부서에 맞는 배열로 배정 (XR→entry.xr, PROJECT→entry.project 등; 브러쉬와 동일 처리)
        _brushAddWorker(entry, s.id, dOn || '');
      }
      applied++;
    });
    // 복합 근무(일/데·8진/CG …): 남이 든 일근·8진·뉴.오·데스크 자리는 안 덮음(keep) — 8진·뉴.오는 두 번째 자리, 일근은 자기 부서 명단(엑셀 합계처럼 둘 다 셈)
    //  (11-29 r4) 역할에 2가 붙은 칸('8진2/CG'·'뉴오2/VW'·'일근2/데')이 같은 역할 첫 보통 칸('8진/VW' 등)보다 앞이고 그 역할 첫째 자리가 비었으면 그 보통 칸 바로 뒤로 —
    //  먼저 넣어 첫째 자리를 받았음(_combo2nd: 처음부터 둘째). 그 밖은 엑셀 차례 그대로(2 표시 칸이 둘째 자리를 뒤 보통 칸보다 먼저 받음)
    const _k1 = r => r === 'ilgeun' ? 'ilgeun' : r === 'newsoh' ? 'newsOh' : (isWeekdayForm(ds) ? 'weekday8jin' : 'weekend8jin');
    const _ord = [], _held = {}, _done = {};
    _cmbLater.forEach(x => { const r = x[1][0];
      if (x[2] && !_done[r] && !entry[_k1(r)] && _cmbLater.some(y => !y[2] && y[1][0] === r)) { (_held[r] ||= []).push(x); return; }
      _ord.push(x); if (!x[2] && !_done[r]) { _done[r] = true; _ord.push(...(_held[r] || [])); delete _held[r]; } });
    Object.values(_held).forEach(h => _ord.push(...h));
    _ord.forEach(([id, parts]) => _dutyComboApply(entry, id, ds, parts, true));
    // 조근 부서: 엑셀 셀이 비어있는 날은 그날 휴무로 명시(가져오기=엑셀 그대로) → 렌더가 자동으로 '조근' 채우는 것 방지.
    //  (엑셀에 값 있으면 그대로: 조근/8진/신휴가 등. 엑셀에 열 자체가 없는 조근원은 건드리지 않음.)
    (function(){
      const _jNames = new Set((day.entries||[]).map(e=>e.name));
      (data.staff||[]).forEach(s=>{
        if (s.active===false) return;
        const _d = (typeof deptOn==='function') ? deptOn(s, ds) : s.dept;
        if (_d !== '조근') return;
        if (_jNames.has(s.name)) return;      // 이 날 엑셀에 값 있음 → 유지
        if (!_impNames.has(s.name)) return;   // 엑셀에 열 자체가 없음 → 건드리지 않음
        if (!entry.restWorkers) entry.restWorkers = [];
        if (!entry.restWorkers.includes(s.id)) entry.restWorkers.push(s.id);
      });
    })();
    if(_imgParsedData.source==='excel'){
      entry.importedCells={};
      const originals=new Map((day.entries||[]).map(e=>[e.name,e.workType]));
      (_imgParsedData.staffNames||[]).forEach(name=>{
        if(skipSet.has(name))return;
        const person=(data.staff||[]).find(p=>p.name===name);if(!person)return;
        const text=_normalizeImportedWorkType(originals.get(name)||'', true);   // 엑셀 번호(①②)까지 그대로 보이게
        const _e=(day.entries||[]).find(e=>e.name===name);
        entry.importedCells[person.id]={text,signature:_importCellSignature(entry,person.id,data.draft.newLeaves[ds])};
        if(_e&&_e.gray) entry.importedCells[person.id].gray=true;   // 회색 바탕(특별 작업) — 표시 색
        else if(_e&&_e.pink&&WORK_TYPE_MAP[_normalizeImportedWorkType(text)]!=='leave') entry.importedCells[person.id].pink=true;   // 분홍 바탕(출장·교육·기타)
        else if(_e&&_e.lav&&!['leave','skip'].includes(WORK_TYPE_MAP[_normalizeImportedWorkType(text)])) entry.importedCells[person.id].lav=true;   // 연보라 바탕(근무자로 안 셈, 11-28)
      });
    }
  });
  // 작성소 범위를 파싱된 날짜 범위로 맞춤 (적용 직후 바로 보이게)
  const _ds = (_imgParsedData.schedule||[]).map(d=>d.date).filter(Boolean).sort();
  if (_ds.length) {
    data.draft.rangeStart = _ds[0];
    data.draft.rangeEnd = _ds[_ds.length-1];
    wsRangeStart = _ds[0]; wsRangeEnd = _ds[_ds.length-1];
    const ss=document.getElementById('ws-start'), ee=document.getElementById('ws-end');
    if(ss) ss.value=_ds[0]; if(ee) ee.value=_ds[_ds.length-1];
  }
  saveData(data);
  closeImageImport();
  renderWorkshopTable();
  toast(`${applied}개 항목이 근무표 초안에 적용되었습니다${_movedN?` · 부서 이동 ${_movedN}명`:''}`, 'success');
}

