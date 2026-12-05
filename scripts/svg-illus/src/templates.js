// 도해 템플릿: 매개변수 → 스펙. 사용자는 좌표 계산 없이 부품·점·함수만 적는다.
// 스펙으로 쓸 때: {"template": "functionPlot", "params": {...}, "title": "...", "legend": [...]}

const box = (x, y, w, h) => ({ x, y, w, h });

/** 상자 중심→다른 점 방향 선이 상자 테두리와 만나는 점. */
function edgePoint(b, tx, ty, pad = 2) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const sx = (b.w / 2 + pad) / Math.abs(dx || 1e-9), sy = (b.h / 2 + pad) / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return [cx + dx * s, cy + dy * s];
}

/**
 * 단면도(부품 라벨). parts: [{name, x,y,w,h, fill?:'blue'…, fillOpacity?, hatch?:true|{angle,gap}, label?:false, labelSide?:'top'|'bottom'|'left'|'right'}]
 * 라벨은 부품 바깥(기본 위·아래 번갈아)에 두고 지시선으로 잇는다. extra: 추가 요소.
 */
export function crossSection({ width = 520, height = 300, parts = [], arrows = [], extra = [], labelGap = 26 } = {}) {
  const els = [];
  parts.forEach((p, i) => {
    if (p.hatch) els.push({ type: 'hatch', x: p.x, y: p.y, w: p.w, h: p.h, px: true, ...(typeof p.hatch === 'object' ? p.hatch : {}) });
    else els.push({ type: 'rect', x: p.x, y: p.y, w: p.w, h: p.h, px: true, fill: p.fill ?? 'none', fillOpacity: p.fillOpacity ?? (p.fill ? 0.3 : undefined), stroke: p.stroke ?? 'fg', width: p.width ?? 1.2 });
  });
  // 라벨: 전체 외곽 오른쪽(또는 labelSide:'left'면 왼쪽) 세로 열에 위에서부터 늘어놓고,
  // 각 부품의 '자기 영역'(안쪽 부품에 덮이지 않는 위 가장자리 근처) 한 점으로 지시선을 긋는다.
  const L = parts.filter(p => p.label !== false);
  const minX = Math.min(...parts.map(p => p.x)), maxX = Math.max(...parts.map(p => p.x + p.w));
  const minY = Math.min(...parts.map(p => p.y)), maxY = Math.max(...parts.map(p => p.y + p.h));
  const step = Math.max(18, (maxY - minY) / Math.max(1, L.length - 1));
  const sides = { left: [], right: [] };
  for (const p of L) sides[p.labelSide === 'left' ? 'left' : 'right'].push(p);
  for (const [side, list] of Object.entries(sides)) list.forEach((p, i) => {
    const inner = Math.min(6, p.h / 2);
    const tx = side === 'right' ? p.x + p.w - 8 - i * 6 : p.x + 8 + i * 6, ty = p.y + inner;
    const at = [side === 'right' ? maxX + labelGap : minX - labelGap, minY + i * step + 4];
    els.push({ type: 'text', at, text: p.name, anchor: side === 'right' ? 'start' : 'end', size: 12, px: true, leader: [tx, ty] });
    els.push({ type: 'dot', at: [tx, ty], r: 1.8, color: 'fg', px: true, obstacle: false });
  });
  for (const a of arrows) els.push({ type: 'arrow', px: true, width: 2, ...a });
  return { width, height, elements: [...els, ...extra] };
}

/**
 * 기하 도형 + 각도. points: {A:[x,y]…}(수학 좌표, y 위로), polygons: [['A','B','C']], segments: [['A','C', {dash:true}]],
 * angles: [{at:'B', from:'A', to:'C', label:'θ', r?}], rightAngles: [{at, from, to}], pointLabels: true
 */
