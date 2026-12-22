/* Claude에게 묻기 – 대화로 상권 자료를 조회하고 지도에 표시
 * 엔진 두 가지:
 *  - claude.ai 링크 페이지: 페이지의 sample 기능 (API 키 필요 없음, 보는 사람의 Claude 사용량)
 *  - 내 컴퓨터·직접 배포: 사용자가 입력한 Claude API 키로 Anthropic API 호출
 * 숫자는 모두 페이지 안의 도구(아래 TOOLS)가 계산한다. Claude는 질문을 도구 호출로 바꾸고 결과를 설명만 한다.
 */
(() => {
'use strict';
let K; // window.SANGKWON
const $ = id => document.getElementById(id);

// ---------- 지표·기간 ----------
const VARS = ['sales', 'txn', 'stores', 'open', 'close', 'franchise', 'flow', 'work', 'opmon', 'clmon'];
const STOCK = new Set(['stores', 'franchise', 'work', 'opmon', 'clmon']);   // 연도 지정 시 4분기 값
const BIZ_VARS = new Set(['sales', 'txn', 'stores', 'open', 'close', 'franchise']);
const FORMS = ['테마가로형', '역세권형', '간선교차로형', '시설앵커형', '동네형', '전통시장', '관광특구'];

function parsePeriod(p) {
  const s = String(p ?? '').replace(/\s/g, '');
  let m = s.match(/^(\d{4})(?:년)?$/);
  if (m) return { kind: 'year', y: +m[1], label: `${m[1]}년` };
  m = s.match(/^(\d{4})(?:년)?[Qq.\-_]?([1-4])(?:분기|Q)?$/) || s.match(/^(\d{4})년([1-4])분기$/);
  if (m) return { kind: 'q', q: +m[1] * 10 + +m[2], label: `${m[1]}년 ${m[2]}분기` };
  throw new Error(`기간 "${p}"을 알 수 없습니다. 2021 또는 2021Q4처럼 주세요.`);
}
function checkPeriod(per) {
  if (per.kind === 'q' && !(per.q in K.QI)) throw new Error(`${per.label} 자료가 없습니다 (2021년 1분기~2025년 4분기).`);
  if (per.kind === 'year' && !K.Q.some(q => Math.floor(q / 10) === per.y)) throw new Error(`${per.label} 자료가 없습니다 (2021~2025년).`);
}
function tableFor(v, bizCode) {
  if (bizCode && BIZ_VARS.has(v)) return K.bizCache?.[bizCode]?.[v] || {};
  return K.ALL.metrics[v] || {};
}
function aggVar(v, id, per, bizCode) {
  const s = tableFor(v, bizCode)[id]; if (!s) return null;
  if (per.kind === 'q') return s[K.QI[per.q]] ?? null;
  const idx = K.Q.map((q, i) => Math.floor(q / 10) === per.y ? i : -1).filter(i => i >= 0);
  if (STOCK.has(v)) { for (let k = idx.length - 1; k >= 0; k--) if (s[idx[k]] != null) return s[idx[k]]; return null; }
  const vals = idx.map(i => s[i]); if (vals.some(x => x == null)) return null;
  return vals.reduce((a, b) => a + b, 0);
}
function basisText(vars, per) {
  if (per.kind === 'q') return per.label;
  const st = vars.filter(v => STOCK.has(v)), fl = vars.filter(v => !STOCK.has(v));
  const parts = [];
  if (fl.length) parts.push(`${fl.map(v => K.METRICS[v].name).join('·')}는 ${per.label} 4개 분기 합계`);
  if (st.length) parts.push(`${st.map(v => K.METRICS[v].name).join('·')}는 ${per.label} 4분기 값`);
  return parts.join(', ');
}
// 식: 지표 이름, 숫자, + - * / ( ) 만 허용
function compileFormula(f) {
  const src = String(f || '').trim();
  const toks = src.match(/[A-Za-z_]+|\d+(?:\.\d+)?|[+\-*/()]|\S/g) || [];
  const used = new Set();
  for (const t of toks) {
    if (/^[A-Za-z_]+$/.test(t)) { if (!VARS.includes(t)) throw new Error(`식에 쓸 수 없는 이름: ${t}. 쓸 수 있는 이름: ${VARS.join(', ')}`); used.add(t); }
    else if (!/^(\d+(\.\d+)?|[+\-*/()])$/.test(t)) throw new Error(`식에 쓸 수 없는 기호: ${t}`);
  }
  if (!used.size) throw new Error('식에 지표 이름이 하나도 없습니다.');
  const fn = new Function(...VARS, `return (${toks.join(' ')});`);
  return { vars: [...used], eval: env => { const v = fn(...VARS.map(k => env[k])); return Number.isFinite(v) ? v : null; } };
}
function resolveBiz(b) {
  if (!b) return null;
  const s = String(b).trim();
  const hit = K.BIZLIST.find(x => x.code === s) || K.BIZLIST.find(x => x.name === s) || K.BIZLIST.find(x => x.name.includes(s) || s.includes(x.name));
  if (!hit) throw new Error(`업종 "${s}"을 찾지 못했습니다.`);
  return hit;
}
function areaId(a) {
  const s = String(a ?? '').trim();
  if (K.byId[s]) return s;
  const fs = K.AREAS.features.map(f => f.properties);
  const exact = fs.find(p => p.n === s); if (exact) return exact.id;
  const part = fs.filter(p => p.n.includes(s));
  if (part.length === 1) return part[0].id;
  if (part.length > 1) throw new Error(`"${s}"에 해당하는 상권이 여러 곳입니다: ${part.slice(0, 8).map(p => `${p.n}(${p.id})`).join(', ')}. 상권코드로 다시 지정하세요.`);
  throw new Error(`"${s}" 상권을 찾지 못했습니다. find_areas로 먼저 찾아보세요.`);
}
const round = (v, d = 4) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d;

// ---------- 도구 ----------
const TOOLS = [
  {
    name: 'query_ranking',
    description: '상권 순위를 계산하고, 결과 상권을 지도에 번호로 표시하며 대화창에 수치 표를 띄운다. 지표 하나(metric) 또는 지표 식(formula)을 두 기간(from→to) 사이의 증감·증감률로, 또는 한 기간(to)의 값으로 순위 매긴다. 상권 유형·형태·자치구·업종·상권변화지표로 대상을 거를 수 있다. 결과(수치 포함)를 돌려준다.',
    inputSchema: {
      type: 'object',
      properties: {
        metric: { type: 'string', enum: VARS, description: 'sales 추정매출, txn 매출건수, stores 점포수, open 개업점포수, close 폐업점포수, franchise 프랜차이즈 점포수, flow 유동인구, work 직장인구, opmon 평균 운영 영업개월, clmon 평균 폐업 영업개월' },
        formula: { type: 'string', description: '새 지표 식. 예: "close/stores" (폐업률), "(open-close)/stores" (순개업률), "sales/stores" (점포당 매출). metric 대신 쓴다.' },
        formula_label: { type: 'string', description: '식의 이름 (예: "폐업률")' },
        from: { type: 'string', description: '비교 시작 기간. "2021"(연도) 또는 "2021Q4"(분기). measure가 value면 생략' },
        to: { type: 'string', description: '비교 끝 기간 또는 값을 볼 기간. "2023" 또는 "2023Q4"' },
        measure: { type: 'string', enum: ['diff', 'rate', 'value'], description: 'diff 증감량(to−from), rate 증감률, value to 기간의 값' },
        order: { type: 'string', enum: ['desc', 'asc'], description: 'desc 큰 순서(가장 많이 늘어난/높은), asc 작은 순서(가장 많이 줄어든/낮은)' },
        n: { type: 'integer', description: '몇 곳 (기본 5, 최대 30)' },
        types: { type: 'array', items: { type: 'string', enum: ['골목상권', '발달상권', '전통시장', '관광특구'] }, description: '서울시 상권 유형. 생략하면 전체' },
        forms: { type: 'array', items: { type: 'string', enum: FORMS }, description: '상권 형태(이름 기준 임시 분류). 생략하면 전체' },
        gu: { type: 'string', description: '자치구 이름 (예: 강남구)' },
        biz: { type: 'string', description: '업종 이름 (예: 커피-음료, 한식음식점). 매출·점포 관련 지표에만 적용' },
        change_at_to: { type: 'string', enum: ['LH', 'LL', 'HL', 'HH'], description: 'to 기간(연도면 4분기)의 상권변화지표가 이 값인 상권만' },
        min_stores: { type: 'integer', description: 'to 기간 점포수가 이 값 미만인 작은 상권 제외. 비율 지표(폐업률 등)는 작은 상권이 튀므로 30 정도를 권장' },
        min_base_quantile: { type: 'number', description: 'rate일 때 from 값이 대상 상권 중 이 분위수 미만인 작은 상권 제외 (기본 0.5, 0이면 제외 없음)' },
      },
    },
    async execute(inp) {
      const measure = inp.measure || (inp.from ? 'diff' : 'value');
      const order = inp.order === 'asc' ? 'asc' : 'desc';
      const n = Math.max(1, Math.min(30, Math.round(+inp.n || 5)));
      let label, fmt, vars, f;
      if (inp.formula) { f = compileFormula(inp.formula); vars = f.vars; label = inp.formula_label || inp.formula; fmt = 'num'; }
      else {
        const m = String(inp.metric || ''); if (!VARS.includes(m)) throw new Error('metric 또는 formula가 필요합니다.');
        vars = [m]; label = K.METRICS[m].name; fmt = K.METRICS[m].fmt; f = { eval: env => env[m] };
      }
      const to = parsePeriod(inp.to); checkPeriod(to);
      const from = measure === 'value' ? null : parsePeriod(inp.from); if (from) checkPeriod(from);
      const biz = resolveBiz(inp.biz);
      if (biz) { await K.bizData(biz.code); K.bizCache = K.bizCache || {}; K.bizCache[biz.code] = window.SDATA[`biz/${biz.code}`]; }
      const bizCode = biz && vars.some(v => BIZ_VARS.has(v)) ? biz.code : null;
      const types = Array.isArray(inp.types) && inp.types.length ? inp.types : null;
      const forms = Array.isArray(inp.forms) && inp.forms.length ? inp.forms : null;
      const gu = inp.gu ? String(inp.gu).trim() : null;
      const chg = inp.change_at_to || null;
      const chgIdx = chg ? (to.kind === 'q' ? K.QI[to.q] : K.QI[to.y * 10 + 4]) : null;
      const val = (id, per) => { const env = {}; for (const v of vars) env[v] = aggVar(v, id, per, bizCode); return vars.some(v => env[v] == null) ? null : f.eval(env); };
      let pool = K.AREAS.features.map(x => x.properties).filter(p =>
        (!types || types.includes(p.t)) && (!forms || forms.includes(p.form)) && (!gu || p.gu === gu || p.gu.includes(gu)) &&
        (!chg || K.ALL.change[p.id]?.[chgIdx] === chg));
      const minSt = inp.min_stores ? Math.max(0, +inp.min_stores) : 0;
      if (minSt) pool = pool.filter(p => (aggVar('stores', p.id, to, null) ?? 0) >= minSt);
      const rows = [];
      for (const p of pool) {
        const b = val(p.id, to); if (b == null) continue;
        const a = from ? val(p.id, from) : null; if (from && a == null) continue;
        const r = { id: p.id, name: p.n, gu: p.gu, type: p.t, form: p.form, from: a, to: b };
        if (measure === 'diff') r.score = b - a;
        else if (measure === 'rate') { if (!a) continue; r.score = (b - a) / Math.abs(a); }
        else r.score = b;
        rows.push(r);
      }
      let excluded = 0, cut = null;
      if (measure === 'rate') {
        const q = inp.min_base_quantile == null ? 0.5 : Math.max(0, Math.min(0.95, +inp.min_base_quantile));
        if (q > 0 && rows.length) {
          const sorted = rows.map(r => r.from).sort((x, y) => x - y); cut = sorted[Math.floor(sorted.length * q)];
          const before = rows.length; for (let i = rows.length - 1; i >= 0; i--) if (rows[i].from < cut) rows.splice(i, 1); excluded = before - rows.length;
        }
      }
      rows.sort((x, y) => order === 'desc' ? y.score - x.score : x.score - y.score);
      const top = rows.slice(0, n).map((r, i) => ({ rank: i + 1, ...r }));
      const filt = [types && `유형 ${types.join('·')}`, forms && `형태 ${forms.join('·')}`, gu && gu, biz && `업종 ${biz.name}`, chg && `상권변화지표 ${chg}`, minSt && `점포 ${minSt}개 이상`].filter(Boolean).join(', ') || '전체 상권';
      const basis = [from ? `${from.label} → ${to.label}` : to.label, basisText(vars, from || to) && `기준: ${basisText(vars, to)}`,
        `대상: ${filt} (${rows.length}곳 계산${excluded ? `, 시작값이 하위 ${Math.round((inp.min_base_quantile ?? 0.5) * 100)}%인 작은 상권 ${excluded}곳 제외` : ''})`].filter(Boolean).join(' · ');
      const title = `${label} ${measure === 'value' ? '' : measure === 'rate' ? '증감률 ' : '증감 '}${order === 'desc' ? '상위' : '하위'} ${top.length}곳`;
      renderRanking({ title, basis, label, fmt, measure, rows: top, hasFrom: !!from, fromLabel: from?.label, toLabel: to.label });
      K.showResults(top.map(r => r.id), title);
      return { title, basis, rows: top.map(r => ({ rank: r.rank, 상권: r.name, 상권코드: r.id, 자치구: r.gu, 유형: r.type, 형태: r.form,
        ...(from ? { [from.label]: round(r.from), [to.label]: round(r.to), 증감: round(r.to - r.from), 증감률: r.from ? round((r.to - r.from) / Math.abs(r.from)) : null } : { [to.label]: round(r.to) }) })) };
    },
  },
  {
    name: 'area_series',
    description: '한두 상권의 분기별 시계열(2021년 1분기~2025년 4분기)을 돌려주고, 대화창에 그래프를, 지도에 위치를 표시한다. 두 상권 비교에도 쓴다.',
    inputSchema: {
      type: 'object',
      properties: {
        areas: { type: 'array', items: { type: 'string' }, description: '상권 이름 또는 상권코드 (1~4개)' },
        metrics: { type: 'array', items: { type: 'string', enum: VARS }, description: '보고 싶은 지표 (기본 sales, stores)' },
        biz: { type: 'string', description: '업종 이름 (선택)' },
      },
      required: ['areas'],
    },
    async execute(inp) {
      const ids = (inp.areas || []).slice(0, 4).map(areaId);
      const metrics = (inp.metrics && inp.metrics.length ? inp.metrics : ['sales', 'stores']).filter(v => VARS.includes(v)).slice(0, 4);
      const biz = resolveBiz(inp.biz);
      if (biz) { await K.bizData(biz.code); K.bizCache = K.bizCache || {}; K.bizCache[biz.code] = window.SDATA[`biz/${biz.code}`]; }
      const out = {};
      for (const m of metrics) {
        const bc = biz && BIZ_VARS.has(m) ? biz.code : null;
        out[m] = Object.fromEntries(ids.map(id => [K.byId[id].properties.n, (tableFor(m, bc)[id] || []).map(v => v == null ? null : round(v, 2))]));
      }
      renderSeries(ids, metrics, out, biz);
      K.showResults(ids, ids.map(id => K.byId[id].properties.n).join(' · '));
      return { quarters: K.Q, ...(biz ? { 업종: biz.name } : {}), series: out };
    },
  },
  {
    name: 'show_metric_on_map',
    description: '자료 항목을 조합한 새 지표를 만들어 지도 전체를 그 값으로 칠한다 (분기 단위). 사용자가 새 지표를 "지도에 표시/지도로 보기"를 원할 때 쓴다. 값이 큰 상권 상위 n곳(점포 30개 이상)을 대화창 표와 지도 번호로도 보여 주고 돌려준다.',
    inputSchema: {
      type: 'object',
      properties: {
        formula: { type: 'string', description: '식. 이름 sales·txn·stores·open·close·franchise·flow·work·opmon·clmon = 그 분기(B) 값, A(x) = 비교 시작(A) 분기 값, D(x) = B−A, R(x) = (B−A)/A. 예: "sales / D(stores)", "D(sales) / D(stores)", "close / stores"' },
        label: { type: 'string', description: '지표 이름 (예: "매출 ÷ 점포 증감 수")' },
        from: { type: 'string', description: 'A 분기. "2021Q4" 또는 "2021"(연도면 4분기)' },
        to: { type: 'string', description: 'B 분기. "2025Q4" 또는 "2025"(연도면 4분기)' },
        top_n: { type: 'integer', description: '표와 지도 번호로 보여 줄 상위 상권 수 (기본 5, 0이면 표시 안 함)' },
        order: { type: 'string', enum: ['desc', 'asc'], description: 'desc 값이 큰 순, asc 작은 순' },
      },
      required: ['formula'],
    },
    execute(inp) {
      const toQ = x => { const per = parsePeriod(x); return per.kind === 'q' ? per.q : per.y * 10 + 4; };
      const a = inp.from ? toQ(inp.from) : K.state.a, b = inp.to ? toQ(inp.to) : K.state.b;
      if (!(a in K.QI) || !(b in K.QI)) throw new Error('분기는 2021년 1분기~2025년 4분기 사이여야 합니다.');
      K.setQuarters(a, b);
      K.setCustomMetric(String(inp.formula), inp.label ? String(inp.label) : '');
      const n = inp.top_n == null ? 5 : Math.max(0, Math.min(20, Math.round(+inp.top_n)));
      const rows = [];
      for (const f of K.AREAS.features) {
        const p = f.properties; if (!K.state.types.includes(p.t)) continue;
        const v = K.valueAt('custom', p.id, b), st = K.valueAt('stores', p.id, b);
        if (v != null && (st ?? 0) >= 30) rows.push({ id: p.id, name: p.n, gu: p.gu, type: p.t, form: p.form, to: v });
      }
      rows.sort((x, y) => inp.order === 'asc' ? x.to - y.to : y.to - x.to);
      const top = rows.slice(0, n).map((r, i) => ({ rank: i + 1, ...r }));
      const label = K.METRICS.custom.name;
      const basis = `식 ${inp.formula} · B ${K.qLabel(b)}${/[ADR]\(/.test(inp.formula) ? ` · A ${K.qLabel(a)}` : ''} · 지도: ${K.typeLabel()} 전체를 칠함 · 표: 점포 30개 이상 ${rows.length}곳 중`;
      if (n) { renderRanking({ title: `${label} ${inp.order === 'asc' ? '하위' : '상위'} ${top.length}곳`, basis, label, fmt: 'num', measure: 'value', rows: top, hasFrom: false, toLabel: K.qLabel(b) }); K.showResults(top.map(r => r.id), `${label} ${inp.order === 'asc' ? '하위' : '상위'} ${top.length}곳`); }
      const vals = rows.map(r => r.to).sort((x, y) => x - y), med = vals.length ? vals[Math.floor(vals.length / 2)] : null;
      return { 지도에_표시한_지표: label, basis, 계산된_상권수: rows.length, 중앙값: med == null ? null : round(med, 3),
        rows: top.map(r => ({ rank: r.rank, 상권: r.name, 자치구: r.gu, 유형: r.type, 값: round(r.to, 4) })) };
    },
  },
  {
    name: 'find_areas',
    description: '상권 이름 일부로 상권을 찾는다. 상권코드, 정확한 이름, 자치구, 유형, 형태를 돌려준다.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    execute(inp) {
      const q = String(inp.query || '').trim();
      return K.AREAS.features.map(f => f.properties).filter(p => p.n.includes(q) || p.dong.includes(q) || p.gu === q).slice(0, 25)
        .map(p => ({ 상권코드: p.id, 상권: p.n, 자치구: p.gu, 행정동: p.dong, 유형: p.t, 형태: p.form }));
    },
  },
];

// ---------- 화면 ----------
function addMsg(cls, text) {
  const d = document.createElement('div'); d.className = 'msg ' + cls; d.textContent = text || '';
  $('chatLog').appendChild(d); $('chatLog').scrollTop = 1e9; return d;
}
function fmtCell(v, fmt) {
  if (v == null) return '–';
  if (fmt === 'num') return Math.abs(v) < 10 ? v.toFixed(3) : K.nf.format(Math.round(v * 10) / 10);
  return K.fmtVal(Math.round(v * 10) / 10, fmt);
}
function renderRanking(r) {
  const card = document.createElement('div'); card.className = 'msg bot rcard';
  const head = r.hasFrom ? `<th>${K.esc(r.fromLabel)}</th><th>${K.esc(r.toLabel)}</th><th>${r.measure === 'rate' ? '증감률' : '증감'}</th>` : `<th>${K.esc(r.toLabel)}</th>`;
  card.innerHTML = `<div class="rt">${K.esc(r.title)}</div><div class="rb">${K.esc(r.basis)}</div>
    <table><thead><tr><th></th><th>상권</th>${head}</tr></thead><tbody>${r.rows.map(x => {
      const d = x.to - (x.from ?? 0), rate = x.from ? (x.to - x.from) / Math.abs(x.from) : null;
      const cells = r.hasFrom ? `<td>${fmtCell(x.from, r.fmt)}</td><td>${fmtCell(x.to, r.fmt)}</td><td class="${(r.measure === 'rate' ? rate : d) > 0 ? 'up' : 'down'}">${r.measure === 'rate' ? K.fmtPct(rate) : (d > 0 ? '+' : '') + fmtCell(d, r.fmt)}</td>` : `<td>${fmtCell(x.to, r.fmt)}</td>`;
      return `<tr class="click" data-id="${x.id}"><td><span class="no">${x.rank}</span></td><td>${K.esc(x.name)}<br><span class="meta">${K.esc(x.gu)} · ${K.esc(x.type)}${x.form && x.form !== x.type ? ' · ' + K.esc(x.form) : ''}</span></td>${cells}</tr>`;
    }).join('')}</tbody></table>${r.rows.length ? '' : '<p class="meta">조건에 맞는 상권이 없습니다.</p>'}
    <div class="rb" style="margin:6px 0 0">줄을 누르면 지도에서 그 상권의 상세 추이를 엽니다.</div>`;
  card.querySelectorAll('tr.click').forEach(tr => tr.onclick = () => K.select(tr.dataset.id, true));
  $('chatLog').appendChild(card); $('chatLog').scrollTop = 1e9;
}
function renderSeries(ids, metrics, out, biz) {
  const card = document.createElement('div'); card.className = 'msg bot rcard';
  card.innerHTML = `<div class="rt">${ids.map(id => K.esc(K.byId[id].properties.n)).join(' · ')}</div><div class="rb">분기별 추이${biz ? ` · 업종 ${K.esc(biz.name)}` : ''}</div>`;
  const colors = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100'];
  for (const m of metrics) {
    const series = ids.map((id, i) => ({ name: K.byId[id].properties.n, color: colors[i], vals: out[m][K.byId[id].properties.n] }));
    card.appendChild(K.lineChart(K.METRICS[m].name, series, K.METRICS[m].fmt));
  }
  $('chatLog').appendChild(card); $('chatLog').scrollTop = 1e9;
}

// ---------- 안내문 (Claude에게 주는 규칙) ----------
function rules() {
  return `당신은 서울 상권 변화 지도에 붙은 분석 도우미입니다. 한국어로 짧게 답합니다.
자료: 서울시 상권분석서비스, 상권 ${K.AREAS.features.length}곳, 2021년 1분기~2025년 4분기(분기별).
지표: sales 추정매출(원), txn 매출건수, stores 점포수(프랜차이즈 포함 유사업종 점포수), open 개업점포수, close 폐업점포수, franchise 프랜차이즈 점포수, flow 유동인구, work 직장인구, opmon·clmon 운영·폐업 점포 평균 영업개월. 상권변화지표: LH 상권확장, LL 다이나믹, HL 상권축소, HH 정체.
서울시 상권 유형: 골목상권, 발달상권, 전통시장, 관광특구. 상권 형태(이름 기준 임시 분류): ${FORMS.join(', ')}.
업종 목록: ${K.BIZLIST.map(b => b.name).join(', ')}.
규칙:
- 숫자는 반드시 도구로 계산합니다. 기억이나 추측으로 숫자를 말하지 않습니다.
- 새 지표를 "지도에 표시/지도로 보여줘/지도에서 보고 싶다"고 하면 show_metric_on_map을 씁니다. 식에서 D(x)는 B−A 증감, A(x)는 A 분기 값, R(x)는 증감률입니다. 예: "전체 매출액 ÷ 점포 증감 수" → formula "sales / D(stores)". 분모가 0 근처인 상권은 값이 크게 튀거나 비게 되므로 그 점을 짧게 알려 줍니다. 지도는 그 지표 색으로 바뀌고 범례 칸을 눌러 구간만 골라 볼 수 있다고 한 줄 안내합니다.
- 순위·상위 N곳 질문은 query_ranking을 씁니다. "2021년 대비 2023년"처럼 연도로 물으면 from "2021", to "2023"으로 넘기고, 점포수 같은 재고 지표는 그 해 4분기 값, 매출 같은 흐름 지표는 연간 합계로 계산된다는 점을 답에 한 줄로 밝힙니다.
- "가장 많이 증가"는 measure diff, "증가율"은 rate로 해석합니다. 애매하면 diff로 하고 그렇게 했다고 말합니다.
- 자료에 없는 것(공실률, 임대료, 2026년 이후 등)은 없다고 말합니다.
- 도구가 결과 표를 대화창에, 번호를 지도에 이미 보여 주므로 표를 다시 쓰지 말고, 1~3문장으로 핵심(1위와 수치, 눈에 띄는 점, 계산 기준)만 말합니다.
- 폐업률처럼 나눗셈 지표로 순위를 볼 때는 min_stores 30을 넣고, 작은 상권을 뺐다고 밝힙니다.
- 상권 형태는 이름 규칙으로 만든 임시 분류라는 점을 형태를 쓸 때 짧게 밝힙니다.`;
}

// ---------- 엔진 ----------
let engine = null, sampleFn = null, ctl = null;
const turns = [];   // {role, content} 텍스트만 (대화 이어가기용)

async function askArtifact(text, onTool) {
  // sample은 여러 라운드의 글을 하나로 이어서 주므로, 도구가 돌 때마다 이어지는 글을 새 말풍선(결과 카드 아래)에 표시
  let bubble = null, offset = 0, whole = '';
  const status = addMsg('tool', '생각하는 중…');
  const tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema,
    execute: async (inp) => { offset = whole.length; bubble = null; onTool(t.name); const r = await t.execute(inp); $('chatLog').appendChild(status); return r; } }));
  const input = [{ role: 'user', content: rules() }, ...turns.slice(-8), { role: 'user', content: text }];
  try {
    const { text: ans } = await sampleFn(input, { tools, cache: false, signal: ctl.signal, onText: ({ text }) => {
      whole = text; const part = text.slice(offset).trim(); if (!part) return;
      if (!bubble) bubble = addMsg('bot', ''); bubble.textContent = part; $('chatLog').appendChild(status); } });
    status.remove();
    return ans.slice(offset).trim() || ans;
  } catch (e) {
    status.remove();
    if (e.code === 'cancelled') return null;
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'tools_unavailable'].includes(e.code)) addMsg('err', 'Claude를 쓸 수 없는 상태입니다 (' + e.code + ').');
    else if (e.code === 'rate_limited') addMsg('err', '잠시 후 다시 물어봐 주세요 (사용량 제한).');
    else addMsg('err', '답을 받지 못했습니다: ' + (e.message || e.code));
    return null;
  }
}

