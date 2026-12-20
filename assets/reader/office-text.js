// DOCX·HWPX 에서 글만 뽑는다(표·그림·쪽 모양은 버린다). 둘 다 zip 안의 XML 이라 브라우저 기능만으로 읽고, 파일은 밖으로 나가지 않는다.
// 옛 HWP(.hwp)·DOC 는 이진 형식이라 읽지 않고 다른 형식으로 저장하라고 안내한다.
(function (root) {
  "use strict";
  var MAX_FILE = 50 * 1024 * 1024;
  var MAX_XML = 60 * 1024 * 1024; // 압축을 푼 본문의 합. 작은 파일이 수 GB 로 풀리는 경우를 막는다.

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; return e; }

  // 확장자로 종류를 정한다. 다루지 않는 파일이면 "".
  function kindOf(name) {
    var m = /\.(docx|hwpx|hwp|doc)$/i.exec(name || "");
    return m ? m[1].toLowerCase() : "";
  }

  // zip 중앙 디렉터리를 읽어 이름 → 위치 표를 만든다.
  function readZip(buf) {
    var v = new DataView(buf), end = -1;
    for (var i = buf.byteLength - 22; i >= 0 && i >= buf.byteLength - 22 - 65535; i--) {
      if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    }
    if (end < 0) throw fail("파일을 읽지 못했습니다. 손상되었거나 다른 형식일 수 있습니다.");
    var count = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true), out = new Map();
    for (var n = 0; n < count; n++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      var nameLen = v.getUint16(p + 28, true);
      out.set(new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen)), {
        method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true),
      });
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return out;
  }

  async function readEntry(buf, entry, budget) {
    var v = new DataView(buf);
    var start = entry.at + 30 + v.getUint16(entry.at + 26, true) + v.getUint16(entry.at + 28, true);
    var raw = new Blob([new Uint8Array(buf, start, entry.size)]).stream();
    if (entry.method === 8) raw = raw.pipeThrough(new DecompressionStream("deflate-raw"));
    else if (entry.method !== 0) throw fail("지원하지 않는 방식으로 압축된 파일입니다.");
    var reader = raw.getReader(), dec = new TextDecoder(), text = "";
    for (;;) {
      var r = await reader.read();
      if (r.done) break;
      budget.left -= r.value.byteLength;
      if (budget.left < 0) { reader.cancel(); throw fail("문서가 너무 큽니다. 필요한 부분만 복사해 붙여넣어 주세요."); }
      text += dec.decode(r.value, { stream: true });
    }
    return text + dec.decode();
  }

  var NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  function unescapeXml(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function (all, e) {
      if (e[0] !== "#") return NAMED[e] || all;
      var code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    });
  }

  // 문단(p) 끝마다 줄을 바꾸고 글자 칸(t) 안의 글만 모은다. 접두어(w:, hp:)는 무시한다.
  // Fallback 은 글상자가 두 번 나오는 것을, del 은 지운 글(변경 내용 추적)을 빼기 위해 통째로 건너뛴다.
  var SKIP = { Fallback: 1, del: 1, moveFrom: 1 };
  function xmlToText(xml) {
    var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)(?:[\w.-]+:)?([\w.-]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)/g;
    var out = "", inText = 0, skip = 0, m;
    while ((m = re.exec(xml))) {
      var tag = m[3];
      if (!tag) {
        if (inText && !skip) out += m[5] !== undefined ? unescapeXml(m[5]) : (m[1] || "");
        continue;
      }
      var close = m[2] === "/", empty = /\/\s*$/.test(m[4]);
      if (SKIP[tag]) { if (!empty) skip += close ? -1 : 1; continue; }
      if (skip) continue;
      if (tag === "t") { if (!empty) inText += close ? -1 : 1; }
      else if (tag === "p" && (close || empty)) out += "\n";
      else if (tag === "tc" && close) out += "\t";
      else if (!close && (tag === "br" || tag === "lineBreak" || tag === "cr")) out += "\n";
      // 탭 글자. DOCX 의 문단 설정 안 <w:tab w:val=…> 은 탭 위치 정의라 뺀다.
      else if (!close && tag === "tab" && !/\bval=/.test(m[4])) out += "\t";
      else if (!close && (tag === "nbSpace" || tag === "fwSpace")) out += " ";
    }
    return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  async function extract(file) {
    var kind = kindOf(file.name);
    if (kind === "hwp") throw fail("옛 한글(.hwp) 파일은 아직 열 수 없습니다. 한글에서 PDF나 HWPX로 저장한 뒤 열어 주세요.");
    if (kind === "doc") throw fail("옛 워드(.doc) 파일은 열 수 없습니다. 워드에서 PDF나 DOCX로 저장한 뒤 열어 주세요.");
    if (file.size > MAX_FILE) throw fail("50MB보다 큰 파일은 열 수 없습니다.");
    if (typeof DecompressionStream === "undefined") throw fail("이 브라우저에서는 워드·한글 파일을 열 수 없습니다. 브라우저를 최신 버전으로 바꾸거나 글을 복사해 붙여넣어 주세요.");
    var text;
    try {
      var buf = await file.arrayBuffer();
      var head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
      // 확장자는 docx·hwpx 인데 속은 옛 이진 형식: 암호를 건 워드 문서가 여기에 걸린다.
      if (head[0] === 0xd0 && head[1] === 0xcf) throw fail("암호가 걸렸거나 옛 형식인 파일입니다. 암호를 풀거나 PDF로 저장한 뒤 열어 주세요.");
      var zip = readZip(buf), budget = { left: MAX_XML };
      var names = kind === "docx" ? ["word/document.xml"] : Array.from(zip.keys())
        .filter(function (n) { return /^Contents\/section\d+\.xml$/i.test(n); })
        .sort(function (a, b) { return parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10); });
      var parts = [];
      for (var i = 0; i < names.length; i++) {
        if (zip.has(names[i])) parts.push(xmlToText(await readEntry(buf, zip.get(names[i]), budget)));
      }
      text = parts.join("\n\n").trim();
    } catch (err) {
      if (err && err.userMessage) throw err;
      throw fail("파일을 읽지 못했습니다. 손상되었거나 암호가 걸려 있을 수 있습니다.");
    }
    if (!text) throw fail("파일에서 글을 찾지 못했습니다. 그림으로만 된 문서이거나 암호가 걸려 있을 수 있습니다.");
    return text;
  }

  var api = { kindOf: kindOf, extract: extract, xmlToText: xmlToText };
  root.ReaderOffice = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
