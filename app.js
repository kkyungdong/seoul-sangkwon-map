/* 서울 상권 변화 지도 – 나란히 보기 */
(() => {
'use strict';

// ---------- 설정 ----------
const METRICS = {
  sales:     { name: '추정매출(분기)',   fmt: 'won', biz: true },
  txn:       { name: '매출 건수(분기)',  fmt: 'cnt', biz: true },
  stores:    { name: '점포수',          fmt: 'cnt', biz: true },
  open:      { name: '개업 점포수',      fmt: 'cnt', biz: true },
  close:     { name: '폐업 점포수',      fmt: 'cnt', biz: true },
  franchise: { name: '프랜차이즈 점포수', fmt: 'cnt', biz: true },
  flow:      { name: '유동인구(분기)',   fmt: 'cnt', biz: false },
  work:      { name: '직장인구',        fmt: 'cnt', biz: false },
  change:    { name: '상권변화지표',     fmt: 'cat', biz: false, cat: true },
  opmon:     { name: '평균 운영 영업개월', fmt: 'mon', biz: false, avg: true },
  clmon:     { name: '평균 폐업 영업개월', fmt: 'mon', biz: false, avg: true },
  xy:        { name: '◆ 유형 분류 (2021→2025)', fmt: 'cat', biz: true, cat: true, xy: true },
  custom:    { name: '새 지표', fmt: 'num', biz: true, custom: true },
};
const FVARS = ['sales', 'txn', 'stores', 'open', 'close', 'franchise', 'flow', 'work', 'opmon', 'clmon'];
const TYPES = ['골목상권', '발달상권', '전통시장', '관광특구'];
const SEQ = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];
const DIV = ['#184f95', '#3987e5', '#9ec5f4', '#f0efec', '#f4b3ad', '#e5625f', '#b52b2b'];
const DIV_BREAKS = [-0.3, -0.15, -0.05, 0.05, 0.15, 0.3];
const NODATA = '#e1e0d9';
const C1 = '#2a78d6', C2 = '#eb6834', MUTED = '#898781';
// 상권변화지표: 첫 글자 = 운영 중 점포의 평균 영업개월, 둘째 글자 = 폐업 점포의 평균 영업개월 (서울 평균보다 H 길다 / L 짧다)
const CHANGE = {
  LH: ['상권확장', '#1baf7a', '운영 짧음 · 폐업 김: 새 점포가 들어와 자리 잡는 중'],
  LL: ['다이나믹', '#2a78d6', '운영·폐업 모두 짧음: 창업과 폐업이 활발'],
  HL: ['상권축소', '#eb6834', '운영 김 · 폐업 짧음: 오래된 점포만 남고 새 점포는 빨리 문 닫음'],
  HH: ['정체', '#a8a69f', '운영·폐업 모두 김: 변화가 적음'],
};
const UNCHANGED = '#ecebe6';
const MODES = { a: 'A 분기 값', b: 'B 분기 값', chg: 'A→B 증감률' };
function modeLabels() {
  const cat = METRICS[S.metric].cat;
  for (const side of ['L', 'R']) {
    const s = $('mode' + side); if (!s) continue;
    s.options[2].text = cat ? 'A→B 바뀐 상권' : MODES.chg;
  }
}

// ---------- 상태 ----------
const P = new URLSearchParams(location.search);
const S = {
  metric: METRICS[P.get('m')] ? P.get('m') : 'sales',
  biz: P.get('biz') || '',
  a: +P.get('a') || 20214,
  b: +P.get('b') || 20254,
  modeL: MODES[P.get('l')] ? P.get('l') : 'chg',
  modeR: MODES[P.get('r')] ? P.get('r') : 'b',
  types: (() => { const t = (P.get('t') || '골목상권').split(',').filter(x => TYPES.includes(x)); return t.length ? t : ['골목상권']; })(),
  bounds: P.get('g') !== '0',
  view: P.get('v') === 'two' ? 'two' : 'one',
  formula: P.get('f') || '', flabel: P.get('fl') || '',
  xy: { x: P.get('xx') || 'stores', y: P.get('xy') || 'sales', band: +(P.get('xb') || 0) },
  hide: { L: new Set(), R: new Set() },   // 범례에서 끈 구간
  sel: P.get('s') || null,
};
let ALL, AREAS, DONG, GU, BIZLIST, Q, QI, byId = {}, bizCache = {};
const $ = id => document.getElementById(id);

// ---------- 포맷 ----------
const nf = new Intl.NumberFormat('ko-KR');
function fmtWon(v) {
  if (v == null) return '–';
  const a = Math.abs(v);
  if (a >= 1e12) return (v / 1e12).toFixed(2) + '조원';
  if (a >= 1e8) return (v / 1e8).toFixed(a >= 1e10 ? 0 : 1) + '억원';
  if (a >= 1e4) return nf.format(Math.round(v / 1e4)) + '만원';
  return nf.format(v) + '원';
}
function fmtShortWon(v) {
  const a = Math.abs(v);
  if (a >= 1e12) return (v / 1e12).toFixed(1) + '조';
  if (a >= 1e8) return Math.round(v / 1e8) + '억';
  if (a >= 1e4) return Math.round(v / 1e4) + '만';
  return String(Math.round(v));
}
function fmtShortCnt(v) {
  const a = Math.abs(v);
  if (a >= 1e8) return (v / 1e8).toFixed(1) + '억';
  if (a >= 1e4) return (v / 1e4).toFixed(a >= 1e5 ? 0 : 1) + '만';
  return nf.format(Math.round(v));
}
const fmtVal = (v, f) => v == null ? '–' : f === 'num' ? fmtNum(v) : f === 'won' ? fmtWon(v) : f === 'mon' ? `${(+v).toFixed(Number.isInteger(+v) ? 0 : 1)}개월`
  : f === 'cat' ? (CHANGE[v] ? `${CHANGE[v][0]}(${v})` : v) : nf.format(v);
const fmtNum = v => { const a = Math.abs(v); return a >= 1e4 ? fmtShortCnt(v) : a >= 100 ? nf.format(Math.round(v)) : a >= 1 ? v.toFixed(1) : v.toFixed(3); };
const fmtShort = (v, f) => f === 'won' ? fmtShortWon(v) : f === 'mon' ? String(Math.round(v)) : f === 'num' ? fmtNum(v) : fmtShortCnt(v);
const fmtPct = r => r == null || !isFinite(r) ? '–' : (r > 0 ? '+' : '') + (r * 100).toFixed(1) + '%';
const qLabel = q => `${String(q).slice(0, 4)}년 ${String(q).slice(4)}분기`;
const qShort = q => `${String(q).slice(2, 4)}.${String(q).slice(4)}Q`;
const cls = r => r == null || !isFinite(r) ? 'flat' : r > 0.005 ? 'up' : r < -0.005 ? 'down' : 'flat';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- 데이터 ----------
// 자료는 <script>로 불러옴: 파일을 더블클릭해서 열어도(file://) 동작
function loadData(key) {
  window.SDATA = window.SDATA || {};
  if (window.SDATA[key]) return Promise.resolve(window.SDATA[key]);
  return new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = `data/${key}.js`;
    sc.onload = () => res(window.SDATA[key]); sc.onerror = () => rej(new Error(`data/${key}.js`));
    document.head.appendChild(sc);
  });
}
async function bizData(code) {
  if (!code) return null;
  if (!bizCache[code]) bizCache[code] = await loadData(`biz/${code}`);
  return bizCache[code];
}
function seriesTable(metric) {
  if (metric === 'change') return ALL.change;
  if (metric === 'custom') return ALL.metrics.custom || {};
  if (S.biz && METRICS[metric].biz) return bizCache[S.biz]?.[metric] || {};
  return ALL.metrics[metric] || {};
}
const inType = (id, types = S.types) => types.includes(byId[id]?.properties.t);
const typeLabel = (types = S.types) => types.length === TYPES.length ? '전체 상권' : types.join('·');
// 합계(평균 지표는 상권 평균)
function seoulTotal(metric, types = S.types) {
  const t = seriesTable(metric), out = Q.map(() => 0), n = Q.map(() => 0);
  for (const id in t) if (inType(id, types)) t[id].forEach((v, i) => { if (v != null) { out[i] += v; n[i]++; } });
  return METRICS[metric].avg ? out.map((v, i) => n[i] ? v / n[i] : null) : out;
}
const aggWord = m => METRICS[m].avg ? '평균' : '합계';
function valueAt(metric, id, q) { const s = seriesTable(metric)[id]; return s ? s[QI[q]] : null; }
function changeRate(a, b) { return a == null || b == null || a === 0 ? null : (b - a) / a; }

