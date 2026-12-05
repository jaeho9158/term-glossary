// JSON 스펙 → SVG 문자열 / HTML 조각.
import { toTspan, toHtml, symHtml, kindOf, escapeXml, plainFrac, hasFrac, richTextSvg, autoFrac, setSubScale } from './markup.js';
import { placeLabels } from './labels.js';
import { validate, SpecError, checkExpr } from './validate.js';
import { findObscured } from './obscure.js';
import { findReadability } from './readability.js';
import { DEFAULT_PALETTE, colorRef, paletteStyle, TOKENS } from './theme.js';
import { isPart, expandPart } from './parts.js';

export const FONT = "'Pretendard','Noto Sans KR','Apple SD Gothic Neo',sans-serif";
// 375px 폰에서 그림이 실제로 차지하는 폭: 화면 375 - 본문 여백·카드 패딩(실측 약 311px)
export const PHONE_VIEWPORT = 375;
export const PHONE_CONTENT = 311;
const f = n => +(+n).toFixed(1);
const DEG = Math.PI / 180;

/** 극좌표 보조: 중심 c에서 반지름 r, 각도 deg(수학 방향: 오른쪽 0°, 반시계 +)인 점. y는 위로 증가하는 좌표계 기준. */
export function polar(r, deg, c = [0, 0]) { return [c[0] + r * Math.cos(deg * DEG), c[1] + r * Math.sin(deg * DEG)]; }

export function compileFn(expr) {
  if (typeof expr === 'function') return expr;
  const err = checkExpr(expr); if (err) throw new SpecError([err]);
  const body = expr.replace(/\^/g, '**').replace(/[A-Za-z_][A-Za-z0-9_]*/g, w => (w === 'x' || w === 't') ? w : 'Math.' + w);
  // eslint-disable-next-line no-new-func
  return new Function('x', 't', `return (${body});`);
}

/** 축 범위에서 frame을 자동으로 정한다. */
function autoFrame(spec) {
  const pad = spec.axes.padding ?? 36, { x, y } = spec.axes;
  const kx = (spec.width - 2 * pad) / (x.max - x.min), ky = (spec.height - 2 * pad) / (y.max - y.min);
  return { origin: [pad - x.min * kx, spec.height - pad + y.min * ky], scale: [kx, ky] };
}

function makeCtx(spec, opts) {
  const frame = spec.frame || (spec.axes && spec.axes.x && spec.axes.y ? autoFrame(spec) : null);
  const k = frame ? (Array.isArray(frame.scale) ? frame.scale : [frame.scale, frame.scale]) : [1, 1];
  const ctx = {
    spec, opts, frame, k, id: spec.id || 'illus',
    palette: { ...DEFAULT_PALETTE, ...(spec.palette || {}) },
    segments: [], boxes: [], labels: [], markers: new Map(), clips: [], fontSizes: [], shift: null, gradN: 0,
  };
  // 사용자 좌표(frame 단위) → 픽셀. px:true 요소는 그대로.
  ctx.raw = (p, px) => {
    if (typeof p === 'string') return ctx.raw(spec.points[p], px);
    if (Array.isArray(p)) return p;
    const c = p.from !== undefined ? ctx.raw(p.from, px) : [0, 0];
    const [r, deg] = p.polar;
    if (!frame || px) return [c[0] + r * Math.cos(deg * DEG), c[1] - r * Math.sin(deg * DEG)]; // 픽셀: 화면 y 아래
    return [c[0] + r * Math.cos(deg * DEG), c[1] + r * Math.sin(deg * DEG)];
  };
  ctx.P = (p, px) => {
    const q = ctx.raw(p, px);
    if (!frame || px) return ctx.shift ? [q[0] + ctx.shift[0], q[1] + ctx.shift[1]] : q;
    return [frame.origin[0] + q[0] * k[0], frame.origin[1] - q[1] * k[1]];
  };
  ctx.len = (v, px) => (!frame || px) ? v : v * k[0];
  ctx.color = c => colorRef(c, ctx.palette);
  return ctx;
}

/** 그라데이션 채움: fill:{gradient:[색1,색2](또는 stops:[[0,색],[1,색]]), angle:0(왼->오)|90(위->아래)}. 색은 기존 토큰. */
function gradientRef(ctx, g) {
  const id = `${ctx.id}-g${ctx.gradN++}`, a = (g.angle ?? 90) * DEG, c = Math.cos(a), s = Math.sin(a);
  const stops = g.stops || g.gradient.map((col, i, arr) => [i / Math.max(1, arr.length - 1), col]);
  ctx.clips.push(`<linearGradient id="${id}" x1="${f(0.5 - c / 2)}" y1="${f(0.5 - s / 2)}" x2="${f(0.5 + c / 2)}" y2="${f(0.5 + s / 2)}">`
    + stops.map(([o, col]) => `<stop offset="${o}" style="stop-color:${ctx.color(col)}"${g.opacity !== undefined ? ` stop-opacity="${g.opacity}"` : ''}/>`).join('') + '</linearGradient>');
  return `url(#${id})`;
}

