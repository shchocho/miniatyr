// main.js — 앱 셸: 라우터, 헤더, 테마, 검색 팔레트.

import { h, icon, LOGO, store, thumb, no3 } from './ui/dom.js';
import { mineThumb } from './ui/make.js';
import { CATALOG, searchText, getItem } from './data/catalog.js';

const app = document.getElementById('app');
const ROUTES = [['collection', '컬렉션', 'grid'], ['make', '새 가구', 'pen'], ['guide', '만드는 법', 'book'], ['lab', '스케일 랩', 'ruler'], ['workshop', '내 공방', 'bench']];
const ctx = {
  lowPower: (navigator.hardwareConcurrency || 4) <= 4 || window.matchMedia('(max-width: 760px)').matches,
  onTheme: null,
  isDark() { const t = store.get('theme'); return t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches); },
};

// ───── 테마
function applyTheme() {
  const t = store.get('theme');
  document.documentElement.setAttribute('data-theme', ctx.isDark() ? 'dark' : 'light');   // 늘 light 또는 dark: CSS 의 어두운 화면 선택자는 [data-theme="dark"] 하나다
  const btn = document.getElementById('theme-btn');
  if (btn) { btn.innerHTML = icon(ctx.isDark() ? 'sun' : 'moon'); btn.setAttribute('aria-label', ctx.isDark() ? '밝은 화면으로' : '어두운 화면으로'); }
  if (ctx.onTheme) ctx.onTheme();
}
ctx.applyTheme = applyTheme;
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ───── 헤더 · 하단 탭
const nav = h('nav', { class: 'nav', 'aria-label': '주 메뉴' }, ROUTES.map(([id, label]) => h('a', { href: `#${id}`, dataset: { r: id } }, label)));
const tabbar = h('nav', { class: 'tabbar', 'aria-label': '주 메뉴' }, ROUTES.map(([id, label, ic]) => h('a', { href: `#${id}`, dataset: { r: id }, html: `${icon(ic)}<span>${label}</span>` })));
document.getElementById('head').append(h('div', { class: 'head__bar' },
  h('a', { class: 'brand', href: '#home', 'aria-label': 'MINIATYR 홈', html: `${LOGO}<span>MINIATYR<small>미니어처 가구 공방</small></span>` }),
  nav,
  h('div', { class: 'head__tools' },
    h('button', { type: 'button', class: 'btn btn--sm btn--ghost', id: 'search-btn', 'aria-label': '가구 찾기', onclick: () => openPalette(), html: `${icon('search')}<span class="kbd">Ctrl K</span>` }),
    h('button', { type: 'button', class: 'btn btn--sm btn--ghost btn--icon', id: 'theme-btn', onclick: () => { store.set('theme', ctx.isDark() ? 'light' : 'dark'); applyTheme(); } }))));
document.body.append(tabbar);

