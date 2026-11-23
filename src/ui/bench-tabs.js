// bench-tabs.js — 워크벤치 오른쪽 탭 다섯 개: 개요 · 도면 · 재단 · 조립 · 내보내기.
// 탭 함수는 B(워크벤치 상태)를 받아 탭 패널에 넣을 요소 목록을 돌려준다.
import { h, icon, toast, store, saveFile, svgToCanvas, canvasBlob, pips, esc, inArtifact, seg, note } from './dom.js';
import { SCALES, fmt, scaleDifficulty } from '../core/scale.js';
import { linearPlan, shoppingList, cutList } from '../core/cutlist.js';
import { buildSheets, SHEET_STYLES } from '../core/sheets.js';
import { materialOf } from '../data/materials.js';
import * as EX from '../core/export.js';
import { printModel, printReport } from '../core/printprep.js';
import { PRINTERS, LAYER_MODES, printProfile } from '../data/printers.js';

export const TABS = [['over', '개요'], ['draw', '도면'], ['cut', '재단'], ['asm', '조립'], ['out', '내보내기']];
const A4_300DPI = [3508, 2480];      // A4 가로 300dpi(px): PDF·PNG 래스터 크기

/** 내려받는 파일 이름의 앞부분: billy-1x12 */
const fileBase = (B) => `${B.item.id}-1x${B.S.N}`;

/** 내려받기 줄 하나: 제목 · 버튼 · 설명. 저장 중에는 버튼을 잠근다. */
function exp(title, desc, label, fn) {
  const b = h('button', { type: 'button', class: 'btn btn--sm', html: `${icon('down')} ${label}`, onclick: async () => { b.disabled = true; try { await fn(); } catch (e) { toast(e.message || '저장하지 못했습니다. 다시 시도해 주세요.'); } b.disabled = false; } });
  return h('div', { class: 'export' }, h('b', {}, title), b, h('p', {}, desc));
}

// ───── 개요
function tabOver(B) {
  const { item, S, list, model } = B;
  const shop = shoppingList(list, model), dif = scaleDifficulty(item.diff, S.N), mins = Math.round((20 + list.count * 3.5 * (0.7 + dif * 0.25)) / 10) * 10;
  const sc = SCALES.find((s) => s.n === S.N);
  return [
    h('p', {}, item.blurb),
    h('dl', { class: 'spec' },
      h('dt', {}, '이 축척의 난이도'), h('dd', { html: `${pips(dif)} <span class="mono">${dif}/5</span>` }),
      h('dt', {}, '예상 제작 시간'), h('dd', {}, `약 ${mins >= 60 ? `${Math.floor(mins / 60)}시간 ${mins % 60 ? `${mins % 60}분` : ''}` : `${mins}분`}`),
      h('dt', {}, '부품'), h('dd', {}, `${list.rows.length}종 ${list.count}개 · ${model.steps.length}단계`),
      h('dt', {}, '축척'), h('dd', {}, sc ? `${sc.label} ${sc.name}` : `1:${S.N}`)),
    sc ? note(esc(sc.note)) : null,
    h('h3', {}, '필요한 재료'),
    h('ul', { class: 'checks' }, shop.items.map((x) => h('li', {}, x.name, h('span', {}, x.amount)))),
    h('h3', {}, '도구'),
    h('ul', { class: 'checks' }, shop.tools.map((x) => h('li', {}, x))),
    h('div', { class: 'hero__cta' },
      h('button', { type: 'button', class: 'btn btn--mat', onclick: () => B.setTab('draw') }, '도면 보기'),
      h('button', { type: 'button', class: 'btn', onclick: () => B.setTab('asm') }, '조립 순서 보기')),
  ];
}