function styleOf(ctx, el, def = {}) {
  const stroke = el.stroke ?? el.color ?? def.stroke ?? 'fg';
  const fill = el.fill ?? def.fill ?? 'none';
  const st = [];
  st.push(`stroke:${stroke === 'none' ? 'none' : ctx.color(stroke)}`);
  st.push(`fill:${fill === 'none' ? 'none' : (fill && typeof fill === 'object') ? gradientRef(ctx, fill) : ctx.color(fill)}`);
  let a = `style="${st.join(';')}" stroke-width="${el.width ?? def.width ?? 1.6}"`;
  if (el.dash) a += ` stroke-dasharray="${Array.isArray(el.dash) ? el.dash.join(' ') : el.dash === true ? '6 4' : el.dash}"`;
  if (el.opacity !== undefined) a += ` opacity="${el.opacity}"`;
  if (el.fillOpacity !== undefined) a += ` fill-opacity="${el.fillOpacity}"`;
  if (el.class) a += ` class="${escapeXml(el.class)}"`;
  return a;
}

function arrowMarker(ctx, color, head) {
  const key = (color || 'fg') + (head && head !== 1 ? '|' + head : ''); // head: 화살촉 배율(짧은 화살표가 뭉치지 않게 0.5~)
  if (!ctx.markers.has(key)) ctx.markers.set(key, `${ctx.id}-ar${ctx.markers.size ? '-' + ctx.markers.size : ''}`);
  return ctx.markers.get(key);
}
function arrowAttrs(ctx, el, defEnd) {
  const ends = el.arrow ?? (defEnd ? 'end' : null);
  if (!ends) return '';
  const id = arrowMarker(ctx, el.stroke ?? el.color ?? 'fg', el.head);
  let a = '';
  if (ends === 'end' || ends === 'both') a += ` marker-end="url(#${id})"`;
  if (ends === 'start' || ends === 'both') a += ` marker-start="url(#${id})"`;
  return a;
}
const pts = ps => ps.map(p => f(p[0]) + ',' + f(p[1])).join(' ');
function addPath(ctx, ps, closed, el) {
  if (el.obstacle === false) return;
  for (let i = 1; i < ps.length; i++) ctx.segments.push([...ps[i - 1], ...ps[i]]);
  if (closed) ctx.segments.push([...ps[ps.length - 1], ...ps[0]]);
}

function addLabel(ctx, at, text, o = {}) {
  const L = {
    x: at[0] + (o.offset?.[0] || 0), y: at[1] + (o.offset?.[1] || 0), text: ctx.spec.autoFrac ? autoFrac(String(text)) : String(text),
    size: o.size ?? 13, anchor: o.anchor ?? 'start', fixed: !!o.fixed,
    leader: o.leader === undefined ? undefined : (o.leader === false ? false : ctx.P(o.leader, o.px)),
    weight: o.weight, color: o.color, italic: o.italic, cls: o.class, avoid: o.avoid,
  };
  ctx.labels.push(L); ctx.fontSizes.push(L.size);
  return `@@L${ctx.labels.length - 1}@@`;
}

