// 지시선·라벨 strict 규칙: 지시선은 어떤 라벨 글자도 가로지르지 않고, 제자리 라벨도 캔버스 밖이면 오류.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSVG, placeLabels, segmentHitsBox } from '../src/index.js';

test('callout 지시선은 자기 글자를 가로지르지 않는다(글자 상자 가장자리에서 시작)', () => {
  // 비교 실험(ELISA 웰)에서 '포획 항체' 지시선이 글자 왼쪽 아래(at)에서 오른쪽 target으로 그어져 글자를 꿰뚫었다.
  const spec = { width: 400, height: 200, elements: [{ type: 'callout', at: [40, 150], text: '포획 항체', target: [280, 120] }] };
  const { svg } = renderSVG(spec, { strict: true });
  const m = /<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" class="si-leader"/.exec(svg);
  assert.ok(m, svg);
  const seg = m.slice(1).map(Number);
  assert.ok(Math.min(seg[0], seg[2]) > 90, `지시선이 글자 오른쪽 끝에서 시작해야 함: ${seg}`);
});

test('strict: 제자리 라벨이 캔버스 밖으로 잘리면 오류', () => {
  const spec = { width: 300, height: 120, elements: [{ type: 'callout', at: [250, 60], text: '아주 긴 블로킹 단백질 라벨', target: [100, 60] }] };
  assert.throws(() => renderSVG(spec, { strict: true }), /canvas/);
  assert.doesNotThrow(() => renderSVG(spec)); // strict가 아니면 경고만
});

test('strict: 지시선이 다른 라벨을 가로지르면 오류', () => {
  const spec = { width: 400, height: 200, elements: [
    { type: 'text', at: [150, 104], text: '가운데 글자', fixed: true, avoid: false },
    { type: 'callout', at: [20, 104], text: '왼쪽', target: [330, 100] },
  ] };
  assert.throws(() => renderSVG(spec, { strict: true }), /leader-cross/);
});

test('placeLabels: 지시선이 라벨을 지나면 unresolved에 leader-cross', () => {
  const labels = [{ x: 100, y: 50, text: '라벨', size: 13, anchor: 'start', fixed: true }, { x: 10, y: 50, text: 'A', size: 13, anchor: 'start', fixed: true, leader: [200, 46] }];
  const r = placeLabels(labels, { segments: [], boxes: [] }, 300, 100, { avoid: false });
  assert.ok(r.unresolved.some(u => u.why === 'leader-cross' && u.text === '라벨'), JSON.stringify(r.unresolved));
  assert.ok(r.leaders.every(s => !segmentHitsBox(s, { x0: 11, x1: 18, y0: 38, y1: 55 })));
});
