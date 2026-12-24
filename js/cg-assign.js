/* [모듈] js/cg-assign.js — CG배정 현황(10-20, PC 사이드바 '근무표' 아래) | 로드 순서 = dashboard.html의 <script> 순서(바꾸지 말 것)
   오늘 출근한 CG 근무자(8데스·5데스 빼고) 카드 + NDS CG의뢰(nds.sbs.co.kr/request-cg)에서 누가 지금 작업 중인지.
   - 근무자 = 홈 'CG 근무자'와 같은 기준(js/home.js): CG 근무 + XR 근무(10-20: XR도 CG 제작을 늘 해서 포함) + CG·XR 부서 8진·뉴오·일근, 휴가·당직/퇴근·조근·오전데 빼고, 8데스·5데스 빼고
     (수습은 여기서만 뺌 — 배정 목록. 홈 인원은 11-29부터 수습도 셈)
   - NDS = 근무표 PC 앱 window.ndApp.ndsCg(오늘) (desktop/nds-cue.js, 공용 계정) — 이 화면을 열어 둔 PC만 20초마다(창이 보일 때만). 웹·옛 앱은 안내만
   - 상태 0002 배정 = 작업 중(파란 빛·깜빡이는 점·'작업 중…'·기자·의뢰/배정 시각), 그 밖 = 대기(회색). 이름은 NDS 디자이너 이름과 근무표 이름이 같아야 맞음
   - 10-20 추가: 프로젝트 인원은 늘 포함, [사람 추가]·카드 ×로 그날만 넣고 빼기(10-21부터 모든 PC 공용 — nd_data 'cgman'.adj, 5초마다 맞춤), 왼쪽 의뢰 ×로 이 PC에서만 숨기기(nd_cga_hide, NDS엔 그대로),
     보완요청은 회색, 새 의뢰(0001)가 생기면 오른쪽 위 알림 카드(ndApp.toast — 1.2.4+, 옛 앱은 화면 아래 토스트)
   - 직접 배정(CG·앵커터치·PT — NDS에 안 올라옴): 카드 오른쪽 클릭 → 배정/완료, 공용 nd_data 'cgman'(아래 _cgm*)
   - 끌어다 놓아 NDS 배정(10-21): 왼쪽 '의뢰'를 사람 카드에 → (10-27~ 확인 창 없이, 알림은 위쪽 토글) 내 NDS 로그인(WISE × N)으로 NDS 에 배정(ndApp.ndsAssign, 앱 1.2.6~)
   - 의뢰 누르면 크게 보기(본문 포함, ndApp.ndsCgDetail) + [인쇄] = NDS [인쇄 → 기본]과 같은 모양, 미리보기 창에서 프린터 골라 바로 인쇄(ndApp.printHtml) — 앱 1.2.7~ */
const CGA_POLL = 20000;
// 카드 누르면 뜨는 사람 팝업(_cgaPersonPop — 그 사람 오늘 한 CG): 10-20 숨김 → 10-22 사용자: 최재영으로 로그인했을 때만
function _cgaPopOn() {
  const u = typeof currentUser !== 'undefined' && currentUser; if (!u) return false;
  const me = (u.staffId && staffById(u.staffId)) || (data.staff || []).find(s => s.name === u.name);
  return String((me && me.name) || u.name || '').replace(/\s/g, '') === '최재영';
}
let _cgaData = null, _cgaErr = '', _cgaBusy = false, _cgaTimer = null, _cgaTick = null, _cgaSeen = null, _cgmTimer = null;
// 그날만 쓰는 이 PC 설정(날짜가 바뀌면 비움): 숨긴 의뢰 id / 넣은·뺀 사람 id
function _cgaLocal(key) { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); if (v && v.day === _cgaToday()) return v; } catch (e) {} return { day: _cgaToday() }; }
function _cgaSave(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
const _cgaEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function _cgaToday() { const n = new Date(); return toDateStr(n.getFullYear(), n.getMonth() + 1, n.getDate()); }
const _cgaHM = v => { const m = /(\d{2}):(\d{2})/.exec(String(v || '')); return m ? `${m[1]}:${m[2]}` : ''; };
function _cgaMin(v) { const t = Date.parse(String(v || '').replace(' ', 'T') + '+09:00'); return isNaN(t) ? null : Math.max(0, Math.round((Date.now() - t) / 60000)); }
function _cgaAgo(m) { if (m == null) return ''; if (m < 1) return '방금'; if (m < 60) return m + '분째'; return Math.floor(m / 60) + '시간 ' + (m % 60) + '분째'; }

// 오늘 CG 근무자: [{ id, name, tag }] — 근무표 순서
function _cgaPeople(ds) {
  const entry = data.schedule && data.schedule[ds]; if (!entry) return [];
  const lv = new Set((data.newLeaves && data.newLeaves[ds]) || []);
  const desk = new Set([entry.cg && entry.cg.desk8, entry.cg && entry.cg.desk, entry.cg && entry.cg.desk5].filter(Boolean));
  const ex = new Set([entry.danjik, entry.danjik2, typeof getDanjikExitStaff === 'function' ? getDanjikExitStaff(ds) : null, typeof getDanjik2After === 'function' ? getDanjik2After(ds, 1) : null, entry.satMorning, entry.morningDesk].filter(Boolean));   // 당직2(배우는 사람, 11-29)도
  const jo = new Set(getStaff('조근').map(x => x.id));
  const dept = id => String(deptOn(staffById(id), ds) || '').toLowerCase();
  const vwW = new Set((entry.vw && entry.vw.workers) || []);
  const out = [], seen = new Set();
  const add = (id, tag, needCgDept) => {
    if (!id || seen.has(id)) return;
    const s = staffById(id); if (!s) return;
    const d = dept(id);
    if (needCgDept ? (d !== 'cg' && d !== 'xr') : (d === 'vw' && vwW.has(id))) return;
    if (desk.has(id) || ex.has(id) || lv.has(id) || jo.has(id) || (typeof isProbation === 'function' && isProbation(s, ds))) return;
    seen.add(id); out.push({ id, name: s.name, tag });
  };
  ((entry.cg && entry.cg.workers) || []).forEach(id => add(id, dept(id) === 'xr' ? 'XR' : dept(id) === 'cg' ? '' : 'CG대체', false));   // 다른 부서 사람은 'CG대체'(11-03 사용자)
  (entry.xr || []).forEach(id => add(id, 'XR', false));   // XR 근무(10-20)
  // 프로젝트 인원은 부서와 상관없이 늘 넣음(10-20) — 휴가·수습만 뺌
  (entry.project || []).forEach(id => { const s = staffById(id); if (!s || seen.has(id) || lv.has(id) || (typeof isProbation === 'function' && isProbation(s, ds))) return; seen.add(id); out.push({ id, name: s.name, tag: 'PROJECT' }); });
  // 11-29 복합 근무: CG·XR 밖 부서(PJ·SPORTS)라도 칸이 복합 근무이고 역할 자리로 CG 인원에 들면 목록에(홈 CG 칩과 같게) — 일근 = VW 사람 빼고, 8진·뉴.오 = 주말·공휴일 PJ
  const off = (w => w === 0 || w === 6)(new Date(ds + 'T00:00:00').getDay()) || !!(data.holidays && data.holidays[ds]);
  const comboCg = id => !!id && typeof _comboCellOf === 'function' && _comboCellOf(entry, id, [...lv]) && (id === entry.ilgeun ? dept(id) !== 'vw' && !(typeof _ilHolOut === 'function' && _ilHolOut(ds)) : off && dept(id) === 'project' && [entry.weekend8jin, entry.weekday8jin, entry.weekend8jin2, entry.weekday8jin2, entry.newsOh, entry.newsOh2].includes(id));
  [['8진', entry.weekend8jin], ['8진', entry.weekday8jin], ['8진', entry.weekend8jin2], ['8진', entry.weekday8jin2], ...(typeof ndNote8jin === 'function' ? (x => [...x.j1, ...x.j2].map(id => ['8진', id]))(ndNote8jin(entry)) : []), [newsOhName(ds), entry.newsOh], [newsOhName(ds), entry.newsOh2], ['일근', entry.ilgeun], ['일근', entry.ilgeun2]]   // 2번째 일근(ilgeun2)도 일근(11-29)
    .forEach(([t, id]) => { if (id && seen.has(id)) { const p = out.find(x => x.id === id); if (p && (!p.tag || p.tag === 'CG대체' || p.tag === 'XR' || p.tag === 'PROJECT')) p.tag = t; } else if (!vwW.has(id)) add(id, t, !comboCg(id)); });   // 11-29 복합 근무: VW 사람 8진/CG 등은 'CG대체' 말고 역할, CG·XR 사람이 X/VW(VW 지원)면 CG 목록에 안 넣음 / 역할이 부서 꼬리표 XR·PROJECT 보다 먼저(홈 칩처럼)
  // 표에 보이는 그대로(10-21): 엑셀에서 가져온 칸·손으로 쓴 칸은 그 글자를 따름 — 예) 부서를 VW→CG로 옮겼는데 그날 목록은 예전 VW 그대로이고
  //   표의 CG 줄 칸엔 '정근'이 보이는 경우. 그냥 목록만 있는 칸(VW 대체 등)은 위에서 이미 셈. 회색(특별 작업)·집계 제외 칸은 뺌
  if (typeof WORK_TYPE_MAP !== 'undefined' && typeof _normalizeImportedWorkType === 'function') (data.staff || []).forEach(s => {
    if (!s || seen.has(s.id)) return;
    const d = dept(s.id); if (d !== 'cg' && d !== 'xr') return;
    const imp = typeof _importCellDisplay === 'function' ? _importCellDisplay(entry, s.id, [...lv]) : null, cus = entry.customCells && entry.customCells[s.id];
    const text = imp ? imp.text : (cus && cus.text); if (!text) return;
    if (imp ? ((entry.importedCells[s.id] || {}).gray || (entry.importedCells[s.id] || {}).pink || (entry.importedCells[s.id] || {}).lav) : (cus.excl || cus.bg === '#ffc1df')) return;   // 분홍(출장·교육·기타)·연보라(근무자로 안 셈, 11-28)도 뺌(10-27)
    const k = WORK_TYPE_MAP[_normalizeImportedWorkType(text)];
    const t = (k === 'work' || k === 'cg-sub') ? (d === 'xr' ? 'XR' : '') : (k === '8jin' || k === '8jin2') ? '8진' : (k === 'newsoh' || k === 'newsoh2') ? newsOhName(ds) : k === 'ilgeun' ? '일근' : undefined;
    if (t !== undefined) add(s.id, t, true);
  });
  // 손으로 넣고 뺀 사람(그날만) — 10-21부터 모든 PC 공용(nd_data 'cgman' adj, 5초마다 맞춤)
  const adj = _cgaAdjGet(), del = new Set(adj.del || []);
  (adj.add || []).forEach(id => { const s = staffById(id); if (s && !seen.has(id)) { seen.add(id); out.push({ id, name: s.name, tag: _cgaRoleTag(s.name, ds), added: true }); } });
  const idx = new Map((data.staff || []).map((s, i) => [s.id, i]));
  const fl = id => (staffById(id) && staffById(id).employmentType === 'freelancer') ? 1 : 0;
  return out.filter(p => !del.has(p.id)).sort((a, b) => (fl(a.id) - fl(b.id)) || ((idx.get(a.id) ?? 9999) - (idx.get(b.id) ?? 9999)));
}
// 당직자(10-22 사용자 — 사람 카드 아래 선 긋고 따로): 새벽(9시 전)엔 아직 근무 중인 어젯밤 당직(당직퇴근), 그 밖엔 오늘 밤 당직. 휴가·×로 뺀 사람은 뺌
// 결과 영상(10-26 사용자): 작업 중 의뢰의 결과 영상이 업로드 폴더에 있으면 그 칸 오른쪽에 초록 [업로드됨 영상보기] → SBS NewsPlayer 재생 목록에 넣고 재생.
// 찾기는 앱(desktop/upload-play.js — 의뢰 제목이 파일 이름에 든 영상, NDS 는 안 부름)이 함. 앱 1.3.3~(ndApp.uploadFind). 25초에 한 번까지, 찾은 게 달라졌을 때만 다시 그림
let _cgaUp = {}, _cgaUpAt = 0, _cgaUpBusy = false, _cgaUpKey = '';
async function _cgaUploadScan(force) {
  if (!(window.ndApp && window.ndApp.uploadFind) || _cgaUpBusy || (!force && Date.now() - _cgaUpAt < 25e3)) return;
  const ds = _cgaToday(), rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [];
  const items = rows.filter((r) => r.status === '0002' && r.title && r.id > 0).map((r) => ({ id: r.id, title: r.title, names: (_cgaCont[r.id] || []).map((x) => x.title).filter(Boolean) }));   // names = NDS 콘텐츠 제목(올린 파일 이름, 10-26)
  _cgaUpBusy = true;
  try {
    const m = items.length ? ((await window.ndApp.uploadFind(items)) || {}) : {};
    _cgaUpAt = Date.now(); _cgaUp = m;
    const key = JSON.stringify(Object.keys(m).sort().map((k) => [k, (m[k] || []).map((f) => f.name).join('|')]));
    if (key !== _cgaUpKey) { _cgaUpKey = key; _cgaPaint(); }
    if (Object.keys(m).length) setTimeout(_cgaShotWarm, 1200);   // 물결용 카드 그림 미리(그려지고 움직임이 끝난 뒤)
  } catch (e) { /* 다음에 */ } finally { _cgaUpBusy = false; }
}
// 네임드랍 물결(10-26 사용자 — 여론조사 CG 앱 web/fx-namedrop.js 의 아이폰 NameDrop 효과를 그대로 옮김: 위 가운데에서 밝은 고리 두 겹이 퍼지며 굴절·흐림).
// [업로드됨]을 누르면 그 이름 카드에: 카드를 그림으로 떠(html2canvas) 같은 그림 두 장(지금 → 새 = 같은 카드)으로 1초쯤 덮었다 걷음.
// WebGL2·html2canvas 가 없거나 '움직임 줄이기'면 그냥 넘어감(재생은 그대로)
const CgaNameDrop = (function () {
  const VS = `#version 300 es
in vec2 p; out vec2 vUv; void main() { vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float;
uniform sampler2D uOld, uNew; uniform float uT; uniform vec2 uSize; uniform float uTexH; uniform float uTaps; uniform float uBgra; uniform float uReveal; uniform vec2 uO; uniform vec3 uGlow; uniform float uGlowA;
in vec2 vUv; out vec4 outColor;
vec4 tx(sampler2D s, vec2 uv, float lod) { vec4 c = textureLod(s, clamp(uv, 0., 1.), lod); return uBgra > .5 ? c.bgra : c; }
vec4 blurS(sampler2D s, vec2 uv, float r) {   // 반지름 r(화면 높이 비율) 원판 평균 — 원본 그림(LOD 0)에서 두 둘레 16점(10-27: 밉맵은 윈도우 10 PC 일부에서 깨져 안 씀)
  vec4 c = tx(s, uv, 0.);
  if (r * uTexH > .75) {
    vec2 rr = vec2(r * uSize.y / uSize.x, r);
    for (int k = 0; k < 8; k++) { float a = float(k) * .7853982; c += tx(s, uv + vec2(cos(a), sin(a)) * rr * .5, 0.); }
    if (uTaps > .5) { for (int k = 0; k < 8; k++) { float a = float(k) * .7853982 + .3926991; c += tx(s, uv + vec2(cos(a), sin(a)) * rr, 0.); } c /= 17.; }
    else c /= 9.;
  }
  return c;
}
void main() {
  float aT = uT;   // aT = 원본 t − 1 ('탕' 뒤 초)
  vec2 uv = vUv; float asp = uSize.x / uSize.y;
  vec2 d = uv - uO; d.x *= asp;   // 닿는 곳(uO, 아래가 0) 에서 — 원래는 위 가운데, 10-27 사용자: 누른 버튼 자리에서 퍼지게
  float L = length(d), fade = clamp(1.05 - L * .95, .05, 1.);   // 멀어질수록 고리가 흐려짐(원래 위→아래로 흐려지던 것과 같음)
  float bd = (aT * .16) / L; bd = smoothstep(.09, .05, bd) * smoothstep(.04, .07, bd) * fade;
  float bd2 = ((aT - .085) * .14) / L; bd2 = smoothstep(.09, .05, bd2) * smoothstep(.04, .07, bd2) * fade;
  // 굴절: 원본 (-8·bd·x, -4·bd·(y−.4))·.1 + 둘째 고리 ×(−.02) — 닿는 곳 기준, x 는 폰 가로/세로(.462) 기준을 이 화면 비율로 환산(픽셀로 같은 크기)
  vec2 bo = vec2(-.37 * d.x / asp, -.4 * d.y) * (bd - .2 * bd2);
  float front = aT * .16 / .06;   // 고리 한가운데(bd 원값 .06 자리)
  float mixNew = smoothstep(front + .04, front - .06, L);   // 고리가 지나간 안쪽 = 새 화면
  vec2 sb = uv + bo;
  float R = bd * .05;
  float g = bd * (500. / 600.) * smoothstep(.05, .1, aT);   // 원본: bang_d*500 을 600 표본 평균에 더함 → 밝은 고리
  if (uReveal > .5) {   // 화면 전체: 새 화면은 그림이 아니라 실제 화면 — 고리가 지나간 안쪽을 뚫고(미리 곱한 알파) 흰 고리는 그 위에
    vec4 o = blurS(uOld, sb, R); float m = mixNew * step(.0001, aT), w = clamp(g, 0., 1.);
    outColor = vec4(min(o.rgb + w, 1.) * (1. - m) + vec3(w) * m, (1. - m) + w * m);
    return;
  }
  vec4 col = mix(blurS(uOld, sb, R), blurS(uNew, sb, R), mixNew);
  col.rgb = mix(col.rgb, uGlow, clamp(g, 0., 1.) * uGlowA);   // 밝은 고리 — 빛 색(uGlow, 10-27: 흰 빛이 초록 카드 색을 지워 잘려 보여서 카드 색으로)
  outColor = vec4(col.rgb, 1.);
}`;
  const END = 0.75;   // 원본 t 0.75 면 고리가 화면 구석까지 다 지나감(위 가운데에서) — 다른 곳에서 퍼지면 play 가 더 길게(endFor)
  // canvas 에 그림. opts: { lite, reveal(고리 안쪽을 뚫어 아래 실제 화면을 보임 — 새 화면 그림 필요 없음), width, height(캔버스 픽셀, 없으면 그림 크기),
  //   origin:{x,y}(퍼지는 곳, 0~1 · 왼쪽 위가 0 — 없으면 위 가운데), glow:[r,g,b](고리 빛 색 0~1, 없으면 흰색)·glowA(세기) } → { setNew(그림), frame(t), play(속도) → Promise, stop() } · WebGL2 가 안 되면 null
  // 캔버스는 픽셀(RGBA)로 바꿔 올림 — 캔버스를 GPU 로 바로 복사하면 일부 PC(윈도우 10)에서 조각이 흰 네모로 깨졌음(10-27 사용자)
  const pix = (src) => {
    if (!src || src.data || !src.getContext) return src;
    try { const g = src.getContext('2d'); return { width: src.width, height: src.height, data: new Uint8Array(g.getImageData(0, 0, src.width, src.height).data.buffer), bgra: false }; } catch (e) { return src; }
  };
  function create(cv, oldSrc, opts) {
    opts = opts || {}; oldSrc = pix(oldSrc);
    const sw = oldSrc.width, sh = oldSrc.height;
    cv.width = Math.max(1, Math.round(opts.width || sw)); cv.height = Math.max(1, Math.round(opts.height || sh));
    const gl = cv.getContext('webgl2', { alpha: !!opts.reveal, antialias: false, premultipliedAlpha: !!opts.reveal, preserveDrawingBuffer: false });   // reveal = 화면 전체(뚫린 곳으로 실제 화면)
    if (!gl) return null;
    const sh_ = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram();
    try { gl.attachShader(pr, sh_(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh_(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); }
    catch (e) { console.warn('NameDrop', e); return null; }
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = (unit, src) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      if (src.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data instanceof Uint8Array ? src.data : new Uint8Array(src.data));
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);   // 밉맵 없음(위 blurS)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const t0 = tex(0, oldSrc);
    if (opts.reveal) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t0); }   // 새 화면 그림은 안 씀 → 같은 그림을 묶어 둠(다시 올리지 않게)
    else tex(1, oldSrc);
    gl.uniform1f(gl.getUniformLocation(pr, 'uReveal'), opts.reveal ? 1 : 0);
    const o = opts.origin || { x: .5, y: .04 }; gl.uniform2f(gl.getUniformLocation(pr, 'uO'), o.x, 1 - o.y);   // 텍스처를 뒤집어 올려서 셰이더는 아래가 0
    gl.uniform1i(gl.getUniformLocation(pr, 'uOld'), 0); gl.uniform1i(gl.getUniformLocation(pr, 'uNew'), 1);
    gl.uniform2f(gl.getUniformLocation(pr, 'uSize'), cv.width, cv.height); gl.uniform1f(gl.getUniformLocation(pr, 'uTexH'), sh);
    gl.uniform1f(gl.getUniformLocation(pr, 'uTaps'), opts.lite ? 0 : 1); gl.uniform1f(gl.getUniformLocation(pr, 'uBgra'), oldSrc.data && oldSrc.bgra !== false ? 1 : 0);   // 화면 캡처는 BGRA 순서(캔버스에서 바꾼 픽셀은 RGBA)
    const uT = gl.getUniformLocation(pr, 'uT'), uGl = gl.getUniformLocation(pr, 'uGlow'), uGa = gl.getUniformLocation(pr, 'uGlowA');
    const glow = (rgb, a) => { gl.uniform3f(uGl, rgb[0], rgb[1], rgb[2]); gl.uniform1f(uGa, a); };
    glow(opts.glow || [1, 1, 1], opts.glowA == null ? 1 : opts.glowA);   // 고리 빛 색(0~1)·세기 — 없으면 흰 빛(원래)
    gl.viewport(0, 0, cv.width, cv.height);
    const draw = t => { gl.uniform1f(uT, t); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    // 가장 먼 구석까지 거리(화면 높이 단위) → 고리 한가운데(L = t·.16/.06)가 거기를 조금 넘을 때까지
    const asp = cv.width / cv.height, far = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => Math.hypot((x - o.x) * asp, y - o.y)));
    const endT = Math.max(END, (far + 0.12) * 0.06 / 0.16);
    draw(0);   // 첫 장면 = 지금 화면 그대로(겹쳐도 티 안 남)
    // 검사(10-27): 첫 장면은 원본과 같아야 함 — 퍼지는 곳에서 먼 몇 점을 읽어 비교, 둘 이상 다르면 이 PC GPU 가 이상한 것 → 효과 없이(null)
    if (oldSrc.data && !opts.reveal && cv.width === sw && cv.height === sh) {
      const o = opts.origin || { x: .5, y: .04 }, px = new Uint8Array(4), d = oldSrc.data, bg = oldSrc.bgra !== false;
      let bad = 0;
      [[.12, .2], [.88, .2], [.12, .85], [.88, .85], [.5, .15], [.5, .9]].filter(([x, y]) => Math.hypot(x - o.x, y - o.y) > .2).forEach(([fx, fy]) => {
        const x = Math.min(sw - 1, Math.floor(fx * sw)), y = Math.min(sh - 1, Math.floor(fy * sh)), i = (y * sw + x) * 4;
        gl.readPixels(x, sh - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const r = bg ? d[i + 2] : d[i], b = bg ? d[i] : d[i + 2];
        if (Math.abs(px[0] - r) + Math.abs(px[1] - d[i + 1]) + Math.abs(px[2] - b) > 48) bad++;
      });
      if (bad >= 2) { console.warn('NameDrop: 이 PC GPU 결과가 원본과 달라 효과를 끔'); try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* 끝 */ } return null; }
    }
    let raf = 0, stopped = false;
    return {
      setNew(src) { if (!stopped) tex(1, pix(src)); },
      setGlow(rgb, a) { if (!stopped) glow(rgb, a); },
      frame: draw,   // t(초) 장면 하나만 그림(시험·확인용)
      play(speed) {
        const sp = speed || 0.75, END = endT;
        return new Promise(res => {
          let last = performance.now(), t = 0;
          const step = now => {
            if (stopped) return res();
            t += Math.min(0.05, (now - last) / 1000) * sp; last = now;
            draw(Math.min(t, END));
            if (t >= END) return res();
            raf = requestAnimationFrame(step);
          };
          raf = requestAnimationFrame(step);
        });
      },
      stop() { stopped = true; cancelAnimationFrame(raf); try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* 이미 끝남 */ } },
    };
  }
  return { create, END };
})();
// 카드 그림(html2canvas — 0.5초쯤 걸림): [업로드됨] 칸이 생기면 한가할 때 미리 떠 둠(_cgaShotWarm) → 누르자마자 물결. 카드 내용(_h)·크기가 바뀌면 다시
async function _cgaShot(card) {
  const key = card._h + '|' + card.offsetWidth + 'x' + card.offsetHeight;
  if (card._shot && card._shotKey === key) return card._shot;
  if (card._shotP && card._shotPKey === key) return card._shotP;   // 뜨는 중이면 그걸 기다림
  const p = _cgaShotNow(card, key); card._shotP = p; card._shotPKey = key;
  try { return await p; } finally { if (card._shotP === p) card._shotP = null; }
}
async function _cgaShotNow(card, key) {
  const shot = await _cgaH2C(card);
  card._shot = shot; card._shotKey = key;
  return shot;
}
// 카드 그림(html2canvas) — 카드만(_cgaShotOnly), 복제본은 그림자·움직임 없이(cga-shot). fix(복제 카드)로 복제본만 더 고칠 수 있음.
// 10-27 사용자(윈도우 10 PC 물결이 흰 네모·초록 안개): 화면 배율 100%(devicePixelRatio 1)에서 html2canvas 가 카드 그림자(빛)를 카드 위에 번지게 그렸음 — 그림자는 덮개 밖이라 빼도 됨
async function _cgaH2C(card, fix) {
  if (typeof html2canvas === 'undefined') await ndLoadLib('h2c');
  card.dataset.fxShot = '1';
  // 복제본 카드 폭 = 화면 카드 폭(10-27 사용자 '덮는 색이 밀림'): 다른 요소를 빼고 뜨면 복제 화면에선 왼쪽 의뢰 상자가 없어 카드 칸이 340px로 바뀌어,
  // 그림 속 카드가 늘 340px로 그려지고(화면은 306·349px 등) 덮개에서 줄거나 늘어 색 칸이 어긋났음. 높이는 내용대로(배정 물결은 새 내용 높이)
  const w = card.offsetWidth;
  try {
    return await html2canvas(card, { backgroundColor: _cgaShotBg(card), scale: Math.min(2, window.devicePixelRatio || 1), logging: false, ignoreElements: _cgaShotOnly(card),
      onclone: (doc) => {
        const x = doc.querySelector('[data-fx-shot]'); if (!x) return;
        if (fix) fix(x);
        x.classList.add('cga-shot');
        if (w) Object.assign(x.style, { boxSizing: 'border-box', width: w + 'px', minWidth: w + 'px', maxWidth: w + 'px' });
      } });
  } finally { delete card.dataset.fxShot; }
}
function _cgaShotWarm() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(async () => {
    for (const c of document.querySelectorAll('#cga-grid .cga-card, #cga-dj .cga-card')) {
      if (!c.querySelector('.cga-play') || c._drop) continue;
      try { await _cgaShot(c); } catch (e) { /* 누를 때 다시 */ }
    }
  }, { timeout: 4000 });
}
// 끌어다 놓아 배정한 카드(10-27 사용자): NDS 결과를 기다리는 동안 물결 그림 둘(전 색·새 색, 새 내용·다 늘어난 크기)을 떠 두고,
// 배정되면 ① 높이가 부드럽게 늘고 ② 살짝 눌렸다 튀고(바운드) ③ 가운데서 네임드랍 물결이 퍼지며 배정된 색으로 — 셋이 같이(사용자: 순서대로면 느림).
// 다 바뀐 뒤 앞자리로 천천히 옮김. 그동안 카드 순서는 그대로(_cgaFreeze), 그림 뜨는 동안 이 카드 DOM 은 안 바꿈(el._fxHold → 새 모습은 el._fxPend),
// 물결 동안 CSS 전환 끔(el._fxNofx → cga-nofx). 덮개는 body 에(카드 내용이 바뀌어도 안 지워지게) — 높이는 카드를 따라 늘고, 그림은 다 늘어난 크기 그대로
let _cgaFreeze = false, _cgaSlowMove = false;
function _cgaCardOf(name) { return [...document.querySelectorAll('#cga-grid .cga-card[data-name], #cga-dj .cga-card[data-name]')].find(c => c.dataset.name === name && !c.classList.contains('cga-leaving')); }
// 카드만 뜸(10-27): 다른 화면 요소는 복제 안 함 — 한 장 0.4초 → 0.09초(크기는 같음). head(스타일)·카드 조상·카드 속은 그대로
const _cgaShotOnly = (card) => (el) => !(el === document.head || document.head.contains(el) || el.contains(card) || card.contains(el));
function _cgaShotBg(card) {   // 바탕을 카드 색으로 채워 뜸 — 투명(둥근 모서리 바깥)으로 두면 물결의 흐림·굴절이 그 투명을 검정으로 섞어 가장자리가 검게 보임(10-26 사용자)
  const tr = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  let bg = getComputedStyle(card).backgroundColor; if (tr(bg)) bg = getComputedStyle(document.body).backgroundColor; if (tr(bg)) bg = '#ffffff';
  return bg;
}
function _cgaShotAs(card, cls, html) {   // 복제본만 class(·내용)를 바꿔 뜸(캐시 안 함) — 화면 카드는 그대로
  return _cgaH2C(card, (x) => { x.className = cls; if (html != null) x.innerHTML = html; });
}
function _cgaGray(src) {   // 대기 카드는 화면에서 흑백(filter) — html2canvas 가 filter 를 안 그려서 직접(CSS grayscale 과 같은 비율)
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0);
  try { const im = g.getImageData(0, 0, c.width, c.height), a = im.data; for (let i = 0; i < a.length; i += 4) { const y = a[i] * .2126 + a[i + 1] * .7152 + a[i + 2] * .0722; a[i] = a[i + 1] = a[i + 2] = y; } g.putImageData(im, 0, 0); } catch (e) { /* 그대로 */ }
  return c;
}
async function _cgaAssignFx(name, apply, req, revert) {   // req = NDS 배정 Promise → 그 결과를 돌려줌. 안 되면 revert 로 되돌림
  const card = _cgaCardOf(name);
  if (!card || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {   // 효과 없이: 결과를 보고 바로
    const res = await req; if (res && res.ok) { apply(); _cgaSlowMove = true; _cgaPaint(); _cgaSlowMove = false; } return res;
  }
  const oldCls = card.className.replace(/\s*\b(cga-nofx|drop-hot)\b/g, '');
  card._fxHold = true; _cgaFreeze = true;
  apply(); _cgaPaint();   // 숫자·의뢰 목록은 바로, 이 카드는 그대로(새 모습은 card._fxPend 에)
  const pend = card._fxPend;
  const shots = (async () => {
    if (!pend) return null;
    const o = await _cgaShotAs(card, oldCls + ' cga-nofx', pend.html), n = await _cgaShotAs(card, pend.cls + ' cga-nofx', pend.html);
    return { from: /\boff\b/.test(oldCls) ? _cgaGray(o) : o, to: n };
  })().catch(() => null);
  const res = await req;
  if (!res || !res.ok) {   // 배정 안 됨 → 되돌림
    await shots; card._fxHold = false; card._fxPend = null; revert(); _cgaFreeze = false; _cgaPaint(); return res;
  }
  const sh = await shots;
  let ov = null, d = null, raf = 0;
  card._fxHold = false; card._fxPend = null; card._fxNofx = true;
  try {
    const b = card.getBoundingClientRect(), w = card.offsetWidth, h0 = card.offsetHeight;
    const left = b.left + (b.width - w) / 2 + scrollX, top = b.top + (b.height - h0) / 2 + scrollY;   // 놓을 때 살짝 커진 움직임(transform)은 빼고 제자리
    if (sh && w) {
      ov = document.createElement('div'); ov.className = 'cga-fx';
      Object.assign(ov.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h0 + 'px' });
      const cv = document.createElement('canvas'); cv.style.height = (sh.to.height * w / sh.to.width) + 'px'; ov.appendChild(cv);   // 그림은 다 늘어난 크기 그대로
      d = CgaNameDrop.create(cv, sh.from, { origin: { x: .5, y: .5 } });
      if (d) { d.setNew(sh.to); document.body.appendChild(ov); } else ov = null;
    }
    _cgaPaint();   // 덮개 아래 카드를 새 모습으로 — 높이는 _cgaKeyed 가 부드럽게 늘림
    if (d) { const gw = _cgaGlow(_cgaCardOf(name) || card); d.setGlow(gw.glow, gw.glowA); }   // 고리 빛 = 배정된 카드 색
    const kf = [{ transform: 'scale(1)' }, { transform: 'scale(.955)', offset: .3 }, { transform: 'scale(1.016)', offset: .68 }, { transform: 'scale(1)' }], tm = { duration: 640, easing: 'cubic-bezier(.3,.7,.3,1)' };
    const c = _cgaCardOf(name) || card;
    c.animate(kf, tm);
    if (ov) { ov.animate(kf, tm); const follow = () => { ov.style.height = c.offsetHeight + 'px'; raf = requestAnimationFrame(follow); }; follow(); }   // 덮개 높이 = 늘어나는 카드 높이
    if (d) await d.play(0.75); else await new Promise(r => setTimeout(r, 700));
  } catch (e) { /* 효과 없이 */ }
  finally {
    cancelAnimationFrame(raf);
    [card, _cgaCardOf(name)].forEach(x => { if (x) { x._fxHold = false; x._fxNofx = false; } });
    _cgaPaint();   // cga-nofx 빠짐(값이 이미 같아 전환 없음)
    if (ov) { await ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }).finished.catch(() => {}); ov.remove(); }
    if (d) d.stop();
    _cgaFreeze = false; _cgaSlowMove = true; _cgaPaint(); _cgaSlowMove = false;   // 이제 제자리(앞쪽)로 천천히
  }
  return res;
}
// 물결 고리 빛 = 그 카드 색(--g)을 옅게(10-27 사용자 — 흰 빛이 지나가면 초록 카드 색이 지워져 '잘려' 보였음). 어두운 화면은 카드 색 그대로 약하게
function _cgaGlow(card) {
  const v = String(getComputedStyle(card).getPropertyValue('--g') || '').split(',').map(Number);
  if (v.length < 3 || v.some(isNaN)) return { glow: [1, 1, 1], glowA: .6 };
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return dark ? { glow: v.map(c => c / 255), glowA: .45 } : { glow: v.map(c => (255 - (255 - c) * .45) / 255), glowA: .8 };
}
async function _cgaDropCard(card, from) {   // from = 누른 요소(그 가운데서 퍼짐, 10-27 사용자) — 없으면 위 가운데
  if (!card || card._drop || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  card._drop = true;
  try {
    const shot = await _cgaShot(card);
    if (!card.isConnected) return;
    const ov = document.createElement('div'); ov.className = 'cga-drop';
    const cv = document.createElement('canvas'); ov.appendChild(cv); card.appendChild(ov);
    let origin = null;
    if (from && from.getBoundingClientRect) {
      const cr = card.getBoundingClientRect(), br = from.getBoundingClientRect();
      if (cr.width && cr.height) origin = { x: Math.min(1, Math.max(0, (br.left + br.width / 2 - cr.left) / cr.width)), y: Math.min(1, Math.max(0, (br.top + br.height / 2 - cr.top) / cr.height)) };
    }
    const d = CgaNameDrop.create(cv, shot, Object.assign({ origin }, _cgaGlow(card)));
    if (!d) { ov.remove(); return; }
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, fill: 'forwards' });
    await d.play(0.75);
    await ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).finished.catch(() => {});
    d.stop(); ov.remove();
  } catch (e) { /* 효과 없이 */ } finally { card._drop = false; }
}
// NDS 콘텐츠(결과물, 10-26 사용자 — NDS 의뢰 창 '콘텐츠' 탭에 올라오면 바로): 앱 1.3.6~(ndApp.ndsCgContent). 작업 중 의뢰마다 —
// 아직 없으면 1분(손 안 댈 땐 _cgaPollGap 의 3배까지 느리게), 이미 있으면 5분마다 다시. 창이 숨어 있거나 NDS 가 안 될 때(_cgaErr)는 안 읽음
let _cgaCont = {}, _cgaContSeen = {}, _cgaContBusy = false;
async function _cgaContentScan(force) {
  if (!(window.ndApp && window.ndApp.ndsCgContent) || _cgaContBusy || _cgaErr || document.visibilityState !== 'visible') return;
  const ds = _cgaToday(), rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [], now = Date.now();
  const wait = (id) => (_cgaCont[id] || []).length ? 5 * 60e3 : Math.max(60e3, (typeof _cgaPollGap === 'function' ? _cgaPollGap() : 20e3) * 3);
  const due = rows.filter((r) => r.status === '0002' && r.id > 0 && (force || now - (_cgaContSeen[r.id] || 0) >= wait(r.id) - 2000)).map((r) => r.id).slice(0, 20);
  if (!due.length) return;
  _cgaContBusy = true;
  try {
    const res = await window.ndApp.ndsCgContent(due);
    if (res && res.ok) {
      let changed = false;
      due.forEach((id) => {
        _cgaContSeen[id] = Date.now();
        const v = (res.map && res.map[id]) || [];
        if (v.map((x) => x.media).join() !== (_cgaCont[id] || []).map((x) => x.media).join()) changed = true;
        _cgaCont[id] = v;
      });
      if (changed) { _cgaPaint(); _cgaUploadScan(true); setTimeout(_cgaShotWarm, 1200); }
    }
  } catch (e) { /* 다음에 */ } finally { _cgaContBusy = false; }
}
// 결과물이 올라왔나(업로드 폴더 파일 또는 NDS 콘텐츠, 시험 의뢰는 _cgaFakeUp) — [업로드됨] 칸·'작업 업로드함.'
const _cgaUpN = (id) => (_cgaUp[id] || (window._cgaFakeUp && window._cgaFakeUp[id]) || []).length || (_cgaCont[id] || []).length || (_cgaResOk[id] && Date.now() - _cgaResOk[id] < 30 * 60e3 ? 1 : 0);   // 마지막 = 방금 여기서 올린 결과물(11-24, NDS 콘텐츠가 잡히기 전까지)
async function _cgaPlay(id, btn) {
  const f = _cgaUp[id] || (window._cgaFakeUp && window._cgaFakeUp[id]) || [];
  if (f.length && f[0].demo) {   // 시험 의뢰: 물결만
    if (btn) { btn.disabled = true; _cgaDropCard(btn.closest('.cga-card'), btn); setTimeout(() => { btn.disabled = false; }, 1500); }
    toast('시험이라 영상은 열지 않아요. 실제 의뢰는 NewsPlayer에서 바로 재생돼요.', 'success'); return;
  }
  // 틀 것: 업로드 폴더 파일(콘텐츠 제목과 같은 이름 포함) → 없으면 NDS 저화질 영상(콘텐츠 url)
  const paths = f.length ? f.map((x) => x.path) : (_cgaCont[id] || []).map((x) => x.url).filter(Boolean);
  if (!(window.ndApp && window.ndApp.uploadPlay)) return;
  if (!paths.length) { if ((_cgaCont[id] || []).length || _cgaResOk[id]) toast('NDS에 올라왔는데 아직 영상을 만드는 중이에요. 잠시 뒤 다시 눌러 주세요.', 'error'); return; }
  const pr = window.ndApp.uploadPlay(paths).catch((e) => ({ ok: false, error: e.message }));   // NewsPlayer 먼저(10-27 사용자 '더 빨리') — 물결 그림을 뜨는 동안 기다리지 않게
  if (btn) { btn.disabled = true; _cgaDropCard(btn.closest('.cga-card'), btn); }   // 이름 카드에 네임드랍 물결(10-26) — 누른 버튼 자리에서 퍼짐(10-27)
  const r = await pr;
  if (btn) setTimeout(() => { btn.disabled = false; }, 1500);
  if (!r || !r.ok) { toast((r && r.error) || '재생하지 못했어요.', 'error'); _cgaUploadScan(true); return; }
  toast(`NewsPlayer에서 재생해요${r.n > 1 ? ` · 비슷한 이름 ${r.n - 1}개도 재생 목록에` : ''}`, 'success');
}
// [업로드됨] 칸 아이콘 = 동그라미 안 체크(10-26 사용자 — 재생 표시 말고 '작업이 끝났다'는 느낌). 누르면 여전히 NewsPlayer 로 재생
const CGA_PLAY_IC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/><path d="M7.8 12.3l2.9 2.9 5.5-5.8"/></svg>';
function _cgaDanjik(ds) {
  const e = data.schedule && data.schedule[ds]; if (!e) return [];
  const id = new Date().getHours() < 9 && typeof getDanjikExitStaff === 'function' ? getDanjikExitStaff(ds) : e.danjik;
  const s = id && staffById(id), lv = new Set((data.newLeaves && data.newLeaves[ds]) || []);
  if (!s || lv.has(id) || (_cgaAdjGet().del || []).includes(id)) return [];
  return [{ id, name: s.name, tag: '당직' }];
}
// 누가 바꿀 수 있나(10-21 사용자): 그날 데스크(8데스크·5데스크·오전데)와 최재영(마스터 — 늘 가능)만 사람 넣고 빼기·의뢰 배정·직접 배정·완료. 다른 사람은 보기만(크게 보기·인쇄·의뢰 숨기기는 됨)
function _cgaCanEdit() {
  if (typeof isMaster !== 'undefined' && isMaster) return true;
  const u = typeof currentUser !== 'undefined' && currentUser; if (!u) return false;
  const me = (u.staffId && staffById(u.staffId)) || (data.staff || []).find(s => s.name === u.name); if (!me) return false;
  if (String(me.name || '').replace(/\s/g, '') === '최재영') return true;
  const e = data.schedule && data.schedule[_cgaToday()]; if (!e) return false;
  return [e.cg && e.cg.desk8, e.cg && e.cg.desk, e.cg && e.cg.desk5, e.morningDesk].includes(me.id);
}
function _cgaNoEdit() { const t = new Date(), ds = toDateStr(t.getFullYear(), t.getMonth() + 1, t.getDate()); toast(`오늘 데스크(${deskName('a', ds)}·${deskName('b', ds)}·오전데)만 바꿀 수 있어요.`, 'error'); return true; }
// 사람 넣고 빼기 = 공용(10-21 '다른 PC도 똑같이'): 화면 먼저 바꾸고(낙관적) nd_data 'cgman'.adj[날짜] = { add:[], del:[] } 에 낙관적 잠금으로 저장
function _cgaAdjGet() { const a = _cgmData && _cgmData.adj && _cgmData.adj[_cgaToday()]; return { add: (a && a.add) || [], del: (a && a.del) || [] }; }
async function _cgaAdjSet(fn) {
  const day = _cgaToday();
  _cgmData = _cgmData || { days: {} }; _cgmData.adj = _cgmData.adj || {};
  const loc = _cgmData.adj[day] = _cgaAdjGet(); fn(loc); _cgaPaint();
  const ok = await _cgmCommit(p => { p.adj = (p.adj && typeof p.adj === 'object') ? p.adj : {}; const v = p.adj[day] = { add: (p.adj[day] && p.adj[day].add) || [], del: (p.adj[day] && p.adj[day].del) || [] }; fn(v); });
  if (!ok) { toast('저장하지 못했어요. 잠시 뒤 다시 해 주세요.', 'error'); await _cgmLoad(); }
  _cgaPaint();
}
function _cgaDel(id) {
  if (!_cgaCanEdit()) return _cgaNoEdit();
  const s = staffById(id); if (!s) return;
  document.getElementById('cga-delask')?.remove();
  const el = document.createElement('div'); el.id = 'cga-delask'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cga-ask-card" role="dialog" aria-modal="true" aria-labelledby="cga-delask-t">
    <div class="wt-head cga-del-head" id="cga-delask-t">사람 빼기</div>
    <div class="wt-body"><p class="cga-ask-q"><b>${_cgaEsc(s.name)}</b>님을 오늘 CG배정 현황에서 뺄까요?</p>
      <p class="cga-ask-who">오늘만 빠지고, 모든 PC에 같이 보여요. [사람 추가]에서 다시 넣을 수 있어요.</p></div>
    <div class="wt-foot"><button type="button" class="wt-cancel">취소</button><button type="button" class="wt-go cga-del-go">빼기</button></div>
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', e => { if (e.target === el) close(); });
  el.querySelector('.wt-cancel').onclick = () => close();
  const go = el.querySelector('.wt-go'); go.focus();
  go.onclick = () => { close(); _cgaAdjSet(v => { v.add = v.add.filter(x => x !== id); if (!v.del.includes(id)) v.del.push(id); }); };
}
function _cgaAdd(id) {
  document.getElementById('cga-pick')?.remove();
  if (!_cgaCanEdit()) return _cgaNoEdit();
  // 원래 그날 근무자인지(넣기·빼기를 잠깐 비우고 계산) — 아니면 넣기 목록에도
  const day = _cgaToday(); _cgmData = _cgmData || { days: {} }; _cgmData.adj = _cgmData.adj || {};
  const saved = _cgmData.adj[day]; _cgmData.adj[day] = { add: [], del: [] };
  const inBase = _cgaPeople(day).some(p => p.id === id);
  if (saved) _cgmData.adj[day] = saved; else delete _cgmData.adj[day];
  _cgaAdjSet(v => { v.del = v.del.filter(x => x !== id); if (!inBase && !v.add.includes(id)) v.add.push(id); });
}
// 숨긴 의뢰(이 PC만): '번호:상태'로 숨김(10-22) — 상태가 바뀌면(보완요청→의뢰) 다시 보임.
// 10-26 사용자 '숨긴 의뢰는 그냥 안 보여도 됨': 날이 바뀌어도 그대로 숨김(지난 며칠 의뢰도 목록에 남게 바뀌어서) — { items: { '번호:상태': 숨긴 때 } }, 7일 지나면 저절로 정리.
// 예전 꼴({ day, ids })은 그날 것만 옮겨 옴, 번호만 적힌 아주 예전 것은 보완요청으로 봄
function _cgaHideGet() {
  let v = null; try { v = JSON.parse(localStorage.getItem('nd_cga_hide') || 'null'); } catch (e) { v = null; }
  const now = Date.now(), items = {};
  if (v && v.items && typeof v.items === 'object') Object.entries(v.items).forEach(([k, t]) => { if (now - Number(t) < 7 * 864e5) items[k] = Number(t); });
  else if (v && v.day === _cgaToday() && Array.isArray(v.ids)) v.ids.forEach((x) => { items[typeof x === 'number' ? x + ':0003' : String(x)] = now; });
  return items;
}
function _cgaHide(id, st) { const items = _cgaHideGet(); items[id + ':' + st] = Date.now(); _cgaSave('nd_cga_hide', { items }); _cgaPaint(); }
const CGA_EYEOFF_IC = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17.6 17.6 0 0 1-2.6 3.5M6.3 6.3C3.9 7.9 2.5 12 2.5 12s3.5 7 9.5 7a9.8 9.8 0 0 0 4.6-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';   // 숨긴 의뢰·숨긴 사람 버튼(10-26)
function _cgaUnhide() { _cgaSave('nd_cga_hide', { items: {} }); _cgaPaint(); }
// 숨긴 사람(10-26 사용자 — 당직 줄 위 오른쪽 [숨긴 사람 n]): 오늘 ×로 뺀 사람(nd_data cgman adj.del, 모든 PC 공용). 작업이 생겨 화면에 다시 나온 사람은 그렇다고 표시.
// [다시 넣기]·[모두 다시 넣기]는 바꿀 수 있는 사람(오늘 데스크·최재영)만
function _cgaAddMany(ids) {
  if (!_cgaCanEdit()) return _cgaNoEdit();
  const day = _cgaToday(); _cgmData = _cgmData || { days: {} }; _cgmData.adj = _cgmData.adj || {};
  const saved = _cgmData.adj[day]; _cgmData.adj[day] = { add: [], del: [] };
  const base = new Set(_cgaPeople(day).map((p) => p.id));   // 원래 그날 근무자(넣기·빼기를 잠깐 비우고 계산) — 아니면 넣기 목록에도
  if (saved) _cgmData.adj[day] = saved; else delete _cgmData.adj[day];
  _cgaAdjSet((v) => { v.del = v.del.filter((x) => !ids.includes(x)); ids.forEach((id) => { if (!base.has(id) && !v.add.includes(id)) v.add.push(id); }); });
}
function _cgaDelRows() {
  const ds = _cgaToday(), seen = new Set([...document.querySelectorAll('#cga-grid .cga-card[data-sid], #cga-dj .cga-card[data-sid]')].map((c) => c.dataset.sid));
  return (_cgaAdjGet().del || []).map((id) => staffById(id)).filter(Boolean).map((s) => ({ id: s.id, name: s.name, tag: _cgaRoleTag(s.name, ds) || s.dept || '', shown: seen.has(s.id) }));
}
function _cgaDelFill() {
  const el = document.getElementById('cga-delpop'); if (!el) return;
  const list = _cgaDelRows(), can = _cgaCanEdit();
  el.querySelector('#cga-del-t').textContent = `숨긴 사람 ${list.length}명`;
  const all = el.querySelector('.cga-del-all'); all.hidden = !can; all.disabled = !list.length;
  el.querySelector('#cga-del-list').innerHTML = list.length ? list.map((p) => `<div class="cga-hid-row cga-delrow">
      <div class="cga-hid-main"><div class="cga-who"><b>${_cgaEsc(p.name)}</b>${p.tag ? `<small>${_cgaEsc(p.tag)}</small>` : ''}</div>
        <div class="cga-ttl">${p.shown ? '작업이 있어서 지금 화면에 보여요(일이 끝나면 다시 빠져요)' : '오늘 이 화면에서 뺐어요'}</div></div>
      ${can ? `<button type="button" class="cga-hid-show" data-id="${_cgaEsc(p.id)}">다시 넣기</button>` : ''}</div>`).join('')
    : '<p class="cga-hid-none">숨긴 사람이 없어요.</p>';
}
function _cgaDelPop() {
  document.getElementById('cga-delpop')?.remove();
  const el = document.createElement('div'); el.id = 'cga-delpop'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cga-hid-card" role="dialog" aria-modal="true" aria-labelledby="cga-del-t">
    <div class="wt-head" id="cga-del-t">숨긴 사람</div>
    <div class="wt-body"><p class="cga-hid-note">오늘 CG배정 현황에서 ×로 뺀 사람이에요. 모든 PC에 같이 적용되고, 내일이면 다시 보여요.</p><div class="cga-hid-list" id="cga-del-list"></div></div>
    <div class="wt-foot"><button type="button" class="wt-cancel">닫기</button><button type="button" class="wt-go cga-del-all">모두 다시 넣기</button></div></div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.querySelector('.wt-cancel').onclick = close;
  el.querySelector('.cga-del-all').onclick = () => { const ids = _cgaDelRows().map((p) => p.id); if (ids.length) _cgaAddMany(ids); close(); };
  el.querySelector('#cga-del-list').addEventListener('click', (e) => { const b = e.target.closest('.cga-hid-show[data-id]'); if (b) { b.disabled = true; _cgaAdd(b.dataset.id); } });
  _cgaDelFill();
  el.querySelector('.wt-cancel').focus();
}
function _cgaUnhideOne(key) { const items = _cgaHideGet(); delete items[key]; _cgaSave('nd_cga_hide', { items }); _cgaPaint(); }
// 숨긴 의뢰 모아 보기(10-26 사용자 — 왼쪽 아래 [숨긴 의뢰 n]): 오늘 기다리는 의뢰 가운데 숨긴 것, 최근에 숨긴 것부터. 칸을 누르면 크게 보기, [다시 보이기]·[모두 다시 보이기]
function _cgaHiddenRows() {
  const ds = _cgaToday(), rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [], hid = _cgaHideGet();
  return rows.filter((r) => (r.status === '0001' || r.status === '0003') && !r.carry && hid[r.id + ':' + r.status])
    .map((r) => ({ r, key: r.id + ':' + r.status, at: hid[r.id + ':' + r.status] })).sort((a, b) => b.at - a.at);
}
function _cgaHiddenFill() {
  const el = document.getElementById('cga-hidpop'); if (!el) return;
  const list = _cgaHiddenRows();
  el.querySelector('#cga-hid-t').textContent = `숨긴 의뢰 ${list.length}건`;
  el.querySelector('.cga-hid-all').disabled = !list.length;
  const hm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  el.querySelector('#cga-hid-list').innerHTML = list.length ? list.map(({ r, key, at }) => `<div class="cga-hid-row" data-rid="${Number(r.id) || 0}" role="button" tabindex="0" title="눌러서 의뢰 크게 보기">
      <div class="cga-hid-main"><div class="cga-who"><b>${_cgaEsc(r.requester)}</b>${r.requesterDept ? `<small>${_cgaEsc(r.requesterDept)}</small>` : ''}${r.reqCnt > 1 ? `<em>${r.reqCnt}건</em>` : ''}${r.status === '0003' ? '<em class="cga-fix">보완요청</em>' : ''}</div>
        ${r.title ? `<div class="cga-ttl">${_cgaEsc(r.title)}</div>` : ''}
        <div class="cga-time"><span>의뢰 <b>${_cgaHM(r.inputAt)}</b></span><span>숨김 <b>${hm(at)}</b></span></div></div>
      <button type="button" class="cga-hid-show" data-key="${_cgaEsc(key)}">다시 보이기</button></div>`).join('')
    : '<p class="cga-hid-none">숨긴 의뢰가 없어요.</p>';
}
function _cgaHiddenPop() {
  document.getElementById('cga-hidpop')?.remove();
  const el = document.createElement('div'); el.id = 'cga-hidpop'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cga-hid-card" role="dialog" aria-modal="true" aria-labelledby="cga-hid-t">
    <div class="wt-head" id="cga-hid-t">숨긴 의뢰</div>
    <div class="wt-body"><p class="cga-hid-note">이 PC에서만 숨긴 의뢰예요(NDS엔 그대로). 오늘 기다리는 의뢰만 보여요.</p><div class="cga-hid-list" id="cga-hid-list"></div></div>
    <div class="wt-foot"><button type="button" class="wt-cancel">닫기</button><button type="button" class="wt-go cga-hid-all">모두 다시 보이기</button></div></div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape' && !document.getElementById('cga-view')) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.querySelector('.wt-cancel').onclick = close;
  el.querySelector('.cga-hid-all').onclick = () => { _cgaUnhide(); close(); toast('숨긴 의뢰를 모두 다시 보이게 했어요.', 'success'); };
  el.querySelector('#cga-hid-list').addEventListener('click', (e) => {
    const b = e.target.closest('.cga-hid-show');
    if (b) { _cgaUnhideOne(b.dataset.key); if (!_cgaHiddenRows().length) close(); return; }
    const row = e.target.closest('.cga-hid-row[data-rid]'); if (row && Number(row.dataset.rid)) _cgaReqOpen(Number(row.dataset.rid));
  });
  _cgaHiddenFill();
  el.querySelector('.wt-cancel').focus();
}
// [사람 추가] 작은 창: 이름 찾기 + 오늘 뺀 사람 다시 넣기
function _cgaPick(btn) {
  const old = document.getElementById('cga-pick'); if (old) { old.remove(); return; }
  if (!_cgaCanEdit()) return _cgaNoEdit();
  const ds = _cgaToday(), on = new Set(_cgaPeople(ds).map(p => p.id)), del = new Set(_cgaAdjGet().del || []);
  const list = (data.staff || []).filter(s => s && s.name && !on.has(s.id) && (typeof isContractActive !== 'function' || isContractActive(s, ds)));
  const el = document.createElement('div'); el.id = 'cga-pick'; el.className = 'cga-pick'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '사람 추가');
  el.innerHTML = '<div class="cga-pick-h">사람 추가 <small>오늘만 · 모든 PC에 같이 보여요</small></div><input type="search" class="cga-pick-q" placeholder="이름 쓰고 엔터" aria-label="이름 찾기 — 엔터로 바로 넣기"><div class="cga-pick-list"></div>';
  const paint = q => {
    const f = list.filter(s => !q || s.name.includes(q));
    const row = s => `<button type="button" data-id="${_cgaEsc(s.id)}"><b>${_cgaEsc(s.name)}</b><small>${_cgaEsc(_cgaRoleTag(s.name, ds))}</small>${del.has(s.id) ? '<em>뺀 사람</em>' : ''}</button>`;
    el.querySelector('.cga-pick-list').innerHTML = f.length ? [...f.filter(s => del.has(s.id)), ...f.filter(s => !del.has(s.id))].map(row).join('') : '<p>찾는 사람이 없어요.</p>';
  };
  el.addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) _cgaAdd(b.dataset.id); });
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape') el.remove();
    else if (e.key === 'Enter' && e.target.classList.contains('cga-pick-q') && !e.isComposing) { e.preventDefault(); const b = el.querySelector('.cga-pick-list button[data-id]'); if (b) _cgaAdd(b.dataset.id); }   // 이름 쓰고 엔터 = 맨 위 사람 바로 넣기
  });
  el.querySelector('.cga-pick-q').addEventListener('input', e => paint(e.target.value.trim()));
  document.body.appendChild(el); paint('');
  const r = btn.getBoundingClientRect();
  el.style.top = (r.bottom + 8) + 'px'; el.style.left = Math.max(12, Math.min(innerWidth - el.offsetWidth - 12, r.right - el.offsetWidth)) + 'px';
  el.querySelector('.cga-pick-q').focus();
  const off = e => { if (!el.isConnected) { document.removeEventListener('mousedown', off, true); return; } if (!el.contains(e.target) && !btn.contains(e.target)) { el.remove(); document.removeEventListener('mousedown', off, true); } };
  setTimeout(() => document.addEventListener('mousedown', off, true), 0);
}

