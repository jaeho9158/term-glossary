// 생성기들을 돌린 뒤 마지막에 실행하는 정리 단계(멱등).
//   1) en/, 로그인 계열, 용어 10개 미만 분야 허브에 noindex
//   2) en 푸터의 없는 /contact.html → about.html#contact
//   3) noindex 쪽을 사이트맵에서 제거
//   5) compare/ 의 용어 링크 경로 수정, 없는 개념 지도 링크 제거
//   4) 리다이렉트 안내(스텁) 쪽으로 가는 내부 링크를 최종 대상 쪽으로 직접 연결
//   6) 이중 이스케이프로 글자로 보이는 엔티티·인라인 태그 바로잡기(lib/display-fix.js, 용어 JSON 포함)
// 사용: node scripts/site-cleanup.js [--dry]
"use strict";
const fs = require("fs");
const path = require("path");
const posix = path.posix;
const { BASE_URL } = require("./site-config.js");
const { fixDisplay } = require("./lib/display-fix.js");

const ROOT = path.join(__dirname, "..");
const SKIP_DIRS = new Set(["node_modules", "docs", "tests", "diagrams", "data", "scripts", "supabase"]);
const NOINDEX = '<meta name="robots" content="noindex, follow">';
const SMALL_HUB = 10;
const REFRESH_RE = /<meta http-equiv="refresh" content="\d+;\s*url=([^"]+)"/i;
const ROBOTS_NOINDEX_RE = /<meta name="robots" content="[^"]*noindex/i;

function needsNoindex(rel, html) {
  if (rel.startsWith("en/") || /^(login|signup|history)\.html$/.test(rel)) return true;
  if (!rel.startsWith("category/")) return false;
  const m = html.match(/<p>총 (\d+)개 용어/);
  return !!m && Number(m[1]) < SMALL_HUB;
}

function addNoindex(html) {
  if (ROBOTS_NOINDEX_RE.test(html)) return html;
  return html.replace(/<meta charset="UTF-8">(\r?\n)/i, (m, nl) => m + NOINDEX + nl);
}

const fixContact = (html) => html.replace(/href="(?:\.\.\/\.\.\/|\.\.\/|\/)contact\.html"/g, 'href="../../about.html#contact"');

// 링크 → { file: 저장소 기준 경로, suffix: ?…#…, style } (외부·앵커 전용이면 null)
function resolveHref(from, href) {
  const i = href.search(/[?#]/);
  const p = i < 0 ? href : href.slice(0, i);
  const suffix = i < 0 ? "" : href.slice(i);
  if (!p) return null;
  let style = "rel", file;
  if (p.startsWith(BASE_URL + "/")) { style = "abs"; file = p.slice(BASE_URL.length + 1); }
  else if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(p)) return null;
  else if (p.startsWith("/")) { style = "root"; file = p.slice(1); }
  else file = posix.join(posix.dirname(from), p);
  file = posix.normalize(file || ".");
  if (file === "." || file === "./") file = "index.html";
  else if (file.endsWith("/")) file += "index.html";
  return { file, suffix, style };
}

function formatHref(from, file, suffix, style) {
  const clean = file.replace(/(^|\/)index\.html$/, "$1");
  if (style === "abs") return `${BASE_URL}/${clean}${suffix}`;
  if (style === "root") return `/${clean}${suffix}`;
  return (posix.relative(posix.dirname(from), file) || posix.basename(file)) + suffix;
}

const exists = (file) => fs.existsSync(path.join(ROOT, file));
function fixMissing(rel, html) {
  if (rel.startsWith("compare/")) html = html.replace(/(<a\b[^>]*?\shref=")([a-z0-9-]+\.html)(")/g, (m, a, f, b) =>
    (!exists(`compare/${f}`) && exists(`terms/${f}`) ? `${a}../terms/${f}${b}` : m));
  const gone = (href) => { const r = resolveHref(rel, href); return !!r && !exists(r.file); };
  return html
    .replace(/<p class="concept-family-map"><a href="([^"]*)">[^<]*<\/a><\/p>/g, (m, h) => (gone(h) ? "" : m))
    .replace(/<a class="concept-family-more" href="([^"]*)">[^<]*<\/a>/g, (m, h) => (gone(h) ? "" : m));
}

// stubs: Map(스텁 경로 → 최종 대상 경로)
function relink(rel, html, stubs) {
  const SELF = "\u0000self";
  let hit = false;
  // <script> 안의 문자열은 건드리지 않는다.
  let out = html.split(/(<script\b[\s\S]*?<\/script>)/i).map((part, k) => (k % 2 ? part : part.replace(/(<a\b[^>]*?\shref=")([^"]*)(")/g, (m, a, href, b) => {
    const r = resolveHref(rel, href);
    const to = r && stubs.get(r.file);
    if (!to) return m;
    hit = true;
    return a + (to === rel && !r.suffix ? SELF : formatHref(rel, to, r.suffix, r.style)) + b;
  }))).join("");
  if (!hit) return html;
  // 자기 자신이 된 링크: 관련 용어 칩은 지우고, 본문에서는 글자만 남긴다. 같은 칩이 겹치면 하나만 남긴다.
  out = out.replace(/(<div class="related-terms">)([\s\S]*?)(<\/div>)/g, (m, open, body, close) => {
    const seen = new Set();
    return open + body.replace(/([ \t]*)<a\b[^>]*?\shref="([^"]*)"[^>]*>[\s\S]*?<\/a>([ \t]*\r?\n)?/g, (line, sp, href) => {
      if (href === SELF || seen.has(href)) return "";
      seen.add(href);
      return line;
    }) + close;
  });
  return out.replace(/<a\b[^>]*?\shref="\u0000self"[^>]*>([\s\S]*?)<\/a>/g, "$1");
}

