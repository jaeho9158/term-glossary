// 값을 바꿔 보는 그림. 페이지의 <div class="ix-fig" data-ix="이름"></div> 자리에 SVG와 슬라이더를 그린다.
// 색은 사이트 변수(--accent, --muted, --border, --text)를 쓰므로 다크 모드에서 자동으로 바뀐다.
(function () {
  var NS = "http://www.w3.org/2000/svg";
  var W = 480, H = 220, PAD = { l: 34, r: 12, t: 12, b: 28 };

  // 표준정규 누적분포(Abramowitz–Stegun 7.1.26 근사, 오차 < 1.5e-7)
  function phi(z) {
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
    return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  }
  var pdf = function (x, m, s) { return Math.exp(-0.5 * Math.pow((x - m) / s, 2)) / (s * Math.sqrt(2 * Math.PI)); };

  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function slider(box, label, min, max, step, value, fmt, on) {
    var row = document.createElement("label");
    row.className = "ix-row";
    var name = document.createElement("span"); name.textContent = label;
    var input = document.createElement("input");
    input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = value;
    var out = document.createElement("output"); out.textContent = fmt(+value);
    input.addEventListener("input", function () { out.textContent = fmt(+input.value); on(); });
    row.appendChild(name); row.appendChild(input); row.appendChild(out);
    box.appendChild(row);
    return input;
  }
  function frame(host, aria) {
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": aria, class: "ix-svg" });
    host.appendChild(svg);
    var ctl = document.createElement("div"); ctl.className = "ix-ctl"; host.appendChild(ctl);
    var note = document.createElement("p"); note.className = "ix-note"; note.setAttribute("aria-live", "polite"); host.appendChild(note);
    return { svg: svg, ctl: ctl, note: note };
  }
  function axes(svg, xmin, xmax, ticks) {
    var g = el("g", { class: "ix-axis" }, svg);
    var X = function (x) { return PAD.l + (x - xmin) / (xmax - xmin) * (W - PAD.l - PAD.r); };
    el("line", { x1: PAD.l, x2: W - PAD.r, y1: H - PAD.b, y2: H - PAD.b }, g);
    ticks.forEach(function (t) {
      el("line", { x1: X(t), x2: X(t), y1: H - PAD.b, y2: H - PAD.b + 4 }, g);
      var tx = el("text", { x: X(t), y: H - PAD.b + 17, "text-anchor": "middle" }, g); tx.textContent = t;
    });
    return X;
  }

  // 정규분포: 평균·표준편차를 바꾸면 곡선과 평균±1·2표준편차 구간이 따라 움직인다.
  function normal(host) {
    var f = frame(host, "평균과 표준편차를 바꿀 수 있는 정규분포 곡선");
    var draw = function () {
      var m = +mu.value, s = +sd.value, k = +band.value;
      while (f.svg.firstChild) f.svg.removeChild(f.svg.firstChild);
      var X = axes(f.svg, -10, 10, [-10, -5, 0, 5, 10]);
      var top = pdf(0, 0, 0.8);
      var Y = function (y) { return H - PAD.b - y / top * (H - PAD.t - PAD.b); };
      var area = "M" + X(m - k * s) + "," + Y(0), line = "";
      for (var i = 0; i <= 240; i++) {
        var x = -10 + i / 12, y = pdf(x, m, s);
        line += (i ? "L" : "M") + X(x).toFixed(1) + "," + Y(y).toFixed(1);
        if (x >= m - k * s && x <= m + k * s) area += "L" + X(x).toFixed(1) + "," + Y(y).toFixed(1);
      }
      area += "L" + X(m + k * s) + "," + Y(0) + "Z";
      el("path", { d: area, class: "ix-area" }, f.svg);
      el("path", { d: line, class: "ix-line" }, f.svg);
      el("line", { x1: X(m), x2: X(m), y1: Y(0), y2: Y(pdf(m, m, s)), class: "ix-mark" }, f.svg);
      var p = (phi(k) - phi(-k)) * 100;
      f.note.textContent = "평균 ±" + k + "표준편차(" + (m - k * s).toFixed(1) + " ~ " + (m + k * s).toFixed(1) + ") 안에 전체의 약 " + p.toFixed(1) + "%가 들어간다. 이 비율은 평균과 표준편차를 바꿔도 같다.";
    };
    var mu = slider(f.ctl, "평균", -5, 5, 0.5, 0, function (v) { return v.toFixed(1); }, function () { draw(); });
    var sd = slider(f.ctl, "표준편차", 0.8, 4, 0.1, 2, function (v) { return v.toFixed(1); }, function () { draw(); });
    var band = slider(f.ctl, "구간(±표준편차)", 1, 3, 1, 1, function (v) { return "±" + v; }, function () { draw(); });
    draw();
  }

  // 신뢰구간: 표본 크기를 늘리면 95% 신뢰구간이 1/√n 비율로 좁아진다(모표준편차 10 가정).
  function ci(host) {
    var f = frame(host, "표본 크기와 신뢰수준을 바꿀 수 있는 신뢰구간 그림");
    var Z = { 90: 1.645, 95: 1.96, 99: 2.576 };
    var draw = function () {
      var n = Math.round(Math.pow(10, +lg.value)), lv = [90, 95, 99][+lvl.value], z = Z[lv];
      var half = z * 10 / Math.sqrt(n);
      while (f.svg.firstChild) f.svg.removeChild(f.svg.firstChild);
      var X = axes(f.svg, 30, 70, [30, 40, 50, 60, 70]);
      var y = (H - PAD.b) / 2 + 4;
      el("line", { x1: X(Math.max(30, 50 - half)), x2: X(Math.min(70, 50 + half)), y1: y, y2: y, class: "ix-ci" }, f.svg);
      [50 - half, 50 + half].forEach(function (v) {
        if (v > 30 && v < 70) el("line", { x1: X(v), x2: X(v), y1: y - 10, y2: y + 10, class: "ix-ci" }, f.svg);
      });
      el("circle", { cx: X(50), cy: y, r: 5, class: "ix-dot" }, f.svg);
      var t = el("text", { x: X(50), y: y - 18, "text-anchor": "middle", class: "ix-label" }, f.svg); t.textContent = "표본평균 50";
      f.note.textContent = "표본 " + n.toLocaleString() + "명, " + lv + "% 신뢰구간은 50 ± " + half.toFixed(2) + "이다. 표본을 4배로 늘리면 구간 폭은 절반이 된다(모표준편차 10으로 가정).";
    };
    var lg = slider(f.ctl, "표본 크기", 1, 3.3, 0.05, 1.6, function (v) { return Math.round(Math.pow(10, v)).toLocaleString() + "명"; }, function () { draw(); });
    var lvl = slider(f.ctl, "신뢰수준", 0, 2, 1, 1, function (v) { return [90, 95, 99][v] + "%"; }, function () { draw(); });
    draw();
  }

  // ---- 공용 도우미 ----
  function clear(svg) { while (svg.firstChild) svg.removeChild(svg.firstChild); }
  function curve(svg, X, Y, xs, fn, cls) {
    var d = "";
    for (var i = 0; i < xs.length; i++) d += (i ? "L" : "M") + X(xs[i]).toFixed(1) + "," + Y(fn(xs[i])).toFixed(1);
    return el("path", { d: d, class: cls }, svg);
  }
  function fill(svg, X, Y, a, b, fn, cls) {
    var d = "M" + X(a).toFixed(1) + "," + Y(0).toFixed(1);
    for (var i = 0; i <= 80; i++) { var x = a + (b - a) * i / 80; d += "L" + X(x).toFixed(1) + "," + Y(fn(x)).toFixed(1); }
    d += "L" + X(b).toFixed(1) + "," + Y(0).toFixed(1) + "Z";
    return el("path", { d: d, class: cls }, svg);
  }
  function range(a, b, n) { var r = []; for (var i = 0; i <= n; i++) r.push(a + (b - a) * i / n); return r; }
  // 정규 분위수(이분법). 0<p<1
  function zq(p) { var lo = -9, hi = 9; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  // 시드 고정 난수(같은 그림이 매번 같게 보이도록)
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return (seed + 0.5) / 4294967296; }; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r()); }
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); var s = 1.000000000190015;
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function tpdf(x, v) { return Math.exp(lgamma((v + 1) / 2) - lgamma(v / 2) - 0.5 * Math.log(v * Math.PI) - (v + 1) / 2 * Math.log(1 + x * x / v)); }
  function tcdf(x, v) { // 0부터 x까지 심프슨 적분
    var n = 400, h = x / n, s = tpdf(0, v) + tpdf(x, v);
    for (var i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * tpdf(i * h, v);
    return 0.5 + s * h / 3;
  }
  function tq(p, v) { var lo = 0, hi = 200; for (var i = 0; i < 60; i++) { var m = (lo + hi) / 2; if (tcdf(m, v) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  var fmt1 = function (v) { return v.toFixed(1); }, fmt2 = function (v) { return v.toFixed(2); };

  // 검정력: 효과 크기 d, 집단당 표본 n, 유의수준 α(양측). 정규 근사.
  function power(host) {
    var f = frame(host, "효과 크기·표본 크기·유의수준에 따른 검정력 그림");
    var draw = function () {
      var d = +es.value, n = Math.round(Math.pow(10, +lg.value)), a = [0.01, 0.05, 0.10][+al.value];
      var ncp = d * Math.sqrt(n / 2), zc = zq(1 - a / 2);
      var pw = phi(ncp - zc) + phi(-ncp - zc);
      clear(f.svg);
      var lo = -4, hi = Math.max(4, ncp + 4);
      var X = axes(f.svg, lo, hi, [0, Math.round(ncp * 10) / 10].filter(function (v, i, s) { return s.indexOf(v) === i; }));
      var top = pdf(0, 0, 1), Y = function (y) { return H - PAD.b - y / top * (H - PAD.t - PAD.b) * 0.92; };
      var h0 = function (x) { return pdf(x, 0, 1); }, h1 = function (x) { return pdf(x, ncp, 1); };
      fill(f.svg, X, Y, zc, hi, h1, "ix-area");
      curve(f.svg, X, Y, range(lo, hi, 200), h0, "ix-line2");
      curve(f.svg, X, Y, range(lo, hi, 200), h1, "ix-line");
      el("line", { x1: X(zc), x2: X(zc), y1: Y(0), y2: PAD.t, class: "ix-mark" }, f.svg);
      var t0 = el("text", { x: X(0), y: PAD.t + 10, "text-anchor": "middle", class: "ix-label" }, f.svg); t0.textContent = "효과 없음";
      var t1 = el("text", { x: X(ncp), y: PAD.t + 26, "text-anchor": "middle", class: "ix-label" }, f.svg); t1.textContent = "실제 효과";
      f.note.textContent = "집단당 " + n + "명, d = " + d.toFixed(2) + ", α = " + a + "일 때 검정력은 약 " + (pw * 100).toFixed(0) + "%이다. 칠한 넓이가 실제 효과를 찾아낼 확률이다(정규 근사).";
    };
    var es = slider(f.ctl, "효과 크기 d", 0.1, 1.5, 0.05, 0.5, fmt2, function () { draw(); });
    var lg = slider(f.ctl, "집단당 표본", 0.7, 2.5, 0.02, 1.8, function (v) { return Math.round(Math.pow(10, v)) + "명"; }, function () { draw(); });
    var al = slider(f.ctl, "유의수준 α", 0, 2, 1, 1, function (v) { return ["0.01", "0.05", "0.10"][v]; }, function () { draw(); });
    draw();
  }

  // p값: 검정통계량 z를 움직이면 양쪽 꼬리 넓이(p값)가 바뀐다.
  function pval(host) {
    var f = frame(host, "검정통계량에 따른 양측 p값 그림");
    var draw = function () {
      var z = +zs.value, p = 2 * (1 - phi(Math.abs(z)));
      clear(f.svg);
      var X = axes(f.svg, -4, 4, [-4, -2, 0, 2, 4]);
      var top = pdf(0, 0, 1), Y = function (y) { return H - PAD.b - y / top * (H - PAD.t - PAD.b); };
      var g = function (x) { return pdf(x, 0, 1); }, az = Math.abs(z);
      if (az < 4) { fill(f.svg, X, Y, az, 4, g, "ix-area"); fill(f.svg, X, Y, -4, -az, g, "ix-area"); }
      curve(f.svg, X, Y, range(-4, 4, 200), g, "ix-line");
      el("line", { x1: X(z), x2: X(z), y1: Y(0), y2: PAD.t, class: "ix-mark" }, f.svg);
      f.note.textContent = "z = " + z.toFixed(2) + "이면 양측 p값은 " + (p < 0.001 ? "0.001보다 작다" : p.toFixed(3) + "이다") + ". 효과가 없다는 가정 아래에서 이만큼 극단적인 값이 나올 확률이며, " + (p < 0.05 ? "0.05보다 작아 유의수준 5%에서 유의하다." : "0.05 이상이라 유의수준 5%에서 유의하지 않다.");
    };
    var zs = slider(f.ctl, "검정통계량 z", -4, 4, 0.05, 1.5, fmt2, function () { draw(); });
    draw();
  }

  // 상관: 상관계수 r을 바꾸면 같은 80개 점이 그만큼 한 직선 쪽으로 모인다.
  function corr(host) {
    var f = frame(host, "상관계수에 따라 바뀌는 산점도");
    var r = rng(7), base = [];
    for (var i = 0; i < 80; i++) base.push([gauss(r), gauss(r)]);
    var draw = function () {
      var rho = +rs.value, k = Math.sqrt(1 - rho * rho);
      clear(f.svg);
      var X = axes(f.svg, -3, 3, [-3, 0, 3]), Y = function (y) { return (H - PAD.b + PAD.t) / 2 - y / 3 * (H - PAD.b - PAD.t) / 2; };
      var pts = base.map(function (p) { return [p[0], rho * p[0] + k * p[1]]; });
      pts.forEach(function (p) { if (Math.abs(p[1]) < 3.2) el("circle", { cx: X(p[0]), cy: Y(p[1]), r: 3.2, class: "ix-dot" }, f.svg); });
      var mx = 0, my = 0; pts.forEach(function (p) { mx += p[0]; my += p[1]; }); mx /= 80; my /= 80;
      var sxy = 0, sxx = 0, syy = 0; pts.forEach(function (p) { sxy += (p[0] - mx) * (p[1] - my); sxx += Math.pow(p[0] - mx, 2); syy += Math.pow(p[1] - my, 2); });
      var rr = sxy / Math.sqrt(sxx * syy);
      f.note.textContent = "모집단 상관계수가 " + rho.toFixed(2) + "일 때 80개를 뽑으니 표본 상관계수는 " + rr.toFixed(2) + "이다. 0에 가까우면 점이 둥글게 퍼지고, ±1에 가까우면 한 직선 위로 모인다. 한 변수가 다른 변수의 변동을 설명하는 비율인 r²는 " + (rr * rr).toFixed(2) + "이다.";
    };
    var rs = slider(f.ctl, "상관계수", -1, 1, 0.05, 0.6, fmt2, function () { draw(); });
    draw();
  }

  // 단순회귀: 기울기와 잡음 크기를 바꾸면 최소제곱 직선과 R²가 따라 바뀐다.
  function regr(host) {
    var f = frame(host, "기울기와 잡음에 따른 회귀선과 결정계수 그림");
    var r = rng(11), xs = [], es = [];
    for (var i = 0; i < 40; i++) { xs.push(r() * 10); es.push(gauss(r)); }
    var draw = function () {
      var b = +bs.value, s = +ss.value;
      var ys = xs.map(function (x, i) { return 2 + b * x + s * es[i]; });
      var mx = xs.reduce(function (a, c) { return a + c; }, 0) / 40, my = ys.reduce(function (a, c) { return a + c; }, 0) / 40;
      var sxy = 0, sxx = 0, sst = 0; xs.forEach(function (x, i) { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) * (x - mx); sst += (ys[i] - my) * (ys[i] - my); });
      var bh = sxy / sxx, ah = my - bh * mx, sse = 0; xs.forEach(function (x, i) { sse += Math.pow(ys[i] - ah - bh * x, 2); });
      var r2 = 1 - sse / sst;
      clear(f.svg);
      var X = axes(f.svg, 0, 10, [0, 5, 10]);
      var ymin = -10, ymax = 30, Y = function (y) { return H - PAD.b - (y - ymin) / (ymax - ymin) * (H - PAD.b - PAD.t); };
      xs.forEach(function (x, i) { if (ys[i] > ymin && ys[i] < ymax) el("circle", { cx: X(x), cy: Y(ys[i]), r: 3.2, class: "ix-dot" }, f.svg); });
      el("line", { x1: X(0), y1: Y(ah), x2: X(10), y2: Y(ah + bh * 10), class: "ix-line" }, f.svg);
      f.note.textContent = "추정한 회귀식은 ŷ = " + ah.toFixed(2) + " + " + bh.toFixed(2) + "x이고 결정계수 R² = " + r2.toFixed(2) + "이다. 잡음이 커지면 기울기는 비슷해도 R²가 떨어진다.";
    };
    var bs = slider(f.ctl, "실제 기울기", 0, 2.5, 0.1, 1.5, fmt1, function () { draw(); });
    var ss = slider(f.ctl, "잡음 크기", 0.5, 8, 0.25, 3, fmt2, function () { draw(); });
    draw();
  }

  // t분포: 자유도를 바꾸며 표준정규분포와 비교한다.
  function tdist(host) {
    var f = frame(host, "자유도에 따른 t분포와 표준정규분포 비교");
    var draw = function () {
      var v = +dfs.value, tc = tq(0.975, v);
      clear(f.svg);
      var X = axes(f.svg, -5, 5, [-4, -2, 0, 2, 4]);
      var top = pdf(0, 0, 1), Y = function (y) { return H - PAD.b - y / top * (H - PAD.t - PAD.b); };
      var g = function (x) { return tpdf(x, v); };
      fill(f.svg, X, Y, tc, 5, g, "ix-area"); fill(f.svg, X, Y, -5, -tc, g, "ix-area");
      curve(f.svg, X, Y, range(-5, 5, 200), function (x) { return pdf(x, 0, 1); }, "ix-line2");
      curve(f.svg, X, Y, range(-5, 5, 200), g, "ix-line");
      f.note.textContent = "자유도 " + v + "일 때 양측 5% 기준값은 ±" + tc.toFixed(3) + "이다(표준정규는 ±1.960). 자유도가 작을수록 꼬리가 두꺼워 기준값이 커지고, 자유도가 커지면 점선의 표준정규분포에 가까워진다.";
    };
    var dfs = slider(f.ctl, "자유도", 1, 60, 1, 5, function (v) { return String(v); }, function () { draw(); });
    draw();
  }

  // 중심극한정리: 치우친 지수분포(평균 1)에서 n개씩 뽑은 평균 2,000개의 히스토그램.
  function clt(host) {
    var f = frame(host, "표본 크기에 따라 정규분포에 가까워지는 표본평균의 분포");
    var r = rng(3), pool = [];
    for (var i = 0; i < 2000 * 50; i++) pool.push(-Math.log(r()));
    var draw = function () {
      var n = +ns.value, bins = new Array(30).fill(0), lo = 0, hi = 3, w = (hi - lo) / 30;
      for (var k = 0; k < 2000; k++) {
        var s = 0; for (var j = 0; j < n; j++) s += pool[k * 50 + j];
        var m = s / n, b = Math.floor((m - lo) / w); if (b >= 0 && b < 30) bins[b]++;
      }
      clear(f.svg);
      var X = axes(f.svg, lo, hi, [0, 1, 2, 3]);
      var dens = bins.map(function (c) { return c / 2000 / w; }), sd = 1 / Math.sqrt(n);
      var top = Math.max(Math.max.apply(null, dens), pdf(1, 1, sd)) * 1.05;
      var Y = function (y) { return H - PAD.b - y / top * (H - PAD.t - PAD.b); };
      dens.forEach(function (d, i) { el("rect", { x: X(lo + i * w) + 0.5, y: Y(d), width: Math.max(0, X(w) - X(0) - 1), height: Y(0) - Y(d), class: "ix-bar" }, f.svg); });
      curve(f.svg, X, Y, range(lo, hi, 150), function (x) { return pdf(x, 1, sd); }, "ix-line");
      f.note.textContent = "오른쪽으로 치우친 분포(평균 1)에서 " + n + "개씩 뽑아 평균을 2,000번 냈다. n이 커질수록 막대가 곡선(평균 1, 표준오차 1/√n = " + sd.toFixed(2) + "인 정규분포)에 가까워진다.";
    };
    var ns = slider(f.ctl, "표본 크기 n", 1, 50, 1, 2, function (v) { return v + "개"; }, function () { draw(); });
    draw();
  }

  // 정규화 불완전 베타 함수(연분수, Numerical Recipes betacf)
  function ibeta(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    function cf(x, a, b) {
      var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; var h = d;
      for (var m = 1; m <= 200; m++) {
        var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
        d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c;
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
        d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; var del = d * c; h *= del;
        if (Math.abs(del - 1) < 1e-10) break;
      }
      return h;
    }
    return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b;
  }
  function fSurv(f, d1, d2) { return ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2); } // P(F > f)
  // 정규화 불완전 감마(급수/연분수)로 카이제곱 꼬리 확률
  function gammaP(a, x) {
    if (x <= 0) return 0;
    if (x < a + 1) { var s = 1 / a, t = s; for (var n = 1; n < 300; n++) { t *= x / (a + n); s += t; if (t < s * 1e-12) break; } return s * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
    var b = x + 1 - a, c = 1e30, d = 1 / b, h = d;
    for (var i = 1; i < 300; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30; c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  function chiPdf(x, k) { return x <= 0 ? 0 : Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.log(2) - lgamma(k / 2)); }
  function chiQ(p, k) { var lo = 0, hi = 200; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (gammaP(k / 2, m / 2) < p) lo = m; else hi = m; } return (lo + hi) / 2; }

  // 카이제곱 검정: 자유도와 검정통계량을 바꾸면 기각역과 p값이 바뀐다.
  function chisq(host) {
    var f = frame(host, "자유도와 카이제곱 통계량에 따른 p값 그림");
    var draw = function () {
      var k = +dfs.value, x = +xs.value, crit = chiQ(0.95, k), p = 1 - gammaP(k / 2, x / 2);
      clear(f.svg);
      var hi = Math.max(20, crit * 1.6, x * 1.1), X = axes(f.svg, 0, hi, [0, Math.round(hi / 2), Math.round(hi)]);
      var g = function (t) { return chiPdf(t, k); }, xsr = range(0.05, hi, 220);
      var top = Math.max.apply(null, xsr.map(g)) * 1.08, Y = function (y) { return H - PAD.b - Math.min(y, top) / top * (H - PAD.t - PAD.b); };
      fill(f.svg, X, Y, Math.min(x, hi), hi, g, "ix-area");
      curve(f.svg, X, Y, xsr, g, "ix-line");
      el("line", { x1: X(crit), x2: X(crit), y1: Y(0), y2: PAD.t, class: "ix-mark" }, f.svg);
      f.note.textContent = "자유도 " + k + "에서 χ² = " + x.toFixed(1) + "이면 p = " + (p < 0.001 ? "0.001 미만" : p.toFixed(3)) + "이다. 유의수준 5% 기준값은 " + crit.toFixed(2) + "(점선)이며, 통계량이 이보다 크면 관측도수와 기대도수가 우연 이상으로 다르다고 본다.";
    };
    var dfs = slider(f.ctl, "자유도", 1, 15, 1, 3, function (v) { return String(v); }, function () { draw(); });
    var xs = slider(f.ctl, "카이제곱 값", 0, 40, 0.5, 7, fmt1, function () { draw(); });
    draw();
  }

  // 분산분석: 세 집단 평균 차이와 집단 안 퍼짐을 바꾸면 F와 p값이 바뀐다(집단당 20명).
  function anova(host) {
    var f = frame(host, "집단 간 차이와 집단 내 퍼짐에 따른 F 값 그림");
    var n = 20;
    var draw = function () {
      var gap = +gs.value, sd = +ss.value, means = [50 - gap, 50, 50 + gap];
      var msb = n * (2 * gap * gap) / 2, msw = sd * sd, F = msb / msw, p = fSurv(F, 2, 3 * n - 3);
      clear(f.svg);
      var X = axes(f.svg, 20, 80, [20, 35, 50, 65, 80]);
      var top = pdf(0, 0, 3), Y = function (y) { return H - PAD.b - Math.min(y, top) / top * (H - PAD.t - PAD.b); };
      means.forEach(function (m, i) { curve(f.svg, X, Y, range(20, 80, 200), function (x) { return pdf(x, m, sd); }, i === 1 ? "ix-line" : "ix-line2"); });
      f.note.textContent = "세 집단 평균이 " + means.join(", ") + "이고 집단 안 표준편차가 " + sd + "이면 F(2, " + (3 * n - 3) + ") = " + F.toFixed(2) + ", p = " + (p < 0.001 ? "0.001 미만" : p.toFixed(3)) + "이다. 평균 차이가 같아도 집단 안 퍼짐이 크면 F가 작아진다(집단당 20명 가정).";
    };
    var gs = slider(f.ctl, "평균 간격", 0, 8, 0.5, 2, fmt1, function () { draw(); });
    var ss = slider(f.ctl, "집단 내 표준편차", 3, 15, 0.5, 8, fmt1, function () { draw(); });
    draw();
  }

  // 오즈비: 두 집단 사건 비율을 바꾸면 오즈비와 위험비가 함께 바뀐다.
  function oddsr(host) {
    var f = frame(host, "두 집단의 사건 비율에 따른 오즈비와 위험비 비교");
    var draw = function () {
      var p1 = +a1.value / 100, p0 = +a0.value / 100;
      var or = (p1 / (1 - p1)) / (p0 / (1 - p0)), rr = p1 / p0;
      clear(f.svg);
      var X = function (v) { return PAD.l + v * (W - PAD.l - PAD.r); };
      [["노출군", p1, 60], ["비노출군", p0, 130]].forEach(function (r) {
        el("rect", { x: X(0), y: r[2], width: X(1) - X(0), height: 34, class: "ix-bg" }, f.svg);
        el("rect", { x: X(0), y: r[2], width: X(r[1]) - X(0), height: 34, class: "ix-bar" }, f.svg);
        var t = el("text", { x: X(0), y: r[2] - 6, class: "ix-label" }, f.svg); t.textContent = r[0] + " 사건 비율 " + Math.round(r[1] * 100) + "%";
      });
      f.note.textContent = "위험비(RR)는 " + rr.toFixed(2) + ", 오즈비(OR)는 " + or.toFixed(2) + "이다. 사건이 드물면(10% 이하) 두 값이 비슷하지만, 사건이 흔할수록 오즈비가 위험비보다 1에서 더 멀어진다.";
    };
    var a1 = slider(f.ctl, "노출군 사건 비율", 1, 90, 1, 30, function (v) { return v + "%"; }, function () { draw(); });
    var a0 = slider(f.ctl, "비노출군 사건 비율", 1, 90, 1, 15, function (v) { return v + "%"; }, function () { draw(); });
    draw();
  }

  // 표준오차: 모표준편차와 표본 크기를 바꾸면 표본평균 분포의 폭(σ/√n)이 바뀐다.
  function stderr(host) {
    var f = frame(host, "표본 크기에 따라 좁아지는 표본평균의 분포");
    var draw = function () {
      var s = +ss.value, n = Math.round(Math.pow(10, +lg.value)), se = s / Math.sqrt(n);
      clear(f.svg);
      var X = axes(f.svg, 70, 130, [70, 85, 100, 115, 130]);
      var top = pdf(100, 100, se), Y = function (y) { return H - PAD.b - y / top * (H - PAD.t - PAD.b); };
      curve(f.svg, X, Y, range(70, 130, 240), function (x) { return pdf(x, 100, s); }, "ix-line2");
      curve(f.svg, X, Y, range(70, 130, 240), function (x) { return pdf(x, 100, se); }, "ix-line");
      f.note.textContent = "개인 값의 표준편차가 " + s + "일 때 " + n + "명의 평균은 표준오차 " + se.toFixed(2) + "(= " + s + "/√" + n + ")만큼 흔들린다. 점선은 개인 값의 분포, 실선은 표본평균의 분포다. 표본을 4배로 늘려야 표준오차가 절반이 된다.";
    };
    var ss = slider(f.ctl, "모표준편차", 5, 20, 1, 15, function (v) { return String(v); }, function () { draw(); });
    var lg = slider(f.ctl, "표본 크기", 0, 2.5, 0.05, 1, function (v) { return Math.round(Math.pow(10, v)) + "명"; }, function () { draw(); });
    draw();
  }

  // 평균으로의 회귀: 두 시험의 상관이 낮을수록 1차 상위 10% 집단의 2차 평균이 평균 쪽으로 더 돌아온다.
  function regmean(host) {
    var f = frame(host, "두 번 잰 점수의 상관에 따른 평균으로의 회귀 그림");
    var r = rng(5), base = [];
    for (var i = 0; i < 400; i++) base.push([gauss(r), gauss(r)]);
    var draw = function () {
      var rho = +rs.value, k = Math.sqrt(1 - rho * rho);
      var pts = base.map(function (p) { return [p[0], rho * p[0] + k * p[1]]; });
      var cut = pts.map(function (p) { return p[0]; }).sort(function (a, b) { return b - a; })[39];
      var top = pts.filter(function (p) { return p[0] >= cut; });
      var m1 = top.reduce(function (a, p) { return a + p[0]; }, 0) / top.length, m2 = top.reduce(function (a, p) { return a + p[1]; }, 0) / top.length;
      clear(f.svg);
      var X = axes(f.svg, -3.5, 3.5, [-3, 0, 3]), Y = function (y) { return (H - PAD.b + PAD.t) / 2 - y / 3.5 * (H - PAD.b - PAD.t) / 2; };
      pts.forEach(function (p) { if (Math.abs(p[1]) < 3.5) el("circle", { cx: X(p[0]), cy: Y(p[1]), r: 2.2, class: p[0] >= cut ? "ix-dot" : "ix-dot2" }, f.svg); });
      el("line", { x1: X(-3.5), y1: Y(-3.5), x2: X(3.5), y2: Y(3.5), class: "ix-line2" }, f.svg);
      var z = function (v) { return (100 + 15 * v).toFixed(0); };
      f.note.textContent = "두 시험 점수의 상관이 " + rho.toFixed(2) + "일 때, 1차에서 상위 10%였던 사람들(진한 점)의 평균은 1차 " + z(m1) + "점에서 2차 " + z(m2) + "점으로 평균 100점 쪽에 가까워진다(평균 100, 표준편차 15로 환산). 개입이 없어도 생기는 현상이다.";
    };
    var rs = slider(f.ctl, "두 시험의 상관", 0, 1, 0.05, 0.5, fmt2, function () { draw(); });
    draw();
  }

  // ---- 계산기: 읽는 사람이 자기 숫자를 넣는다 ----
  // 비중심 t분포로 구한 두 독립표본 t검정(양측, 집단 크기 같음)의 검정력
  function tpower(d, n, a) {
    var v = 2 * n - 2, ncp = d * Math.sqrt(n / 2), tc = tq(1 - a / 2, v);
    var c = Math.LN2 + v / 2 * Math.log(v / 2) - lgamma(v / 2), w = 7 / Math.sqrt(2 * v);
    var lo = Math.max(1e-9, 1 - w), hi = 1 + w, m = 400, h = (hi - lo) / m, sum = 0;
    for (var i = 0; i <= m; i++) {
      var x = lo + i * h, g = Math.exp(c + (v - 1) * Math.log(x) - v * x * x / 2) * (1 - phi(tc * x - ncp) + phi(-tc * x - ncp));
      sum += g * (i === 0 || i === m ? 1 : i % 2 ? 4 : 2);
    }
    return sum * h / 3;
  }
  function nPerGroup(d, pw, a) {
    var n = Math.max(2, Math.floor(2 * Math.pow((zq(1 - a / 2) + zq(pw)) / d, 2)) - 1);
    while (tpower(d, n, a) < pw) n++;
    return n;
  }
  function meanCi(m, s, n, lv) { var t = tq(0.5 + lv / 200, n - 1), h = t * s / Math.sqrt(n); return { t: t, se: s / Math.sqrt(n), lo: m - h, hi: m + h }; }
  function cohenD(m1, s1, n1, m2, s2, n2) {
    var v = n1 + n2 - 2, sp = Math.sqrt(((n1 - 1) * s1 * s1 + (n2 - 1) * s2 * s2) / v), d = (m1 - m2) / sp;
    var se = Math.sqrt((n1 + n2) / (n1 * n2) + d * d / (2 * (n1 + n2))), t = d * Math.sqrt(n1 * n2 / (n1 + n2));
    return { v: v, sp: sp, d: d, g: d * (1 - 3 / (4 * v - 1)), lo: d - 1.959964 * se, hi: d + 1.959964 * se, t: t, p: 2 * (1 - tcdf(Math.abs(t), v)) };
  }

  // fields: [이름, 처음 값, 최솟값, 최댓값, step]. run 은 값 배열을 받아 { rows: [[이름, 값]], say: 문장 } 이나 오류 문장을 돌려준다.
  function calc(host, groups, run) {
    var inputs = [], box = document.createElement("div"); box.className = "ix-calc"; host.appendChild(box);
    groups.forEach(function (g) {
      var fs = document.createElement("fieldset"), lg = document.createElement("legend"); lg.textContent = g[0]; fs.appendChild(lg);
      g[1].forEach(function (d) {
        var lab = document.createElement("label"), sp = document.createElement("span"); sp.textContent = d[0]; lab.appendChild(sp);
        var inp = document.createElement(Array.isArray(d[2]) ? "select" : d[2] === "text" ? "textarea" : "input");
        if (Array.isArray(d[2])) d[2].forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; inp.appendChild(op); });
        else if (d[2] === "text") { inp.rows = 6; lab.className = "ix-wide"; }
        else { inp.type = "number"; inp.inputMode = "decimal"; inp.min = d[2]; inp.max = d[3]; inp.step = d[4]; }
        inp.value = d[1]; inp.addEventListener("input", draw); lab.appendChild(inp); fs.appendChild(lab); inputs.push([inp, d]);
      });
      box.appendChild(fs);
    });
    var out = document.createElement("div"); out.className = "ix-out"; out.setAttribute("aria-live", "polite"); host.appendChild(out);
    function draw() {
      var bad = "", vals = inputs.map(function (q) {
        var d = q[1];
        if (d[2] === "text") return q[0].value;
        var v = q[0].value === "" ? NaN : +q[0].value;
        if (!Array.isArray(d[2]) && !bad && (!isFinite(v) || v < d[2] || v > d[3] || (d[4] === 1 && v % 1))) bad = d[0] + "에는 " + d[2].toLocaleString() + "부터 " + d[3].toLocaleString() + " 사이의 " + (d[4] === 1 ? "정수" : "수") + "를 넣어 주세요.";
        return v;
      });
      out.textContent = "";
      var r = bad ? { say: bad } : run(vals);
      if (r.rows) {
        var dl = document.createElement("dl");
        r.rows.forEach(function (x) { var w = document.createElement("div"), a = document.createElement("dt"), b = document.createElement("dd"); a.textContent = x[0]; b.textContent = x[1]; w.appendChild(a); w.appendChild(b); dl.appendChild(w); });
        out.appendChild(dl);
      }
      var p = document.createElement("p"); p.className = "ix-note"; p.textContent = r.say; out.appendChild(p);
    }
    draw();
  }
  var BIG = 1e6;

  function calcci(host) {
    calc(host, [["내 표본", [["평균", 71, -BIG, BIG, "any"], ["표준편차", 5.25, 0, BIG, "any"], ["인원", 10, 2, BIG, 1], ["신뢰수준", 95, [[90, "90%"], [95, "95%"], [99, "99%"]]]]]], function (v) {
      var r = meanCi(v[0], v[1], v[2], v[3]);
      return { rows: [["신뢰구간", "[" + fmt2(r.lo) + ", " + fmt2(r.hi) + "]"], ["표준오차", fmt2(r.se)], ["t 임계값(자유도 " + (v[2] - 1) + ")", fmt2(r.t)]],
        say: "논문에는 ‘평균 " + fmt2(v[0]) + ", " + v[3] + "% CI [" + fmt2(r.lo) + ", " + fmt2(r.hi) + "]’처럼 적는다. 모집단이 정규분포에 가깝다고 보고 t분포로 계산했다." };
    });
  }
  function calcd(host) {
    var g = function (n, m) { return [n, [["평균", m, -BIG, BIG, "any"], ["표준편차", 10, 0.000001, BIG, "any"], ["인원", 30, 2, BIG, 1]]]; };
    calc(host, [g("집단 1", 75), g("집단 2", 70)], function (v) {
      var r = cohenD.apply(null, v), a = Math.abs(r.d);
      return { rows: [["Cohen’s d", fmt2(r.d)], ["d의 95% 신뢰구간", "[" + fmt2(r.lo) + ", " + fmt2(r.hi) + "]"], ["Hedges’ g(작은 표본 보정)", fmt2(r.g)], ["합동표준편차", fmt2(r.sp)], ["t(" + r.v + "), 양측 p", fmt2(r.t) + ", " + (r.p < 0.001 ? "0.001 미만" : r.p.toFixed(3))]],
        say: (a < 1e-9 ? "두 평균이 같다." : "집단 1의 평균이 집단 2보다 합동표준편차의 " + fmt2(a) + "배만큼 " + (r.d > 0 ? "높다." : "낮다.")) + " 두 집단의 분산이 같다고 보았고, d의 신뢰구간은 정규 근사다." };
    });
  }
  function calcn(host) {
    calc(host, [["연구 계획", [["효과크기 d", 0.5, 0.05, 3, "any"], ["검정력", 0.8, [[0.8, "80%"], [0.9, "90%"], [0.95, "95%"]]], ["유의수준(양측)", 0.05, [[0.05, "0.05"], [0.01, "0.01"]]], ["예상 탈락률(%)", 10, 0, 80, "any"]]]], function (v) {
      var n = nPerGroup(v[0], v[1], v[2]), m = Math.ceil(n / (1 - v[3] / 100) - 1e-9);
      return { rows: [["분석에 필요한 인원", "집단당 " + n.toLocaleString() + "명, 모두 " + (2 * n).toLocaleString() + "명"], ["탈락을 더한 모집 인원", "집단당 " + m.toLocaleString() + "명, 모두 " + (2 * m).toLocaleString() + "명"]],
        say: "크기가 같은 독립된 두 집단의 평균을 t검정으로 비교할 때의 값이다. 대응표본, 비율 비교, 집단이 셋 이상인 설계에는 맞지 않는다." };
    });
  }

  function wilson(x, n) { // 비율의 95% 신뢰구간
    var z = 1.959964, p = x / n, q = 1 + z * z / n, m = (p + z * z / (2 * n)) / q, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / q;
    return [m - h, m + h];
  }
  function oddsRatio(a, b, c, d) {
    var or = a * d / (b * c), se = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d), e = Math.exp(1.959964 * se);
    return { or: or, lo: or / e, hi: or * e, rr: (a / (a + b)) / (c / (c + d)) };
  }
  function chi2x2(a, b, c, d) {
    var n = a + b + c + d, m = (a + b) * (c + d) * (a + c) * (b + d), k = Math.abs(a * d - b * c), P = function (x) { return 2 * (1 - phi(Math.sqrt(x))); };
    var x = n * k * k / m, y = n * Math.pow(Math.max(0, k - n / 2), 2) / m;
    return { n: n, x: x, p: P(x), y: y, py: P(y), v: Math.sqrt(x / n), min: Math.min(a + b, c + d) * Math.min(a + c, b + d) / n };
  }
  function predictive(se, sp, pv) { return { ppv: se * pv / (se * pv + (1 - sp) * (1 - pv)), npv: sp * (1 - pv) / (sp * (1 - pv) + (1 - se) * pv) }; }
  function cronbach(rows) {
    var n = rows.length, k = rows[0].length;
    var vr = function (v) { var m = v.reduce(function (a, b) { return a + b; }, 0) / n; return v.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (n - 1); };
    var items = 0; for (var j = 0; j < k; j++) items += vr(rows.map(function (r) { return r[j]; }));
    var total = vr(rows.map(function (r) { return r.reduce(function (a, b) { return a + b; }, 0); }));
    return { n: n, k: k, items: items, total: total, alpha: k / (k - 1) * (1 - items / total) };
  }
  var pct = function (v) { return (v * 100).toFixed(1) + "%"; }, pp = function (p) { return p < 0.001 ? "0.001 미만" : p.toFixed(3); };
  var cell = function (name, v) { return [name, v, 0, BIG, 1]; };

  function calcor(host) {
    calc(host, [["노출군", [cell("사건 있음", 30), cell("사건 없음", 70)]], ["비노출군", [cell("사건 있음", 15), cell("사건 없음", 85)]]], function (v) {
      if (Math.min.apply(null, v) === 0) return { say: "0인 칸이 있으면 교차비의 로그와 표준오차를 구할 수 없다. 각 칸에 0.5를 더해 추정하는 방법이 있다." };
      var r = oddsRatio.apply(null, v);
      return { rows: [["교차비(OR)", fmt2(r.or)], ["95% 신뢰구간", "[" + fmt2(r.lo) + ", " + fmt2(r.hi) + "]"], ["상대위험도(RR)", fmt2(r.rr)]],
        say: (r.lo > 1 || r.hi < 1 ? "신뢰구간이 1을 포함하지 않아 0.05 수준에서 연관이 있다고 읽는다." : "신뢰구간이 1을 포함해 0.05 수준에서 연관이 있다고 말하기 어렵다.") + " 환자-대조군 연구에서는 상대위험도를 쓰지 않는다." };
    });
  }
  function calcchi(host) {
    calc(host, [["집단 1", [cell("예", 30), cell("아니오", 20)]], ["집단 2", [cell("예", 18), cell("아니오", 32)]]], function (v) {
      if (!(v[0] + v[1]) || !(v[2] + v[3]) || !(v[0] + v[2]) || !(v[1] + v[3])) return { say: "한 줄이나 한 칸의 합이 0이면 계산할 수 없다." };
      var r = chi2x2.apply(null, v);
      return { rows: [["χ²(자유도 1)", fmt2(r.x)], ["p", pp(r.p)], ["Yates 연속성 수정 χ², p", fmt2(r.y) + ", " + pp(r.py)], ["Cramér의 V(φ)", fmt2(r.v)], ["가장 작은 기대빈도", fmt1(r.min)]],
        say: (r.min < 5 ? "기대빈도가 5보다 작은 칸이 있어 근사가 부정확할 수 있다. 피셔의 정확검정을 함께 본다." : "기대빈도가 모두 5 이상이다.") + " 2×2표의 독립성 검정이다." };
    });
  }
  function calcdx(host) {
    calc(host, [["질환 있음", [cell("검사 양성(TP)", 75), cell("검사 음성(FN)", 25)]], ["질환 없음", [cell("검사 양성(FP)", 15), cell("검사 음성(TN)", 85)]]], function (v) {
      var tp = v[0], fn = v[1], fp = v[2], tn = v[3];
      if (!(tp + fn) || !(fp + tn)) return { say: "질환이 있는 사람과 없는 사람이 각각 한 명 이상 있어야 한다." };
      var se = tp / (tp + fn), sp = tn / (fp + tn), a = wilson(tp, tp + fn), b = wilson(tn, fp + tn);
      var ci = function (c) { return " [" + pct(c[0]) + ", " + pct(c[1]) + "]"; }, div = function (x, y, f) { return y > 0 ? f(x / y) : "구할 수 없음"; };
      return { rows: [["민감도 [95% 신뢰구간]", pct(se) + ci(a)], ["특이도 [95% 신뢰구간]", pct(sp) + ci(b)], ["양성예측도", div(tp, tp + fp, pct)], ["음성예측도", div(tn, tn + fn, pct)], ["양성 우도비", div(se, 1 - sp, fmt2)], ["음성 우도비", div(1 - se, sp, fmt2)]],
        say: "예측도는 이 표의 환자 비율(" + pct((tp + fn) / (tp + fn + fp + tn)) + ")에서만 맞다. 환자와 대조군을 따로 모은 자료라면 그대로 쓰지 않는다. 신뢰구간은 Wilson 방법으로 구했다." };
    });
  }
  function calcppv(host) {
    calc(host, [["검사와 집단", [["민감도(%)", 90, 0, 100, "any"], ["특이도(%)", 95, 0, 100, "any"], ["유병률(%)", 1, 0, 100, "any"]]]], function (v) {
      var se = v[0] / 100, sp = v[1] / 100, pv = v[2] / 100, r = predictive(se, sp, pv), f = function (x) { return isFinite(x) ? pct(x) : "구할 수 없음"; };
      var tp = 10000 * pv * se, fp = 10000 * (1 - pv) * (1 - sp), c = function (x) { return Math.round(x).toLocaleString(); };
      return { rows: [["양성예측도", f(r.ppv)], ["음성예측도", f(r.npv)]],
        say: "1만 명을 검사하면 진양성은 약 " + c(tp) + "명, 위양성은 약 " + c(fp) + "명이다. 검사가 같아도 유병률이 달라지면 두 값이 바뀐다." };
    });
  }
  function calcalpha(host) {
    calc(host, [["응답 자료(한 줄에 한 사람, 칸마다 한 문항)", [["엑셀에서 복사해 붙여넣기", "4 5 4 4\n3 3 2 3\n5 5 4 5\n2 3 2 2\n4 4 5 4\n3 2 3 3", "text"]]]], function (v) {
      var rows = v[0].trim().split(/\n/).map(function (l) { return l.trim().split(/[\s,;]+/).map(Number); });
      if (v[0].length > 2e6) return { say: "자료가 너무 크다." };
      if (rows.length < 2 || rows[0].length < 2) return { say: "두 사람 이상, 두 문항 이상이 필요하다." };
      for (var i = 0; i < rows.length; i++) if (rows[i].length !== rows[0].length || !rows[i].every(isFinite)) return { say: (i + 1) + "번째 줄을 확인해 주세요. 줄마다 숫자 개수가 같아야 하고, 빈칸이나 글자가 없어야 해요." };
      var r = cronbach(rows);
      if (!(r.total > 0)) return { say: "총점이 모두 같아 계산할 수 없다." };
      return { rows: [["크론바흐 알파", fmt2(r.alpha)], ["사람 수, 문항 수", r.n.toLocaleString() + "명, " + r.k + "문항"], ["문항 분산의 합", fmt2(r.items)], ["총점의 분산", fmt2(r.total)]],
        say: (r.alpha < 0 ? "알파가 음수다. 역채점 문항을 뒤집었는지 확인한다." : "역채점 문항은 점수를 뒤집은 뒤 넣어야 한다.") + " 붙여넣은 자료는 이 브라우저 밖으로 나가지 않는다." };
    });
  }

  var KINDS = { calcor: calcor, calcchi: calcchi, calcdx: calcdx, calcppv: calcppv, calcalpha: calcalpha, calcci: calcci, calcd: calcd, calcn: calcn, normal: normal, ci: ci, power: power, pval: pval, corr: corr, regr: regr, tdist: tdist, clt: clt, chisq: chisq, anova: anova, oddsr: oddsr, stderr: stderr, regmean: regmean };
  var hosts = typeof document === "undefined" ? [] : document.querySelectorAll(".ix-fig[data-ix]");
  for (var i = 0; i < hosts.length; i++) {
    var fn = KINDS[hosts[i].getAttribute("data-ix")];
    if (fn) fn(hosts[i]);
  }
  if (typeof module !== "undefined") module.exports = { tpower: tpower, nPerGroup: nPerGroup, meanCi: meanCi, cohenD: cohenD, wilson: wilson, oddsRatio: oddsRatio, chi2x2: chi2x2, predictive: predictive, cronbach: cronbach };
})();