function renderCgAssign() {
  const root = document.getElementById('cga-root'); if (!root) return;
  if (!root.dataset.built) {
    root.dataset.built = '1';
    root.innerHTML = `<div class="cga-head">
        <div><h2 class="cga-title">CG배정 현황</h2><div class="cga-sub" id="cga-sub"></div></div>
        <div class="cga-head-r">   <!-- 오른쪽 칸(사람 카드 위): 작업 중·대기는 카드 왼쪽 끝, 토글·버튼은 오른쪽 끝(10-27) -->
        <div class="cga-stat" id="cga-stat"></div>
        <label class="cga-pushsw" title="끌어다 놓아 배정할 때 NDS 알림(메시지)을 작업자에게 보내요"><span>배정 알림</span><input type="checkbox" role="switch" id="cga-push" onchange="_cgaPushSet(this.checked)"><i class="cga-sw" aria-hidden="true"></i></label>
        <button type="button" class="cga-addp" onclick="_cgaPick(this)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>사람 추가</button>
        <button type="button" class="cga-refresh" onclick="_cgaFetch(true)" title="지금 새로고침" aria-label="지금 새로고침"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>
        </div>
      </div>
      <div class="cga-msg" id="cga-msg" role="status"></div>
      <div class="cga-body"><aside class="cga-side" id="cga-side"><section class="cga-box"><h3>배정 기다리는 의뢰 <span id="cga-reqn">…</span></h3><div class="cga-reqs" id="cga-reqs"></div><p class="cga-none" id="cga-none" hidden>지금 기다리는 의뢰가 없어요.</p><button type="button" class="cga-unhide" id="cga-unhide" onclick="_cgaHiddenPop()" hidden></button></section></aside><div class="cga-main" id="cga-main"><div class="cga-grid" id="cga-grid"></div><div class="cga-delbar" id="cga-delbar" hidden><button type="button" class="cga-delp" id="cga-delp" onclick="_cgaDelPop()"></button></div><div class="cga-grid cga-dj" id="cga-dj"></div></div></div>
      <button type="button" class="cga-demo" onclick="_cgaDemo()" title="가짜 의뢰가 들어오는 모습을 이 화면에서만 보여 줘요(NDS엔 아무것도 안 가요)">시험 의뢰</button>`;   // 자주 안 써서 화면 오른쪽 아래 구석(10-21 사용자)
  }
  const g = document.getElementById('cga-grid');
  [g, document.getElementById('cga-dj')].forEach(h => { if (h._ctx) return; h._ctx = true; h.addEventListener('contextmenu', _cgaCtx);   // 당직 칸(10-22)도 같게
    h.addEventListener('click', e => { const ux = e.target.closest('.cga-upl-x[data-upl-x]'); if (ux) { _cgaResStop(Number(ux.dataset.uplX) || 0, ux); return; }   // 결과물 올리기 멈추기(11-24)
      const pl = e.target.closest('.cga-play[data-play]'); if (pl) { if (!pl.disabled) _cgaPlay(Number(pl.dataset.play) || 0, pl); return; } if (e.target.closest('.cga-x, .cga-done')) return; const j = e.target.closest('.cga-job[data-rid]'); if (!j) return; const id = Number(j.dataset.rid) || 0; if (id) _cgaReqOpen(id); });   // 배정된 의뢰 칸 → 크게 보기(10-21, 시험 의뢰도)
  });
  _cgaWireDnd();   // 의뢰 → 사람 카드 끌어다 놓기 배정(10-21)   // 카드 오른쪽 클릭 → CG·앵커터치·PT 직접 배정/완료
  _cgaWireFileDrop(); _cgaResListen();   // 내 카드에 영상 끌어다 놓기 → NDS 결과물 올리기(11-24) · 앱이 알려 주는 진행
  [g, document.getElementById('cga-dj')].forEach(h => { if (h._wired) return; h._wired = true;   // 카드 누르면 그 사람 오늘 CG(× 는 빼기, 의뢰 칸은 크게 보기) — 최재영만(_cgaPopOn)
    const open = e => { if (!_cgaPopOn() || e.target.closest('.cga-x, .cga-done, .cga-job[data-rid], .cga-play')) return; const c = e.target.closest('.cga-card[data-name]'); if (c && !c.classList.contains('cga-leaving')) _cgaPersonPop(c.dataset.name); };
    h.addEventListener('click', open);
    h.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('cga-card')) { e.preventDefault(); open(e); } });
  });
  _cgaPaint();
  requestAnimationFrame(_cgaFit);
  _cgaFetch(false);
  clearInterval(_cgaTimer); _cgaTimer = setInterval(() => { if (currentView !== 'cgassign') { clearInterval(_cgaTimer); _cgaTimer = null; return; } if (document.visibilityState === 'visible' && Date.now() - _cgaLastAt >= _cgaPollGap() - 1500) _cgaFetch(false); }, CGA_POLL);
  clearInterval(_cgaTick); _cgaTick = setInterval(() => { if (currentView !== 'cgassign') { clearInterval(_cgaTick); _cgaTick = null; return; } _cgaAgoFill(); if (document.visibilityState === 'visible') { _cgaUploadScan(); _cgaContentScan(); } }, 30000);   // '몇 분째' 갱신 + 결과 영상 찾기(NDS 안 부름)
  // 직접 배정·사람 넣고 빼기(공용 'cgman')는 5초마다 — 다른 PC에서 바꾼 게 5초 안에 보이게(10-21). 바뀌었을 때만 다시 그림
  clearInterval(_cgmTimer); _cgmTimer = setInterval(async () => {
    if (currentView !== 'cgassign') { clearInterval(_cgmTimer); _cgmTimer = null; return; }
    if (_cgaPull && Date.now() - (_cgaPull.t || 0) > 60e3) _cgaPullStale();
    if (document.visibilityState !== 'visible' || _cgaPull) return;
    if (!_cgmShare() && Date.now() - _cgmPolledAt < _cgmGap() - 1000) return;   // 서버로 읽을 때는 손 안 대면 덜 자주(11-08)
    _cgmPolledAt = Date.now();
    const before = JSON.stringify(_cgmData || null); await _cgmLoad();
    if (JSON.stringify(_cgmData || null) !== before) _cgaPaint();
  }, 5000);
}
// 왼쪽 의뢰 창 아래 끝 = 사이드바 아래 끝에서 (사이드바 위 끝 ~ 'CG배정 현황' 글자) 만큼 위(10-20 사용자: 위아래 여백 같게). 좁아서 한 줄로 쌓이면 원래대로
function _cgaFit() {
  const side = document.getElementById('cga-side'), nav = document.getElementById('side-nav'), t = document.querySelector('#cga-root .cga-title'), body = document.querySelector('#cga-root .cga-body');
  if (!side || !body) return;
  const main = document.getElementById('cga-main'), fitMain = () => { if (main) main.style.minHeight = getComputedStyle(side).position === 'sticky' ? side.offsetHeight + 'px' : ''; };   // 당직 칸 아래 끝 = 의뢰 상자 아래 끝(10-22)
  if (!nav || !t || !nav.offsetWidth || getComputedStyle(side).position !== 'sticky') { side.style.height = ''; fitMain(); return; }
  const n = nav.getBoundingClientRect(), sy = window.scrollY || 0;
  const gap = Math.max(0, (t.getBoundingClientRect().top + sy) - n.top);
  if (sy > 4) return;   // 내려 둔 상태(창이 위에 붙음)에선 재지 않음 — 맨 위일 때 잰 값 유지
  const h = Math.round((n.bottom - gap) - side.getBoundingClientRect().top);
  side.style.height = h > 240 ? h + 'px' : '';
  fitMain();
}
addEventListener('resize', () => { if (typeof currentView !== 'undefined' && currentView === 'cgassign') { _cgaFit(); _cgaOvf(); } });
// 다른 창을 보다가(또는 창을 내렸다가) 돌아오면 바로 새로 읽음(10-27) — 마지막으로 읽은 지 10초 넘었을 때만, NDS 쉬는 중(_cgaNextAt)이면 기다림
function _cgaWake() { if (typeof currentView !== 'undefined' && currentView === 'cgassign' && document.visibilityState === 'visible' && Date.now() - _cgaLastAt > 10e3) _cgaFetch(false); }
addEventListener('focus', _cgaWake);
document.addEventListener('visibilitychange', _cgaWake);
// NDS 가 안 될 때 두드리지 않게(10-23 사용자): 실패하면 40초 → 80초 → … 최대 5분 쉼, 로그인 실패(비밀번호 바뀜 등)는 10분(공용 계정이 잠기지 않게). 새로고침 버튼은 바로
let _cgaFail = 0, _cgaNextAt = 0, _cgaLastAt = 0;
// 저절로 읽는 간격(10-23 사용자 '최대한 부담 안 주게'): 이 화면을 보며 손대고 있을 때만 20초, 다른 창을 보거나 3분 넘게 손 안 대면 1분,
// 30분 넘게 손 안 대면 2분, 새벽 1~6시는 2분. 창을 내려 두면 안 읽음(위 타이머). 배정·새로고침 뒤 읽기는 바로
function _cgaPollGap() {
  const t = typeof _ndTouched !== 'undefined' && _ndTouched ? _ndTouched : (typeof _ND_BOOT !== 'undefined' ? _ND_BOOT : 0), idle = t ? Date.now() - t : 0, h = new Date().getHours();
  if ((h >= 1 && h < 6) || idle > 30 * 60e3) return 120e3;
  if (!document.hasFocus() || idle > 3 * 60e3) return 60e3;
  return CGA_POLL;
}
// 직접 배정 공용 기록을 서버(옛 앱·웹)로 읽을 때 간격(11-08): 손대고 있으면 5초, 다른 창·3분 넘게 손 안 대면 20초, 30분 넘게·새벽이면 1분. 공유 폴더(새 앱)는 늘 5초
function _cgmGap() { const g = _cgaPollGap(); return g >= 120e3 ? 60e3 : g >= 60e3 ? 20e3 : 5000; }
async function _cgaFetch(manual) {
  if (_cgaBusy || (!manual && Date.now() < _cgaNextAt)) return;
  await _cgmLoad();   // 직접 배정(앵커·PT) — 여러 PC 공용
  if (!(typeof ND_APP !== 'undefined' && ND_APP && window.ndApp && window.ndApp.ndsCg)) {
    _cgaErr = (typeof ND_APP !== 'undefined' && ND_APP) ? '근무표 앱을 업데이트하면 볼 수 있어요. NDT 런처에서 업데이트해 주세요.' : 'CG배정 현황은 근무표 PC 앱에서 볼 수 있어요.';
    _cgaPaint(); return;
  }
  _cgaBusy = true; _cgaLastAt = Date.now();
  if (typeof _checkRemoteUpdate === 'function') _checkRemoteUpdate().catch(() => {});   // 근무표가 바뀌었으면 받아 둠(인원 계산용) — 보통 2분 → 이 화면은 20초
  const btn = document.querySelector('#cga-root .cga-refresh'); if (btn) btn.classList.add('spin');
  try {
    const r = await window.ndApp.ndsCg(_cgaToday());
    // 시험용 가짜 의뢰(개발판에서 애니메이션 볼 때만 — window._cgaFakeRows, id 는 음수. NDS 로 안 감)
    if (r && r.ok && Array.isArray(window._cgaFakeRows)) r.rows = r.rows.concat(window._cgaFakeRows.filter(x => !r.rows.some(y => y.id === x.id)));
    if (r && r.ok && window._cgaFakeCue8 && (!r.cue8 || window._cgaFakeCue8.force)) r.cue8 = window._cgaFakeCue8;   // 시험용 8뉴스 큐시트(큐시트가 안 오거나 시험에 쓸 이름이 모자랄 때)
    // 지난 날 의뢰(carry, 앱 1.3.6~)는 작업 중이어도 안 보임(10-27 사용자 — 날짜가 바뀌면 오늘 것만). 작업자 계정 기억에만 씀
    if (r && r.ok) { _cgaDsgLearn(r.rows); r.rows = (r.rows || []).filter(x => !x.carry); _cgaNotifyNew(r); _cgaData = r; _cgaErr = ''; _cgaFail = 0; _cgaNextAt = 0; }
    else _cgaErr = !r ? 'NDS에서 읽지 못했어요.' : r.reason === 'noaccount' ? 'NDS 공용 계정이 이 PC에 없어요.' : r.reason === 'login' ? 'NDS 로그인 실패: ' + (r.error || '') : (r.error || 'NDS에서 읽지 못했어요.');
  } catch (e) { _cgaErr = 'NDS에서 읽지 못했어요.'; }
  finally { _cgaBusy = false; if (btn) setTimeout(() => btn.classList.remove('spin'), 400); }
  if (_cgaErr) {   // 쉬는 시간(위) — 화면에도 언제 다시 읽는지
    _cgaFail++;
    const wait = /^NDS 로그인 실패/.test(_cgaErr) ? 10 * 60e3 : Math.min(5 * 60e3, 20e3 * 2 ** _cgaFail);
    _cgaNextAt = Date.now() + wait;
    _cgaErr += ` (${wait >= 60e3 ? Math.round(wait / 60e3) + '분' : Math.round(wait / 1000) + '초'} 뒤 다시 읽어요 — 오른쪽 위 새로고침으로 바로)`;
  }
  _cgaPaint();
  if (manual && !_cgaErr) toast('새로 읽었어요.', 'success');
  _cgaUploadScan(manual);
  _cgaContentScan(manual);   // NDS 콘텐츠(결과물) — 의뢰마다 간격은 안에서
}
// 근무표 CG 인원이 아닌데 지금 CG를 하는 사람(데스크·XR 등) 카드에 붙일 그날 역할
function _cgaRoleTag(name, ds) {
  const s = (data.staff || []).find(x => x.name === name); if (!s) return '근무표 밖';
  const e = (data.schedule && data.schedule[ds]) || {}, id = s.id;
  if (e.cg && (e.cg.desk8 === id || e.cg.desk === id)) return deskName('a', ds);
  if (e.cg && e.cg.desk5 === id) return deskName('b', ds);
  if (e.morningDesk === id) return '오전데';
  if (e.vw && e.vw.desk === id) return 'VW데';
  if (e.danjik === id) return '당직';
  if (e.danjik2 === id) return '당직2';
  // 그날 표 칸 그대로(11-03 사용자 — CG 부서 최재영을 [사람 추가]로 넣었는데 오늘 표엔 'VW'인데 부서대로 'CG'로 보였음)
  const dp = String(deptOn(s, ds) || '근무').toUpperCase();
  const r = typeof workCellRole === 'function' ? workCellRole(e, s, ds) : '';
  const k = r && typeof WORK_TYPE_MAP !== 'undefined' ? WORK_TYPE_MAP[_normalizeImportedWorkType(r)] : null;
  const sub = t => t === dp ? t : t + '대체';   // 다른 부서 일을 하면 'VW대체'·'CG대체'(11-03 사용자)
  if (k === 'vw2' || k === 'cg2') return r;   // VW②·CG2(배우는 중)는 칸 글자 그대로
  if (k === 'vw-sub') return sub('VW');
  if (k === 'cg-sub') return sub('CG');
  if (r === 'XR') return 'XR';
  if (r && r !== '근무' && k !== 'work') return r;   // 8진·뉴.오·일근·조근·휴가 등은 칸 글자 그대로
  if (r === '근무') {   // 목록에서 정해진 칸 — 제 부서 목록 먼저, 아니면 들어 있는 목록(VW 대체 등)
    const ls = [['VW', e.vw && e.vw.workers], ['CG', e.cg && e.cg.workers], ['XR', e.xr], ['PROJECT', e.project], ['SPORTS', e.sports]].filter(([, a]) => (a || []).includes(id));
    if (ls.length) { const t = (ls.find(([t]) => t === dp) || ls[0])[0]; return t === 'VW' || t === 'CG' ? sub(t) : t; }
  }
  return dp;   // 엑셀 '정근'은 표의 부서 줄 그대로
}
// 새 의뢰(0001)가 생기면 한 번 알림 — 처음 읽을 때는 기억만
// 의뢰 제목으로 일 종류 짐작(10-21 사용자): '앵커터치'·'앵터'·'8터치' → 앵커터치, 'PT'·그냥 '터치' → PT (둘 다 주황 — 10-21 통일), 아니면 ''(CG 파랑)
function _cgaKw(title) {
  const t = String(title || '');
  if (/앵커\s*터치|앵터|8\s*터치/.test(t)) return 'anchor';
  if (/터치/.test(t) || /(^|[^A-Za-z])PT([^A-Za-z]|$)/i.test(t)) return 'pt';
  return '';
}
// 8뉴스 의뢰 큐시트 순서(10-21 사용자): 8시뉴스 의뢰를 그날 8뉴스 큐시트(빈 줄 뺀 순서)에서 찾아 번호 — 1~10번째는 가장 먼저 방송되니 목록 맨 위에 급한 순서대로·빨강주황 바탕·오른쪽 위 번호.
// 찾는 순서: 제목 맨 앞 이름(보통 '전병남 8리 CG 4컷'처럼 리포트 기자 이름) → 제목 속 아무 큐시트 기자 이름(맨 앞에 가까운 것) → 요청자 이름. 같은 기자가 여러 줄이면 앞 줄.
// 큐시트 줄은 앱이 의뢰 목록과 같이 줌(desktop/nds-cue.js cue8 — 앱 1.2.8~, 없으면 번호 없이 예전 그대로)
const CGA_URGENT = 10, CGA_NOT_NAME = new Set(['정치', '사회', '경제', '국제', '문화', '스포츠', '캐스터', '기상', '단신', '날씨']);
function _cga8Rank(r, cue) {
  const c = cue || (_cgaData && _cgaData.cue8); if (!c || !Array.isArray(c.items) || !r || (c.pgmId && r.pgm !== c.pgmId)) return 0;
  const by = new Map(); c.items.forEach(it => { const n = String(it.rptr || '').trim(); if (/^[가-힣]{2,5}$/.test(n) && !CGA_NOT_NAME.has(n) && !by.has(n)) by.set(n, it.no); });
  const t = String(r.title || '').replace(/^\s*(\[[^\]]*\]|\([^)]*\)|<[^>]*>)\s*/, ''), lead = (t.match(/^\s*([가-힣]{2,5})/) || [])[1];
  if (lead && by.has(lead)) return by.get(lead);
  let best = 0, at = Infinity; by.forEach((no, n) => { const i = t.indexOf(n); if (i >= 0 && i < at) { at = i; best = no; } });
  return best || by.get(String(r.requester || '').trim()) || 0;
}
// 시험 의뢰(10-21 사용자 '실제 의뢰가 오기 전에 어떻게 들어오는지 보여 줄 수 있게'): [시험 의뢰]를 누르면 가짜 의뢰가 몇 초 간격으로 하나씩 들어옴 —
// 들어오는 모양·알림 카드·8뉴스 1~10번째(맨 위·빨강주황·빨간 번호)·끌어다 배정(가짜는 화면에서만 배정됨)까지 실제처럼. NDS 에는 아무것도 안 가고 이 PC 화면에서만(window._cgaFakeRows).
// 8뉴스는 오늘 큐시트 기자 이름을 빌려 진짜 번호가 붙게(큐시트가 없거나 이름이 모자라면 가짜 큐시트). 다시 누르거나 10분 지나면 끝
let _cgaDemoT = [];
function _cgaDemoOn() { return Array.isArray(window._cgaFakeRows) && window._cgaFakeRows.some(x => x.demo); }
function _cgaDemoBtn() { const b = document.querySelector('#cga-root .cga-demo'); if (!b) return; const on = _cgaDemoOn(); b.classList.toggle('on', on); b.textContent = on ? '시험 끝내기' : '시험 의뢰'; }
function _cgaDemoApply() {   // NDS 를 다시 읽지 않고 바로 화면에(새 의뢰 알림 카드도)
  if (!_cgaData || _cgaData.day !== _cgaToday()) return;
  _cgaData.rows = (_cgaData.rows || []).filter(x => x.id > 0).concat(window._cgaFakeRows || []);
  if (window._cgaFakeCue8 && (!_cgaData.cue8 || window._cgaFakeCue8.force)) _cgaData.cue8 = window._cgaFakeCue8;
  _cgaNotifyNew(_cgaData); _cgaPaint(); _cgaDemoBtn();
}
function _cgaDemo() {
  if (_cgaDemoOn()) return _cgaDemoEnd();
  if (!_cgaData || _cgaData.day !== _cgaToday()) { toast('NDS 의뢰를 먼저 불러온 뒤에 해 주세요.', 'error'); return; }
  const ok = it => /^[가-힣]{2,5}$/.test(String(it.rptr || '')) && !CGA_NOT_NAME.has(it.rptr);
  let cue = _cgaData.cue8, names = cue && Array.isArray(cue.items) ? cue.items.filter(ok) : [];
  if (names.filter(i => i.no <= 10).length < 2 || !names.some(i => i.no > 10)) {
    cue = window._cgaFakeCue8 = { pgmId: (cue && cue.pgmId) || 39, fake: true, force: !!cue, items: ['김시험', '박예시', '이보기', '최연습', '정샘플', '한데모', '오시험', '윤예제', '장연습', '임보기', '강샘플', '조예시'].map((r, i) => ({ no: i + 1, rptr: r, title: '[시험] 리포트 ' + (i + 1) })) };
    names = cue.items;
  }
  const A = names.find(i => i.no >= 5 && i.no <= 10) || names.filter(i => i.no <= 10).pop();
  const B = names.find(i => i.no <= 4 && i !== A) || names.find(i => i.no <= 10 && i !== A), C = names.find(i => i.no > 10);
  const base = -(Date.now() % 1e6) * 10, pg = cue.pgmId || 39;
  const rows = [
    { requester: '편집제작부', requesterDept: '뉴스브리핑', title: '[시험] 뉴브A 무빙CG 2', reqCnt: 2, pgm: 53 },
    { requester: A.rptr, requesterDept: '사회부', title: `${A.rptr} 8리 CG 3컷 [시험]`, reqCnt: 3, pgm: pg },
    { requester: '시험요청', requesterDept: '정치부', title: `${B.rptr} 8리 CG [시험] — 요청자와 리포트 기자가 달라도 제목 앞 이름으로 찾아요`, reqCnt: 1, pgm: pg },
    { requester: C.rptr, requesterDept: '경제부', title: `${C.rptr} 8리 그래픽 [시험]`, reqCnt: 1, pgm: pg },
    { requester: '편집제작부', requesterDept: '뉴스브리핑', title: '[시험] 뉴스브리핑 DID 의뢰 (VW 의뢰)', reqCnt: 1, pgm: 53 },   // VW 쪽 의뢰(12-01 사용자 — 뉴스브리핑 편집부 DID 의뢰가 그런 것)
  ];
  window._cgaFakeRows = [];
  _cgaDemoT.forEach(clearTimeout);
  _cgaDemoT = rows.map((r, i) => setTimeout(() => {
    if (!Array.isArray(window._cgaFakeRows)) return;
    window._cgaFakeRows.push(Object.assign({ id: base - i - 1, status: '0001', inputAt: _cgmNow(), designer: '', demo: true, content: `<p><b>(시험 의뢰)</b> 이 화면에서만 보이는 가짜 의뢰예요. NDS 에는 없어요.</p><p>${_cgaEsc(r.title)}</p>` }, r));
    _cgaDemoApply();
  }, 400 + i * 2600));
  // 결과 영상 시험(10-26 사용자): 의뢰가 다 들어온 뒤 대기 중인 사람에게 '작업 중' 시험 의뢰 → 4초 뒤 그 옆에 [▶ 업로드됨](누르면 물결만, 영상은 안 엶)
  const tJob = 400 + rows.length * 2600 + 1500;
  _cgaDemoT.push(setTimeout(() => {
    if (!Array.isArray(window._cgaFakeRows)) return;
    const who = (document.querySelector('#cga-grid .cga-card.off[data-name]') || document.querySelector('#cga-grid .cga-card[data-name]') || {}).dataset;
    if (!who || !who.name) return;
    window._cgaFakeRows.push({ id: base - 9, status: '0002', inputAt: _cgmNow(), assignAt: _cgmNow(), designer: who.name, demo: true, requester: '편집제작부', requesterDept: '뉴스브리핑', title: '[시험] 결과 영상 업로드 — 오른쪽 칸을 눌러 보세요', reqCnt: 1, pgm: 53, content: '<p><b>(시험 의뢰)</b> 결과 영상이 업로드 폴더에 올라오면 이 의뢰 칸 오른쪽에 [업로드됨]이 붙어요.</p>' });
    _cgaDemoApply();
  }, tJob));
  _cgaDemoT.push(setTimeout(() => {
    if (!Array.isArray(window._cgaFakeRows)) return;
    window._cgaFakeUp = { [base - 9]: [{ name: '[시험] 결과 영상.mxf', path: '', demo: true }] };
    _cgaPaint(); setTimeout(_cgaShotWarm, 1200);
  }, tJob + 4000));
  // VW 의뢰 시험(12-01 사용자): 오늘 VW·조근 부서 사람(CG 근무자 목록에 없는) 두 명에게 뉴스브리핑 DID 의뢰가 배정된 모양 → 당직 줄 위 'VW' 줄에 따로 보임
  const vwDs = _cgaToday(), vwE = (data.schedule && data.schedule[vwDs]) || {}, vwToday = new Set([...((vwE.vw && vwE.vw.workers) || []), vwE.vw && vwE.vw.desk].filter(Boolean));
  const vwOf = s => { const d = String((typeof deptOn === 'function' ? deptOn(s, vwDs) : s.dept) || '').toUpperCase(); return d === 'VW' || d === '조근'; };
  const inCg = new Set(_cgaPeople(vwDs).map(p => p.name));
  const vwPeople = (data.staff || []).filter(s => s.active !== false && vwOf(s) && !inCg.has(s.name)).sort((a, b) => vwToday.has(b.id) - vwToday.has(a.id)).slice(0, 2);
  [['[시험] 뉴브A DID 무빙 2컷 (VW 의뢰)', 2], ['[시험] 뉴스브리핑 주요뉴스 DID 의뢰 (VW 의뢰)', 1]].forEach(([title, reqCnt], k) => {
    const p = vwPeople[k]; if (!p) return;
    _cgaDemoT.push(setTimeout(() => {
      if (!Array.isArray(window._cgaFakeRows)) return;
      window._cgaFakeRows.push({ id: base - 20 - k, status: '0002', inputAt: _cgmNow(), assignAt: _cgmNow(), designer: p.name, demo: true, requester: '편집제작부', requesterDept: '뉴스브리핑', title, reqCnt, pgm: 53, content: '<p><b>(시험 의뢰)</b> VW 부서 사람에게 배정된 VW 의뢰 모양이에요(당직 줄 위 VW 줄).</p>' });
      _cgaDemoApply();
    }, tJob + 6000 + k * 2600));
  });
  _cgaDemoT.push(setTimeout(_cgaDemoEnd, 10 * 60e3));
  window._cgaFakeRows.push({ id: base, status: '0004', demo: true, title: '', designer: '' });   // 시험 중 표시용(목록·카드엔 안 나옴: 완료·디자이너 없음)
  _cgaDemoBtn(); _cgaPaint();
  toast('시험 의뢰가 몇 초 간격으로 들어와요. NDS엔 아무것도 안 가요.', 'success');
}
function _cgaDemoEnd() {
  _cgaDemoT.forEach(clearTimeout); _cgaDemoT = [];
  window._cgaFakeRows = null; window._cgaFakeCue8 = null; window._cgaFakeUp = null;
  if (_cgaData) { _cgaData.rows = (_cgaData.rows || []).filter(x => x.id > 0); if (_cgaData.cue8 && _cgaData.cue8.fake) _cgaData.cue8 = null; }
  _cgaPaint(); _cgaDemoBtn();
  setTimeout(() => _cgaFetch(false), 300);   // 진짜 큐시트로 돌려놓기
}
function _cgaNotifyNew(r) {
  const req = (r.rows || []).filter(x => x.status === '0001'), fix = new Set((r.rows || []).filter(x => x.status === '0003').map(x => x.id));
  if (!_cgaSeen || _cgaSeen.day !== r.day) { _cgaSeen = { day: r.day, ids: new Set(req.map(x => x.id)), fix }; return; }
  const back = req.filter(x => _cgaSeen.fix.has(x.id));   // 보완요청이 풀려 다시 의뢰로(10-22)
  const fresh = req.filter(x => !_cgaSeen.ids.has(x.id) && !_cgaSeen.fix.has(x.id));
  req.forEach(x => _cgaSeen.ids.add(x.id)); _cgaSeen.fix = fix;
  if (back.length) {
    const b = back[0], t = back.length > 1 ? `보완이 끝난 의뢰 ${back.length}건` : '보완이 끝나 다시 의뢰가 들어왔어요';
    const bd = back.length > 1 ? back.map(x => x.requester).filter(Boolean).join(', ') : `${b.requester}${b.requesterDept ? ' (' + b.requesterDept + ')' : ''}${b.title ? ' — ' + b.title : ''}`;
    if (window.ndApp && window.ndApp.toast) window.ndApp.toast({ title: t, body: bd }); else toast(t + ' · ' + bd, 'success');
  }
  if (!fresh.length) return;
  const f = fresh[0], n8 = _cga8Rank(f, r.cue8), title = fresh.length > 1 ? `새 CG 의뢰 ${fresh.length}건` : n8 && n8 <= CGA_URGENT ? `급함 — 8뉴스 ${n8}번째 CG 의뢰가 들어왔어요` : '새 CG 의뢰가 들어왔어요';
  const body = fresh.length > 1 ? fresh.map(x => x.requester).filter(Boolean).join(', ') : `${f.requester}${f.requesterDept ? ' (' + f.requesterDept + ')' : ''}${f.title ? ' — ' + f.title : ''}`;
  if (window.ndApp && window.ndApp.toast) window.ndApp.toast({ title, body }); else toast(title + ' · ' + body, 'success');
}
// 칸 목록을 통째로 다시 그리지 않고 바뀐 것만 고침(10-20) — 그대로인 칸은 자리만 부드럽게 옮기고(FLIP), 내용이 바뀐 칸은 높이·내용이 스르륵,
// 새 칸은 enter(el, i)로 들어오고, 빠지는 칸은 그 자리에서 흐려지며 사라짐. items = [{ key, cls, html, attrs }]
function _cgaKeyed(host, items, enter) {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const old = new Map(); [...host.children].forEach(e => { if (e.dataset.k && !e.classList.contains('cga-leaving')) old.set(e.dataset.k, e); else if (!e.dataset.k) e.remove(); });
  const first = new Map(); old.forEach((e, k) => first.set(k, e.getBoundingClientRect()));
  const hostR = host.getBoundingClientRect(), keep = new Set(), fresh = [], changed = new Set();
  let prev = null;
  items.forEach(it => {
    let el = old.get(it.key);
    if (!el) { el = document.createElement('div'); el.dataset.k = it.key; fresh.push(el); }
    if (el._fxHold) el._fxPend = { cls: it.cls, html: it.html };   // 배정 물결 그림을 뜨는 중(_cgaAssignFx) — 이 카드는 그대로, 새 모습만 받아 둠
    else {
      const cls = it.cls + (el._fxNofx ? ' cga-nofx' : '');   // 물결 동안엔 CSS 전환 끔
      if (el.className !== cls) {
        // 의뢰 칸 상태가 바뀌면(의뢰→보완요청 등, 10-22) 바뀌기 전 모습을 잡아 두고 아래에서 스르륵 — 자리를 옮기면(insertBefore) CSS transition 이 안 걸려서 직접
        if (!reduce && old.has(it.key) && it.key.startsWith('r:')) { const cs = getComputedStyle(el); el._from = { opacity: cs.opacity, filter: cs.filter, backgroundColor: cs.backgroundColor }; }
        el.className = cls;
      }
      Object.entries(it.attrs || {}).forEach(([a, v]) => { if (el.getAttribute(a) !== v) el.setAttribute(a, v); });
      if (el._h !== it.html) { if (el._h !== undefined) changed.add(el); el.innerHTML = it.html; el._h = it.html; }
    }
    const ref = prev ? prev.nextSibling : host.firstChild;
    if (el !== ref) host.insertBefore(el, ref);
    prev = el; keep.add(it.key);
  });
  // 빠지는 칸: 제자리에 띄워 놓고 흐려지며 사라짐(나머지는 그 자리로 미끄러짐)
  old.forEach((e, k) => {
    if (keep.has(k)) return;
    const r = first.get(k);
    e.classList.add('cga-leaving');
    Object.assign(e.style, { position: 'absolute', left: (r.left - hostR.left + host.scrollLeft) + 'px', top: (r.top - hostR.top + host.scrollTop) + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0', pointerEvents: 'none' });
    if (reduce) { e.remove(); return; }
    e.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 380, easing: 'ease' }).onfinish = () => e.remove();
  });
  if (reduce) return;
  items.forEach(it => {
    const el = host.querySelector(`:scope > [data-k="${CSS.escape(it.key)}"]`); if (!el) return;
    const f = first.get(it.key);
    if (!f) return;
    const r = el.getBoundingClientRect(), dx = f.left - r.left, dy = f.top - r.top;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], _cgaSlowMove ? { duration: 1050, easing: 'cubic-bezier(.45,.05,.2,1)' } : { duration: 560, easing: 'cubic-bezier(.2,.8,.2,1)' });   // 배정 물결 뒤 앞자리로는 천천히(10-27)
    if (el._from) {   // 도착 모습은 CSS transition 을 잠깐 끄고 읽음(켜 둔 채 읽으면 아직 바뀌기 전 값이라 끝에 팍 바뀜)
      el.style.transition = 'none'; const cs = getComputedStyle(el), to = { opacity: cs.opacity, filter: cs.filter, backgroundColor: cs.backgroundColor }; el.style.transition = '';
      el.animate([el._from, to], { duration: 750, easing: 'ease' }); el._from = null;
    }
    if (changed.has(el)) {
      if (Math.abs(f.height - r.height) > 1) { el.style.overflow = 'hidden'; el.animate([{ height: f.height + 'px' }, { height: r.height + 'px' }], { duration: 480, easing: 'cubic-bezier(.2,.8,.2,1)' }).onfinish = () => { el.style.overflow = ''; }; }
      const c = el.querySelector('.cga-cbody'); if (c) c.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
      else [...el.children].forEach(x => x.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 520, easing: 'ease-out' }));   // 의뢰 칸 글자(보완요청 표시 등)도 스르륵
    }
  });
  fresh.forEach((el, i) => enter(el, i));
}
// 'N분째' 글자만 따로(30초마다) — 칸 내용 비교(_h)에 안 들어가게
function _cgaAgoFill(root) {
  const roots = root ? [root] : [document.getElementById('cga-root'), document.getElementById('cgp-pop')].filter(Boolean);   // 화면 + 사람 팝업
  roots.forEach(rt => rt.querySelectorAll('[data-at]').forEach(e => {
    const m = _cgaMin(e.dataset.at), t = e.dataset.kind === 'wait' ? (m == null ? '' : m < 1 ? '방금' : m + '분째 대기') : _cgaAgo(m);
    if (e.textContent !== t) e.textContent = t;
    const req = e.closest('.cga-req'); if (req && e.dataset.kind === 'wait') req.classList.toggle('late', m != null && m >= 15);
  }));
  _cgaOvf();
}
// 사람 카드 속 의뢰 칸의 요청자·시간 줄은 한 줄로(10-27 사용자 — [업로드됨] 칸이 생겨 좁아지면 줄이 넘어가 카드가 길어졌음) — 넘치는 줄만 오른쪽을 그라디언트로 흐리게(.ovf).
// 칸 너비·'N분째' 글자가 바뀌면 다시(그리기·30초·창 크기)
function _cgaOvf() {
  document.querySelectorAll('#cga-grid .cga-job[data-rid] > .cga-who, #cga-grid .cga-job[data-rid] > .cga-time, #cga-dj .cga-job[data-rid] > .cga-who, #cga-dj .cga-job[data-rid] > .cga-time')
    .forEach(el => { const o = el.scrollWidth > el.clientWidth + 1; if (el.classList.contains('ovf') !== o) el.classList.toggle('ovf', o); });
}
let _cgaFirstPaint = true;
function _cgaPaint() {
  const grid = document.getElementById('cga-grid'); if (!grid) return;
  const ds = _cgaToday(), people = _cgaPeople(ds), d = new Date();
  const rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [];
  const loaded = !!(_cgaData && _cgaData.day === ds);
  const byName = {};
  rows.forEach(r => { if (r.designer) (byName[r.designer] = byName[r.designer] || []).push(r); });
  const active = n => (byName[n] || []).filter(r => r.status === '0002').sort((a, b) => String(b.assignAt).localeCompare(String(a.assignAt)));
  // 카드에 없는 사람이 작업 중이면 그 사람 카드도(그날 역할 표시)
  const names = new Set(people.map(p => p.name));
  const dj = _cgaDanjik(ds).filter(p => !names.has(p.name)), djN = new Set(dj.map(p => p.name));   // 당직자는 아래 따로(위 목록에 이미 있으면 거기)
  // 작업 중인데 카드가 없는 사람(NDS 배정 + 직접 배정) — ×로 뺀 사람이어도 일이 생기면 보임(10-26 사용자: 뺀 최하늘이 그 뒤 NDS 배정을 받았는데 안 보였음). 일이 끝나면 다시 빠짐
  const extra = [...new Set([...rows.filter(r => r.status === '0002' && r.designer).map(r => r.designer), ..._cgmToday().filter(j => !j.done && j.name).map(j => j.name)])]
    .filter(n => !names.has(n) && !djN.has(n))
    .map(n => { const st = (data.staff || []).find(x => x.name === n); return { id: st ? st.id : '', name: n, tag: _cgaRoleTag(n, ds), extra: true }; });
  const busy = n => active(n).length > 0 || _cgmActive(n).length > 0;   // NDS 배정 또는 직접 배정(CG·앵커터치·PT)
  // 배정이 오래된 사람부터(10-20): 작업 중 = 지금 하는 일 중 가장 최근 배정 시각이 이른 순, 대기 = 오늘 마지막 배정 시각이 이른 순(오늘 한 번도 없으면 맨 앞).
  // 시각은 NDS 배정(assignAt)과 직접 배정(at) 둘 다 'YYYY-MM-DD HH:MM:SS'(한국 시각)라 글자 비교. 같으면 근무표 순서 그대로(정렬이 안정적)
  const lastAt = (n, onlyActive) => [...(byName[n] || []).filter(r => (onlyActive ? r.status === '0002' : (r.status === '0002' || r.status === '0004'))).map(r => String(r.assignAt || '')),
    ..._cgmToday().filter(j => j.name === n && (!onlyActive || !j.done)).map(j => String(j.at || ''))].filter(Boolean).sort().pop() || '';
  const byOld = onlyActive => (x, y) => lastAt(x.name, onlyActive).localeCompare(lastAt(y.name, onlyActive));
  // 하는 일(NDS 의뢰)이 모두 결과물까지 올라온 사람(카드 초록 'up')은 맨 앞(10-27 사용자)
  const isUp = n => { const a = active(n); return a.length > 0 && _cgmActive(n).length === 0 && a.every(r => _cgaUpN(r.id) > 0); };
  const work = [...people.filter(p => busy(p.name)), ...extra].sort((x, y) => (isUp(y.name) - isUp(x.name)) || byOld(true)(x, y)), idle = people.filter(p => !busy(p.name)).sort(byOld(false));
  const can = _cgaCanEdit(), pop = _cgaPopOn();
  const sub = `CG제작 가능 인원 ${work.length + idle.length}명` + (can ? '' : ' · 배정·사람 넣고 빼기는 오늘 데스크만') + (_cgaDemoOn() ? ' · 시험 중(가짜 의뢰 — NDS엔 안 가요)' : '');   // 10-20 사용자: 날짜·기준 시각 등은 빼고 이것만
  const addBtn = document.querySelector('#cga-root .cga-addp'); if (addBtn) addBtn.style.display = can ? '' : 'none';
  const pushSw = document.querySelector('#cga-root .cga-pushsw'); if (pushSw) { pushSw.style.display = can ? '' : 'none'; const i = pushSw.querySelector('input'); if (i.checked !== _cgaPushOn()) i.checked = _cgaPushOn(); }   // 배정 알림 토글(10-27) — 배정할 수 있는 사람만
  const subEl = document.getElementById('cga-sub'); if (subEl.textContent !== sub) subEl.textContent = sub;
  const stat = loaded ? `<span class="cga-pill on"><i></i>작업 중 ${work.length}</span><span class="cga-pill">대기 ${idle.length}</span>` : '';
  const statEl = document.getElementById('cga-stat'); if (statEl._h !== stat) { statEl.innerHTML = stat; statEl._h = stat; }
  const msg = document.getElementById('cga-msg'); if (msg.textContent !== _cgaErr) msg.textContent = _cgaErr; msg.hidden = !_cgaErr;
  // 오른쪽: 사람 카드(작업 중 먼저). 성씨 동그라미는 뺌(10-20)
  const card = p => {
    const a = active(p.name), mj = _cgmActive(p.name), on = a.length > 0 || mj.length > 0;
    // 하는 일(NDS 의뢰)이 모두 결과 영상까지 올라왔으면(10-26 사용자): '작업 중…' → '작업 업로드함.', 깜빡임(카드 빛·점·말줄임표) 멈춤. 직접 배정 일이 남아 있으면 그대로
    const allUp = isUp(p.name);
    const manHtml = mj.map(j => `<div class="cga-job man k-${_cgmKey(j.kind)}"><div class="cga-who"><b>${_cgaEsc(j.kind)}</b><small>직접 배정${j.by ? ' · ' + _cgaEsc(j.by) : ''}</small>${can ? `<button type="button" class="cga-done" onclick="_cgmDone('${_cgaEsc(j.id)}')">완료</button>` : ''}</div>
        <div class="cga-time"><span>배정 <b>${_cgaHM(j.at)}</b></span><span class="cga-ago" data-at="${_cgaEsc(j.at)}"></span></div></div>`).join('');
    let body;
    if (!loaded) body = `<div class="cga-wait">${_cgaErr ? '' : '불러오는 중…'}</div>`;
    else if (on) body = (allUp ? '<div class="cga-now up">작업 업로드함.</div>' : `<div class="cga-now">작업 중<span class="cga-dots"><i>.</i><i>.</i><i>.</i></span></div>`) + manHtml + _cgaResShown(a).map(r => { const n8 = _cga8Rank(r), u8 = n8 > 0 && n8 <= CGA_URGENT, kw = u8 ? 'urgent' : _cgaKw(r.title);   // 8뉴스 1~10번째는 배정된 뒤에도 빨강+번호(10-21)
        const up = _cgaUpN(r.id);   // 결과물(업로드 폴더 파일 또는 NDS 콘텐츠) — 오른쪽 1/4 칸(10-26), 시험 의뢰는 _cgaFakeUp
        return `${up ? '<div class="cga-jrow">' : ''}<div class="cga-job${kw ? ' kw k-' + kw : ''}" data-rid="${Number(r.id) || 0}" title="${u8 ? `8뉴스 큐시트 ${n8}번째 — ` : ''}눌러서 의뢰 크게 보기">${u8 ? `<span class="cga-jno">${n8}</span>` : ''}
        <div class="cga-who"><b>${_cgaEsc(r.requester || '요청자 없음')}</b>${r.requesterDept ? `<small>${_cgaEsc(r.requesterDept)}</small>` : ''}${r.reqCnt > 1 ? `<em>${r.reqCnt}건</em>` : ''}</div>
        ${r.title ? `<div class="cga-ttl" title="${_cgaEsc(r.title)}">${_cgaEsc(r.title)}</div>` : ''}
        <div class="cga-time"><span>의뢰 <b>${_cgaHM(r.inputAt)}</b></span><span>배정 <b>${_cgaHM(r.assignAt)}</b></span><span class="cga-ago" data-at="${_cgaEsc(r.assignAt)}"></span></div>${_cgaRes[r.id] ? _cgaResBar(r.id) : ''}
      </div>${up ? `<button type="button" class="cga-play${kw ? ' k-' + kw : ''}" data-play="${Number(r.id) || 0}" title="업로드된 결과 영상을 NewsPlayer로 보기${up > 1 ? ` (비슷한 이름 ${up - 1}개 더)` : ''}">${CGA_PLAY_IC}<b>업로드됨</b></button></div>` : ''}`; }).join('') + (a.length > 2 ? `<div class="cga-more">+${a.length - 2}건 더</div>` : '');
    else body = '<div class="cga-idle">대기 중</div>';   // 끝난 CG는 안 보여 줌(10-20)
    // 카드 빛 색(10-21 사용자): 손으로 넣은 앵커터치·PT·3D·XR 이나 제목에 PT·터치·앵터가 든 의뢰가 있으면 그 색(그중 최근 것) — 나중에 CG 의뢰가 붙어도
    // 그건 그 PT 내용이라 PT 색 그대로. 그런 게 없으면 CG 파랑
    const special = [...a.map(r => ({ at: String(r.assignAt || ''), k: _cgaKw(r.title) })), ...mj.map(j => ({ at: String(j.at || ''), k: _cgmKey(j.kind) }))]
      .filter(x => x.k && x.k !== 'cg').sort((x, y) => y.at.localeCompare(x.at))[0];
    const tone = on && special ? ' k-' + special.k : '';   // 앵커터치·PT 주황 · 3D·XR 보라(10-26 XR도 보라) · 그 밖 파랑
    return { key: 'p:' + (p.id || p.name), cls: 'cga-card' + (on ? ' on' : loaded ? ' off' : '') + (on && allUp ? ' up' : '') + tone + (pop ? ' pop' : ''), attrs: Object.assign({ 'data-name': p.name, 'data-sid': p.id || '' }, pop ? { role: 'button', tabindex: '0', 'aria-label': `${p.name} ${on ? '작업 중' : '대기'} — 오늘 처리한 CG 보기` } : { role: 'group', 'aria-label': `${p.name} ${on ? '작업 중' : '대기'} (오른쪽 클릭: CG·앵커터치·PT 배정)` }),
      html: `<span class="cga-dot" aria-hidden="true"></span>${p.id && can && !p.extra ? `<button type="button" class="cga-x" onclick="_cgaDel('${_cgaEsc(p.id)}')" title="오늘 이 화면에서 빼기" aria-label="${_cgaEsc(p.name)} 빼기">×</button>` : ''}
      <div class="cga-top"><div class="cga-nm"><b>${_cgaEsc(p.name)}</b><span class="cga-tag${p.extra ? ' x' : ''}">${_cgaEsc(p.tag || 'CG')}</span></div></div>
      <div class="cga-cbody">${body}</div>` };
  };
  // VW 부서 사람(12-01 사용자 — VW 의뢰가 이리로 들어와 작업 중으로 끼어 보임): 오늘 CG 근무자 목록엔 없고 작업이 생겨 들어온 사람(extra) 중 그날 부서가 VW·조근이면
  // 당직 줄 위에 'VW' 선을 긋고 따로. 일이 끝나 빠지면 선도 같이 없어짐
  // 12-02 사용자(김예지 'VW②' 가 VW 의뢰를 하는데 위에 끼어 있음): 부서가 VW 가 아니어도 그날 칸이 VW·VW②·VW데·VW대체·조근이면 VW 쪽. 반대로 VW 부서라도 그날 'CG대체' 등 CG 일이면 위에 그대로
  const vwSide = p => { const tg = String(p.tag || '').toUpperCase(); if (/^(VW|조근)/.test(tg)) return true; if (/^CG/.test(tg)) return false;
    const st = p.id ? staffById(p.id) : (data.staff || []).find(x => x.name === p.name); const dp = String((st && (typeof deptOn === 'function' ? deptOn(st, ds) : st.dept)) || '').toUpperCase(); return dp === 'VW' || dp === '조근'; };
  const vwWork = work.filter(p => p.extra && vwSide(p)), mainWork = work.filter(p => !vwWork.includes(p));
  const cards = [...mainWork, ...idle].map(card);
  if (_cgaFreeze) { const ord = new Map([...grid.children].map((e, i) => [e.dataset.k, i])), at = c => (ord.has(c.key) ? ord.get(c.key) : 1e9); cards.sort((a, b) => at(a) - at(b)); }   // 배정 물결 동안엔 자리 그대로(_cgaAssignFx)
  if (!cards.length) cards.push({ key: 'empty', cls: 'cga-empty', html: '오늘 근무표에 CG 근무자가 없어요.' });
  const djCards = [...(vwWork.length ? [{ key: 'sep:vw', cls: 'cga-sep', attrs: { role: 'separator' }, html: '<span>VW</span>' }, ...vwWork.map(card)] : []),
    ...(dj.length ? [{ key: 'sep:danjik', cls: 'cga-sep', attrs: { role: 'separator' }, html: '<span>당직</span>' }, ...dj.map(card)] : [])];   // 선 하나 + 당직자 카드(배정도 똑같이) — 오른쪽 맨 아래(#cga-dj), VW 사람은 그 위
  const firstPaint = _cgaFirstPaint && loaded; if (loaded) _cgaFirstPaint = false;
  const cardIn = (el, i) => el.animate([{ opacity: 0, transform: 'translateY(10px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: firstPaint ? i * 35 : 0, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  _cgaKeyed(grid, cards, cardIn);
  const djHost = document.getElementById('cga-dj'); if (djHost) _cgaKeyed(djHost, djCards, cardIn);
  // 왼쪽: 배정 기다리는 의뢰(의뢰·보완요청), 오래된 것부터 위로 쌓임. 새 의뢰는 아래에서 스르륵 올라옴. 15분 넘으면 빨강, 보완요청은 회색(맨 아래), ×로 이 앱에서만 숨김
  const hid = new Set(Object.keys(_cgaHideGet()));   // 숨긴 의뢰 '번호:상태' — 날이 바뀌어도 그대로(10-26)
  const all = rows.filter(r => (r.status === '0001' || r.status === '0003') && !r.carry);   // 지난 날 의뢰는 불러올 때 이미 뺌(10-27)
  const rk = new Map(all.map(r => { const n = r.status === '0001' ? _cga8Rank(r) : 0; return [r.id, n && n <= CGA_URGENT ? n : 0]; })), urg = r => rk.get(r.id) || 0;   // 8뉴스 1~10번째(10-21)
  const wait = all.filter(r => !hid.has(r.id + ':' + r.status)).sort((a, b) => ((a.status === '0003') - (b.status === '0003')) || ((urg(b) > 0) - (urg(a) > 0)) || (urg(a) - urg(b)) || String(a.inputAt).localeCompare(String(b.inputAt)));
  const nHid = all.length - wait.length, nReq = wait.filter(r => r.status === '0001').length;
  const item = r => {
    const fix = r.status === '0003', n8 = urg(r);
    const xb = `<button type="button" class="cga-x" onclick="_cgaHide(${Number(r.id) || 0}, '${fix ? '0003' : '0001'}')" title="${fix ? '보완이 끝나 다시 의뢰가 되면 또 보여요' : '이 앱에서만 숨기기(NDS엔 그대로)'}" aria-label="의뢰 숨기기">×</button>`;
    return { key: 'r:' + r.id, cls: 'cga-req' + (fix ? ' fix' : can ? ' drag' : '') + (n8 ? ' urgent' : ''), attrs: fix ? { draggable: 'false' } : { draggable: 'false', 'data-rid': String(r.id), title: can ? '누르면 크게 보기 · 끌어서 사람 카드에 놓으면 배정' : '누르면 크게 보기' },
      // × — 급한 칸(8뉴스 번호)은 이름 줄 번호 바로 왼쪽에 같이(.cga-nox, 11-25 사용자: 번호와 '방금' 사이에 끼어 이상함), 그 밖은 이름 줄 오른쪽 끝
      html: (n8 ? `<div class="cga-nox">${xb}<span class="cga-no" title="8뉴스 큐시트 ${n8}번째 아이템 — 먼저 방송돼요">${n8}</span></div>` : xb)
        + `<div class="cga-who"><b>${_cgaEsc(r.requester)}</b>${r.requesterDept ? `<small>${_cgaEsc(r.requesterDept)}</small>` : ''}${r.reqCnt > 1 ? `<em>${r.reqCnt}건</em>` : ''}${fix ? '<em class="cga-fix">보완요청</em>' : ''}</div>`
        + (r.title ? `<div class="cga-ttl" title="${_cgaEsc(r.title)}">${_cgaEsc(r.title)}</div>` : '')
        + `<div class="cga-time"><span>의뢰 <b>${_cgaHM(r.inputAt)}</b></span>${fix ? '<span class="cga-ago">보완 기다림</span>' : `<span class="cga-ago" data-kind="wait" data-at="${_cgaEsc(r.inputAt)}"></span>`}</div>`
        + (qp ? `<button type="button" class="cga-prt" data-prt="${Number(r.id) || 0}" title="바로 인쇄 — 지난번 인쇄 창에서 고른 프린터·설정 그대로" aria-label="이 의뢰 바로 인쇄">${CGA_PRT_IC}<span class="cga-prt-bar" aria-hidden="true"><i></i></span></button>` : '') };
  };
  const qp = !!(window.ndApp && window.ndApp.printHtml);   // 카드 오른쪽 [인쇄](11-25, _cgaQuickPrint) — 앱에서만
  const list = document.getElementById('cga-reqs');
  const cnt = document.getElementById('cga-reqn'), cntT = loaded ? String(nReq) : '…'; if (cnt.textContent !== cntT) cnt.textContent = cntT;
  if (!_cgaPull) _cgaKeyed(list, wait.map(item), (el, i) => {   // 물방울을 끄는 동안엔 목록을 다시 그리지 않음(끄는 칸이 바뀌지 않게)
    // 목록 바닥(창 아래)에서 올라와 제자리에 쌓임 — 새로 여러 건이면 하나씩
    const lb = list.getBoundingClientRect().bottom, r = el.getBoundingClientRect(), dy = Math.max(60, lb - r.top);
    const cs = getComputedStyle(el), o = +cs.opacity, gf = cs.filter === 'none' ? '' : ' ' + cs.filter;   // 보완요청(흐림·회색)이면 그 모습으로 끝나게(10-22)
    // 10-20 '더 부드럽게 천천히': 1.5초, 하나씩 0.35초 간격, 끝에서 살짝 감속 + 흐릿→선명
    el.animate([{ opacity: 0, transform: `translateY(${dy}px) scale(.98)`, filter: 'blur(3px)' + gf }, { opacity: .85 * o, filter: 'blur(0px)' + gf, offset: .55 }, { opacity: o, transform: 'none', filter: 'blur(0px)' + gf }], { duration: 1500, delay: i * 350, easing: 'cubic-bezier(.22,.9,.24,1)', fill: 'backwards' });
  });
  _cgaQpPaint();   // 인쇄 중인 의뢰는 다시 그린 뒤에도 막대 그대로
  const none = document.getElementById('cga-none'); none.hidden = !(loaded && !wait.length);
  const un = document.getElementById('cga-unhide'); un.hidden = !nHid;   // 왼쪽 아래 '숨긴 의뢰 n' → 눌러서 모아 보기(10-26 사용자)
  if (nHid) { const h = `${CGA_EYEOFF_IC}숨긴 의뢰 <b>${nHid}</b>`; if (un._h !== h) { un.innerHTML = h; un._h = h; } un.title = '숨긴 의뢰 모아 보기 — 다시 보이게 할 수 있어요'; }
  if (document.getElementById('cga-hidpop')) _cgaHiddenFill();   // 모아 보기 창이 열려 있으면 같이
  // 당직 줄 바로 위 오른쪽 끝 [숨긴 사람 n](10-26 사용자) — 오늘 ×로 뺀 사람(모든 PC 공용), 누르면 목록·다시 넣기
  const delN = (_cgaAdjGet().del || []).filter((id) => staffById(id)).length, dbar = document.getElementById('cga-delbar'), dbtn = document.getElementById('cga-delp');
  if (dbar && dbtn) { dbar.hidden = !delN; if (delN) { const h = `${CGA_EYEOFF_IC}숨긴 사람 <b>${delN}</b>`; if (dbtn._h !== h) { dbtn.innerHTML = h; dbtn._h = h; } dbtn.title = '오늘 이 화면에서 뺀 사람 — 눌러서 보기·다시 넣기'; } }
  if (document.getElementById('cga-delpop')) _cgaDelFill();
  _cgaAgoFill();
  _cgaResFill();   // 결과물 올리는 막대(%) — 칸 내용 비교(_h)에 안 들어가게 따로
  _cgpPaint();   // 사람 팝업이 열려 있으면 같이
}

// 카드를 누르면: 왼쪽 이름·오늘 요약 / 오른쪽 오늘 처리한 CG(작업 중 + 완료, 최근 것부터). 열려 있는 동안 20초마다 같이 새로 그림
let _cgpName = '';
const CGP_SHOW_COUNTS = true;   // 완료·작업 중·요청 건수 칸
function _cgaPersonPop(name) {
  if (!name) return;
  document.getElementById('cgp-pop')?.remove();
  _cgpName = name;
  const el = document.createElement('div'); el.id = 'cgp-pop'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cgp-card" role="dialog" aria-modal="true" aria-labelledby="cgp-t">
    <div class="wt-head cgp-head"><span id="cgp-t"></span><button type="button" class="cgp-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="cgp-body"><aside class="cgp-left" id="cgp-left"></aside><section class="cgp-right"><h4>오늘 처리한 CG</h4><div class="cgp-list" id="cgp-list"></div></section></div>
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); _cgpName = ''; document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape' && !document.getElementById('cga-view') && !document.getElementById('cga-pv')) { e.stopPropagation(); close(); } };   // 위에 의뢰 크게 보기·인쇄가 떠 있으면 그것부터
  document.addEventListener('keydown', onKey, true);
  el.querySelector('.cgp-x').onclick = close;
  // 오늘 처리한 CG 칸을 누르면 그 의뢰 크게 보기(10-22 사용자 — 팝업 위로 뜸)
  const openRow = e => { const row = e.target.closest('.cgp-row[data-rid]'); if (!row) return; const id = Number(row.dataset.rid) || 0; if (id) _cgaReqOpen(id); };
  el.querySelector('#cgp-list').addEventListener('click', openRow);
  el.querySelector('#cgp-list').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRow(e); } });
  el.addEventListener('click', e => { if (e.target === el) close(); });
  _cgpPaint();
  el.querySelector('.cgp-x').focus();
}
function _cgpPaint() {
  const el = document.getElementById('cgp-pop'); if (!el || !_cgpName) return;
  const ds = _cgaToday(), name = _cgpName;
  const rows = ((_cgaData && _cgaData.day === ds && _cgaData.rows) || []).filter(r => r.designer === name && (r.status === '0002' || r.status === '0004'));
  const on = rows.filter(r => r.status === '0002'), done = rows.filter(r => r.status === '0004');
  const p = _cgaPeople(ds).find(x => x.name === name), tag = p ? (p.tag || 'CG') : _cgaRoleTag(name, ds);
  const cnt = rows.reduce((n, r) => n + (r.reqCnt || 1), 0);
  const mins = done.map(r => { const a = Date.parse(String(r.assignAt).replace(' ', 'T')), b = Date.parse(String(r.doneAt).replace(' ', 'T')); return isNaN(a) || isNaN(b) ? null : Math.max(0, Math.round((b - a) / 60000)); }).filter(x => x != null);
  const avg = mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null;
  const firstAssign = rows.map(r => r.assignAt).filter(Boolean).sort()[0], lastDone = done.map(r => r.doneAt).filter(Boolean).sort().pop();
  el.querySelector('#cgp-t').textContent = `${name}님의 오늘 CG`;
  el.querySelector('#cgp-left').innerHTML = `<div class="cgp-name">${_cgaEsc(name)}</div><span class="cga-tag">${_cgaEsc(tag)}</span>
    <div class="cgp-state${on.length ? ' on' : ''}"><i></i>${on.length ? '작업 중' : '대기 중'}</div>
    <div class="cgp-stats"${CGP_SHOW_COUNTS ? '' : ' hidden'}><div><b>${done.length}</b><small>완료</small></div><div><b>${on.length}</b><small>작업 중</small></div><div><b>${cnt}</b><small>요청 건수</small></div></div>
    <dl class="cgp-meta"><div><dt>첫 배정</dt><dd>${_cgaHM(firstAssign) || '—'}</dd></div><div><dt>마지막 완료</dt><dd>${_cgaHM(lastDone) || '—'}</dd></div><div><dt>평균 제작</dt><dd>${avg != null ? avg + '분' : '—'}</dd></div></dl>`;
  const list = [...on, ...done.sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)))];
  el.querySelector('#cgp-list').innerHTML = list.length ? list.map(r => {
    const live = r.status === '0002', took = live ? null : (() => { const a = Date.parse(String(r.assignAt).replace(' ', 'T')), b = Date.parse(String(r.doneAt).replace(' ', 'T')); return isNaN(a) || isNaN(b) ? null : Math.max(0, Math.round((b - a) / 60000)); })();
    return `<div class="cgp-row${live ? ' on' : ''}" data-rid="${Number(r.id) || 0}" role="button" tabindex="0" title="눌러서 의뢰 크게 보기">
      <div class="cgp-row-h"><div class="cga-who"><b>${_cgaEsc(r.requester || '요청자 없음')}</b>${r.requesterDept ? `<small>${_cgaEsc(r.requesterDept)}</small>` : ''}${r.reqCnt > 1 ? `<em>${r.reqCnt}건</em>` : ''}</div><span class="cgp-badge">${live ? '작업 중' : '완료'}</span></div>
      ${r.title ? `<div class="cgp-ttl">${_cgaEsc(r.title)}</div>` : ''}
      <div class="cga-time"><span>의뢰 <b>${_cgaHM(r.inputAt)}</b></span><span>배정 <b>${_cgaHM(r.assignAt)}</b></span>${live ? '' : `<span>완료 <b>${_cgaHM(r.doneAt)}</b></span>`}<span class="cga-ago"${live ? ` data-at="${_cgaEsc(r.assignAt)}"` : ''}>${live ? '' : took != null ? took + '분 걸림' : ''}</span></div>
    </div>`;
  }).join('') : `<p class="cgp-none">${_cgaData ? '오늘 처리한 CG가 아직 없어요.' : '불러오는 중…'}</p>`;
  _cgaAgoFill(el);
}

