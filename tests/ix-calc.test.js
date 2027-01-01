// 내 숫자로 계산하기(assets/ix-figures.js)의 계산값. 기준값은 SciPy(비중심 t분포, t분포)로 구했다.
const { test } = require("node:test");
const assert = require("node:assert");
const { tpower, nPerGroup, meanCi, cohenD } = require("../assets/ix-figures.js");

test("집단당 표본 크기가 비중심 t분포 계산과 같다", () => {
  for (const [d, pw, a, n] of [[0.5, 0.8, 0.05, 64], [0.2, 0.8, 0.05, 394], [0.8, 0.8, 0.05, 26], [0.5, 0.9, 0.05, 86], [0.5, 0.8, 0.01, 96], [3, 0.8, 0.05, 4]]) assert.equal(nPerGroup(d, pw, a), n);
  assert.ok(Math.abs(tpower(0.5, 64, 0.05) - 0.80146) < 1e-4);
});
test("평균의 신뢰구간과 코헨의 d", () => {
  const c = meanCi(71, 5.25, 10, 95), r = cohenD(75, 10, 30, 70, 10, 30);
  assert.deepEqual([c.lo.toFixed(2), c.hi.toFixed(2)], ["67.24", "74.76"]);
  assert.deepEqual([r.d.toFixed(2), r.g.toFixed(3), r.p.toFixed(4)], ["0.50", "0.494", "0.0577"]);
});

test("2×2표 계산이 용어 페이지의 예와 같다", () => {
  const { oddsRatio, chi2x2, wilson, predictive, cronbach } = require("../assets/ix-figures.js");
  const o = oddsRatio(30, 70, 15, 85), c = chi2x2(30, 20, 18, 32), w = wilson(90, 100);
  assert.deepEqual([o.or, o.lo, o.hi, o.rr].map((x) => x.toFixed(2)), ["2.43", "1.21", "4.87", "2.00"]);
  assert.deepEqual([c.x.toFixed(2), c.p.toFixed(3), c.y.toFixed(2), c.py.toFixed(3), c.v.toFixed(2), c.min], ["5.77", "0.016", "4.85", "0.028", "0.24", 24]);
  assert.deepEqual(w.map((x) => (x * 100).toFixed(1)), ["82.6", "94.5"]);
  assert.deepEqual([0.01, 0.1, 0.3].map((p) => (predictive(0.9, 0.95, p).ppv * 100).toFixed(1)), ["15.4", "66.7", "88.5"]);
  // 두 문항이 똑같으면 알파는 1, 분산이 각각 1인 두 문항의 상관이 0.5이면 2×0.5/(1+0.5)
  assert.equal(cronbach([[1, 1], [2, 2], [3, 3]]).alpha, 1);
  assert.ok(Math.abs(cronbach([[1, 1], [2, 3], [3, 2]]).alpha - 2 / 3) < 1e-12);
});
