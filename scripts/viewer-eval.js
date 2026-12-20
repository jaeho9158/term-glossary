// 뷰어 용어 매칭 채점기. docs/viewer-corpus/README.md 참고.
//
// 뷰어(assets/term-match.js)와 같은 인덱스(viewer-index.json)와 같은 매칭 함수
// (buildExactIndex/matchTermsWithIndex)를 그대로 돌려서, 브라우저에서 보는
// 결과와 채점 결과가 어긋나지 않게 한다. PDF 텍스트 추출도 뷰어와 같은
// pdf.js + joinTextItems 경로를 쓴다.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CORPUS = path.join(ROOT, "docs", "viewer-corpus");
const viewer = require(path.join(ROOT, "assets", "term-match.js"));

function loadIndex() {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "viewer-index.json"), "utf8"));
  return viewer.decodeViewerIndex(raw);
}

// 뜻 키워드(규칙 1)는 viewer-defs 청크에 있다(라운드 4). 뷰어의 attachDefinitions와
// 같게 매칭된 용어의 청크만 읽어 match.sense를 채운다.
const chunkCache = new Map();
function attachSense(matches) {
  for (const m of matches) {
    const bucket = viewer.defBucket(m.slug);
    if (!chunkCache.has(bucket)) {
      const file = path.join(ROOT, "viewer-defs", String(bucket).padStart(3, "0") + ".json");
      chunkCache.set(bucket, fs.existsSync(file) ? viewer.decodeDefChunk(JSON.parse(fs.readFileSync(file, "utf8"))) : new Map());
    }
    const entry = chunkCache.get(bucket).get(m.slug);
    m.sense = entry ? entry.sense : m.sense || [];
    if (entry && entry.outside) m.oaOutside = true;
    if (entry && typeof entry.fieldGroups === "string") m.fieldGroups = entry.fieldGroups;
  }
  return matches;
}

async function extractPdfText(file) {
  const toUrl = (p) => p.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "file:///$1:");
  const vendor = path.join(ROOT, "assets", "vendor", "pdfjs");
  const pdfjs = await import(toUrl(path.join(vendor, "pdf.min.mjs")));
  // Node에서는 워커 경로를 자동으로 못 찾아 "fake worker" 설정에 실패한다. 명시해 준다.
  pdfjs.GlobalWorkerOptions.workerSrc = toUrl(path.join(vendor, "pdf.worker.min.mjs"));
  const data = new Uint8Array(fs.readFileSync(file));
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(viewer.joinTextItems(content.items));
  }
  return pages.join("\n\n");
}

async function readDocText(base) {
  if (fs.existsSync(base + ".txt")) return fs.readFileSync(base + ".txt", "utf8");
  if (fs.existsSync(base + ".pdf")) return extractPdfText(base + ".pdf");
  return null;
}

function listDocs() {
  if (!fs.existsSync(CORPUS)) return [];
  return fs.readdirSync(CORPUS)
    .filter((f) => f.endsWith(".expected.json"))
    .map((f) => f.replace(/\.expected\.json$/, ""))
    .sort();
}

// 패널 정렬은 뷰어의 sortMatches와 같다(score 오름차순 → count 내림차순).
// nested 검사: 짧은 용어의 순위가 긴 용어보다 앞이면 정렬 오류.
function rankOf(matches, slug) {
  const i = matches.findIndex((m) => m.slug === slug);
  return i === -1 ? Infinity : i;
}

