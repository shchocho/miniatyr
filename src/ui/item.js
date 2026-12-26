// item.js — 워크벤치: 한 가구의 3D · 도면 · 재단 · 조립 · 내보내기.
// 이 파일은 뼈대와 상태(B), 모델 다시 짓기, 3D 연결만 맡는다.
// 왼쪽 뷰어는 bench-viewer.js, 오른쪽 탭 내용은 bench-tabs.js 에 있다.

import { h, icon, toast, store, no3, tick, esc, seg } from './dom.js';
import { CATALOG, CATS, getItem } from '../data/catalog.js';
import { buildModel } from '../core/kit.js';
import { SCALES, dimsText } from '../core/scale.js';
import { cutList } from '../core/cutlist.js';
import { modelSVG } from '../core/project.js';
import { materialSvgStyle, swatchColor } from '../data/materials.js';
import { benchViewer, benchScene, VIEW_ORDER } from './bench-viewer.js';
import { TABS, TAB_BODY, stopPlay, markRow } from './bench-tabs.js';

export function itemPage(root, id, ctx) {
  const item = getItem(id);
  if (!item) { root.append(h('div', { class: 'wrap loading' }, h('p', {}, '찾는 가구가 없습니다. ', h('a', { href: '#collection', class: 'btn btn--sm' }, '컬렉션으로')))); return () => {}; }
  const saved = store.item(id);
  const S = {
    N: store.get('N'), fit: store.get('fit'), variant: saved.variant || null, fin: Math.min(saved.fin || 0, item.finishes.length - 1),
    tab: 'over', mini: false, explode: 0, split: 0, dims: false, lamp: true, opt: true, step: null, view: 0,
    sheet: 0, sheetStyle: store.get('sheetStyle'), done: new Set(saved.done || []), playing: null,
  };
  // 워크벤치 상태: 탭·뷰어 모듈이 함께 본다. model·list·sheets 는 다시 지을 때마다 바뀐다.
  const B = { item, S, model: null, list: null, sheets: null, stage: null, panel: null, view: null, setTab, renderTab };
  let disposed = false;
  const idx = CATALOG.indexOf(item), prev = idx < 0 ? null : CATALOG[idx - 1], next = idx < 0 ? null : CATALOG[idx + 1];
  const cat = CATS.find((c) => c.id === item.cat);

  // ───── 뼈대
  const page = h('div', { class: 'page wrap' });
  page.append(h('div', { class: 'crumbs' },
    h('a', { class: 'btn btn--sm btn--ghost', href: item.mine ? '#make' : '#collection', html: `${icon('prev')} ${item.mine ? '새 가구' : '컬렉션'}` }),
    h('nav', { 'aria-label': '이전·다음 가구' },
      prev ? h('a', { class: 'btn btn--sm', href: `#item-${prev.id}`, title: `${prev.name} ${prev.type}`, html: `${icon('prev')} <span class="mono">${no3(prev.no)}</span>` }) : null,
      next ? h('a', { class: 'btn btn--sm', href: `#item-${next.id}`, title: `${next.name} ${next.type}`, html: `<span class="mono">${no3(next.no)}</span> ${icon('next')}` }) : null)));

  const view = B.view = benchViewer(B);

  // 만들 가구 설정: 축척 · 크기·구성 · 마감 · 시판 두께
  const miniOut = h('b', {}), realOut = h('span', {});
  const scaleSeg = seg(SCALES.map((s) => [s.n, s.label, { title: `${s.name} — ${s.note}` }]), { label: '축척', value: S.N, mono: true, onSelect: (n) => { S.N = n; store.set('N', n); rebuild(true); } });
  const variantSel = item.variants.length ? h('select', { id: 'variant', 'aria-label': '크기·구성', onchange: (e) => { S.variant = e.target.value || null; store.setItem(id, { variant: S.variant }); rebuild(true); } },
    h('option', { value: '' }, '기본'), item.variants.map((v) => h('option', { value: v.id, selected: v.id === S.variant }, v.label))) : null;
  const swatches = seg(item.finishes.map((f, i) => [i, [h('i', { style: { background: swatchColor(f) } }), f.name], { class: 'swatch' }]), { label: '마감', value: S.fin, base: 'swatches', onSelect: (i) => setFin(i) });
  const fitSw = h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'fit', checked: S.fit, onchange: (e) => { S.fit = e.target.checked; store.set('fit', S.fit); rebuild(true); toast(S.fit ? '판재 두께를 시판 규격(0.5·1·1.5·2·3mm…)에 맞췄습니다.' : '원래 비례 그대로 계산합니다.'); } }), h('i'), '시판 재료 두께에 맞추기');
  const ctl = h('div', { class: 'panel ctl' },
    h('div', { class: 'ctl__mini' }, h('div', {}, h('span', {}, '미니어처 크기 (폭 × 깊이 × 높이)'), h('br'), miniOut), realOut),
    h('div', { class: 'ctl__row' }, h('span', {}, '축척'), scaleSeg.el),
    variantSel ? h('div', { class: 'ctl__row' }, h('span', {}, '크기·구성'), h('label', { class: 'field' }, variantSel)) : null,
    h('div', { class: 'ctl__row' }, h('span', {}, '마감'), swatches.el),
    item.spec ? null : fitSw);   // 부품 목록으로 짓는 가구(내 가구·오리지널)의 치수는 고정 숫자라 시판 두께로 다시 계산할 수 없다

  const tabBar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': '작업 단계' }, TABS.map(([k, label]) => h('button', { type: 'button', role: 'tab', id: `tab-${k}`, 'aria-selected': String(k === S.tab), 'aria-controls': 'tabpanel', tabindex: k === S.tab ? '0' : '-1', onclick: () => setTab(k) }, label)));
  tabBar.addEventListener('keydown', (e) => {
    const i = TABS.findIndex(([k]) => k === S.tab), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'Home' ? -i : e.key === 'End' ? TABS.length - 1 - i : 0;
    if (!d) return;
    e.preventDefault(); setTab(TABS[(i + d + TABS.length) % TABS.length][0]); document.getElementById(`tab-${S.tab}`).focus();
  });
  const panel = B.panel = h('div', { class: 'tabpanel', id: 'tabpanel', role: 'tabpanel', tabindex: '-1' });
  const side = h('div', { class: 'bench__side' },
    // 순번·분류는 제목 위 라벨이 아니라 이름 아래의 정보 줄로 둔다(docs/DESIGN_SYSTEM.md 의 .tape 규칙)
    h('header', { class: 'title' }, h('h1', {}, item.name), h('p', {}, `${item.ko} ${item.type}`), h('p', { class: 'title__meta' }, item.mine ? '내가 만든 가구' : `No.${no3(item.no)} · ${cat ? cat.ko : ''}`)),
    ctl, h('div', { class: 'panel panel--tabs' }, tabBar, panel));
  page.append(h('div', { class: 'bench' }, h('div', { class: 'bench__stage' }, view.el), side));
  root.append(page);

  // ───── 모델
  const callouts = () => B.list.rows.filter((r) => !r.opt).slice(0, 12).map((r) => ({ id: r.parts[0], text: r.label }));
  function rebuild(keepView) {
    const model = B.model = buildModel(item, { N: S.N, fit: S.fit, variant: S.variant });
    const list = B.list = cutList(model); B.sheets = null;
    const [w, hh, d] = model.bbox.size;
    tick(miniOut, `${dimsText([w, d, hh], S.N)} mm`);
    realOut.textContent = `실물 ${dimsText([w, d, hh], 10)} cm`;
    view.hud.info.textContent = `부품 ${list.count} · ${model.steps.length}단계`;
    view.syncTools(model);
    if (S.step != null && S.step > model.steps.length) S.step = null;
    if (B.stage) syncStage(keepView); else fallback();
    renderTab();
  }
  /** 3D 를 지금 상태(S)에 맞춘다. 모델을 다시 지었을 때와 3D 를 막 불러왔을 때가 같은 길을 쓴다(불러오는 사이에 누른 도구가 사라지지 않게). */
  function syncStage(keepView) {
    const st = B.stage;
    st.setModel(B.model, item.finishes[S.fin], { keepView });
    st.setMini(S.mini, S.N); st.setExplode(S.explode, false); st.setSplit(S.split); st.setDims(S.dims);
    st.setShowOptional(S.opt); st.setLamp(S.lamp); st.setStep(S.tab === 'asm' ? S.step : null);
    st.setCallouts(callouts());
    if (!keepView) st.fit(true);   // 미니어처 모드는 물러서는 거리가 달라 켠 뒤에 맞춘다
    st.visible = S.tab !== 'draw';
  }
  // WebGL 이 없을 때: 같은 모델을 SVG 등각도로 그린다
  function fallback() {
    if (view.host.dataset.gl) return;
    const fin = item.finishes[S.fin];
    view.host.innerHTML = `<div class="viewer__fallback">${modelSVG(B.model, { style: (p) => materialSvgStyle(p.role, fin) })}</div>`;
  }
  function setFin(i) {
    S.fin = i; store.setItem(id, { fin: i });
    if (B.stage) B.stage.setFinish(item.finishes[i]); else fallback();
    B.sheets = null; if (S.tab === 'draw') renderTab();
  }
  function setTab(k) {
    stopPlay(B);
    S.tab = k;
    for (const b of tabBar.children) { b.setAttribute('aria-selected', String(b.id === `tab-${k}`)); b.tabIndex = b.id === `tab-${k}` ? 0 : -1; }
    const draw = k === 'draw';
    view.setDrawMode(draw);
    if (B.stage) { B.stage.visible = !draw; B.stage.setStep(k === 'asm' ? S.step : null); B.stage.highlight(null); if (!draw) B.stage.invalidate(); }
    renderTab();
  }
  function renderTab() {
    panel.setAttribute('aria-labelledby', `tab-${S.tab}`);
    // 다시 그려도 키보드 초점이 남게, 같은 종류 가운데 몇 번째였는지로 새 요소를 찾는다(없어졌거나 잠겼으면 패널로)
    const was = panel.contains(document.activeElement) && document.activeElement !== panel ? document.activeElement : null;
    const alike = () => [...panel.querySelectorAll(was.tagName)].filter((x) => x.className === was.className), nth = was && alike().indexOf(was);
    // 조건부로 빠진 자리(null)가 replaceChildren 에서 "null" 글자로 찍히지 않게 걸러 낸다
    panel.replaceChildren(...TAB_BODY[S.tab](B).flat().filter(Boolean), nextStep());
    if (was) { const now = alike()[nth]; (now && !now.disabled ? now : panel).focus({ preventScroll: true }); }
  }
  // 탭 끝의 다음 단계: 개요 → 도면 → 재단 → 조립 → 내보내기 → 다른 가구
  function nextStep() {
    const nx = TABS[TABS.findIndex(([k]) => k === S.tab) + 1];
    const go = nx ? h('button', { type: 'button', class: 'btn', html: `다음 단계: ${nx[1]} ${icon('next')}`, onclick: () => {
      setTab(nx[0]);
      document.getElementById(`tab-${nx[0]}`).focus({ preventScroll: true });
      // 긴 탭 끝에서 눌렀으면 새 탭의 처음(탭 막대)이 보이게 올린다(고정 머리 아래, CSS scroll-margin-top)
      if (tabBar.getBoundingClientRect().top < 80) tabBar.scrollIntoView({ block: 'start' });
    } }) : h('a', { class: 'btn', href: '#collection' }, '다른 가구 고르기');
    return h('div', { class: 'tabpanel__next' }, go);
  }

  // ───── 시작
  rebuild(false);
  const lineTheme = () => (ctx.isDark() ? 'night' : 'blueprint');
  ctx.onTheme = () => { if (B.stage) { B.stage.setTheme({ dark: ctx.isDark() }); B.stage.setLineTheme(lineTheme()); } };
  import('../three/stage.js').then(({ Stage, webglSupported }) => {
    if (disposed || !webglSupported()) return;
    view.host.innerHTML = ''; view.host.dataset.gl = '1';
    const st = new Stage(view.host, {
      maxDpr: ctx.lowPower ? 1.25 : 2, samples: ctx.lowPower ? 40 : 80, scene: benchScene(), season: store.get('season'),
      onHover: (p, e) => {
        const tip = view.tip;
        if (!p) { tip.hidden = true; return; }
        const r = B.list.byId.get(p.id), vr = view.el.getBoundingClientRect();
        tip.innerHTML = `<b>${r ? `${esc(r.label)} · ` : ''}${esc(p.name)}</b>${r ? `${esc(r.dim)} mm · ${esc(r.info.ko)}` : ''}`;
        tip.style.left = `${e.clientX - vr.left}px`; tip.style.top = `${e.clientY - vr.top}px`; tip.hidden = false;
      },
      onSelect: (p) => {
        view.hideHint();
        if (!p) { st.highlight(null); return; }
        st.highlight(p.id);
        const r = B.list.byId.get(p.id);
        if (r) { if (S.tab !== 'cut') setTab('cut'); const tr = markRow(B, r.label); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
      },
      onFrame: (s) => { const az = (((s.cam.theta * 180) / Math.PI) % 360 + 360) % 360; view.hud.az.textContent = `AZ ${String(Math.round(az)).padStart(3, '0')}°  EL ${String(Math.round(90 - (s.cam.phi * 180) / Math.PI)).padStart(2, '0')}°`; },
    });
    st.setTheme({ dark: ctx.isDark() });
    st.setLineTheme(lineTheme());
    st.canvas.setAttribute('aria-label', `${item.name} ${item.type} 3D 모델. 화살표 키로 돌리고 +, - 키로 확대·축소합니다.`);
    B.stage = st;
    syncStage(false);
    if (S.view) st.setView(VIEW_ORDER[S.view], false);
    setTimeout(() => view.hideHint(), 7000);
  }).catch((e) => {
    // 3D 를 못 띄우면 빈 화면 대신 SVG 등각도로 되돌린다
    console.error(e);
    if (disposed) return;
    B.stage = null; delete view.host.dataset.gl; fallback();
  });
  document.title = `${item.mine ? item.name : `${item.name} ${item.type}`} — MINIATYR`;

  return () => { disposed = true; stopPlay(B); view.dispose(); ctx.onTheme = null; if (B.stage) B.stage.dispose(); };
}
