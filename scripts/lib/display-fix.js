// 데이터에 이미 들어 있던 엔티티·인라인 태그를 생성기가 한 번 더 이스케이프해
// 화면에 &quot; 나 <sub> 가 글자로 보이는 것을 바로잡는다(멱등, 글 내용은 그대로).
"use strict";
const fs = require("fs");
const path = require("path");
const TERMS = path.join(__dirname, "..", "..", "terms");

const ENTITY = /&amp;(?=(?:quot|lt|gt|amp|apos|nbsp|#\d+|#x[0-9a-fA-F]+);)/g;
const INLINE = /&lt;(sub|sup|em|i|code)&gt;((?:(?!&lt;\1&gt;)[\s\S])*?)&lt;\/\1&gt;/g;
const INLINE_TAG = /&lt;\/?(?:sub|sup|em|i|code)&gt;/g;
const LINK = /&lt;a href=&quot;([a-z0-9-]+\.html)&quot;&gt;([^<]*?)&lt;\/a&gt;/g;

function untilStable(s, re, to) {
  let prev;
  do { prev = s; s = s.replace(re, to); } while (s !== prev);
  return s;
}

function fixDisplay(html) {
  // 홀수 칸: 건드리지 않는 script/style/주석
  return html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->)/i).map((part, k) => {
    if (k % 2) return part;
    let s = untilStable(part, ENTITY, "&");
    // 속성값(meta description 등)에서는 태그 표기를 지운다.
    s = s.replace(/<[a-zA-Z][^<>]*>/g, (tag) => tag.replace(INLINE_TAG, ""));
    // <title> 안의 태그는 글자로 보이므로 지운다.
    s = s.replace(/<title>[^<]*<\/title>/g, (t) => t.replace(INLINE_TAG, ""));
    s = untilStable(s, INLINE, "<$1>$2</$1>");
    // 없는 쪽을 가리키던 링크는 글자만 남긴다.
    return s.replace(LINK, (m, file, text) => (fs.existsSync(path.join(TERMS, file)) ? `<a href="${file}">${text}</a>` : text));
  }).join("");
}

module.exports = { fixDisplay };