// ───── 도면
export function ensureSheets(B) {
  if (!B.sheets) B.sheets = buildSheets(B.model, { style: B.S.sheetStyle, list: B.list, finish: B.item.finishes[B.S.fin].name });
  B.S.sheet = Math.min(B.S.sheet, B.sheets.length - 1);
  return B.sheets;
}
function tabDraw(B) {
  const { S } = B, sheets = ensureSheets(B);
  requestAnimationFrame(() => B.view.sheet.show(ensureSheets(B)[S.sheet].svg));
  const cur = () => sheets[S.sheet], base = fileBase(B), bg = () => SHEET_STYLES[S.sheetStyle].bg;
  const strip = h('div', { class: 'thumbs', role: 'group', 'aria-label': '시트 목록' }, sheets.map((sh, i) => h('button', { type: 'button', 'aria-pressed': String(i === S.sheet), onclick: () => { S.sheet = i; B.renderTab(); } }, h('small', {}, sh.code), h('span', {}, sh.title))));
  const styleSeg = seg(Object.entries(SHEET_STYLES).map(([k, v]) => [k, v.name]), { label: '도면 스타일', value: S.sheetStyle, onSelect: (k) => { S.sheetStyle = k; store.set('sheetStyle', k); B.sheets = null; B.renderTab(); } });
  return [
    h('p', {}, `${sheets.length}장의 시트가 준비됐습니다. 왼쪽 도면은 끌어서 옮기고 휠·두 손가락으로 확대합니다.`),
    strip,
    h('div', { class: 'ctl__row' }, h('span', {}, '도면 스타일'), styleSeg.el),
    cur().template ? note('재단 템플릿은 <b>실제 크기(100%)</b>로 인쇄하세요. 위쪽 50mm 눈금을 자로 재어 배율을 확인한 뒤 재료에 붙이고 선을 따라 자릅니다.') : null,
    h('div', { class: 'exports' },
      exp('전체 도면 PDF', `A4 가로 ${sheets.length}쪽, 300dpi. 그대로 인쇄하면 템플릿이 실제 크기로 나옵니다.`, 'PDF 저장', async () => {
        toast('PDF를 만드는 중입니다…', 4000);
        const [w, hgt] = A4_300DPI, pages = [];
        for (const sh of sheets) { const c = await svgToCanvas(sh.svg, w, hgt, bg()); const blob = await canvasBlob(c, 'image/jpeg', 0.92); pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), wPx: w, hPx: hgt }); }
        await saveFile(`${base}-drawings.pdf`, new Blob([EX.pdfFromJpegs(pages)], { type: 'application/pdf' }));
      }),
      exp('이 시트 SVG', '벡터 원본. 일러스트·잉크스케이프에서 열 수 있습니다.', 'SVG', () => saveFile(`${base}-${cur().id}.svg`, cur().svg, 'image/svg+xml')),
      exp('이 시트 PNG', '300dpi 이미지.', 'PNG', async () => { const c = await svgToCanvas(cur().svg, ...A4_300DPI, bg()); await saveFile(`${base}-${cur().id}.png`, await canvasBlob(c)); })),
  ];
}

