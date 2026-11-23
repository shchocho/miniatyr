// collection.js — 홈 아래 구간: 100종 컬렉션. 격자 · 크기 비교 · 3D 쇼룸 세 가지로 본다.
import { h, icon, thumb, no3, pips, esc, seg, toggleFullscreen } from './dom.js';
import { CATALOG, CATS, searchText } from '../data/catalog.js';
import { fmt, dimsText } from '../core/scale.js';

const SORTS = [['no', '순번순'], ['name', '이름순'], ['easy', '쉬운 것부터'], ['small', '작은 것부터'], ['big', '큰 것부터']];
const vol = (it) => it.dims[0] * it.dims[1] * it.dims[2];
const SORT_FN = { name: (a, b) => a.name.localeCompare(b.name), easy: (a, b) => a.diff - b.diff || a.no - b.no, small: (a, b) => vol(a) - vol(b), big: (a, b) => vol(b) - vol(a) };

function card(it, N) {
  return h('a', { class: 'card', href: `#item-${it.id}`, 'aria-label': `${it.name} ${it.type}, 난이도 ${it.diff}/5` },
    h('div', { class: 'card__face' },
      h('div', { class: 'card__pic' }, h('img', { src: thumb(it.id), alt: '', loading: 'lazy', decoding: 'async', width: 720, height: 720 }),
        h('span', { class: 'card__no' }, `No.${no3(it.no)}`)),
      h('div', { class: 'card__body' },
        h('h3', { class: 'card__name' }, it.name), h('span', { class: 'card__diff', html: pips(it.diff) }),
        h('p', { class: 'card__type' }, `${it.ko} ${it.type}`),
        h('p', { class: 'card__dims' }, `${dimsText(it.dims, N)} mm · 1:${N}`))));
}