export function geometry({ width = 480, height = 320, points = {}, polygons = [], segments = [], angles = [], rightAngles = [], pointLabels = true, pad = 40, extra = [] } = {}) {
  const P = Object.values(points);
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((width - 2 * pad) / ((x1 - x0) || 1), (height - 2 * pad) / ((y1 - y0) || 1));
  const ox = (width - (x1 - x0) * k) / 2 - x0 * k, oy = (height + (y1 - y0) * k) / 2 + y0 * k;
  const els = [];
  for (const poly of polygons) els.push({ type: 'polygon', points: poly, fill: 'accent', fillOpacity: 0.08, stroke: 'fg', width: 1.6 });
  for (const [a, b, st] of segments) els.push({ type: 'line', from: a, to: b, ...(st || {}) });
  for (const g of angles) els.push({ type: 'arc', center: g.at, between: [g.from, g.to], r: g.r ?? 26, stroke: 'accent', width: 1.6, label: g.label, labelStyle: { color: 'accent', weight: 700 } });
  for (const g of rightAngles) {
    const c = points[g.at], u = points[g.from], v = points[g.to];
    els.push({ type: 'rightAngle', at: g.at, dir1: [u[0] - c[0], u[1] - c[1]], dir2: [v[0] - c[0], v[1] - c[1]] });
  }
  if (pointLabels) {
    const cx = xs.reduce((s, v) => s + v, 0) / P.length, cy = ys.reduce((s, v) => s + v, 0) / P.length;
    for (const [name, p] of Object.entries(points)) {
      const dx = p[0] - cx, dy = p[1] - cy, n = Math.hypot(dx, dy) || 1;
      els.push({ type: 'dot', at: name, r: 3, color: 'fg' });
      els.push({ type: 'text', at: name, text: name, italic: true, anchor: 'middle', size: 14, offset: [dx / n * 14, -dy / n * 14 + 5] });
    }
  }
  return { width, height, frame: { origin: [ox, oy], scale: k }, points, elements: [...els, ...extra] };
}

/**
 * 좌표 평면 + 함수. x:[min,max], y:[min,max], fns: [{expr:'sin(x)', label, color, domain?}],
 * points: [{at:[x,y], label}], shade: [{expr, from, to, color}](곡선과 x축 사이 음영), grid
 */
export function functionPlot({ width = 480, height = 320, x = [-5, 5], y = [-3, 3], fns = [], points = [], shade = [], grid = true, xLabel, yLabel, extra = [] } = {}) {
  const els = [];
  const series = ['accent', 'rose', 'green', 'violet'];
  for (const s of shade) els.push({ type: 'shade', ...s }); // 아래 expandShade가 다각형으로 푼다
  fns.forEach((f, i) => els.push({ type: 'curve', fn: f.expr, domain: f.domain || x, stroke: f.color || series[i % series.length], label: f.label, labelAt: f.labelAt, width: 2.2 }));
  for (const p of points) {
    els.push({ type: 'dot', at: p.at, r: 3.5, color: p.color || 'fg' });
    if (p.label) els.push({ type: 'text', at: p.at, text: p.label, offset: [6, -6] });
  }
  return { width, height, axes: { x: { min: x[0], max: x[1], label: xLabel }, y: { min: y[0], max: y[1], label: yLabel }, grid }, elements: expandShade([...els, ...extra]) };
}

import { compileFn } from './render.js';
function expandShade(els) {
  return els.map(e => {
    if (e.type !== 'shade') return e;
    const fn = compileFn(e.expr), n = 80, pts = [[e.from, 0]];
    for (let i = 0; i <= n; i++) { const x = e.from + (e.to - e.from) * i / n; pts.push([x, fn(x)]); }
    pts.push([e.to, 0]);
    return { type: 'polygon', points: pts, fill: e.color || 'accent', fillOpacity: e.opacity ?? 0.18, stroke: 'none', obstacle: false };
  });
}

/**
 * 라벨 있는 구조도(블록·흐름). nodes: [{id, text, sub?, at:[cx,cy], w?, h?, color?}], edges: [{from, to, label?, dash?}]
 * numbered: true면 노드 왼쪽 위에 번호 마커를 달고, table 행과 짝지을 수 있다.
 */
