// 도해 스펙 전체 렌더 검사. illus-insert.test.js 와 다른 파일이라 두 전수 렌더가 동시에 돈다
const test = require("node:test");
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { ONLY, keep } = require("./helpers/test-slugs.js");

const ROOT = path.join(__dirname, "..");

test("코드 SVG 스펙 338개: 모두 렌더되고 라벨 겹침이 남지 않는다", () => {
  const { renderSVG, templates } = require("../scripts/svg-illus/src/index.js");
  const dir = path.join(ROOT, "data", "illus", "specs");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json") && keep(f.slice(0, -5)));
  assert.ok(ONLY || files.length >= 324, `스펙 수: ${files.length}`);
  for (const f of files) {
    const r = renderSVG(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), { templates });
    assert.deepStrictEqual(r.report.unresolved, [], f);
  }
});