// ── 직접 배정(10-20): CG(손으로)·앵커터치·PT 처럼 NDS에 안 올라오는 일 — 카드 오른쪽 클릭 → [CG 배정]/[앵커터치 배정]/[PT 배정]/[완료]
// 저장 = nd_data id='cgman'(main 밖 — 자주 바뀌어서), payload.days[날짜] = [{ id, sid, name, kind, at:'YYYY-MM-DD HH:MM:SS'(한국 시각), by, done }]
// 여러 PC가 같이 봄(20초마다 읽음). 쓸 때는 updated_at 낙관적 잠금 + 재시도. 7일 지난 날짜는 지움. 관리자 테스트 모드는 저장 안 함(화면에만)
const CGM_KINDS = ['CG', '앵커터치', 'PT', '3D CG', 'XR'];   // 앵커터치 = 흔히 '앵터'. 색: CG 파랑·앵커터치·PT 주황·3D CG·XR 보라(10-21, 10-26 XR 초록→보라)
// 종류별 색(카드 빛·깜빡이는 점·'작업 중' 글자·칸 색이 이 색 — css --g: CG 파랑·앵커터치·PT 주황)과 메뉴 아이콘. NDS CG 배정도 'cg'(파랑)
const CGM_KIND = {
  'CG': { key: 'cg', ic: '<path d="M12 3 3 7.5l9 4.5 9-4.5L12 3z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>' },
  '앵커터치': { key: 'anchor', ic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21M8.5 21h7"/>' },
  'PT': { key: 'pt', ic: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/><path d="m8 12 3-3 2 2 3-3"/>' },
  '3D CG': { key: 'k3d', ic: '<path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7z"/><path d="M3.5 7 12 11.5 20.5 7"/><path d="M12 11.5v10"/>' },
  'XR': { key: 'xr', ic: '<path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-3.5l-2-2.5h-3l-2 2.5H5a2 2 0 0 1-2-2z"/><circle cx="8" cy="12" r="1.6"/><circle cx="16" cy="12" r="1.6"/>' }
};
const _cgmKey = k => (CGM_KIND[k] && CGM_KIND[k].key) || 'cg';
const _cgmIc = k => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(CGM_KIND[k] || CGM_KIND.CG).ic}</svg>`;
let _cgmData = null, _cgmUa = null, _cgmSeeded = false, _cgmPolledAt = 0;
// 공용 기록 자리(11-08 — Supabase 무료 전송량 초과로 막힌 뒤 사용자 'PC 에서만 쓰는 건 회사 네트워크 드라이브로'):
// 새 근무표 앱(1.4.0~, 공유 폴더 다리 ndApp.shareRead·shareWrite)이면 회사 공유 폴더 — 5초마다 읽어도 서버를 안 씀(desktop/share-store.js).
// 옛 앱·웹은 Supabase nd_data 'cgman' 그대로, 단 바뀌었을 때만 내용을 받고(sbRowChanged) 손 안 댈 때는 덜 자주(_cgmGap). 옛 앱과 새 앱은 서로 안 보임 → 모두 새 앱으로
const _cgmShare = () => !!(window.ndApp && typeof window.ndApp.shareRead === 'function' && typeof window.ndApp.shareWrite === 'function');
const _cgmPrune = pay => {
  const keep = new Date(Date.now() + 9 * 3600e3 - 7 * 864e5).toISOString().slice(0, 10);
  Object.keys(pay.days).forEach(k => { if (k < keep) delete pay.days[k]; });
  if (pay.adj && typeof pay.adj === 'object') Object.keys(pay.adj).forEach(k => { if (k < keep) delete pay.adj[k]; });
};
const _cgmNow = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
function _cgmToday() { return ((_cgmData && _cgmData.days && _cgmData.days[_cgaToday()]) || []); }
function _cgmActive(name) { return _cgmToday().filter(j => j.name === name && !j.done).sort((a, b) => String(b.at).localeCompare(String(a.at))); }
async function _cgmLoad() {
  try {
    if (_cgmShare()) {
      const r = await window.ndApp.shareRead('cgman');
      if (!r || !r.ok) return;   // 공유 폴더가 잠깐 안 보임 — 화면은 그대로
      if (!r.data && !r.ver && !_cgmSeeded) { _cgmSeeded = true; await _cgmSeedShare(); return; }
      _cgmData = (r.data && typeof r.data === 'object') ? r.data : { days: {} };
      return;
    }
    const x = await sbRowChanged('cgman', _cgmData ? _cgmUa : null);
    if (!x || !x.changed) return;
    _cgmData = (x.payload && typeof x.payload === 'object') ? x.payload : { days: {} }; _cgmUa = x.ua;
  } catch (e) { /* 다음에 */ }
}
// 공유 폴더에 아직 기록이 없으면(처음 한 번) 서버에 있던 걸 옮겨 시작 — 서버를 못 읽으면 빈 채로. 다른 PC가 먼저 만들었으면 그걸 씀
async function _cgmSeedShare() {
  let pay = null;
  try { const r = await fetch(`${SB_URL}/rest/v1/nd_data?id=eq.cgman&select=payload`, { headers: SB_HEADERS, cache: 'no-store' }); if (r.ok) { const a = await r.json(); pay = a && a[0] && a[0].payload; } } catch (e) { /* 서버 막힘 등 */ }
  if (!pay || typeof pay !== 'object') pay = {};
  if (!pay.days || typeof pay.days !== 'object') pay.days = {};
  _cgmPrune(pay);
  const w = await window.ndApp.shareWrite('cgman', pay, 0);
  if (w && w.ok) { _cgmData = pay; return; }
  const r = await window.ndApp.shareRead('cgman');
  _cgmData = (r && r.ok && r.data && typeof r.data === 'object') ? r.data : (_cgmData || { days: {} });
}
async function _cgmCommit(mutate) {   // ※ 같은 파일의 ctr 칸 = 잠근 파견·프리랜서 명단(js/contract-staff.js) — 모르는 칸은 지우지 말고 그대로 쓸 것
  if (typeof isAdminTest !== 'undefined' && isAdminTest) { _cgmData = _cgmData || { days: {} }; mutate(_cgmData); toast('관리자 테스트 모드라 저장되지 않아요(화면에만).', 'error'); return true; }
  if (_cgmShare()) {   // 공유 폴더: 읽은 판(ver)이 그대로일 때만 씀(desktop/share-store.js 잠금) — 그사이 다른 PC가 바꿨으면 다시 읽고 고침
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = await window.ndApp.shareRead('cgman');
      if (!r || !r.ok) return false;
      const pay = (r.data && typeof r.data === 'object') ? r.data : {};
      if (!pay.days || typeof pay.days !== 'object') pay.days = {};
      mutate(pay); _cgmPrune(pay);
      const w = await window.ndApp.shareWrite('cgman', pay, r.ver || 0);
      if (w && w.ok) { _cgmData = pay; return true; }
      if (!w || !w.conflict) return false;
      await new Promise(res => setTimeout(res, 70 + attempt * 110 + Math.floor(Math.random() * 140)));
    }
    return false;
  }
  const url = `${SB_URL}/rest/v1/nd_data?id=eq.cgman`;
  for (let attempt = 0; attempt < 6; attempt++) {
    let remote = null;
    try { const g = await fetch(`${url}&select=payload,updated_at`, { headers: SB_HEADERS, cache: 'no-store' }); if (!g.ok) return false; const a = await g.json(); remote = (a && a[0]) || null; }
    catch (e) { return false; }
    const pay = (remote && remote.payload && typeof remote.payload === 'object') ? remote.payload : {};
    if (!pay.days || typeof pay.days !== 'object') pay.days = {};
    mutate(pay); _cgmPrune(pay);
    const nowIso = new Date().toISOString(), H = Object.assign({}, SB_HEADERS, { 'Prefer': 'return=representation' });
    try {
      if (!remote) {
        const pr = await fetch(`${SB_URL}/rest/v1/nd_data`, { method: 'POST', headers: H, body: JSON.stringify({ id: 'cgman', payload: pay, updated_at: nowIso }) });
        if (pr.ok) { _cgmData = pay; _cgmUa = null; return true; }
        if (pr.status !== 409) return false;   // 그사이 누가 만들었으면 다시 읽고 고침
      } else {
        const pr = await fetch(`${url}&updated_at=eq.${encodeURIComponent(remote.updated_at)}&select=id,updated_at`, { method: 'PATCH', headers: H, body: JSON.stringify({ payload: pay, updated_at: nowIso }) });   // 돌려받는 건 id·시각만(11-08)
        if (!pr.ok) return false;
        const rows = await pr.json();
        if (Array.isArray(rows) && rows.length) { _cgmData = pay; _cgmUa = rows[0].updated_at || nowIso; return true; }
      }
    } catch (e) { return false; }
    await new Promise(res => setTimeout(res, 70 + attempt * 110 + Math.floor(Math.random() * 140)));
  }
  return false;
}
async function _cgmAssign(sid, name, kind) {
  document.getElementById('cga-ctx')?.remove();
  if (!_cgaCanEdit()) return _cgaNoEdit();
  const day = _cgaToday(), by = (typeof currentUser !== 'undefined' && currentUser && currentUser.name) || '';
  const job = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), sid: sid || '', name, kind, at: _cgmNow(), by, done: null };
  const ok = await _cgmCommit(p => { (p.days[day] = p.days[day] || []).push(job); });
  if (!ok) { toast('저장하지 못했어요. 잠시 뒤 다시 해 주세요.', 'error'); return; }
  toast(`${name} — ${kind} 배정`, 'success');
  _cgaPaint();
}
async function _cgmDone(id) {
  document.getElementById('cga-ctx')?.remove();
  if (!_cgaCanEdit()) return _cgaNoEdit();
  const day = _cgaToday(), at = _cgmNow();
  let hit = null;
  const ok = await _cgmCommit(p => { const j = (p.days[day] || []).find(x => x.id === id); if (j && !j.done) { j.done = at; hit = j; } });
  if (!ok) { toast('저장하지 못했어요. 잠시 뒤 다시 해 주세요.', 'error'); return; }
  if (hit) toast(`${hit.name} — ${hit.kind} 완료`, 'success');
  _cgaPaint();
}
// 카드 오른쪽 클릭 메뉴
function _cgaCtx(e) {
  const c = e.target.closest('.cga-card[data-name]'); if (!c || c.classList.contains('cga-leaving')) return;
  e.preventDefault();
  if (!_cgaCanEdit()) return _cgaNoEdit();
  document.getElementById('cga-ctx')?.remove();
  // 카드 속 NDS 의뢰 칸(·옆 [업로드됨])에서 누르면 그 의뢰 메뉴(10-27 사용자): 배정 취소, 결과물이 올라왔으면 제작 완료도. 그 밖(이름·빈 곳)은 원래 직접 배정 메뉴
  const jb = e.target.closest('.cga-job[data-rid], .cga-play[data-play]'), rid = jb ? Number(jb.dataset.rid || jb.dataset.play) || 0 : 0;
  if (rid) return _cgaJobCtx(e, rid, c.dataset.name);
  const name = c.dataset.name, sid = c.dataset.sid || '', act = _cgmActive(name);
  const el = document.createElement('div'); el.id = 'cga-ctx'; el.className = 'cga-ctx'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', name + ' 직접 배정');
  el.innerHTML = `<div class="cga-ctx-h">${_cgaEsc(name)}</div>`
    + CGM_KINDS.map(k => `<button type="button" role="menuitem" data-act="as" data-kind="${_cgaEsc(k)}"><i class="cga-ctx-ic k-${_cgmKey(k)}">${_cgmIc(k)}</i>${_cgaEsc(k)} 배정</button>`).join('')
    + (act.length ? '<div class="cga-ctx-div"></div>' + act.map(j => `<button type="button" role="menuitem" data-act="done" data-id="${_cgaEsc(j.id)}"><i class="cga-ctx-ic ok">✓</i>${_cgaEsc(j.kind)} 완료 <small>${_cgaHM(j.at)}~</small></button>`).join('') : '')
    + (sid ? `<div class="cga-ctx-div"></div><button type="button" role="menuitem" data-act="del" class="dim">오늘 이 화면에서 빼기</button>` : '');
  el.addEventListener('click', ev => {
    const b = ev.target.closest('button[data-act]'); if (!b) return;
    if (b.dataset.act === 'as') _cgmAssign(sid, name, b.dataset.kind);
    else if (b.dataset.act === 'done') _cgmDone(b.dataset.id);
    else if (b.dataset.act === 'del') { el.remove(); _cgaDel(sid); }
  });
  _cgaCtxShow(el, e);
}
// 오른쪽 클릭 메뉴 띄우기(누른 자리, 화면 안으로) — 바깥 누르기·Esc·스크롤이면 닫힘
function _cgaCtxShow(el, e) {
  document.body.appendChild(el);
  const x = Math.min(e.clientX, innerWidth - el.offsetWidth - 8), y = Math.min(e.clientY, innerHeight - el.offsetHeight - 8);
  el.style.left = Math.max(8, x) + 'px'; el.style.top = Math.max(8, y) + 'px';
  el.querySelector('button')?.focus();
  const off = ev => { if (!el.isConnected) { cleanup(); return; } if (!el.contains(ev.target)) { el.remove(); cleanup(); } };
  const onKey = ev => { if (ev.key === 'Escape') { el.remove(); cleanup(); } };
  const cleanup = () => { document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', onKey, true); removeEventListener('scroll', onScroll, true); };
  const onScroll = () => { el.remove(); cleanup(); };
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', onKey, true); addEventListener('scroll', onScroll, true); }, 0);
}

// ── 끌어다 놓아 배정(10-21): 왼쪽 '의뢰'(0001)를 사람 카드에 놓으면 확인 창 → 내 NDS 로그인(WISE × N)으로 NDS 에 실제 배정(window.ndApp.ndsAssign, 앱 1.2.6~)
// 보완요청(0003)은 NDS 도 배정이 안 돼서 못 끎. 놓은 뒤 화면은 바로 '작업 중'으로 바꾸고(낙관적) NDS 를 다시 읽어 맞춤
// 10-21 '물방울' 끌기(iOS 26 처럼): 처음엔 자석에 붙은 듯 조금씩만 늘어나며 버티다가(고무줄) 일정 거리를 넘으면 '뾱' 하고 물방울이 떨어져 나와 손을 따라옴.
//   카드 위에서 놓으면 그 카드로 빨려 들어가며 배정 확인, 아무 데나 놓으면 물방울이 제자리로 돌아가 합쳐짐. 브라우저 기본 끌기 대신 포인터로 직접(그래야 이 느낌이 남)
const CGA_POP = 78;   // 이만큼(px) 끌면 떨어져 나옴
let _cgaPull = null;   // { it, id, sx, sy, pid, phase:0 잡음|1 버팀|2 떨어짐, drop, x, y, gx, gy, vx, vy, raf, hot }
function _cgaWireDnd() {
  const list = document.getElementById('cga-reqs'), grid = document.getElementById('cga-grid');
  if (!list || list._dnd) return; list._dnd = true;
  // 의뢰를 한 번 누르면 크게 보기(10-21) — × 는 숨기기. 끌다 놓은 뒤 따라오는 클릭은 무시
  list.addEventListener('click', e => {
    if (list._pulledAt && Date.now() - list._pulledAt < 400) { e.stopPropagation(); return; }
    const pb = e.target.closest('.cga-prt[data-prt]'); if (pb) { _cgaQuickPrint(Number(pb.dataset.prt) || 0); return; }   // 카드 오른쪽 [인쇄] = 바로 인쇄
    if (e.target.closest('.cga-x')) return; const it = e.target.closest('.cga-req[data-k]'); if (!it) return;
    const id = Number(String(it.dataset.k).replace(/^r:/, '')); if (id) _cgaReqOpen(id);
  });
  list.addEventListener('dragstart', e => e.preventDefault());   // 브라우저 기본 끌기(그림 끌기 등) 끔
  list.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (_cgaPull) _cgaPullStale();   // 새로 눌렀으면 전에 잡은 건 이미 놓은 것
    const it = e.target.closest('.cga-req.drag[data-rid]'); if (!it || e.target.closest('.cga-x, .cga-prt') || !_cgaCanEdit()) return;
    _cgaPull = { it, id: Number(it.dataset.rid) || 0, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, pid: e.pointerId, phase: 0, vx: 0, vy: 0, t: Date.now() };
  });
  document.addEventListener('pointermove', e => { const p = _cgaPull; if (!p) return; if (e.pointerType === 'mouse' && !(e.buttons & 1)) return _cgaPullStale(); if (e.pointerId !== p.pid) return; p.x = e.clientX; p.y = e.clientY; _cgaPullMove(e); }, { passive: false });
  addEventListener('blur', () => { if (_cgaPull) _cgaPullStale(); });
  document.addEventListener('pointerup', e => { const p = _cgaPull; if (!p || e.pointerId !== p.pid) return; _cgaPullEnd(false); });
  document.addEventListener('pointercancel', e => { const p = _cgaPull; if (!p || e.pointerId !== p.pid) return; _cgaPullEnd(true); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && _cgaPull && _cgaPull.phase) _cgaPullEnd(true); });
  void grid;
}
// 고무줄: 끈 만큼 다 안 가고 점점 덜 따라옴(최대 약 R)
function _cgaRubber(d, R) { return R * (1 - 1 / (d / R + 1)); }
// 10-21 다듬기: ① 잡으면 그 칸이 그 자리에서 카드로 스르륵(배경·그림자만 서서히, 글자는 그대로) ② 버티며 늘어남 ③ 넘으면 '그 카드 자체가' 뾱 떨어져
//   잡은 지점을 그대로 붙든 채 손을 따라옴(위에서 새로 생기지 않게) ④ 놓으면 카드로 빨려 들어가거나 제자리로 돌아가 합쳐짐
function _cgaPullMove(e) {
  const p = _cgaPull, dx = p.x - p.sx, dy = p.y - p.sy, d = Math.hypot(dx, dy);
  if (p.phase === 0) {
    if (d < 5) return; p.phase = 1; document.body.classList.add('cga-pulling'); try { p.it.setPointerCapture(p.pid); } catch (x) {}
    // 목록 상자(스크롤 영역)에 잘리지 않게: 같은 칸을 화면 위(body)에 같은 자리로 띄워 그걸 움직임(위치는 transform 하나로)
    const r = p.it.getBoundingClientRect(), cs = getComputedStyle(p.it), g = document.createElement('div');
    const padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
    g.className = 'cga-pullghost' + (p.it.classList.contains('late') ? ' late' : '') + (p.it.classList.contains('urgent') ? ' urgent' : ''); g.setAttribute('aria-hidden', 'true');
    g.innerHTML = [...p.it.children].filter(c => !c.classList.contains('cga-x') && !c.classList.contains('cga-prt')).map(c => c.outerHTML).join('');
    Object.assign(g.style, { width: (r.width + 20) + 'px', minHeight: r.height + 'px', paddingLeft: (padL + 10) + 'px', paddingRight: (padR + 10) + 'px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom });
    p.bx = r.left - 10; p.by = r.top; p.gw = r.width + 20;
    p.ox = p.sx - p.bx; p.oy = p.sy - p.by;   // 잡은 지점(카드 안 좌표) — 떨어진 뒤에도 이 점을 붙든 채 따라옴
    g.style.transform = `translate(${p.bx}px,${p.by}px)`;
    document.body.appendChild(g); p.ghost = g; p.it.classList.add('pulling');
  }
  if (e && e.cancelable) e.preventDefault();
  if (p.phase === 1) {
    const r = _cgaRubber(d, 36), ux = dx / (d || 1), uy = dy / (d || 1), a = Math.atan2(dy, dx) * 180 / Math.PI;
    const st = Math.min(.16, d / 520);   // 끄는 쪽으로 늘어남
    p.cx = p.bx + ux * r; p.cy = p.by + uy * r;
    p.ghost.style.transform = `translate(${p.cx}px,${p.cy}px) rotate(${a}deg) scale(${1 + st},${1 - st * .55}) rotate(${-a}deg)`;
    if (d > CGA_POP) _cgaPullPop();
  }
  // 떨어진 뒤: rAF 에서 손을 살짝 늦게 따라감(_cgaPullTick)
}
function _cgaPullPop() {
  const p = _cgaPull, it = p.it, g = p.ghost;
  p.phase = 2; p.drop = g; p.ghost = null;
  p.gx = p.cx; p.gy = p.cy;
  // 떨어져 나오며 유리 물방울로: 폭을 줄이되 잡은 지점은 손 아래 그대로
  const w = Math.min(p.gw, 280); p.w = w; p.ox = Math.min(p.ox, w - 24);
  g.classList.add('cga-drop'); g.style.width = w + 'px';
  try { g.animate([{ scale: '1' }, { scale: '1.07', offset: .45 }, { scale: '1' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.25,1)', composite: 'add' }); } catch (x) {}
  p.h = g.offsetHeight;
  _cgaSlotClose(it);   // 떨어져 나간 칸은 목록에서 접혀 사라지고 아래 칸들이 올라와 메움(10-21)
  try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) {}
  document.body.classList.add('cga-dragging');
  const tick = () => { if (!_cgaPull || _cgaPull.phase !== 2) return; _cgaPullTick(); _cgaPull.raf = requestAnimationFrame(tick); };
  p.raf = requestAnimationFrame(tick);
}
function _cgaPullTick() {
  const p = _cgaPull, g = p.drop; if (!g) return;
  const tx = p.x - p.ox, ty = p.y - p.oy;
  const nx = p.gx + (tx - p.gx) * .32, ny = p.gy + (ty - p.gy) * .32;
  p.vx = nx - p.gx; p.vy = ny - p.gy; p.gx = nx; p.gy = ny;
  // 움직이는 쪽으로 살짝 늘어나는 물방울
  const v = Math.hypot(p.vx, p.vy), st = Math.min(.12, v / 100), a = Math.atan2(p.vy, p.vx) * 180 / Math.PI;
  g.style.transform = `translate(${nx}px,${ny}px) rotate(${a}deg) scale(${1 + st},${1 - st * .6}) rotate(${-a}deg)`;
  _cgaEdgeScroll(p);
  // 놓을 카드 표시
  const el = document.elementFromPoint(p.x, p.y), c = el && el.closest && el.closest('#cga-grid .cga-card[data-name], #cga-dj .cga-card[data-name]');
  if (c !== p.hot) { if (p.hot) p.hot.classList.remove('drop-hot'); if (c && !c.classList.contains('cga-leaving')) { c.classList.add('drop-hot'); p.hot = c; } else p.hot = null; g.classList.toggle('over', !!p.hot); }
}
// 끄는 동안 화면 아래·위 끝에 가면 저절로 스크롤(10-27 사용자 — 이름 카드가 밑에 있으면 누른 채 휠 굴리기 어려움). 끝에 가까울수록 빠르고, 들어가자마자 확 안 가게 살짝 가속.
// 잡은 자리가 이미 끝 근처면(위쪽 목록에서 잡음 등) 한 번 벗어났다 다시 들어와야 그쪽으로 감
function _cgaEdgeScroll(p) {
  const H = innerHeight, Z = Math.min(110, H * .15);
  if (p.y < H - Z - 16) p.esDn = true;
  if (p.y > Z + 16) p.esUp = true;
  const v = p.y > H - Z && p.esDn ? Math.min(1, (p.y - (H - Z)) / Z) : p.y < Z && p.esUp ? -Math.min(1, (Z - p.y) / Z) : 0;
  if (!v) { p.es = 0; return; }
  p.es = Math.min(1, (p.es || 0) + .05);
  scrollBy(0, Math.sign(v) * (3 + 17 * v * v) * p.es);
}
// 놓은 걸 못 받은 '잡음'(10-27 사용자 '켜 두면 새로고침해야 최신'): 창 밖에서 놓거나 창이 바뀌면 pointerup 이 안 와서 _cgaPull 이 남고,
// 그동안 기다리는 의뢰 목록·공용 배정(5초)이 안 바뀌었음 → 버튼 안 누른 채 움직이거나·창을 떠나거나·다시 누르거나·1분 넘으면 취소하고 다시 그림
function _cgaPullStale() { if (!_cgaPull) return; _cgaPullEnd(true); setTimeout(() => { if (!_cgaPull && currentView === 'cgassign') _cgaPaint(); }, 650); }
function _cgaPullEnd(cancel) {
  const p = _cgaPull; if (!p) return; _cgaPull = null;
  cancelAnimationFrame(p.raf);
  const it = p.it, list = document.getElementById('cga-reqs');
  document.body.classList.remove('cga-pulling', 'cga-dragging');
  try { it.releasePointerCapture(p.pid); } catch (x) {}
  if (p.phase === 0) return;   // 그냥 누름 → 클릭(크게 보기)
  if (list) list._pulledAt = Date.now();
  if (p.phase === 1) {   // 덜 끌었음 → 고무줄처럼 '퐁' 제자리, 카드 모습은 서서히 목록 칸으로
    const g = p.ghost, done = () => { if (g) g.remove(); it.classList.remove('pulling'); };
    if (!g) { done(); return; }
    g.classList.add('back');
    try { const an = g.animate([{ transform: g.style.transform || 'none' }, { transform: `translate(${p.bx}px,${p.by}px)` }], { duration: 520, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' }); an.onfinish = done; } catch (x) { done(); }
    return;
  }
  const g = p.drop, card = !cancel && p.hot;
  if (p.hot) p.hot.classList.remove('drop-hot');
  if (card) {   // 카드로 빨려 들어감 → 배정 확인
    const r = card.getBoundingClientRect(), cx = r.left + r.width / 2 - p.w / 2, cy = r.top + Math.min(r.height / 2, 60) - p.h / 2;
    const an = g.animate([{ transform: g.style.transform, opacity: 1 }, { transform: `translate(${cx}px,${cy}px) scale(.35)`, opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    an.onfinish = () => g.remove();
    try { card.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.035)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.34,1.56,.64,1)' }); } catch (x) {}
    _cgaDropAssign(p.id, card.dataset.name, it);   // 확인 창 없이 바로(10-27) — 배정되는 동안 칸은 접힌 채, 안 되면 다시 벌어짐
    if (typeof html2canvas === 'undefined') ndLoadLib('h2c').catch(() => {});   // 배정 물결(_cgaAssignFx)에 쓸 그림 도구를 미리
    return;
  }
  // 아무 데도 아님 → 물방울이 제자리로 돌아가 합쳐짐
  const r = it.getBoundingClientRect(), bx = r.left - 10, by = r.top;
  g.classList.add('back');
  const an = g.animate([{ transform: g.style.transform, opacity: 1 }, { transform: `translate(${bx}px,${by}px)`, opacity: .15 }], { duration: 440, easing: 'cubic-bezier(.34,1.25,.64,1)', fill: 'forwards' });
  _cgaSlotOpen(it);   // 칸이 다시 벌어지며 물방울이 그 자리로 들어가 합쳐짐
  an.onfinish = () => { g.remove(); try { it.animate([{ transform: 'scale(.98)' }, { transform: 'scale(1.015)' }, { transform: 'none' }], { duration: 340, easing: 'ease-out' }); } catch (x) {} };
}
// 목록 칸 접기/펴기 — 접힌 동안은 높이·여백 0(안 보임), 펴면 원래 높이로 벌어지며 서서히 보임
const CGA_SLOT0 = { height: '0px', paddingTop: '0px', paddingBottom: '0px', borderTopWidth: '0px', opacity: 0 };
function _cgaSlotClose(it) {
  const cs = getComputedStyle(it);
  it._slotFull = { height: it.offsetHeight + 'px', paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, borderTopWidth: cs.borderTopWidth, opacity: 0 };
  it.style.overflow = 'hidden'; it.style.boxSizing = 'border-box';
  if (it._slot) it._slot.cancel();
  it._slot = it.animate([it._slotFull, CGA_SLOT0], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
}
function _cgaSlotOpen(it) {
  const full = it._slotFull; it.classList.remove('pulling');
  if (!full || !it.isConnected) { if (it._slot) it._slot.cancel(); it._slot = null; it._slotFull = null; return; }
  if (it._slot) it._slot.cancel();
  const an = it.animate([CGA_SLOT0, Object.assign({}, full, { opacity: 1 })], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' });
  it._slot = an; it._slotFull = null;
  an.onfinish = () => { if (it._slot === an) it._slot = null; it.style.overflow = ''; it.style.boxSizing = ''; };
}
// 카드 속 의뢰 오른쪽 클릭 메뉴(10-27 사용자): [배정 취소] — 결과물(업로드 폴더·NDS 콘텐츠)이 올라왔으면 [제작 완료]만
const CGA_UNDO_IC = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
function _cgaJobCtx(e, rid, name) {
  const ds = _cgaToday(), r = ((_cgaData && _cgaData.day === ds && _cgaData.rows) || []).find(x => x.id === rid); if (!r) return;
  const el = document.createElement('div'); el.id = 'cga-ctx'; el.className = 'cga-ctx'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', name + ' 의뢰');
  el.innerHTML = `<div class="cga-ctx-h">${_cgaEsc(r.requester || '요청자 없음')}${r.title ? ' · ' + _cgaEsc(r.title.length > 18 ? r.title.slice(0, 18) + '…' : r.title) : ''}</div>`
    + (_cgaUpN(rid) ? `<button type="button" role="menuitem" data-act="complete"><i class="cga-ctx-ic up">✓</i>제작 완료</button>`   // 이미 작업이 올라온 건 배정 취소 없음(10-27 사용자)
      : `<button type="button" role="menuitem" data-act="unassign"><i class="cga-ctx-ic un">${CGA_UNDO_IC}</i>배정 취소 <small>${_cgaEsc(name)} · ${_cgaHM(r.assignAt)}~</small></button>`);
  el.addEventListener('click', ev => { const b = ev.target.closest('button[data-act]'); if (!b) return; el.remove(); _cgaStatusAsk(rid, b.dataset.act, name); });
  _cgaCtxShow(el, e);
}
// 배정 취소·제작 완료 확인 창 → 내 NDS 로그인으로(ndApp.ndsCgStatus, 앱 1.3.7~). 배정 취소는 NDS 에서 '의뢰'로 돌아가 왼쪽 목록에 다시 보임.
// 제작 완료는 NDS 처럼 알림 보낼지 고름(배정 때 고른 '메시지 보내기'와 같은 기억 nd_cga_push). 시험 의뢰(id<0)는 화면에서만
async function _cgaStatusAsk(id, act, name) {
  const ds = _cgaToday(), rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [];
  if (!_cgaCanEdit()) return _cgaNoEdit();
  const r = rows.find(x => x.id === id); if (!r || r.status !== '0002') { toast('그 의뢰를 찾지 못했어요. 새로고침 뒤 다시 해 주세요.', 'error'); return; }
  document.getElementById('cga-ask')?.remove();
  const done = act === 'complete', label = done ? '제작 완료' : '배정 취소';
  const can = id < 0 || !!(window.ndApp && window.ndApp.ndsCgStatus);
  let pushOn = true; try { const v = localStorage.getItem('nd_cga_push'); if (v !== null) pushOn = v === '1'; } catch (e) { /* 기본 켜짐 */ }
  const el = document.createElement('div'); el.id = 'cga-ask'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cga-ask-card" role="dialog" aria-modal="true" aria-labelledby="cga-ask-t">
    <div class="wt-head ${done ? 'cga-ok-head' : 'cga-del-head'}" id="cga-ask-t">${label}</div>
    <div class="wt-body">
      <p class="cga-ask-q">${done ? `<b>${_cgaEsc(name)}</b>님 작업을 제작완료로 바꿀까요?` : `<b>${_cgaEsc(name)}</b>님 배정을 취소할까요?`}</p>
      ${done ? '' : '<p class="cga-ask-note">의뢰는 NDS에서 [의뢰]로 돌아가고, 왼쪽 기다리는 의뢰에 다시 보여요.</p>'}
      <div class="cga-ask-req"><div class="cga-who"><b>${_cgaEsc(r.requester || '요청자 없음')}</b>${r.requesterDept ? `<small>${_cgaEsc(r.requesterDept)}</small>` : ''}${r.reqCnt > 1 ? `<em>${r.reqCnt}건</em>` : ''}</div>${r.title ? `<div class="cga-ttl">${_cgaEsc(r.title)}</div>` : ''}<div class="cga-time"><span>의뢰 <b>${_cgaHM(r.inputAt)}</b></span><span>배정 <b>${_cgaHM(r.assignAt)}</b></span></div></div>
      ${done ? `<label class="cga-ask-push"><span><b>알림 보내기</b><small>NDS 알림으로 제작완료됐다고 알려요</small></span><input type="checkbox" role="switch" id="cga-ask-push" ${pushOn ? 'checked' : ''}><i class="cga-sw" aria-hidden="true"></i></label>` : ''}
      <p class="cga-ask-who" id="cga-ask-who">${can ? (id < 0 ? '시험 의뢰라 화면에서만 바뀌어요(NDS엔 안 가요).' : '내 NDS 로그인 확인 중…') : '근무표 앱을 업데이트(1.3.7)하면 여기서 바로 할 수 있어요.'}</p>
      <p class="wt-status" id="cga-ask-st" role="status"></p>
    </div>
    <div class="wt-foot"><button type="button" class="wt-cancel">닫기</button><button type="button" class="wt-go ${done ? 'cga-ok-go' : 'cga-del-go'}" ${can ? '' : 'disabled'}>${label}</button></div>
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  el.querySelector('.wt-cancel').onclick = close;
  el.addEventListener('click', e => { if (e.target === el) close(); });
  const go = el.querySelector('.wt-go'), st = el.querySelector('#cga-ask-st'), who = el.querySelector('#cga-ask-who'), pu = el.querySelector('#cga-ask-push');
  if (pu) pu.addEventListener('change', e => { try { localStorage.setItem('nd_cga_push', e.target.checked ? '1' : '0'); } catch (x) {} });
  go.focus();
  if (can && id > 0 && window.ndApp.ndsUserInfo) window.ndApp.ndsUserInfo(false).then(n => {
    if (!who.isConnected) return;
    if (n && n.loggedIn) who.textContent = `내 NDS 로그인(${n.name || n.id})으로 바꿔요.`;
    else { who.textContent = 'NDS에 로그인돼 있지 않아요. 위쪽 [WISE × NDS]에서 NDS를 연결해 주세요.'; who.classList.add('warn'); }
  }).catch(() => {});
  const after = done ? { status: '0004' } : { status: '0001', designer: '', designerId: 0, assignAt: '' };
  go.onclick = async () => {
    go.disabled = true; go.textContent = done ? '바꾸는 중…' : '취소하는 중…'; st.textContent = '';
    const res = id < 0 ? (() => { const f = (window._cgaFakeRows || []).find(x => x.id === id); if (f) Object.assign(f, after); return { ok: true }; })()   // 가짜 의뢰는 화면에서만
      : await window.ndApp.ndsCgStatus({ id, action: act, push: !!(pu && pu.checked) }).catch(e => ({ ok: false, error: e.message }));
    if (res && res.ok) {
      close();
      if (_cgaData && _cgaData.rows) { const x = _cgaData.rows.find(y => y.id === id); if (x) Object.assign(x, after); }   // 화면 먼저 → NDS 다시 읽어 맞춤
      _cgaPaint(); toast(done ? `${name}님 작업을 제작완료로 바꿨어요.` : `${name}님 배정을 취소했어요. 의뢰로 돌아갔어요.`, 'success');
      if (id > 0) setTimeout(() => _cgaFetch(false), 1200);
    } else {
      go.disabled = false; go.textContent = '다시 ' + label;
      st.textContent = (res && res.error) || '바꾸지 못했어요.';
      if (res && (res.reason === 'state' || res.reason === 'half')) setTimeout(() => _cgaFetch(false), 300);
    }
  };
}
// 끌어다 놓아 배정(10-27 사용자: 확인 창 없이 바로) — 알림(메시지)은 위쪽 [배정 알림] 토글대로(nd_cga_push, 처음엔 보냄).
// 내 NDS 로그인으로(ndApp.ndsAssign, 앱 1.2.6~). 화면은 결과를 기다리며 물결을 준비(_cgaAssignFx) — 안 되면 되돌리고 의뢰 칸을 다시 펼침
function _cgaPushOn() { try { const v = localStorage.getItem('nd_cga_push'); return v === null ? true : v === '1'; } catch (e) { return true; } }
function _cgaPushSet(on) { try { localStorage.setItem('nd_cga_push', on ? '1' : '0'); } catch (e) { /* 이번만 */ } const i = document.getElementById('cga-push'); if (i) i.checked = _cgaPushOn(); }
async function _cgaDropAssign(id, name, slot) {
  const ds = _cgaToday(), rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [];
  const reopen = () => { if (slot) _cgaSlotOpen(slot); };   // 배정 안 되면 접어 둔 목록 칸을 다시 펼침
  if (!_cgaCanEdit()) { reopen(); return _cgaNoEdit(); }
  const r = rows.find(x => x.id === id); if (!r || r.status !== '0001') { reopen(); toast('그 의뢰를 찾지 못했어요. 새로고침 뒤 다시 해 주세요.', 'error'); return; }
  if (id > 0 && !(window.ndApp && window.ndApp.ndsAssign)) { reopen(); toast('근무표 앱을 업데이트하면 끌어다 놓아 배정할 수 있어요.', 'error'); return; }
  let hint = Number((rows.find(x => x.designer === name && Number(x.designerId) > 0) || {}).designerId) || Number(_cgaDsgGet()[name]) || 0;   // 오늘 목록 → 이 PC가 기억한 번호(10-26)
  const push = _cgaPushOn(), at = _cgmNow(), prev = { status: r.status, designer: r.designer, designerId: r.designerId, assignAt: r.assignAt };
  const ask = (h) => window.ndApp.ndsAssign({ id, name, hintId: h, push }).catch(e => ({ ok: false, error: e.message }));
  const req = id < 0 ? Promise.resolve({ ok: true }) : (async () => {   // 시험 의뢰(id<0)는 화면에서만
    let res = await ask(hint);
    if (res && !res.ok && !hint && /명이에요/.test(res.error || '')) { hint = await _cgaDsgLookBack(name); if (hint) res = await ask(hint); }   // 같은 이름 계정이 여럿 → 지난 의뢰에서 찾아 한 번 더(10-26)
    return res || { ok: false };
  })();
  const pick = () => ((_cgaData && _cgaData.rows) || []).find(y => y.id === id);
  const res = await _cgaAssignFx(name, () => { const x = pick(); if (x) Object.assign(x, { status: '0002', designer: name, designerId: hint, assignAt: at }); }, req, () => { const x = pick(); if (x) Object.assign(x, prev); });
  if (res && res.ok) {
    const x = pick(); if (x && res.designerId) x.designerId = res.designerId;
    toast(`${name}님에게 배정했어요.${push ? '' : ' (알림은 안 보냄)'}`, 'success');
    if (id > 0) setTimeout(() => _cgaFetch(false), 1200);   // NDS 다시 읽어 맞춤
  } else {
    reopen();
    const e = (res && res.error) || '배정하지 못했어요.';
    toast(res && res.reason === 'login' ? e + ' 위쪽 [WISE × NDS]에서 NDS를 연결해 주세요.' : e, 'error');
    if (res && res.reason === 'state') setTimeout(() => _cgaFetch(false), 300);
  }
}

// ── 결과물 올리기(11-24 사용자): 만든 영상(mov·mxf)을 내 이름 카드에 끌어다 놓으면 '업로드할까요?' 한 번 → NDS 결과물 등록까지 끝.
//    NDS 결과물 탭에 끌어다 놓은 것과 같지만 NDS 의 [등록] → 올라가는 창 → 체크 → [확인] 은 없음. 내 카드(근무표 로그인 이름)에만, 내 NDS 로그인으로.
//    앱 1.5.0~(ndApp.ndsCgResult — desktop/nds-result.js: 업로드 서버 tus → POST /request-graphic/{id}/cg). 진행은 카드 속 그 의뢰 칸 아래 막대,
//    창을 새로 고쳐도 앱이 이어서 알려 줌(onNdsCgResult). 시험 의뢰(id<0)는 화면에서만 올라가는 척
const CGA_RES_EXT = /\.(mxf|mov)$/i, CGA_RES_MAX = 20, CGA_RES_SIZE = 10 * 1024 ** 3;   // NDS 와 같음(mov·mxf, 20개, 파일당 10GB)
const CGA_FILM_IC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>';
let _cgaRes = {}, _cgaResOk = {}, _cgaResOn = false;   // 의뢰 번호 → 올리는 중 { key, phase, n, i, sent, total, name } / 방금 올린 때
function _cgaMe() {   // 근무표 로그인 이름(직원 이름이 바뀌었으면 직원 목록 쪽)
  const u = typeof currentUser !== 'undefined' && currentUser; if (!u) return '';
  const s = u.staffId && staffById(u.staffId); return String((s && s.name) || u.name || '').trim();
}
const _cgaNorm = s => String(s || '').toLowerCase().replace(/[\s_\-.,·'"`~!?@#$%^&*()[\]{}<>:;/\\|+=]/g, '');   // desktop/upload-play.js norm 과 같음
function _cgaLcs(a, b) {   // 가장 긴 같은 토막 길이
  let best = 0; const row = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) { let prev = 0; for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = a[i - 1] === b[j - 1] ? prev + 1 : 0; if (row[j] > best) best = row[j]; prev = t; } }
  return best;
}
// 의뢰가 여럿이면 파일 이름('MMDD 의뢰 제목 작업자')과 제목이 가장 많이 겹치는 의뢰, 애매하면 가장 최근에 배정된 것
function _cgaResGuess(files, jobs) {
  let best = 0, id = jobs[0].id;
  jobs.forEach(r => { const t = _cgaNorm(r.title); if (t.length < 4) return; const s = files.reduce((m, f) => Math.max(m, _cgaLcs(_cgaNorm(String(f.name).replace(/\.[^.]+$/, '')), t)), 0); if (s > best) { best = s; id = r.id; } });
  return best >= 4 ? id : jobs[0].id;
}
const _cgaSize = b => b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1) + 'GB' : b >= 1024 ** 2 ? Math.round(b / 1024 ** 2) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB';
// 카드엔 의뢰 2개까지 — 올리는 중인 의뢰는 꼭 보이게
function _cgaResShown(a) { const s = a.slice(0, 2), u = a.find(r => _cgaRes[r.id] && !s.includes(r)); if (u) s[s.length - 1] = u; return s; }
// 11-26 사용자 '여러 개면 파일마다 막대 따로': 2개 이상이면 위에 전체(%·몇 번째·×), 아래 파일마다 이름·막대·%(끝난 것 '완료', 차례 기다리는 것 '대기').
// 파일 목록은 앱이 진행마다 같이 보냄(s.files — 하나씩 따로 놓아 줄이 늘면 다시 그림). 옛 앱은 놓을 때 화면이 아는 목록
const _cgaResSig = s => ((s && s.files) || []).map(f => f.name + '\n' + f.size).join('\n');
const _cgaResBar = id => {
  const n = Number(id) || 0, s = _cgaRes[id] || {}, fs = Array.isArray(s.files) && s.files.length > 1 ? s.files : null;
  const x = `<button type="button" class="cga-upl-x" data-upl-x="${n}" title="올리기 멈추기" aria-label="결과물 올리기 멈추기">×</button>`;
  if (!fs) return `<div class="cga-upl" data-upl="${n}"><span class="cga-upl-bar"><i></i></span><span class="cga-upl-t"></span>${x}</div>`;
  // 이름은 가운데를 줄임(앞은 '…', 끝 10자는 늘 보이게) — 같은 의뢰 파일은 앞이 같고 끝(_2·_자막없음.mov)이 달라서
  const nm = s => { s = String(s || ''); const k = s.length > 16 ? s.length - 10 : s.length; return `<span>${_cgaEsc(s.slice(0, k))}</span>${k < s.length ? `<span>${_cgaEsc(s.slice(k))}</span>` : ''}`; };
  return `<div class="cga-upl multi" data-upl="${n}"><div class="cga-upl-h"><span class="cga-upl-t"></span>${x}</div><ol class="cga-upl-fs">${fs.map((f, k) => `<li class="cga-upl-f" data-k="${k}"><span class="cga-upl-fn" title="${_cgaEsc(f.name)}">${nm(f.name)}</span><span class="cga-upl-bar"><i></i></span><span class="cga-upl-p"></span></li>`).join('')}</ol></div>`;
};
function _cgaResFill() {
  document.querySelectorAll('#cga-root .cga-upl[data-upl]').forEach(el => {
    const s = _cgaRes[Number(el.dataset.upl)]; if (!s) return;
    const pct = s.total ? Math.min(100, Math.floor((s.sent || 0) / s.total * 100)) : 0, reg = s.phase === 'reg', wait = s.phase === 'wait';
    const n = (s.files && s.files.length) || s.n || 1, cur = Math.min(n - 1, s.i || 0), multi = el.classList.contains('multi');
    const t = wait ? '올릴 차례 기다리는 중' : reg ? 'NDS에 등록하는 중…' + (multi ? ` ${cur + 1}/${n}` : '') : `결과물 올리는 중 ${pct}%` + (n > 1 ? ` · ${cur + 1}/${n}` : '');
    const tt = el.querySelector('.cga-upl-t'); if (tt && tt.textContent !== t) tt.textContent = t;
    el.classList.toggle('reg', reg); el.classList.toggle('wait', wait);
    if (!multi) {
      const bar = el.querySelector('.cga-upl-bar > i'), w = (reg ? 100 : wait ? 0 : pct) + '%'; if (bar && bar.style.width !== w) bar.style.width = w;
      if (s.name && el.title !== s.name) el.title = s.name;
      return;
    }
    let off = 0, on = null;
    el.querySelectorAll('.cga-upl-f').forEach((li, k) => {
      const f = s.files[k] || { size: 0 }; let p, lab, st;
      if (wait) { p = 0; lab = '대기'; st = 'q'; }
      else if (reg) { p = 100; st = k < cur ? 'ok' : k === cur ? 'reg' : 'up'; lab = st === 'ok' ? '완료' : st === 'reg' ? '등록 중' : '100%'; }
      else if (k < (s.regd || 0)) { p = 100; lab = '완료'; st = 'ok'; }   // 앞에서 이미 등록(이어 올리는 중)
      else if (k < cur) { p = 100; lab = '100%'; st = 'up'; }
      else if (k === cur) { p = f.size ? Math.max(0, Math.min(100, Math.floor(((s.sent || 0) - off) / f.size * 100))) : 0; lab = p + '%'; st = 'on'; }
      else { p = 0; lab = '대기'; st = 'q'; }
      off += f.size;
      if (li.dataset.st !== st) { li.dataset.st = st; li.className = 'cga-upl-f ' + st; }
      const bar = li.querySelector('.cga-upl-bar > i'), w = p + '%'; if (bar && bar.style.width !== w) bar.style.width = w;
      const pl = li.querySelector('.cga-upl-p'); if (pl && pl.textContent !== lab) pl.textContent = lab;
      if (k === cur) on = li;
    });
    const ol = el.querySelector('.cga-upl-fs');   // 줄이 길면(5개 넘게) 지금 올리는 것이 보이게 목록만 굴림
    if (ol && on && ol.scrollHeight > ol.clientHeight + 1) { const top = on.offsetTop, h = on.offsetHeight; if (top < ol.scrollTop || top + h > ol.scrollTop + ol.clientHeight) ol.scrollTop = Math.max(0, top - (ol.clientHeight - h) / 2); }
  });
}
// 앱이 알려 주는 진행·끝(창을 새로 고쳐도 이어 받음 — 모르는 의뢰면 새로 만듦)
function _cgaResListen() {
  if (_cgaResOn || !(window.ndApp && window.ndApp.onNdsCgResult)) return;
  _cgaResOn = true; window.ndApp.onNdsCgResult(_cgaResMsg);
}
function _cgaResMsg(m) {
  const id = Number(m && m.id) || 0; if (!id) return;
  if (/^(done|fail|cancel)$/.test(m.phase)) {
    const had = _cgaRes[id]; if (had && m.key && had.key !== m.key) return;   // 다른(옛) 올리기의 끝
    delete _cgaRes[id];
    const row = ((_cgaData && _cgaData.rows) || []).find(x => x.id === id), name = (row && row.designer) || _cgaMe();
    const pc = (title, body) => { if (!document.hasFocus() && window.ndApp && window.ndApp.toast) window.ndApp.toast({ title, body }); };   // 다른 창을 보고 있으면 오른쪽 위 알림 카드도
    if (m.phase === 'done') {
      _cgaResOk[id] = Date.now();
      const msg = `결과물 ${m.n > 1 ? m.n + '개를' : '을'} NDS에 올렸어요.${m.fake ? ' (시험 — NDS엔 안 감)' : ''}`;
      toast(msg, 'success'); pc('결과물 올리기 끝', (row && row.title ? row.title + ' — ' : '') + msg);
      _cgaPaint();
      setTimeout(() => { const c = _cgaCardOf(name); if (c) _cgaDropCard(c, c.querySelector(`.cga-job[data-rid="${id}"]`) || c.querySelector('.cga-play')); }, 250);   // '끝났다' 물결
      if (id > 0) [4e3, 15e3, 45e3].forEach(t => setTimeout(() => _cgaContentScan(true), t));   // NDS 콘텐츠 탭에 잡히면 [업로드됨] 재생도 되게
    } else if (m.phase === 'cancel') { toast(m.regd > 0 ? `결과물 올리기를 멈췄어요. 앞의 ${m.regd}개는 이미 NDS에 올라갔어요.` : '결과물 올리기를 멈췄어요.', 'success'); if (m.regd > 0) _cgaResOk[id] = Date.now(); _cgaPaint(); }
    else {
      const e = m.error || '결과물을 올리지 못했어요.';
      toast(m.reason === 'login' ? e + ' 위쪽 [WISE × NDS]에서 NDS를 연결해 주세요.' : e, 'error'); pc('결과물을 못 올렸어요', e);
      _cgaPaint();
    }
    return;
  }
  const had = _cgaRes[id], sig = had ? _cgaResSig(had) : null;
  if (had && m.key && had.key !== m.key) { delete had.regd; delete had.fake; }   // 새 줄(앞 줄이 막 끝난 뒤 놓은 것)
  _cgaRes[id] = Object.assign(had || {}, m);
  if (!had || _cgaResSig(_cgaRes[id]) !== sig) _cgaPaint(); else _cgaResFill();   // 줄이 늘면 막대를 다시 그림
}
// 올리는 중인 의뢰에 또 놓음(11-26 사용자 '하나씩 따로따로 놓아도 바로 줄에') → 창 없이 그 줄 뒤에 붙임. 취재기자는 처음 것 그대로
async function _cgaResAdd(id, vids, skip) {
  const s = _cgaRes[id]; if (!s) return false;
  const nm = vids.length > 1 ? `영상 ${vids.length}개` : vids[0].name, sk = skip ? ` (mov·mxf 아닌 ${skip}개는 뺌)` : '';
  if (s.fake) {
    const add = vids.filter(f => !(s.files || []).some(x => x.name === f.name && x.size === f.size));
    if (!add.length) { toast('이미 올리는 줄에 있는 영상이에요.', 'error'); return true; }
    if ((s.files || []).length + add.length > CGA_RES_MAX) { toast(`한 의뢰에 ${CGA_RES_MAX}개까지 이어 올릴 수 있어요.`, 'error'); return true; }
    const files = (s.files || []).concat(add.map(f => ({ name: f.name, size: f.size })));
    _cgaResMsg({ key: s.key, id, files, n: files.length, total: files.reduce((t, f) => t + f.size, 0) });
    toast(`올리는 줄 뒤에 붙였어요 · ${nm}${sk}`, 'success'); return true;
  }
  const key = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const r = await window.ndApp.ndsCgResult({ id, key, reporter: '', files: vids }).catch(e => ({ ok: false, error: e.message }));
  if (r && r.ok) toast(r.added ? `올리는 줄 뒤에 붙였어요 · ${nm}${sk}` : `결과물 올리기를 시작했어요 · ${nm}${sk}`, 'success');
  else if (r && r.reason === 'busy') toast('이 의뢰는 지금 올리는 중이에요. 근무표 앱을 업데이트(1.5.6)하면 뒤에 이어서 올릴 수 있어요.', 'error');
  else toast((r && r.error) || '올리지 못했어요.', 'error');
  return true;
}
// × 한 번 = '멈추기'로 바뀜(3초), 한 번 더 = 멈춤(잘못 눌러 긴 업로드를 날리지 않게)
function _cgaResStop(id, btn) {
  const s = _cgaRes[id]; if (!s) return;
  const box = btn && btn.closest('.cga-upl');
  if (box && !box.classList.contains('ask')) { box.classList.add('ask'); btn.textContent = '멈추기'; clearTimeout(box._ask); box._ask = setTimeout(() => { box.classList.remove('ask'); btn.textContent = '×'; }, 3000); return; }
  if (s.fake) { _cgaResMsg({ id, key: s.key, phase: 'cancel' }); return; }
  if (window.ndApp && window.ndApp.ndsCgResultCancel) window.ndApp.ndsCgResultCancel(s.key).then(ok => { if (!ok) toast('지금은 멈출 수 없어요(NDS에 등록하는 중).', 'error'); }).catch(() => {});
}
// 시험 의뢰: 처음 놓은 것 기준 4초 빠르기로 올라가는 척 → 등록 → 끝(NDS·업로드 서버엔 안 감). 올리는 중·등록 중에 또 놓으면(_cgaResAdd) 이어서
function _cgaResFake(id, vids) {
  const files = vids.map(f => ({ name: f.name, size: f.size })), total = files.reduce((s, f) => s + f.size, 0), key = 'fake' + id + '-' + Date.now(), rate = total / 4000;
  _cgaResMsg({ key, id, phase: 'up', n: files.length, total, files, sent: 0, i: 0, regd: 0, name: files[0].name }); _cgaRes[id].fake = true;
  let lt = Date.now();
  const at = (s, sent) => { let i = 0, off = 0; while (i < s.files.length - 1 && off + s.files[i].size <= sent) off += s.files[i++].size; return i; };
  const tick = () => {
    const s = _cgaRes[id]; if (!s || s.key !== key) return;
    const now = Date.now(), sent = Math.min(s.total, (s.sent || 0) + rate * (now - lt)); lt = now;
    if (sent < s.total) { const i = at(s, sent); _cgaResMsg({ key, id, phase: 'up', sent, i, name: s.files[i].name }); setTimeout(tick, 120); return; }
    const reg = (k) => {   // 파일마다 0.3초씩 등록, 그 사이 더 놓았으면 다시 올리기로
      const t = _cgaRes[id]; if (!t || t.key !== key) return;
      if (k >= t.files.length) { _cgaResMsg({ key, id, phase: 'done', n: t.files.length, fake: true }); return; }
      if (t.sent < t.total && k >= at(t, t.sent)) { lt = Date.now(); _cgaResMsg({ key, id, phase: 'up', regd: k }); tick(); return; }
      _cgaResMsg({ key, id, phase: 'reg', sent: t.sent, i: k, regd: k, name: t.files[k].name }); setTimeout(() => reg(k + 1), 300);
    };
    _cgaResMsg({ key, id, sent }); reg(s.regd || 0);
  };
  setTimeout(tick, 120);
}
// 파일 끌기: 화면 어디에 놓아도 앱이 그 파일로 넘어가지 않게 막고, 내 카드는 점선 → 위에 오면 파랑·'놓으면 결과물 올리기'. 남의 카드엔 못 놓음(금지 표시)
function _cgaWireFileDrop() {
  if (window._cgaFileDnd) return; window._cgaFileDnd = true;
  const on = () => typeof currentView !== 'undefined' && currentView === 'cgassign';
  const isFiles = e => { const t = e.dataTransfer && e.dataTransfer.types; return !!t && [...t].includes('Files'); };
  const cardAt = t => { const c = t && t.closest && t.closest('#cga-grid .cga-card[data-name], #cga-dj .cga-card[data-name]'); return c && !c.classList.contains('cga-leaving') ? c : null; };
  let hot = null, hotJob = null, mine = null, tm = 0;
  const set = (c, j, m) => {
    if (mine !== m) { if (mine) mine.classList.remove('file-mine'); if (m) m.classList.add('file-mine'); mine = m; }
    if (hot !== c) { if (hot) hot.classList.remove('file-hot'); if (c) c.classList.add('file-hot'); hot = c; }
    if (hotJob !== j) { if (hotJob) hotJob.classList.remove('file-hot'); if (j) j.classList.add('file-hot'); hotJob = j; }
  };
  document.addEventListener('dragover', e => {
    if (!on() || !isFiles(e)) return;
    e.preventDefault();   // 창에 놓아도 그 파일 주소로 넘어가지 않게
    const me = _cgaMe(), c = cardAt(e.target), ok = !!c && !!me && c.dataset.name === me;
    e.dataTransfer.dropEffect = ok ? 'copy' : 'none';
    set(ok ? c : null, ok ? e.target.closest('.cga-job[data-rid]') : null, me ? _cgaCardOf(me) || null : null);
    clearTimeout(tm); tm = setTimeout(() => set(null, null, null), 250);   // 창 밖으로 나가거나 그만두면(dragleave 는 칸마다 와서 안 씀)
  });
  document.addEventListener('drop', e => {
    if (!on() || !isFiles(e)) return;
    e.preventDefault(); clearTimeout(tm);
    const c = cardAt(e.target), j = c && e.target.closest('.cga-job[data-rid]'); set(null, null, null);
    if (!c) return;
    if (c.dataset.name !== _cgaMe()) { toast('결과물은 내 이름 카드에만 올릴 수 있어요.', 'error'); return; }
    _cgaResAsk([...e.dataTransfer.files], c, j ? Number(j.dataset.rid) || 0 : 0);
  });
}
// '업로드할까요?' — 파일·어느 의뢰(여럿이면 고름, 파일 이름으로 미리 골라 둠)·취재기자(기본 = 의뢰자, NDS 와 같음) → [올리기] 누르면 끝까지
function _cgaResAsk(files, card, rid) {
  const name = card.dataset.name, ds = _cgaToday(), rows = (_cgaData && _cgaData.day === ds && _cgaData.rows) || [];
  const jobs = rows.filter(r => r.status === '0002' && r.designer === name && r.id).sort((a, b) => String(b.assignAt).localeCompare(String(a.assignAt)));
  if (!jobs.length) { toast('지금 나에게 배정된 NDS 의뢰가 없어요. 배정된 뒤에 올려 주세요.', 'error'); return; }
  const vids = files.filter(f => CGA_RES_EXT.test(String(f.name || ''))), skip = files.length - vids.length;
  if (!vids.length) { toast('mov, mxf 영상만 올릴 수 있어요.', 'error'); return; }
  if (vids.length > CGA_RES_MAX) { toast(`영상은 한 번에 ${CGA_RES_MAX}개까지 올릴 수 있어요.`, 'error'); return; }
  const bad = vids.find(f => !f.size || f.size > CGA_RES_SIZE); if (bad) { toast(`'${bad.name}' ${bad.size ? '— 10GB를 넘어요.' : '— 빈 파일이에요.'}`, 'error'); return; }
  let pick = rid && jobs.some(r => r.id === rid) ? rid : jobs.length === 1 ? jobs[0].id : _cgaResGuess(vids, jobs);
  if (_cgaRes[pick] && (pick === rid || jobs.length === 1)) { _cgaResAdd(pick, vids, skip); return; }   // 올리는 중인 의뢰에 놓음 → 묻지 않고 그 줄 뒤에(11-26)
  const hasApp = !!(window.ndApp && window.ndApp.ndsCgResult), total = vids.reduce((s, f) => s + f.size, 0);
  document.getElementById('cga-ask')?.remove();
  const jobHtml = r => `<div class="cga-who"><b>${_cgaEsc(r.requester || '요청자 없음')}</b>${r.requesterDept ? `<small>${_cgaEsc(r.requesterDept)}</small>` : ''}${r.reqCnt > 1 ? `<em>${r.reqCnt}건</em>` : ''}</div>${r.title ? `<div class="cga-ttl">${_cgaEsc(r.title)}</div>` : ''}<div class="cga-time"><span>의뢰 <b>${_cgaHM(r.inputAt)}</b></span><span>배정 <b>${_cgaHM(r.assignAt)}</b></span></div>`;
  const el = document.createElement('div'); el.id = 'cga-ask'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cga-ask-card cga-res-card" role="dialog" aria-modal="true" aria-labelledby="cga-ask-t">
    <div class="wt-head" id="cga-ask-t">결과물 올리기</div>
    <div class="wt-body">
      <p class="cga-ask-q">${vids.length > 1 ? `영상 <b>${vids.length}개</b>를` : '이 영상을'} NDS 결과물로 올릴까요?</p>
      <ul class="cga-res-files">${vids.map(f => `<li>${CGA_FILM_IC}<span title="${_cgaEsc(f.name)}">${_cgaEsc(f.name)}</span><small>${_cgaSize(f.size)}</small></li>`).join('')}</ul>
      ${skip ? `<p class="cga-ask-note">mov·mxf가 아닌 파일 ${skip}개는 빼고 올려요.</p>` : ''}
      ${jobs.length > 1 ? `<div class="cga-res-lab">어느 의뢰에 올릴까요?</div><div class="cga-res-jobs" role="radiogroup" aria-label="올릴 의뢰">${jobs.map(r => `<button type="button" role="radio" class="cga-ask-req cga-res-job" data-rid="${Number(r.id) || 0}" aria-checked="${r.id === pick}">${jobHtml(r)}</button>`).join('')}</div>`
        : `<div class="cga-ask-req">${jobHtml(jobs[0])}</div>`}
      <label class="cga-res-rep"><span>취재기자</span><input type="text" id="cga-res-rep" maxlength="40" autocomplete="off" spellcheck="false"></label>
      <p class="cga-ask-who" id="cga-ask-who"></p>
      <p class="wt-status" id="cga-ask-st" role="status"></p>
    </div>
    <div class="wt-foot"><button type="button" class="wt-cancel">취소</button><button type="button" class="wt-go">올리기</button></div>
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'Enter' && !e.isComposing && !go.disabled) { e.preventDefault(); go.click(); } };
  document.addEventListener('keydown', onKey, true);
  el.querySelector('.wt-cancel').onclick = close;
  el.addEventListener('click', e => { if (e.target === el) close(); });
  const go = el.querySelector('.wt-go'), st = el.querySelector('#cga-ask-st'), who = el.querySelector('#cga-ask-who'), rep = el.querySelector('#cga-res-rep');
  let repEdited = false, ndsName = '', nds = 'checking';   // 내 NDS 로그인: checking | ok | off | bad(다른 사람)
  const job = () => jobs.find(r => r.id === pick) || jobs[0];
  const whoFill = () => {
    who.classList.remove('warn');
    if (pick < 0) who.textContent = '시험 의뢰라 화면에서만 올라가는 척해요(NDS엔 안 가요).';
    else if (!hasApp) { who.textContent = '근무표 앱을 업데이트(1.5.1)하면 여기서 바로 올릴 수 있어요. NDT 런처에서 업데이트해 주세요.'; who.classList.add('warn'); }
    else if (nds === 'bad') { who.textContent = `NDS가 ${ndsName}님으로 로그인돼 있어요. 위쪽 [WISE × NDS]에서 내 NDS로 연결한 뒤 올려 주세요.`; who.classList.add('warn'); }
    else if (nds === 'off') { who.textContent = 'NDS에 로그인돼 있지 않아요. 위쪽 [WISE × NDS]에서 NDS를 연결해 주세요.'; who.classList.add('warn'); }
    else who.textContent = nds === 'ok' ? `내 NDS 로그인(${ndsName})으로 올려요.` : '내 NDS 로그인 확인 중…';
    if (_cgaRes[pick]) { who.classList.remove('warn'); who.textContent = '이 의뢰는 올리는 중이라 그 줄 뒤에 이어서 올려요(취재기자는 처음 것 그대로).'; }
    go.textContent = _cgaRes[pick] ? '뒤에 이어 올리기' : '올리기'; rep.disabled = !!_cgaRes[pick];
    go.disabled = pick > 0 && (!hasApp || (nds === 'bad' && !_cgaRes[pick]));
  };
  rep.value = job().requester || '';
  rep.addEventListener('input', () => { repEdited = true; });
  el.querySelectorAll('.cga-res-job').forEach(b => b.addEventListener('click', () => {
    pick = Number(b.dataset.rid) || pick;
    el.querySelectorAll('.cga-res-job').forEach(x => x.setAttribute('aria-checked', String(x === b)));
    if (!repEdited) rep.value = job().requester || '';
    whoFill();
  }));
  whoFill(); go.focus();
  if (hasApp && window.ndApp.ndsUserInfo) window.ndApp.ndsUserInfo(false).then(n => {
    if (!who.isConnected) return;
    if (n && n.loggedIn) { ndsName = n.name || n.id || ''; nds = n.name && _cgaNorm(n.name) !== _cgaNorm(_cgaMe()) ? 'bad' : 'ok'; }   // 다른 사람 NDS 로 올라가지 않게(11-24 사용자: 로그인한 이름 카드에만)
    else nds = 'off';
    whoFill();
  }).catch(() => {});
  go.onclick = async () => {
    if (_cgaRes[pick]) { close(); _cgaResAdd(pick, vids, skip); return; }   // 그 사이 올리기가 시작됐거나 올리는 중인 의뢰를 고름
    const reporter = rep.value.trim();
    if (!reporter) { st.textContent = '취재기자를 써 주세요.'; rep.focus(); return; }
    if (pick < 0) { close(); _cgaResFake(pick, vids); return; }
    go.disabled = true; go.textContent = '시작하는 중…'; st.textContent = '';
    const key = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const res = await window.ndApp.ndsCgResult({ id: pick, key, reporter, files: vids }).catch(e => ({ ok: false, error: e.message }));
    if (res && res.ok) {
      close();
      const fl = vids.map(f => ({ name: f.name, size: f.size }));   // 옛 앱(1.5.5)은 파일 목록을 안 보냄 — 파일마다 막대를 그리게 여기서
      if (!_cgaRes[pick]) _cgaResMsg({ key: res.key || key, id: pick, phase: 'wait', n: vids.length, total, files: fl, sent: 0, i: 0, name: vids[0].name });
      else if (!_cgaRes[pick].files) _cgaResMsg({ key: _cgaRes[pick].key, id: pick, files: fl });
      if (typeof html2canvas === 'undefined') ndLoadLib('h2c').catch(() => {});   // 끝날 때 물결(_cgaDropCard)에 쓸 그림 도구를 미리
    } else {
      go.disabled = false; go.textContent = '다시 올리기';
      const e = (res && res.error) || '올리지 못했어요.';
      st.textContent = res && res.reason === 'login' ? e + ' 위쪽 [WISE × NDS]에서 NDS를 연결해 주세요.' : e;
      if (res && res.reason === 'state') setTimeout(() => _cgaFetch(false), 300);
    }
  };
}

