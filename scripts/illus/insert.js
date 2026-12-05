#!/usr/bin/env node
// 도해(illustration) 삽입: data/illus/<slug>.json → terms/<slug>.html
//   node scripts/illus/insert.js            반영(바뀐 페이지만 씀)
//   node scripts/illus/insert.js --dry-run  무엇이 바뀔지 출력만
//   node scripts/illus/insert.js --skip=a,b  해당 slug의 페이지는 건드리지 않는다(다른 세션이 편집 중일 때). 매니페스트에는 그대로 남긴다.
//
// - 블록은 <!-- term-illus:start --> … <!-- term-illus:end --> 로 감싸고, 재실행하면 마커 사이만 갈아 끼운다.
// - 위치: 도식 블록(<!-- concept-diagram:end -->)이 있으면 그 뒤, 없으면 정의 박스 뒤.
//   도식 insert.js 는 정의 박스 바로 뒤에 넣으므로 나중에 도식이 생겨도 순서는 정의 → 도식 → 도해로 유지된다.
// - figure 는 통합 엔진(svg-illus)과 같은 마크업: figure.si-figure[data-kind=illus] > .si-frame + figcaption(도식 insert.js 가 지우는 term-figure 와 다름).
// - 코드 SVG(assets/illus/<slug>.svg)는 인라인으로 넣는다(사이트 CSS 변수로 다크 모드 색이 바뀜).
//   이 SVG와 기호 범례는 data/illus/specs/<slug>.json(svg-illus 스펙)에서 나온다. 고치려면 스펙을 고치고
//   node scripts/illus/build-svg.js 로 SVG를 다시 만든 뒤 이 스크립트를 돌린다.
// - 위키미디어 공용 그림은 assets/illus 의 축소본을 loading="lazy" 로 넣고, 출처·라이선스를 그림 아래에 적는다.
// - 데이터에서 빠진 slug 는 data/illus/inserted.json 매니페스트로 찾아 블록을 지운다.
"use strict";
const fs = require("fs");
const path = require("path");
// svg-illus는 ESM이지만 Node 22.12+ 에서는 require로 동기 로드된다.
const { legendHTML, toHtml } = require("../svg-illus/src/index.js");
const { syncFigureDownloadTag } = require("../lib/figure-download-tag.js");

const ROOT = path.join(__dirname, "..", "..");
const DATA_DIR = path.join(ROOT, "data", "illus");
const SPEC_DIR = path.join(DATA_DIR, "specs"); // 코드 SVG의 svg-illus 스펙(scripts/illus/build-svg.js가 assets/illus/*.svg로 렌더)
const MANIFEST = path.join(DATA_DIR, "inserted.json");
const START = "<!-- term-illus:start -->";
const END = "<!-- term-illus:end -->";
const CSS_HREF = "../assets/term-illus.css";
const BLOCK = /(?:\r?\n)?[ \t]*<!-- term-illus:start -->[\s\S]*?<!-- term-illus:end -->[ \t]*(?=\r?\n|$)/;
const DIAGRAM_END = /<!-- concept-diagram:end -->[ \t]*\r?\n/;
const DEF_BOX = /<div class="definition-box">[\s\S]*?<\/div>[ \t]*\r?\n/;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NO_URL_OK = new Set(["CC0", "Public domain", "PD"]);
const ALLOWED_LICENSE = /^(CC0|Public domain|PD|CC BY(-SA)? [0-9.]+( [a-z]+)?)$/i;

