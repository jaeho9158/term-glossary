const test = require("node:test");
const assert = require("node:assert");
const { differs } = require("../scripts/check-audit-sync.js");

test("무해한 차이는 같다고 본다", () => {
  assert.equal(differs("<p>it&#39;s H<sub>2</sub>O</p>\r\n\r\n<p>x</p>", "<p>it's H2O</p>\n  <p>x</p>"), false);
});
test("본문 글자가 다르면 다르다고 본다", () => {
  assert.equal(differs("<p>새 문장</p>", "<p>옛 문장</p>"), true);
});