// ---------- 새 지표 (식) ----------
// 이름: sales, stores ... = 그 분기 값 / A(x) = 비교 시작(A) 분기 값 / D(x) = 그 분기 − A 분기 / R(x) = 증감률
function compileFormula(src) {
  const toks = String(src || '').match(/[A-Za-z_]+|\d+(?:\.\d+)?|[+\-*/()]|\S/g) || [];
  const out = []; const used = new Set();
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (/^[ADR]$/.test(t) && toks[i + 1] === '(' && FVARS.includes(toks[i + 2]) && toks[i + 3] === ')') {
      const v = toks[i + 2]; used.add(v);
      out.push(t === 'A' ? `a.${v}` : t === 'D' ? `(b.${v}-a.${v})` : `((b.${v}-a.${v})/a.${v})`); i += 3; continue;
    }
    if (/^[A-Za-z_]+$/.test(t)) { if (!FVARS.includes(t)) throw new Error(`쓸 수 없는 이름: ${t}`); used.add(t); out.push(`b.${t}`); continue; }
    if (!/^(\d+(\.\d+)?|[+\-*/()])$/.test(t)) throw new Error(`쓸 수 없는 기호: ${t}`);
    out.push(t);
  }
  if (!used.size) throw new Error('식에 지표 이름이 없습니다.');
  const fn = new Function('a', 'b', `return (${out.join(' ')});`);
  fn(Object.fromEntries(FVARS.map(v => [v, 1])), Object.fromEntries(FVARS.map(v => [v, 2])));   // 문법 확인
  return { fn, vars: [...used] };
}
function buildCustom() {
  if (!S.formula) { ALL.metrics.custom = {}; return; }
  const { fn, vars } = compileFormula(S.formula), ai = QI[S.a], out = {};
  const tabs = Object.fromEntries(vars.map(v => [v, seriesTable(v)]));
  for (const f of AREAS.features) {
    const id = f.properties.id, arr = new Array(Q.length).fill(null);
    for (let i = 0; i < Q.length; i++) {
      const a = {}, b = {}; let ok = true;
      for (const v of vars) { const sr = tabs[v][id]; a[v] = sr ? sr[ai] : null; b[v] = sr ? sr[i] : null; if (a[v] == null || b[v] == null) ok = false; }
      if (!ok) continue;
      const r = fn(a, b); if (Number.isFinite(r)) arr[i] = r;
    }
    out[id] = arr;
  }
  ALL.metrics.custom = out;
  METRICS.custom.name = S.flabel || S.formula;
  const o = $('metric')?.querySelector('option[value=custom]'); if (o) o.text = '★ ' + METRICS.custom.name;
}
function setCustomMetric(formula, label) {
  compileFormula(formula);       // 틀리면 여기서 오류
  S.formula = formula; S.flabel = label || formula; S.metric = 'custom';
  $('metric').value = 'custom'; $('fx').value = formula; $('fxl').value = S.flabel;
  if (S.modeL === 'chg') { S.modeL = 'b'; $('modeL').value = 'b'; }
  resetHide(); recolor(); renderPanel(); writeURL();
}

// ---------- XY 유형 분류 (2021→2025) ----------
const XY_VARS = ['stores', 'sales', 'txn', 'flow', 'work', 'open', 'close', 'franchise', 'opmon', 'clmon'];
const XY_STOCK = new Set(['stores', 'franchise', 'work', 'opmon', 'clmon']);
const XY_Y0 = 2021, XY_Y1 = 2025;
function annualVal(v, id, y) {   // 재고 지표는 그 해 4분기 값, 흐름 지표는 4개 분기 합계
  const s = seriesTable(v)[id]; if (!s) return null;
  const idx = Q.map((q, i) => Math.floor(q / 10) === y ? i : -1).filter(i => i >= 0);
  if (XY_STOCK.has(v)) { for (let k = idx.length - 1; k >= 0; k--) if (s[idx[k]] != null) return s[idx[k]]; return null; }
  const vals = idx.map(i => s[i]); return vals.some(x => x == null) ? null : vals.reduce((a, b) => a + b, 0);
}
const XY_COLORS = { uu: '#2a78d6', ud: '#eb6834', du: '#1baf7a', dd: '#e34948', flat: '#a8a69f' };
function xyNames() {
  const X = METRICS[S.xy.x].name.replace(/\(분기\)/, ''), Y = METRICS[S.xy.y].name.replace(/\(분기\)/, '');
  const known = S.xy.x === 'stores' && S.xy.y === 'sales'
    ? { uu: '성장', ud: '과포화', du: '집약', dd: '쇠퇴' }
    : S.xy.x === 'flow' && S.xy.y === 'sales' ? { uu: '동반 증가', ud: '소비 이탈', du: '구매력 집중', dd: '동반 감소' } : null;
  const gen = { uu: `${X}↑ ${Y}↑`, ud: `${X}↑ ${Y}↓`, du: `${X}↓ ${Y}↑`, dd: `${X}↓ ${Y}↓` };
  const out = {};
  for (const k of ['uu', 'ud', 'du', 'dd']) out[k] = known ? `${known[k]} (${gen[k]})` : gen[k];
  out.flat = `보합 (±${Math.round(S.xy.band * 100)}% 안)`;
  return out;
}
let xyCache = { key: '', data: {} };
function computeXY() {
  const key = [S.xy.x, S.xy.y, S.xy.band, S.biz].join('|');
  if (xyCache.key === key) return xyCache.data;
  const out = {}, b = S.xy.band;
  for (const f of AREAS.features) {
    const id = f.properties.id;
    const x0 = annualVal(S.xy.x, id, XY_Y0), x1 = annualVal(S.xy.x, id, XY_Y1), y0 = annualVal(S.xy.y, id, XY_Y0), y1 = annualVal(S.xy.y, id, XY_Y1);
    if (!x0 || !y0 || x1 == null || y1 == null) continue;
    const rx = (x1 - x0) / x0, ry = (y1 - y0) / y0;
    const dx = rx > b ? 'u' : rx < -b ? 'd' : '', dy = ry > b ? 'u' : ry < -b ? 'd' : '';
    out[id] = { rx, ry, x0, x1, y0, y1, k: dx && dy ? dx + dy : 'flat' };
  }
  xyCache = { key, data: out };
  return out;
}

// ---------- 색 ----------
let seqBreaks = [];
function computeBreaks() {
  const t = seriesTable(S.metric), vals = [];
  if (METRICS[S.metric].cat) { seqBreaks = []; return; }
  const custom = METRICS[S.metric].custom;
  for (const id in t) if (inType(id)) for (const v of t[id]) if (v != null && (custom ? Number.isFinite(v) : v > 0)) vals.push(v);
  vals.sort((x, y) => x - y);
  const n = SEQ.length; seqBreaks = [];
  for (let i = 1; i < n; i++) seqBreaks.push(vals.length ? vals[Math.floor(vals.length * i / n)] : 0);
}
// 색과 구간 이름(k)을 함께: 범례에서 구간을 켜고 끄는 데 씀
function seqClass(v) {
  if (v == null || !Number.isFinite(v)) return [NODATA, 'nd'];
  let i = 0; while (i < seqBreaks.length && v >= seqBreaks[i]) i++;
  return [SEQ[i], 's' + i];
}
function divClass(r) {
  if (r == null || !isFinite(r)) return [NODATA, 'nd'];
  let i = 0; while (i < DIV_BREAKS.length && r >= DIV_BREAKS[i]) i++;
  return [DIV[i], 'd' + i];
}
function featureClass(mode, id) {
  if (METRICS[S.metric].xy) { const d = computeXY()[id]; return d ? [XY_COLORS[d.k], d.k] : [NODATA, 'nd']; }
  const a = valueAt(S.metric, id, S.a), b = valueAt(S.metric, id, S.b);
  if (METRICS[S.metric].cat) {
    const c = k => CHANGE[k] ? [CHANGE[k][1], k] : [NODATA, 'nd'];
    if (mode === 'a') return c(a);
    if (mode === 'b') return c(b);
    return a && b ? (a !== b ? c(b) : [UNCHANGED, 'same']) : [NODATA, 'nd'];
  }
  if (mode === 'a') return seqClass(a);
  if (mode === 'b') return seqClass(b);
  return divClass(changeRate(a, b));
}
const featureColor = (mode, id) => featureClass(mode, id)[0];