// ───── 검색 팔레트
let pal = null;
function openPalette() {
  if (pal) return;
  let sel = 0, results = [];
  const all = [...store.mine().map((m) => getItem(m.id)), ...CATALOG];   // 내가 만든 가구를 먼저
  const input = h('input', { type: 'search', id: 'pal-q', placeholder: '가구 이름 · 종류 (예: 포엥, 책상, sofa)', 'aria-label': '가구 찾기', autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'pal-list', 'aria-autocomplete': 'list' });
  const ul = h('ul', { role: 'listbox', id: 'pal-list' });
  const box = h('div', { class: 'panel pal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '가구 찾기' }, h('label', { class: 'field' }, h('span', { html: icon('search') }), input), ul);
  const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) close(); } }, box);
  const last = document.activeElement;
  const close = () => { scrim.remove(); pal = null; document.removeEventListener('keydown', key, true); if (last && last.focus) last.focus(); };
  const go = (it) => { close(); location.hash = `#item-${it.id}`; };
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    results = (q ? all.filter((it) => searchText(it).includes(q)) : all).slice(0, 40);
    sel = Math.min(sel, Math.max(0, results.length - 1));
    ul.replaceChildren(...(results.length ? results.map((it, i) => h('li', { role: 'option', id: `pal-o-${i}`, 'aria-selected': String(i === sel), onclick: () => go(it) },
      h('img', { src: it.mine ? mineThumb(it) : thumb(it.id), alt: '', loading: 'lazy' }), h('span', {}, h('b', {}, it.name), h('span', {}, `${it.ko} ${it.type}`.trim())), h('span', { class: 'mono' }, it.mine ? '내 가구' : `No.${no3(it.no)}`)))
      : [h('li', { role: 'presentation', class: 'pal__empty' }, '찾는 가구가 없습니다. 다른 이름으로 찾아보세요.')]));
    const cur = ul.querySelector('[aria-selected="true"]');
    if (cur) { cur.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', cur.id); } else input.removeAttribute('aria-activedescendant');
  };
  const key = (e) => {
    if (e.isComposing) return;   // 한글을 조합하는 중의 화살표·Enter 는 입력기의 몫이다
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); }
    else if (e.key === 'Enter' && results[sel]) { e.preventDefault(); go(results[sel]); }
    else if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
  };
  input.addEventListener('input', () => { sel = 0; draw(); });
  document.addEventListener('keydown', key, true);
  document.body.append(scrim);
  pal = scrim;
  draw();
  input.focus();
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); openPalette(); }
});

// ───── 라우터
let cleanup = null, current = null, turn = 0;
const load = { item: () => import('./ui/item.js'), home: () => import('./ui/home.js'), make: () => import('./ui/make.js') };
/** 다른 화면에서 컬렉션으로 왔을 때: 워크벤치에서 돌아왔으면 방금 보던 가구의 카드로, 아니면 구간 머리로 바로 간다. */
function enterCollection(from) {
  const card = [...document.querySelectorAll('#grid a')].find((a) => a.hash === `#${from}`);
  if (card) { card.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); card.focus({ preventScroll: true }); } else document.getElementById('collection')?.scrollIntoView({ behavior: 'instant' });
}
async function route() {
  const hash = (location.hash || '#home').slice(1), from = current;
  const name = hash.startsWith('item-') ? 'item' : hash !== 'collection' && ROUTES.some((r) => r[0] === hash) ? hash : 'home';
  const key = name === 'item' ? hash : name;
  if (key === current) { if (hash === 'collection') document.getElementById('collection')?.scrollIntoView(); else window.scrollTo(0, 0); return; }
  const my = ++turn;
  current = key;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  app.replaceChildren();
  window.scrollTo({ top: 0, behavior: 'instant' });
  const tab = name === 'home' || (name === 'item' && !hash.startsWith('item-my-')) ? 'collection' : name === 'item' ? 'make' : name;
  for (const a of document.querySelectorAll('[data-r]')) { if (a.dataset.r === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  document.title = 'MINIATYR 가구 공방';
  try {
    const page = await (load[name] || (() => import('./ui/pages.js')))();
    if (my !== turn) return;   // 불러오는 사이에 다른 화면으로 떠났다
    cleanup = name === 'item' ? page.itemPage(app, hash.slice(5), ctx) : page[`${name}Page`](app, ctx);   // homePage · makePage · guidePage · labPage · workshopPage
  } catch (e) {
    if (my !== turn) return;
    console.error(e);
    app.replaceChildren(h('div', { class: 'wrap loading' }, h('p', {}, '화면을 불러오지 못했습니다. 새로 고침해 주세요.')));
  }
  app.focus({ preventScroll: true });
  if (hash === 'collection') requestAnimationFrame(() => enterCollection(from));
}
window.addEventListener('hashchange', route);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (a.hash === '#app') { e.preventDefault(); app.focus(); app.scrollIntoView(); }   // 본문으로 건너뛰기: 주소를 바꾸면 라우터가 홈으로 보내 버린다
  else if (a.hash === (location.hash || '#home')) route();                            // 지금 주소와 같은 링크는 hashchange 를 일으키지 않는다
});
applyTheme();
route();
