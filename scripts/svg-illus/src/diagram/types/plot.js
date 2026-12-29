// 원본: term-style/scripts/diagrams/types/plot.js (ESM으로 옮기고 색 변수를 --si-* 공통 토큰으로 바꿈)
// plot: 함수 곡선(분포, ROC, 용량-반응…). 스펙은 함수 이름·매개변수만, 점은 plot-fns.js가 계산.
// 눈금 숫자는 기본으로 숨기고 figure에 "개념 설명용 모식도" 캡션을 단다.
import { FS_SUB, FS_NOTE, MARGIN, COLORS, SERIES_COLORS, AXIS_COLOR as AXIS, r1, textWidth, wrap, segHitsRect } from "../core.js";
import { FNS, checkParams, sample } from "../plot-fns.js";

const PW_H = 440, PH = 200;
// 휴대폰판("v"): 본문 컬럼(343px)에 1:1로 들어가도록 viewBox 폭을 343에 맞춘다. 그림 영역만 좁히고
// 글자 크기는 그대로라 실효 크기가 줄지 않는다(가로판은 482px 폭이 축소돼 8px대가 된다).
const PHONE_W = 343;

// 눈금: 구간 [lo, hi]를 4~8칸쯤으로 나누는 1·2·5×10^k 간격. 값은 정수 배수로 만들어
// 부동소수 찌꺼기가 없고, 소수 자리는 간격이 요구하는 만큼(0.005 → 3자리).
function niceTicks(lo, hi) {
  const raw = (hi - lo) / 5;
  if (!(raw > 0)) return [];
  const e = Math.floor(Math.log10(raw)), mag = 10 ** e, norm = raw / mag;
  const m = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
  const step = m * mag;
  const dec = Math.max(0, -(m === 10 ? e + 1 : e));
  const out = [];
  for (let k = Math.ceil(lo / step - 1e-9); k <= Math.floor(hi / step + 1e-9); k++) {
    const v = k * step;
    out.push({ v, t: k === 0 ? "0" : v.toFixed(dec) });
  }
  return out;
}
const colorOf = (s, i) => s.color || SERIES_COLORS[i];
// 선 모양: 색을 가려 보기 어려운 사람도 곡선을 구분하게 스펙에 dash("9,4")를 적는다. 범례 선도 같은 모양.
const dashOf = (s) => (s.dash ? ` stroke-dasharray="${s.dash}"` : "");
const arr = (v) => (Array.isArray(v) ? v : []);

function validate(spec) {
  const p = spec.plot;
  if (!p || typeof p !== "object") return ["plot 없음"];
  const errs = [];
  if (arr(spec.nodes).length || arr(spec.edges).length) errs.push("plot은 nodes·edges를 쓰지 않음");
  const S = arr(p.series);
  if (S.length < 1 || S.length > 3) errs.push(`plot series는 1~3개: ${S.length}개`);
  const isRoc = S.some((s) => s && s.fn === "roc");
  if (isRoc && S.some((s) => !s || s.fn !== "roc")) errs.push("roc는 다른 함수와 섞을 수 없음");
  for (const s of S) {
    if (!s || typeof s !== "object") { errs.push("plot series 항목이 객체가 아님"); continue; }
    errs.push(...checkParams(s.fn, s.params));
    if (s.color && !COLORS.includes(s.color)) errs.push(`알 수 없는 color: ${s.color}`);
    if (s.dash !== undefined && !/^\d+(,\d+)+$/.test(s.dash)) errs.push(`plot series dash는 "9,4" 꼴: ${s.dash}`);
  }
  if (!p.x || !p.x.label) errs.push("plot x.label 없음");
  if (!p.y || !p.y.label) errs.push("plot y.label 없음");
  const yr = p.y && p.y.range;
  if (yr !== undefined && !(Array.isArray(yr) && yr.length === 2 && yr.every(Number.isFinite) && yr[0] < yr[1])) errs.push("plot y.range는 [작은 수, 큰 수]");
  const range = isRoc ? [0, 1] : p.x && p.x.range;
  const rangeOk = Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) && range[0] < range[1];
  if (!rangeOk) errs.push("plot x.range는 [작은 수, 큰 수]");
  const shade = arr(p.shade);
  if (shade.length > 3) errs.push(`plot shade는 0~3개: ${shade.length}개`); // α·β·검정력 그림이 3개
  for (const sh of shade) {
    if (!sh || typeof sh !== "object") { errs.push("plot shade 항목이 객체가 아님"); continue; }
    if (!Number.isInteger(sh.series) || sh.series < 0 || sh.series >= S.length) errs.push(`plot shade의 series 번호가 올바르지 않음: ${sh.series}`);
    const okEnd = (v) => v === null || v === undefined || Number.isFinite(v);
    if (sh.color && !COLORS.includes(sh.color)) errs.push(`알 수 없는 color: ${sh.color} (shade)`);
    if (!okEnd(sh.from) || !okEnd(sh.to)) errs.push("plot shade from·to는 숫자 또는 null");
    else if (Number.isFinite(sh.from) && Number.isFinite(sh.to) && !(sh.from < sh.to)) errs.push("plot shade from < to 이어야 함");
    else if (rangeOk && ((Number.isFinite(sh.from) && sh.from >= range[1]) || (Number.isFinite(sh.to) && sh.to <= range[0]))) errs.push(`plot shade가 x 범위 밖: ${sh.from}~${sh.to}`);
  }
  const vlines = arr(p.vlines);
  if (vlines.length > 3) errs.push(`plot vlines는 0~3개: ${vlines.length}개`);
  for (const v of vlines) {
    if (!v || !Number.isFinite(v.x) || (rangeOk && (v.x < range[0] || v.x > range[1]))) errs.push(`plot vlines x가 범위 밖: ${v && v.x}`);
  }
  if (!errs.length) {
    for (const s of S) {
      const pts = sample(s.fn, s.params, range[0], range[1]);
      if (!pts.length || pts.some(([, y]) => !Number.isFinite(y))) errs.push(`${s.fn}: 범위 안에서 계산값이 유한하지 않음`);
    }
  }
  return errs;
}