// 디자이너 NDS 번호 기억(10-26 사용자 — NDS 에 같은 이름 계정이 둘(인사에서 자동으로 들어온 '용역' 계정)이라 배정이 '…2명이에요'로 멈추던 것: 이가진·방민주 등).
// 의뢰 목록에서 본 이름 → 실제로 일을 받은 NDS 사람 번호를 이 PC에 기억(nd_cga_dsg)해 배정 때 넘김. 그래도 모르면 지난 의뢰에서 찾음(같은 이름이 여럿이라고 할 때만)
function _cgaDsgGet() { try { return JSON.parse(localStorage.getItem('nd_cga_dsg') || '{}') || {}; } catch (e) { return {}; } }
function _cgaDsgLearn(rows) {
  const m = _cgaDsgGet(); let ch = false;
  (rows || []).forEach(x => { const d = Number(x.designerId) || 0; if (x.designer && d > 0 && m[x.designer] !== d) { m[x.designer] = d; ch = true; } });
  if (ch) try { localStorage.setItem('nd_cga_dsg', JSON.stringify(m)); } catch (e) { /* 못 씀 */ }
}
async function _cgaDsgLookBack(name) {   // 어제부터 10일 전까지 하루씩 — 찾으면 바로 멈춤
  for (let i = 1; i <= 10; i++) {
    const t = new Date(Date.now() - i * 864e5), ds = toDateStr(t.getFullYear(), t.getMonth() + 1, t.getDate());
    const r = await window.ndApp.ndsCg(ds).catch(() => null);
    if (!r || !r.ok) return 0;
    _cgaDsgLearn(r.rows);
    const hit = (r.rows || []).find(x => x.designer === name && Number(x.designerId) > 0);
    if (hit) return Number(hit.designerId);
  }
  return 0;
}

