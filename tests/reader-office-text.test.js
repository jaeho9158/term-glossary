// DOCX·HWPX 글 추출(assets/reader/office-text.js): 중복·지운 글 제외, 구역 순서, 못 여는 형식의 안내.
const test = require("node:test");
const assert = require("node:assert");
const zlib = require("node:zlib");
const office = require("../assets/reader/office-text.js");

// 항목 이름 → 내용으로 작은 zip 을 만든다(추출기가 읽는 칸만 채운다).
function zip(files) {
  const local = [], central = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), data = zlib.deflateRawSync(Buffer.from(text));
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(l, n, data); central.push(c, n); at += 30 + n.length + data.length;
  }
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(at, 16);
  return Buffer.concat([...local, ...central, e]);
}
const file = (name, buf) => new File([buf], name);

test("DOCX: 문단·표·탭을 글로, 지운 글과 글상자 중복은 뺀다", async () => {
  const xml = `<w:document><w:body><w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="1"/></w:tabs></w:pPr><w:r><w:t>유의</w:t></w:r><w:r><w:t xml:space="preserve">확률 &lt; 0.05 &#44032;</w:t></w:r></w:p>` +
    `<w:p><w:del><w:r><w:t>지운 글</w:t></w:r></w:del><w:r><w:instrText>PAGE</w:instrText><w:t>둘째</w:t><w:tab/><w:t>문단</w:t></w:r></w:p>` +
    `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>칸1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>칸2</w:t></w:r></w:p></w:tc></w:tr></w:tbl>` +
    `<w:p><mc:AlternateContent><mc:Choice><w:t>상자</w:t></mc:Choice><mc:Fallback><w:t>상자</w:t></mc:Fallback></mc:AlternateContent></w:p></w:body></w:document>`;
  const t = await office.extract(file("a.docx", zip({ "word/document.xml": xml })));
  assert.strictEqual(t.split("\n")[0], "유의확률 < 0.05 가");
  assert.ok(t.includes("둘째\t문단") && t.includes("칸1") && t.includes("칸2"));
  assert.ok(!t.includes("지운 글") && !t.includes("PAGE"));
  assert.strictEqual(t.match(/상자/g).length, 1);
});

test("HWPX: 구역을 번호 순서로 잇는다(10 이 2 뒤)", async () => {
  const s = (x) => `<hs:sec><hp:p><hp:run><hp:t>${x}<hp:lineBreak/>끝</hp:t></hp:run></hp:p></hs:sec>`;
  const t = await office.extract(file("a.hwpx", zip({ "Contents/section10.xml": s("셋"), "Contents/section0.xml": s("하나"), "Contents/section2.xml": s("둘"), "Contents/header.xml": s("머리") })));
  assert.deepStrictEqual(t.match(/하나|둘|셋|머리/g), ["하나", "둘", "셋"]);
  assert.ok(t.includes("하나\n끝"));
});

test("못 여는 파일은 이유를 알려 준다", async () => {
  await assert.rejects(office.extract(file("a.hwp", "x")), /HWPX로 저장/);
  await assert.rejects(office.extract(file("a.doc", "x")), /DOCX로 저장/);
  await assert.rejects(office.extract(file("a.docx", Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))), /암호/);
  await assert.rejects(office.extract(file("a.docx", "zip 아님")), /읽지 못했습니다/);
  await assert.rejects(office.extract(file("a.hwpx", zip({ "mimetype": "x" }))), /글을 찾지 못했습니다/);
  assert.strictEqual(office.kindOf("논문.PDF"), "");
  assert.strictEqual(office.kindOf("보고서.HWPX"), "hwpx");
});