// ---------- 지도 ----------
// 배경지도: OpenFreeMap Positron (무료, API 키 없음). 인터넷이 안 되면 경계만 있는 바탕으로 대신함
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const OFFLINE = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe6ec' } }] };
let offline = false;
const maps = {};
function makeMap(side) {
  const m = new maplibregl.Map({
    container: 'map' + side, style: STYLE_URL || OFFLINE, localIdeographFontFamily: "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif", bounds: [[126.80, 37.43], [127.18, 37.70]], fitBoundsOptions: { padding: 10 }, minZoom: 9, maxZoom: 17,
    attributionControl: { compact: true, customAttribution: '서울시 상권분석서비스 · <a href="https://openfreemap.org">OpenFreeMap</a>' },
    dragRotate: false, pitchWithRotate: false,
  });
  m.touchZoomRotate.disableRotation();
  m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  maps[side] = m;
  return new Promise(res => {
    let done = false;
    const ok = () => { if (!done) { done = true; res(m); } };
    m.once('style.load', ok);
    setTimeout(() => { if (!done) { offline = true; m.setStyle(OFFLINE); m.once('style.load', ok); } }, 15000);
  });
}
function polyData(mode) {
  for (const f of AREAS.features) { const [c, k] = featureClass(mode, f.properties.id); f.properties.c = c; f.properties.k = k; }
  return AREAS;
}
function pointData(mode) {
  return { type: 'FeatureCollection', features: AREAS.features.map(f => ({
    type: 'Feature', properties: { id: f.properties.id, t: f.properties.t, c: f.properties.c, k: f.properties.k },
    geometry: { type: 'Point', coordinates: [f.properties.cx, f.properties.cy] } })) };
}
function addLayers(m, mode) {
  const st = m.getStyle().layers;
  // 동·구 이름은 직접 표시하므로 배경지도의 지명 글자는 숨김
  for (const l of st) if (l.type === 'symbol' && /place/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', 'none');
  const before = st.find(l => l.type === 'symbol')?.id;
  m.addSource('areas', { type: 'geojson', data: structuredClone(polyData(mode)), promoteId: 'id' });
  m.addSource('pts', { type: 'geojson', data: pointData(mode), promoteId: 'id' });
  m.addLayer({ id: 'fill', type: 'fill', source: 'areas',
    paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.88 } }, before);
  m.addLayer({ id: 'edge', type: 'line', source: 'areas',
    paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.3, 15, 1.2] } }, before);
  m.addLayer({ id: 'pts', type: 'circle', source: 'pts', maxzoom: 13.5,
    paint: {
      'circle-color': ['get', 'c'],
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 1.6, 11, 2.6, 13, 4.5],
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 0.6,
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 12.3, 1, 13.4, 0],
      'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 12.3, 1, 13.4, 0] } }, before);
  m.addSource('dong', { type: 'geojson', data: DONG });
  m.addSource('gu', { type: 'geojson', data: GU });
  m.addLayer({ id: 'dong-hit', type: 'fill', source: 'dong',
    paint: { 'fill-color': '#f6f5f1', 'fill-opacity': offline ? 1 : 0 } }, 'fill');
  m.addLayer({ id: 'dong-line', type: 'line', source: 'dong', minzoom: 11,
    paint: { 'line-color': '#52514e', 'line-opacity': 0.55, 'line-dasharray': [3, 2],
      'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.4, 15, 1] } });
  m.addLayer({ id: 'gu-line', type: 'line', source: 'gu',
    paint: { 'line-color': '#3a3936', 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 14, 2] } });
  m.addLayer({ id: 'hover', type: 'line', source: 'areas',
    paint: { 'line-color': '#0b0b0b', 'line-width': ['case', ['boolean', ['feature-state', 'hover'], false], 1.5, 0] } });
  m.addLayer({ id: 'sel', type: 'line', source: 'areas', filter: ['==', ['get', 'id'], ''],
    paint: { 'line-color': '#0b0b0b', 'line-width': 2.5 } });
  m.addLayer({ id: 'selpt', type: 'circle', source: 'pts', filter: ['==', ['get', 'id'], ''], maxzoom: 13.5,
    paint: { 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#0b0b0b', 'circle-stroke-width': 2 } });
}
function applyTypeFilter() {
  for (const [side, m] of Object.entries(maps)) {
    const f = ['all', ['in', ['get', 't'], ['literal', S.types]], ['!', ['in', ['get', 'k'], ['literal', [...S.hide[side]]]]]];
    for (const l of ['fill', 'edge', 'pts', 'hover']) m.setFilter(l, f);
  }
}
function resetHide(side) { for (const s of side ? [side] : ['L', 'R']) S.hide[s].clear(); }
function toggleClass(side, k, allKeys) {
  const h = S.hide[side];
  if (h.size === 0) allKeys.forEach(x => { if (x !== k) h.add(x); });   // 처음 누르면 그 구간만 남김
  else if (h.has(k)) h.delete(k); else h.add(k);
  if (allKeys.every(x => h.has(x))) h.clear();                           // 다 끄면 다시 전부 보이기
  applyTypeFilter(); renderLegend(side, S['mode' + side]);
}
// ---------- 대화 결과 표시 (번호 + 굵은 테두리) ----------
let resultMarkers = [];
function showResults(ids, title) {
  clearResults(false);
  ids = ids.filter(id => byId[id]);
  const fc = { type: 'FeatureCollection', features: ids.map((id, i) => ({ ...byId[id], properties: { ...byId[id].properties, rank: i + 1 } })) };
  for (const [side, m] of Object.entries(maps)) {
    if (m.getSource('res')) m.getSource('res').setData(fc);
    else {
      m.addSource('res', { type: 'geojson', data: fc });
      m.addLayer({ id: 'res-halo', type: 'line', source: 'res', paint: { 'line-color': '#ffffff', 'line-width': 6 } });
      m.addLayer({ id: 'res-line', type: 'line', source: 'res', paint: { 'line-color': '#e34948', 'line-width': 3 } });
    }
    ids.forEach((id, i) => {
      const el = document.createElement('div'); el.className = 'resmk'; el.textContent = i + 1;
      el.title = byId[id].properties.n;
      el.onclick = (e) => { e.stopPropagation(); select(id, true); };
      resultMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([byId[id].properties.cx, byId[id].properties.cy]).addTo(m));
    });
  }
  if (ids.length) {
    let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    for (const id of ids) { const c = byId[id].geometry.coordinates.flat(Infinity);
      for (let i = 0; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); } }
    maps.L.fitBounds([[x0, y0], [x1, y1]], { padding: 90, maxZoom: 14.5, duration: 700 });
  }
  const bar = $('resbar');
  if (bar) { bar.hidden = !ids.length; $('resbarT').textContent = title || `결과 ${ids.length}곳`; }
}
function clearResults(hideBar = true) {
  resultMarkers.forEach(m => m.remove()); resultMarkers = [];
  for (const m of Object.values(maps)) if (m.getSource('res')) m.getSource('res').setData({ type: 'FeatureCollection', features: [] });
  if (hideBar && $('resbar')) $('resbar').hidden = true;
}

function applyBounds() {
  for (const m of Object.values(maps)) for (const l of ['dong-line', 'gu-line'])
    m.setLayoutProperty(l, 'visibility', S.bounds ? 'visible' : 'none');
  for (const side in labelSets) updateLabels(side);
}
// 자치구·행정동 이름 (HTML 표식: 별도 글꼴 서버 없이 한글 표시)
const labelSets = {};
function setupLabels(side) {
  const m = maps[side];
  const mk = (f, cls, text) => {
    const el = document.createElement('div'); el.className = 'alabel ' + cls; el.textContent = text;
    return { m: new maplibregl.Marker({ element: el }).setLngLat([f.properties.cx, f.properties.cy]), on: false,
      x: f.properties.cx, y: f.properties.cy };
  };
  labelSets[side] = { gu: GU.features.map(f => mk(f, 'gu', f.properties.gu)),
    dong: DONG.features.map(f => mk(f, 'dong', f.properties.n)) };
  m.on('moveend', () => updateLabels(side));
  updateLabels(side);
}
function updateLabels(side) {
  const m = maps[side], z = m.getZoom(), b = m.getBounds(), L = labelSets[side];
  const show = (o, v) => { if (v && !o.on) { o.m.addTo(m); o.on = true; } else if (!v && o.on) { o.m.remove(); o.on = false; } };
  for (const o of L.gu) show(o, S.bounds && z < 13.2);
  for (const o of L.dong) show(o, S.bounds && z >= 13.2 && b.contains([o.x, o.y]));
}
function applySel() {
  for (const m of Object.values(maps)) {
    m.setFilter('sel', ['==', ['get', 'id'], S.sel || '']);
    m.setFilter('selpt', ['==', ['get', 'id'], S.sel || '']);
  }
}
function recolor() {
  document.body.classList.toggle('xymode', !!METRICS[S.metric].xy);
  if (S.formula) { try { buildCustom(); } catch (e) { S.formula = ''; } }
  computeBreaks();
  for (const side of ['L', 'R']) {
    const mode = S['mode' + side], m = maps[side];
    m.getSource('areas').setData(structuredClone(polyData(mode)));
    m.getSource('pts').setData(pointData(mode));
    renderLegend(side, mode);
  }
}

// 동기화
function syncMaps(a, b) {
  let busy = false;
  const link = (from, to) => from.on('move', () => {
    if (busy) return; busy = true;
    to.jumpTo({ center: from.getCenter(), zoom: from.getZoom() });
    busy = false;
  });
  link(a, b); link(b, a);
}
// 커서 빨간 점 + 툴팁
function cursorAndHover(side, other) {
  const m = maps[side], o = maps[other];
  const dotEl = document.createElement('div');
  dotEl.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#e34948;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.25)';
  const dot = new maplibregl.Marker({ element: dotEl });
  let hovered = null;
  const tip = $('tip' + side);
  m.on('mousemove', e => {
    dot.setLngLat(e.lngLat).addTo(o);
    const fs = m.queryRenderedFeatures(e.point, { layers: ['fill', 'pts'] });
    const id = fs.length ? fs[0].properties.id : null;
    if (hovered !== id) {
      if (hovered) m.setFeatureState({ source: 'areas', id: hovered }, { hover: false });
      hovered = id;
      if (id) m.setFeatureState({ source: 'areas', id }, { hover: true });
    }
    m.getCanvas().style.cursor = id ? 'pointer' : '';
    const place = () => {
      const W = m.getContainer().clientWidth;
      const x = e.point.x + 14 + tip.offsetWidth > W ? e.point.x - tip.offsetWidth - 14 : e.point.x + 14;
      tip.style.left = x + 'px'; tip.style.top = (e.point.y + 14) + 'px';
    };
    if (!id) {
      const dn = m.queryRenderedFeatures(e.point, { layers: ['dong-hit'] })[0];
      if (!dn) { tip.style.display = 'none'; return; }
      tip.innerHTML = `<span class="m">${esc(dn.properties.gu)} ${esc(dn.properties.n)}</span>`;
      tip.style.display = 'block'; place(); return;
    }
    const p = byId[id].properties, f = METRICS[S.metric].fmt;
    if (METRICS[S.metric].xy) {
      const d = computeXY()[id];
      tip.innerHTML = `<b>${esc(p.n)}</b><span class="m">${esc(p.gu)} · ${esc(p.t)}</span><br>` + (d ?
        `${esc(xyNames()[d.k])}<br>${esc(METRICS[S.xy.x].name)} ${fmtPct(d.rx)} · ${esc(METRICS[S.xy.y].name)} ${fmtPct(d.ry)}` : '자료 없음');
      tip.style.display = 'block'; place(); return;
    }
    const a = valueAt(S.metric, id, S.a), b = valueAt(S.metric, id, S.b), r = changeRate(a, b);
    tip.innerHTML = `<b>${esc(p.n)}</b><span class="m">${esc(p.gu)} · ${esc(p.t)}</span><br>` +
      `${qShort(S.a)} ${fmtVal(a, f)} → ${qShort(S.b)} ${fmtVal(b, f)}` + (f === 'cat' ? '' : ` <span class="${cls(r)}">${fmtPct(r)}</span>`);
    tip.style.display = 'block'; place();
  });
  m.getCanvas().addEventListener('mouseleave', () => {
    dot.remove(); tip.style.display = 'none';
    if (hovered) m.setFeatureState({ source: 'areas', id: hovered }, { hover: false });
    hovered = null;
  });
  m.on('click', e => {
    const fs = m.queryRenderedFeatures(e.point, { layers: ['fill', 'pts'] });
    select(fs.length ? fs[0].properties.id : null, false);
  });
}

// ---------- 범례 (칸을 누르면 그 구간만 보기) ----------
function renderLegend(side, mode) {
  const el = $('leg' + side), f = METRICS[S.metric].fmt, h = S.hide[side];
  const bizName = S.biz && METRICS[S.metric].biz ? ` · ${esc(BIZLIST.find(b => b.code === S.biz)?.name || '')}` : '';
  let title, items, row;
  if (METRICS[S.metric].xy) {
    const nm = xyNames();
    title = `${typeLabel()} 유형 분류 · ${XY_Y0}→${XY_Y1}`;
    items = ['uu', 'du', 'ud', 'dd', ...(S.xy.band ? ['flat'] : [])].map(k => ({ k, c: XY_COLORS[k], label: esc(nm[k]) }));
    row = false;
  } else if (METRICS[S.metric].cat) {
    const q = mode === 'a' ? qLabel(S.a) : mode === 'b' ? qLabel(S.b) : `${qShort(S.a)}→${qShort(S.b)} 바뀐 상권`;
    title = `${typeLabel()} 상권변화지표 · ${q}`;
    items = Object.entries(CHANGE).map(([k, [n, c]]) => ({ k, c, label: `<b>${n}</b> ${k}` }));
    if (mode === 'chg') items.push({ k: 'same', c: UNCHANGED, label: `그대로인 상권` });
    row = false;
  } else if (mode === 'chg') {
    title = `${typeLabel()} ${METRICS[S.metric].name} 증감률 (${qShort(S.a)}→${qShort(S.b)})`;
    const lb = ['-30%↓', '-30~-15%', '-15~-5%', '±5%', '+5~15%', '+15~30%', '+30%↑'];
    items = DIV.map((c, i) => ({ k: 'd' + i, c, label: lb[i] })); row = true;
  } else {
    title = `${typeLabel()} ${METRICS[S.metric].name} · ${qLabel(mode === 'a' ? S.a : S.b)}`;
    const br = seqBreaks.map(v => fmtShort(v, f));
    items = SEQ.map((c, i) => ({ k: 's' + i, c, label: i === 0 ? `~${br[0]}` : i === SEQ.length - 1 ? `${br[i - 1]}~` : `${br[i - 1]}~${br[i]}` })); row = true;
  }
  items.push({ k: 'nd', c: NODATA, label: '자료 없음' });
  const allKeys = items.map(x => x.k);
  const btn = x => `<button class="lgi${h.has(x.k) ? ' off' : ''}" data-k="${x.k}" title="${h.size === 0 ? '이 구간만 보기' : h.has(x.k) ? '다시 보이기' : '숨기기'}"><span class="sw" style="background:${x.c}"></span><span class="tx">${x.label}</span></button>`;
  el.innerHTML = `<div class="lt">${esc(title)}${bizName}</div>
    <div class="${row ? 'lgrow' : 'lgcol'}">${items.map(btn).join('')}</div>
    <div class="lgfoot">${h.size ? `<button class="link" data-reset>모두 보기</button> · ` : ''}칸을 누르면 그 구간만 보여요${!row || mode === 'chg' ? '' : ` · 구간: ${esc(typeLabel())} 전 분기 값을 같은 개수로 나눔`}</div>`;
  el.querySelectorAll('.lgi').forEach(b => b.onclick = () => toggleClass(side, b.dataset.k, allKeys));
  el.querySelector('[data-reset]')?.addEventListener('click', () => { resetHide(side); applyTypeFilter(); renderLegend(side, mode); });
}

// ---------- 차트 ----------
function lineChart(title, series, fmt, opt = {}) {
  const W = 348, H = 120, ml = 44, mr = 8, mt = 8, mb = 20;
  const all = series.flatMap(s => s.vals).filter(v => v != null);
  const wrap = document.createElement('div'); wrap.className = 'chart';
  const legend = series.length > 1 ? `<span class="lg">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</span>` : '';
  wrap.innerHTML = `<div class="ct"><span>${esc(title)}</span>${legend}</div>`;
  if (!all.length) { wrap.insertAdjacentHTML('beforeend', '<div class="meta" style="padding:10px 0">자료 없음</div>'); return wrap; }
  let lo = opt.zero === false ? Math.min(...all) : Math.min(0, ...all), hi = Math.max(...all);
  if (hi === lo) hi = lo + 1;
  const pad = (hi - lo) * 0.08; if (opt.zero === false) lo -= pad; hi += pad;
  const ticks = niceTicks(lo, hi, 4); lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
  const x = i => ml + (W - ml - mr) * i / (Q.length - 1);
  const y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (const t of ticks) g += `<line x1="${ml}" x2="${W - mr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)" stroke-width="1"/>` +
    `<text x="${ml - 6}" y="${y(t) + 3.5}" text-anchor="end" font-size="10" fill="${MUTED}">${opt.tick ? opt.tick(t) : fmtShort(t, fmt)}</text>`;
  Q.forEach((q, i) => { if (q % 10 === 1) g += `<text x="${x(i)}" y="${H - 5}" text-anchor="middle" font-size="10" fill="${MUTED}">${String(q).slice(0, 4)}</text>`; });
  for (const q of [S.a, S.b]) g += `<line x1="${x(QI[q])}" x2="${x(QI[q])}" y1="${mt}" y2="${H - mb}" stroke="var(--axis)" stroke-dasharray="2 3"/>`;
  if (opt.ref != null) g += `<line x1="${ml}" x2="${W - mr}" y1="${y(opt.ref)}" y2="${y(opt.ref)}" stroke="var(--axis)"/>`;
  for (const s of series) {
    let d = '', pen = false;
    s.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); pen = true; });
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  g += `<g class="hv" style="display:none"><line class="hl" y1="${mt}" y2="${H - mb}" stroke="var(--ink2)" stroke-width="1"/>` +
    series.map(s => `<circle r="4" fill="${s.color}" stroke="#fff" stroke-width="2"/>`).join('') + `</g>` +
    `<rect x="${ml}" y="0" width="${W - ml - mr}" height="${H}" fill="transparent"/>`;
  wrap.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)} 추이">${g}</svg><div class="ctip"></div>`);
  const svg = wrap.querySelector('svg'), hv = svg.querySelector('.hv'), tip = wrap.querySelector('.ctip');
  svg.addEventListener('mousemove', ev => {
    const r = svg.getBoundingClientRect(), sx = (ev.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(Q.length - 1, Math.round((sx - ml) / (W - ml - mr) * (Q.length - 1))));
    hv.style.display = ''; hv.querySelector('.hl').setAttribute('x1', x(i)); hv.querySelector('.hl').setAttribute('x2', x(i));
    hv.querySelectorAll('circle').forEach((c, k) => {
      const v = series[k].vals[i];
      c.style.display = v == null ? 'none' : ''; if (v != null) { c.setAttribute('cx', x(i)); c.setAttribute('cy', y(v)); }
    });
    tip.innerHTML = `<b>${qLabel(Q[i])}</b><br>` + series.map(s => `${series.length > 1 ? esc(s.name) + ' ' : ''}${opt.val ? opt.val(s.vals[i]) : fmtVal(s.vals[i], fmt)}`).join('<br>');
    tip.style.display = 'block';
    const px = x(i) * r.width / W;
    tip.style.left = Math.min(px + 10, r.width - tip.offsetWidth) + 'px'; tip.style.top = '18px';
  });
  svg.addEventListener('mouseleave', () => { hv.style.display = 'none'; tip.style.display = 'none'; });
  return wrap;
}
function niceTicks(lo, hi, n) {
  const span = hi - lo, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => span / s <= n) || 10 * mag;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

