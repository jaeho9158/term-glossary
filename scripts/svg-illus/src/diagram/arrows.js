// 도식 화살표 기하 검사: 렌더된 SVG의 marker 달린 선(line·path)을 꺾은선으로 펴서
// 상자(cv.boxes)·글자(cv.texts)·보기 영역과 대 본다. 결과는 경고 문자열 배열(도식 warnings에 합쳐져 --strict에서 오류).
//  arrow-tiny        전체 길이가 화살촉(9px)보다 짧음(머리만 보이거나 0)
//  head-over-bend    꺾인 화살표의 마지막 토막이 화살촉보다 짧아 머리가 모서리에 걸침
//  head-misaligned   곡선 끝 접선(화살촉 방향)과 마지막 9px 진행 방향이 25° 넘게 어긋남
//  head-gap          화살촉 끝이 가리키는 상자 테두리에서 2.5px 넘게 떨어짐
//  head-buried       화살촉 끝이 상자 안으로 2px 넘게 들어감
//  through-box       출발·도착 상자가 아닌 상자를 지나감
//  through-label     글자 위를 지나감(엣지 라벨이 자기 화살표에 얹힌 경우 포함)
//  arrows-overlap    출발점이 다른 두 화살표가 같은 직선 위에서 6px 넘게 겹침
//  off-canvas        선이나 화살촉이 보기 영역 밖으로 나감
import { flattenPath, attrs, num } from '../obscure.js';

export const HEAD = 9; // core.js Canvas.marker('ar'): markerWidth 9, refX 8 → 끝점보다 1px 더 나간다

const segHit = (x1, y1, x2, y2, r) => { // Liang–Barsky, r={x,y,w,h}
  const p = [-(x2 - x1), x2 - x1, -(y2 - y1), y2 - y1], q = [x1 - r.x, r.x + r.w - x1, y1 - r.y, r.y + r.h - y1];
  let u1 = 0, u2 = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return false; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) u1 = Math.max(u1, t); else u2 = Math.min(u2, t);
  }
  return u1 < u2;
};
const shrink = (r, d) => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d });
const inside = (x, y, r, d = 0) => x > r.x + d && x < r.x + r.w - d && y > r.y + d && y < r.y + r.h - d;
const distRect = (x, y, r) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
const depthIn = (x, y, r) => Math.min(x - r.x, r.x + r.w - x, y - r.y, r.y + r.h - y);
const len = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

/** svg 안의 marker 달린 선을 [{pts, kind, curved}]로. defs·desc는 건너뛴다. */
export function parseArrows(svg) {
  const body = svg.replace(/<defs>[\s\S]*?<\/defs>/g, '').replace(/<desc[\s\S]*?<\/desc>/g, '');
  const out = [];
  for (const m of body.matchAll(/<(line|path)\b([^>]*?)\/?>/g)) {
    const a = attrs(m[2]);
    const mk = a['marker-end'] || a['marker-start'];
    if (!mk) continue;
    const kind = /-inh-|-inh\b/.test(mk) ? 'inh' : 'ar';
    let pts, curved = false;
    if (m[1] === 'line') pts = [[num(a.x1), num(a.y1)], [num(a.x2), num(a.y2)]];
    else { const polys = flattenPath(a.d || ''); if (!polys.length) continue; pts = polys[polys.length - 1]; curved = /[CSQTAcsqta]/.test(a.d); if (curved) pts = fineCubicEnd(a.d, pts); }
    // 같은 점이 연달아 나오면(H/V 0 길이) 하나로
    const tangent = pts.tangent;
    pts = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.01);
    out.push({ pts, kind, curved, tangent, start: !!a['marker-start'] && !a['marker-end'] });
  }
  return out;
}