function layout(cv, spec, orientation = "h") {
  const p = spec.plot, S = p.series;
  const isRoc = S[0].fn === "roc";
  const [xlo, xhi] = isRoc ? [0, 1] : p.x.range;
  const data = S.map((s) => sample(s.fn, s.params, xlo, xhi));
  let ylo, yhi, ytop;
  if (isRoc) { ylo = 0; yhi = 1; ytop = 1; } else {
    const ys = data.flat().map((d) => d[1]);
    ylo = Math.min(0, ...ys);
    yhi = Math.max(...ys);
    // 특이점 근처 몇 점(카이제곱 df=1의 0 근처)이 y 범위를 독차지하지 않게: 최댓값이 98백분위의
    // 3배를 넘으면 위 2%는 빼고 잡는다. 넘친 곡선은 그림 영역(clipPath)에서 잘린다.
    const sorted = [...ys].sort((p, q) => p - q);
    const p98 = sorted[Math.floor(0.98 * (sorted.length - 1))];
    if (p98 > 0 && yhi > 3 * p98) yhi = p98;
    if (yhi === ylo) yhi = ylo + 1;
    if (p.y.range) [ylo, yhi] = p.y.range; // 얹은 점·막대가 곡선 범위를 벗어날 때
    ytop = yhi; // 눈금은 데이터 범위까지만(위 여백 12%에는 안 단다)
    yhi += (yhi - ylo) * 0.12;
  }
  const xTicks = p.x.ticks ? niceTicks(xlo, xhi) : [];
  const yTicks = p.y.ticks ? niceTicks(ylo, ytop) : [];
  const yTickW = yTicks.length ? Math.max(...yTicks.map((t) => textWidth(t.t, FS_SUB))) + 10 : 0;
  const left = MARGIN + yTickW + 6, top = MARGIN + FS_NOTE + 12;
  const PW = orientation === "v" ? PHONE_W - left - 8 - MARGIN : PW_H;
  const X = (x) => left + ((x - xlo) / (xhi - xlo)) * PW;
  const Y = (y) => top + PH - ((y - ylo) / (yhi - ylo)) * PH;
  // svg-illus: 도해 요소(overlay)를 데이터 좌표로 얹을 수 있게 좌표 변환을 남긴다.
  cv.frame = { origin: [X(0), Y(0)], scale: [X(1) - X(0), Y(0) - Y(1)] };
  const baseY = Y(ylo <= 0 && 0 <= yhi ? 0 : ylo);
  // 곡선·음영은 그림 영역 안으로 자른다(id는 캔버스 접두어로 페이지 안에서 유일).
  const clipId = `${cv.prefix}-clip`;
  cv.parts.push(`<defs><clipPath id="${clipId}"><rect x="${r1(left - 2)}" y="${r1(top)}" width="${r1(PW + 4)}" height="${r1(PH + 2)}"/></clipPath></defs>`);
  const clip = ` clip-path="url(#${clipId})"`;

  // y축 이름은 축 위 왼쪽에 가로로(회전 글자는 겹침 검사가 어렵다)
  cv.text(left, MARGIN + FS_NOTE, p.y.label, { fs: FS_NOTE, bold: true, fill: AXIS, anchor: "start", owner: "axis-y" });

  // 음영 → 축 → 곡선 순서로 칠한다(곡선이 위에 오게). 음영끼리는 넓은 것부터 칠해
  // 좁은 음영(α 꼬리 등)이 넓은 음영(검정력)에 덮이지 않게 한다.
  const shadePaths = [];
  for (const sh of p.shade || []) {
    const s = S[sh.series];
    const a = Math.max(xlo, sh.from ?? xlo), b = Math.min(xhi, sh.to ?? xhi);
    const pts = sample(s.fn, s.params, a, b, 60);
    if (!pts.length) continue;
    const area = pts.reduce((acc, [, y]) => acc + Math.abs(Y(y) - baseY), 0) * (pts.length > 1 ? Math.abs(X(pts[1][0]) - X(pts[0][0])) : 0);
    const d = `M${r1(X(pts[0][0]))},${r1(baseY)} ` + pts.map(([x, y]) => `L${r1(X(x))},${r1(Y(y))}`).join(" ") + ` L${r1(X(pts[pts.length - 1][0]))},${r1(baseY)} Z`;
    shadePaths.push({ area, svg: `<path d="${d}" fill="var(--si-${(sh.color || colorOf(s, sh.series))}-f)" stroke="none"${clip}/>` });
  }
  shadePaths.sort((u, v) => v.area - u.area).forEach((sp) => cv.parts.push(sp.svg));
  cv.line(left, top + PH, left + PW + 8, top + PH, "arrow", "var(--si-gray-s)");
  cv.line(left, top + PH, left, top - 8, "arrow", "var(--si-gray-s)");
  if (isRoc) cv.parts.push(`<line x1="${r1(X(0))}" y1="${r1(Y(0))}" x2="${r1(X(1))}" y2="${r1(Y(1))}" stroke="var(--si-gray-s)" stroke-width="1" stroke-dasharray="4,3"/>`);
  data.forEach((pts, i) => {
    const d = "M" + pts.map(([x, y]) => `${r1(X(x))},${r1(Y(y))}`).join(" L");
    cv.parts.push(`<path d="${d}" fill="none" stroke="var(--si-${colorOf(S[i], i)}-s)" stroke-width="2.2"${dashOf(S[i])}${clip}/>`);
  });
  const phone = orientation === "v";
  // 가로판의 곡선 표본점(그림 영역 안에 보이는 것만): 휴대폰판 수직선 라벨 자리 찾기용
  const seen = phone ? data.flatMap((d) => d.map(([x, yv]) => [X(x), Y(yv)])).filter(([, py]) => py >= top) : [];
  // 휴대폰판에서 자리를 못 찾은 라벨은 번호 배지로 바꾸고 그림 아래 범례(key)에 풀어 쓴다.
  const keyed = [], blockers = [];
  const badgeAt = (cx, cy, label, color) => {
    keyed.push({ n: keyed.length + 1, label, color });
    cv.badge(cx, cy, keyed.length);
    blockers.push({ x: cx - 10, y: cy - 10, w: 20, h: 20 });
  };
  const hitsAny0 = (a, b, pad) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  for (const v of p.vlines || []) {
    const vx = X(v.x);
    cv.parts.push(`<line x1="${r1(vx)}" y1="${r1(top)}" x2="${r1(vx)}" y2="${r1(top + PH)}" stroke="var(--si-navy)" stroke-width="1.2" stroke-dasharray="4,3"/>`);
    if (!v.label) continue;
    // 오른쪽에 붙이면 도식 밖으로 나가는 라벨은 선 왼쪽에 끝을 맞춘다.
    let right = vx + 4 + textWidth(v.label, FS_SUB, true) > left + PW + 8;
    let ly = top + FS_SUB;
    if (phone) {
      // 좁은 휴대폰판: 이웃 수직선 라벨과 겹치지 않는 가장 위쪽 자리(오른쪽→왼쪽, 위→아래 줄)를 고른다.
      const w = textWidth(v.label, FS_SUB, true), h = FS_SUB * 1.08;
      const spot = [];
      for (let k = 0; k < 6; k++) for (const rt of right ? [true, false] : [false, true]) spot.push([rt, top + FS_SUB + k * (FS_SUB + 3)]);
      const ok = ([rt, yy]) => {
        const x0 = rt ? vx - 4 - w : vx + 4;
        const rc = { x: x0, y: yy - FS_SUB * 0.82, w, h };
        if (rc.x < left - MARGIN + 2 || rc.x + rc.w > left + PW + 8 + MARGIN - 2) return false;
        if ((p.vlines || []).some((o) => o !== v && X(o.x) > rc.x - 2 && X(o.x) < rc.x + rc.w + 2)) return false; // 다른 수직선을 가로지르면 안 됨
        if (left > rc.x - 2 && left < rc.x + rc.w + 2) return false; // y축 화살표를 가로지르면 안 됨
        if (cv.texts.some((t) => hitsAny0(t, rc, 1.5)) || blockers.some((t) => hitsAny0(t, rc, 1.5))) return false;
        return !seen.some(([px, py]) => px > rc.x - 1 && px < rc.x + rc.w + 1 && py > rc.y - 1 && py < rc.y + rc.h + 1);
      };
      const pick = spot.find(ok);
      if (!pick) { badgeAt(vx, top + 11, v.label, "var(--si-navy)"); continue; }
      right = pick[0]; ly = pick[1];
    }
    cv.text(right ? vx - 4 : vx + 4, ly, v.label, { fs: FS_SUB, bold: true, fill: "var(--si-navy)", anchor: right ? "end" : "start", owner: "vline" });
  }
  // 음영 라벨: 음영 넓이의 무게중심(x̄ = ∫x·g/∫g, ȳ = ∫g²/2 / ∫g, g는 기준선에서 잰 높이)에 둔다.
  // 끝이 열린 음영도 넓이가 몰린 곳에 라벨이 앉는다. 그 자리에서 라벨이 곡선·기준선·다른 글자에
  // 닿으면 음영 안에서 닿지 않는 가장 가까운 자리로 옮긴다(꼬리처럼 얇은 음영). 없으면 무게중심에
  // 두고 아래 "곡선이 라벨을 가림" 검사가 경고한다.
  const base = ylo <= 0 && 0 <= yhi ? 0 : ylo;
  const polys = data.map((d) => d.map(([x, yv]) => [X(x), Math.max(top, Y(yv))]));
  const hitsAny = (a, b, pad) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  for (const sh of p.shade || []) {
    if (!sh.label) continue;
    const s = S[sh.series];
    const a = Math.max(xlo, sh.from ?? xlo), b = Math.min(xhi, sh.to ?? xhi);
    const pts = sample(s.fn, s.params, a, b, 241);
    let A = 0, Mx = 0, My = 0;
    for (let k = 1; k < pts.length; k++) {
      const dx = pts[k][0] - pts[k - 1][0];
      for (const [x, yv] of [pts[k - 1], pts[k]]) {
        const g = yv - base, wgt = Math.abs(g) * dx / 2; // 사다리꼴 적분
        A += wgt; Mx += x * wgt; My += (g / 2) * wgt;
      }
    }
    const xm = A > 0 ? Mx / A : (a + b) / 2;
    const ym = A > 0 ? base + My / A : base;
    const w = textWidth(sh.label, FS_SUB, true), h = FS_SUB * 1.08;
    const f = (px) => FNS[s.fn].f(xlo + ((px - left) / PW) * (xhi - xlo), s.params);
    const fitsWH = (cx, cy, w, h) => {
      const rc = { x: cx - w / 2, y: cy - h / 2, w, h };
      if (rc.x < X(a) + 2 || rc.x + rc.w > X(b) - 2 || rc.y < top || rc.y + rc.h > top + PH - 2) return false;
      const yc = Y(f(cx)), yb = Y(base); // 음영은 기준선과 곡선 사이
      if (rc.y < Math.min(yc, yb) + 2 || rc.y + rc.h > Math.max(yc, yb) - 2) return false;
      if (cv.texts.some((t) => hitsAny(t, rc, 2)) || blockers.some((t) => hitsAny(t, rc, 2))) return false;
      return !polys.some((pl) => pl.some((q, k) => k > 0 && segHitsRect(pl[k - 1][0], pl[k - 1][1], q[0], q[1], rc, 1)));
    };
    const fits = (cx, cy) => fitsWH(cx, cy, w, h);
    const gx = X(xm), gy = Math.min(Y(ym), top + PH - 2 - h / 2); // 글자 사각형 중심을 무게중심에
    let at = [gx, gy], found = fits(gx, gy);
    if (!found) {
      let bestD = Infinity;
      for (let cx = X(a); cx <= X(b); cx += 2) {
        for (let cy = top; cy <= top + PH; cy += 2) {
          const dd = Math.hypot(cx - gx, cy - gy);
          if (dd < bestD && fits(cx, cy)) { bestD = dd; at = [cx, cy]; found = true; }
        }
      }
    }
    if (phone && !found) {
      // 배지(20×20)가 들어갈 가장 가까운 자리, 없으면 무게중심
      let bestD = Infinity, bat = [gx, gy];
      for (let cx = X(a); cx <= X(b); cx += 2) {
        for (let cy = top; cy <= top + PH; cy += 2) {
          const dd = Math.hypot(cx - gx, cy - gy);
          if (dd < bestD && fitsWH(cx, cy, 20, 20)) { bestD = dd; bat = [cx, cy]; }
        }
      }
      badgeAt(bat[0], bat[1], sh.label, `var(--si-${(sh.color || colorOf(s, sh.series))}-t)`);
      continue;
    }
    cv.text(at[0], at[1] + h / 2 - FS_SUB * 0.26, sh.label, { fs: FS_SUB, bold: true, fill: `var(--si-${(sh.color || colorOf(s, sh.series))}-t)`, owner: "shade" });
  }
  let y = top + PH;
  if (p.x.ticks) {
    y += FS_SUB + 6;
    for (const t of xTicks) cv.text(X(t.v), y, t.t, { fs: FS_SUB, fill: AXIS, owner: "tick" });
  }
  if (p.y.ticks) {
    for (const t of yTicks) cv.text(left - 6, Y(t.v) + 4, t.t, { fs: FS_SUB, fill: AXIS, anchor: "end", owner: "tick" });
  }
  y += FS_NOTE + 10;
  cv.text(left + PW / 2, y, p.x.label, { fs: FS_NOTE, bold: true, fill: AXIS, owner: "axis-x" });
  for (const k of keyed) {
    const lines = wrap(k.label, PHONE_W - MARGIN * 2 - 24, FS_SUB, true);
    y += FS_NOTE + 6;
    cv.badge(MARGIN + 9, y - 4, k.n);
    lines.forEach((l, i) => {
      if (i) y += FS_SUB + 4;
      cv.text(MARGIN + 24, y, l, { fs: FS_SUB, bold: true, fill: k.color, anchor: "start", owner: "key" });
    });
  }
  const labeled = S.map((s, i) => ({ s, i })).filter((o) => o.s.label);
  if (labeled.length) {
    y += FS_NOTE + 10;
    let lx = left;
    for (const { s, i } of labeled) {
      // 휴대폰판: 범례 한 줄이 그림 폭보다 길면 줄바꿈한다.
      const lines = phone && 22 + textWidth(s.label, FS_SUB) > PW ? wrap(s.label, PW - 22, FS_SUB) : [s.label];
      const w = 22 + Math.max(...lines.map((l) => textWidth(l, FS_SUB))) + 16;
      if (lx > left && lx + w > left + PW) { lx = left; y += FS_SUB + 8; }
      cv.parts.push(`<line x1="${r1(lx)}" y1="${r1(y - 4)}" x2="${r1(lx + 16)}" y2="${r1(y - 4)}" stroke="var(--si-${colorOf(s, i)}-s)" stroke-width="2.2"${dashOf(s)}/>`);
      lines.forEach((l, k) => {
        if (k) y += FS_SUB + 4;
        cv.text(lx + 22, y, l, { fs: FS_SUB, fill: "var(--si-navy)", anchor: "start", owner: "legend" });
      });
      lx += w;
    }
  }
  // 곡선 표본점이 수직선·음영 라벨 사각형 안에 들어오면 경고
  const pts = data.flatMap((d) => d.map(([x, yv]) => [X(x), Y(yv)])).filter(([, py]) => py >= top); // 잘린 부분은 안 보인다
  for (const t of cv.texts) {
    if (t.owner !== "vline" && t.owner !== "shade") continue;
    if (pts.some(([px, py]) => px > t.x && px < t.x + t.w && py > t.y && py < t.y + t.h)) cv.warns.push(`곡선이 라벨을 가림: "${t.label}"`);
  }
  return { w: left + PW + 8 + MARGIN, h: y + MARGIN - 6 };
}

function describe(spec, title) {
  const p = spec.plot;
  const series = p.series.map((s) => `${s.label ? `${s.label}: ` : ""}${FNS[s.fn] ? FNS[s.fn].desc : s.fn}`);
  let t = `${title}: 가로축 ${p.x.label}, 세로축 ${p.y.label}. ${series.join(", ")}.`;
  const shades = (p.shade || []).filter((s) => s.label).map((s) => s.label);
  if (shades.length) t += ` 음영: ${shades.join(", ")}.`;
  const vl = (p.vlines || []).filter((v) => v.label).map((v) => v.label);
  if (vl.length) t += ` 기준선: ${vl.join(", ")}.`;
  return t;
}

export default { validate, layout, describe, dual: () => true, caption: "개념 설명용 모식도 — 실제 데이터가 아니다" };
