// bench-viewer.js — 워크벤치 왼쪽: 3D 뷰어, 도면 시트 뷰어, 그 위의 도구 막대.
// 도구 막대는 B.S(보기 상태)를 바꾸고, 3D 가 있으면 B.stage 에 바로 알린다.
import { h, icon, toast, store, seg, toggleFullscreen } from './dom.js';
import { SEASONS } from '../data/seasons.js';
import { sheetViewer } from './sheetview.js';

export const VIEW_ORDER = ['iso', 'front', 'side', 'top'];
const VIEW_NAME = { iso: '등각', front: '정면', side: '측면', top: '위' };

// 룸 배경을 쓸지(품목을 넘나들어도 이번 방문 동안 유지)
let roomPref = true;
export const benchScene = () => (roomPref ? 'room' : 'studio');

export function benchViewer(B) {
  const { S } = B;
  const host = h('div', { class: 'viewer__host' });
  const sheet = sheetViewer();
  const tip = h('div', { class: 'viewer__tip', hidden: true });
  const hud = { az: h('span', { class: 'mono' }, ''), info: h('span', { class: 'mono' }, '') };
  const hint = h('div', { class: 'viewer__hint' }, '끌어서 돌리기 · 휠로 확대 · 부품을 누르면 재단표에 표시');

  const mode = seg([[false, '실물'], [true, '미니어처']], { label: '보기 모드', value: false, onSelect: (v) => setMini(v) });
  const tb = (name, label, on, pressed) => h('button', { type: 'button', class: 'btn btn--sm btn--icon', title: label, 'aria-label': label, 'aria-pressed': pressed == null ? null : String(pressed), onclick: on, html: icon(name) });
  /** 켜고 끄는 도구: S[key] 를 뒤집고 눌림 표시와 3D 를 맞춘다. */
  const flip = (name, label, key, apply) => {
    const b = tb(name, label, () => { S[key] = !S[key]; b.setAttribute('aria-pressed', String(S[key])); if (B.stage) apply(B.stage, S[key]); }, S[key]);
    return b;
  };
  const bRoom = tb('home', '룸 배경(방에 놓고 보기)', () => {
    roomPref = !roomPref; bRoom.setAttribute('aria-pressed', String(roomPref)); bSeason.hidden = !roomPref;
    if (B.stage) B.stage.setScene(benchScene());
    toast(roomPref ? '룸 배경: 방에 놓인 모습으로 봅니다' : '스튜디오 배경', 1400);
  }, roomPref);
  // 계절 테마(홈과 같은 값을 쓴다): 룸 배경이 켜져 있을 때만 보인다
  const bSeason = tb('leaf', '계절 테마 바꾸기', () => {
    const ids = Object.keys(SEASONS), next = ids[(ids.indexOf(store.get('season')) + 1) % ids.length];
    store.set('season', next); if (B.stage) B.stage.setSeason(next);
    toast(`${SEASONS[next].name}: 창밖은 ${SEASONS[next].view}`, 1400);
  });
  bSeason.hidden = !roomPref;
  const bDims = flip('dims', '치수 표시', 'dims', (st, on) => st.setDims(on));
  const bOpt = flip('pillow', '침구·소품 표시', 'opt', (st, on) => st.setShowOptional(on));
  const bLamp = flip('bulb', '조명 켜기', 'lamp', (st, on) => st.setLamp(on));
  const bView = tb('eye', '시점 바꾸기', () => { S.view = (S.view + 1) % VIEW_ORDER.length; if (B.stage) B.stage.setView(VIEW_ORDER[S.view]); toast(`${VIEW_NAME[VIEW_ORDER[S.view]]} 시점`, 1200); });
  const bFull = tb('expand', '전체 화면', () => toggleFullscreen(el));
  const range = (id, label, key, apply) => h('input', { class: 'range', type: 'range', id, min: '0', max: '100', value: '0', 'aria-label': label, oninput: (e) => {
    S[key] = e.target.value / 100; e.target.style.setProperty('--p', `${e.target.value}%`); if (B.stage) apply(B.stage, S[key]);
  } });
  const rExplode = range('r-explode', '분해 정도', 'explode', (st, v) => st.setExplode(v));
  const rSplit = range('r-split', '도면선으로 보는 영역', 'split', (st, v) => st.setSplit(v));
  const toolsTL = h('div', { class: 'viewer__tools viewer__tools--tl' }, mode.el);
  const toolsTR = h('div', { class: 'viewer__tools viewer__tools--tr' }, bRoom, bSeason, bDims, bOpt, bLamp, bView, bFull);
  const toolsB = h('div', { class: 'viewer__tools viewer__tools--b' }, h('label', {}, '분해', rExplode), h('label', {}, '도면선', rSplit));
  const hudAz = h('div', { class: 'hud hud--bl hud--up' }, hud.az), hudInfo = h('div', { class: 'hud hud--br hud--up' }, hud.info);
  const el = h('div', { class: 'viewer hudframe' }, host, sheet.el, tip, hint, toolsTL, toolsTR, toolsB, hudAz, hudInfo);

  function setMini(on) {
    S.mini = on; bRoom.hidden = on; bSeason.hidden = on || !roomPref; mode.set(on);
    if (B.stage) { B.stage.setMini(on, S.N); B.stage.fit(); }
    if (on) toast('커팅 매트 눈금은 1cm, 옆의 자는 15cm, 동전은 500원(지름 26.5mm)입니다.', 3600);
  }

  return {
    el, host, sheet, tip, hud,
    /** 도면 탭에서는 3D 대신 시트를 보이고 3D 도구를 감춘다. */
    setDrawMode(draw) {
      sheet.el.hidden = !draw; host.hidden = draw;
      toolsTL.hidden = draw; toolsTR.hidden = draw; toolsB.hidden = draw; hudAz.hidden = draw; hudInfo.hidden = draw;
      hint.hidden = draw || hint.dataset.gone === '1';
    },
    /** 처음 몇 초만 보이는 조작 안내를 거둔다. */
    hideHint() { if (!hint.dataset.gone) { hint.dataset.gone = '1'; hint.style.opacity = '0'; } },
    /** 모델에 소품·발광 부품이 있을 때만 그 도구를 보인다. */
    syncTools(model) { bOpt.hidden = !model.parts.some((p) => p.opt); bLamp.hidden = !model.parts.some((p) => p.glow); },
    dispose() { sheet.dispose(); },
  };
}