/** texts·boxes: Canvas가 기록한 {x,y,w,h,label,owner} / {x,y,w,h,id}. 반환: 경고 문자열 배열. */
export function checkArrows(svg, { texts = [], boxes = [], width, height } = {}) {
  const warns = [], arrows = parseArrows(svg);
  // 단계 번호 표시(Canvas.badge: r=9 navy 원)
  const badges = [...svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)" r="9" fill="var\(--si-navy\)"\/>/g)].map(m => ({ x: +m[1] - 9, y: +m[2] - 9, w: 18, h: 18 }));
  const name = a => { const p = a.pts[0], q = a.pts[a.pts.length - 1]; return `(${Math.round(p[0])},${Math.round(p[1])})→(${Math.round(q[0])},${Math.round(q[1])})`; };
  for (const a of arrows) {
    let P = a.pts;
    if (a.start) P = [...P].reverse();
    if (P.length < 2) { warns.push(`화살표 길이 0: ${name(a)}`); continue; }
    const L = len(P), end = P[P.length - 1], prev = P[P.length - 2];
    const dl = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1;
    const [dx, dy] = a.tangent && !a.start ? a.tangent : [end[0] - prev[0], end[1] - prev[1]], tl = Math.hypot(dx, dy) || 1, ux = dx / tl, uy = dy / tl;
    const head = a.kind === 'ar' ? HEAD : 0;
    const tip = a.kind === 'ar' ? [end[0] + ux, end[1] + uy] : end;
    if (a.kind === 'ar' && L < HEAD + 3) warns.push(`화살표가 너무 짧음(${L.toFixed(1)}px): ${name(a)}`);
    if (a.kind === 'ar' && !a.curved && P.length > 2 && dl < HEAD) warns.push(`화살촉이 꺾인 모서리에 걸침(마지막 토막 ${dl.toFixed(1)}px): ${name(a)}`);
    if (a.kind === 'ar' && a.curved && L > HEAD * 2) {
      // 끝에서 HEAD만큼 거슬러 올라간 점 → 끝 방향과 끝 접선 비교
      let acc = 0, back = P[0];
      for (let i = P.length - 1; i > 0; i--) { acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc >= HEAD) { back = P[i - 1]; break; } }
      const cx = end[0] - back[0], cy = end[1] - back[1], c = Math.hypot(cx, cy) || 1;
      const ang = Math.acos(Math.max(-1, Math.min(1, (cx * ux + cy * uy) / c))) * 180 / Math.PI;
      if (ang > 25) warns.push(`화살촉 방향이 선 끝과 어긋남(${ang.toFixed(0)}°): ${name(a)}`);
    }
    // 도착 상자: 화살촉 끝을 품거나 가장 가까운 상자
    const startBox = boxes.find(b => distRect(P[0][0], P[0][1], b) <= 3);
    let target = boxes.find(b => inside(tip[0], tip[1], b));
    if (target) { if (depthIn(tip[0], tip[1], target) > 2) warns.push(`화살촉이 상자 안에 묻힘(${target.id}): ${name(a)}`); }
    else if (boxes.length) {
      let best = null;
      for (const b of boxes) { if (b === startBox) continue; const d = distRect(tip[0], tip[1], b); if (!best || d < best.d) best = { d, b }; }
      if (best && best.d > 2.5 && best.d < 30) {
        const bx = best.b.x + best.b.w / 2, by = best.b.y + best.b.h / 2;
        if ((bx - tip[0]) * ux + (by - tip[1]) * uy > 0) warns.push(`화살촉이 상자(${best.b.id})에 닿지 않음(${best.d.toFixed(1)}px): ${name(a)}`);
      }
      if (best && best.d <= 2.5) target = best.b;
    }
    if (target && a.kind === 'ar') {
      const c = Math.min(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => Math.hypot(tip[0] - target.x - i * target.w, tip[1] - target.y - j * target.h)));
      if (c < 6) warns.push(`화살촉이 상자(${target.id}) 모서리에 꽂힘(${c.toFixed(1)}px): ${name(a)}`);
    }
    for (const g of badges) if (hits(trim(P, Math.max(0, L - HEAD - 2), 0), g)) warns.push(`화살촉이 번호 표시에 닿음: ${name(a)}`);
    // 지나가는 상자·글자: 양끝 3px는 빼고 본다
    const trimmed = trim(P, 3, 3 + head);
    for (const b of boxes) {
      if (b === startBox || b === target) continue;
      if (hits(trimmed, shrink(b, 2))) warns.push(`화살표가 다른 상자(${b.id})를 지나감: ${name(a)}`);
    }
    for (const t of texts) {
      if (hits(trim(P, 0, 0), shrink(t, 1))) warns.push(`화살표가 글자 위를 지나감: "${t.label}" ${name(a)}`);
    }
    if (width && height) {
      const all = [...P, tip];
      if (all.some(([x, y]) => x < -0.5 || y < -0.5 || x > width + 0.5 || y > height + 0.5)) warns.push(`화살표가 보기 영역 밖으로 나감: ${name(a)}`);
    }
    a.P = P;
  }
  // 같은 직선 위 겹침(출발점이 같은 가지 묶음은 의도된 버스라 제외)
  for (let i = 0; i < arrows.length; i++) for (let j = i + 1; j < arrows.length; j++) {
    const A = arrows[i].P, B = arrows[j].P; if (!A || !B) continue;
    if (Math.hypot(A[0][0] - B[0][0], A[0][1] - B[0][1]) < 1) continue;
    if (overlapLen(A, B) > 6) warns.push(`두 화살표가 겹침: ${name(arrows[i])} / ${name(arrows[j])}`);
  }
  return warns;
}