export function structure({ width = 560, height = 260, nodes = [], edges = [], numbered = false, nodeW = 120, nodeH = 46, extra = [] } = {}) {
  const els = [], B = {};
  nodes.forEach((n, i) => {
    const w = n.w ?? nodeW, h = n.h ?? nodeH, b = box(n.at[0] - w / 2, n.at[1] - h / 2, w, h); B[n.id] = b;
    const color = n.color || 'blue';
    els.push({ type: 'rect', x: b.x, y: b.y, w, h, px: true, radius: 6, fill: color + '-f', stroke: color, width: 1.1 });
    els.push({ type: 'text', at: [n.at[0], n.at[1] + (n.sub ? -2 : 4.5)], text: n.text, anchor: 'middle', weight: 700, color: color + '-t', avoid: false, px: true });
    if (n.sub) els.push({ type: 'text', at: [n.at[0], n.at[1] + 14], text: n.sub, anchor: 'middle', size: 11.5, color: color + '-t', avoid: false, px: true });
    if (numbered) els.push({ type: 'marker', at: [b.x + 2, b.y + 2], n: i + 1, px: true, fill: 'navy', textColor: 'badge-t' });
  });
  for (const e of edges) {
    const a = B[e.from], b = B[e.to];
    if (!a || !b) throw new Error(`structure: 없는 노드 ${e.from}→${e.to}`);
    const p = edgePoint(a, b.x + b.w / 2, b.y + b.h / 2), q = edgePoint(b, a.x + a.w / 2, a.y + a.h / 2, 3);
    els.push({ type: 'arrow', from: p, to: q, px: true, stroke: e.kind === 'inhibit' ? 'limit' : 'navy', width: 1.5, dash: e.dash, label: e.label, labelStyle: { size: 11.5, weight: 700, color: 'navy' } });
  }
  return { width, height, elements: [...els, ...extra] };
}

/** 단계 흐름(활동 과정 등): steps를 가로 한 줄(넘치면 줄바꿈)로 늘어놓고 화살표로 잇는다. */
export function flow({ steps = [], perRow = 4, gap = 34, nodeW = 116, nodeH = 52, numbered = true, colors } = {}) {
  const rows = Math.ceil(steps.length / perRow), width = perRow * nodeW + (perRow - 1) * gap + 48, height = rows * (nodeH + 50) + 30;
  const nodes = steps.map((s, i) => {
    const r = Math.floor(i / perRow), c = r % 2 ? perRow - 1 - (i % perRow) : i % perRow; // 지그재그
    const st = typeof s === 'string' ? { text: s } : s;
    return { id: 's' + i, ...st, at: [24 + c * (nodeW + gap) + nodeW / 2, 30 + r * (nodeH + 50) + nodeH / 2], w: nodeW, h: nodeH, color: st.color || (colors ? colors[i % colors.length] : 'blue') };
  });
  const edges = nodes.slice(1).map((n, i) => ({ from: 's' + i, to: n.id }));
  return structure({ width, height, nodes, edges, numbered });
}


// ── 공정(process) 템플릿: 단계마다 작은 실물 그림 + 번호 + 제목, 아래에 기호 띠(범례) ──
// diagram-design 규칙을 따른다: 강조색(accent)은 1~2칸, 9단계 넘으면 그림을 나눈다, 한글 폭 검사(전각 1em·그 밖 0.6em, 칸을 0.3em 넘게 넘치면 오류).
const isWide = ch => /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch);
/** diagram-design 한글 폭 예산: 전각·한글 1em, 그 밖 0.6em. */
export const koWidth = (s, size) => [...String(s)].reduce((w, ch) => w + (isWide(ch) ? 1 : 0.6), 0) * size;
function koWrap(text, maxW, size) {
  const words = String(text).split(/\s+/), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (!cur || koWidth(t, size) <= maxW) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  return lines;
}
const ABBR = /\b[A-Z][A-Z0-9]{1,}\b/g;

/**
 * steps: [{title, draw:[칸 안 px 요소(0..cellW × 0..artH)], labels:[{text, at, target}]}]
 * legend: [{draw:[(0,0)~(24,20) 안 요소], text}], accent: [단계 번호(1부터)] 최대 2개, abbr: {HRP:'horseradish peroxidase(고추냉이 과산화효소)'}
 */
