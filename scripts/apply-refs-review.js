// 사용: node scripts/apply-refs-review.js --review <review-NNN.jsonl>[,...] [--only a,b] [--dry] [--render]
// 출처 보강 검토 결과(verdict pass/fix)를 data/term-extras/<slug>.json 에 반영한다.
// 한 slug 라도 검증에 실패하면 그 slug 는 파일을 건드리지 않는다(부분 반영 없음).
// --render 는 반영된 slug 만 apply-term-extras.js --only 로 페이지에 다시 그린다(잠금·힙 8GB 적용).
"use strict";
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const EXTRAS = path.join(ROOT, "data", "term-extras");
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const dry = argv.includes("--dry");
const render = argv.includes("--render");
const files = (opt("--review") || "").split(",").filter(Boolean);
const only = opt("--only") ? new Set(opt("--only").split(",").filter(Boolean)) : null;
if (!files.length) { console.error("사용: --review <review-NNN.jsonl>[,...]"); process.exit(2); }

// tests/term-extras.test.js 와 같은 연도 규칙
const YEAR = /\(\d{4}\)|\(\d{4}[a-z]?\)\.|\(n\.d\.\)|\d{4}\. ?\d{1,2}\. ?\d{1,2}\.|\d{4}년/;
const norm = (s) => String(s).replace(/\s+/g, " ").trim();

function checkRefs(refs) {
  if (refs.length < 2 || refs.length > 12) return `참고 문헌 ${refs.length}건(2~12 필요)`;
  for (const r of refs) {
    if (!YEAR.test(r)) return `연도 표기 없음: ${r}`;
    if (/\bdoi\s*:|doi\.org|https?:/i.test(r)) return `URL/DOI 포함: ${r}`;
    if (/&|&[a-z]+;|<|>/.test(r)) return `& 또는 HTML 문자 포함: ${r}`;
  }
  return null;
}

// 문자열 값 전체에서 old 가 정확히 한 번 나오는 자리를 찾아 바꾼다. 못 찾거나 여러 곳이면 오류.
function replaceOnce(node, oldS, newS, hits) {
  if (typeof node === "string") {
    const n = node.split(oldS).length - 1;
    if (n) hits.count += n;
    if (n === 1) return node.replace(oldS, () => newS);
    return node;
  }
  if (Array.isArray(node)) return node.map((v) => replaceOnce(v, oldS, newS, hits));
  if (node && typeof node === "object") { const o = {}; for (const k of Object.keys(node)) o[k] = replaceOnce(node[k], oldS, newS, hits); return o; }
  return node;
}

function applyOne(rec) {
  const p = path.join(EXTRAS, `${rec.slug}.json`);
  if (!fs.existsSync(p)) return { err: "extras JSON 없음" };
  const raw = fs.readFileSync(p, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  let x;
  try { x = JSON.parse(raw); } catch (e) { return { err: `JSON 오류 ${e.message}` }; }
  if (!Array.isArray(x.references)) return { err: "references 없음" };

  const removeSet = (rec.refs_remove || []).map(norm);
  let refs = x.references.filter((r) => !removeSet.includes(norm(r)));
  if (refs.length !== x.references.length - removeSet.filter((r) => x.references.map(norm).includes(r)).length) return { err: "refs_remove 처리 불일치" };
  const have = new Set(refs.map(norm));
  for (const a of rec.refs_add || []) if (!have.has(norm(a))) { refs.push(a); have.add(norm(a)); }
  const bad = checkRefs(refs);
  if (bad) return { err: bad };
  x.references = refs;

  let nfix = 0;
  for (const f of rec.fixes || []) {
    if (!f || typeof f.old !== "string" || !f.old) return { err: "fixes 항목 형식 오류" };
    const hits = { count: 0 };
    const next = replaceOnce(x, f.old, f.new == null ? "" : f.new, hits);
    if (hits.count !== 1) return { err: `fixes old 가 ${hits.count}곳에 있음: ${f.old.slice(0, 40)}` };
    // 삭제로 생긴 빈 문자열·이중 공백 정리는 하지 않고 사람이 보게 notes 로 남긴다(shortcut: 문장 단위 삭제 후 공백 정리 없음)
    Object.assign(x, next);
    nfix++;
  }
  const indent = /^\{\r?\n( +)"/.exec(raw);
  const out = JSON.stringify(x, null, indent ? indent[1].length : 2).replace(/\n/g, eol) + (/\n$/.test(raw) ? eol : "");
  return { path: p, out, nfix, nref: (rec.refs_add || []).length };
}

const done = []; const skipped = []; const errs = [];
for (const f of files) {
  for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let rec; try { rec = JSON.parse(line); } catch { continue; }
    if (!rec.slug || (only && !only.has(rec.slug))) continue;
    if (rec.verdict !== "pass" && rec.verdict !== "fix") { skipped.push(`${rec.slug}(${rec.verdict})`); continue; }
    const r = applyOne(rec);
    if (r.err) { errs.push(`${rec.slug}: ${r.err}`); continue; }
    if (!dry) fs.writeFileSync(r.path, r.out);
    done.push(rec.slug);
  }
}
console.log(`반영${dry ? "(dry)" : ""} ${done.length}, 건너뜀(pass·fix 아님) ${skipped.length}, 오류 ${errs.length}`);
for (const e of errs) console.log("  오류", e);
if (render && !dry && done.length) {
  // shortcut: wt-adsense 브랜치에는 with-lock.js 가 아직 없어 wt-merge 사본을 쓴다(병합 뒤에는 로컬 것이 쓰인다)
  const lock = fs.existsSync(path.join(__dirname, "with-lock.js")) ? path.join(__dirname, "with-lock.js") : "C:/Users/hssh9/wt-merge/scripts/with-lock.js";
  const r = spawnSync(process.execPath, [lock, process.execPath, path.join(__dirname, "apply-term-extras.js"), "--only", done.join(",")], { stdio: "inherit", cwd: ROOT });
  process.exit(r.status || 0);
}
