// 점검용: 화면을 실제로 눌러 보는 스모크 테스트(Playwright 필요). node tools/smoke.mjs [width] [height]
// 각 화면을 열고 주요 버튼을 눌러 눌림 상태·링크·패널 내용이 바뀌는지, 콘솔 오류가 없는지 본다.
import { createRequire } from 'node:module';
import { start } from './serve.mjs';
import { CATALOG } from '../src/data/catalog.js';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [W = '1280', H = '800'] = process.argv.slice(2);
const PORT = 5231 + (Number(W) % 100), server = await start(PORT), base = `http://localhost:${PORT}/index.html`;   // 폭마다 다른 포트라 한꺼번에 돌릴 수 있다
// 윈도우는 그래픽 카드(d3d11)로 그려 1분 안에 끝난다. 다른 곳은 어디서나 되는 소프트웨어 그리기
const b = await chromium.launch({ args: [...(process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: Number(W), height: Number(H) } });
await pg.addInitScript(() => { Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }); });
const errors = [], results = [];
pg.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
const check = (name, ok, extra = '') => { results.push([ok, name]); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`); };
const pressed = (sel) => pg.locator(sel).evaluateAll((els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.textContent.trim() || e.dataset.v));
// 3D 가 소프트웨어로 그려지는 환경에서는 마우스 클릭이 화면 안정을 기다리다 멈출 수 있어, 요소의 click() 을 직접 부른다
const tap = (sel) => pg.locator(sel).first().evaluate((e) => e.click());
const go = async (hash, wait = 1500) => { await pg.goto(`${base}${hash}`, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(wait); };

// ───── 홈: 이야기
await go('#home', 2500);
await tap('.shot__cap [aria-label="보여 줄 가구"] button:nth-child(2)');
check('홈: 간판 가구 고르기', (await pressed('.shot__cap [aria-label="보여 줄 가구"] button')).join() === 'KALLAX' && (await pg.getAttribute('.shot__cap a.btn', 'href')) === '#item-kallax');
await tap('.shot__cap [aria-label="계절 테마"] button:nth-child(3)');
check('홈: 계절 테마', (await pressed('.shot__cap [aria-label="계절 테마"] button')).length === 1 && await pg.evaluate(() => JSON.parse(localStorage.getItem('miniatyr.v1')).season === 'autumn'));
await pg.evaluate(() => document.querySelector('[data-ch="4"]').scrollIntoView());
await pg.waitForTimeout(800);
const endSeg = '[data-ch="4"] [aria-label="보기 방식"] button';
await tap(`${endSeg}:nth-child(2)`);
check('홈: 끝 장 실물/도면', (await pressed(endSeg)).join() === '도면');
check('홈: 끝 장 버튼은 하나(컬렉션으로)', (await pg.locator('[data-ch="4"] .hero__cta a').evaluateAll((a) => a.map((x) => x.getAttribute('href')).join())) === '#collection');
// ───── 홈: 컬렉션
await pg.evaluate(() => document.getElementById('collection').scrollIntoView());
await tap('#collection [aria-label="분류"] button:nth-child(2)');
const nCards = await pg.locator('#grid .card').evaluateAll((c) => c.length);
check('컬렉션: 분류 거르기', nCards > 0 && nCards < 100, `${nCards}개`);
await pg.fill('#q', 'billy');
check('컬렉션: 이름 찾기', (await pg.locator('#grid .card').evaluateAll((c) => c.length)) >= 1);
await pg.fill('#q', '');
await tap('#collection [aria-label="분류"] button:nth-child(1)');
await pg.selectOption('#sort', 'big');
check('컬렉션: 정렬(큰 것부터)', (await pg.locator('#grid .card .card__name').first().evaluate((e) => e.textContent)) !== 'BILLY');
await tap('#collection .sec__head [aria-label="보기 방식"] button:nth-child(2)');
await pg.waitForTimeout(600);
check('컬렉션: 크기 비교 보기', (await pg.locator('#grid .lineup__item').evaluateAll((c) => c.length)) === CATALOG.length);
await tap('#collection .sec__head [aria-label="보기 방식"] button:nth-child(1)');
check('컬렉션: 격자로 돌아오기', (await pg.locator('#grid .card').evaluateAll((c) => c.length)) === CATALOG.length);
await pg.waitForSelector('.story__ui.is-out', { state: 'attached', timeout: 8000 }).catch(() => {});
check('홈: 이야기가 끝나면 고르기 막대를 거둔다', await pg.locator('.story__ui').first().evaluate((e) => e.classList.contains('is-out')));
await tap('#collection .sec__head [aria-label="보기 방식"] button:nth-child(3)');
await pg.waitForTimeout(1500);
check('컬렉션: 3D 쇼룸 보기', (await pg.getAttribute('#grid', 'class')) === 'room');
await tap('#collection .sec__head [aria-label="보기 방식"] button:nth-child(1)');

// ───── 워크벤치
await go('#item-kallax', 3000);
check('워크벤치: 제목', (await pg.textContent('.title h1')) === 'KALLAX');
await tap('.ctl [aria-label="축척"] button:nth-child(4)');
await pg.waitForTimeout(500);
check('워크벤치: 축척 1:24', (await pressed('.ctl [aria-label="축척"] button')).join() === '1:24' && (await pg.textContent('.ctl__mini b')).includes('×'));
await tap('.ctl [aria-label="축척"] button:nth-child(2)');
const nFin = await pg.locator('.swatches button').evaluateAll((x) => x.length);
if (nFin > 1) { await tap('.swatches button:nth-child(2)'); check('워크벤치: 마감 고르기', (await pg.locator('.swatches button').evaluateAll((x) => x.findIndex((e) => e.getAttribute('aria-pressed') === 'true'))) === 1); await tap('.swatches button:nth-child(1)'); }
for (const [k, want] of [['draw', '.thumbs button'], ['cut', 'tbody tr'], ['asm', '.steps .step'], ['out', '.exports .export'], ['over', '.spec']]) {
  await tap(`#tab-${k}`); await pg.waitForTimeout(700);
  check(`워크벤치: ${k} 탭`, (await pg.getAttribute(`#tab-${k}`, 'aria-selected')) === 'true' && (await pg.locator(`#tabpanel ${want}`).evaluateAll((x) => x.length)) > 0);
}
await tap('#tabpanel .tabpanel__next button'); await pg.waitForTimeout(700);
check('워크벤치: 다음 단계 버튼(개요 → 도면)', (await pg.getAttribute('#tab-draw', 'aria-selected')) === 'true');
await tap('#tab-out'); await pg.waitForTimeout(700);
check('워크벤치: 마지막 탭은 다른 가구 고르기', (await pg.getAttribute('#tabpanel .tabpanel__next a', 'href')) === '#collection');
await tap('#tab-draw'); await pg.waitForTimeout(800);
const tf0 = await pg.locator('.sheetview__paper').first().evaluate((e) => e.style.transform);
await pg.focus('.sheetview'); await pg.keyboard.press('Shift+Equal'); await pg.waitForTimeout(100);
const tf1 = await pg.locator('.sheetview__paper').first().evaluate((e) => e.style.transform);
check('워크벤치: 도면 키보드 확대', tf0 !== tf1, `${tf0} → ${tf1}`);
await tap('#tabpanel [aria-label="도면 스타일"] button:nth-child(2)'); await pg.waitForTimeout(600);
check('워크벤치: 도면 스타일', (await pressed('#tabpanel [aria-label="도면 스타일"] button')).length === 1);
await tap('#tabpanel [aria-label="도면 스타일"] button:nth-child(1)');
await tap('#tab-cut'); await pg.waitForTimeout(500);
await tap('#tabpanel tbody tr:nth-child(2)');
check('워크벤치: 재단표 줄 고르기', (await pg.locator('#tabpanel tbody tr.is-on').evaluateAll((x) => x.length)) === 1);
await tap('#tab-asm'); await pg.waitForTimeout(500);
await tap('#tabpanel .step:nth-child(1) .step__ck'); await pg.waitForTimeout(300);
check('워크벤치: 조립 단계 체크', (await pg.locator('#tabpanel .step.is-done').evaluateAll((x) => x.length)) === 1);
await tap('#tabpanel .step:nth-child(1) .step__ck');
await tap('#tab-out'); await pg.waitForTimeout(800);
await tap('#tabpanel [aria-label="층 높이"] button:nth-child(2)'); await pg.waitForTimeout(600);
check('워크벤치: 층 높이 바꾸기', (await pressed('#tabpanel [aria-label="층 높이"] button')).length === 1 && await pg.evaluate(() => JSON.parse(localStorage.getItem('miniatyr.v1')).printLayer === 'fast'));
await tap('#tabpanel [aria-label="층 높이"] button:nth-child(1)'); await pg.waitForTimeout(400);
await tap('.viewer__tools--tl button:nth-child(2)'); await pg.waitForTimeout(300);
check('워크벤치: 미니어처 모드', (await pressed('.viewer__tools--tl button')).join() === '미니어처');

