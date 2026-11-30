// 출처 문서를 가리키는 표현("문서가 드는 예는…")을 사전 본문 문장으로 바꾼다(사실 추가 없음, 멱등).
// 실제 문서를 이름으로 인용한 문장(ICAO·FDA·scikit-learn 문서 등)은 건드리지 않는다.
// 사용: node scripts/fix-source-phrases.js   (scripts/apply-term-extras.js 다음에 실행)
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const RULES = require("../data/source-phrase-fixes.json"); // { slug: [[찾기, 바꾸기], ...] }
// 정의 문장이 색인에도 복사되는 항목
const IN_INDEX = new Set(["immune-cell"]);

const indexFiles = () => ["terms.json", "terms-index.json", "terms-lite.json", "viewer-index.json",
  ...fs.readdirSync(path.join(ROOT, "viewer-defs")).map((f) => `viewer-defs/${f}`)];

function run() {
  let changed = 0;
  const missed = [];
  for (const [slug, rules] of Object.entries(RULES)) {
    const files = [`terms/${slug}.html`, `data/term-extras/${slug}.json`, ...(IN_INDEX.has(slug) ? indexFiles() : [])];
    for (const rel of files) {
      const file = path.join(ROOT, rel);
      if (!fs.existsSync(file)) continue;
      const text = fs.readFileSync(file, "utf8");
      let next = text;
      for (const [find, to] of rules) next = next.split(find).join(to);
      if (next !== text) { fs.writeFileSync(file, next); changed++; }
    }
    rules.forEach(([find, to], i) => {
      // 뒤 규칙이 같은 자리를 다시 고치면 중간 결과(to)는 남지 않는다.
      const superseded = rules.slice(i + 1).some(([f]) => f.includes(to) || to.includes(f));
      const page = fs.readFileSync(path.join(ROOT, `terms/${slug}.html`), "utf8");
      if (page.includes(find) || (to && !superseded && !find.startsWith("]]") && !page.includes(to))) missed.push(`${slug}: ${find}`);
    });
  }
  console.log(`바뀐 파일 ${changed}, 항목 ${Object.keys(RULES).length}, 못 맞춘 규칙 ${missed.length}`);
  if (missed.length) console.log(missed.join("\n"));
}

if (require.main === module) run();
