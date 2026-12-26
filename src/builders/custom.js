// custom.js — "내 가구": 부품 목록 JSON(spec) 하나로 가구를 짓는 범용 빌더.
// spec 은 언어 모델이 쓰거나 백업 파일에서 온다. 여기가 신뢰 경계다:
// cleanSpec 이 아는 필드만 골라 새 객체로 옮기고, 글자는 꺾쇠·따옴표를 뺀다. 코드는 실행하지 않는다.

import { buildModel } from '../core/kit.js';
import { orientedMesh, triangulate, stripProfile, filletPath, polyCCW, insetPoly, V } from '../core/geom.js';
import { MATERIALS } from '../data/materials.js';

export const SPEC_ROLES = 'body top leg frame front back slat drawer knob metal glass mirror fabric cushion seat mattress pillow plastic wheel shade'.split(' ');
const ROLES = new Set(SPEC_ROLES);
const MAX_PARTS = 120, LIMIT = 5000;
const VIEW_PLANE = { side: 'zy', front: 'xy', top: 'xz' };

const str = (s, n = 40) => (typeof s === 'string' ? s.replace(/[<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const num = (x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= LIMIT;
const pos = (x) => num(x) && x > 0;
const vec = (a, n) => Array.isArray(a) && a.length === n && a.every(num);
const pts = (a, n, lo, hi) => Array.isArray(a) && a.length >= lo && a.length <= hi && a.every((q) => vec(q, n));
const slug = (s) => str(s, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** 부품 하나를 검사해 깨끗한 사본을 돌려준다. 문제가 있으면 문자열(이유). */
function cleanPart(p, phases) {
  if (!p || typeof p !== 'object') return '객체가 아님';
  const name = str(p.name, 30);
  if (!name) return 'name 없음';
  const out = { k: p.k, name, role: ROLES.has(p.role) ? p.role : 'body', phase: p.phase };
  if (!phases.has(p.phase)) return `${name}: phase "${str(String(p.phase), 20)}" 가 steps 에 없음`;
  if (p.rot !== undefined) { if (!vec(p.rot, 3)) return `${name}: rot 은 숫자 3개`; out.rot = [...p.rot]; }
  if (p.mx === true) out.mx = true;
  if (p.mz === true) out.mz = true;
  const needPos = p.k !== 'tube' && p.k !== 'strip';
  if (needPos || p.pos !== undefined) { if (!vec(p.pos, 3)) return `${name}: pos 는 숫자 3개`; out.pos = [...p.pos]; }
  switch (p.k) {
    case 'box': case 'rbox':
      if (!vec(p.size, 3) || !p.size.every(pos)) return `${name}: size 는 양수 3개`;
      out.size = [...p.size];
      if (p.k === 'rbox') { if (!pos(p.r)) return `${name}: r 은 양수`; out.r = Math.min(p.r, Math.min(...p.size) * 0.49); }
      break;
    case 'cyl':
      if (!pos(p.r) || !pos(p.len)) return `${name}: r, len 은 양수`;
      out.r = p.r; out.len = p.len;
      if (p.axis !== undefined) { if (!['x', 'y', 'z'].includes(p.axis)) return `${name}: axis 는 x·y·z`; out.axis = p.axis; }
      if (p.r2 !== undefined) { if (!pos(p.r2)) return `${name}: r2 는 양수`; out.r2 = p.r2; }
      break;
    case 'sph':
      if (!pos(p.r)) return `${name}: r 은 양수`;
      out.r = p.r;
      break;
    case 'lathe':
      if (!pts(p.profile, 2, 3, 40) || p.profile.some((q) => q[0] < 0)) return `${name}: profile 은 [반지름≥0, 높이] 3–40개`;
      out.profile = p.profile.map((q) => [...q]);
      break;
    case 'ext':
      if (!pts(p.pts, 2, 3, 80) || !pos(p.t) || !['xz', 'xy', 'zy'].includes(p.plane)) return `${name}: ext 는 pts(3–80개)·t·plane(xz|xy|zy)`;
      out.pts = p.pts.map((q) => [...q]); out.t = p.t; out.plane = p.plane;
      break;
    case 'tube':
      if (!pts(p.path, 3, 2, 40) || !pos(p.r)) return `${name}: tube 는 path([x,y,z] 2–40개)·r`;
      out.path = p.path.map((q) => [...q]); out.r = p.r;
      if (p.corner !== undefined) { if (!num(p.corner) || p.corner < 0) return `${name}: corner 는 0 이상`; out.corner = p.corner; }
      break;
    case 'strip':
      if (!pts(p.path, 2, 2, 40) || !pos(p.t) || !pos(p.w) || !VIEW_PLANE[p.view]) return `${name}: strip 은 view(side|front|top)·path([a,b] 2–40개)·t·w`;
      out.path = p.path.map((q) => [...q]); out.t = p.t; out.w = p.w; out.view = p.view;
      if (p.r !== undefined) { if (!num(p.r) || p.r < 0) return `${name}: r 은 0 이상`; out.r = p.r; }
      break;
    default:
      return `${name}: 모르는 종류 "${str(String(p.k), 12)}"`;
  }
  return out;
}

/** 밖에서 온 JSON → { spec, errors }. errors 가 비어 있을 때만 spec 을 쓴다. */
export function cleanSpec(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { spec: null, errors: ['JSON 객체가 아님'] };
  const spec = { id: slug(raw.id) || 'furniture', name: str(raw.name, 30), type: str(raw.type, 20) || '가구', blurb: str(raw.blurb, 160), dims: null, finish: {}, steps: [], parts: [] };
  if (!spec.name) errors.push('name 없음');
  if (vec(raw.dims, 3) && raw.dims.every((d) => d >= 20 && d <= 4000)) spec.dims = [...raw.dims]; else errors.push('dims 는 [폭, 깊이, 높이] 20–4000mm');
  for (const [role, key] of Object.entries(raw.finish && typeof raw.finish === 'object' ? raw.finish : {}).slice(0, 30)) {
    if (!ROLES.has(role)) continue;
    if (Object.hasOwn(MATERIALS, key)) spec.finish[role] = key; else errors.push(`finish.${role}: 모르는 재질 "${str(String(key), 20)}"`);
  }
  const phases = new Set();
  for (const s of Array.isArray(raw.steps) ? raw.steps.slice(0, 12) : []) {
    if (!s || typeof s.phase !== 'string' || !/^[a-z0-9-]{1,16}$/.test(s.phase) || phases.has(s.phase)) { errors.push('steps 의 phase 는 서로 다른 영문 소문자 id'); continue; }
    phases.add(s.phase);
    spec.steps.push({ phase: s.phase, title: str(s.title, 30) || '조립', desc: str(s.desc, 160), tip: str(s.tip, 160) });
  }
  if (!spec.steps.length) errors.push('steps 가 비어 있음');
  if (!Array.isArray(raw.parts) || !raw.parts.length || raw.parts.length > MAX_PARTS) errors.push(`parts 는 1–${MAX_PARTS}개`);
  else for (const p of raw.parts) { const c = cleanPart(p, phases); if (typeof c === 'string') errors.push(c); else spec.parts.push(c); }
  return { spec: errors.length ? null : spec, errors: errors.slice(0, 12) };
}

/** 처음 점과 끝 점이 같은 경로(쟁반 테두리 같은 고리). 열린 선으로 지으면 두 끝면이 한자리에 겹친다. */
const isLoop = (path) => path.length > 3 && path[0].every((x, i) => Math.abs(x - path[path.length - 1][i]) < 1e-6);

/** 검사를 통과한 spec 의 부품을 Kit 에 올린다. */
export function addParts(k, spec) {
  for (const p of spec.parts) {
    const o = { role: p.role, phase: p.phase, rot: p.rot, mx: p.mx, mz: p.mz };
    const at = p.pos || [0, 0, 0];
    if (p.k === 'box') k.box(p.name, p.size, at, o);
    else if (p.k === 'rbox') k.rbox(p.name, p.size, at, p.r, o);
    else if (p.k === 'cyl') k.cyl(p.name, p.r, p.len, at, { ...o, r2: p.r2, axis: p.axis });
    else if (p.k === 'sph') k.sph(p.name, p.r, at, o);
    else if (p.k === 'lathe') k.lathe(p.name, p.profile, at, o);
    else if (p.k === 'ext') k.ext(p.name, p.pts, p.t, p.plane, at, o);
    else if (p.k === 'tube') {
      const loop = isLoop(p.path);
      k.tube(p.name, loop ? p.path.slice(0, -1) : p.path, p.r, { ...o, corner: p.corner, pos: at, closed: loop });
    }
    // 휜 판: 중심선만 받아 두께 t 의 띠 윤곽을 만든다. 굽힘 반지름이 두께보다 작으면 안쪽 면이 접히므로 t 로 올린다.
    else if (p.k === 'strip') {
      const r = p.path.length > 2 ? Math.max(p.r || 0, p.t) : 0, so = { ...o, note: '얇은 무늬목을 겹쳐 휘거나, 합판에서 윤곽대로 오려 냄' };
      if (!isLoop(p.path)) k.ext(p.name, stripProfile(p.path, p.t, r, 8), p.w, VIEW_PLANE[p.view], at, so);
      else {
        // 고리 띠: 중심선을 둥글린 닫힌 윤곽의 바깥(t/2)을 두께 t 의 빈 테두리로 민다
        const c = polyCCW(filletPath(p.path.slice(0, -1).map(([a, b]) => [a, b, 0]), r, 8, true).map(([a, b]) => [a, b]));
        k.ext(p.name, insetPoly(c, -p.t / 2), p.w, VIEW_PLANE[p.view], at, { ...so, wall: p.t });
      }
    }
  }
  k.flow(spec.steps.map((s) => [s.phase, s.title, s.desc, s.tip]));
}

/** spec → 카탈로그 항목과 같은 모양(워크벤치·도면·재단표가 그대로 쓴다). */
export function specItem(spec) {
  return {
    id: spec.id, no: 0, mine: true, name: spec.name, ko: '', type: spec.type, cat: 'mine', dims: spec.dims,
    diff: Math.min(5, 1 + Math.floor(spec.parts.length / 8)), build: (k) => addParts(k, spec), params: {}, variants: [],
    finishes: [{ id: 'base', name: '기본', map: spec.finish }], blurb: spec.blurb, spec,
  };
}

const closed = (m) => {
  const E = new Map();
  for (const f of m.f) for (let i = 0; i < f.length; i++) { const key = `${f[i]}>${f[(i + 1) % f.length]}`; E.set(key, (E.get(key) || 0) + 1); }
  for (const [key, c] of E) { const [a, b] = key.split('>'); if (c !== 1 || E.get(`${b}>${a}`) !== 1) return false; }
  return true;
};
const volume = (m) => { let v = 0; for (const f of m.f) for (const t of triangulate(m.v, f)) v += V.dot(m.v[t[0]], V.cross(m.v[t[1]], m.v[t[2]])) / 6; return v; };

/**
 * 지어 본 모델의 기하 문제. 문장은 사람에게도 보이고, 다시 만들 때 모델에게도 그대로 돌려준다.
 * shortcut: 맞닿음을 경계 상자로만 본다(기울거나 휜 부품은 느슨하게 통과), 정확한 접촉이 필요해지면 메시 거리로 바꾼다.
 */
export function geomIssues(spec, model) {
  const out = [], names = ['폭', '깊이', '높이'];
  model.dims.forEach((g, i) => { const e = (g - spec.dims[i]) / spec.dims[i]; if (Math.abs(e) > 0.06) out.push(`${names[i]}가 ${Math.round(g)}mm 로 나옴(요청 ${spec.dims[i]}mm)`); });
  if (Math.abs(model.bbox.min[1]) > 12) out.push(`가장 낮은 점이 y = ${Math.round(model.bbox.min[1])} (바닥은 0 이어야 함)`);
  const broken = new Set();
  for (const p of model.parts) { const m = orientedMesh(p, 0); if (!closed(m) || !(volume(m) > 0)) broken.add(p.name); }
  if (broken.size) out.push(`모양이 꼬인 부품: ${[...broken].join(', ')}`);
  const parts = model.parts, n = parts.length, tol = 4, par = Array.from({ length: n + 1 }, (_, i) => i);
  const find = (i) => (par[i] === i ? i : (par[i] = find(par[i])));
  const touch = (a, b) => [0, 1, 2].every((ax) => a.bb.min[ax] - tol <= b.bb.max[ax] && b.bb.min[ax] - tol <= a.bb.max[ax]);
  // 바닥 = 모델의 가장 낮은 점(휜 받침은 굽힘 때문에 몇 mm 뜬다. 모델 전체가 뜬 것은 위의 '가장 낮은 점'이 따로 잡는다)
  parts.forEach((p, i) => { if (p.bb.min[1] <= model.bbox.min[1] + tol) par[find(i)] = find(n); });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (touch(parts[i], parts[j])) par[find(i)] = find(j);
  const floating = [...new Set(parts.filter((_, i) => find(i) !== find(n)).map((p) => p.name))];
  if (floating.length) out.push(`바닥까지 이어지지 않고 떠 있는 부품: ${floating.join(', ')}`);
  const plain = parts.filter((p) => p.kind === 'box' && !p.rot.some(Boolean) && !p.yaw), deep = new Set();
  for (let i = 0; i < plain.length; i++) for (let j = i + 1; j < plain.length; j++) {
    const a = plain[i], b = plain[j];
    const iv = [0, 1, 2].reduce((v, ax) => v * Math.max(0, Math.min(a.bb.max[ax], b.bb.max[ax]) - Math.max(a.bb.min[ax], b.bb.min[ax])), 1);
    if (iv / Math.min(a.size[0] * a.size[1] * a.size[2], b.size[0] * b.size[1] * b.size[2]) > 0.35) deep.add(`${a.name}↔${b.name}`);
  }
  if (deep.size) out.push(`서로 깊이 파고든 부품: ${[...deep].slice(0, 6).join(', ')}`);
  return out;
}

/** 검사에 걸린 결과를 모델에게 돌려보내 고치게 하는 요청문. prev = 모델이 앞서 낸 JSON(없으면 설명만 다시 보낸다). */
export function retryText(desc, prev, problems) {
  const list = problems.slice(0, 12).map((p) => `- ${p}`).join('\n');
  return prev && typeof prev === 'object'
    ? `${desc}\n\n앞서 만든 JSON:\n${JSON.stringify(prev).slice(0, 30000)}\n\n검사에서 나온 문제:\n${list}\n\n이 문제를 고친 전체 JSON 을 다시 출력하세요.`
    : `${desc}\n\n앞선 답은 쓸 수 없었습니다:\n${list}\n\n출력 형식을 지켜 JSON 객체 하나만 다시 출력하세요.`;
}

/**
 * 설명 → 부품 목록. ask(text) 는 모델을 한 번 부르는 함수(화면은 /api/furniture, 등록 도구는 serve.mjs 의 furniture).
 * 한 번 짜고, 검사에 걸리면 걸린 곳을 알려 한 번만 더 시킨다. 둘 중 나은 쪽을 돌려준다.
 */
export async function generate(desc, ask, onPhase = () => {}) {
  onPhase('부품 목록을 짜는 중');
  const raw = await ask(desc), first = checkSpec(raw), bad = [...first.errors, ...first.issues];
  if (!bad.length) return first;
  onPhase('검사에 걸린 곳을 고치는 중');
  let second = null;
  try { second = checkSpec(await ask(retryText(desc, first.spec ? raw : null, bad))); } catch { /* 첫 결과로 판단 */ }
  const best = second && second.spec && (!first.spec || second.issues.length <= first.issues.length) ? second : first;
  if (!best.spec) throw new Error('두 번 시도했지만 쓸 수 있는 부품 목록이 나오지 않았습니다. 설명을 조금 바꿔 다시 해 보세요.');
  return best;
}

/** 밖에서 온 JSON 을 검사하고 지어 본다. errors = 쓸 수 없음, issues = 지어졌지만 어색함. */
export function checkSpec(raw) {
  const { spec, errors } = cleanSpec(raw);
  if (!spec) return { spec: null, item: null, model: null, errors, issues: [] };
  try {
    const item = specItem(spec), model = buildModel(item, { N: 12 });
    if (model.parts.some((p) => [...p.bb.min, ...p.bb.max].some((x) => !Number.isFinite(x)))) throw new Error('좌표가 숫자가 아님');
    return { spec, item, model, errors: [], issues: geomIssues(spec, model) };
  } catch (e) { return { spec: null, item: null, model: null, errors: [`모델을 지을 수 없음: ${str(String(e.message), 80)}`], issues: [] }; }
}
