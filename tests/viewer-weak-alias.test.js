// 별칭이 엉뚱한 용어로 잡히던 문제(2026-12-20)의 회귀 테스트. 마약 논문(시험 문서 drug-abuse-2col)과
// arXiv 1706.03762에서 실제로 나온 사례를 배포되는 인덱스(viewer-index.json)로 확인한다.
const assert = require("assert");
const path = require("path");
const TM = require("../assets/term-match.js");
const { aliasVerdict, buildRow } = require("../scripts/generate-viewer-index.js");

const terms = TM.decodeViewerIndex(require(path.join("..", "viewer-index.json")));
const index = TM.buildExactIndex(terms);
const slugsOf = (text, options) => TM.matchTermsWithIndex(text, index, options).map((m) => m.slug);
const known = new Set(terms.map((t) => t.slug));
const misses = (text, slugs) => {
  const got = slugsOf(text);
  for (const slug of slugs) assert.ok(known.has(slug), `색인에 없는 slug: ${slug}`);
  for (const slug of slugs) assert.ok(!got.includes(slug), `${slug} 이(가) 잡히면 안 된다: ${text}`);
};

// 1. 일상어 별칭·제목 괄호 안 한정어·괄호를 뗀 앞부분
misses("저작권 정책을 가지고 있으니, 이용에 참고하시기 바랍니다.", ["budget-transfer-reallocation"]);
misses("급증하는 이유는 과거와 달리 온라인으로 마약을 구하기 때문이다.", ["civil-service-examination"]);
misses("마약류 남용 방지와 조기 발견, 제도 개선, 사용 감소, 대체 형벌, 사용 차단을 다룬다.",
  ["bangji-wondo", "refinement-3r", "reduction-3r", "replacement-3r", "blocking-western-blot"]);
misses("교육 자료의 설계와 운동 계획, 교정시설 내 또래 모임을 지속했다.",
  ["geometric-rectification", "cultural-capital-theory-education", "sinkeuk-movement"]);
misses("또래 간 연결성과 방어 논리, 합성 약물, 수용 지양, 홍보를 강조했다.", ["logic-synthesis", "aufhebung", "public-relations"]);

// 2. 짧은 약어: 이름이 문서 어딘가에 있어도 약어 곁이 아니면 잡지 않는다.
const drugPaper = "각성제는 교감신경을 흥분시킨다. " + "청소년은 온라인에서 마약을 접한다. ".repeat(10) + "다크웹과 SNS에서 LSD를 구한다(APA, 2018).";
misses(drugPaper, ["lumpy-skin-disease", "active-place-avoidance"]);
const sns = TM.matchTermsWithIndex(drugPaper, index).find((m) => m.slug === "sympathetic-nervous-system");
assert.ok(!sns || sns.occurrences.every((o) => drugPaper.slice(o.start, o.start + o.length) !== "SNS"), "SNS는 교감신경계가 아니다");
misses("로스앤젤레스(Los Angeles, CA, USA)에서 박사 학위를 받았다.", ["certificate-authority", "ultrasonic-surgical-aspirator"]);
misses("교량의 DL-24하중을 적용했다.", ["deep-learning"]);

// 3. 근거가 있으면 잡는다.
assert.ok(slugsOf("뇌척수액(CSF)을 채취했다. CSF 농도를 쟀다.").includes("cerebrospinal-fluid"));
assert.ok(slugsOf("교감신경계(sympathetic nervous system, SNS)의 활성").includes("sympathetic-nervous-system"));
assert.ok(slugsOf("기능적 MRI로 뇌를 촬영했다.").includes("magnetic-resonance-imaging"), "신뢰 목록의 약어는 단독으로 잡는다");
assert.ok(slugsOf("알츠하이머형 치매 환자").length > 0, "신뢰 목록의 2음절 별칭");
// 사전에서 찾기(직접 고른 말)는 근거를 따지지 않는다.
assert.ok(slugsOf("SNS", { keepWeak: true }).includes("sympathetic-nervous-system"));

// 4. 빌드 판정 규칙
const t = (title_ko) => ({ slug: "x", title_ko });
assert.strictEqual(aliasVerdict(t("기하보정(자료)"), "자료", 88), "drop");
assert.strictEqual(aliasVerdict(t("세포자살(아폽토시스)"), "아폽토시스", 2), "", "괄호 안이 동의어면 그대로");
assert.strictEqual(aliasVerdict(t("회전(벡터 미적분)"), "회전", 44), "weak");
assert.strictEqual(aliasVerdict(t("볼록성 (Convexity)"), "볼록성", 3), "", "괄호가 영문 번역이면 뜻을 좁히는 말이 아니다");
assert.strictEqual(aliasVerdict(t("목록법"), "목록", 40), "weak");
assert.strictEqual(aliasVerdict(t("과거제"), "과거", 79), "drop");
assert.strictEqual(aliasVerdict(t("교감신경계"), "SNS"), "weak");
const row = buildRow({ slug: "x", title_ko: "교감신경계", title_en: "", categories: [], aliases: ["SNS", "교감신경"] }, { codeOf: () => 0 });
assert.deepStrictEqual(TM.decodeViewerIndex({ categories: [], terms: [row] })[0].weak_keys, ["sns"]);

console.log("viewer weak alias: all tests passed");
