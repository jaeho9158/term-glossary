// 도식 화살표 기하 검사(arrows.js)와, 그 검사로 찾은 실패를 엔진이 고쳤는지 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkArrows, renderDiagramSVG } from '../src/index.js';

const M = '<defs><marker id="x-ar-navy"/></defs>';
const line = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="navy" marker-end="url(#x-ar-navy)"/>`;
const path = d => `<path d="${d}" fill="none" stroke="navy" marker-end="url(#x-ar-navy)"/>`;
const svg = (...els) => `<svg viewBox="0 0 400 200">${M}${els.join('')}</svg>`;
const A = { id: 'a', x: 10, y: 50, w: 80, h: 40 }, B = { id: 'b', x: 150, y: 50, w: 80, h: 40 }, C = { id: 'c', x: 60, y: 120, w: 60, h: 40 };
const run = (s, o = {}) => checkArrows(s, { boxes: [A, B], width: 400, height: 200, ...o });
const has = (w, re) => w.some(x => re.test(x));

test('검사기: 정상 화살표는 경고 없음', () => {
  assert.deepEqual(run(svg(line(90, 70, 148, 70))), []);
});
test('검사기: 너무 짧은 화살표', () => {
  assert.ok(has(run(svg(line(90, 70, 96, 70)), { boxes: [] }), /너무 짧음/));
});
test('검사기: 꺾인 화살표의 마지막 토막이 화살촉보다 짧음', () => {
  assert.ok(has(run(svg(path('M50,90 L50,110 L144,110 L144,105')), { boxes: [] }), /모서리에 걸침/));
});
test('검사기: 납작한 베지어 끝(화살촉 방향 어긋남)', () => {
  assert.ok(has(run(svg(path('M50,50 C50,20 190,20 190,48')), { boxes: [] }), /방향이 선 끝과 어긋남/));
});
test('검사기: 화살촉이 상자에 닿지 않음·상자 안에 묻힘', () => {
  assert.ok(has(run(svg(line(90, 70, 138, 70))), /닿지 않음/));
  assert.ok(has(run(svg(line(90, 70, 160, 70))), /묻힘/));
});
test('검사기: 다른 상자를 지나감', () => {
  assert.ok(has(checkArrows(svg(line(90, 70, 148, 70)), { boxes: [A, B, { id: 'mid', x: 110, y: 60, w: 20, h: 20 }] }), /다른 상자\(mid\)/));
});
test('검사기: 글자 위를 지나감(엣지 라벨이 자기 선에 얹힘)', () => {
  assert.ok(has(run(svg(line(90, 70, 148, 70)), { texts: [{ x: 100, y: 64, w: 30, h: 12, label: '라벨' }] }), /글자 위/));
});
test('검사기: 같은 선 위에 포개진 두 화살표', () => {
  assert.ok(has(run(svg(line(90, 70, 148, 70), line(150, 70, 92, 70))), /두 화살표가 겹침/));
});
test('검사기: 보기 영역 밖', () => {
  assert.ok(has(run(svg(line(300, 20, 402, 20)), { boxes: [] }), /보기 영역 밖/));
});
test('검사기: 모서리에 꽂힘·번호 표시에 닿음', () => {
  assert.ok(has(run(svg(line(100, 30, 149, 49))), /모서리에 꽂힘/));
  const badge = '<circle cx="152" cy="68" r="9" fill="var(--si-navy)"/>';
  assert.ok(has(run(svg(line(90, 70, 148, 70), badge)), /번호 표시/));
});

// ── 엔진 회귀: 검사로 찾은 실제 실패 ──
const node = (id, label) => ({ id, label });
const chain = (edges, n = 5) => ({ slug: 't', type: 'chain', nodes: Array.from({ length: n }, (_, i) => node('n' + i, '단계 ' + (i + 1) + ' 설명')), edges });
const fwd = n => Array.from({ length: n - 1 }, (_, i) => ({ from: 'n' + i, to: 'n' + (i + 1) }));
const clean = (spec, o) => { const r = renderDiagramSVG(spec, { orientation: o }); assert.deepEqual(r.warnings, [], `${o}: ${r.warnings.join('; ')}`); return r; };

test('되돌아가는 인접 엣지(a→b, b→a)는 두 선으로 벌어진다', () => {
  const s = chain([...fwd(4), { from: 'n2', to: 'n1', label: '반복' }], 4);
  for (const o of ['h', 'v']) clean(s, o);
});
test('줄을 건너는 양방향 엣지도 겹치지 않는다', () => {
  const s = chain([...fwd(7), { from: 'n4', to: 'n3', label: '기각 시' }], 7);
  for (const o of ['h', 'v']) clean(s, o);
});
test('건너뛰기·되돌이 엣지는 둥근 ㄷ자: 화살촉이 마지막 곧은 토막과 같은 방향', () => {
  const s = chain([...fwd(5), { from: 'n0', to: 'n4', label: '먼 건너뛰기' }, { from: 'n4', to: 'n1', label: '재시도' }, { from: 'n3', to: 'n0', kind: 'blocked', label: '차단' }]);
  for (const o of ['h', 'v']) {
    const r = clean(s, o);
    assert.ok(!/ C/.test(r.svg.match(/<path d="[^"]*"/g).join('')), '되돌이 엣지에 베지어가 남음');
  }
});
test('순환(cycle) 화살표는 원호이고 상자 모서리에 꽂히지 않는다', () => {
  const s = { slug: 'c', type: 'cycle', center: '가운데', nodes: ['넓은 상자 이름 하나', '두 번째 단계', '세 번째', '네 번째 단계 상자'].map((l, i) => ({ id: 'k' + i, label: l, sub: '부연 설명 한 줄' })) };
  const r = clean(s, 'h');
  assert.equal((r.svg.match(/<path d="M[^"]* A/g) || []).length, 4);
});
test('휴대폰판 plot 수직선 라벨은 y축 화살표를 가로지르지 않는다', () => {
  // 사이트 half-life 스펙과 같은 모양(휴대폰판에서 '반감기 1회'가 y축 위에 앉던 그림)
  const s = { slug: 'p', type: 'plot', plot: { x: { label: '경과 시간', range: [0, 5] }, y: { label: '남은 양' },
    series: [{ fn: 'decay', params: { rate: 0.7 }, label: '남은 양', color: 'blue' }], shade: [], vlines: [{ x: 1, label: '반감기 1회' }, { x: 2, label: '반감기 2회' }] } };
  clean(s, 'v');
});