// ───── 재단
/** 재단표에서 부호(label)가 같은 줄을 표시한다. 찾은 줄을 돌려준다. */
export function markRow(B, label) {
  let hit = null;
  for (const tr of B.panel.querySelectorAll('tbody tr')) { const on = tr.dataset.key === label; tr.classList.toggle('is-on', on); if (on) hit = tr; }
  return hit;
}
function pickRow(B, r, scroll) {
  markRow(B, r.label);
  if (B.stage) B.stage.highlight(r.parts[0]);
  if (scroll && window.innerWidth < 1040) B.view.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function tabCut(B) {
  const { item, list } = B, lin = linearPlan(list, 300), base = fileBase(B);
  const body = h('tbody', {}, list.rows.map((r) => h('tr', { dataset: { key: r.label }, tabindex: '0',
    onmouseenter: () => pickRow(B, r, false), onfocus: () => pickRow(B, r, false), onclick: () => pickRow(B, r, true), onkeydown: (e) => { if (e.key === 'Enter') pickRow(B, r, true); } },
    h('td', {}, h('span', { class: 'badge' }, r.label)),
    // 재료는 따로 열을 두지 않고 부품 이름 아래에 둔다: 좁은 옆 칸과 휴대폰에서도 치수 열이 화면 안에 남는다
    h('td', {}, r.name, h('small', {}, `${r.info.ko} · ${r.material}`), r.opt ? h('small', {}, '선택 소품') : null, r.warn ? h('small', { class: 'warn' }, r.warn) : null, r.note ? h('small', {}, r.note) : null),
    h('td', { class: 'num' }, `×${r.qty}`),
    h('td', { class: 'num' }, r.dim, h('small', {}, `실물 ${r.dimReal}`)))));
  return [
    h('p', {}, `부품 ${list.rows.length}종 ${list.count}개. 줄을 누르면 3D에서 해당 부품이 노랗게 표시됩니다. 치수는 길이 × 폭 × 두께, 미니어처 mm입니다.`),
    h('div', { class: 'tablewrap' }, h('table', { class: 't t--pick' }, h('thead', {}, h('tr', {}, ['부호', '부품 · 재료', '수량', '치수 (mm)'].map((x, i) => h('th', { class: i >= 2 ? 'num' : null, scope: 'col' }, x)))), body)),
    lin.length ? h('h3', {}, '각재·환봉·철사 절단 계획 (재료 길이 300mm 기준)') : null,
    lin.length ? h('ul', { class: 'checks' }, lin.map((g) => h('li', {}, `${g.sec} — ${g.pieces.length}토막`, h('span', {}, `합계 ${fmt(g.total, 0)}mm · ${g.count}개 필요`)))) : null,
    note('평면 부품은 <b>도면 → 재단 템플릿</b> 시트에 실제 크기로 배치돼 있습니다. 인쇄해 재료에 붙이면 따로 치수를 옮겨 그릴 필요가 없습니다.'),
    h('div', { class: 'exports' },
      exp('재단표 CSV', '엑셀·스프레드시트용.', 'CSV', () => saveFile(`${base}-cutlist.csv`, EX.toCSV(list, item), 'text/csv')),
      exp('재단 도안 DXF', '레이저 커터·커팅 플로터용. 두께별 레이어로 나뉩니다.', 'DXF', () => saveFile(`${base}-cut.dxf`, EX.toDXF(list), 'application/dxf'))),
  ];
}

// ───── 조립
export function stopPlay(B) { if (B.S.playing) { clearInterval(B.S.playing); B.S.playing = null; } }
function goStep(B, n) {
  const { S } = B;
  S.step = n == null ? null : Math.max(1, Math.min(B.model.steps.length, n));
  if (B.stage) B.stage.setStep(S.step);
  B.renderTab();
  const el = B.panel.querySelector('.step.is-cur');
  if (el && window.innerWidth >= 1040) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function saveDone(B) { store.setItem(B.item.id, { done: [...B.S.done], started: store.item(B.item.id).started || Date.now() }); }
function tabAsm(B) {
  const { S, model, list } = B, steps = model.steps, cur = S.step, doneN = steps.filter((s) => S.done.has(s.n)).length;
  const bPlay = h('button', { type: 'button', class: 'btn btn--sm btn--mat', html: S.playing ? `${icon('pause')} 멈춤` : `${icon('play')} 처음부터 재생`, onclick: () => {
    if (S.playing) { stopPlay(B); B.renderTab(); return; }
    goStep(B, 1);
    S.playing = setInterval(() => { if (S.step >= B.model.steps.length) { stopPlay(B); B.renderTab(); } else goStep(B, S.step + 1); }, 2200);
    B.renderTab();
  } });
  return [
    h('div', { class: 'player' }, h('p', {}, cur ? `${cur} / ${steps.length} 단계` : `${steps.length}단계 · ${doneN}단계 완료`),
      h('button', { type: 'button', class: 'btn btn--sm btn--icon', 'aria-label': '이전 단계', disabled: !cur || cur <= 1, html: icon('prev'), onclick: () => { stopPlay(B); goStep(B, (cur || 1) - 1); } }),
      h('button', { type: 'button', class: 'btn btn--sm btn--icon', 'aria-label': '다음 단계', disabled: cur >= steps.length, html: icon('next'), onclick: () => { stopPlay(B); goStep(B, (cur || 0) + 1); } }),
      bPlay, cur ? h('button', { type: 'button', class: 'btn btn--sm btn--ghost', onclick: () => { stopPlay(B); goStep(B, null); } }, '완성 보기') : null),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(steps.length), 'aria-valuenow': String(doneN), 'aria-label': '완료한 단계' }, h('i', { style: { '--p': `${(doneN / steps.length) * 100}%` } })),
    h('ol', { class: 'steps' }, steps.map((s) => {
      const names = [...new Set(model.parts.filter((p) => p.step === s.n && !p.opt).map((p) => { const r = list.byId.get(p.id); return r ? `${r.label} ${p.name}` : p.name; }))].slice(0, 6).join(' · ');
      const done = S.done.has(s.n);
      return h('li', { class: `step${done ? ' is-done' : ''}${cur === s.n ? ' is-cur' : ''}` },
        h('button', { type: 'button', class: 'step__go', 'aria-current': cur === s.n ? 'step' : null, 'aria-label': `${s.n}단계 ${s.title} 3D로 보기`, onclick: () => { stopPlay(B); goStep(B, s.n); } },
          h('span', { class: 'step__n' }, s.n), h('span', { class: 'step__t' }, s.title)),
        h('button', { type: 'button', class: 'step__ck', 'aria-label': done ? `${s.n}단계 완료 취소` : `${s.n}단계 완료로 표시`, 'aria-pressed': String(done), html: icon('check'),
          onclick: () => { if (done) S.done.delete(s.n); else S.done.add(s.n); saveDone(B); B.renderTab(); if (S.done.size === steps.length) toast('모든 단계를 마쳤습니다. 완성을 축하합니다!'); } }),
        h('span', { class: 'step__d' }, s.desc), names ? h('span', { class: 'step__parts' }, names) : null,
        s.tip ? h('span', { class: 'step__tip' }, s.tip) : null);
    })),
  ];
}