// ── 의뢰 크게 보기·인쇄(10-21) — 왼쪽 의뢰를 누르면 큰 창(왼쪽 정보 / 오른쪽 본문), [인쇄] = NDS [인쇄 → 기본]과 같은 모양의 미리보기 → 프린터 골라 바로 인쇄 ──
// 본문은 NDS 편집기 HTML — 보여 주기 전에 위험한 것(script·iframe·on…·javascript:)은 지움
function _cgaSanitize(html) {
  try {
    const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    doc.querySelectorAll('script,style,iframe,object,embed,form,link,meta,base').forEach((e) => e.remove());
    doc.querySelectorAll('*').forEach((e) => [...e.attributes].forEach((a) => {
      const n = a.name.toLowerCase(), v = String(a.value || '');
      if (n.startsWith('on') || ((n === 'href' || n === 'src' || n === 'xlink:href') && /^\s*(javascript|vbscript|data:text)/i.test(v))) e.removeAttribute(a.name);
    }));
    return doc.body.firstChild ? doc.body.firstChild.innerHTML : '';
  } catch (e) { return _cgaEsc(String(html || '').replace(/<[^>]+>/g, ' ')); }
}
async function _cgaReqOpen(id) {
  const ds = _cgaToday(), row = ((_cgaData && _cgaData.day === ds && _cgaData.rows) || []).find((x) => x.id === id) || {};
  document.getElementById('cga-view')?.remove();
  const el = document.createElement('div'); el.id = 'cga-view'; el.className = 'wt-pop';
  el.innerHTML = `<div class="wt-card cgv-card" role="dialog" aria-modal="true" aria-labelledby="cgv-t">
    <div class="wt-head cgv-head"><span id="cgv-t">CG 의뢰</span>
      <button type="button" class="cgv-art-btn" hidden aria-pressed="false">${CGV_ART_IC}<span>기사 보기</span></button>
      <button type="button" class="cgv-print" disabled><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>인쇄</button>
      <button type="button" class="cgv-x" aria-label="닫기"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="cgv-body"><aside class="cgv-left" id="cgv-left">${_cgvInfo(row)}</aside><section class="cgv-right"><div class="cgv-content" id="cgv-content"><p class="cgv-wait">의뢰 내용 불러오는 중…</p></div></section></div>
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape' && !document.getElementById('cga-pv') && !document.getElementById('cgv-lb')) { e.stopPropagation(); close(); } };   // 첨부 그림 크게 보기가 떠 있으면 그것만 닫힘
  document.addEventListener('keydown', onKey, true);
  el.querySelector('.cgv-x').onclick = close; el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.querySelector('.cgv-x').focus();
  if (id < 0) { el.querySelector('#cgv-content').innerHTML = _cgaSanitize(row.content || '<p>(시험 의뢰) 화면에서만 보이는 가짜 의뢰예요.</p>'); const pb0 = el.querySelector('.cgv-print'); pb0.disabled = false; pb0.onclick = () => _cgaPrintPreview(Object.assign({ content: '' }, row)); return; }   // 가짜 의뢰
  if (!(window.ndApp && window.ndApp.ndsCgDetail)) { el.querySelector('#cgv-content').innerHTML = '<p class="cgv-wait">근무표 앱을 업데이트(1.2.7)하면 의뢰 내용을 볼 수 있어요.</p>'; return; }
  const r = await window.ndApp.ndsCgDetail(id).catch(() => null);
  if (!el.isConnected) return;
  if (!r || !r.ok) { el.querySelector('#cgv-content').innerHTML = `<p class="cgv-wait">${_cgaEsc((r && r.error) || 'NDS에서 의뢰를 못 읽었어요.')}</p>`; return; }
  const d = r.d;
  el.querySelector('#cgv-left').innerHTML = _cgvInfo(d);
  el.querySelector('#cgv-content').innerHTML = _cgaSanitize(d.content) || '<p class="cgv-wait">내용이 없어요.</p>';
  el.querySelectorAll('#cgv-content a[href]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  _cgvFiles(el, d.files);
  const pb = el.querySelector('.cgv-print'); pb.disabled = false; pb.onclick = () => _cgaPrintPreview(d);
  _cgvArtWire(el, d);
}
// ── 기사 보기(11-25 사용자 '의뢰한 기자 이름으로 그날 큐시트 기사를', 앱 1.5.5~ ndApp.ndsArticle) ──
// 머리 [기사 보기] ↔ [기사 닫기]로 의뢰 정보·의뢰 내용 사이에 기사 칸을 열고 닫음. 찾는 순서: ① 의뢰에 연결된 기사(NDS [기사보기]와 같은 것, d.article)
// ② 그날 큐시트 기사 줄(ndsCgArticles)에서 — 제목 속 기자 이름 > 요청자 = 기자 > 제목 글자 겹침(요청자가 '데스크'라도 잡히게, 11-25 사용자). 후보는 위에 칩, 못 찾으면 검색칸
const CGV_ART_IC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>';
const CGA_SEARCH_IC = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
const CGV_ART_STOP = /(8리|8뉴스|리포트|리포|그래픽|무빙|CG|cg|컷|수정|요청|부탁|시험|자료|화면|제작|추가|데스크)/g;
function _cgvGrams(t) {   // 글자 두 개씩(띄어쓰기·기호 빼고) — 제목이 조금 달라도 겹치는 만큼 점수
  const s = String(t || '').replace(/\[[^\]]*\]|\([^)]*\)|<[^>]*>/g, ' ').replace(CGV_ART_STOP, ' ').replace(/[^가-힣A-Za-z0-9]+/g, '');
  const g = new Set(); for (let i = 0; i + 1 < s.length; i++) g.add(s.slice(i, i + 2)); return g;
}
function _cgvArtRank(d, list) {
  const title = String(d.title || ''), lead = (title.replace(/^\s*(\[[^\]]*\]|\([^)]*\)|<[^>]*>)\s*/, '').match(/^\s*([가-힣]{2,5})/) || [])[1] || '';
  const req = String(d.requester || '').trim(), G = _cgvGrams(title);
  return list.map(it => {
    const n = it.rptr, okName = /^[가-힣]{2,5}$/.test(n) && !CGA_NOT_NAME.has(n);
    let s = 0;
    if (okName && n === lead) s += 60; else if (okName && title.includes(n)) s += 45;
    if (okName && n === req) s += 35;
    const g = _cgvGrams(it.title); let hit = 0; g.forEach(x => { if (G.has(x)) hit++; });
    s += Math.round(40 * hit / Math.max(1, Math.min(G.size, g.size)) * Math.min(1, hit / 3));   // 겹친 글자가 1~2개뿐이면 덜 침
    return { it, s };
  }).filter(x => x.s >= 15).sort((a, b) => b.s - a.s);
}
// 11-26 사용자 '바꿔 보지 말고 한 칸 더 — 3분할': 기사 칸(.cgv-art, 따로 스크롤)은 의뢰 정보와 의뢰 내용 사이, 켜면 창이 넓어짐(.art-on)
function _cgvArtWire(el, d) {
  const btn = el.querySelector('.cgv-art-btn'), body = el.querySelector('.cgv-body'), card = el.querySelector('.cgv-card');
  if (!btn || !body || !(d.article || (window.ndApp && window.ndApp.ndsArticle))) return;   // 옛 앱은 버튼 없음
  btn.hidden = false;
  let box = null, list = null, cur = 0;
  const day = String(d.inputAt || '').slice(0, 10) || _cgaToday();
  const show = on => {
    btn.setAttribute('aria-pressed', String(on)); btn.querySelector('span').textContent = on ? '기사 닫기' : '기사 보기';
    card.classList.toggle('art-on', on);
    if (box) { box.hidden = !on; if (on) box.scrollTop = 0; }
  };
  const paintArt = (a, from) => {
    const art = box.querySelector('.cgv-art-doc');
    const meta = [a.rptr, a.dept, a.pgm, a.type].filter(Boolean).map(_cgaEsc).join(' · ');
    art.innerHTML = `<h3 class="cgv-art-t">${_cgaEsc(a.title || '(제목 없음)')}</h3>${meta ? `<div class="cgv-art-meta">${meta}</div>` : ''}`
      + (String(a.anc || '').replace(/<[^>]+>|&nbsp;|\s/g, '') ? `<section class="cgv-art-sec anc"><b>앵커멘트</b><div class="cgv-content">${_cgaSanitize(a.anc)}</div></section>` : '')
      + `<section class="cgv-art-sec"><b>기사</b><div class="cgv-content">${_cgaSanitize(a.body) || '<p class="cgv-wait">본문이 없어요.</p>'}</div></section>`;
    art.querySelectorAll('a[href]').forEach(x => { x.target = '_blank'; x.rel = 'noopener'; });
    box.querySelector('.cgv-art-src').textContent = from;
  };
  const open = async (id, from) => {
    cur = id; const art = box.querySelector('.cgv-art-doc');
    box.querySelectorAll('.cgv-art-pick [data-aid]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.aid) === id)));
    art.innerHTML = '<p class="cgv-wait">기사 불러오는 중…</p>';
    const r = await window.ndApp.ndsArticle(id).catch(() => null);
    if (!el.isConnected || cur !== id) return;
    if (!r || !r.ok) { art.innerHTML = `<p class="cgv-wait">${_cgaEsc((r && r.error) || 'NDS에서 기사를 못 읽었어요.')}</p>`; return; }
    paintArt(r.a, from);
  };
  const chip = x => `<button type="button" data-aid="${x.id}" aria-pressed="false" title="${_cgaEsc((x.pgm ? x.pgm + ' · ' : '') + x.title)}"><b>${_cgaEsc(x.rptr || '기자 없음')}</b><span>${_cgaEsc(x.title)}</span></button>`;
  const pickArea = (cands) => {
    const p = box.querySelector('.cgv-art-pick');
    p.innerHTML = `<div class="cgv-art-chips">${cands.slice(0, 6).map(c => chip(c.it)).join('')}</div>
      <label class="cgv-art-q">${CGA_SEARCH_IC}<input type="search" placeholder="기자 이름이나 제목 낱말로 그날 큐시트에서 찾기" aria-label="큐시트 기사 찾기"></label><div class="cgv-art-res" hidden></div>`;
    const q = p.querySelector('input'), res = p.querySelector('.cgv-art-res');
    q.addEventListener('input', () => {
      const w = q.value.trim().split(/\s+/).filter(Boolean);
      if (!w.length) { res.hidden = true; res.innerHTML = ''; return; }
      const hits = list.filter(x => w.every(k => (x.rptr + ' ' + x.title + ' ' + x.pgm).includes(k))).slice(0, 30);
      res.hidden = false; res.innerHTML = hits.length ? hits.map(chip).join('') : '<p class="cgv-wait">그날 큐시트에 맞는 기사가 없어요.</p>';
    });
    p.addEventListener('click', e => { const b = e.target.closest('[data-aid]'); if (!b) return; open(Number(b.dataset.aid), '큐시트에서 고른 기사'); });
  };
  const build = async () => {
    box = document.createElement('section'); box.className = 'cgv-art'; box.setAttribute('aria-label', '기사');
    box.innerHTML = '<div class="cgv-art-head"><b>기사</b><span class="cgv-art-src"></span></div><div class="cgv-art-pick"></div><div class="cgv-art-doc"></div>';
    body.insertBefore(box, body.querySelector('.cgv-right'));   // 11-26 사용자: 첫째(의뢰 정보)·둘째(의뢰 내용) 칸 사이에
    if (d.article) { box.querySelector('.cgv-art-pick').remove(); paintArt(d.article, '의뢰에 연결된 기사'); return; }
    const doc = box.querySelector('.cgv-art-doc'); doc.innerHTML = '<p class="cgv-wait">그날 큐시트에서 기사 찾는 중…</p>';
    const r = window.ndApp.ndsCgArticles ? await window.ndApp.ndsCgArticles(day).catch(() => null) : null;
    if (!el.isConnected) return;
    if (!r || !r.ok) { doc.innerHTML = `<p class="cgv-wait">${_cgaEsc((r && r.error) || 'NDS에서 큐시트를 못 읽었어요.')}</p>`; box.querySelector('.cgv-art-pick').remove(); return; }
    list = r.list || [];
    const cands = _cgvArtRank(d, list);
    pickArea(cands);
    if (cands.length) open(cands[0].it.id, cands.length > 1 ? '큐시트에서 찾은 기사 — 아니면 위에서 다른 기사를 골라요' : '큐시트에서 찾은 기사');
    else { box.querySelector('.cgv-art-src').textContent = '큐시트에서 맞는 기사를 못 찾았어요'; doc.innerHTML = `<p class="cgv-wait">${list.length ? '위 칸에 기자 이름이나 제목 낱말을 넣어 찾아 주세요.' : '그날 큐시트에 기사가 없어요.'}</p>`; }
  };
  btn.onclick = async () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    if (on && !box) { show(true); await build(); if (el.isConnected) show(btn.getAttribute('aria-pressed') === 'true'); return; }
    show(on);
  };
}
// 의뢰 첨부파일(10-26 사용자 — NDS 의뢰 화면처럼 목록 + [전체 다운로드]): 앱 1.3.3~(d.files · ndApp.ndsFile). 받으면 다운로드 폴더, 그 줄은 [열기]로 바뀜
const CGV_DL_IC = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 19h14"/></svg>';
// 11-26 사용자 'VW Source 처럼 그림 첨부는 로컬에 임시로 받아서 보여 줘'(앱 1.5.6~ ndApp.ndsFileLocal): 그림은 열자마자 앱 임시 폴더에 받아(두 개씩) 작은 그림 칸으로,
// 누르면 크게 보기(←/→·Esc, _cgvLb), 끌면 진짜 파일로 포토샵·탐색기에(ndApp.dragFile). 다운로드 폴더 받기는 칸 아래 버튼·[전체 다운로드] 그대로. 옛 앱은 목록만
const CGV_IMG = /\.(png|jpe?g|gif|bmp|webp)$/i;
let _cgvBlobs = [];   // 크게 보기 원본(blob:) — 다음 의뢰 창을 열 때 버림
function _cgvFiles(el, files) {
  if (!Array.isArray(files) || !files.length || !(window.ndApp && window.ndApp.ndsFile)) return;
  const A = window.ndApp, kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';
  _cgvBlobs.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* 이미 버림 */ } }); _cgvBlobs = [];
  const pv = !!(A.ndsFileLocal && A.cgFileBytes), isImg = (f) => pv && CGV_IMG.test(String(f.name || ''));
  const imgs = [], rest = []; files.forEach((f, i) => (isImg(f) ? imgs : rest).push(i));
  const dlBtn = (i) => `<button type="button" class="cgv-dl" data-dl="${i}" title="다운로드 폴더에 받기" aria-label="${_cgaEsc(files[i].name)} 받기">${CGV_DL_IC}</button>`;
  const box = document.createElement('div'); box.className = 'cgv-files';
  box.innerHTML = `<div class="cgv-files-h"><b>첨부파일</b><span>${files.length}개</span><button type="button" class="cgv-dl-all">${CGV_DL_IC}전체 다운로드</button></div>`
    + (imgs.length ? `<div class="cgv-thumbs">${imgs.map((i) => `<div class="cgv-th" data-i="${i}"><button type="button" class="cgv-th-v" data-v="${i}" title="크게 보기 · 끌어서 포토샵 등에 바로 놓을 수 있어요" aria-label="${_cgaEsc(files[i].name)} 크게 보기"><span class="cgv-th-img"><span class="cgv-th-wait">불러오는 중</span></span></button>`
      + `<div class="cgv-th-f"><span class="cgv-fn" title="${_cgaEsc(files[i].name)}">${_cgaEsc(files[i].name)}</span><small>${files[i].size ? kb(files[i].size) : ''}</small>${dlBtn(i)}</div></div>`).join('')}</div>` : '')
    + (rest.length ? `<ol class="cgv-flist">${rest.map((i) => `<li data-i="${i}"><span class="cgv-fn" title="${_cgaEsc(files[i].name)}">${_cgaEsc(files[i].name)}</span><small>${files[i].size ? kb(files[i].size) : ''}</small>${dlBtn(i)}</li>`).join('')}</ol>` : '');
  el.querySelector('#cgv-content').insertAdjacentElement('beforebegin', box);
  // 다운로드 폴더에 받기(예전 그대로) — 받은 뒤엔 그 버튼이 [열기]
  const saved = {};
  const get = async (i) => {
    const btn = box.querySelector(`[data-dl="${i}"]`);
    if (saved[i]) { A.showDownload(saved[i], true); return null; }   // 이미 받았으면 열기
    btn.disabled = true; btn.classList.add('busy');
    const r = await A.ndsFile({ url: files[i].url, name: files[i].name }).catch((e) => ({ ok: false, error: e.message }));
    btn.disabled = false; btn.classList.remove('busy');
    if (!r || !r.ok) { toast((r && r.error) || '받지 못했어요.', 'error'); return null; }
    saved[i] = r.path; btn.closest('[data-i]').classList.add('done'); btn.className = 'cgv-open'; btn.textContent = '열기'; btn.title = '받은 파일 열기'; btn.setAttribute('aria-label', files[i].name + ' 열기');
    return r;
  };
  // 그림 미리 받기(앱 임시 폴더) → 작은 그림, 크게 보기 원본은 누를 때 한 번만
  const loc = {}, big = {};
  const bigUrl = async (i) => {
    if (big[i]) return big[i];
    const r = loc[i] ? await A.cgFileBytes(loc[i].path).catch(() => null) : null;
    if (!r || !r.ok || !r.data) return '';
    const u = URL.createObjectURL(new Blob([r.data], { type: r.mime || 'image/png' })); _cgvBlobs.push(u); return (big[i] = u);
  };
  const load = async (i) => {
    const t = box.querySelector(`.cgv-th[data-i="${i}"]`), im = t && t.querySelector('.cgv-th-img'); if (!im) return;
    const fail = (m) => { im.innerHTML = `<span class="cgv-th-wait">${_cgaEsc(m)}</span>`; t.classList.add('err'); };
    if (files[i].size > 60 * 1048576) { fail('너무 커서 미리 보기 안 해요'); return; }
    const r = await A.ndsFileLocal({ url: files[i].url, name: files[i].name }).catch((e) => ({ ok: false, error: e.message }));
    if (!box.isConnected) return;
    if (!r || !r.ok) { fail((r && r.error) || '못 불러왔어요'); return; }
    loc[i] = r;
    const src = r.thumb || await bigUrl(i);   // 앱이 작게 못 만든 꼴(webp 등)은 원본으로
    if (!box.isConnected) return;
    if (!src) { fail('미리 볼 수 없는 그림이에요'); return; }
    const img = new Image(); img.alt = ''; img.draggable = true; img.decoding = 'async';
    img.onload = () => { im.replaceChildren(img); t.classList.add('ok'); };
    img.onerror = () => fail('미리 볼 수 없는 그림이에요');
    img.src = src;
  };
  if (imgs.length) { const q = imgs.slice(), run = async () => { while (q.length && box.isConnected) await load(q.shift()); }; run(); run(); }   // 두 개씩
  const view = (i) => {
    const ok = imgs.filter((k) => loc[k]); if (!ok.length || !loc[i]) return;
    _cgvLb(ok.map((k) => ({ name: files[k].name, path: loc[k].path, url: () => bigUrl(k) })), Math.max(0, ok.indexOf(i)));
  };
  box.addEventListener('click', (e) => {
    const v = e.target.closest('[data-v]'); if (v) { view(Number(v.dataset.v)); return; }
    const b = e.target.closest('[data-dl], .cgv-open'); if (!b || b.disabled) return;
    const i = Number(b.closest('[data-i]').dataset.i);
    get(i).then((r) => { if (r) toast(`다운로드 폴더에 저장했어요 · ${r.name}`, 'success'); });
  });
  box.addEventListener('dragstart', (e) => {   // 작은 그림 → 진짜 파일로 다른 앱에(앱이 끌어 줌)
    const t = e.target.closest && e.target.closest('.cgv-th[data-i]'); if (!t) return;
    const i = Number(t.dataset.i); e.preventDefault();
    if (loc[i] && A.dragFile) A.dragFile(loc[i].path);
  });
  box.querySelector('.cgv-dl-all').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; let n = 0, last = null;
    for (let i = 0; i < files.length; i++) { if (saved[i]) { n++; continue; } const r = await get(i); if (r) { n++; last = r; } }
    b.disabled = false;
    if (last) { toast(`다운로드 폴더에 ${n}개 저장했어요`, 'success'); A.showDownload(last.path, false); }   // 폴더 열어 보여 줌
  };
}
// 첨부 그림 크게 보기(VW Source 크게 보기처럼): 어두운 바탕, ←/→ 넘기기, Esc·바깥 누르면 닫힘, 그림을 끌면 진짜 파일로 다른 앱에, [기본 앱으로 열기]
const CGV_LB_PREV = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const CGV_LB_NEXT = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
// 앱: 창 버튼 줄(─ ☐ ✕)은 페이지 위에 떠 있어 어두운 크게 보기 위에 밝은 띠로 남음 → 보는 동안 같은 어두운 색·흰 글자, 닫으면 테마 색으로(_ndTitlebarColors)
function _cgvLbBar(on) {
  const A = window.ndApp; if (!A || !A.setTitleBar) return;
  if (!on) { if (typeof _ndTitlebarColors === 'function') _ndTitlebarColors(); return; }
  const bar = document.getElementById('nd-titlebar'); if (!bar) return;
  const m = (getComputedStyle(bar).backgroundColor.match(/\d+(\.\d+)?/g) || []).map(Number);
  const c = '#' + [10, 13, 20].map((v, i) => Math.round(v * .84 + (m[i] || 0) * .16).toString(16).padStart(2, '0')).join('');   // #cgv-lb 바탕 rgba(10,13,20,.84)을 제목줄 색에 겹친 색
  const o = { color: c, symbolColor: '#ffffff' };
  if (document.documentElement.classList.contains('chara-on')) Promise.resolve(A.setTitleBar({ color: '#00000000', symbolColor: '#ffffff', bg: c })).then(ok => { if (ok === false) A.setTitleBar(o); }, () => A.setTitleBar(o));
  else A.setTitleBar(o);
}
function _cgvLb(items, at) {
  document.getElementById('cgv-lb')?.remove();
  const n = items.length, A = window.ndApp || {};
  const lb = document.createElement('div'); lb.id = 'cgv-lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', '첨부 그림 크게 보기');
  lb.innerHTML = `<button type="button" class="cgv-lb-x" aria-label="닫기 (Esc)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`
    + (n > 1 ? `<button type="button" class="cgv-lb-nav prev" aria-label="이전 그림 (←)">${CGV_LB_PREV}</button><button type="button" class="cgv-lb-nav next" aria-label="다음 그림 (→)">${CGV_LB_NEXT}</button>` : '')
    + `<figure class="cgv-lb-fig"><img class="cgv-lb-img" alt="" draggable="true" hidden><p class="cgv-lb-wait">불러오는 중…</p></figure>
    <div class="cgv-lb-bar"><b class="cgv-lb-n"></b>${n > 1 ? '<span class="cgv-lb-k"></span>' : ''}<span class="cgv-lb-tip">끌어서 포토샵에 바로 놓을 수 있어요</span><button type="button" class="cgv-lb-open">기본 앱으로 열기</button></div>`;
  document.body.appendChild(lb); _cgvLbBar(true);
  const img = lb.querySelector('.cgv-lb-img'), wait = lb.querySelector('.cgv-lb-wait');
  let cur = -1;
  const show = async (k) => {
    k = ((k % n) + n) % n; if (k === cur) return; cur = k;
    const it = items[k];
    lb.querySelector('.cgv-lb-n').textContent = it.name; const kk = lb.querySelector('.cgv-lb-k'); if (kk) kk.textContent = `${k + 1} / ${n}`;
    img.classList.remove('in'); wait.hidden = false; wait.textContent = '불러오는 중…';
    const u = await it.url();
    if (cur !== k || !lb.isConnected) return;
    if (!u) { img.hidden = true; wait.textContent = '그림을 못 불러왔어요.'; return; }
    img.onload = () => { if (cur !== k) return; wait.hidden = true; img.hidden = false; void img.offsetWidth; img.classList.add('in'); };
    img.src = u;
  };
  const close = () => { lb.remove(); document.removeEventListener('keydown', onKey, true); _cgvLbBar(false); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowLeft' && n > 1) { e.preventDefault(); show(cur - 1); }
    else if (e.key === 'ArrowRight' && n > 1) { e.preventDefault(); show(cur + 1); }
  };
  document.addEventListener('keydown', onKey, true);
  lb.addEventListener('click', (e) => {
    if (e.target.closest('.cgv-lb-x') || e.target === lb || e.target.classList.contains('cgv-lb-fig')) close();
    else if (e.target.closest('.cgv-lb-nav.prev')) show(cur - 1);
    else if (e.target.closest('.cgv-lb-nav.next')) show(cur + 1);
    else if (e.target.closest('.cgv-lb-open') && A.showDownload) A.showDownload(items[cur].path, true);
  });
  img.addEventListener('dragstart', (e) => { e.preventDefault(); if (A.dragFile) A.dragFile(items[cur].path); });
  lb.querySelector('.cgv-lb-x').focus();
  show(at || 0);
}
function _cgvInfo(d) {
  const row = (k, v) => v ? `<div class="cgv-row"><span>${k}</span><b>${_cgaEsc(v)}</b></div>` : '';
  return `<div class="cgv-title">${_cgaEsc(d.title || '(제목 없음)')}</div>
    <div class="cgv-who"><b>${_cgaEsc(d.requester || '')}</b><small>${_cgaEsc(d.requesterDept || '')}</small>${(d.reqCnt || 1) > 1 ? `<em>${d.reqCnt}건</em>` : ''}</div>
    <div class="cgv-rows">${row('의뢰', d.inputAt)}${row('프로그램', d.program)}${row('상태', d.statusName || ({ '0001': '의뢰', '0002': '배정', '0003': '보완요청', '0004': '완료' })[d.status] || '')}${row('디자이너', d.designer)}${row('배정', d.assignAt)}${row('완료', d.doneAt)}</div>`;
}
// NDS PrintTemplate(request-cg, 기본)과 같은 마크업·스타일
// 인쇄 글자 크기(10-21 슬라이드) — 본문(그림 포함)을 이만큼 줄이거나 키움, 1 = NDS 그대로. 11-19 사용자: 100% 위로 115·130·150% 추가(고른 칸 번호는 그대로 기억)
const CGA_PRINT_ZOOM = [0.7, 0.78, 0.85, 0.92, 1, 1.15, 1.3, 1.5];
function _cgaPrintHtml(d, o = {}) {   // o = { gap: 빈 줄 줄이기, lh: 줄 간격 좁게, zoom: 글자 크기(1 = 그대로) } — 종이 아끼기(10-21), 없으면 NDS 그대로
  const L = 'style="width: 150px;"', V = 'style="margin: 0 5px; word-break:break-all;"', SPAN = 'colspan="3"';
  const tr = (k, v) => `<tr><td><div ${L}>${k}</div></td><td ${SPAN}><div ${V}>${_cgaEsc(v || '')}</div></td></tr>`;
  const table = `<table><tbody>${tr('제목', d.title)}${tr('의뢰일시', d.inputAt)}`
    + `<tr><td><div ${L}>취재기자</div></td><td><div ${V}>${_cgaEsc(d.requester || '')}</div></td><td style="border-left: 1px solid #dfe7ef;"><div ${L}>의뢰부서</div></td><td><div ${V}>${_cgaEsc(d.requesterDept || '')}</div></td></tr>`
    + `${tr('배정일시', d.assignAt)}${tr('완료일시', d.doneAt)}${tr('프로그램', d.program)}${tr('디자이너', d.designer)}`
    + `<tr><td colspan="4" style="text-align: left; border-right: 0;"><div style="padding-left: 4.1rem;">내용</div></td></tr></tbody></table>`;
  const css = `@page { margin: 10mm 15mm; }
    body { margin: 0; color: #000; font-family: 'Malgun Gothic','맑은 고딕',sans-serif; }
    img { max-width: 100%; height: auto; }
    div.print-title { width: 100%; text-align: center; }
    div.print-title > h2 { padding: 0; margin: 0; font-size: 18px; border-bottom: 2px solid #dfe7ef; margin-bottom: 15px; padding-bottom: 10px; }
    div.view-box > table { font-size: 16px; width: 100%; border-collapse: separate; border-spacing: 0; text-align: left; }
    div.view-contents > div:first-child { border: 1px solid #dfe7ef; }
    div.view-contents > div:first-child > table { width: 100%; border-collapse: separate; border-spacing: 0; margin-bottom: 5px; font-size: 10px; }
    div.view-contents > div:first-child > table > tbody > tr > td { width: 10px; text-align: left; border-bottom: 1px solid #dfe7ef; padding: 7px 0; }
    div.view-contents > div:first-child > table > tbody > tr > td:nth-child(odd) { border-right: 1px solid #dfe7ef; width: 10%; text-align: center; }
    div.print-content-place table { font-size: 16px; border-collapse: separate; border-spacing: 0; border: 0.1rem solid #dfe7ef; border-top: 0; border-bottom: 0; }
    div.print-content-place table > tbody > tr > td { border-top: 0.1rem solid #dfe7ef; border-left: 0.1rem solid #dfe7ef; }
    div.print-content-place table > tbody > tr > td:first-child { border-left: 0; }
    div.print-content-place table > tbody > tr:last-child > td { border-bottom: 0.1rem solid #dfe7ef; }
    div.print-content-place p, div.print-content-place div { white-space: pre-wrap; }
    div.print-content-place p { margin: 0; font-size: 10px; line-height: 1.9; }`
    + `div.print-content-place .pgap { display: block; height: 4px; }`
    + (o.lh ? `div.print-content-place, div.print-content-place p { line-height: 1.4; }` : '')
    + (o.zoom && o.zoom !== 1 ? `div.print-content-place { zoom: ${Number(o.zoom)}; }` : '')   // 1보다 크면 키움(그림은 max-width 100% 라 종이 밖으로 안 나감)
    + (o.tightEnd ? `div.print-content-place { padding-bottom: 0 !important; } div.view-contents > div:first-child { border-bottom: 0; }` : '');
  return `<!doctype html><html><head><meta charset="utf-8"><title>CG의뢰</title><style>${css}</style></head><body><div class="print-box">`
    + `<div class="print-title"><h2>CG의뢰</h2></div><div class="view-box"><div class="view-contents"><div>${table}<div style="padding: 1.25rem;" class="print-content-place">${_cgaPrintBody(d.content, o)}</div></div></div></div></div></body></html>`;
}
// NDS PrintTemplate 과 같게 본문 손질: 이미지는 width="100%"를 빼고(원래 크기, 넘치면 줄임) 블록으로, 빈 문단은 줄바꿈 한 줄
function _cgaPrintBody(html, o = {}) {
  const clean = _cgaSanitize(html);
  try {
    const doc = new DOMParser().parseFromString('<div>' + clean + '</div>', 'text/html'), root = doc.body.firstChild;
    root.querySelectorAll('img').forEach((i) => { if (i.getAttribute('width') === '100%') i.removeAttribute('width'); i.style.maxWidth = '100%'; i.style.display = 'block'; });
    root.querySelectorAll('p').forEach((pp) => { if (!pp.querySelector('img') && !pp.textContent.replace(/\s/g, '')) pp.replaceWith(doc.createElement('br')); });
    if (o.gap) _cgaPrintGaps(doc, root);
    _cgaTrimEnd(root);   // 끝의 빈 줄은 늘 뺌(그것 때문에 글자 없는 장이 나오지 않게, 10-21)
    return root.innerHTML;
  } catch (e) { return clean; }
}
// 본문 끝의 빈 줄·빈 문단·끝 줄바꿈만 지움(글자·그림·표는 그대로) — 끝 빈 줄 때문에 다음 장에 표 테두리만 찍히던 것(10-21 사용자)
function _cgaTrimEnd(root) {
  const blank = (n) => n.nodeType === 8 || (n.nodeType === 3 && !n.nodeValue.replace(/[\s\u00a0]/g, ''))
    || (n.nodeType === 1 && (n.tagName === 'BR' || n.classList.contains('pgap') || (/^(P|DIV|SPAN|FONT|B|STRONG|EM|I|U)$/.test(n.tagName) && !n.querySelector('img,table,video,iframe,hr,svg') && !n.textContent.replace(/[\s\u00a0]/g, ''))));
  let box = root;
  for (let depth = 0; box && depth < 20; depth++) {
    while (box.lastChild && blank(box.lastChild)) box.lastChild.remove();
    const last = box.lastChild;
    if (!last) break;
    if (last.nodeType === 3) { last.nodeValue = last.nodeValue.replace(/[\s\u00a0]+$/, ''); break; }
    if (last.nodeType !== 1 || /^(TABLE|UL|OL|IMG|PRE)$/.test(last.tagName)) break;
    box = last;   // 마지막 문단 안쪽 끝도(예: <div>글\n\n\n</div>)
  }
}
// 빈 줄 줄이기(10-21 '기자들이 줄바꿈을 너무 많이 써서 종이가 아까움'): 글자·그림·표는 하나도 안 건드리고 '아무것도 없는 줄'만 —
// 글 속 줄바꿈 여러 개는 하나로, 빈 줄(앞에 글이 없는 줄바꿈)이 이어지면 작은 틈(4px) 하나로. 글 끝의 줄바꿈(다음 줄로 넘기기)은 그대로
function _cgaPrintGaps(doc, root) {
  const tw = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT), ts = [];
  for (let n = tw.nextNode(); n; n = tw.nextNode()) ts.push(n);
  ts.forEach((n) => { n.nodeValue = n.nodeValue.replace(/\n[ \t\u00a0]*(?:\n[ \t\u00a0]*)+/g, '\n'); });
  const INLINE = /^(A|SPAN|B|STRONG|EM|I|U|S|FONT|SUB|SUP|MARK|SMALL|BIG|CODE|LABEL)$/;
  [...root.querySelectorAll('br')].forEach((br) => {
    let prev = br.previousSibling;
    while (prev && ((prev.nodeType === 3 && !prev.nodeValue.replace(/[\s\u00a0]/g, '')) || prev.nodeType === 8)) prev = prev.previousSibling;
    const isGap = prev && prev.nodeType === 1 && prev.classList.contains('pgap');
    const afterText = prev && !isGap && ((prev.nodeType === 3) || (prev.nodeType === 1 && INLINE.test(prev.tagName) && prev.textContent.replace(/[\s\u00a0]/g, '')));
    if (afterText) return;   // 글 다음 줄바꿈 = 줄 넘기기(빈 줄 아님)
    if (isGap) { br.remove(); return; }   // 빈 줄이 또 이어짐 → 없앰
    const g = doc.createElement('span'); g.className = 'pgap'; br.replaceWith(g);   // 빈 줄 → 작은 틈
  });
}
// 다단으로 나눈 미리보기에서 글자·그림이 있는 마지막 단(장) 번호 — 그 뒤 장은 테두리·여백뿐
function _cgaLastCol(doc, step) {
  let last = 0;
  try {
    const box = doc.querySelector('.print-box'), tw = doc.createTreeWalker(box, NodeFilter.SHOW_TEXT), rg = doc.createRange();
    for (let t = tw.nextNode(); t; t = tw.nextNode()) {
      if (!t.nodeValue.replace(/[\s\u00a0]/g, '')) continue;
      rg.selectNodeContents(t); [...rg.getClientRects()].forEach((r) => { if (r.height > 0) last = Math.max(last, Math.floor((r.left + doc.scrollingElement.scrollLeft + 1) / step)); });
    }
    doc.querySelectorAll('.print-box img').forEach((i) => { [...i.getClientRects()].forEach((r) => { if (r.height > 0) last = Math.max(last, Math.floor((r.left + doc.scrollingElement.scrollLeft + 1) / step)); }); });
  } catch (e) { return 1e9; }
  return last;
}
// 인쇄 미리보기(NDS 의 크롬 인쇄 창처럼): 왼쪽 A4 미리보기 / 오른쪽 대상·매수·레이아웃·컬러 + [인쇄](바로 인쇄)·[취소]. 고른 프린터·설정은 이 PC 에 기억
// [인쇄] 누른 뒤 진행 막대(11-24 사용자: '되고 있는지 몰라 버튼을 한 번 더 눌러 취소하는 일') — 근무표 인쇄(js/table-view.js printSchedule)도 같이 씀.
// 앱(ndApp.printHtml)은 진행을 알려 주지 않음(설치 파일 안 바꾸려고 사이트만) → 시간으로 차오르다(최대 92%) 끝나면 100%·'보냈어요' 잠깐 뒤 돌려줌.
// 보내는 동안 pop 에 .cpv-sending: [인쇄]·설정만 막음. 창은 언제든 닫힘(11-25 사용자 'CG 의뢰 인쇄 누르고 바로 닫고 다음 의뢰' — 앱은 인쇄마다 숨은 창을 따로 띄워
// 닫아도 인쇄는 계속됨). 보내는 동안 [취소]는 [닫기]. 닫힌 뒤 끝나면 성공은 조용히, 실패만 부른 쪽이 알림(pop.isConnected 로 앎). 실패하면 버튼 되살림
async function ndPrintSend(pop, send) {
  const go = pop.querySelector('.cpv-go'), cancel = pop.querySelector('.cpv-cancel'), foot = pop.querySelector('.cpv-foot');
  pop.querySelector('.cpv-prog')?.remove();
  const pg = document.createElement('div'); pg.className = 'cpv-prog'; pg.setAttribute('role', 'progressbar'); pg.setAttribute('aria-valuemin', '0'); pg.setAttribute('aria-valuemax', '100');
  pg.innerHTML = '<div class="cpv-prog-t"><b>인쇄 준비 중</b><span>0%</span></div><div class="cpv-prog-bar"><i></i></div><p class="cpv-prog-n">창을 닫아도 인쇄는 계속돼요</p>';
  foot.before(pg);
  const lab = pg.querySelector('b'), pct = pg.querySelector('span'), bar = pg.querySelector('i'), was = cancel ? cancel.textContent : '';
  pop.classList.add('cpv-sending'); go.disabled = true; go.textContent = '보내는 중…'; if (cancel) cancel.textContent = '닫기';
  const set = (p, t) => { const v = Math.round(p); bar.style.width = p + '%'; pct.textContent = v + '%'; pg.setAttribute('aria-valuenow', String(v)); if (t) lab.textContent = t; };
  const t0 = Date.now(), iv = setInterval(() => { const s = (Date.now() - t0) / 1000; set(92 * (1 - Math.exp(-s / 2.4)), s < 1.2 ? '인쇄 준비 중' : '프린터로 보내는 중'); }, 120);
  let r; try { r = await send(); } catch (e) { r = { ok: false, error: e.message }; }
  clearInterval(iv);
  if (r && r.ok) { pg.classList.add('ok'); set(100, '프린터로 보냈어요'); if (pop.isConnected) await new Promise((res) => setTimeout(res, 700)); }
  else { pg.remove(); go.disabled = false; go.textContent = '인쇄'; }
  if (cancel) cancel.textContent = was; pop.classList.remove('cpv-sending');
  return r;
}
// 지난번 인쇄 창에서 고른 글자 크기 칸(없으면 100%)
function _cgaPrintZi(pref) { return Number.isInteger(pref.size) && pref.size >= 0 && pref.size < CGA_PRINT_ZOOM.length ? pref.size : (pref.small ? 2 : CGA_PRINT_ZOOM.indexOf(1)); }
// 의뢰 목록 카드 맨 오른쪽 [인쇄] = 바로 인쇄(11-25 사용자 — 의뢰마다 창 열고 닫기 번거로움). 미리보기 없이 지난번 인쇄 창에서 고른 그대로(프린터·매수·방향·색·양면·종이 아끼기).
// 마지막 장에 표 테두리만 남는지는 미리보기와 같은 방식으로 숨은 칸에 장을 나눠 재서 봄(tightEnd). 진행 막대는 그 아이콘 밑 — 상태는 _cgaQp[의뢰 번호]에 두고 그때그때
// 그 의뢰의 버튼에 그림(20초마다 목록을 다시 그려도 이어짐). 성공은 막대가 초록으로 찼다 사라짐(알림 없음), 실패만 빨강 + 알림
// 아이콘 셋을 겹쳐 두고 상태로 바꿔 보임: 프린터(평소·보내는 중) → 체크(보냄) / 느낌표(실패)
const CGA_PRT_IC = '<svg class="cga-prt-ic p" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg>'
  + '<svg class="cga-prt-ic k" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  + '<svg class="cga-prt-ic e" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 6v8"/><path d="M12 18.5v.01"/></svg>';
