// "내 가구"(부품 목록 JSON) 테스트: 신뢰 경계, 범용 빌더, 휜 판, 기하 검사. `npm test`
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanSpec, checkSpec, specItem, SPEC_ROLES } from '../src/builders/custom.js';
import { buildModel } from '../src/core/kit.js';
import { cutList } from '../src/core/cutlist.js';
import { buildSheets } from '../src/core/sheets.js';
import * as EX from '../src/core/export.js';
import { getItem, setMine, CATALOG, CATS } from '../src/data/catalog.js';
import { ORIGINALS } from '../src/data/originals.js';

const steps = [{ phase: 'a', title: '조립', desc: '', tip: '' }];
const mk = (parts, dims = [550, 550, 450], extra = {}) => ({ id: 'T', name: '시험', type: '테이블', dims, finish: { body: 'oak' }, steps, parts, ...extra });
const TABLE = mk([
  { k: 'box', name: '다리', size: [50, 400, 50], pos: [250, 200, 250], role: 'leg', phase: 'a', mx: true, mz: true },
  { k: 'box', name: '상판', size: [550, 50, 550], pos: [0, 425, 0], role: 'top', phase: 'a' },
]);

test('프롬프트의 예시는 검사를 통과한다(프롬프트와 코드가 어긋나지 않는다)', () => {
  const md = fs.readFileSync(new URL('../tools/furniture-prompt.md', import.meta.url), 'utf8');
  const example = JSON.parse(md.trim().split('\n').pop());
  const r = checkSpec(example);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.issues, []);
  assert.deepEqual(r.model.dims.map(Math.round), [550, 550, 450]);
  // 프롬프트의 휜 판 예시도 그대로 지어진다
  const strip = JSON.parse(md.match(/`(\{"k":"strip".*\})`/)[1]);
  const s = checkSpec(mk([{ ...strip, phase: 'a' }], [650, 610, 445]));
  assert.deepEqual(s.errors, []); assert.deepEqual(s.issues, []);
  for (const role of md.match(/## 역할[^\n]*\n([^\n]+)/)[1].split(', ')) assert.ok(SPEC_ROLES.includes(role), role);
});

test('내 가구도 재단표·도면·STL 이 그대로 나온다', () => {
  const { item } = checkSpec(TABLE), m = buildModel(item, { N: 12, fit: true });
  const list = cutList(m);
  assert.equal(list.count, 5); assert.equal(m.steps.length, 1);
  assert.ok(buildSheets(m, { date: '2026-01-01' }).length >= 4);
  assert.ok(EX.toSTL(EX.modelTriangles(m)).byteLength > 84);
});

test('좌표 규칙: ext 의 zy 는 [z, y], xz 는 [x, z], 휜 판 side 는 [z, y]', () => {
  const tri = [[0, 0], [100, 0], [0, 300]];
  const bb = (part, dims) => checkSpec(mk([{ name: '판', role: 'body', phase: 'a', pos: [0, 0, 0], ...part }], dims)).model.bbox;
  let b = bb({ k: 'ext', pts: tri, t: 20, plane: 'zy' }, [20, 100, 300]);
  assert.deepEqual([b.min[2], b.max[2], b.max[1], b.size[0]].map(Math.round), [0, 100, 300, 20]);
  b = bb({ k: 'ext', pts: tri, t: 20, plane: 'xz', pos: [0, 10, 0] }, [100, 300, 20]);
  assert.deepEqual([b.max[0], b.min[2], b.max[2], b.size[1]].map(Math.round), [100, 0, 300, 20]);
  b = bb({ k: 'strip', view: 'side', path: [[-280, 430], [280, 430], [280, 15], [-300, 15]], t: 30, w: 50, r: 90, pos: [300, 0, 0], mx: true }, [650, 595, 445]);
  assert.deepEqual([b.min[0], b.max[0], b.min[1], b.max[1], b.min[2], b.max[2]].map(Math.round), [-325, 325, 0, 445, -300, 295]);
});

// 부품 메시가 닫혀 있고(모서리마다 면이 꼭 두 장) 바깥을 보는지(부피 > 0). 3D 프린트 STL 의 기본 조건이다.
const solid = (g) => {
  const key = (i) => g.pts[i].map((x) => x.toFixed(4)).join(), edges = new Map();
  let vol = 0;
  for (const [a, b, c] of g.tris) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const e = [key(p), key(q)].sort().join('|'); edges.set(e, (edges.get(e) || 0) + 1); }
    const [A, B, C] = [a, b, c].map((i) => g.pts[i]);
    vol += A[0] * (B[1] * C[2] - B[2] * C[1]) + A[1] * (B[2] * C[0] - B[0] * C[2]) + A[2] * (B[0] * C[1] - B[1] * C[0]);
  }
  return [...edges.values()].every((n) => n === 2) && vol > 0;
};