// ───── 내보내기
function tabOut(B) {
  const { item, S, model } = B;
  // 출력용 모델: 고른 프린터의 최소 벽·지름보다 얇은 부품은 안쪽으로 두껍게, 투명판은 뺀다(도면·재단표는 원래 모델 그대로)
  const prof = printProfile(store.get('printer'), store.get('printLayer'));
  const { model: pm, changes, dropped } = printModel(model, prof), rep = printReport(pm, prof);
  const names = (arr) => [...new Set(arr.map((d) => d.name))].map(esc).join(', ');
  const film = dropped.filter((d) => d.reason === 'film'), tiny = dropped.filter((d) => d.reason === 'tiny');
  const pr = EX.printability(cutList(pm), prof.weak), base = fileBase(B), fin = item.finishes[S.fin];
  const setPrint = (k, v) => { store.set(k, v); B.renderTab(); };
  const printerSel = h('select', { 'aria-label': '프린터', onchange: (e) => setPrint('printer', e.target.value) },
    PRINTERS.map((p) => h('option', { value: p.id, selected: p.id === prof.id ? '' : null }, `${p.name} (${p.example})`)));
  const layerSeg = seg(Object.entries(LAYER_MODES).map(([k, v]) => [k, `${v} ${prof.layers[k]}mm`]), { label: '층 높이', value: prof.mode, onSelect: (k) => setPrint('printLayer', k) });
  const both = rep.recommend.includes('assembled'), [W, D, H] = rep.size.map((x) => fmt(x));
  return [
    h('p', {}, `축척 1:${S.N} 크기(mm)로 내보냅니다.${inArtifact() ? ' 이 화면에서는 STL·OBJ·DXF가 zip으로 묶여 저장됩니다.' : ''}`),
    h('h3', {}, '출력 점검'),
    h('div', { class: 'print-pick' }, h('label', { class: 'field' }, printerSel), layerSeg.el),
    h('dl', { class: 'terms' },
      h('dt', {}, '권하는 방식'),
      h('dd', {}, both ? '완성형·부품 키트 둘 다. 덩어리 모양이라 통째로 세워 뽑아도 서포트가 적습니다.' : '부품 키트. 틀·상자 모양이라 통째로 세워 뽑으면 선반·좌판 아래를 서포트가 채웁니다.'),
      h('dt', {}, '두께 보정'),
      h('dd', {}, changes.length ? `${changes.length}개 부품을 안쪽으로 자동으로 두껍게 합니다(벽 ${fmt(pm.print.minWall, 2)}mm · 둥근 부품 지름 ${fmt(prof.minRound, 2)}mm 이상). 바깥 크기와 도면·재단표는 그대로입니다.` : `모든 부품이 벽 ${fmt(prof.weak, 2)}mm 이상이라 그대로 뽑습니다.`),
      dropped.length ? h('dt', {}, '뺀 부품') : null,
      dropped.length ? h('dd', { html: [film.length ? `투명판 ${film.length}개(${names(film)}): 재단 탭의 DXF로 투명 필름이나 아크릴을 따로 자르세요.` : '', tiny.length ? `너무 작아 점에 불과한 ${tiny.length}개(${names(tiny)}).` : ''].filter(Boolean).join(' ') }) : null,
      h('dt', {}, '출력판'),
      h('dd', {}, `완성형 ${W} × ${D} × ${H} mm — ${rep.fitsBed ? '판에 들어갑니다' : `판(${prof.bed.join(' × ')}mm)보다 큽니다`}. 부품 키트 ${rep.plates}판${rep.oversize ? `, 판보다 큰 부품 ${rep.oversize}개` : ''}.`),
      h('dt', {}, '재료'),
      h('dd', {}, `약 ${fmt(rep.grams, rep.grams < 10 ? 1 : 0)}g (${prof.material}, 서포트 제외 · 근사)`)),
    pr.ok ? null : note(`보정 뒤에도 ${pr.minWall}mm보다 얇은 부품 ${pr.thin.length}종: ${pr.thin.slice(0, 5).map((t) => `${esc(t.label)} ${esc(t.name)} ${fmt(t.t, 2)}mm`).join(', ')}. 더 큰 축척을 고르세요.`, { warn: true }),
    h('h3', {}, '3D 모델'),
    h('div', { class: 'exports' },
      exp('완성형 STL', '조립된 모습 한 덩어리. 장식용으로 통째 출력할 때.', 'STL', () => saveFile(`${base}.stl`, EX.toSTL(EX.modelTriangles(pm)), 'model/stl')),
      exp('부품 키트 STL', `부품을 눕혀 출력판(${prof.bed[0]}mm)에 배치. 출력 후 직접 조립합니다.`, 'STL', async () => {
        const plates = EX.kitTriangles(pm, { bed: prof.bed[0] });
        if (plates.length === 1) await saveFile(`${base}-kit.stl`, EX.toSTL(plates[0]), 'model/stl');
        else await saveFile(`${base}-kit.zip`, new Blob([EX.zip(plates.map((p, i) => ({ name: `${base}-kit-${i + 1}.stl`, data: EX.toSTL(p) })))]), 'application/zip');
      }),
      exp('OBJ + MTL', '색 정보 포함. 블렌더 등에서 편집할 때.', 'ZIP', async () => {
        const { obj, mtl } = EX.toOBJ(EX.modelTriangles(model, { includeOpt: true }), (p) => materialOf(p.role, fin));
        await saveFile(`${base}-obj.zip`, new Blob([EX.zip([{ name: 'model.obj', data: obj }, { name: 'model.mtl', data: mtl }])]), 'application/zip');
      })),
    h('h3', {}, '이미지'),
    h('div', { class: 'exports' },
      exp('지금 화면 PNG', '보고 있는 각도와 모드 그대로, 고품질로 다시 그려 저장합니다.', 'PNG', async () => {
        if (!B.stage) throw new Error('이 기기에서는 3D 렌더를 쓸 수 없습니다.');
        await saveFile(`${base}-render.png`, await canvasBlob(B.stage.renderStill({ samples: 96 })));
      })),
    h('p', { class: 'fineprint' }, '도면 PDF·SVG는 도면 탭, 재단표 CSV·DXF는 재단 탭에 있습니다.'),
  ];
}

export const TAB_BODY = { over: tabOver, draw: tabDraw, cut: tabCut, asm: tabAsm, out: tabOut };