// ---- 진단(--why): 잡힌 용어마다 본문의 어떤 글자가 어떤 이름으로 잡혔나 ----------------
// 별칭 오탐은 "미분류"에 섞여 오탐률에 드러나지 않는다. 규칙별로 세고 표면형을 그대로 보여 준다.
function ruleOf(surface, term) {
  const norm = (x) => String(x || "").toLowerCase().replace(/[-_\s'’]/g, "");
  const key = norm(surface);
  const ko = norm(term.title_ko);
  if (ko === key) return "표제어";
  if (norm(term.title_en) === key || norm(term.title_en) + "s" === key) return "영문명";
  if (!/[가-힣]/.test(surface)) return "약어 별칭";
  const bracket = /^([^(]+)\((.+)\)$/.exec(ko);
  if (bracket && bracket[1] === key) return "괄호 앞부분";
  if (bracket && bracket[2] === key) return "괄호 안";
  return ko.includes(key) ? "표제어 조각" : "다른 말 별칭";
}

async function explain(names, index, terms) {
  const totals = new Map();
  for (const name of names) {
    const text = fs.existsSync(name) ? fs.readFileSync(name, "utf8") : await readDocText(path.join(CORPUS, name));
    if (!text) { console.log(`\n[${name}] 본문 없음`); continue; }
    const matches = viewer.applySenseToMatches(attachSense(viewer.matchTermsWithIndex(text, index)), text).filter((m) => !m.distant);
    console.log(`\n[${name}] 잡힘 ${matches.length}`);
    for (const m of matches) {
      const surfaces = new Map();
      for (const o of m.occurrences) {
        const surface = text.slice(o.start, o.start + o.length).replace(/\s+/g, " ");
        if (!surfaces.has(surface)) surfaces.set(surface, { n: 0, at: o.start });
        surfaces.get(surface).n++;
      }
      const rules = [...surfaces.keys()].map((x) => ruleOf(x, terms.get(m.slug)));
      const rule = rules.find((r) => r === "표제어" || r === "영문명") || rules[0];
      totals.set(rule, (totals.get(rule) || 0) + 1);
      const { at } = surfaces.values().next().value;
      console.log(`  ${rule}\t${[...surfaces].map(([x, v]) => `${x}×${v.n}`).join(", ")} → ${m.title_ko}(${m.slug})\t…${text.slice(Math.max(0, at - 25), at + 35).replace(/\s+/g, " ")}…`);
    }
  }
  console.log("\n규칙별:", [...totals].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(", "));
}

async function gradeDoc(name, index, terms, verbose) {
  const base = path.join(CORPUS, name);
  const spec = JSON.parse(fs.readFileSync(base + ".expected.json", "utf8"));
  const text = await readDocText(base);
  if (text === null) return { name, error: "본문 파일 없음(.pdf/.txt)" };
  if (!text.trim()) return { name, error: "추출된 텍스트 없음(스캔본?)", scanned: true };

  // 뷰어처럼 매칭 → 청크에서 뜻 키워드 채우기 → 규칙 1 후처리 순서로 돈다.
  const all = viewer.applySenseToMatches(attachSense(viewer.matchTermsWithIndex(text, index)), text);
  // 분야 거리로 강등된 용어(distant)는 밑줄 없이 "다른 분야" 맨 아래에만 있어
  // 사용자 체감과 같게 "잡힘"에서 뺀다. 그중 정답인 것은 "강등 미탐"으로 따로 센다.
  const matches = all.filter((m) => !m.distant);
  const distant = all.filter((m) => m.distant);
  const got = new Set(matches.map((m) => m.slug));
  const expected = new Set(spec.expected || []);
  const notExpected = new Set(spec.not_expected || []);

  const distantSlugs = new Set(distant.map((m) => m.slug));
  const distantMissed = [...expected].filter((s) => distantSlugs.has(s));
  // 강등 규칙의 정밀도: 강등된 것 중 오탐 표시(not_expected)였던 것
  const distantFp = [...notExpected].filter((s) => distantSlugs.has(s));
  const missed = [...expected].filter((s) => !got.has(s) && !distantSlugs.has(s));
  const falsePos = [...notExpected].filter((s) => got.has(s));
  const unlabeled = [...got].filter((s) => !expected.has(s) && !notExpected.has(s));
  const orderErrors = (spec.nested || []).filter(([long, short]) => rankOf(matches, short) < rankOf(matches, long));

  return { name, text, matches, distant, distantMissed, distantFp, expected, notExpected, missed, falsePos, unlabeled, orderErrors, verbose };
}

function title(terms, slug) {
  const t = terms.get(slug);
  return t ? `${slug}(${t.title_ko})` : slug;
}

async function main() {
  const args = process.argv.slice(2);
  const decoded = loadIndex();
  const terms = new Map(decoded.map((t) => [t.slug, t]));

  if (args[0] === "--find") {
    const q = args.slice(1).join(" ").toLowerCase();
    for (const t of decoded) {
      if (t.title_ko.includes(q) || t.title_en.toLowerCase().includes(q) || t.slug.includes(q)) {
        console.log(`${t.slug}\t${t.title_ko}\t${t.title_en}\t${t.categories[0] || ""}`);
      }
    }
    return;
  }

  const index = viewer.buildExactIndex(decoded);
  if (args[0] === "--why") return explain(args.length > 1 ? args.slice(1) : listDocs(), index, terms);
  const docs = args.length ? args : listDocs();
  if (!docs.length) {
    console.log(`말뭉치가 비어 있습니다: ${CORPUS}\nREADME.md대로 NAME.pdf + NAME.expected.json을 넣으세요.`);
    return;
  }

  let sumExp = 0, sumMissed = 0, sumGot = 0, sumFp = 0, sumOrder = 0, sumDistant = 0, sumDistantMissed = 0, sumDistantFp = 0;
  for (const name of docs) {
    const r = await gradeDoc(name, index, terms, args.length === 1);
    if (r.error) { console.log(`\n[${name}] ${r.error}`); continue; }
    sumExp += r.expected.size; sumMissed += r.missed.length;
    // 정답이 0인 문서(정답지 미작성·대조군)는 잡힌 전부가 오탐으로 잡혀 비율을 왜곡하므로
    // 오탐 합계(분자·분모)에서 뺀다. 문서별 줄에는 그대로 나온다.
    if (r.expected.size > 0) { sumGot += r.matches.length; sumFp += r.falsePos.length; }
    else console.log(`\n[${name}] 정답 0 — 오탐 합계에서 제외`);
    sumOrder += r.orderErrors.length;
    sumDistant += r.distant.length; sumDistantMissed += r.distantMissed.length; sumDistantFp += r.distantFp.length;
    console.log(`\n[${name}] 잡힘 ${r.matches.length} / 정답 ${r.expected.size} — 미탐 ${r.missed.length}, 오탐 ${r.falsePos.length}, 미분류 ${r.unlabeled.length}, 정렬 오류 ${r.orderErrors.length}, 강등 ${r.distant.length}(강등 미탐 ${r.distantMissed.length})`);
    if (r.distantMissed.length) console.log("  강등 미탐:", r.distantMissed.map((s) => title(terms, s)).join(", "));
    if (r.missed.length) console.log("  미탐:", r.missed.map((s) => title(terms, s)).join(", "));
    if (r.falsePos.length) console.log("  오탐:", r.falsePos.map((s) => title(terms, s)).join(", "));
    for (const [l, s] of r.orderErrors) console.log(`  정렬 오류: ${title(terms, s)} 가 ${title(terms, l)} 보다 위`);
    if (r.verbose) {
      console.log("  잡힌 용어(패널 순서):");
      r.matches.forEach((m, i) => console.log(`   ${String(i + 1).padStart(3)}. ${m.slug} ${m.title_ko} ×${m.count}`));
    } else if (r.unlabeled.length) {
      console.log("  미분류:", r.unlabeled.slice(0, 15).map((s) => title(terms, s)).join(", ") + (r.unlabeled.length > 15 ? ` … 외 ${r.unlabeled.length - 15}` : ""));
    }
  }
  const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + "%" : "-");
  console.log(`\n합계: 미탐 ${sumMissed}/${sumExp} (${pct(sumMissed, sumExp)}), 오탐 ${sumFp}/${sumGot} (${pct(sumFp, sumGot)}), 정렬 오류 ${sumOrder}, 강등 ${sumDistant}(강등 미탐 ${sumDistantMissed})`);
  console.log(`강등 중 오탐 ${sumDistantFp} / 정답 ${sumDistantMissed} (나머지 ${sumDistant - sumDistantFp - sumDistantMissed}는 미분류)`);
  console.log("목표: 미탐 ≤ 10%, 오탐 ≤ 10%, 정렬 오류 0");
}

main().catch((e) => { console.error(e); process.exit(1); });