test('고리 테(처음 점 = 끝 점)는 끝면이 겹치지 않고, 위→아래로 적은 회전체도 바깥을 본다', () => {
  const m = checkSpec(mk([
    { k: 'tube', name: '관 고리', path: [[0, 100, 100], [100, 100, 100], [100, 100, -100], [-100, 100, -100], [-100, 100, 100], [0, 100, 100]], r: 5, corner: 20, role: 'metal', phase: 'a' },
    { k: 'strip', name: '띠 고리', view: 'top', path: [[0, 100], [100, 100], [100, -100], [-100, -100], [-100, 100], [0, 100]], t: 3, w: 30, r: 20, pos: [0, 15, 0], role: 'metal', phase: 'a' },
    { k: 'lathe', name: '거꾸로 적은 단면', profile: [[0, 100], [60, 100], [60, 0], [0, 0]], pos: [300, 0, 0], role: 'body', phase: 'a' },
  ])).model;
  const groups = EX.modelTriangles(m);
  assert.equal(groups.length, 3);
  for (const g of groups) assert.ok(solid(g), g.part.name);
});

test('신뢰 경계: 모르는 필드는 버리고, 글자에서 꺾쇠·따옴표를 뺀다', () => {
  const raw = JSON.parse(JSON.stringify(TABLE));
  raw.name = '<img src=x onerror="alert(1)">벤치'; raw.build = 'alert(1)'; raw.id = '../../Evil ID!!';
  raw.parts[0].name = '다리</text><script>'; raw.parts[0].evil = { a: 1 }; raw.parts[0].role = 'nope';
  raw.finish.__proto__ = 'oak'; raw.finish.constructor = 'oak';
  const { spec, errors } = cleanSpec(raw);
  assert.deepEqual(errors, []);
  assert.ok(!/[<>"'&]/.test(JSON.stringify([spec.name, spec.parts.map((p) => p.name)]).replace(/"/g, '')));
  assert.equal(spec.id, 'evil-id'); assert.equal(spec.build, undefined); assert.equal(spec.parts[0].evil, undefined); assert.equal(spec.parts[0].role, 'body');
  assert.deepEqual(Object.keys(spec.finish), ['body']);
});

test('신뢰 경계: 잘못된 값은 이유와 함께 거절한다', () => {
  const bad = (patch, re) => { const raw = JSON.parse(JSON.stringify(TABLE)); patch(raw); const r = checkSpec(raw); assert.equal(r.spec, null); assert.match(r.errors.join(' | '), re); };
  bad((s) => { s.parts[0].size = [50, null, 50]; }, /size/);
  bad((s) => { s.parts[0].pos = [0, 1e9, 0]; }, /pos/);
  bad((s) => { s.parts[0].k = 'mesh'; }, /모르는 종류/);
  bad((s) => { s.parts[0].phase = 'zzz'; }, /steps 에 없음/);
  bad((s) => { s.finish.body = 'toString'; }, /모르는 재질/);
  bad((s) => { s.dims = [550, 550]; }, /dims/);
  bad((s) => { s.parts = Array.from({ length: 121 }, () => s.parts[0]); }, /parts/);
  bad((s) => { s.steps = []; }, /steps/);
  assert.deepEqual(checkSpec('문자열').errors, ['JSON 객체가 아님']);
  assert.deepEqual(checkSpec(null).errors, ['JSON 객체가 아님']);
});

