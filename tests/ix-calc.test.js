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
