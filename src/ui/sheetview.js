// sheetview.js — 도면 시트 뷰어: 끌어서 옮기고 휠·두 손가락·키보드로 확대한다.
// 전체가 보일 때는 책상에 놓인 종이처럼 기울이고, 확대하면 평평하게 편다.
import { h } from './dom.js';
import { PAGE } from '../core/sheets.js';
import { clamp } from '../core/math.js';

export function sheetViewer() {
  const inner = h('div', { class: 'sheetview__tilt' });
  const paper = h('div', { class: 'sheetview__paper' }, inner);
  const el = h('div', { class: 'sheetview', hidden: true, tabindex: '0', role: 'img', 'aria-label': '도면 시트. 끌어서 이동, 휠로 확대합니다.' }, paper);
  const pan = { x: 0, y: 0, k: 1, fit: 1 };

  const place = () => {
    paper.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${pan.k})`;
    inner.classList.toggle('is-flat', pan.k > pan.fit * 1.12);
  };
  function fit() {
    const w = el.clientWidth, hgt = el.clientHeight;
    pan.k = Math.min((w - 28) / PAGE.w, (hgt - 28) / PAGE.h) * 0.9; pan.fit = pan.k;
    pan.x = (-PAGE.w / 2) * pan.k; pan.y = (-PAGE.h / 2) * pan.k;
    place();
  }
  /** (cx, cy) 화면 좌표를 중심으로 f 배 확대한다. */
  function zoom(f, cx, cy) {
    const r = el.getBoundingClientRect(), ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2, k2 = clamp(pan.k * f, 0.6, 24), g = k2 / pan.k;
    pan.x = ox - (ox - pan.x) * g; pan.y = oy - (oy - pan.y) * g; pan.k = k2; place();
  }
  const zoomCenter = (f) => { const r = el.getBoundingClientRect(); zoom(f, r.left + r.width / 2, r.top + r.height / 2); };

  const ptrs = new Map(); let pinch = 0;
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  el.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    if (ptrs.size === 2) { ptrs.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; return; }
    pan.x += e.clientX - p[0]; pan.y += e.clientY - p[1]; ptrs.set(e.pointerId, [e.clientX, e.clientY]); place();
  });
  const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); }, { passive: false });
  el.addEventListener('dblclick', fit);
  el.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') zoomCenter(1.25);
    else if (e.key === '-') zoomCenter(0.8);
    else if (e.key === '0') fit();
    else if (e.key.startsWith('Arrow')) { e.preventDefault(); pan.x += e.key === 'ArrowLeft' ? 40 : e.key === 'ArrowRight' ? -40 : 0; pan.y += e.key === 'ArrowUp' ? 40 : e.key === 'ArrowDown' ? -40 : 0; place(); }
  });
  const ro = new ResizeObserver(() => { if (!el.hidden) fit(); });
  ro.observe(el);

  return {
    el,
    /** 시트 SVG 를 올리고 화면에 맞춘다. */
    show(svg) { inner.innerHTML = svg; fit(); },
    dispose() { ro.disconnect(); },
  };
}