function sampleFn(ctx, el) {
  const fn = compileFn(el.fn), [a, b] = el.domain, n = el.samples ?? 120, out = [];
  let seg = [];
  for (let i = 0; i <= n; i++) {
    const x = a + (b - a) * i / n; let y = fn(x);
    if (el.param) { const p = fn(x); seg.push(ctx.P(p, el.px)); continue; } // fn이 [x,y]를 돌려주는 매개 곡선
    const clip = el.clipY || (ctx.spec.axes?.y ? [ctx.spec.axes.y.min, ctx.spec.axes.y.max] : null);
    if (!Number.isFinite(y) || (clip && (y < clip[0] - 1e-9 || y > clip[1] + 1e-9))) { if (seg.length > 1) out.push(seg); seg = []; continue; }
    seg.push(ctx.P([x, y], el.px));
  }
  if (seg.length > 1) out.push(seg);
  return out;
}
function smoothPath(ps) { // Catmull-Rom → 3차 베지어
  let d = `M${f(ps[0][0])},${f(ps[0][1])}`;
  for (let i = 0; i < ps.length - 1; i++) {
    const p0 = ps[i - 1] || ps[i], p1 = ps[i], p2 = ps[i + 1], p3 = ps[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}

function smoothClosedPath(ps) { // 닫힌 Catmull-Rom 곡선(덩어리 윤곽)
  const n = ps.length; let d = `M${f(ps[0][0])},${f(ps[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = ps[(i - 1 + n) % n], p1 = ps[i], p2 = ps[(i + 1) % n], p3 = ps[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + 'Z';
}

function rectCorners(ctx, el) {
  let a, b;
  if (el.from) { a = ctx.P(el.from, el.px); b = ctx.P(el.to, el.px); }
  else if (ctx.frame && !el.px) { a = ctx.P([el.x, el.y]); b = ctx.P([el.x + el.w, el.y + el.h]); }
  else { a = ctx.P([el.x, el.y], true); b = ctx.P([el.x + el.w, el.y + el.h], true); } // repeat/inset의 shift 반영
  const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
  return { x, y, w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
}

const screenAngle = (c, p) => -Math.atan2(p[1] - c[1], p[0] - c[0]) / DEG; // 화면 좌표 → 수학 각도(도)

function drawEl(ctx, el) {
  const P = p => ctx.P(p, el.px);
  switch (el.type) {
    case 'line': case 'arrow': {
      const a = P(el.from), b = P(el.to);
      addPath(ctx, [a, b], false, el);
      let s = `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" ${styleOf(ctx, el)}${arrowAttrs(ctx, el, el.type === 'arrow')}/>`;
      if (el.label) s += addLabel(ctx, el.labelAt ? P(el.labelAt) : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], el.label, { anchor: 'middle', offset: [0, -6], ...el.labelStyle });
      return s;
    }
    case 'polyline': case 'polygon': {
      const ps = el.points.map(P), closed = el.type === 'polygon';
      addPath(ctx, ps, closed, el);
      return `<${el.type} points="${pts(ps)}" ${styleOf(ctx, el, { width: el.type === 'polyline' ? 2 : 1.2 })}${arrowAttrs(ctx, el, false)}/>`;
    }
    case 'rect': {
      const r = rectCorners(ctx, el);
      addPath(ctx, [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]], true, el);
      let s = `<rect x="${f(r.x)}" y="${f(r.y)}" width="${f(r.w)}" height="${f(r.h)}"${el.radius ? ` rx="${el.radius}"` : ''} ${styleOf(ctx, el)}/>`;
      if (el.label) s += addLabel(ctx, [r.x + r.w / 2, r.y + r.h / 2 + 4.5], el.label, { anchor: 'middle', ...el.labelStyle });
      return s;
    }
    case 'circle': case 'dot': {
      const c = P(el.center ?? el.at), r = el.type === 'dot' ? (el.r ?? 4) : ctx.len(el.r, el.px);
      const def = el.type === 'dot' ? { stroke: 'none', fill: el.color ?? 'accent' } : {};
      if (el.obstacle !== false) {
        if (r < 20) ctx.boxes.push({ x0: c[0] - r, x1: c[0] + r, y0: c[1] - r, y1: c[1] + r });
        else if (el.type === 'circle' && el.outlineObstacle) addPath(ctx, Array.from({ length: 49 }, (_, i) => [c[0] + r * Math.cos(i * 7.5 * DEG), c[1] + r * Math.sin(i * 7.5 * DEG)]), false, el);
      }
      let s = `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${f(r)}" ${styleOf(ctx, el, def)}/>`;
      if (el.label) s += addLabel(ctx, [c[0] + r + 4, c[1] - r - 2], el.label, el.labelStyle);
      return s;
    }
    case 'ellipse': {
      const c = P(el.center), rx = ctx.len(el.rx, el.px), ry = el.px || !ctx.frame ? el.ry : el.ry * ctx.k[1];
      return `<ellipse cx="${f(c[0])}" cy="${f(c[1])}" rx="${f(rx)}" ry="${f(ry)}"${el.rotate ? ` transform="rotate(${-el.rotate} ${f(c[0])} ${f(c[1])})"` : ''} ${styleOf(ctx, el)}/>`;
    }
    case 'arc': {
      const c = P(el.center), r = el.r; // 호 반지름은 항상 px
      let a0 = el.start, a1 = el.end;
      if (el.between) { a0 = screenAngle(c, P(el.between[0])); a1 = screenAngle(c, P(el.between[1])); }
      let sweep = ((a1 - a0) % 360 + 360) % 360;
      if (el.between && el.shorter !== false && sweep > 180) { [a0, a1] = [a1, a0]; sweep = 360 - sweep; }
      const p0 = [c[0] + r * Math.cos(a0 * DEG), c[1] - r * Math.sin(a0 * DEG)], p1 = [c[0] + r * Math.cos(a1 * DEG), c[1] - r * Math.sin(a1 * DEG)];
      const ps = Array.from({ length: 13 }, (_, i) => { const t = (a0 + sweep * i / 12) * DEG; return [c[0] + r * Math.cos(t), c[1] - r * Math.sin(t)]; });
      addPath(ctx, ps, false, el);
      let s = `<path d="M${f(p0[0])},${f(p0[1])} A${r},${r} 0 ${sweep > 180 ? 1 : 0} 0 ${f(p1[0])},${f(p1[1])}" ${styleOf(ctx, el)}${arrowAttrs(ctx, el, false)}/>`;
      if (el.label !== undefined) {
        const am = (a0 + sweep / 2) * DEG, lr = el.labelRadius ?? r + 14;
        s += addLabel(ctx, [c[0] + lr * Math.cos(am), c[1] - lr * Math.sin(am) + 5], el.label, { anchor: 'middle', ...el.labelStyle });
      }
      return s;
    }
    case 'rightAngle': {
      const c = P(el.at), q = el.size ?? 12;
      const unit = d => { const v = ctx.frame && !el.px ? [d[0] * ctx.k[0], -d[1] * ctx.k[1]] : d; const n = Math.hypot(...v); return [v[0] / n, v[1] / n]; };
      const u = unit(el.dir1), n = unit(el.dir2);
      const c1 = [c[0] + u[0] * q, c[1] + u[1] * q], c2 = [c1[0] + n[0] * q, c1[1] + n[1] * q], c3 = [c[0] + n[0] * q, c[1] + n[1] * q];
      return `<polyline points="${pts([c1, c2, c3])}" ${styleOf(ctx, el, { width: 1 })}/>`;
    }
    case 'curve': {
      const segs = el.fn !== undefined ? sampleFn(ctx, el) : [el.points.map(P)];
      let s = '';
      for (const ps of segs) {
        addPath(ctx, ps, false, el);
        s += el.smooth && el.closed && el.fn === undefined ? `<path d="${smoothClosedPath(ps)}" ${styleOf(ctx, el, { width: 2.2 })}/>`
          : el.smooth && el.fn === undefined ? `<path d="${smoothPath(ps)}" ${styleOf(ctx, el, { width: 2.2 })}${arrowAttrs(ctx, el, false)}/>`
          : `<polyline points="${pts(ps)}" ${styleOf(ctx, el, { width: 2.2 })}${arrowAttrs(ctx, el, false)}/>`;
      }
      if ((el.endDot || el.startDot) && segs.length) { // 궤적 끝점·시작점 표시
        const dotAt = (p, c) => `<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${el.dotR ?? 4}" style="fill:${ctx.color(c)};stroke:none"/>`;
        const dc = el.stroke ?? el.color ?? 'fg';
        if (el.endDot) { const l = segs[segs.length - 1]; s += dotAt(l[l.length - 1], dc); }
        if (el.startDot) s += dotAt(segs[0][0], dc);
      }
      if (el.label && segs.length) {
        const last = segs[segs.length - 1], p = el.labelAt ? P(el.labelAt) : last[last.length - 1];
        s += addLabel(ctx, el.labelAt ? p : [p[0] + 6, p[1] + 4], el.label, { color: el.stroke ?? el.color, ...el.labelStyle });
      }
      return s;
    }
    case 'hatch': { // 단면 빗금: 영역 안을 일정 간격 사선으로 채운다(clipPath)
      const poly = el.points ? el.points.map(P) : (() => { const r = rectCorners(ctx, el); return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]; })();
      const cid = `${ctx.id}-clip${ctx.clips.length}`;
      ctx.clips.push(`<clipPath id="${cid}"><polygon points="${pts(poly)}"/></clipPath>`);
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const ang = (el.angle ?? 45) * DEG, gap = el.gap ?? 7, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2 + gap;
      const d = [Math.cos(ang), -Math.sin(ang)], nrm = [-d[1], d[0]];
      let lines = '';
      for (let t = -R; t <= R; t += gap) {
        const m = [cx + nrm[0] * t, cy + nrm[1] * t];
        lines += `M${f(m[0] - d[0] * R)},${f(m[1] - d[1] * R)}L${f(m[0] + d[0] * R)},${f(m[1] + d[1] * R)}`;
      }
      let s = `<path d="${lines}" clip-path="url(#${cid})" ${styleOf(ctx, { ...el, dash: undefined }, { width: 0.9 })}/>`;
      if (el.outline !== false) { s += `<polygon points="${pts(poly)}" ${styleOf(ctx, { stroke: el.stroke, width: el.outlineWidth ?? 1.4 })}/>`; addPath(ctx, poly, true, el); }
      return s;
    }
    case 'text':
      return addLabel(ctx, P(el.at), el.text, el);
    case 'marker': { // 대응표 번호 마커
      const c = P(el.at), r = el.r ?? 9;
      ctx.boxes.push({ x0: c[0] - r, x1: c[0] + r, y0: c[1] - r, y1: c[1] + r }); ctx.fontSizes.push(el.size ?? 11);
      let s = `<g class="si-marker"><circle cx="${f(c[0])}" cy="${f(c[1])}" r="${r}" style="fill:${ctx.color(el.fill ?? 'accent')};stroke:none"/>`
        + `<text x="${f(c[0])}" y="${f(c[1] + 4)}" text-anchor="middle" font-size="${el.size ?? 11}" font-weight="700" style="fill:${ctx.color(el.textColor ?? 'bg')}">${escapeXml(el.n)}</text></g>`;
      if (el.target) { const t = P(el.target); s = `<line x1="${f(c[0])}" y1="${f(c[1])}" x2="${f(t[0])}" y2="${f(t[1])}" style="stroke:currentColor" stroke-opacity="0.55" stroke-width="0.8"/>` + s; ctx.segments.push([...c, ...t]); }
      return s;
    }
    case 'dimension': // 치수선·반지름선: 양끝 화살표 가는 선 + 라벨
      return drawEl(ctx, { ...el, type: 'arrow', arrow: el.arrow ?? 'both', width: el.width ?? 1.1, labelStyle: { offset: [0, -5], ...el.labelStyle } });
    case 'waves': { // 같은 중심의 점선 동심원(파면). radii는 frame 단위, 바깥일수록 옅게
      const n = el.radii.length;
      return `<g>${el.radii.map((r, i) => drawEl(ctx, { type: 'circle', center: el.center, r, px: el.px, dash: el.dash ?? '4 4', stroke: el.stroke ?? el.color ?? 'accent',
        width: el.width ?? 1.2, opacity: +(1 - 0.55 * i / Math.max(1, n - 1)).toFixed(2), obstacle: false })).join('')}</g>`;
    }
    case 'inset': { // 확대 원: 원본 위치의 작은 원(source)과 큰 원(center,r)을 접선으로 잇고, 안에 elements를 center 기준 px 좌표로 그린다
      const c = ctx.P(el.center, true), r = el.r, id = `${ctx.id}-clip${ctx.clips.length}`;
      ctx.clips.push(`<clipPath id="${id}"><circle cx="${f(c[0])}" cy="${f(c[1])}" r="${r}"/></clipPath>`);
      let s = '';
      if (el.source) {
        const sc = ctx.P(el.source.center, el.px), sr = el.source.r, dx = c[0] - sc[0], dy = c[1] - sc[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        for (const k of [1, -1]) s += `<line x1="${f(sc[0] + nx * sr * k)}" y1="${f(sc[1] + ny * sr * k)}" x2="${f(c[0] + nx * r * k)}" y2="${f(c[1] + ny * r * k)}" style="stroke:currentColor" stroke-opacity="0.4" stroke-width="1" stroke-dasharray="4 3"/>`;
        ctx.boxes.push({ x0: sc[0] - sr, x1: sc[0] + sr, y0: sc[1] - sr, y1: sc[1] + sr });
        s += `<circle cx="${f(sc[0])}" cy="${f(sc[1])}" r="${sr}" ${styleOf(ctx, { stroke: 'fg', width: 1.4, dash: '3 2' })}/>`;
      }
      s += `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${r}" ${styleOf(ctx, { stroke: 'fg', fill: el.fill ?? 'bg', width: 2 })}/>`;
      const old = ctx.shift; ctx.shift = [c[0], c[1]];
      const inner = el.elements.map(e => drawEl(ctx, { ...e, px: true })).join('');
      ctx.shift = old;
      for (let a = 0; a < 360; a += 20) ctx.segments.push([c[0] + r * Math.cos(a * DEG), c[1] + r * Math.sin(a * DEG), c[0] + r * Math.cos((a + 20) * DEG), c[1] + r * Math.sin((a + 20) * DEG)]);
      return s + `<g clip-path="url(#${id})">${inner}</g>`;
    }
    case 'repeat': { // 반복 배치: element를 step만큼 밀며 count번(또는 cols x rows, rowStep), 또는 rotate:{center,angles}로 돌려 가며
      const base = { ...el.element, px: true };
      if (el.rotate) {
        const c = ctx.P(el.rotate.center, true);
        return el.rotate.angles.map(a => `<g transform="rotate(${a} ${f(c[0])} ${f(c[1])})">${drawEl(ctx, base)}</g>`).join('');
      }
      const cols = el.cols ?? el.count ?? 1, rows = el.rows ?? 1, [dx, dy] = el.step ?? [20, 0], [rx, ry] = el.rowStep ?? [0, 20], old = ctx.shift;
      const o = old || [0, 0];
      let s = '';
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        ctx.shift = [o[0] + i * dx + j * rx, o[1] + i * dy + j * ry];
        s += drawEl(ctx, base);
      }
      ctx.shift = old;
      return s;
    }
    case 'path':
      return `<path d="${escapeXml(ctx.shiftPaths && ctx.shift ? shiftPath(el.d, ctx.shift) : el.d)}" ${styleOf(ctx, el)}${arrowAttrs(ctx, el, false)}/>`;
    case 'group': {
      // at:[dx,dy]를 주면 안쪽 요소를 그만큼 옮긴다(px 좌표, path의 d도 절대 좌표만 옮김). 공정 템플릿의 칸별 그림용.
      const old = ctx.shift, oldP = ctx.shiftPaths;
      if (el.at) { ctx.shift = [(old?.[0] || 0) + el.at[0], (old?.[1] || 0) + el.at[1]]; ctx.shiftPaths = true; }
      const inner = el.elements.map(e => drawEl(ctx, { px: el.at ? true : el.px, ...e })).join('');
      ctx.shift = old; ctx.shiftPaths = oldP;
      return `<g${el.transform ? ` transform="${escapeXml(el.transform)}"` : ''}${el.opacity !== undefined ? ` opacity="${el.opacity}"` : ''}>${inner}</g>`;
    }
  }
  if (isPart(el.type)) return expandPart(el, ctx.opts).map(e => drawEl(ctx, e)).join('');
  return '';
}