// 데이터 검사: 공용 그림은 작성자·라이선스·라이선스 URL·원본 페이지가 꼭 있어야 하고, NC/ND 는 거부한다.
function validate(d) {
  const errs = [];
  if (!d || !d.slug || !/^[a-z0-9-]+$/.test(d.slug)) errs.push("slug");
  if (!d.caption) errs.push("caption");
  if (!d.credit || !d.credit.author) errs.push("credit.author");
  if (d.method === "commons") {
    const c = d.credit || {};
    if (!c.license) errs.push("credit.license");
    else if (!ALLOWED_LICENSE.test(c.license) || /\b(NC|ND)\b/.test(c.license)) errs.push("credit.license 허용 밖: " + c.license);
    if (!NO_URL_OK.has(c.license) && !c.licenseUrl) errs.push("credit.licenseUrl");
    const paper = c.kind === "paper"; // 오픈액세스 논문 그림(pageUrl은 논문 DOI·전문 링크)
    if (!c.pageUrl || !(paper ? /^https:\/\//.test(c.pageUrl) : /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(c.pageUrl))) errs.push("credit.pageUrl");
    if (paper && !(c.year && c.title && c.journal && c.fig)) errs.push("credit 논문 정보(year·title·journal·fig)");
    if (!d.image || !/^assets\/illus\/[a-z0-9-]+\.(jpg|png|webp)$/.test(d.image.src) || !(d.image.width > 0) || !(d.image.height > 0)) errs.push("image");
    if (!d.alt) errs.push("alt");
  } else if (d.method === "svg") {
    if (!d.svg || !/^assets\/illus\/[a-z0-9-]+\.svg$/.test(d.svg)) errs.push("svg");
    if (!Array.isArray(d.sources) || !d.sources.length) errs.push("sources");
  } else errs.push("method");
  return errs;
}

function renderLegend(d) {
  if (!d.legend || !d.legend.length) return "";
  const items = d.legend.map((x) => `<div><dt class="k-${esc(x.kind)}">${x.symHtml}</dt><dd>${x.desc}</dd></div>`).join("");
  return `<dl class="illus-legend" aria-label="기호 설명">${items}</dl>`;
}
function renderTable(d) {
  const t = d.labelTable;
  if (!t) return "";
  // 설명이 하나도 없으면 설명 열을 통째로 뺀다.
  const hide = t.hideDesc || t.rows.every((r) => !r.desc);
  const rows = t.rows.map((r) => `<tr><td class="n">${r.n}</td><td lang="${esc(t.lang)}" class="orig">${r.origHtml}</td><td>${r.link ? `<a href="${esc(r.link.replace(/^\/terms\//, ""))}">${esc(r.ko)}</a>` : esc(r.ko)}</td>${hide ? "" : `<td>${r.desc ? esc(r.desc) : ""}</td>`}</tr>`).join("");
  const tr = d.captionTranslation ? `<p class="illus-note">원문 설명: <span lang="${esc(t.lang)}">${esc(d.captionTranslation.original)}</span> → ${esc(d.captionTranslation.ko)}</p>` : "";
  const note = d.tableNote ? `<p class="illus-note">${esc(d.tableNote)}</p>` : "";
  return `${tr}${note}<div class="illus-table-wrap"><table class="illus-labels"><caption>그림 속 라벨 대응표${t.order ? ` (${esc(t.order)})` : ""}</caption><thead><tr><th scope="col">#</th><th scope="col">원문</th><th scope="col">한국어</th>${hide ? "" : '<th scope="col">설명</th>'}</tr></thead><tbody>${rows}</tbody></table></div>`;
}
// 캡션의 TeX식 첨자(x_{i}, x^{2})를 sub/sup으로 바꾼다.
const scripts = (s) => s.replace(/_\{([^{}]*)\}|_([A-Za-z0-9])(?![A-Za-z0-9])/g, (m, a, b) => `<sub>${a ?? b}</sub>`).replace(/\^\{([^{}]*)\}/g, "<sup>$1</sup>");
// 캡션의 분수({frac:n,d} 또는 \frac{n}{d})는 MathML로, 나머지는 첨자만 바꾼다.
const FRAC_SPLIT = /(\\frac\{(?:[^{}]|\{[^{}]*\})*\}\{(?:[^{}]|\{[^{}]*\})*\}|\{frac:(?:[^,{}]|\{[^{}]*\})+,(?:[^{}]|\{[^{}]*\})+\})/;
const captionHtml = (s) => s.split(FRAC_SPLIT).map((p, k) => (k % 2 ? toHtml(p) : scripts(esc(p)))).join("");
function renderCredit(d) {
  const c = d.credit;
  if (d.method === "commons") {
    const lic = c.licenseUrl ? `<a href="${esc(c.licenseUrl)}" rel="license noopener" target="_blank">${esc(c.license)}</a>` : esc(c.license);
    // 오픈액세스 논문 그림: 그림: 저자 외(연도), 『제목』, 학술지, Fig. N, 라이선스
    if (c.kind === "paper") return `<small class="illus-credit">그림: ${esc(c.author)}(${esc(c.year)}), 『<a href="${esc(c.pageUrl)}" rel="noopener" target="_blank">${esc(c.title)}</a>』, ${esc(c.journal)}, ${esc(c.fig)}, ${lic}${c.modified ? ` · 변경: ${esc(c.modified)}` : ""}</small>`;
    return `<small class="illus-credit">그림: <a href="${esc(c.pageUrl)}" rel="noopener" target="_blank">${esc(c.author)}</a>, ${lic}, 위키미디어 공용${c.modified ? ` · 변경: ${esc(c.modified)}` : ""}</small>`;
  }
  // 자기 사이트 페이지는 대조한 외부 출처가 아니므로 표기하지 않는다.
  const src = (d.sources || []).filter((u) => !/^(https?:\/\/(www\.)?termglossary\.kr\/|terms\/)/.test(u)).map((u) => `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(u.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>`).join(", ");
  return `<small class="illus-credit">그림: ${esc(c.author)} 작성, <a href="https://creativecommons.org/licenses/by/4.0/deed.ko" rel="license noopener" target="_blank">CC BY 4.0</a>${src ? ` · 대조한 출처: ${src}` : ""}</small>`;
}

// 순수 함수: 데이터(+SVG 문자열, +svg-illus 스펙) → 블록 안쪽 HTML(한 줄씩)
// 스펙이 있으면 기호 범례는 스펙의 legend(엔진 마크업), 없으면 데이터의 legend(옛 형식)를 쓴다.
// d.more: 같은 페이지에 덧붙일 그림 배열(commons, 또는 svg: x.svg 파일과 specs/<파일명>.json 을 읽음). id 는 illus-2, illus-3 … (병합한 용어의 그림을 옮길 때)
function renderFigure(d, svgText, spec, id = "illus") {
  const errs = validate(d);
  if (errs.length) throw new Error(`${d && d.slug}: ${errs.join(", ")}`);
  let media;
  if (d.method === "svg") {
    if (!svgText || !/^<svg[\s>]/.test(svgText.trim())) throw new Error(`${d.slug}: SVG 없음`);
    media = svgText.trim().replace(/\r?\n/g, " ");
  } else {
    media = `<img src="../${esc(d.image.src)}" width="${d.image.width}" height="${d.image.height}" alt="${esc(d.alt)}" loading="lazy" decoding="async">`;
  }
  const notes = (d.notes || []).map((n) => `<p class="illus-note">${n}</p>`).join("");
  const legend = spec && spec.legend ? legendHTML(spec.legend) : renderLegend(d);
  const more = id !== "illus" ? "" : (d.more || []).map((x, k) => {
    if (x.method === "svg") {
      const sv = fs.readFileSync(path.join(ROOT, x.svg), "utf8").replace(/\r\n/g, "\n");
      const sp = JSON.parse(fs.readFileSync(path.join(SPEC_DIR, path.basename(x.svg, ".svg") + ".json"), "utf8"));
      return "\n  " + renderFigure(x, sv, sp, `illus-${k + 2}`);
    }
    return "\n  " + renderFigure(x, null, null, `illus-${k + 2}`);
  }).join("");
  const head = id === "illus" ? `<link rel="stylesheet" href="${CSS_HREF}">\n  ` : "";
  return `${head}<figure class="si-figure" id="${id}" data-kind="illus" data-method="${d.method}"><div class="si-frame">${media}</div><figcaption><span class="si-caption">${captionHtml(d.caption)}</span>${legend}${notes}${renderTable(d)}${renderCredit(d)}</figcaption></figure>${more}`;
}

// 순수 함수: 페이지에 블록을 넣거나 교체. 앵커가 없으면 null.
function applyIllus(html, inner) {
  const nl = html.includes("\r\n") ? "\r\n" : "\n";
  const block = `  ${START}${nl}  ${inner.replace(/\n/g, nl)}${nl}  ${END}`;
  if (BLOCK.test(html)) return html.replace(BLOCK, (m) => (m.match(/^\r?\n/) ? nl : "") + block);
  let m = DIAGRAM_END.exec(html);
  if (!m) m = DEF_BOX.exec(html);
  if (!m) return null;
  const at = m.index + m[0].length;
  return html.slice(0, at) + block + nl + html.slice(at);
}
function removeIllus(html) {
  return html.replace(BLOCK, "");
}

function loadAll() {
  const out = [];
  for (const f of fs.readdirSync(DATA_DIR).filter((f) => f.endsWith(".json") && f !== "inserted.json").sort()) {
    const d = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), "utf8"));
    if (d.slug + ".json" !== f) throw new Error(`${f}: slug 불일치`);
    out.push(d);
  }
  return out;
}