export function process({ steps = [], legend = [], accent = [], abbr = {}, perRow = 2, cellW = 156, artH = 104, gap = 22, margin = 14, titleSize = 13 } = {}) {
  const errs = [];
  if (!steps.length) errs.push('process: steps가 비어 있음');
  if (steps.length > 9) errs.push(`process: 단계 ${steps.length}개 — 9개를 넘으면 그림을 둘로 나누세요`);
  if (accent.length > 2) errs.push(`process: 강조(accent)는 1~2칸만(지금 ${accent.length})`);
  const texts = [...steps.flatMap(s => [s.title, ...(s.labels || []).map(l => l.text)]), ...legend.map(l => l.text)];
  for (const t of texts) {
    for (const a of String(t).match(ABBR) || []) if (!abbr[a]) errs.push(`process: 약어 "${a}"를 abbr에 풀어 쓰세요`);
    const latin = String(t).replace(ABBR, '').match(/[A-Za-z]{3,}/g);
    if (latin) errs.push(`process: 영문 라벨 "${t}" — 한국어로 쓰거나 약어면 abbr에 넣으세요(영문 라벨 그림은 번호 대응표 필요)`);
  }
  const titleH = 2 * (titleSize + 3) + 8, cellH = artH + titleH;
  const titleLines = steps.map((s, i) => {
    const lines = koWrap(s.title, cellW - 12, titleSize);
    for (const l of lines) { const over = koWidth(l, titleSize) - (cellW - 12); if (over > 0.3 * titleSize) errs.push(`process: ${i + 1}단계 제목 "${l}"이 칸을 ${(over / titleSize).toFixed(2)}em 넘침`); }
    if (lines.length > 2) errs.push(`process: ${i + 1}단계 제목이 세 줄 이상`);
    return lines;
  });
  if (errs.length) throw new SpecError(errs);
  const rows = Math.ceil(steps.length / perRow), width = margin * 2 + perRow * cellW + (perRow - 1) * gap;
  const els = [], pos = [];
  steps.forEach((s, i) => {
    const r = Math.floor(i / perRow), c = r % 2 ? perRow - 1 - (i % perRow) : i % perRow; // 뱀 모양 순서: 화살표가 늘 짧다
    const x = margin + c * (cellW + gap), y = margin + r * (cellH + gap);
    pos.push({ x, y, r });
    const acc = accent.includes(i + 1);
    els.push({ type: 'rect', x, y, w: cellW, h: cellH, px: true, radius: 8, fill: 'none', stroke: acc ? 'accent' : 'gray', width: acc ? 1.8 : 1, obstacle: false });
    els.push({ type: 'group', at: [x, y], elements: [...(s.draw || []), ...(s.labels || []).map(l => ({ type: 'callout', size: 11.5, ...l }))] });
    titleLines[i].forEach((l, k) => els.push({ type: 'text', at: [x + cellW / 2, y + artH + 16 + k * (titleSize + 3)], text: l, anchor: 'middle', size: titleSize, weight: 700, px: true, fixed: true, avoid: false }));
    els.push({ type: 'marker', at: [x + 13, y + 13], n: i + 1, size: 12, r: 10, px: true, fill: acc ? 'accent' : 'navy', textColor: 'badge-t' });
  });
  for (let i = 1; i < pos.length; i++) { // 단계 사이 짧은 화살표
    const a = pos[i - 1], b = pos[i];
    if (a.r === b.r) { const y = a.y + artH / 2, dir = b.x > a.x ? 1 : -1, x0 = dir > 0 ? a.x + cellW + 3 : a.x - 3, x1 = dir > 0 ? b.x - 3 : b.x + cellW + 3; els.push({ type: 'arrow', from: [x0, y], to: [x1, y], px: true, stroke: 'muted', width: 1.6, obstacle: false }); }
    else { const x = a.x + cellW / 2; els.push({ type: 'arrow', from: [x, a.y + cellH + 3], to: [x, b.y - 3], px: true, stroke: 'muted', width: 1.6, obstacle: false }); }
  }
  let y = margin + rows * cellH + (rows - 1) * gap + 12;
  if (legend.length) { // 기호 띠: 작은 그림 + 이름을 가로로 흘려 놓고 넘치면 다음 줄
    const top = y, itemH = 26; let x = margin + 8, line = 0;
    const items = [];
    for (const it of legend) {
      const w = 30 + koWidth(it.text, 12) + 14;
      if (x + w > width - margin && x > margin + 8) { line++; x = margin + 8; }
      items.push({ it, x, y: top + 8 + line * itemH }); x += w;
    }
    const bandH = (line + 1) * itemH + 10;
    els.push({ type: 'rect', x: margin, y: top, w: width - margin * 2, h: bandH, px: true, radius: 6, fill: 'gray-f', stroke: 'none', obstacle: false });
    for (const { it, x, y: iy } of items) {
      els.push({ type: 'group', at: [x, iy], elements: it.draw || [] });
      els.push({ type: 'text', at: [x + 30, iy + 15], text: it.text, size: 12, px: true, fixed: true, avoid: false });
    }
    y = top + bandH;
  }
  const legendOut = Object.entries(abbr).map(([sym, desc]) => ({ sym, desc, kind: 'abbr' }));
  return { width, height: Math.ceil(y + margin), elements: els, ...(legendOut.length ? { legend: legendOut } : {}) };
}

import { cartoon } from './cartoon/scene.js';
import { SpecError } from './validate.js';
export const templates = { crossSection, geometry, functionPlot, structure, flow, cartoon, process };