function listHtml(dir = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (e.name.startsWith(".") || (!dir && SKIP_DIRS.has(e.name))) continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listHtml(rel));
    else if (e.name.endsWith(".html")) out.push(rel);
  }
  return out;
}

function stubMap(pages) {
  const direct = new Map();
  for (const [rel, html] of pages) {
    const m = html.match(REFRESH_RE);
    if (!m) continue;
    // 대상은 canonical 우선, 없으면 refresh 주소
    const c = html.match(/<link rel="canonical" href="([^"]+)"/);
    const r = resolveHref(rel, c ? c[1] : m[1]);
    if (r && r.file !== rel) direct.set(rel, r.file);
  }
  const final = new Map();
  for (const [from] of direct) {
    let to = direct.get(from);
    const seen = new Set([from]);
    while (direct.has(to) && !seen.has(to)) { seen.add(to); to = direct.get(to); }
    if (!direct.has(to) && pages.has(to)) final.set(from, to);
  }
  return final;
}

// JS 가 글자 그대로 보여 주는 용어 데이터에서는 태그·엔티티 표기를 뗀다.
const cleanData = (text) => text.replace(/<\/?su[bp]>/g, "").replace(/&#x27;/g, "'");

function main() {
  const dry = process.argv.includes("--dry");
  const pages = new Map(listHtml().map((rel) => [rel, fs.readFileSync(path.join(ROOT, rel), "utf8")]));
  const stubs = stubMap(pages);
  const count = { noindex: 0, contact: 0, display: 0, relinked: 0, missing: 0, sitemapUrls: 0, data: 0 };
  const noindexed = new Set();
  const broken = [];
  for (const [rel, html] of pages) {
    let next = fixDisplay(html);
    if (next !== html) count.display++;
    if (needsNoindex(rel, next)) { const n = addNoindex(next); if (n !== next) count.noindex++; next = n; }
    if (rel.startsWith("en/")) { const n = fixContact(next); if (n !== next) count.contact++; next = n; }
    if (!stubs.has(rel)) { const n = relink(rel, next, stubs); if (n !== next) count.relinked++; next = n; }
    { const n = fixMissing(rel, next); if (n !== next) count.missing++; next = n; }
    if (ROBOTS_NOINDEX_RE.test(next)) noindexed.add(rel);
    if (next !== html && !dry) fs.writeFileSync(path.join(ROOT, rel), next);
    for (const m of next.replace(/<script\b[\s\S]*?<\/script>/gi, "").matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
      const r = resolveHref(rel, m[1]);
      if (r && !fs.existsSync(path.join(ROOT, decodeURI(r.file)))) broken.push(`${rel} -> ${m[1]}`);
    }
  }
  const maps = ["sitemap.xml", "sitemap-google.xml"];
  for (const d of ["sitemaps", "sitemaps-google"]) for (const f of fs.readdirSync(path.join(ROOT, d))) if (f.endsWith(".xml")) maps.push(`${d}/${f}`);
  for (const f of maps) {
    const xml = fs.readFileSync(path.join(ROOT, f), "utf8");
    const next = xml.replace(/[ \t]*<url>(?:(?!<\/url>)[\s\S])*<\/url>[ \t]*\r?\n?/g, (block) => {
      const loc = block.match(/<loc>([^<]+)<\/loc>/);
      const r = loc && resolveHref("x", loc[1]);
      if (!r || !noindexed.has(r.file)) return block;
      count.sitemapUrls++;
      return "";
    });
    if (next !== xml && !dry) fs.writeFileSync(path.join(ROOT, f), next);
  }
  const data = ["terms.json", "terms-index.json", "terms-lite.json", "viewer-index.json",
    ...fs.readdirSync(path.join(ROOT, "viewer-defs")).map((f) => `viewer-defs/${f}`)];
  for (const f of data) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    const next = cleanData(text);
    if (next === text) continue;
    count.data++;
    if (!dry) fs.writeFileSync(path.join(ROOT, f), next);
  }
  console.log(JSON.stringify({ stubs: stubs.size, ...count, broken: broken.length }));
  if (broken.length) console.log(broken.slice(0, 80).join("\n"));
}

module.exports = { cleanData, needsNoindex, addNoindex, fixContact, resolveHref, relink, stubMap };
if (require.main === module) main();
