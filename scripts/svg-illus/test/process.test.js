// 공정(process) 템플릿: 단계 그림 + 번호 + 기호 띠, diagram-design 규칙(강조 1~2칸, 9단계 상한, 한글 폭 0.3em).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { renderSVG, renderHTML, templates } from '../src/index.js';
import { koWidth } from '../src/templates.js';

const step = (title) => ({ title, draw: [{ type: 'vessel', x: 36, y: 30, w: 84, h: 62 }] });
const P = (params) => ({ template: 'process', params, title: 't' });

test('koWidth: 한글·전각 1em, 그 밖 0.6em', () => {
  assert.equal(koWidth('가나', 10), 20);
  assert.equal(koWidth('주문 v2.1', 10), 20 + 5 * 6);
});
test('예시(ELISA·PCR)는 strict로 렌더되고 글자 겹침·가림이 없다', () => {
  for (const f of ['elisa-process', 'pcr-process']) {
    const spec = JSON.parse(fs.readFileSync(new URL(`../examples/specs/${f}.json`, import.meta.url), 'utf8'));
    const { svg, report } = renderSVG(spec, { templates, strict: true });
    assert.equal(report.unresolved.length, 0);
    assert.ok(!/#[0-9a-fA-F]{6}/.test(svg.replace(/var\([^)]*\)/g, '')), '색은 CSS 변수만(대체값 제외)');
    assert.ok(/font-family="'Pretendard'/.test(svg));
    assert.ok(report.minFontPhone >= 10, `휴대폰 최소 글자 ${report.minFontPhone}`);
    const html = renderHTML(spec, { templates });
    assert.ok(/data-kind="abbr"/.test(html), '약어는 범례에서 풀어 씀');
  }
});
test('9단계를 넘으면 오류(그림을 나눈다)', () => {
  assert.throws(() => renderSVG(P({ steps: Array.from({ length: 10 }, (_, i) => step('단계 ' + i)) }), { templates }), /9개를 넘으면/);
});
test('강조는 2칸까지', () => {
  assert.throws(() => renderSVG(P({ steps: [step('가'), step('나'), step('다')], accent: [1, 2, 3] }), { templates }), /강조/);
});
test('약어는 abbr에 풀어 써야 하고, 영문 낱말 라벨은 거부', () => {
  assert.throws(() => renderSVG(P({ steps: [step('HRP 결합')] }), { templates }), /약어 "HRP"/);
  assert.doesNotThrow(() => renderSVG(P({ steps: [step('HRP 결합')], abbr: { HRP: 'horseradish peroxidase' } }), { templates, strict: true }));
  assert.throws(() => renderSVG(P({ steps: [step('Wash plate')] }), { templates }), /영문 라벨/);
});
test('한글 폭 검사: 칸을 0.3em 넘게 넘치는 낱말은 오류', () => {
  assert.throws(() => renderSVG(P({ steps: [step('아주아주긴띄어쓰기없는공정단계이름입니다')] }), { templates }), /em 넘침/);
});
test('칸 안 callout도 칸 좌표로 옮겨지고 지시선 규칙을 지킨다', () => {
  const s = P({ steps: [{ title: '가', draw: [{ type: 'vessel', x: 36, y: 30, w: 84, h: 62 }], labels: [{ text: '웰', at: [6, 60], target: [60, 80] }] }, step('나')] });
  const { svg } = renderSVG(s, { templates, strict: true });
  assert.ok(/class="si-leader"/.test(svg));
});
