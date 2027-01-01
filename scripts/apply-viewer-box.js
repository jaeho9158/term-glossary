// 용어 페이지에 "읽는 논문에서 용어 찾기" 상자를 끼운다(멱등). 붙여넣은 글은 assets/term-viewer-box.js 가 논문 뷰어로 넘긴다.
// 위치: "왜 중요한가" 바로 뒤, <!-- term-extras:sections:start --> 앞. 이 표시가 없는 페이지(이동용 스텁)는 건너뛴다.
// 사용: node scripts/apply-viewer-box.js [--dry]
const fs = require("fs");
const path = require("path");

const TERMS_DIR = path.join(__dirname, "..", "terms");
// 제목 비교 실험(2026-12-20) 페이지. 2027-01-23 뒤에 이 목록을 비우고 다시 돌린다.
const SKIP = new Set(["positive-control-toxicology", "bronfenbrenner-ecological-systems-theory", "neutralization-reaction", "negative-control-toxicology", "stagnation-theory", "difference-principle", "habitus", "beer-lambert-law", "thurstone-scale", "dap", "catalase", "elisa", "original-position", "pcr", "false-positive", "veil-of-ignorance", "newtons-law-of-cooling", "heteronomy-theory", "creatine-kinase", "code-blue"]);

const ANCHOR = /[ ]*<!-- term-extras:sections:start -->/;
const BLOCK_RE = /[ ]*<!-- viewer-box:start -->[\s\S]*?<!-- viewer-box:end -->\r?\n(\r?\n)?/g;
const SCRIPT = '<script src="../assets/term-viewer-box.js"></script>';
const BLOCK = `  <!-- viewer-box:start -->
  <section class="vb-box" aria-labelledby="vb-h">
    <h2 id="vb-h">읽는 논문에서 용어 찾기</h2>
    <textarea aria-labelledby="vb-h" placeholder="초록이나 본문 일부를 붙여넣어 보세요."></textarea>
    <div class="vb-row"><button type="button">용어 찾기</button><a href="../viewer.html">PDF로 열기</a></div>
  </section>
  <!-- viewer-box:end -->

`;

function applyToHtml(html, on = true) {
  const nl = html.includes("\r\n") ? "\r\n" : "\n";
  const bare = html.replace(BLOCK_RE, "").replace(SCRIPT + nl, "");
  if (!on || !ANCHOR.test(bare)) return bare;
  return bare
    .replace(ANCHOR, (m) => BLOCK.replace(/\n/g, nl) + m)
    .replace("</body>", () => SCRIPT + nl + "</body>");
}

function main() {
  const dry = process.argv.includes("--dry");
  let changed = 0;
  for (const f of fs.readdirSync(TERMS_DIR).filter((x) => x.endsWith(".html"))) {
    const p = path.join(TERMS_DIR, f);
    const html = fs.readFileSync(p, "utf8");
    const next = applyToHtml(html, !SKIP.has(f.slice(0, -5)));
    if (next === html) continue;
    changed++;
    if (!dry) fs.writeFileSync(p, next, "utf8");
  }
  console.log(`뷰어 상자: ${changed}개 ${dry ? "변경 예정" : "갱신"}`);
}

if (require.main === module) main();
module.exports = { applyToHtml, SKIP };