// ───── 나머지 화면
await go('#guide');
await pg.waitForSelector('.doc__body section', { timeout: 10000 }).catch(() => {});
const nSec = await pg.locator('.doc__body section').evaluateAll((x) => x.length);
check('만드는 법', nSec >= 8, `${nSec}절`);
await go('#lab');
await pg.selectOption('#lab-item', 'kallax'); await pg.waitForTimeout(400);
check('스케일 랩: 가구 고르면 링크도 바뀜', (await pg.getAttribute('.lab__side a.btn--mat', 'href')) === '#item-kallax');
await tap('.lab__ctl [aria-label="축척"] button:nth-child(1)'); await pg.waitForTimeout(300);
check('스케일 랩: 축척', (await pressed('.lab__ctl [aria-label="축척"] button')).join() === '1:6' && (await pg.locator('.lab__board .lab__card').evaluateAll((x) => x.length)) === 1);
await tap('.lab__ctl [aria-label="축척"] button:nth-child(2)');
await go('#workshop');
check('내 공방', (await pg.locator('.projects > *').evaluateAll((x) => x.length)) >= 1);
await go('#home', 800); await go('#item-billy', 800); await go('#home', 1500);
await pg.waitForSelector(endSeg, { state: 'attached', timeout: 30000 }).catch(() => {});
const endNow = (await pressed(endSeg)).join();
check('홈 재방문: 끝 장 보기가 처음 상태(실물)로', endNow === '실물', endNow || '끝 장을 찾지 못함');

