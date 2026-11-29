// make.js — 새 가구: 말로 설명한 가구를 부품 목록(spec)으로 짓는다.
// 실제로 짓는 것은 창구가 있는 곳뿐이다: 이 PC(npm start)와 직접 띄운 서버. tools/serve.mjs 의 /api/furniture 가 그 기계의 Claude Code 를 부른다.
// GitHub Pages 같은 공개 사이트에는 이 기능이 무엇인지 알리는 자리만 남긴다: 모델을 부르는 길도, 연결 정보를 적는 칸도 없다.

import { h, icon, store, toast } from './dom.js';
import { checkSpec, specItem, retryText } from '../builders/custom.js';
import { buildModel } from '../core/kit.js';
import { modelSVG } from '../core/project.js';
import { materialSvgStyle } from '../data/materials.js';

// 직접 띄운 서버(Oracle, 창구는 그 서버의 Caddy 가 주인만 쓰게 막는다). 주소가 바뀌면 여기와 그 서버의 MINIATYR_ORIGINS 를 같이 바꾼다.
const API_HERE = ['localhost', '127.0.0.1', '[::1]', 'miniatyr.168-110-27-170.sslip.io'].includes(location.hostname);
const EXAMPLES = [
  ['원목 벤치', '원목 벤치. 폭 1200, 깊이 350, 높이 450. 두툼한 좌판, 각재 다리 네 개, 다리 사이를 잇는 긴 가로대 하나. 참나무.'],
  ['서랍 협탁', '서랍 3칸 협탁. 폭 450, 깊이 400, 높이 600. 서랍마다 둥근 손잡이. 몸통은 흰색, 원형 다리 네 개는 참나무.'],
  ['곡목 의자', '곡목 캔틸레버 라운지 체어. 폭 680, 깊이 820, 높이 1000. 옆에서 보면 C자로 휜 합판 프레임이 좌우에 하나씩, 그 사이에 뒤로 기울어진 좌판과 등받이 쿠션. 자작나무, 베이지 원단.'],
];

