// 지어낸 예문(논문 문장을 흉내 낸 만든 문장)을 지운다. 규칙에 적힌 문자열만 지우므로 멱등.
// 사용: node scripts/remove-invented-examples.js   (scripts/apply-term-extras.js 보다 먼저 실행)
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const RULES = require("../data/invented-example-removals.json"); // { slug: [[찾기, 바꾸기], ...] }

// term-extras JSON 은 문자열이 JSON 이스케이프되어 있어 그 꼴도 함께 바꾼다.
const escaped = (s) => JSON.stringify(s).slice(1, -1);
function apply(text, rules) {
  for (const [find, to] of rules) text = text.split(find).join(to).split(escaped(find)).join(escaped(to));
  return text;
}

function run() {
  let changed = 0;
  const missed = [];
  for (const [slug, rules] of Object.entries(RULES)) {
    for (const rel of [`terms/${slug}.html`, `data/term-extras/${slug}.json`]) {
      const file = path.join(ROOT, rel);
      if (!fs.existsSync(file)) continue;
      const text = fs.readFileSync(file, "utf8");
      const next = apply(text, rules);
      if (next !== text) { fs.writeFileSync(file, next); changed++; }
      if (rules.some(([find]) => next.includes(find) || next.includes(escaped(find)))) missed.push(rel);
    }
  }
  console.log(`바뀐 파일 ${changed}, 항목 ${Object.keys(RULES).length}, 남은 예문 ${missed.length}`);
  if (missed.length) console.log(missed.join("\n"));
}

module.exports = { apply };
if (require.main === module) run();