// ───── 돌아오기 · 키보드 · 백업
await go('#collection', 1200);
await pg.fill('#q', 'kallax');
await tap('#grid .card[href="#item-kallax"]'); await pg.waitForTimeout(1500);
await pg.goBack(); await pg.waitForTimeout(1200);
check('돌아오기: 찾던 말과 카드가 그대로', (await pg.inputValue('#q')) === 'kallax' && (await pg.evaluate(() => document.activeElement?.hash)) === '#item-kallax');
await pg.fill('#q', '없는가구'); await pg.waitForTimeout(200);
await tap('#grid .empty button');
check('컬렉션: 빈 결과에서 조건 지우기', (await pg.inputValue('#q')) === '' && (await pg.locator('#grid .card').evaluateAll((c) => c.length)) === CATALOG.length);
await go('#item-poang', 1500);
await tap('.skip'); await pg.waitForTimeout(500);
check('건너뛰기 링크: 화면은 그대로, 초점은 본문', (await pg.textContent('.title h1')) === 'POÄNG' && (await pg.evaluate(() => document.activeElement?.id)) === 'app');
await tap('#tab-asm'); await pg.waitForTimeout(400);
await pg.focus('#tabpanel .step:nth-child(1) .step__ck'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(400);
check('조립 체크 뒤에도 초점이 남는다', await pg.evaluate(() => document.activeElement?.classList.contains('step__ck')));
check('조립: 단계 수가 한 줄', await pg.locator('.player p').evaluate((e) => e.getClientRects()[0].height < 40));
check('아이콘 단추: 아이콘이 찌그러지지 않는다', (await pg.locator('.btn--icon svg').evaluateAll((x) => x.map((e) => Math.round(e.getBoundingClientRect().width)).filter((w) => w && w < 15))).length === 0);
await pg.evaluate(() => { for (const id of ['guide', 'lab', 'workshop']) location.hash = `#${id}`; }); await pg.waitForTimeout(1500);
check('빠르게 옮겨 다녀도 화면은 하나', (await pg.locator('#app > *').evaluateAll((x) => x.length)) === 1 && (await pg.textContent('#app h1')).includes('만들고'));
const doneNow = () => pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('miniatyr.v1')).items || {}).sort().join());
const had = await doneNow();
await pg.setInputFiles('input[type=file]', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ items: { billy: { done: [1] } } })) }); await pg.waitForTimeout(500);
const loaded = await doneNow();
await tap('.note--act button'); await pg.waitForTimeout(400);
check('내 공방: 백업 불러오기와 되돌리기', loaded === 'billy' && (await doneNow()) === had && had.includes('poang'), `${had} → ${loaded} → ${await doneNow()}`);

// ───── 3D: 바쁠 때는 프레임 시각이 직전 시각보다 이르다. 그런 프레임 하나에 카메라가 목표에서 멀어지면 첫 화면이 엉뚱한 곳을 비춘다
await pg.goto(`http://localhost:${PORT}/tools/stage-test.html`); await pg.waitForFunction(() => window.ready);
const cam = await pg.evaluate(() => { const s = window.stage; s.cam.phi = 1; s.goal.phi = 1.1; s._last = performance.now(); s._tick(s._last - 300); return s.cam.phi; });
check('3D: 이른 프레임에도 카메라가 튀지 않는다', cam >= 1 && cam <= 1.1, cam.toFixed(2));

console.log(errors.length ? `콘솔 오류 ${errors.length}개:\n  ${[...new Set(errors)].join('\n  ')}` : '콘솔 오류 없음');
const fails = results.filter(([ok]) => !ok).length;
console.log(`${results.length - fails}/${results.length} 통과`);
await b.close(); server.close();
process.exit(fails || errors.length ? 1 : 0);
