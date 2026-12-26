// 원본: term-style/scripts/diagrams/types/linear.js (ESM으로 옮기고 색 변수를 --si-* 공통 토큰으로 바꿈)
// chain(기전·경로) / procedure(번호 붙은 단계): 노드 순서대로 한 줄, 좁은 화면은 세로.
import { FS_EDGE, MARGIN, H_WRAP_W, textWidth, r1, segHitsRect, validateNodes, measureNode, drawNode, edgeColor, drawEdge } from "../core.js";

// 꺾은선을 모서리만 둥글게(반지름 r) 그리는 path. 마지막 토막은 곧은 선이라 화살촉이 선과 같은 방향을 본다.
function roundPath(pts, r = 8) {
  let d = `M${r1(pts[0][0])},${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, l1 / 2, l2 / 2);
    if (!k) continue;
    const p = [b[0] - (b[0] - a[0]) / l1 * k, b[1] - (b[1] - a[1]) / l1 * k], q = [b[0] + (c[0] - b[0]) / l2 * k, b[1] + (c[1] - b[1]) / l2 * k];
    d += ` L${r1(p[0])},${r1(p[1])} Q${r1(b[0])},${r1(b[1])} ${r1(q[0])},${r1(q[1])}`;
  }
  const z = pts[pts.length - 1];
  return d + ` L${r1(z[0])},${r1(z[1])}`;
}

// 되돌이 엣지 라벨 자리: 기본 자리(t=0)에서 앞뒤로 step씩 옮겨 가며 다른 되돌이 엣지 선을 건드리지 않는 첫 자리.
// at(t) → [x, 기준선 y], 라벨 사각형은 Canvas.text와 같은 식. 다 막히면 null.
function freeLabelSpot(label, anchor, at, range, polys, own) {
  const w = textWidth(label, FS_EDGE, true);
  for (let d = 0; d <= range; d += 4) for (const t of d ? [d, -d] : [0]) {
    const [x, y] = at(t), left = anchor === "end" ? x - w : anchor === "start" ? x : x - w / 2;
    const rc = { x: left, y: y - FS_EDGE * 0.82, w, h: FS_EDGE * 1.08 };
    if (!polys.some((pl, j) => j !== own && pl.some((q, i) => i > 0 && segHitsRect(pl[i - 1][0], pl[i - 1][1], q[0], q[1], rc, 1)))) return [x, y];
  }
  return null;
}

// 한 노드에 닿는 되돌이 엣지가 여럿이면 붙는 자리를 ARC_PORT씩 벌려 세로(가로) 다리가 겹치지 않게 한다.
const ARC_PORT = 12;
function arcPorts(arcs, idx) {
  const at = new Map();
  arcs.forEach((e, k) => { for (const end of ["from", "to"]) { const i = idx.get(e[end]); if (!at.has(i)) at.set(i, []); at.get(i).push(k + end); } });
  const off = (k, end, i) => { const l = at.get(i); return (l.indexOf(k + end) - (l.length - 1) / 2) * ARC_PORT; };
  return (k, e) => [off(k, "from", idx.get(e.from)), off(k, "to", idx.get(e.to))];
}

function layoutLinear(cv, spec, orientation, numbered) {
  const nodes = spec.nodes;
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const ms = nodes.map((n) => measureNode(n));
  const edges = spec.edges || [];
  const adjacent = edges.filter((e) => Math.abs(idx.get(e.to) - idx.get(e.from)) === 1);
  const arcs = edges.filter((e) => Math.abs(idx.get(e.to) - idx.get(e.from)) !== 1);
  // 인접 엣지 라벨 → 간격 결정
  const gapLabel = new Map();
  for (const e of adjacent) {
    const a = Math.min(idx.get(e.from), idx.get(e.to));
    const old = gapLabel.get(a);
    if (!old || textWidth(e.label || "", FS_EDGE, true) > textWidth(old.label || "", FS_EDGE, true)) gapLabel.set(a, e);
  }
  // 같은 두 노드를 오가는 엣지(a→b, b→a)는 한 선에 포개지지 않게 BIDI만큼 양쪽으로 벌린다.
  const keys = new Set(adjacent.map((e) => e.from + "\u0000" + e.to));
  const BIDI = 4;
  const bidiOff = (e) => (keys.has(e.to + "\u0000" + e.from) ? (idx.get(e.to) > idx.get(e.from) ? -BIDI : BIDI) : 0);
  const ports = arcPorts(arcs, idx);
  const arcStep = arcs.some((e) => e.label) ? 22 : 14;
  const pos = [];
  let extent = { w: 0, h: 0 };

  if (orientation === "h") {
    const H = Math.max(...ms.map((m) => m.h));
    // 맨 바깥 호 위에 라벨(차단 ✕면 더 높이)이 올라가므로 라벨이 있으면 그만큼 위를 더 비운다.
    const arcSpace = arcs.length ? 34 + arcStep * (arcs.length - 1) + (arcs.some((e) => e.label) ? 12 : 0) : 0;
    const top = MARGIN + (numbered ? 6 : 0) + arcSpace;
    const gapAfter = (i) => {
      const e = gapLabel.get(i);
      const lw = e && e.label ? textWidth(e.label, FS_EDGE, true) + 16 : 0;
      return Math.max(48, lw);
    };
    // 줄 감기: arc가 없고 한 줄 폭이 H_WRAP_W를 넘으면 노드를 여러 줄로 나눈다.
    // 각 줄은 왼쪽 정렬이고, 줄 끝 → 다음 줄 첫 노드는 ㄱ자 꺾인 화살표로 잇는다.
    const ROW_GAP = 46;
    const rowOf = new Array(nodes.length).fill(0);
    let x = MARGIN, row = 0, maxX = 0;
    for (let i = 0; i < nodes.length; i++) {
      if (!arcs.length && i > 0 && x + ms[i].w + MARGIN > H_WRAP_W) {
        row++;
        x = MARGIN;
      }
      rowOf[i] = row;
      pos.push({ x, y: top + row * (H + ROW_GAP), w: ms[i].w, h: H });
      x += ms[i].w;
      maxX = Math.max(maxX, x);
      if (i < nodes.length - 1) x += gapAfter(i);
    }
    extent = { w: maxX + MARGIN, h: top + row * (H + ROW_GAP) + H };
    nodes.forEach((n, i) => drawNode(cv, n, pos[i].x, pos[i].y, pos[i].w, pos[i].h, ms[i]));
    for (const e of adjacent) {
      const ia = idx.get(e.from), ib = idx.get(e.to);
      const a = pos[ia], b = pos[ib];
      const fwd = ib > ia;
      const o = bidiOff(e);
      if (rowOf[ia] === rowOf[ib]) {
        const y = a.y + a.h / 2 + o;
        const x1 = fwd ? a.x + a.w : a.x, x2 = fwd ? b.x - 2 : b.x + b.w + 2;
        // 아래로 벌린 엣지(되돌아가는 쪽)의 라벨은 선 아래에 둔다.
        drawEdge(cv, e, x1, y, x2, y, (x1 + x2) / 2, o > 0 ? y + FS_EDGE + 3 : y - 7, "middle");
      } else {
        // 줄을 건너는 엣지: 위 줄 노드 아래에서 내려와 줄 사이를 가로지른 뒤 아래 줄 노드로.
        const down = a.y < b.y;
        const sx = a.x + a.w / 2 + o, dx = b.x + b.w / 2 + o;
        const sy = down ? a.y + a.h : a.y, dy = down ? b.y - 2 : b.y + b.h + 2;
        const midY = (down ? a.y + a.h : b.y + b.h) + ROW_GAP / 2 + o;
        const kind = e.kind || "arrow", color = edgeColor(kind);
        cv.path(`M${r1(sx)},${r1(sy)} L${r1(sx)},${r1(midY)} L${r1(dx)},${r1(midY)} L${r1(dx)},${r1(dy)}`, kind === "blocked" ? "arrow" : kind, color);
        const mx = (sx + dx) / 2;
        if (kind === "blocked") cv.cross(mx, midY);
        if (e.label) cv.text(mx, o > 0 ? midY + FS_EDGE + 1 : midY - (kind === "blocked" ? 12 : 6), e.label, { fs: FS_EDGE, fill: color, bold: true, owner: "edge" });
      }
    }
    // 되돌이·건너뛰기 엣지: 위로 올라가 가로로 건너간 뒤 내려오는 둥근 ㄷ자. 예전 베지어 곡선은 넓게 건너뛸수록
    // 끝이 납작해져 화살촉(끝 접선, 세로)이 선이 들어오는 방향(거의 가로)과 어긋나 보였다.
    const polys = arcs.map((e, k) => {
      const a = pos[idx.get(e.from)], b = pos[idx.get(e.to)], [pa, pb] = ports(k, e);
      const x1 = a.x + a.w / 2 + pa, x2 = b.x + b.w / 2 + pb, y = a.y, lift = 30 + arcStep * k;
      return [[x1, y], [x1, y - lift], [x2, y - lift], [x2, y - 2]];
    });
    arcs.forEach((e, k) => {
      const pl = polys[k], [x1, my] = pl[1], x2 = pl[2][0];
      cv.path(roundPath(pl), e.kind === "blocked" ? "arrow" : e.kind, edgeColor(e.kind));
      const mx = (x1 + x2) / 2;
      if (e.kind === "blocked") cv.cross(mx, my);
      if (e.label) {
        const half = Math.max(0, (Math.abs(x2 - x1) - textWidth(e.label, FS_EDGE, true)) / 2 - 4);
        const at = (t) => [mx + t, my - (e.kind === "blocked" ? 10 : 5)];
        const [lx, ly] = freeLabelSpot(e.label, "middle", at, half, polys, k) || at(0); // 막히면 기본 자리(검사가 경고)
        cv.text(lx, ly, e.label, { fs: FS_EDGE, fill: edgeColor(e.kind), bold: true, owner: "edge" });
      }
    });
  } else {
    const W = Math.max(...ms.map((m) => m.w));
    const labelW = Math.max(0, ...adjacent.map((e) => (e.label ? textWidth(e.label, FS_EDGE, true) : 0)));
    // 되돌이 엣지는 왼쪽에 호로 그리고, 라벨은 호 바깥에 오른끝 정렬로 둔다.
    const arcLabelW = Math.max(0, ...arcs.map((e) => (e.label ? textWidth(e.label, FS_EDGE, true) + 6 : 0)));
    // 호마다 바깥 쪽 간격: 라벨 높이에 더 바깥 호의 세로 다리가 걸치면 라벨(자기 다리 왼쪽)이 들어갈 폭을 비워, 라벨이 자기 선 옆에 오게 한다.
    const ys = []; { let yy = MARGIN + (numbered ? 6 : 0); for (let i = 0; i < nodes.length; i++) { ys.push(yy); yy += ms[i].h + 40; } }
    const arcSpan = arcs.map((e, k) => { const [pa, pb] = ports(k, e), c = (i, p) => ys[i] + ms[i].h / 2 + p; return [c(idx.get(e.from), pa), c(idx.get(e.to), pb)].sort((m, n) => m - n); });
    const lifts = [];
    arcs.forEach((e, k) => {
      let l = k ? lifts[k - 1] + arcStep : 30;
      const p = k - 1;
      if (p >= 0 && arcs[p].label) {
        const mid = (arcSpan[p][0] + arcSpan[p][1]) / 2;
        if (arcSpan.some((s, j) => j > p && s[0] - FS_EDGE < mid && mid < s[1] + FS_EDGE)) l = Math.max(l, lifts[p] + textWidth(arcs[p].label, FS_EDGE, true) + 14);
      }
      lifts.push(l);
    });
    const arcSpace = arcs.length ? lifts[lifts.length - 1] + 4 + arcLabelW : 0;
    // 역방향(왼쪽으로 벌린) 엣지 라벨은 칸 가운데에서 왼쪽으로 뻗으므로, 칸 왼쪽 절반보다 길면 그만큼 민다.
    const revW = Math.max(0, ...adjacent.filter((e) => e.label && bidiOff(e) > 0).map((e) => textWidth(e.label, FS_EDGE, true) + 14 - W / 2));
    const left = MARGIN + arcSpace + revW + (numbered ? 6 : 0);
    let y = MARGIN + (numbered ? 6 : 0);
    for (let i = 0; i < nodes.length; i++) {
      pos.push({ x: left, y, w: W, h: ms[i].h });
      y += ms[i].h + (i < nodes.length - 1 ? 40 : 0);
    }
    extent = { w: left + W + (labelW ? labelW + 22 : 0) + MARGIN, h: y };
    nodes.forEach((n, i) => drawNode(cv, n, pos[i].x, pos[i].y, pos[i].w, pos[i].h, ms[i]));
    for (const e of adjacent) {
      const a = pos[idx.get(e.from)], b = pos[idx.get(e.to)];
      const fwd = idx.get(e.to) > idx.get(e.from);
      const o = bidiOff(e), x = a.x + a.w / 2 - o;
      const y1 = fwd ? a.y + a.h : a.y, y2 = fwd ? b.y - 2 : b.y + b.h + 2;
      // 같은 두 노드를 오가면 정방향은 오른쪽(라벨 오른쪽), 역방향은 왼쪽(라벨 왼쪽)으로 벌린다.
      if (o > 0) drawEdge(cv, e, x, y1, x, y2, x - 10, (y1 + y2) / 2 + 4, "end");
      else drawEdge(cv, e, x, y1, x, y2, x + 10, (y1 + y2) / 2 + 4, "start");
    }
    const polys = arcs.map((e, k) => {
      const a = pos[idx.get(e.from)], b = pos[idx.get(e.to)], [pa, pb] = ports(k, e);
      const y1 = a.y + a.h / 2 + pa, y2 = b.y + b.h / 2 + pb, x = a.x, lift = lifts[k];
      return [[x, y1], [x - lift, y1], [x - lift, y2], [x - 2, y2]];
    });
    arcs.forEach((e, k) => {
      const pl = polys[k], lx = pl[1][0], y1 = pl[0][1], y2 = pl[3][1];
      cv.path(roundPath(pl), e.kind === "blocked" ? "arrow" : e.kind, edgeColor(e.kind));
      if (e.kind === "blocked") cv.cross(lx, (y1 + y2) / 2);
      if (e.label) {
        const half = Math.max(0, Math.abs(y2 - y1) / 2 - FS_EDGE);
        // 자기 세로 다리 왼쪽이 바깥 호에 막히면 맨 바깥 호의 왼쪽(arcLabelW만큼 비워 둔 자리)으로 옮긴다.
        const at = (x0) => (t) => [x0 - (e.kind === "blocked" ? 12 : 6), (y1 + y2) / 2 + 4 + t];
        const outer = Math.min(...polys.map((q) => q[1][0]));
        const [tx, ty] = freeLabelSpot(e.label, "end", at(lx), half, polys, k) || freeLabelSpot(e.label, "end", at(outer), half, polys, k) || at(lx)(0);
        cv.text(tx, ty, e.label, { fs: FS_EDGE, fill: edgeColor(e.kind), anchor: "end", bold: true, owner: "edge" });
      }
    });
  }
  if (numbered) pos.forEach((p, i) => cv.badge(p.x + 2, p.y + 2, i + 1));
  return extent;
}

// 끝 글자(끝 괄호 제외) 받침에 맞춰 조사를 고른다. 한글이 아니면 받침 없음으로 본다(기존 출력 유지).
export function josa(word, withJong, noJong, rieulAsNo = false) {
  const c = String(word).trim().replace(/\s*\([^()]*\)$/, "").slice(-1).charCodeAt(0) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return word + noJong;
  const jong = c % 28;
  return word + (jong === 0 || (rieulAsNo && jong === 8) ? noJong : withJong);
}

function describeLinear(spec, title) {
  const byId = new Map(spec.nodes.map((n) => [n.id, n.label]));
  const steps = (spec.edges || []).map((e) => {
    const a = byId.get(e.from), b = byId.get(e.to), via = e.label ? `(${e.label})` : "";
    if (e.kind === "inhibit") return `${josa(a, "이", "가")} ${josa(b, "을", "를")} 억제${via}`;
    if (e.kind === "blocked") return `${a}에서 ${josa(b, "으로", "로", true)} 가는 경로는 차단됨${via}`;
    return `${a} → ${b}${via}`;
  });
  const lead = spec.type === "procedure" ? "단계 순서" : "진행 순서";
  return `${title} ${lead}: ${steps.join(", ")}.`;
}

const make = (numbered) => ({
  validate: validateNodes,
  layout: (cv, spec, orientation) => layoutLinear(cv, spec, orientation, numbered),
  describe: describeLinear,
  dual: () => true,
});

export default { chain: make(false), procedure: make(true) };