/** path d의 절대 좌표 명령(M L C Q S T H V A)만 (dx,dy)만큼 옮긴다. 소문자(상대) 명령은 그대로. */
export function shiftPath(d, [dx, dy]) {
  const toks = String(d).match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  let cmd = '', k = 0;
  return toks.map(t => {
    if (/[a-zA-Z]/.test(t)) { cmd = t; k = 0; return t; }
    const v = +t, i = k++;
    if (cmd !== cmd.toUpperCase()) return t;
    if (cmd === 'H') return f(v + dx);
    if (cmd === 'V') return f(v + dy);
    if (cmd === 'A') { const j = i % 7; return j === 5 ? f(v + dx) : j === 6 ? f(v + dy) : t; }
    return f(v + (i % 2 ? dy : dx));
  }).join(' ');
}

function niceStep(span) { const r = span / 8, p = 10 ** Math.floor(Math.log10(r)), m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
const fmtTick = v => { const s = +v.toFixed(6); return String(s).replace('-', '−'); };

function drawAxes(ctx) {
  const A = ctx.spec.axes; if (!A || !ctx.frame) return '';
  let s = '<g class="si-axes">';
  const xr = A.x || { min: -5, max: 5 }, yr = A.y || { min: -5, max: 5 };
  const P = p => ctx.P(p);
  const ax0 = Math.min(Math.max(0, yr.min), yr.max), ay0 = Math.min(Math.max(0, xr.min), xr.max); // 축이 지나는 값
  const fid = arrowMarker(ctx, 'fg');
  const grid = A.grid;
  for (const [dir, r] of [['x', xr], ['y', yr]]) {
    if (r.ticks === false && !grid) continue;
    const step = r.step ?? niceStep(r.max - r.min);
    for (let v = Math.ceil(r.min / step) * step; v <= r.max + 1e-9; v += step) {
      if (Math.abs(v) < 1e-9 && r.zeroLabel !== true) { if (grid) {} else continue; }
      const p = dir === 'x' ? P([v, ax0]) : P([ay0, v]);
      if (grid) {
        const a = dir === 'x' ? P([v, yr.min]) : P([xr.min, v]), b = dir === 'x' ? P([v, yr.max]) : P([xr.max, v]);
        s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" style="stroke:currentColor" stroke-opacity="0.12" stroke-width="1"/>`;
      }
      if (r.ticks === false || Math.abs(v) < 1e-9 && r.zeroLabel !== true) continue;
      s += dir === 'x' ? `<line x1="${f(p[0])}" y1="${f(p[1] - 3)}" x2="${f(p[0])}" y2="${f(p[1] + 3)}" style="stroke:currentColor" stroke-width="1"/>`
        : `<line x1="${f(p[0] - 3)}" y1="${f(p[1])}" x2="${f(p[0] + 3)}" y2="${f(p[1])}" style="stroke:currentColor" stroke-width="1"/>`;
      s += addLabel(ctx, dir === 'x' ? [p[0], p[1] + 16] : [p[0] - 6, p[1] + 4], fmtTick(v), { size: A.fontSize ?? 11, anchor: dir === 'x' ? 'middle' : 'end', color: 'muted', fixed: true, avoid: false });
    }
  }
  const xa = P([xr.min, ax0]), xb = P([xr.max, ax0]), ya = P([ay0, yr.min]), yb = P([ay0, yr.max]);
  s += `<line x1="${f(xa[0])}" y1="${f(xa[1])}" x2="${f(xb[0] + 8)}" y2="${f(xb[1])}" style="stroke:currentColor" stroke-width="1.3" marker-end="url(#${fid})"/>`;
  s += `<line x1="${f(ya[0])}" y1="${f(ya[1])}" x2="${f(yb[0])}" y2="${f(yb[1] - 8)}" style="stroke:currentColor" stroke-width="1.3" marker-end="url(#${fid})"/>`;
  ctx.segments.push([xa[0], xa[1], xb[0] + 8, xb[1]], [ya[0], ya[1], yb[0], yb[1] - 8]);
  s += addLabel(ctx, [xb[0] + 4, xb[1] + 18], xr.label ?? 'x', { italic: xr.label === undefined, anchor: 'end' });
  s += addLabel(ctx, [yb[0] + 10, yb[1] + 4], yr.label ?? 'y', { italic: yr.label === undefined });
  return s + '</g>';
}

function labelSvg(ctx, L) {
  let a = `x="${f(L.x)}" y="${f(L.y)}"`;
  if (L.anchor !== 'start') a += ` text-anchor="${L.anchor}"`;
  if (L.size !== 13) a += ` font-size="${L.size}"`;
  if (L.weight) a += ` font-weight="${L.weight}"`;
  if (L.italic) a += ` font-style="italic"`;
  if (L.color && L.color !== 'fg') a += ` style="fill:${ctx.color(L.color)}"`;
  if (L.cls) a += ` class="${escapeXml(L.cls)}"`;
  if (hasFrac(L.text)) { // 진짜 분수: <g>로 분자·가로선·분모를 배치
    const attrs = a.replace(/^x="[^"]*" y="[^"]*"/, '').replace(/ text-anchor="[^"]*"/, '').replace(/ font-size="[^"]*"/, '');
    return richTextSvg(L.x, L.y, L.text, { size: L.size, anchor: L.anchor, attrs, color: L.color && L.color !== 'fg' ? ctx.color(L.color) : 'currentColor', measure: ctx.opts.measureText });
  }
  return `<text ${a}>${toTspan(L.text)}</text>`;
}

/** 템플릿 스펙({template, params})을 풀어 낸다. */
export function resolveSpec(spec, templates) {
  if (spec && spec.template) {
    const t = templates?.[spec.template];
    if (!t) throw new SpecError([`template: 알 수 없는 템플릿 "${spec.template}"`]);
    const { template, params, ...rest } = spec;
    return { ...t(params || {}), ...rest };
  }
  return spec;
}

/**
 * 요소 목록만 그린다(도식 위에 얹는 overlay에도 쓴다).
 * spec: {width,height,elements,frame?,axes?,points?,palette?,id?}
 * extra: 라벨이 피해야 할 기존 장애물 {segments, boxes}
 */
export function renderBody(spec, opts = {}, extra = {}) {
  const ctx = makeCtx(spec, opts);
  let body = drawAxes(ctx) + (spec.elements || []).map(el => drawEl(ctx, el)).join('');
  const res = placeLabels(ctx.labels, { segments: [...ctx.segments, ...(extra.segments || [])], boxes: [...ctx.boxes, ...(extra.boxes || [])] }, spec.width, spec.height,
    { measureText: opts.measureText, avoid: spec.avoidOverlap, leaderMin: spec.leaderMin, checkLeaders: !opts.legacyLeaders });
  const leaders = res.leaders.map(([x1, y1, x2, y2]) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" class="si-leader" style="stroke:currentColor" stroke-opacity="0.55" stroke-width="0.8"/>`).join('');
  body = body.replace(/@@L(\d+)@@/g, (_, i) => labelSvg(ctx, ctx.labels[i]));
  if (opts.strict && res.unresolved.length) throw new SpecError(res.unresolved.map(u => `라벨 겹침 미해결: "${u.text}" (${u.why})`));
  const defs = [...ctx.markers].map(([k, id]) => { const [c, h] = k.split('|'), m = h ? +(7 * h).toFixed(2) : 7; return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${m}" markerHeight="${m}" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" style="fill:${ctx.color(c)}"/></marker>`; }).join('') + ctx.clips.join('');
  return { defs, leaders, body, ctx, report: { labels: ctx.labels.length, collisionsBefore: res.collisionsBefore, unresolved: res.unresolved } };
}

/**
 * 스펙 → {svg, report}. opts: {measureText(text, size)→px, embedStyle:boolean, strict:boolean, templates}
 * strict(기본 false)면 해결하지 못한 라벨 겹침이 있을 때 오류를 던진다.
 */
export function renderSVG(spec, opts = {}) {
  spec = resolveSpec(spec, opts.templates);
  setSubScale(spec.subScale ?? 0.72);
  const errs = validate(spec);
  if (errs.length) throw new SpecError(errs);
  const W = spec.width, H = spec.height;
  const { defs, leaders, body, ctx, report } = renderBody(spec, opts);
  // 휴대폰 가독성: 375px 화면에서 그림 폭은 min(W,311)이므로 글자는 size*min(1,311/W)px로 보인다
  const pscale = Math.min(1, PHONE_CONTENT / W), minSize = ctx.fontSizes.length ? Math.min(...ctx.fontSizes) : null;
  report.minFontPhone = minSize === null ? null : +(minSize * pscale).toFixed(2);
  const phoneMin = opts.phoneMin ?? spec.phoneMin;
  if (phoneMin && report.minFontPhone !== null && report.minFontPhone < phoneMin)
    throw new SpecError([`휴대폰 가독성: 375px 폰에서 최소 글자 ${report.minFontPhone}px < ${phoneMin}px (가장 작은 글자 ${minSize}, 가로 ${W}). 가로를 줄이거나 글자를 키우세요.`]);
  const title = spec.title ?? '';
  const style = opts.embedStyle ? `<style>${embeddedCss()}</style>` : '';
  const pal = spec.palette ? paletteStyle(spec.palette) : '';
  const svg = `<svg class="si si-illus" viewBox="0 0 ${W} ${H}" style="max-width:${W}px;color:var(--si-ink,var(--text,#1f2328))${pal}" xmlns="http://www.w3.org/2000/svg" role="img"${title ? ` aria-label="${escapeXml(plainFrac(title))}"` : ''} font-family="${FONT}" font-size="13" fill="currentColor">`
    + `${spec.desc ? `<desc>${escapeXml(plainFrac(spec.desc))}</desc>` : ''}${style}<defs>${defs}</defs>${leaders}${body}</svg>`;
  report.obscured = findObscured(svg);
  report.readability = findReadability(svg);
  if (opts.strictObscured && report.obscured.length) throw new SpecError(report.obscured.map(o => `글자 가림: "${o.text}" (${o.by}, ${o.why})`));
  return { svg, report };
}

function embeddedCss() {
  const d = Object.entries(TOKENS.dark).map(([k, v]) => `--si-${k}:${v};`).join('');
  return `@media (prefers-color-scheme: dark){svg.si{${d}}}`;
}

export const render = (spec, opts) => renderSVG(spec, opts).svg;

/** 기호 설명 범례 <dl>. 항목: {sym, desc, kind?}. desc는 첨자 마크업을 HTML로 바꾼다. 기호 없는 항목은 주석 문단. */
export function legendHTML(items = []) {
  if (!items || !items.length) return '';
  const rows = items.filter(it => it.sym), notes = items.filter(it => !it.sym);
  let h = '';
  if (rows.length) h += '<dl class="si-legend">' + rows.map(it => {
    const k = kindOf(it.sym, it.kind);
    return `<div data-kind="${k}"><dt>${symHtml(it.sym, k)}</dt><dd>${toHtml(it.desc)}</dd></div>`;
  }).join('') + '</dl>';
  h += notes.map(it => `<p class="si-note">${toHtml(it.desc)}</p>`).join('');
  return h;
}

/** 대응표(영-한 등). table: {columns?:[...], rows:[[...]], numbered?:true, caption?}. numbered면 앞에 번호 열(그림의 marker n과 대응). */
export function tableHTML(table) {
  if (!table || !table.rows?.length) return '';
  const cols = table.columns || [];
  const head = table.numbered && cols.length ? ['번호', ...cols] : cols;
  const th = head.length ? '<thead><tr>' + head.map(c => `<th scope="col">${toHtml(c)}</th>`).join('') + '</tr></thead>' : '';
  const tb = table.rows.map((r, i) => '<tr>' + (table.numbered ? `<td class="si-num"><span class="si-badge">${i + 1}</span></td>` : '')
    + r.map(c => `<td>${toHtml(c)}</td>`).join('') + '</tr>').join('');
  return `<div class="si-table-wrap"><table class="si-table">${table.caption ? `<caption>${toHtml(table.caption)}</caption>` : ''}${th}<tbody>${tb}</tbody></table></div>`;
}

/**
 * 공통 figure 마크업(도식·도해 같은 구조).
 * <figure class="si-figure [si-dual]" data-kind data-type id>
 *   <div class="si-frame">svg…</div>
 *   <figcaption><span class="si-caption"/> <dl class="si-legend"/> <p class="si-note"/> <div class="si-table-wrap"/> <span class="si-credit"/></figcaption>
 * </figure>
 */
export function figureHTML({ svgs = [], caption, legend, table, credit, license, kind = 'illus', type, id, dual = false }) {
  const cr = [credit, license].filter(Boolean).map(toHtml).join(' · ');
  const parts = (caption ? `<span class="si-caption">${toHtml(caption)}</span>` : '') + legendHTML(legend) + tableHTML(table)
    + (cr ? `<span class="si-credit">${cr}</span>` : '');
  return `<figure class="si-figure${dual ? ' si-dual' : ''}" data-kind="${kind}"${type ? ` data-type="${escapeXml(type)}"` : ''}${id ? ` id="fig-${escapeXml(id)}"` : ''}>`
    + `<div class="si-frame">${svgs.join('')}</div>${parts ? `<figcaption>${parts}</figcaption>` : ''}</figure>`;
}

/** 도해 스펙 → figure HTML 조각. */
export function renderHTML(spec, opts = {}) {
  spec = resolveSpec(spec, opts.templates);
  const { svg, report } = renderSVG(spec, opts);
  const html = figureHTML({ svgs: [svg], caption: spec.caption ?? spec.title, legend: spec.legend, table: spec.table,
    credit: spec.credit, license: spec.license, kind: 'illus', type: spec.template || spec.kind, id: spec.id });
  return opts.withReport ? { html, report } : html;
}