export function collectionSection(ctx, { N }) {
  let disposed = false, manifest = null;
  const f = { cat: 'all', q: '', sort: 'no', view: 'grid' };
  const grid = h('div', { class: 'grid', id: 'grid' });
  const count = h('p', {});
  const cats = seg(CATS.map((c) => [c.id, c.ko]), { label: '분류', value: f.cat, onSelect: (id) => { f.cat = id; draw(); } });
  const q = h('input', { type: 'search', id: 'q', placeholder: '이름으로 찾기 (예: 빌리, KALLAX)', 'aria-label': '가구 이름으로 찾기', oninput: (e) => { f.q = e.target.value.trim().toLowerCase(); draw(); } });
  const sort = h('select', { id: 'sort', 'aria-label': '정렬', onchange: (e) => { f.sort = e.target.value; draw(); } }, SORTS.map(([v, t]) => h('option', { value: v }, t)));
  const viewOpt = (ic, label) => ({ class: 'seg__ic', html: `${icon(ic)}<span>${label}</span>` });
  const views = seg([['grid', null, viewOpt('grid', '격자')], ['lineup', null, viewOpt('bars', '크기 비교')], ['room', null, viewOpt('cube', '3D 쇼룸')]], { label: '보기 방식', value: f.view, onSelect: (v) => { f.view = v; draw(); } });
  const el = h('section', { class: 'sec wrap', id: 'collection' },
    h('div', { class: 'sec__head' }, h('div', {}, h('h2', {}, '컬렉션'), count), views.el),
    h('div', { class: 'filters' }, cats.el, h('label', { class: 'field' }, h('span', { html: icon('search') }), q), h('label', { class: 'field field--sort' }, sort)),
    grid);

  // ───── 3D 쇼룸: 룸 세트 사이를 돌아다니며 고른다. 필터는 방을 다시 짓지 않고 핀으로 표시한다.
  let room = null, roomUI = null, roomMatch = null, roomKey = '';
  function openRoom() {
    const host = h('div', { class: 'room__host' });
    const prog = h('div', { class: 'hud hud--tl', role: 'status' }, h('span', { class: 'mono' }, '방 짓는 중…'));
    const found = h('div', { class: 'hud hud--c', hidden: true });
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const hint = h('div', { class: 'hud hud--bl' }, touch ? '끌어서 이동 · 두 손가락으로 확대·회전 · 가구를 한 번 눌러 고르고, 다시 누르면 열립니다' : '끌어서 이동 · 휠로 확대 · Shift+끌기로 회전 · 가구를 누르면 열립니다 · 방 이름표를 누르면 그 방으로');
    const cardName = h('b', {}), cardType = h('span', {}), cardDims = h('span', { class: 'mono' }), cardGo = h('a', { class: 'btn btn--sm btn--mat', href: '#home' }, '워크벤치 열기');
    const cardEl = h('div', { class: 'room__card', hidden: true }, h('div', {}, cardName, cardType, cardDims), cardGo);
    const tools = h('div', { class: 'viewer__tools viewer__tools--tr' },
      h('button', { type: 'button', class: 'btn btn--sm', onclick: () => room && room.reset() }, '처음 위치'),
      h('button', { type: 'button', class: 'btn btn--sm btn--icon', 'aria-label': '전체 화면', title: '전체 화면', html: icon('expand'), onclick: () => toggleFullscreen(grid) }));
    grid.append(host, prog, found, hint, cardEl, tools);
    roomUI = { found };
    const fail = (msg) => { roomUI = null; grid.replaceChildren(h('p', { class: 'empty' }, msg)); };
    import('../three/showroom.js').then(({ Showroom }) => import('../three/stage.js').then(({ webglSupported }) => {
      if (disposed || f.view !== 'room' || !host.isConnected) return;
      if (!webglSupported()) { fail('이 기기에서는 3D 쇼룸을 쓸 수 없습니다. 격자 보기를 이용해 주세요.'); return; }
      room = new Showroom(host, {
        dark: ctx.isDark(), lowPower: ctx.lowPower, match: roomMatch,
        onOpen: (it) => { location.hash = `#item-${it.id}`; },
        onProgress: (a, b) => { prog.firstChild.textContent = a >= b ? `방 16개 · 가구 ${b}개` : `가구 놓는 중 ${a}/${b}`; },
        onFocus: (it, roomName) => {
          cardEl.hidden = !it; if (!it) return;
          cardName.textContent = it.name; cardType.textContent = `${it.ko} ${it.type} · ${roomName}`;
          cardDims.textContent = `${dimsText(it.dims, N)} mm · 1:${N}`;
          cardGo.setAttribute('href', `#item-${it.id}`);
        },
      });
      room.onFrame = (r) => { const a = r.anchor(); if (a) cardEl.style.transform = `translate(-50%, -100%) translate(${a.x}px, ${a.y}px)`; else if (!cardEl.hidden && r.hover < 0 && r.focus < 0) cardEl.hidden = true; };
    })).catch(() => fail('3D 쇼룸을 불러오지 못했습니다. 격자 보기를 이용해 주세요.'));
  }
  function closeRoom() { if (room) { room.dispose(); room = null; } roomUI = null; roomKey = ''; }

  // 실물 크기 비교: 모든 가구를 같은 축척으로 한 줄에 세운다
  function lineup(list) {
    const ppm = 320 / 2400, row = h('div', { class: 'lineup__row' });
    for (const it of [...list].sort((a, b) => a.dims[2] - b.dims[2])) {
      const m = manifest && manifest[it.id];
      const size = m ? (720 * ppm) / m.k : (it.dims[2] * ppm) / 0.8;
      const drop = m ? (1 - m.base) * size : size * 0.12;
      row.append(h('a', { class: 'lineup__item', href: `#item-${it.id}`, title: `${it.name} ${it.type}` },
        h('img', { src: thumb(it.id), alt: `${it.name} ${it.type}`, loading: 'lazy', style: { width: `${size}px`, height: `${size}px`, marginBottom: `${-drop}px` } }),
        h('span', { html: `${esc(it.name)}<br>${fmt(it.dims[2] / 10, 0)}cm` })));
    }
    return [row, h('div', { class: 'lineup__pad' })];
  }

  function draw() {
    let list = CATALOG.filter((it) => (f.cat === 'all' || it.cat === f.cat) && (!f.q || searchText(it).includes(f.q)));
    if (SORT_FN[f.sort]) list = [...list].sort(SORT_FN[f.sort]);
    count.textContent = `${list.length}개 · 순번은 편집 큐레이션이며 판매 순위가 아닙니다`;
    if (f.view === 'room') {
      // 쇼룸은 늘 100개가 제자리에 있고, 필터에 맞는 가구에만 노란 핀을 꽂는다
      roomMatch = list.length === CATALOG.length ? null : new Set(list.map((it) => it.id));
      if (!roomUI) { grid.className = 'room'; grid.replaceChildren(); openRoom(); }
      const key = roomMatch ? [...roomMatch].sort().join(',') : '';
      if (room && key !== roomKey) room.setMatch(roomMatch);
      roomKey = key;
      if (roomUI) { roomUI.found.hidden = !roomMatch; roomUI.found.textContent = roomMatch ? (list.length ? `${list.length}개 찾음 · 노란 핀이 꽂힌 가구입니다` : '조건에 맞는 가구가 없습니다') : ''; }
      return;
    }
    closeRoom();
    grid.className = f.view === 'grid' ? 'grid' : 'lineup';
    grid.replaceChildren();
    if (!list.length) { grid.append(h('p', { class: 'empty' }, '조건에 맞는 가구가 없습니다. 분류를 "전체"로 바꾸거나 다른 이름으로 찾아보세요.')); return; }
    grid.append(...(f.view === 'grid' ? list.map((it) => card(it, N)) : lineup(list)));
  }
  draw();
  fetch('assets/thumbs/manifest.json').then((r) => (r.ok ? r.json() : null)).then((m) => { manifest = m; if (f.view === 'lineup') draw(); }).catch(() => {});

  return {
    el,
    /** 보기 방식을 바꾼다(이야기 끝의 "3D 쇼룸 둘러보기"). */
    setView(v) { f.view = v; views.set(v); draw(); },
    onTheme() { if (room) room.setTheme(ctx.isDark()); },
    dispose() { disposed = true; closeRoom(); },
  };
}