// 어두운 화면에서는 외곽선을 밝게 해야 검은 가구가 바탕에 묻히지 않는다
const svgOf = (item, model, dark) => modelSVG(model || buildModel(item, { N: 12 }), { yaw: 35, pitch: 22, style: (p) => ({ ...materialSvgStyle(p.role, item.finishes[0]), stroke: dark ? '#9c8e82' : '#1b2420' }) });
const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
/** 내 가구의 썸네일(미리 렌더한 그림이 없어 등각도를 그린다). */
export const mineThumb = (item) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOf(item, null, isDark()))}`;

async function ask(text) {
  let r;
  try { r = await fetch('api/furniture', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }); }
  catch { throw new Error('이 PC 의 MINIATYR 서버에 닿지 못했습니다. npm start 로 실행했는지 확인해 주세요.'); }
  const j = await r.json().catch(() => null);
  const byStatus = { 401: '이 서버의 가구 만들기는 서버를 연 사람만 쓸 수 있습니다.', 404: '이 서버에는 가구를 짜는 창구가 없습니다. npm start 로 실행해 주세요.', 503: '이 서버의 가구 만들기는 아직 잠겨 있습니다.' };
  if (!r.ok || !j || !j.spec) throw new Error((j && j.error) || byStatus[r.status] || '가구를 짜지 못했습니다.');
  return j.spec;
}

/** 한 번 짜고, 검사에 걸리면 걸린 곳을 알려 한 번만 더 시킨다. 둘 중 나은 쪽을 돌려준다. */
async function generate(desc, onPhase) {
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

export function makePage(root, ctx) {
  const mineBox = h('div', { class: 'projects' });
  function drawMine() {
    const items = store.mine().map(specItem);
    mineBox.replaceChildren();
    if (!items.length) {
      mineBox.append(h('div', { class: 'panel empty-state' },
        h('p', { class: 'empty-state__t' }, '아직 만든 가구가 없습니다'),
        h('p', {}, '만든 가구는 여기에 쌓이고, 100선과 똑같이 워크벤치에서 도면·재단표·조립 순서로 이어집니다. 내 공방의 백업에도 함께 담깁니다.')));
      return;
    }
    for (const it of items) {
      let armed = false;
      const del = h('button', { type: 'button', class: 'btn btn--sm btn--ghost', onclick: () => { if (!armed) { armed = true; del.textContent = '한 번 더 누르면 지웁니다'; setTimeout(() => { armed = false; del.textContent = '지우기'; }, 3000); return; } store.dropMine(it.id); toast(`${it.name}을(를) 지웠습니다.`); drawMine(); } }, '지우기');
      mineBox.append(h('div', { class: 'panel proj' },
        h('img', { src: mineThumb(it), alt: '' }),
        h('div', { class: 'proj__body' }, h('h3', {}, it.name), h('p', {}, `${it.type} · ${it.dims.join(' × ')} mm`)),
        h('div', { class: 'proj__actions' }, h('a', { class: 'btn btn--sm', href: `#item-${it.id}` }, '워크벤치에서 열기'), del)));
    }
  }

  // ───── 공개 사이트: 기능이 무엇인지 알리는 자리
  const slot = () => h('section', { class: 'panel make__slot', 'aria-labelledby': 'make-slot-t' },
    h('h2', { id: 'make-slot-t' }, '이 자리는 아직 연결되지 않았습니다'),
    h('p', {}, '“폭 120cm 참나무 벤치”처럼 적으면 언어 모델이 부품 목록을 짜고, 그 목록에서 삼면도·재단표·조립 순서·3D가 나오는 기능의 자리입니다.'),
    h('p', {}, '공개 사이트에서는 모델(API)을 연결하지 않고 자리만 남겨 두었습니다. 지금은 내 PC에서 MINIATYR를 실행했을 때만 열립니다.'),
    h('dl', { class: 'terms' },
      h('dt', {}, '어디서 되나'), h('dd', {}, '내 PC에서 실행한 MINIATYR의 같은 메뉴.'),
      h('dt', {}, '여기로 옮기기'), h('dd', {}, '내 PC의 내 공방에서 백업을 저장하고, 이 사이트의 내 공방에서 그 백업을 불러오면 만든 가구가 오른쪽 목록에 나타납니다.')),
    h('div', { class: 'make__go' }, h('a', { class: 'btn', href: '#workshop' }, '내 공방으로')));

  // ───── 이 PC: 실제로 만드는 곳
  let busy = false, timer = null, result = null;
  const text = h('textarea', { id: 'make-text', rows: 5, maxlength: 600, required: true, placeholder: '어떤 가구인지, 크기(폭·깊이·높이 mm), 구조, 재료와 색을 적어 주세요.' });
  const go = h('button', { type: 'submit', class: 'btn btn--mat' }, '만들기');
  const status = h('p', { class: 'make__status', role: 'status' });
  const out = h('div', { 'aria-live': 'polite' });
  const say = (msg, bad) => { status.textContent = msg; status.classList.toggle('is-bad', !!bad); };
  function showResult() {
    out.replaceChildren();
    go.textContent = result ? '다시 만들기' : '만들기';
    go.classList.toggle('btn--mat', !result);   // 잉크 버튼은 화면에 하나: 결과가 있으면 "저장하고 열기"가 주 행동
    if (!result) return;
    const { spec, item, model, issues } = result;
    const pic = h('div', { class: 'make__pic', role: 'img', 'aria-label': `${spec.name} 등각도`, html: svgOf(item, model, ctx.isDark()) });
    out.append(h('section', { class: 'panel make__result', 'aria-label': '만든 가구' }, pic,
      h('div', { class: 'make__body' },
        h('h2', {}, spec.name),
        h('p', { class: 'make__meta' }, `${spec.type} · ${model.dims.map(Math.round).join(' × ')} mm · 부품 ${model.parts.length}개 · 조립 ${model.steps.length}단계`),
        spec.blurb ? h('p', {}, spec.blurb) : null,
        issues.length ? h('div', { class: 'note note--warn' }, h('span', { html: icon('warn') }), h('div', {}, h('p', {}, '검사에 걸린 곳이 남았습니다. 그대로 써도 되지만 도면이 어색할 수 있습니다.'), h('ul', { class: 'make__issues' }, issues.map((t) => h('li', {}, t))))) : null,
        h('div', { class: 'make__go' },
          h('button', { type: 'button', class: 'btn btn--mat', onclick: () => { const id = store.addMine(spec); result = null; location.hash = `#item-${id}`; } }, '저장하고 워크벤치에서 열기'),
          h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { result = null; showResult(); say(''); text.focus(); } }, '버리기')))));
  }
  const form = h('form', { class: 'panel make__form', onsubmit: async (e) => {
    e.preventDefault();
    const desc = text.value.trim();
    if (busy || !desc) return;
    busy = true; go.disabled = true; form.setAttribute('aria-busy', 'true');
    const t0 = Date.now();
    let phase = '';
    const tickStatus = () => say(`${phase} · ${Math.round((Date.now() - t0) / 1000)}초 (보통 30초~2분)`);
    timer = setInterval(tickStatus, 1000);
    try { result = await generate(desc, (p) => { phase = p; tickStatus(); }); say(result.issues.length ? '만들었지만 검사에 걸린 곳이 있습니다.' : '만들었습니다. 검사를 통과했습니다.'); }
    catch (err) { say(err.message, true); }
    clearInterval(timer); timer = null;
    busy = false; go.disabled = false; form.removeAttribute('aria-busy');
    showResult();
  } },
    h('label', { for: 'make-text' }, '만들 가구'),
    h('div', { class: 'field field--area' }, text),
    h('div', { class: 'make__eg' }, h('span', {}, '예시로 채우기'), EXAMPLES.map(([label, body]) => h('button', { type: 'button', class: 'btn btn--sm', onclick: () => { text.value = body; text.focus(); } }, label))),
    h('div', { class: 'make__go' }, go, status),
    h('p', { class: 'fineprint' }, '이 화면을 띄운 컴퓨터(내 PC나 내 서버)의 Claude Code를 한 번 불러 부품 목록을 받습니다. 결과는 치수·떠 있는 부품·겹침을 자동으로 검사하고, 걸리면 한 번 더 고치게 합니다. 휜 판과 구부린 봉까지 만들 수 있지만, 조각처럼 깎는 곡면은 만들지 못합니다.'));

  root.append(h('div', { class: 'page wrap' },
    h('header', { class: 'pagehead' }, h('h1', {}, '말로 설명해서 새 가구 만들기'), h('p', {}, '100선에 없는 가구를 글로 적으면 부품 목록을 짜서, 도면·재단표·조립 순서·3D로 이어 줍니다.')),
    h('div', { class: 'make' },
      h('div', { class: 'make__main' }, API_HERE ? [form, out] : slot()),
      h('section', { class: 'make__mine', 'aria-labelledby': 'make-mine-t' }, h('h2', { id: 'make-mine-t' }, '내 가구'), mineBox))));
  drawMine();
  
  ctx.onTheme = () => { drawMine(); if (result) showResult(); };
  document.title = '새 가구 — MINIATYR';
  return () => { clearInterval(timer); ctx.onTheme = null; };
}