// ---------- 패널 ----------
function renderPanel() {
  const el = $('panelBody'); el.innerHTML = '';
  if (METRICS[S.metric].xy) return renderXY(el);
  if (S.sel && byId[S.sel]) return renderDetail(el, S.sel);
  if (METRICS[S.metric].cat) return renderChangeOverview(el);
  renderRanking(el);
}
function visibleIds() { return AREAS.features.filter(f => inType(f.properties.id)).map(f => f.properties.id); }
function renderCustomRanking(el) {
  const M = METRICS.custom, f = 'num', MIN = 30;
  const rows = [];
  for (const id of visibleIds()) {
    const v = valueAt('custom', id, S.b), st = valueAt('stores', id, S.b);
    if (v != null && (st ?? 0) >= MIN) rows.push({ id, v });
  }
  const hi = rows.slice().sort((x, y) => y.v - x.v).slice(0, 10), lo = rows.slice().sort((x, y) => x.v - y.v).slice(0, 10);
  el.innerHTML = `<h2>${esc(typeLabel())} · ${esc(M.name)}</h2>
    <div class="meta">식: <code>${esc(S.formula)}</code> · ${qLabel(S.b)} 기준${/[ADR]\(/.test(S.formula) ? ` · A(), D(), R()은 ${qLabel(S.a)} 대비` : ''}${S.biz ? ' · 업종 ' + esc(BIZLIST.find(b => b.code === S.biz)?.name || '') : ''}</div>
    <p class="meta">순위는 점포 ${MIN}개 이상 상권 ${nf.format(rows.length)}곳 중에서 매깁니다 (작은 상권은 나눗셈 값이 크게 튀어서). 지도는 모든 상권을 칠합니다.</p>`;
  const list = (title, arr) => {
    const h = document.createElement('h3'); h.textContent = title; el.appendChild(h);
    const ul = document.createElement('ul'); ul.className = 'rank';
    arr.forEach((r, i) => {
      const p = byId[r.id].properties, li = document.createElement('li');
      li.innerHTML = `<span class="no">${i + 1}</span><span class="nm" title="${esc(p.n)}">${esc(p.n)}<small>${esc(p.gu)}</small></span><span class="pc">${fmtVal(r.v, f)}</span>`;
      li.onclick = () => select(r.id, true); ul.appendChild(li);
    });
    el.appendChild(ul);
  };
  list('값이 가장 큰 상권', hi); list('값이 가장 작은 상권', lo);
  el.insertAdjacentHTML('beforeend', noteHTML());
}
function renderRanking(el) {
  if (METRICS[S.metric].custom) return renderCustomRanking(el);
  const M = METRICS[S.metric], f = M.fmt;
  const rows = [];
  for (const id of visibleIds()) {
    const a = valueAt(S.metric, id, S.a), b = valueAt(S.metric, id, S.b);
    if (a != null && b != null && a > 0) rows.push({ id, a, b, r: (b - a) / a });
  }
  // 규모가 작은 상권은 증감률이 크게 튀므로, A 분기 값이 중간값보다 작은 곳은 순위에서 뺌
  const sortedA = rows.map(r => r.a).sort((x, y) => x - y), cut = sortedA[Math.floor(sortedA.length * 0.5)] || 0;
  const pool = rows.filter(r => r.a >= cut);
  const up = pool.slice().sort((x, y) => y.r - x.r).slice(0, 10);
  const down = pool.slice().sort((x, y) => x.r - y.r).slice(0, 10);
  const tot = seoulTotal(S.metric), ta = tot[QI[S.a]], tb = tot[QI[S.b]], tr = changeRate(ta, tb);
  const bizName = S.biz && M.biz ? BIZLIST.find(b => b.code === S.biz)?.name : '';
  el.innerHTML = `<h2>${esc(typeLabel())} · ${esc(M.name)} 변화</h2>
    <div class="meta">${qLabel(S.a)} → ${qLabel(S.b)}${bizName ? ' · ' + esc(bizName) : ''} · 지도의 상권을 누르면 분기별 추이가 나옵니다. 계절 영향이 있어 같은 분기끼리 비교하는 게 좋습니다.</div>
    <div class="kpis">
      <div class="kpi"><div class="k">서울 ${esc(typeLabel())} ${aggWord(S.metric)}</div><div class="v">${fmtVal(tb, f)}</div><div class="d ${cls(tr)}">${fmtPct(tr)} <span class="flat">(${qShort(S.a)} ${fmtShort(ta || 0, f)})</span></div></div>
      <div class="kpi"><div class="k">순위 대상 상권</div><div class="v">${nf.format(pool.length)}곳</div><div class="d flat">A 분기 값이 중간값 이상인 상권만</div></div>
    </div>`;
  el.appendChild(lineChart(`서울 ${typeLabel()} ${M.name} ${aggWord(S.metric)}`, [{ name: typeLabel(), color: C1, vals: tot }], f));
  // 유형별 비교: A 분기 = 100
  const ai = QI[S.a], TC = { 골목상권: '#2a78d6', 발달상권: '#eb6834', 전통시장: '#1baf7a', 관광특구: '#eda100' };
  const typeSeries = TYPES.map(t => { const v = seoulTotal(S.metric, [t]); return { name: t, color: TC[t], vals: v.map(x => v[ai] ? x / v[ai] * 100 : null) }; });
  el.insertAdjacentHTML('beforeend', `<h3>상권 유형별 ${esc(M.name)} 흐름 (${qShort(S.a)} = 100)</h3>`);
  el.appendChild(lineChart('', typeSeries, 'cnt', { zero: false, ref: 100, tick: t => Math.round(t), val: v => v == null ? '–' : v.toFixed(1) }));
  const list = (title, arr) => {
    const h = document.createElement('h3'); h.textContent = title; el.appendChild(h);
    const ul = document.createElement('ul'); ul.className = 'rank';
    arr.forEach((r, i) => {
      const p = byId[r.id].properties, li = document.createElement('li');
      li.innerHTML = `<span class="no">${i + 1}</span><span class="nm" title="${esc(p.n)}">${esc(p.n)}<small>${esc(p.gu)}</small></span><span class="pc ${cls(r.r)}">${fmtPct(r.r)}</span>`;
      li.title = `${fmtVal(r.a, f)} → ${fmtVal(r.b, f)}`;
      li.onclick = () => select(r.id, true);
      ul.appendChild(li);
    });
    el.appendChild(ul);
  };
  list(`가장 많이 늘어난 ${typeLabel()}`, up);
  list(`가장 많이 줄어든 ${typeLabel()}`, down);
  el.insertAdjacentHTML('beforeend', noteHTML());
}
// 산점도: 상권 하나가 점 하나, 사분면이 유형
function renderXY(el) {
  const D = computeXY(), nm = xyNames(), ids = visibleIds().filter(id => D[id]);
  const opt = v => XY_VARS.map(k => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(METRICS[k].name)}</option>`).join('');
  el.innerHTML = `<h2>${esc(typeLabel())} · 유형 분류</h2>
    <div class="meta">${XY_Y0}년 → ${XY_Y1}년 증감률. 점포수처럼 그 시점에 있는 양을 세는 지표는 각 해 4분기 값, 매출처럼 쌓이는 지표는 연간 합계로 계산합니다.${S.biz ? ' 업종: ' + esc(BIZLIST.find(b => b.code === S.biz)?.name || '') + ' (매출·점포 지표에 적용)' : ''}</div>
    <div class="xyctl"><label>가로(X) <select id="xyx">${opt(S.xy.x)}</select></label><label>세로(Y) <select id="xyy">${opt(S.xy.y)}</select></label>
      <label>보합 <select id="xyb">${[0, 0.02, 0.05, 0.1].map(b => `<option value="${b}"${b === S.xy.band ? ' selected' : ''}>${b ? '±' + b * 100 + '%' : '없음 (0 기준)'}</option>`).join('')}</select></label></div>
    <div class="xywrap" id="xywrap"></div><div class="ctip" id="xytip"></div>
    <table class="tbl num" id="xycount"></table>
    <div id="xysel"></div>`;
  $('xyx').onchange = () => { S.xy.x = $('xyx').value; xyChanged(); };
  $('xyy').onchange = () => { S.xy.y = $('xyy').value; xyChanged(); };
  $('xyb').onchange = () => { S.xy.band = +$('xyb').value; xyChanged(); };
  // 축 범위: 대부분(5~95%)이 들어오게 잡고, 밖은 가장자리에 빈 점으로
  const absq = arr => { const a = arr.map(Math.abs).sort((x, y) => x - y); return a[Math.floor(a.length * 0.95)] || 0.1; };
  const nice = v => [0.1, 0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3].find(n => n >= v) || 3;
  const RX = nice(absq(ids.map(id => D[id].rx))), RY = nice(absq(ids.map(id => D[id].ry)));
  const W = 360, H = 340, m = { l: 40, r: 10, t: 10, b: 34 };
  const sx = v => m.l + (Math.max(-RX, Math.min(RX, v)) + RX) / (2 * RX) * (W - m.l - m.r);
  const sy = v => m.t + (1 - (Math.max(-RY, Math.min(RY, v)) + RY) / (2 * RY)) * (H - m.t - m.b);
  const h = S.hide.L;
  let g = '';
  // 사분면 바탕
  const qb = (x0, y0, x1, y1, k) => `<rect x="${Math.min(sx(x0), sx(x1))}" y="${Math.min(sy(y0), sy(y1))}" width="${Math.abs(sx(x1) - sx(x0))}" height="${Math.abs(sy(y1) - sy(y0))}" fill="${XY_COLORS[k]}" opacity="0.06"/>`;
  const B = S.xy.band;
  g += qb(B, B, RX, RY, 'uu') + qb(-RX, B, -B, RY, 'du') + qb(B, -B, RX, -RY, 'ud') + qb(-RX, -B, -B, -RY, 'dd');
  if (B) g += `<rect x="${sx(-B)}" y="${m.t}" width="${sx(B) - sx(-B)}" height="${H - m.t - m.b}" fill="#a8a69f" opacity="0.08"/><rect x="${m.l}" y="${sy(B)}" width="${W - m.l - m.r}" height="${sy(-B) - sy(B)}" fill="#a8a69f" opacity="0.08"/>`;
  for (const t of [-RX, -RX / 2, 0, RX / 2, RX]) g += `<line x1="${sx(t)}" x2="${sx(t)}" y1="${m.t}" y2="${H - m.b}" stroke="${t ? 'var(--grid)' : 'var(--axis)'}"/><text x="${sx(t)}" y="${H - m.b + 13}" font-size="10" text-anchor="middle" fill="${MUTED}">${t > 0 ? '+' : ''}${Math.round(t * 100)}%</text>`;
  for (const t of [-RY, -RY / 2, 0, RY / 2, RY]) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${sy(t)}" y2="${sy(t)}" stroke="${t ? 'var(--grid)' : 'var(--axis)'}"/><text x="${m.l - 4}" y="${sy(t) + 3}" font-size="10" text-anchor="end" fill="${MUTED}">${t > 0 ? '+' : ''}${Math.round(t * 100)}%</text>`;
  g += `<text x="${(m.l + W - m.r) / 2}" y="${H - 4}" font-size="11" text-anchor="middle" fill="var(--ink2)">${esc(METRICS[S.xy.x].name)} 증감률 →</text>`;
  g += `<text transform="translate(11 ${(m.t + H - m.b) / 2}) rotate(-90)" font-size="11" text-anchor="middle" fill="var(--ink2)">${esc(METRICS[S.xy.y].name)} 증감률 →</text>`;
  // 사분면 이름
  const ql = (x, y, k, anchor) => `<text x="${x}" y="${y}" font-size="10" font-weight="600" text-anchor="${anchor}" fill="${XY_COLORS[k]}">${esc(nm[k].split(' (')[0])}</text>`;
  g += ql(W - m.r - 4, m.t + 12, 'uu', 'end') + ql(m.l + 4, m.t + 12, 'du', 'start') + ql(W - m.r - 4, H - m.b - 6, 'ud', 'end') + ql(m.l + 4, H - m.b - 6, 'dd', 'start');
  // 점 (숨긴 유형은 흐리게)
  const pts = ids.map(id => { const d = D[id], out = Math.abs(d.rx) > RX || Math.abs(d.ry) > RY;
    return `<circle data-id="${id}" cx="${sx(d.rx).toFixed(1)}" cy="${sy(d.ry).toFixed(1)}" r="3.2" fill="${out ? '#fff' : XY_COLORS[d.k]}" stroke="${XY_COLORS[d.k]}" stroke-width="${out ? 1.2 : 0.6}" opacity="${h.has(d.k) ? 0.08 : 0.75}"/>`; }).join('');
  let selG = '';
  if (S.sel && D[S.sel]) { const d = D[S.sel];
    selG = `<circle cx="${sx(d.rx)}" cy="${sy(d.ry)}" r="7" fill="none" stroke="#0b0b0b" stroke-width="2"/><text x="${sx(d.rx) + 9}" y="${sy(d.ry) - 7}" font-size="11" font-weight="700" fill="#0b0b0b" paint-order="stroke" stroke="#fff" stroke-width="3">${esc(byId[S.sel].properties.n)}</text>`; }
  $('xywrap').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="유형 분류 산점도">${g}<g class="xypts">${pts}</g>${selG}</svg>`;
  const svg = $('xywrap').querySelector('svg'), tip = $('xytip');
  svg.querySelectorAll('circle[data-id]').forEach(c => {
    c.onmouseenter = () => { const id = c.dataset.id, d = D[id], p = byId[id].properties;
      tip.innerHTML = `<b>${esc(p.n)}</b> <span class="meta">${esc(p.gu)} · ${esc(p.t)}</span><br>${esc(nm[d.k])}<br>${esc(METRICS[S.xy.x].name)} ${fmtPct(d.rx)} (${fmtVal(d.x0, METRICS[S.xy.x].fmt)}→${fmtVal(d.x1, METRICS[S.xy.x].fmt)})<br>${esc(METRICS[S.xy.y].name)} ${fmtPct(d.ry)} (${fmtVal(d.y0, METRICS[S.xy.y].fmt)}→${fmtVal(d.y1, METRICS[S.xy.y].fmt)})`;
      tip.style.display = 'block'; const r = svg.getBoundingClientRect(), pr = $('xywrap').getBoundingClientRect();
      tip.style.left = Math.min(+c.getAttribute('cx') * r.width / W + 12, r.width - 200) + 'px'; tip.style.top = (+c.getAttribute('cy') * r.height / H + $('xywrap').offsetTop + 8) + 'px'; void pr; };
    c.onmouseleave = () => { tip.style.display = 'none'; };
    c.onclick = () => select(c.dataset.id, true);
  });
  // 유형별 상권 수 (누르면 그 유형만 지도·산점도에)
  const keys = ['uu', 'du', 'ud', 'dd', ...(B ? ['flat'] : [])], cnt = Object.fromEntries(keys.map(k => [k, 0]));
  ids.forEach(id => cnt[D[id].k]++);
  const allKeys = [...keys, 'nd'];
  $('xycount').innerHTML = `<thead><tr><th>유형 (누르면 그 유형만 보기)</th><th>상권 수</th><th>비율</th></tr></thead><tbody>${keys.map(k =>
    `<tr class="xyrow${h.size && h.has(k) ? ' off' : ''}" data-k="${k}"><td><i class="dot" style="background:${XY_COLORS[k]}"></i>${esc(nm[k])}</td><td>${nf.format(cnt[k])}</td><td>${(cnt[k] / Math.max(1, ids.length) * 100).toFixed(1)}%</td></tr>`).join('')}</tbody>`;
  $('xycount').querySelectorAll('.xyrow').forEach(r => r.onclick = () => { for (const sd of ['L', 'R']) toggleClass(sd, r.dataset.k, allKeys); renderPanel(); });
  // 선택한 상권
  if (S.sel && byId[S.sel]) {
    const p = byId[S.sel].properties, d = D[S.sel];
    const box = $('xysel');
    box.innerHTML = `<h3>${esc(p.n)} <span class="meta">${esc(p.gu)} · ${esc(p.t)}</span></h3>` +
      (d ? `<p class="meta"><b style="color:${XY_COLORS[d.k]}">${esc(nm[d.k])}</b> · ${esc(METRICS[S.xy.x].name)} ${fmtPct(d.rx)}, ${esc(METRICS[S.xy.y].name)} ${fmtPct(d.ry)}</p>` : '<p class="meta">자료 없음</p>') +
      `<button class="link" id="xyclear">선택 해제</button>`;
    box.appendChild(lineChart(METRICS[S.xy.x].name, [{ name: METRICS[S.xy.x].name, color: C1, vals: seriesTable(S.xy.x)[S.sel] || Q.map(() => null) }], METRICS[S.xy.x].fmt));
    box.appendChild(lineChart(METRICS[S.xy.y].name, [{ name: METRICS[S.xy.y].name, color: C1, vals: seriesTable(S.xy.y)[S.sel] || Q.map(() => null) }], METRICS[S.xy.y].fmt));
    $('xyclear').onclick = () => select(null, false);
  } else $('xysel').innerHTML = '<p class="meta">점이나 지도의 상권을 누르면 그 상권을 강조하고 추이를 보여 줍니다. 범위 밖 값은 가장자리에 빈 점으로 그립니다.</p>';
  el.insertAdjacentHTML('beforeend', noteHTML());
}
function xyChanged() { xyCache.key = ''; resetHide(); applyTypeFilter(); recolor(); renderPanel(); writeURL(); }

function renderChangeOverview(el) {
  const ids = visibleIds(), ai = QI[S.a], bi = QI[S.b], K = Object.keys(CHANGE);
  const cnt = (i) => { const o = Object.fromEntries(K.map(k => [k, 0])); for (const id of ids) { const v = ALL.change[id]?.[i]; if (v in o) o[v]++; } return o; };
  const ca = cnt(ai), cb = cnt(bi);
  const mat = Object.fromEntries(K.map(a => [a, Object.fromEntries(K.map(b => [b, 0]))]));
  const moved = [];
  for (const id of ids) {
    const a = ALL.change[id]?.[ai], b = ALL.change[id]?.[bi];
    if (a in mat && b in mat[a]) { mat[a][b]++; if (a !== b) moved.push({ id, a, b }); }
  }
  el.innerHTML = `<h2>${esc(typeLabel())} · 상권변화지표</h2>
    <div class="meta">${qLabel(S.a)} → ${qLabel(S.b)} · 점포의 평균 영업기간을 서울 평균과 비교해 상권을 네 가지로 나눈 지표입니다. 지도의 상권을 누르면 분기별 흐름이 나옵니다.</div>
    <h3>유형 설명</h3>
    <table class="tbl"><tbody>${K.map(k => `<tr><td><i class="dot" style="background:${CHANGE[k][1]}"></i><b>${CHANGE[k][0]}</b> ${k}</td><td class="meta">${esc(CHANGE[k][2])}</td></tr>`).join('')}</tbody></table>
    <h3>상권 수 변화</h3>
    <table class="tbl num"><thead><tr><th></th><th>${qShort(S.a)}</th><th>${qShort(S.b)}</th><th>차이</th></tr></thead><tbody>
    ${K.map(k => { const d = cb[k] - ca[k]; return `<tr><td><i class="dot" style="background:${CHANGE[k][1]}"></i>${CHANGE[k][0]}</td><td>${nf.format(ca[k])}</td><td>${nf.format(cb[k])}</td><td class="${d > 0 ? 'up' : d < 0 ? 'down' : 'flat'}">${d > 0 ? '+' : ''}${nf.format(d)}</td></tr>`; }).join('')}
    </tbody></table>
    <h3>어디서 어디로 바뀌었나 (상권 수)</h3>
    <table class="tbl num mat"><thead><tr><th>${qShort(S.a)} ↓ / ${qShort(S.b)} →</th>${K.map(k => `<th>${CHANGE[k][0]}</th>`).join('')}</tr></thead><tbody>
    ${K.map(a => `<tr><td><i class="dot" style="background:${CHANGE[a][1]}"></i>${CHANGE[a][0]}</td>${K.map(b => `<td class="${a === b ? 'same' : ''}">${nf.format(mat[a][b])}</td>`).join('')}</tr>`).join('')}
    </tbody></table>
    <p class="meta">회색 칸은 그대로인 상권, 나머지는 바뀐 상권입니다. 지도 메뉴에서 "A→B 바뀐 상권"을 고르면 바뀐 곳만 색으로 보입니다.</p>`;
  // 분기별 구성 추이
  const series = K.map(k => ({ name: CHANGE[k][0], color: CHANGE[k][1], vals: Q.map((q, i) => cnt(i)[k]) }));
  el.insertAdjacentHTML('beforeend', `<h3>분기별 상권 수</h3>`);
  el.appendChild(lineChart('', series, 'cnt', { zero: true }));
  // 상권확장으로 바뀐 곳
  const toLH = moved.filter(m => m.b === 'LH');
  const h = document.createElement('h3'); h.textContent = `${qShort(S.b)}에 상권확장으로 바뀐 상권 (${nf.format(toLH.length)}곳)`; el.appendChild(h);
  const ul = document.createElement('ul'); ul.className = 'rank';
  toLH.slice(0, 30).forEach((m, i) => {
    const p = byId[m.id].properties, li = document.createElement('li');
    li.innerHTML = `<span class="no">${i + 1}</span><span class="nm" title="${esc(p.n)}">${esc(p.n)}<small>${esc(p.gu)}</small></span><span class="pc" style="font-weight:400;font-size:12px;color:var(--ink2)">${CHANGE[m.a][0]} → ${CHANGE[m.b][0]}</span>`;
    li.onclick = () => select(m.id, true); ul.appendChild(li);
  });
  el.appendChild(ul);
  if (toLH.length > 30) el.insertAdjacentHTML('beforeend', `<p class="meta">외 ${nf.format(toLH.length - 30)}곳은 지도에서 확인하세요.</p>`);
  el.insertAdjacentHTML('beforeend', noteHTML());
}
function renderDetail(el, id) {
  const p = byId[id].properties, M = METRICS[S.metric];
  const s = m => (seriesTable(m)[id] || Q.map(() => null));
  const bizName = S.biz ? BIZLIST.find(b => b.code === S.biz)?.name : '';
  el.innerHTML = `<div class="back"><button class="link" id="back">← 순위로 돌아가기</button></div>
    <h2>${esc(p.n)}</h2>
    <div class="meta">${esc(p.t)} · ${esc(p.gu)} ${esc(p.dong)} · 면적 ${nf.format(Math.round(p.ar / 100) / 100)}ha · 상권코드 ${esc(p.id)}</div>
    <div class="kpis" id="kpis"></div>`;
  $('back').onclick = () => select(null, false);
  $('back').textContent = `← ${typeLabel()} 순위로 돌아가기`;
  const kp = $('kpis');
  for (const m of ['sales', 'stores', 'flow', 'work']) {
    const a = valueAt(m, id, S.a), b = valueAt(m, id, S.b), r = changeRate(a, b);
    kp.insertAdjacentHTML('beforeend', `<div class="kpi"><div class="k">${esc(METRICS[m].name)}${S.biz && METRICS[m].biz ? ' · ' + esc(bizName) : ''} · ${qShort(S.b)}</div>
      <div class="v">${fmtVal(b, METRICS[m].fmt)}</div><div class="d ${cls(r)}">${fmtPct(r)} <span class="flat">${qShort(S.a)} 대비</span></div></div>`);
  }
  // 서울 대비 지수: A 분기 = 100
  const mine = s(S.metric), tot = seoulTotal(S.metric, [p.t]), ai = QI[S.a];
  const idx = arr => arr.map(v => v == null || !arr[ai] ? null : v / arr[ai] * 100);
  el.insertAdjacentHTML('beforeend', `<h3>${esc(M.name)}: 서울 ${esc(p.t)} 전체와 비교 (${qShort(S.a)} = 100)</h3>`);
  el.appendChild(lineChart('', [{ name: '이 상권', color: C1, vals: idx(mine) }, { name: `${p.t} 전체`, color: MUTED, vals: idx(tot) }],
    'cnt', { zero: false, ref: 100, tick: t => Math.round(t), val: v => v == null ? '–' : v.toFixed(1) }));
  if (S.formula) el.appendChild(lineChart(`★ ${METRICS.custom.name}`, [{ name: METRICS.custom.name, color: C1, vals: s('custom') }], 'num', { zero: false }));
  el.insertAdjacentHTML('beforeend', `<h3>분기별 추이${bizName ? ` <span class="meta">(매출·점포는 ${esc(bizName)})</span>` : ''}</h3>`);
  el.appendChild(lineChart(METRICS.sales.name, [{ name: '매출', color: C1, vals: s('sales') }], 'won'));
  el.appendChild(lineChart(METRICS.stores.name, [{ name: '점포', color: C1, vals: s('stores') }], 'cnt'));
  el.appendChild(lineChart('개업·폐업 점포수', [{ name: '개업', color: C1, vals: s('open') }, { name: '폐업', color: C2, vals: s('close') }], 'cnt'));
  el.appendChild(lineChart(METRICS.flow.name, [{ name: '유동인구', color: C1, vals: s('flow') }], 'cnt'));
  el.appendChild(lineChart(METRICS.work.name, [{ name: '직장인구', color: C1, vals: s('work') }], 'cnt'));
  el.appendChild(lineChart('평균 영업개월', [{ name: '운영 중 점포', color: C1, vals: s('opmon') }, { name: '폐업 점포', color: C2, vals: s('clmon') }], 'mon'));
  el.appendChild(lineChart('서울 전체 평균 영업개월 (비교용)', [{ name: '운영 중 점포', color: C1, vals: ALL.seoul_mon.op }, { name: '폐업 점포', color: C2, vals: ALL.seoul_mon.cl }], 'mon'));
  // 상권변화지표
  const ch = ALL.change[id] || [];
  el.insertAdjacentHTML('beforeend', `<h3>상권변화지표</h3>
    <div class="strip">${Q.map((q, i) => { const c = CHANGE[ch[i]]; return `<span title="${qLabel(q)}: ${c ? c[0] + ' (' + ch[i] + ')' : '자료 없음'}" style="background:${c ? c[1] : NODATA}"></span>`; }).join('')}</div>
    <div class="meta" style="display:flex;justify-content:space-between;font-size:10px"><span>2021</span><span>2025</span></div>
    <div class="strip-lg">${Object.entries(CHANGE).map(([k, [n, c]]) => `<span><i style="background:${c}"></i>${n} (${k})</span>`).join('')}</div>
    <p class="meta" style="margin-top:6px">${qLabel(S.b)}: <b>${esc(fmtVal(ch[QI[S.b]], 'cat'))}</b> — ${esc(CHANGE[ch[QI[S.b]]]?.[2] || '')}</p>`);
  el.insertAdjacentHTML('beforeend', noteHTML());
}
function noteHTML() {
  return `<p class="note">자료: 서울시 상권분석서비스(서울열린데이터광장) – 영역·추정매출·점포·길단위인구·직장인구·상권변화지표, 2021년 1분기~2025년 4분기.
  상권변화지표는 운영 중·폐업 점포의 평균 영업개월을 서울 평균과 비교한 값입니다. 추정매출은 카드 매출 기반 추정치이고, 점포수는 프랜차이즈를 포함한 유사업종 점포수입니다. 유동인구·직장인구는 업종 선택과 관계없이 상권 전체 값입니다.
  상권 경계는 2023년 10월 기준입니다.</p>`;
}

// ---------- 시간 흐름 재생 ----------
let playTimer = null;
function setB(q, light) {
  S.b = q; $('qb').value = q; $('tl').value = QI[q]; $('tlq').textContent = qLabel(q);
  recolor(); if (!light) renderPanel(); else renderPanelSoon(); writeURL();
}
let panelTimer = null;
function renderPanelSoon() { clearTimeout(panelTimer); panelTimer = setTimeout(renderPanel, 250); }
function play() {
  if (playTimer) return stop();
  let i = QI[S.b];
  if (i >= Q.length - 1) i = QI[S.a];
  $('tlplay').textContent = '❚❚'; $('tlplay').setAttribute('aria-label', '멈춤');
  setB(Q[i], true);
  playTimer = setInterval(() => {
    i++;
    if (i >= Q.length) return stop();
    setB(Q[i], true);
  }, +$('tlspeed').value);
}
function stop() {
  clearInterval(playTimer); playTimer = null;
  $('tlplay').textContent = '▶'; $('tlplay').setAttribute('aria-label', '재생');
  renderPanel();
}
function setupTimeline() {
  const r = $('tl'); r.min = 0; r.max = Q.length - 1; r.value = QI[S.b]; $('tlq').textContent = qLabel(S.b);
  r.oninput = () => { stop(); setB(Q[+r.value], true); };
  $('tlplay').onclick = play;
  $('tlticks').innerHTML = Q.map((q, i) => q % 10 === 1 ? `<span style="left:${i / (Q.length - 1) * 100}%">${String(q).slice(0, 4)}</span>` : '').join('');
}

// ---------- 보기 방식 (지도 하나 / 나란히) ----------
function setView(v) {
  S.view = v;
  document.querySelectorAll('#view .seg').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  document.body.classList.toggle('two', v === 'two');
  setTimeout(() => {
    for (const m of Object.values(maps)) m.resize();
    if (v === 'two') maps.R.jumpTo({ center: maps.L.getCenter(), zoom: maps.L.getZoom() });
  }, 0);
  writeURL();
}

// ---------- 유형 ----------
// 여러 개 선택 가능. '전체'는 네 유형을 모두 켬
function toggleType(t) {
  if (t === '전체') S.types = TYPES.slice();
  else if (S.types.includes(t)) S.types = S.types.length > 1 ? S.types.filter(x => x !== t) : S.types;
  else S.types = TYPES.filter(x => x === t || S.types.includes(x));
  applyTypes();
}
function applyTypes() {
  const all = S.types.length === TYPES.length;
  document.querySelectorAll('#types .seg').forEach(el =>
    el.setAttribute('aria-pressed', el.dataset.t === '전체' ? all : S.types.includes(el.dataset.t)));
  if (S.sel && !inType(S.sel)) { S.sel = null; applySel(); }
  resetHide(); applyTypeFilter(); recolor(); renderPanel(); writeURL();
}

// ---------- 선택·URL ----------
function select(id, fly) {
  S.sel = id && byId[id] ? id : null;
  if (S.sel) showTab('analysis');
  if (S.sel && !inType(S.sel)) { S.types = TYPES.filter(x => x === byId[S.sel].properties.t || S.types.includes(x)); applyTypes(); return select(id, fly); }
  applySel(); renderPanel(); writeURL();
  if (S.sel && fly) {
    const c = byId[S.sel].geometry.coordinates.flat(Infinity);
    let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    for (let i = 0; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); }
    maps.L.fitBounds([[x0, y0], [x1, y1]], { padding: 120, maxZoom: 14.5, duration: 700 });
  }
}
function writeURL() {
  const p = new URLSearchParams();
  p.set('m', S.metric); if (S.biz) p.set('biz', S.biz);
  p.set('a', S.a); p.set('b', S.b); p.set('l', S.modeL); p.set('r', S.modeR);
  p.set('t', S.types.join(',')); if (!S.bounds) p.set('g', '0'); if (S.view === 'two') p.set('v', 'two');
  if (S.metric === 'xy') { p.set('xx', S.xy.x); p.set('xy', S.xy.y); if (S.xy.band) p.set('xb', S.xy.band); }
  if (S.formula) { p.set('f', S.formula); if (S.flabel) p.set('fl', S.flabel); }
  if (S.sel) p.set('s', S.sel);
  history.replaceState(null, '', '?' + p.toString());
}

// ---------- 컨트롤 ----------
function setupControls() {
  const ms = $('metric');
  for (const [k, v] of Object.entries(METRICS)) ms.add(new Option(k === 'custom' ? '＋ 새 지표 만들기…' : v.name, k, false, k === S.metric));
  if (S.metric === 'custom' && !S.formula) S.metric = 'sales', ms.value = 'sales';
  const bs = $('biz');
  for (const b of BIZLIST) bs.add(new Option(b.name + (b.sales ? '' : ' (점포만)'), b.code, false, b.code === S.biz));
  for (const id of ['qa', 'qb']) {
    const s = $(id);
    Q.forEach(q => s.add(new Option(qLabel(q), q, false, q === (id === 'qa' ? S.a : S.b))));
  }
  for (const side of ['L', 'R']) {
    const s = $('mode' + side);
    for (const [k, v] of Object.entries(MODES)) s.add(new Option(v, k, false, k === S['mode' + side]));
    s.onchange = () => { S['mode' + side] = s.value; resetHide(side); applyTypeFilter(); recolor(); writeURL(); };
  }
  modeLabels();
  const tp = $('types');
  const counts = {}; for (const f of AREAS.features) counts[f.properties.t] = (counts[f.properties.t] || 0) + 1;
  counts['전체'] = AREAS.features.length;
  for (const t of [...TYPES, '전체']) {
    const c = document.createElement('button'); c.className = 'seg'; c.dataset.t = t;
    c.innerHTML = `${t}<small>${nf.format(counts[t] || 0)}</small>`;
    c.setAttribute('aria-pressed', t === '전체' ? S.types.length === TYPES.length : S.types.includes(t));
    c.onclick = () => toggleType(t);
    tp.appendChild(c);
  }
  const vb = $('view');
  vb.querySelectorAll('.seg').forEach(b => b.onclick = () => setView(b.dataset.v));
  const gb = $('bounds'); gb.checked = S.bounds;
  gb.onchange = () => { S.bounds = gb.checked; applyBounds(); writeURL(); };
  const syncBizAvail = () => {
    const ok = METRICS[S.metric].biz; bs.disabled = !ok;
    bs.title = ok ? '' : '이 지표는 업종별 자료가 없습니다';
  };
  syncBizAvail();
  ms.onchange = () => {
    if (ms.value === 'custom' && !S.formula) { $('fxbox').hidden = false; $('fx').focus(); ms.value = S.metric; return; }
    S.metric = ms.value; $('fxbox').hidden = S.metric !== 'custom';
    syncBizAvail(); modeLabels(); resetHide(); applyTypeFilter(); recolor(); renderPanel(); writeURL();
  };
  // 새 지표 상자
  $('fxbox').hidden = S.metric !== 'custom';
  $('fx').value = S.formula; $('fxl').value = S.flabel;
  $('fxpre').onchange = () => { const o = $('fxpre').selectedOptions[0]; if (o.value) { $('fx').value = o.value; $('fxl').value = o.dataset.l; } $('fxpre').value = ''; };
  $('fxform').onsubmit = e => {
    e.preventDefault();
    try { clearResults(); setCustomMetric($('fx').value.trim(), $('fxl').value.trim()); $('fxerr').textContent = ''; syncBizAvail(); modeLabels(); }
    catch (err) { $('fxerr').textContent = err.message; }
  };
  $('fxclose').onclick = () => { $('fxbox').hidden = true; if (S.metric === 'custom' && !S.formula) { S.metric = 'sales'; ms.value = 'sales'; } };
  $('fxopen').onclick = () => { $('fxbox').hidden = !$('fxbox').hidden; };
  $('xyopen').onclick = () => { ms.value = 'xy'; ms.onchange(); showTab('analysis'); };
  bs.onchange = async () => {
    S.biz = bs.value; await bizData(S.biz);
    resetHide(); applyTypeFilter(); recolor(); renderPanel(); writeURL();
  };
  const qch = () => {
    S.a = +$('qa').value; S.b = +$('qb').value;
    $('tl').value = QI[S.b]; $('tlq').textContent = qLabel(S.b);
    recolor(); renderPanel(); writeURL();
  };
  $('qa').onchange = qch; $('qb').onchange = qch;
  const dl = $('names');
  const nameIdx = {};
  for (const f of AREAS.features) {
    const label = `${f.properties.n} (${f.properties.gu})`;
    nameIdx[label] = f.properties.id; dl.appendChild(new Option(label));
  }
  $('search').addEventListener('change', e => { const id = nameIdx[e.target.value]; if (id) { select(id, true); e.target.value = ''; } });
  $('togglePanel').onclick = () => {
    const h = $('panel').classList.toggle('hidden');
    $('togglePanel').textContent = h ? '패널 보이기' : '패널 숨기기';
    setTimeout(() => { maps.L.resize(); maps.R.resize(); }, 0);
  };
}

function showTab(t) {
  document.querySelectorAll('.ptab').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  $('panelBody').hidden = t !== 'analysis'; $('chat').hidden = t !== 'chat';
}

// ---------- 시작 ----------
async function init() {
  [ALL, AREAS, BIZLIST, DONG, GU] = await Promise.all([loadData('all'), loadData('areas'), loadData('biz/index'), loadData('dong'), loadData('gu')]);
  const FORMS = await loadData('forms').catch(() => ({}));
  Q = ALL.quarters; QI = Object.fromEntries(Q.map((q, i) => [q, i]));
  if (!(S.a in QI)) S.a = Q[0];
  if (!(S.b in QI)) S.b = Q[Q.length - 1];
  if (S.biz && !BIZLIST.some(b => b.code === S.biz)) S.biz = '';
  if (S.biz) await bizData(S.biz);
  for (const f of AREAS.features) { byId[f.properties.id] = f; f.properties.form = FORMS[f.properties.id] || ''; }
  setupControls();
  if (S.formula) { try { buildCustom(); } catch (e) { S.formula = ''; if (S.metric === 'custom') S.metric = 'sales'; } }
  setupTimeline();
  document.body.classList.toggle('two', S.view === 'two');
  document.querySelectorAll('#view .seg').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.view));
  computeBreaks();
  const [L, R] = await Promise.all([makeMap('L'), makeMap('R')]);
  addLayers(L, S.modeL); addLayers(R, S.modeR);
  renderLegend('L', S.modeL); renderLegend('R', S.modeR);
  applyTypeFilter(); applySel();
  setupLabels('L'); setupLabels('R'); applyBounds();
  syncMaps(L, R);
  cursorAndHover('L', 'R'); cursorAndHover('R', 'L');
  renderPanel(); writeURL();
  if (S.sel) select(S.sel, true);
  $('loading').remove();
  $('resbarX').onclick = () => clearResults();
  for (const b of document.querySelectorAll('.ptab')) b.onclick = () => showTab(b.dataset.tab);
  window.SANGKWON = { ALL, AREAS, BIZLIST, Q, QI, METRICS, CHANGE, TYPES, byId, bizData, select, showResults, clearResults,
    lineChart, fmtVal, fmtPct, qLabel, qShort, esc, nf, showTab, setCustomMetric, compileFormula,
    setQuarters: (a, b) => { if (a in QI) S.a = a; if (b in QI) S.b = b; $('qa').value = S.a; $('qb').value = S.b; $('tl').value = QI[S.b]; $('tlq').textContent = qLabel(S.b); },
    valueAt, state: S, typeLabel };
  window.dispatchEvent(new Event('sangkwon-ready'));
}
init().catch(e => { $('loading').textContent = '자료를 불러오지 못했습니다: ' + e.message; console.error(e); });
})();
