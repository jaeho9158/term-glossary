// 원본: term-style/scripts/diagrams/types/cycle.js (ESM으로 옮기고 색 변수를 --si-* 공통 토큰으로 바꿈)
// cycle: 끝이 처음으로 돌아오는 순환(탄소 순환, PDCA). 노드 3~6개를 원 위에 시계방향으로.
import { FS, LINE, MARGIN, r1, textWidth, wrap, segHitsRect, validateNodes, measureNode, drawNode } from "../core.js";

const CENTER_MAX = 110; // 가운데 글자 줄바꿈 폭
const CLEAR = 8; // 가운데 글자와 화살표·상자 사이 최소 여백

function validate(spec) {
  const errs = validateNodes(spec);
  const n = Array.isArray(spec.nodes) ? spec.nodes.length : 0;
  if (n && (n < 3 || n > 6)) errs.push(`cycle 노드는 3~6개: ${n}개`);
  if ((Array.isArray(spec.edges) ? spec.edges : []).length) errs.push("cycle은 edges를 쓰지 않음(노드 순서대로 자동 연결)");
  return errs;
}

// 상자 중심에서 (tx,ty) 쪽으로 나간 반직선이 상자 테두리와 만나는 점
function borderPoint(b, tx, ty) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
  const s = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity);
  return [cx + dx * s, cy + dy * s];
}

const rectsHit = (a, b, pad = 0) => a.x - pad < b.x + b.w && b.x < a.x + a.w + pad && a.y - pad < b.y + b.h && b.y < a.y + a.h + pad;

// 반지름 R일 때 상자 위치와 화살표 선분. 원의 중심은 (0,0) 기준.
function geometry(ms, W, H, R) {
  const n = ms.length;
  const pos = ms.map((m, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n; // 12시에서 시작, 시계방향
    return { x: R * Math.cos(a) - m.w / 2, y: R * Math.sin(a) - H / 2, w: m.w, h: H };
  });
  const segs = pos.map((a, i) => {
    const b = pos[(i + 1) % n];
    const [x1, y1] = borderPoint(a, b.x + b.w / 2, b.y + b.h / 2);
    const [x2, y2] = borderPoint(b, a.x + a.w / 2, a.y + a.h / 2);
    const L = Math.hypot(x2 - x1, y2 - y1), k = (L - 3) / L; // 머리가 상자에 묻히지 않게
    return [x1, y1, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k];
  });
  return { pos, segs };
}

// 원 위에서 상자 i를 빠져나오는 각도(테두리+2px)와 상자 i+1에 닿기 직전 각도(테두리+3px, 화살촉이 1px 더 나가 2px 띄움).
function arcSpans(pos, R) {
  const n = pos.length, out = [];
  const inBox = (b, t, pad) => { const x = R * Math.cos(t), y = R * Math.sin(t); return x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad; };
  // 원과 (pad만큼 부풀린) 상자 테두리의 교점이 모서리에서 CORNER 안이면 그 변을 따라 모서리에서 CORNER만큼 떨어진 곳으로 옮긴다.
  const CORNER = 9;
  const offCorner = (b, t, pad) => {
    let x = R * Math.cos(t), y = R * Math.sin(t);
    const x0 = b.x - pad, x1 = b.x + b.w + pad, y0 = b.y - pad, y1 = b.y + b.h + pad;
    const onV = Math.min(Math.abs(x - x0), Math.abs(x - x1)) < Math.min(Math.abs(y - y0), Math.abs(y - y1)); // 왼쪽·오른쪽 변
    if (onV) y = Math.min(Math.max(y, y0 + CORNER), y1 - CORNER); else x = Math.min(Math.max(x, x0 + CORNER), x1 - CORNER);
    return [x, y];
  };
  for (let i = 0; i < n; i++) {
    const t0 = -Math.PI / 2 + (2 * Math.PI * i) / n, t1 = t0 + (2 * Math.PI) / n, a = pos[i], b = pos[(i + 1) % n];
    let lo = t0, hi = t1;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (inBox(a, m, 2)) lo = m; else hi = m; }
    const s0 = hi;
    lo = s0; hi = t1;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (inBox(b, m, 2.5)) hi = m; else lo = m; }
    out.push([offCorner(a, s0, 2), offCorner(b, lo, 2.5)]);
  }
  return out;
}

// 가운데 글자 줄들의 사각형(Canvas.text가 기록하는 것과 같은 식). 원 중심 (0,0) 기준.
function centerRects(lines) {
  const y0 = 5 - ((lines.length - 1) * LINE) / 2;
  return lines.map((l, k) => {
    const w = textWidth(l, FS, true);
    return { x: -w / 2, y: y0 + k * LINE - FS * 0.82, w, h: FS * 1.08, label: l, base: y0 + k * LINE };
  });
}

// 휴대폰판("v"): 노드를 한 열로 쌓고 아래 화살표로 잇는다. 마지막 → 처음의 되돌림은 오른쪽 옆 길로
// 올라가는 화살표, 가운데 글자는 맨 위로. 폭은 본문 컬럼(343px)에 1:1로 맞춰 글자가 줄지 않는다.
const PHONE_W = 343, STACK_GAP = 28, LANE = 22, PHONE_TEXT_MAX = 190;