function run() {
  const dry = process.argv.includes("--dry-run");
  const skipArg = process.argv.find((a) => a.startsWith("--skip="));
  const skip = new Set(skipArg ? skipArg.slice(7).split(",").filter(Boolean) : []);
  const all = loadAll();
  const prev = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : [];
  let changed = 0, same = 0, removed = 0;
  const done = [];
  for (const d of all) {
    const file = path.join(ROOT, "terms", d.slug + ".html");
    if (skip.has(d.slug)) { done.push(d.slug); continue; }
    if (!fs.existsSync(file)) { console.warn(`건너뜀(페이지 없음): ${d.slug}`); continue; }
    const svg = d.method === "svg" ? fs.readFileSync(path.join(ROOT, d.svg), "utf8").replace(/\r\n/g, "\n") : null;
    if (d.method === "commons" && !fs.existsSync(path.join(ROOT, d.image.src))) throw new Error(`${d.slug}: 그림 파일 없음 ${d.image.src}`);
    const specFile = path.join(SPEC_DIR, d.slug + ".json");
    const spec = d.method === "svg" && fs.existsSync(specFile) ? JSON.parse(fs.readFileSync(specFile, "utf8")) : null;
    const html = fs.readFileSync(file, "utf8");
    const next = syncFigureDownloadTag(applyIllus(html, renderFigure(d, svg, spec)));
    if (next === null) { console.warn(`건너뜀(정의 박스 없음): ${d.slug}`); continue; }
    done.push(d.slug);
    if (next === html) { same++; continue; }
    changed++;
    if (!dry) fs.writeFileSync(file, next);
  }
  for (const slug of prev.filter((s) => !done.includes(s))) {
    const file = path.join(ROOT, "terms", slug + ".html");
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, "utf8");
    const next = syncFigureDownloadTag(removeIllus(html));
    if (next !== html) { removed++; if (!dry) fs.writeFileSync(file, next); }
  }
  if (!dry) fs.writeFileSync(MANIFEST, JSON.stringify(done.sort(), null, 1) + "\n");
  console.log(`${dry ? "[dry-run] " : ""}삽입·갱신 ${changed} · 그대로 ${same} · 제거 ${removed} (도해 ${done.length}개)`);
}

if (require.main === module) run();
module.exports = { START, END, BLOCK, validate, renderFigure, applyIllus, removeIllus, loadAll };