let _cgaQp = {};   // 의뢰 번호 → { t0, st: 'run'|'ok'|'err', p(0~100) }
function _cgaQpPaint() {
  document.querySelectorAll('.cga-prt[data-prt]').forEach((b) => {
    const q = _cgaQp[b.dataset.prt], st = q ? q.st : '';
    ['busy', 'ok', 'err'].forEach((c) => b.classList.toggle(c, st === (c === 'busy' ? 'run' : c)));
    b.setAttribute('aria-busy', String(st === 'run'));
    const i = b.querySelector('.cga-prt-bar i'); if (i) i.style.width = (q ? q.p : 0) + '%';
  });
}
function _cgaPrintTight(html, land) {   // 미리보기 fit()·count() 와 같은 재기 → 마지막 장에 글자·그림이 없으면 true
  return new Promise((res) => {
    const mm = 96 / 25.4, W = (land ? 297 : 210) * mm, H = (land ? 210 : 297) * mm, cw = W - 30 * mm, chH = H - 20 * mm, G = 48;
    const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    Object.assign(f.style, { position: 'fixed', left: '-10000px', top: '0', width: cw + 'px', height: chH + 'px', border: '0', visibility: 'hidden', pointerEvents: 'none' });
    let done = false; const fin = (v) => { if (done) return; done = true; f.remove(); res(v); };
    f.onload = async () => {
      try {
        const d = f.contentDocument;
        await Promise.race([Promise.all([...d.images].map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; })))), new Promise((r) => setTimeout(r, 8000))]);
        const n = Math.max(1, Math.round((d.scrollingElement.scrollWidth + G) / (cw + G)));
        fin(n > 1 && _cgaLastCol(d, cw + G) < n - 1);
      } catch (e) { fin(false); }
    };
    setTimeout(() => fin(false), 12000);
    document.body.appendChild(f);
    f.srcdoc = html.replace('</head>', `<style>html{overflow:hidden;height:${chH}px}body{height:${chH}px;column-width:${cw}px;column-gap:${G}px;column-fill:auto}</style></head>`);
  });
}
async function _cgaQuickPrint(id) {
  if (!id || (_cgaQp[id] && _cgaQp[id].st === 'run')) return;   // 보내는 중엔 다시 눌러도 그대로
  if (!(window.ndApp && window.ndApp.printHtml)) { toast('근무표 앱에서만 바로 인쇄돼요.', ''); return; }
  const q = _cgaQp[id] = { t0: Date.now(), st: 'run', p: 0 };
  const iv = setInterval(() => { const s = (Date.now() - q.t0) / 1000; q.p = 92 * (1 - Math.exp(-s / 3)); _cgaQpPaint(); }, 120);
  _cgaQpPaint();
  let r;
  try {
    let d;
    if (id < 0) d = Object.assign({ content: '' }, ((_cgaData && _cgaData.rows) || []).find((x) => x.id === id) || {});   // 시험 의뢰
    else {
      const x = window.ndApp.ndsCgDetail ? await window.ndApp.ndsCgDetail(id).catch(() => null) : null;
      if (!x || !x.ok) throw new Error((x && x.error) || 'NDS에서 의뢰를 못 읽었어요.');
      d = x.d;
    }
    let pref = {}; try { pref = JSON.parse(localStorage.getItem('nd_cga_print') || '{}') || {}; } catch (e) { pref = {}; }
    const land = !!pref.landscape, opt = { gap: !!pref.gap, lh: !!pref.lh, zoom: CGA_PRINT_ZOOM[_cgaPrintZi(pref)] };
    let html = _cgaPrintHtml(d, opt);
    if (await _cgaPrintTight(html, land)) { opt.tightEnd = true; html = _cgaPrintHtml(d, opt); }
    let dev = String(pref.device || '');
    if (dev && window.ndApp.printers) { const ps = await window.ndApp.printers().catch(() => []) || []; if (!ps.some((p) => p.name === dev)) dev = ''; }   // 그 프린터가 없어졌으면 기본 프린터
    r = await window.ndApp.printHtml({ html, deviceName: dev, copies: Math.min(Math.max(Number(pref.copies) || 1, 1), 50), landscape: land, color: pref.color !== false,
      duplex: !!pref.duplex && !!(window.ndApp.printCaps && window.ndApp.printCaps.duplex) });
  } catch (e) { r = { ok: false, error: e.message }; }
  clearInterval(iv);
  const ok = !!(r && r.ok); q.st = ok ? 'ok' : 'err'; q.p = 100; _cgaQpPaint();
  if (!ok) toast('인쇄하지 못했어요' + (r && r.error ? ': ' + r.error : '.'), 'error');
  setTimeout(() => { if (_cgaQp[id] === q) { delete _cgaQp[id]; _cgaQpPaint(); } }, ok ? 1500 : 4000);
}
async function _cgaPrintPreview(d) {
  document.getElementById('cga-pv')?.remove();
  let pref = {}; try { pref = JSON.parse(localStorage.getItem('nd_cga_print') || '{}') || {}; } catch (e) { pref = {}; }
  const zi0 = _cgaPrintZi(pref);   // 처음 = 100%
  let opt = { gap: !!pref.gap, lh: !!pref.lh, zoom: CGA_PRINT_ZOOM[zi0] }, html = _cgaPrintHtml(d, opt);   // 종이 아끼기(10-21) — 지난번 고른 대로
  const el = document.createElement('div'); el.id = 'cga-pv'; el.className = 'cpv-pop';
  el.innerHTML = `<div class="cpv-card" role="dialog" aria-modal="true" aria-label="인쇄">
    <div class="cpv-sheetwrap" id="cpv-wrap"><div class="cpv-pagelist" id="cpv-sheets"></div><iframe id="cpv-frame" class="cpv-hidden" title="인쇄용" sandbox="allow-same-origin" aria-hidden="true" tabindex="-1"></iframe></div>
    <aside class="cpv-side">
      <div class="cpv-h"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></svg><b>인쇄</b><span id="cpv-pages">용지 …장</span></div>
      <div class="cpv-fields">
        <label class="cpv-f"><span>프린터</span><select id="cpv-dev"><option value="">프린터 찾는 중…</option></select></label>
        <label class="cpv-f"><span>매수</span><input type="number" id="cpv-copies" min="1" max="50" value="${Math.min(Math.max(Number(pref.copies) || 1, 1), 50)}"></label>
        <div class="cpv-f"><span>방향</span><div class="cpv-seg" id="cpv-orient-seg"><button type="button" data-v="p">세로</button><button type="button" data-v="l">가로</button></div><select id="cpv-orient" hidden><option value="p">세로 방향</option><option value="l">가로 방향</option></select></div>
        <div class="cpv-f" id="cpv-duplex-f"><span>양면</span><div class="cpv-seg" id="cpv-duplex-seg"><button type="button" data-v="0">단면</button><button type="button" data-v="1">양면</button></div><select id="cpv-duplex" hidden><option value="0">단면</option><option value="1">양면</option></select></div>
        <div class="cpv-f"><span>색</span><div class="cpv-seg" id="cpv-color-seg"><button type="button" data-v="c">컬러</button><button type="button" data-v="m">흑백</button></div><select id="cpv-color" hidden><option value="c">컬러</option><option value="m">흑백</option></select></div>
        <p class="cpv-sec">종이 아끼기 <small>글자·그림은 그대로, 빈 줄·간격·크기만 줄여요</small></p>
        <div class="cpv-f"><span>빈 줄</span><div class="cpv-seg" id="cpv-gap-seg"><button type="button" data-v="0">그대로</button><button type="button" data-v="1">줄이기</button></div><select id="cpv-gap" hidden><option value="0">그대로</option><option value="1">줄이기</option></select></div>
        <div class="cpv-f"><span>줄 간격</span><div class="cpv-seg" id="cpv-lh-seg"><button type="button" data-v="0">기본</button><button type="button" data-v="1">좁게</button></div><select id="cpv-lh" hidden><option value="0">기본</option><option value="1">좁게</option></select></div>
        <div class="cpv-f"><span>글자 크기</span><div class="cpv-steps${CGA_PRINT_ZOOM.length > 5 ? ' many' : ''}" id="cpv-steps" role="radiogroup" aria-label="글자 크기" style="--n:${CGA_PRINT_ZOOM.length}"><span class="cpv-thumb" aria-hidden="true"></span>${CGA_PRINT_ZOOM.map((z, i) => `<button type="button" role="radio" data-i="${i}">${Math.round(z * 100)}%</button>`).join('')}</div></div>
        <p class="cpv-note">고른 프린터·설정은 다음에도 그대로예요.</p>
      </div>
      <p class="cpv-st" id="cpv-st" role="status"></p>
      <div class="cpv-foot"><button type="button" class="cpv-cancel">취소</button><button type="button" class="cpv-go">인쇄</button></div>
    </aside></div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s), frame = $('#cpv-frame');
  $('#cpv-orient').value = pref.landscape ? 'l' : 'p'; $('#cpv-color').value = pref.color === false ? 'm' : 'c';
  $('#cpv-duplex').value = pref.duplex ? '1' : '0';
  if (!(window.ndApp && window.ndApp.printCaps && window.ndApp.printCaps.duplex)) $('#cpv-duplex-f').hidden = true;   // 양면은 앱 1.3.0~
  let lastN = 1; const pagesLabel = () => { const dup = $('#cpv-duplex').value === '1' && !$('#cpv-duplex-f').hidden; $('#cpv-pages').textContent = dup && lastN > 1 ? `용지 ${Math.ceil(lastN / 2)}장 · ${lastN}쪽` : `용지 ${lastN}장`; };
  $('#cpv-gap').value = opt.gap ? '1' : '0'; $('#cpv-lh').value = opt.lh ? '1' : '0';
  // 글자 크기: 딱 5칸(10-21 사용자) — 둥근 칸 안 흰 둥근 칸(.cpv-thumb)이 고른 칸으로 미끄러짐. 끌면 손을 따라오다 놓으면 가장 가까운 칸에 딱, ←→ 키도
  let zi = zi0, sizeT = 0;
  const zoomOf = () => CGA_PRINT_ZOOM[zi], steps = $('#cpv-steps'), thumb = steps.querySelector('.cpv-thumb'), last = CGA_PRINT_ZOOM.length - 1;
  const paintSteps = () => {
    steps.style.setProperty('--i', String(zi));
    steps.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('on', i === zi); b.setAttribute('aria-checked', String(i === zi)); b.tabIndex = i === zi ? 0 : -1; });
  };
  const setZ = (i, wait) => { i = Math.min(last, Math.max(0, i)); if (i === zi) return; zi = i; paintSteps(); clearTimeout(sizeT); sizeT = setTimeout(() => rebuild(), wait ? 220 : 0); };
  const rebuild = () => { opt = { gap: $('#cpv-gap').value === '1', lh: $('#cpv-lh').value === '1', zoom: zoomOf() }; html = _cgaPrintHtml(d, opt); frame.srcdoc = html; fit(); };   // tightEnd 는 다시 잼
  paintSteps();
  steps.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const r = steps.getBoundingClientRect(), pad = 4, w = (r.width - 2 * pad) / (last + 1);
    const at = (x) => Math.floor((x - r.left - pad) / w);
    let moved = false;
    const move = (ev) => {   // 흰 칸이 손을 따라옴(양끝 안에서), 글자색은 가장 가까운 칸
      if (!moved && Math.abs(ev.clientX - e.clientX) < 4) return;
      moved = true; thumb.classList.add('drag');
      const x = Math.min(r.width - pad - w, Math.max(pad, ev.clientX - r.left - w / 2));
      thumb.style.left = x + 'px'; setZ(Math.round((x - pad) / w), true);
    };
    const up = (ev) => {
      steps.removeEventListener('pointermove', move); steps.removeEventListener('pointerup', up); steps.removeEventListener('pointercancel', up);
      thumb.classList.remove('drag'); thumb.style.left = '';   // 놓으면 그 칸 자리로 딱
      if (!moved && ev.type === 'pointerup') setZ(at(ev.clientX));
      steps.querySelector('button.on')?.focus();
    };
    try { steps.setPointerCapture(e.pointerId); } catch (x) {}
    steps.addEventListener('pointermove', move); steps.addEventListener('pointerup', up); steps.addEventListener('pointercancel', up);
  });
  steps.addEventListener('keydown', (e) => {
    const d = (e.key === 'ArrowRight' || e.key === 'ArrowUp') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown') ? -1 : 0; if (!d) return;
    e.preventDefault(); setZ(zi + d); steps.querySelector('button.on')?.focus();
  });
  const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); removeEventListener('resize', scale); };   // 보내는 중에도 닫힘 — 인쇄는 계속(ndPrintSend)
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  $('.cpv-cancel').onclick = close; el.addEventListener('click', (e) => { if (e.target === el) close(); });
  // A4 장마다 끊어서 보여 줌(10-21 사용자): 인쇄 영역(A4 − 여백 위아래 10mm·양옆 15mm) 크기의 칸에 같은 내용을 '세로로 장 높이만큼씩 다단'으로 흘려서
  // (브라우저가 인쇄할 때 장을 나누는 것과 같은 방식 — 글 줄은 안 잘리고 다음 장으로) k번째 단을 k번째 종이에 보여 줌. 몇 장인지 = 단 개수. 창 폭에 맞춰 통째로 줄임
  let gen = 0, sheets = [];
  const dims = () => { const land = $('#cpv-orient').value === 'l', mm = 96 / 25.4, W = (land ? 297 : 210) * mm, H = (land ? 210 : 297) * mm; return { mm, W, H, cw: W - 30 * mm, chH: H - 20 * mm, G: 48 }; };
  const scale = () => {
    const host = $('#cpv-sheets'), wrap = $('#cpv-wrap'), { W } = dims(), k = Math.min(1, (wrap.clientWidth - 48) / W);
    host.style.transform = `scale(${k})`; host.style.marginBottom = (-(1 - k) * host.offsetHeight) + 'px';
  };
  const mono = () => sheets.forEach((x) => x.f.classList.toggle('mono', $('#cpv-color').value === 'm'));
  const fit = () => {
    const my = ++gen, { mm, W, H, cw, chH, G } = dims(), host = $('#cpv-sheets');
    const multi = html.replace('</head>', `<style>html{overflow:hidden;height:${chH}px}body{height:${chH}px;column-width:${cw}px;column-gap:${G}px;column-fill:auto}</style></head>`);
    host.innerHTML = ''; sheets = [];
    const count = () => {
      if (my !== gen || !sheets[0]) return;
      let n = 1; try { const se = sheets[0].f.contentDocument.scrollingElement; n = Math.max(1, Math.round((se.scrollWidth + G) / (cw + G))); } catch (e) { /* 못 셈 */ }
      while (sheets.length < n) add(sheets.length);
      while (sheets.length > n) { const x = sheets.pop(); x.s.remove(); x.lab.remove(); }
      sheets.forEach((x, i) => { x.lab.textContent = `${i + 1} / ${n}`; });
      lastN = n; pagesLabel(); scale();
      if (n > 1 && !opt.tightEnd && _cgaLastCol(sheets[0].f.contentDocument, cw + G) < n - 1) { opt.tightEnd = true; html = _cgaPrintHtml(d, opt); frame.srcdoc = html; fit(); }
    };
    const add = (k) => {
      const sh = document.createElement('div'); sh.className = 'cpv-sheet'; sh.style.width = W + 'px'; sh.style.height = H + 'px';
      const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin'); f.title = `인쇄 미리보기 ${k + 1}장`;
      Object.assign(f.style, { width: cw + 'px', height: chH + 'px', margin: `${10 * mm}px ${15 * mm}px` });
      const lab = document.createElement('div'); lab.className = 'cpv-pno';
      sh.appendChild(f); host.appendChild(sh); host.appendChild(lab);
      const x = { s: sh, f, lab }; sheets.push(x);
      f.addEventListener('load', () => {
        const go = () => { try { f.contentDocument.scrollingElement.scrollLeft = k * (cw + G); } catch (e) {} };
        go(); if (k === 0) count();
        try { [...f.contentDocument.images].forEach((i) => { if (!i.complete) i.addEventListener('load', () => { go(); if (k === 0) count(); }); }); } catch (e) {}
      });
      f.srcdoc = multi; mono();
      return x;
    };
    add(0); scale();
  };
  frame.srcdoc = html;   // 앱이 아닐 때 [인쇄] = 이 숨은 칸의 인쇄
  fit();
  $('#cpv-orient').onchange = fit; $('#cpv-color').onchange = mono; addEventListener('resize', scale);
  [['#cpv-orient-seg', '#cpv-orient'], ['#cpv-duplex-seg', '#cpv-duplex'], ['#cpv-color-seg', '#cpv-color'], ['#cpv-gap-seg', '#cpv-gap'], ['#cpv-lh-seg', '#cpv-lh']].forEach(([sg, se]) => {
    const seg = $(sg), selEl = $(se), paint = () => seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === selEl.value)));
    seg.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; selEl.value = b.dataset.v; paint(); if (se === '#cpv-orient') fit(); else if (se === '#cpv-color') mono(); else if (se === '#cpv-duplex') pagesLabel(); else rebuild(); });
    paint();
  });
  // 프린터 목록(앱 1.2.7~). 없으면 [인쇄] = 이 창의 인쇄(운영체제 창)
  const sel = $('#cpv-dev'), canApp = !!(window.ndApp && window.ndApp.printers && window.ndApp.printHtml);
  if (canApp) {
    const ps = await window.ndApp.printers().catch(() => []) || [];
    sel.innerHTML = ps.length ? ps.map((p) => `<option value="${_cgaEsc(p.name)}">${_cgaEsc(p.displayName)}${p.isDefault ? ' (기본)' : ''}</option>`).join('') : '<option value="">기본 프린터</option>';
    const want = pref.device && ps.some((p) => p.name === pref.device) ? pref.device : ((ps.find((p) => p.isDefault) || ps[0] || {}).name || '');
    sel.value = want;
  } else sel.innerHTML = '<option value="">이 PC 기본 프린터</option>';
  $('.cpv-go').focus();
  $('.cpv-go').onclick = async () => {
    const o = { deviceName: sel.value, copies: Math.min(Math.max(Number($('#cpv-copies').value) || 1, 1), 50), landscape: $('#cpv-orient').value === 'l', color: $('#cpv-color').value !== 'm', duplex: $('#cpv-duplex').value === '1' && !$('#cpv-duplex-f').hidden };
    try { localStorage.setItem('nd_cga_print', JSON.stringify({ device: o.deviceName, copies: o.copies, landscape: o.landscape, color: o.color, duplex: o.duplex, gap: opt.gap, lh: opt.lh, size: CGA_PRINT_ZOOM.indexOf(opt.zoom) })); } catch (e) {}
    if (!canApp) { try { frame.contentWindow.print(); } catch (e) { toast('인쇄하지 못했어요.', 'error'); } return; }
    $('#cpv-st').textContent = '';
    const r = await ndPrintSend(el, () => window.ndApp.printHtml(Object.assign({ html }, o)));
    if (r && r.ok) { if (el.isConnected) { close(); toast('인쇄를 보냈어요.', 'success'); } }   // 먼저 닫았으면 조용히(사용자 '알림 안 보내도 됨')
    else if (!el.isConnected) toast('인쇄하지 못했어요' + (r && r.error ? ': ' + r.error : '.'), 'error');   // 닫은 뒤 실패만 알림
    else $('#cpv-st').textContent = (r && r.error) || '인쇄하지 못했어요.';
  };
}