async function askApi(text, onTool) {
  const key = $('apiKey').value.trim();
  if (!key) { addMsg('err', 'Claude API 키를 먼저 입력해 주세요.'); return null; }
  try { if ($('apiRemember').checked) localStorage.setItem('sk_api_key', key); else localStorage.removeItem('sk_api_key'); localStorage.setItem('sk_api_model', $('apiModel').value); } catch (e) {}
  const tools = TOOLS.map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
  const msgs = [...turns.slice(-8), { role: 'user', content: text }];
  const status = addMsg('tool', '생각하는 중…');
  let finalText = '';
  try {
    for (let round = 0; round < 6; round++) {
      let res;
      try {
        res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model: $('apiModel').value, max_tokens: 1500, system: rules(), tools, messages: msgs }),
        });
      } catch (e) {
        if (e.name === 'AbortError') return null;
        addMsg('err', 'API에 연결하지 못했습니다. 인터넷 연결을 확인하세요. (' + e.message + ')'); return null;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { addMsg('err', `API 오류 ${res.status}: ${data?.error?.message || ''}`); return null; }
      const blocks = data.content || [];
      const said = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
      if (said) { finalText = said; addMsg('bot', said); }
      msgs.push({ role: 'assistant', content: blocks });
      if (data.stop_reason !== 'tool_use') break;
      const results = [];
      for (const b of blocks.filter(b => b.type === 'tool_use')) {
        const tool = TOOLS.find(t => t.name === b.name); onTool(b.name);
        try { const out = await tool.execute(b.input || {}); results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out).slice(0, 30000) }); }
        catch (e) { results.push({ type: 'tool_result', tool_use_id: b.id, content: 'Error: ' + e.message, is_error: true }); }
      }
      msgs.push({ role: 'user', content: results });
      $('chatLog').appendChild(status);
    }
    return finalText;
  } finally { status.remove(); }
}

