// 감사 동기화 검사: 데이터(term-extras·term-sourced·term-usage)로 다시 그린 본문이 terms/<slug>.html 과 다르면 그 slug 를 출력한다. 파일은 고치지 않는다.
// 사용: node scripts/check-audit-sync.js [--only a,b]   (다르면 종료 코드 1)
const fs = require("fs");
const path = require("path");
const { applyToHtml, dropFakeSection, normalizeEol } = require("./apply-term-extras.js");

const ROOT = path.join(__dirname, "..");
const rd = (p, fb) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return fb; } };

// 무해한 차이(작은따옴표 표기, 줄바꿈, 빈 줄, 줄 앞뒤 공백)를 지우고 비교한다. 아래첨자는 표기 정리 차이라 태그만 뺀다.
const norm = (s) => normalizeEol(s).replace(/&#39;|&apos;/g, "'").replace(/<\/?sub>/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
const differs = (a, b) => norm(a) !== norm(b);

function main() {
  const oi = process.argv.indexOf("--only");
  const only = oi >= 0 ? process.argv[oi + 1].split(",").filter(Boolean) : null;
  const extrasDir = path.join(ROOT, "data", "term-extras");
  const hasExtras = new Set(fs.readdirSync(extrasDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)));
  const bad = [];
  for (const f of fs.readdirSync(path.join(ROOT, "terms"))) {
    const slug = f.slice(0, -5);
    if (!f.endsWith(".html") || (only && !only.includes(slug))) continue;
    const html = fs.readFileSync(path.join(ROOT, "terms", f), "utf8");
    const next = hasExtras.has(slug)
      ? applyToHtml(html, slug, rd(path.join(extrasDir, slug + ".json")), rd(path.join(ROOT, "data", "term-usage", slug + ".json"), []))
      : dropFakeSection(html);
    if (next !== null && differs(next, html)) bad.push(slug);
  }
  bad.forEach((s) => console.log(s));
  console.log(`다른 쪽 ${bad.length}`);
  process.exitCode = bad.length ? 1 : 0;
}

module.exports = { norm, differs };
if (require.main === module) main();
