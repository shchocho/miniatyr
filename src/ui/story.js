// story.js — 홈 첫 구간: 스크롤에 맞춰 같은 가구 모델이 실물 → 분해도 → 삼면도 → 평면 → 미니어처로 바뀌는 3D 연출.
// 도면은 따로 그린 그림이 아니라 같은 모델의 다른 투영이라는 것을 보여 준다.
import { h, icon, store, thumb, seg } from './dom.js';
import { getItem, CATALOG } from '../data/catalog.js';
import { buildModel } from '../core/kit.js';
import { cutList } from '../core/cutlist.js';
import { SEASONS } from '../data/seasons.js';
import { clamp, lerp, ease } from '../core/math.js';

// 부품 수: 100선은 빌더로 지어야 셀 수 있어 미리 센 값(1,824), 오리지널은 부품 목록에서 센다(mx·mz 는 복제본)
const PARTS = 1824 + CATALOG.filter((it) => it.spec).reduce((n, it) => n + it.spec.parts.reduce((a, p) => a + (p.mx ? 2 : 1) * (p.mz ? 2 : 1), 0), 0);

// 간판 가구: 편집 순번 1~6(책장·선반·암체어·테이블·수납·소파 한 점씩)
export const FEATURED = ['billy', 'kallax', 'poang', 'lack-side', 'malm-dresser', 'klippan'];
// 장면별 연출값: 도면선 비율(split), 분해(explode), 카메라 방위·고도, 가구가 서는 쪽(side: 문구의 반대편, +1 오른쪽)
// 방 배경(첫 장)과 커팅 매트(끝 장), 치수선(삼면도·평면)은 진행률 구간으로 켜고 끈다(apply).
const KEYS = [
  { split: 0, explode: 0, theta: 35, phi: 68, side: 1 },     // 실물: 방에 놓인 가구
  { split: 0, explode: 1, theta: 48, phi: 66, side: -1 },    // 분해도: 부품과 기호
  { split: 1, explode: 0, theta: 0, phi: 88, side: 1 },      // 삼면도: 정면 + 치수선
  { split: 1, explode: 0, theta: 0, phi: 4, side: -1 },      // 평면: 위에서 본 모습
  { split: 0, explode: 0, theta: -32, phi: 70, side: 1 },    // 완성: 커팅 매트 위 실제 크기
];
const CHAPTERS = [
  { n: '01', k: '분해도', t: '부품으로 나누면 구조가 보입니다', d: '가구를 부품 단위로 풀고 A, B, C 기호를 붙입니다. 같은 기호가 부품표와 재단표, 조립 순서에 그대로 쓰입니다.' },
  { n: '02', k: '삼면도', t: '정면에서 보면 치수가 읽힙니다', d: '같은 3D 모델을 정면·평면·측면으로 비춰 삼면도를 그립니다. 치수선의 숫자는 모델에서 직접 잰 값이고, 도면 시트에서는 고른 축척의 mm로 바뀝니다.' },
  { n: '03', k: '재단', t: '위에서 보면 자를 판이 정해집니다', d: '재단표가 필요한 판재·각재·철사를 두께별로 묶어 줍니다. 1:1 템플릿을 인쇄해 재료에 붙이고 선을 따라 자르면 됩니다.' },
  { n: '04', k: '완성', t: '손바닥 위에 올립니다', d: '완성 모습은 커팅 매트와 15cm 자, 500원 동전 옆에서 실제 크기로 확인합니다. STL로 내보내 3D 프린트할 수도 있습니다.' },
];
const wide = () => window.innerWidth > 1040;

/**
 * @param ctx 앱 문맥(lowPower, isDark)
 * @param o.N 축척 · o.toCollection(e) 컬렉션으로 내려간다
 */