// 마지막 C 명령을 잘게 다시 펴서(끝 접선을 정확히 보려고) flattenPath의 10등분 대신 쓴다.
function fineCubicEnd(d, pts) {
  const m = /C\s*([-\d.]+)[ ,]([-\d.]+)\s+([-\d.]+)[ ,]([-\d.]+)\s+([-\d.]+)[ ,]([-\d.]+)\s*$/.exec(d.trim());
  if (!m) return pts;
  const [c1x, c1y, c2x, c2y, ex, ey] = m.slice(1).map(Number), n = pts.length - 10, s = pts[n - 1];
  if (!s) return pts;
  const out = pts.slice(0, n);
  for (let k = 1; k <= 120; k++) { const t = k / 120, u = 1 - t; out.push([u * u * u * s[0] + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex, u * u * u * s[1] + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey]); }
  out.tangent = [ex - (c2x === ex && c2y === ey ? c1x : c2x), ey - (c2x === ex && c2y === ey ? c1y : c2y)];
  return out;
}

function trim(P, a, b) { // 꺾은선 앞 a, 뒤 b px를 잘라 낸다
  const L = len(P); if (L <= a + b) return [];
  const at = s => { let acc = 0; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc + l >= s) { const t = (s - acc) / (l || 1); return [i, [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]]; } acc += l; } return [P.length - 1, P[P.length - 1]]; };
  const [i0, p0] = at(a), [i1, p1] = at(L - b);
  return [p0, ...P.slice(i0, i1), p1];
}
const hits = (P, r) => r.w > 0 && r.h > 0 && P.slice(1).some((q, i) => segHit(P[i][0], P[i][1], q[0], q[1], r));
function overlapLen(A, B) {
  let best = 0;
  for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) {
    const [a0, a1] = [A[i - 1], A[i]], [b0, b1] = [B[j - 1], B[j]];
    for (const ax of [0, 1]) { // 0: 가로(y 같음), 1: 세로(x 같음)
      const o = 1 - ax;
      if (Math.abs(a0[o] - a1[o]) > 0.5 || Math.abs(b0[o] - b1[o]) > 0.5 || Math.abs(a0[o] - b0[o]) > 2) continue;
      const lo = Math.max(Math.min(a0[ax], a1[ax]), Math.min(b0[ax], b1[ax])), hi = Math.min(Math.max(a0[ax], a1[ax]), Math.max(b0[ax], b1[ax]));
      best = Math.max(best, hi - lo);
    }
  }
  return best;
}