async function send(text) {
  text = String(text || '').trim(); if (!text || ctl) return;
  addMsg('user', text); $('chatInput').value = ''; $('chatEx').hidden = true; if (engine === 'api' && $('apiKey').value.trim()) $('chatKey').open = false;
  ctl = new AbortController(); $('chatStop').hidden = false; $('chatSend').disabled = true;
  const names = { query_ranking: '순위 계산', area_series: '추이 불러오기', find_areas: '상권 찾기', show_metric_on_map: '새 지표를 지도에 칠하는 중' };
  const onTool = n => addMsg('tool', '· ' + (names[n] || n));
  let ans = null;
  try { ans = engine === 'artifact' ? await askArtifact(text, onTool) : await askApi(text, onTool); }
  finally {
    ctl = null; $('chatStop').hidden = true; $('chatSend').disabled = false;
    turns.push({ role: 'user', content: text });
    if (ans) turns.push({ role: 'assistant', content: ans });
  }
}

async function init() {
  K = window.SANGKWON;
  const ex = ['전체 상권 중 2021년 대비 2023년 점포수가 가장 많이 늘어난 상위 5곳은?', '골목상권 중 2025년 폐업률(close/stores)이 가장 높은 5곳은?',
    '2021년 4분기 대비 2025년 4분기, 전체 매출액 ÷ 점포 증감 수를 지도에 표시해줘', '가로수길과 경리단길북측의 매출·점포수 추이를 비교해줘', '강남구 발달상권 중 2021→2025 매출이 가장 많이 줄어든 곳은?'];
  $('chatEx').innerHTML = ex.map(e => `<button type="button">${K.esc(e)}</button>`).join('');
  $('chatEx').querySelectorAll('button').forEach(b => b.onclick = () => send(b.textContent));
  $('chatForm').onsubmit = e => { e.preventDefault(); send($('chatInput').value); };
  $('chatInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send($('chatInput').value); } });
  $('chatStop').onclick = () => ctl?.abort();
  // 엔진 고르기: claude.ai 페이지면 sample, 아니면 API 키
  if (window.claude && typeof window.claude.use === 'function') {
    try {
      sampleFn = await window.claude.use('sample');
      if (sampleFn) {
        const lim = await sampleFn.limits().catch(() => null);
        if (lim && lim.tools === undefined) sampleFn = null;
      }
    } catch (e) { sampleFn = null; }
  }
  if (sampleFn) {
    engine = 'artifact';
    $('chatStatus').textContent = 'claude.ai 계정으로 대화합니다. 처음 물을 때 사용 허락을 묻습니다.';
  } else {
    engine = 'api';
    $('chatKey').hidden = false;
    try { const k = localStorage.getItem('sk_api_key'); if (k) { $('apiKey').value = k; $('apiRemember').checked = true; }
      const m = localStorage.getItem('sk_api_model'); if (m) $('apiModel').value = m; } catch (e) {}
    if ($('apiKey').value) $('chatKey').open = false;
    $('chatStatus').textContent = '내 Claude API 키로 대화합니다.';
  }
}
if (window.SANGKWON) init(); else window.addEventListener('sangkwon-ready', init, { once: true });
// 테스트용으로 도구를 밖에서도 부를 수 있게
window.SANGKWON_TOOLS = TOOLS;
})();