test('기하 검사: 치수 오차·떠 있는 부품·깊은 겹침을 잡는다', () => {
  const raw = JSON.parse(JSON.stringify(TABLE));
  raw.parts[1].pos[1] = 600;
  raw.parts.push({ k: 'box', name: '겹친 다리', size: [50, 400, 50], pos: [250, 200, 250], role: 'leg', phase: 'a' });
  const text = checkSpec(raw).issues.join(' | ');
  assert.match(text, /높이가 625mm/); assert.match(text, /떠 있는 부품: 상판/); assert.match(text, /다리↔겹친 다리/);
  // 모델 전체가 몇 mm 뜬 것(휜 받침)은 떠 있는 부품이 아니다
  const lifted = JSON.parse(JSON.stringify(TABLE));
  for (const p of lifted.parts) p.pos[1] += 5;
  assert.deepEqual(checkSpec(lifted).issues, []);
});

test('카탈로그: 내 가구는 getItem 으로 찾지만 컬렉션 목록에는 섞이지 않는다', () => {
  const item = specItem(cleanSpec({ ...TABLE, id: 'my-table' }).spec), before = CATALOG.length;
  setMine([item]);
  assert.equal(getItem('my-table'), item); assert.equal(CATALOG.length, before); assert.equal(getItem('billy').id, 'billy');
  setMine([{ ...item, id: 'billy' }]);
  assert.equal(getItem('billy').mine, undefined, '100선의 id 를 덮어쓰지 못한다');
  setMine([]);
  assert.equal(getItem('my-table'), undefined);
});

test('다시 시킬 때: 걸린 문제와 앞선 JSON 을 함께 보낸다', async () => {
  const { retryText } = await import('../src/builders/custom.js');
  const t = retryText('벤치', { id: 'a' }, ['떠 있음', '폭 오차']);
  assert.match(t, /^벤치\n\n앞서 만든 JSON:\n\{"id":"a"\}\n\n검사에서 나온 문제:\n- 떠 있음\n- 폭 오차\n/);
  assert.match(retryText('벤치', null, ['JSON 객체가 아님']), /쓸 수 없었습니다:\n- JSON 객체가 아님/);
});

test('저장했다 다시 읽어도 같은 가구다(id 가 잘리지 않는다)', () => {
  const once = cleanSpec({ ...TABLE, id: 'my-bentwood-cantilever-lounge-chair-2' }).spec;
  assert.equal(once.id, 'my-bentwood-cantilever-lounge-chair-2');
  assert.deepEqual(cleanSpec(JSON.parse(JSON.stringify(once))).spec, once);
});

test('오리지널(101~): 부품 목록이 검사를 통과하고, 분류·썸네일을 갖춘 컬렉션 가구로 이어진다', () => {
  assert.ok(ORIGINALS.length > 0);
  for (const { cat, spec } of ORIGINALS) {
    const r = checkSpec(spec);
    assert.deepEqual(r.errors, [], spec.id); assert.deepEqual(r.issues, [], spec.id);
    assert.ok(cat !== 'all' && CATS.some((c) => c.id === cat), `${spec.id} 분류 ${cat}`);
    const it = getItem(spec.id);
    assert.ok(it.no > 100 && !it.mine && it.cat === cat, spec.id);
    assert.ok(fs.existsSync(new URL(`../assets/thumbs/${spec.id}.webp`, import.meta.url)), `${spec.id} 썸네일(npm run thumbs -- 48 ${spec.id})`);
  }
});
