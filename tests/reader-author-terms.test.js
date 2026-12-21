// 글쓴이가 용어로 적은 말 뽑기와 '사전에 없는 말' 목록(assets/reader/author-terms.js).
const assert = require("assert");
const { extractAuthorTerms, missingTerms } = require("../assets/reader/author-terms.js");
const common = new Set("body mass index machine learning self efficacy quality of life organizational commitment depression blockchain long term potentiation work social support".split(" "));
const run = (t) => extractAuthorTerms(t, { isCommonWord: (w) => common.has(w) }).map((x) => [x.ko, x.en, x.abbr].join("|"));
const eq = (t, want) => assert.deepStrictEqual(run(t), want, t);
eq("본 연구는 체질량지수(Body Mass Index, BMI)와", ["체질량지수|Body Mass Index|BMI"]);
eq("학생의 자기 효능감(self-efficacy)을", ["자기 효능감|self-efficacy|"]);
eq("노인의 삶의 질(Quality of Life)이", ["삶의 질|Quality of Life|"]);
eq("블록체인(Blockchain) 기반", ["블록체인|Blockchain|"]);
eq("long-term potentiation (LTP)이", ["|long-term potentiation|LTP"]);
eq("machine learning(기계학습)을", ["기계학습|machine learning|"]);
eq("‘조직 몰입’(organizational commitment)", ["조직 몰입|organizational commitment|"]);
eq("주제어: 우울; 자기효능감; 사회적 지지", ["우울||", "자기효능감||", "사회적 지지||"]);
// 빼야 하는 것
for (const t of ["푸코(Foucault)는", "칼 로저스(Carl Rogers)의", "경제협력개발기구(OECD)", "김철수(Kim, 2019)", "평균(M=3.2, SD=1.1)", "농도(mg/L)를", "서울(Seoul)에서", "잣나무(Pinus koraiensis)", "실험군(EG)과", "효과크기(d=.35)", "그림(Figure 1)"]) eq(t, []);
// 사전에 있는 이름(띄어쓰기·영문·괄호 속 이름)은 빼고, 많이 나온 말부터.
const dict = [{ title_ko: "질적연구", title_en: "Qualitative Research" }, { title_ko: "가상현실(VR)", title_en: "Virtual Reality" }];
const miss = missingTerms("질적 연구(qualitative research)와 정동(affect), 감정 노동(emotional labor)을 다룬다. 감정노동은 늘었다. 가상 현실(virtual reality)도 쓴다. 정서노동(Emotional Labor)이라고도 한다.", dict);
assert.deepStrictEqual(miss.map((x) => [x.name, x.count]), [["감정 노동", 2], ["정동", 1]]);
// 저작권 안내·절 제목·웹 주소, 한국어 주제어의 영어 짝은 뺀다.
assert.deepStrictEqual(missingTerms("초록(Abstract) 저작권 정보(Copyright Policy) 홈페이지(singo.example.kr)\n주제어: 마약류, 게임중독\nKey words: Narcotics, Game Addiction\n", dict).map((x) => x.name), ["마약류", "게임중독"]);
// 두 음절 일상어는 빼고, 목록은 40개까지만.
const many = Array.from({ length: 60 }, (_, i) => `주제개념${String.fromCharCode(0xac00 + i * 28)}(concept ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}x)`).join("와 ");
assert.strictEqual(missingTerms(many, dict).length, 40);
assert.deepStrictEqual(missingTerms("분석(mega-analysis)을 했다.", dict), []);
// 영문 제목 괄호 속의 뜻풀이 말은 사전에 있는 이름으로 치지 않는다.
assert.deepStrictEqual(missingTerms("정동(affect)", [{ title_ko: "정서가", title_en: "Valence (affect)" }]).map((x) => x.name), ["정동"]);