function layoutPhone(cv, spec) {
  const nodes = spec.nodes, n = nodes.length;
  const ms = nodes.map((nd) => measureNode(nd, PHONE_TEXT_MAX));
  const W = Math.max(...ms.map((m) => m.w));
  const x0 = Math.round((PHONE_W - (W + LANE)) / 2), xr = x0 + W;
  let y = MARGIN;
  if (spec.center) {
    const lines = wrap(spec.center, PHONE_W - MARGIN * 2, FS, true);
    for (const l of lines) { y += FS; cv.text(PHONE_W / 2, y, l, { fs: FS, bold: true, fill: "var(--si-general)", owner: "center" }); y += LINE - FS; }
    y += 10;
  }
  const pos = nodes.map((nd, i) => {
    const p = { x: x0, y, w: W, h: ms[i].h };
    y += ms[i].h + STACK_GAP;
    return p;
  });
  nodes.forEach((nd, i) => drawNode(cv, nd, pos[i].x, pos[i].y, pos[i].w, pos[i].h, ms[i]));
  for (let i = 0; i < n - 1; i++) {
    const cx = x0 + W / 2;
    cv.line(cx, pos[i].y + pos[i].h, cx, pos[i + 1].y - 2, "arrow");
  }
  const a = pos[n - 1], b = pos[0], lx = xr + LANE * 0.55;
  cv.path(`M${r1(xr)},${r1(a.y + a.h / 2)} H${r1(lx)} V${r1(b.y + b.h / 2)} H${r1(xr + 3)}`, "arrow");
  return { w: PHONE_W, h: y - STACK_GAP + MARGIN };
}

function layout(cv, spec, orientation = "h") {
  if (orientation === "v") return layoutPhone(cv, spec);
  const nodes = spec.nodes, n = nodes.length;
  const ms = nodes.map((nd) => measureNode(nd));
  const W = Math.max(...ms.map((m) => m.w)), H = Math.max(...ms.map((m) => m.h));
  // 이웃 상자 중심 거리(현의 길이)가 상자 대각선 + 40px 이상이 되게 반지름을 잡는다.
  let R = Math.max(80, (Math.hypot(W, H) + 40) / (2 * Math.sin(Math.PI / n)));
  const lines = spec.center ? wrap(spec.center, CENTER_MAX, FS, true) : [];
  const crs = centerRects(lines);
  if (crs.length) {
    // 화살표는 이웃 상자 중심을 잇는 현 위에 있고, 현은 중심에서 R·cos(π/n) 떨어져 있다.
    const bw = Math.max(...crs.map((r) => r.w)), bh = crs[crs.length - 1].y + crs[crs.length - 1].h - crs[0].y;
    R = Math.max(R, (Math.hypot(bw / 2, bh / 2) + CLEAR) / Math.cos(Math.PI / n));
    // 그래도 상자나 화살표에 닿으면(상자가 넓거나 높을 때) 닿지 않을 때까지 키운다.
    const touches = (g) => crs.some((c) => g.pos.some((b) => rectsHit(c, b, CLEAR)) || g.segs.some((s) => segHitsRect(...s, c, CLEAR)));
    for (let k = 0; k < 200 && touches(geometry(ms, W, H, R)); k++) R += 4;
  }
  const cx = MARGIN + W / 2 + R, cy = MARGIN + H / 2 + R;
  const g = geometry(ms, W, H, R);
  // 화살표는 원을 따라가는 호로 그린다. 상자 중심을 잇는 직선은 넓은 상자에서 모서리로 들고 나 화살촉이
  // 모서리에 꽂혀 보였다. 호는 이웃 상자 옆면에서 나와 다음 상자 윗면·옆면 가운데 쪽으로 들어간다.
  for (const [q0, q1] of arcSpans(g.pos, R)) {
    const p0 = [cx + q0[0], cy + q0[1]], p1 = [cx + q1[0], cy + q1[1]];
    cv.path(`M${r1(p0[0])},${r1(p0[1])} A${r1(R)},${r1(R)} 0 0 1 ${r1(p1[0])},${r1(p1[1])}`, "arrow");
  }
  nodes.forEach((nd, i) => drawNode(cv, nd, cx + g.pos[i].x, cy + g.pos[i].y, g.pos[i].w, g.pos[i].h, ms[i]));
  for (const c of crs) {
    cv.text(cx, cy + c.base, c.label, { fs: FS, bold: true, fill: "var(--si-general)", owner: "center" });
    if (g.segs.some((s) => segHitsRect(...s, c))) cv.warns.push(`화살표가 가운데 글자를 지나감: "${c.label}"`);
  }
  return { w: cx + R + W / 2 + MARGIN, h: cy + R + H / 2 + MARGIN };
}

function describe(spec, title) {
  const labels = spec.nodes.map((n) => n.label);
  return `${title} 순환: ${labels.join(" → ")} → 다시 ${labels[0]}.`;
}

export default { validate, layout, describe,
  // 가로판이 본문 컬럼(343px)보다 넓으면 휴대폰에서 줄어 글자가 작아지므로 세로판을 함께 싣는다.
  dual: (spec, hw) => hw > PHONE_W };