export function storySection(ctx, { N, toCollection }) {
  let stage = null, model = null, feat = FEATURED[0], disposed = false, raf = 0;
  // 끝 장의 실물/도면 보기는 이 화면에서만 바꾼다(모듈의 KEYS 를 고치면 다음 방문에도 남는다)
  const keys = KEYS.map((k) => ({ ...k }));

  const host = h('div', { class: 'shot__host' });
  const poster = h('img', { class: 'shot__poster', src: thumb(feat), alt: '' });
  const frame = h('div', { class: 'shot__frame' }, host, poster);
  const chips = seg(FEATURED.map((id) => [id, getItem(id).name.split(' ')[0]]), { label: '보여 줄 가구', value: feat, onSelect: (id) => setFeat(id) });
  // 계절 테마: 창밖 풍경과 방에 드는 빛, 쿠션·커튼 색이 함께 바뀐다(워크벤치의 룸 배경도 같은 계절을 쓴다)
  const seasons = seg(Object.entries(SEASONS).map(([id, s]) => [id, s.name, { title: `창밖 풍경: ${s.view}` }]), { label: '계절 테마', value: store.get('season'), onSelect: (id) => { store.set('season', id); if (stage) stage.setSeason(id); } });
  const openFeat = h('a', { class: 'btn btn--sm', href: `#item-${feat}` }, '이 가구 만들기');
  const stageCol = h('div', { class: 'story__stage' }, frame);
  // 고르기 막대는 장면과 같은 자리에 고정하되 문구보다 위 층에 둔다(장면 층 안에 두면 지나가는 문구 카드에 가려 누를 수 없다)
  const stageUI = h('div', { class: 'story__ui' }, h('div', { class: 'shot__cap' }, seasons.el, chips.el, openFeat));

  const hero = h('article', { class: 'chapter chapter--hero', dataset: { ch: '0' } }, h('div', { class: 'copy' },
    h('h1', { html: '백 개가 넘는 가구를<br><em>손바닥 위에.</em>' }),
    h('p', { class: 'hero__lead' }, `도면을 뽑고, 재료를 자르고, 순서대로 붙이면 미니어처가 됩니다. 책장부터 소파까지 ${CATALOG.length}가지 가구의 삼면도·재단표·조립 순서·3D 모델을 한곳에 담았습니다.`),
    h('div', { class: 'hero__cta' },
      h('a', { class: 'btn btn--lg btn--mat', href: '#collection', onclick: (e) => toCollection(e) }, '컬렉션 보기'),
      h('a', { class: 'btn btn--lg', href: '#guide' }, '처음이라면: 만드는 법')),
    h('dl', { class: 'hero__facts' },
      h('div', {}, h('dt', {}, String(CATALOG.length)), h('dd', {}, '가구')),
      h('div', {}, h('dt', {}, String(CATALOG.reduce((n, it) => n + 1 + it.variants.length, 0))), h('dd', {}, '크기·구성 변형')),
      h('div', {}, h('dt', {}, PARTS.toLocaleString('ko-KR')), h('dd', {}, '부품')),
      h('div', {}, h('dt', {}, '1:6–1:48'), h('dd', {}, '다섯 가지 축척'))),
    h('p', { class: 'scrollcue' }, h('span', { html: icon('down') }), '스크롤하면 같은 가구가 도면으로 바뀝니다')));
  // 끝 장: 같은 모습을 실물과 도면으로 바꿔 본다
  const viewSeg = seg([['real', '실물'], ['draw', '도면']], { label: '보기 방식', value: 'real', onSelect: (v) => { keys[4].split = v === 'draw' ? 1 : 0; apply(true); } });
  const chapEls = [hero, ...CHAPTERS.map((c, i) => h('article', { class: `chapter${i % 2 === 0 ? ' chapter--right' : ''}`, dataset: { ch: String(i + 1) } }, h('div', { class: 'copy' },
    h('p', { class: 'overline' }, `${c.n} — ${c.k}`), h('h2', {}, c.t), h('p', {}, c.d),
    i === 3 ? viewSeg.el : null,
    i === 3 ? h('div', { class: 'hero__cta' }, h('a', { class: 'btn btn--mat', href: '#collection', onclick: (e) => toCollection(e) }, '컬렉션에서 고르기')) : null)))];
  const el = h('section', { class: 'story', 'aria-label': '실물에서 도면, 미니어처까지' }, stageCol, stageUI, h('div', { class: 'story__text wrap' }, chapEls));

  // ───── 3D 스테이지
  function setFeat(id) {
    feat = id;
    openFeat.setAttribute('href', `#item-${id}`);
    poster.src = thumb(id);
    load();
  }
  const on = { scene: null, mini: null, dims: null };      // 지금 장면에 켜져 있는 것(구간이 바뀔 때만 다시 건다)
  function load() {
    const it = getItem(feat);
    model = buildModel(it, { N });
    if (stage) { stage.setModel(model, it.finishes[0]); on.scene = on.mini = on.dims = null; callouts(); apply(true); }
  }
  function callouts() {
    const rows = cutList(model).rows.filter((r) => !r.opt).slice(0, 7);
    stage.setCallouts(rows.map((r) => ({ id: r.parts[0], text: r.label, name: r.name })));
  }
  let prog = 0;
  /** 화면 가운데 선이 지나는 장의 번호 + 그 장 안의 진행률(0~1). */
  function measure() {
    const mid = window.innerHeight * 0.5;
    const cs = chapEls.map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; });
    let i = 0;
    while (i < cs.length - 2 && mid > cs[i + 1]) i++;
    return i + clamp((mid - cs[i]) / Math.max(1, cs[i + 1] - cs[i]));
  }
  function apply(force) {
    // 이야기가 끝나 장면이 위로 밀려나기 시작하면 고르기 막대를 거둔다(반쯤 잘린 장면 위에 막대만 남지 않게)
    stageUI.classList.toggle('is-out', el.getBoundingClientRect().bottom < window.innerHeight + 40);
    const p = measure();
    if (!force && Math.abs(p - prog) < 0.002) return;
    prog = p;
    const i = Math.min(keys.length - 2, Math.floor(p)), t = ease(Math.min(1, p - i)), a = keys[i], b = keys[i + 1];
    if (!stage) return;
    // 방은 첫 장에 서 있다가, 분해가 시작되면 벽과 소품이 바닥 아래로 천천히 내려간다(거꾸로 올리면 다시 선다).
    // 벽이 다 내려간 뒤 부품이 흩어지는 동안 바닥을 스튜디오로 바꾸고, 커팅 매트는 도면선이 화면을 다 덮은 구간에서 놓는다.
    const mini = p > 3.02, scene = !mini && p < 0.5 ? 'room' : 'studio', dims = p > 1.55 && p < 3.45;
    if (mini !== on.mini) { stage.setMini(mini, N); on.mini = mini; }
    if (scene !== on.scene) { stage.setScene(scene); on.scene = scene; }
    stage.setRoomSink(ease(clamp((p - 0.04) / 0.4)));
    if (dims !== on.dims) { stage.setDims(dims); on.dims = dims; }
    stage.setSplit(lerp(a.split, b.split, t));
    stage.setExplode(lerp(a.explode, b.explode, t), false);
    stage.goal.theta = (lerp(a.theta, b.theta, t) * Math.PI) / 180;
    stage.goal.phi = (lerp(a.phi, b.phi, t) * Math.PI) / 180;
    // 가구는 문구의 반대편에 선다. 좁은 화면에서는 문구가 아래에 있으니 위로 올린다.
    stage.viewShift = wide() ? [0.19 * lerp(a.side, b.side, t), 0] : [0, -0.2];
    stage.fitScale = wide() ? 1.3 : 2;      // 좁은 화면은 문구 위에 남는 높이에 가구가 다 들어오게 물러선다
    stage.fit(false, true);
  }
  const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => apply(false)); };
  const onResize = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => apply(true)); };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  load();

  const lineTheme = () => (ctx.isDark() ? 'canvasDark' : 'canvas');
  import('../three/stage.js').then(({ Stage, webglSupported }) => {
    if (disposed || !webglSupported()) return;
    stage = new Stage(host, { maxDpr: ctx.lowPower ? 1.25 : 2, samples: ctx.lowPower ? 40 : 72, daylight: true, season: store.get('season') });
    stage.canvas.setAttribute('aria-label', '가구 3D 미리보기. 페이지를 스크롤하면 실물, 분해도, 삼면도, 평면, 완성된 미니어처 순서로 바뀝니다.');
    stage.setTheme({ dark: ctx.isDark() });
    stage.setLineTheme(lineTheme());
    stage.N = N;
    stage.setModel(model, getItem(feat).finishes[0]);
    callouts();
    apply(true);
    requestAnimationFrame(() => { poster.style.opacity = '0'; });
  }).catch((e) => console.error(e));   // 3D 를 못 띄우면 썸네일(poster)이 그대로 남는다

  return {
    el,
    onTheme() { if (stage) { stage.setTheme({ dark: ctx.isDark() }); stage.setLineTheme(lineTheme()); } },
    dispose() {
      disposed = true;
      window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
      if (stage) stage.dispose();
    },
  };
}
