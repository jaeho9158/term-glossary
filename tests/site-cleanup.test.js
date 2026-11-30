// scripts/site-cleanup.js : 스텁 링크 직결·noindex 의 멱등성.
const test = require("node:test");
const assert = require("node:assert");
const { needsNoindex, addNoindex, relink, stubMap } = require("../scripts/site-cleanup.js");

const stub = (to) => `<meta http-equiv="refresh" content="0; url=${to}">`;

test("스텁 사슬을 최종 대상으로 풀고, 자기 링크와 겹친 칩은 지운다", () => {
  const stubs = stubMap(new Map([["terms/a.html", stub("b.html")], ["terms/b.html", stub("c.html")], ["terms/c.html", ""], ["stat/x.html", stub("../terms/me.html")], ["terms/me.html", ""]]));
  assert.strictEqual(stubs.get("terms/a.html"), "terms/c.html");
  const html = '<p><a href="../stat/x.html">나</a> <a href="a.html#k">가</a></p>\n<div class="related-terms">\n    <a href="a.html">A</a>\n    <a href="c.html">C</a>\n    <a href="../stat/x.html">나</a>\n  </div>';
  const out = relink("terms/me.html", html, stubs);
  assert.strictEqual(out, '<p>나 <a href="c.html#k">가</a></p>\n<div class="related-terms">\n    <a href="c.html">A</a>\n  </div>');
  assert.strictEqual(relink("terms/me.html", out, stubs), out);
});

test("noindex: 대상만, 한 번만", () => {
  assert.ok(needsNoindex("category/cyber.html", "<p>총 3개 용어 ·"));
  assert.ok(!needsNoindex("category/cs.html", "<p>총 10개 용어 ·"));
  assert.ok(needsNoindex("en/terms/x.html", "") && needsNoindex("login.html", "") && !needsNoindex("about.html", ""));
  const once = addNoindex('<meta charset="UTF-8">\r\n<title>');
  assert.ok(once.includes('noindex, follow">\r\n<title>'));
  assert.strictEqual(addNoindex(once), once);
});

test("이중 이스케이프: 보이는 글자만 바로잡고, script 와 일반 비교 기호는 둔다", () => {
  const { fixDisplay } = require("../scripts/lib/display-fix.js");
  const html = '<meta content="K&lt;sub&gt;d&lt;/sub&gt;"><p>R &amp;amp; D, &amp;quot;a&amp;quot;, &lt;code&gt;p&lt;sub&gt;A&lt;/sub&gt;&lt;/code&gt;, a &lt; b</p><script>"&amp;amp;"</script>';
  const out = fixDisplay(html);
  assert.strictEqual(out, '<meta content="Kd"><p>R &amp; D, &quot;a&quot;, <code>p<sub>A</sub></code>, a &lt; b</p><script>"&amp;amp;"</script>');
  assert.strictEqual(fixDisplay(out), out);
});

test("cleanData: 용어 JSON 의 sub/sup 태그와 &#x27; 를 글자로 바꾼다", () => {
  const { cleanData } = require("../scripts/site-cleanup.js");
  assert.strictEqual(cleanData('{"d":"Na<sup>+</sup> Lenders&#x27;"}'), '{"d":"Na+ Lenders\'"}');
});

test("지어낸 예문 제거: 모든 규칙이 반영되어 있고 다시 돌려도 같다", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const { apply } = require("../scripts/remove-invented-examples.js");
  const rules = require("../data/invented-example-removals.json");
  for (const [slug, r] of Object.entries(rules)) {
    const html = fs.readFileSync(path.join(__dirname, "..", "terms", `${slug}.html`), "utf8");
    assert.ok(apply(html, r) === html, slug);
  }
});
