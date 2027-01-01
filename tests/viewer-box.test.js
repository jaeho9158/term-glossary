const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { applyToHtml, SKIP } = require("../scripts/apply-viewer-box.js");
const { hashContent } = require("../scripts/lib/sitemap-lastmod.js");

test("공개 용어 페이지마다 뷰어 상자와 스크립트가 하나씩 있다(실험 페이지·스텁 제외)", () => {
  const dir = path.join(__dirname, "..", "terms");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(dir, f), "utf8");
    const want = html.includes("<!-- term-extras:sections:start -->") && !SKIP.has(f.slice(0, -5)) ? 2 : 1;
    assert.equal(html.split('<section class="vb-box"').length, want, f);
    assert.equal(html.split("term-viewer-box.js").length, want, f);
  }
});

test("멱등이고, 빼면 원래대로 돌아오고, 사이트맵 수정일 해시를 바꾸지 않는다", () => {
  for (const nl of ["\n", "\r\n"]) {
    const page = ["<body><main>", "  <p>가</p>", "", "  <!-- term-extras:sections:start -->", "  <h2>나</h2>", "</main>", "</body>", ""].join(nl);
    const once = applyToHtml(page);
    assert.notEqual(once, page);
    assert.equal(applyToHtml(once), once);
    assert.equal(applyToHtml(once, false), page);
    assert.equal(hashContent(once), hashContent(page));
  }
});
