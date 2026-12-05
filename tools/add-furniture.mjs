// 100선 다음 번호로 가구를 하나 등록한다. 새 가구 화면과 같은 길: 이 PC 의 Claude Code(serve.mjs 의 furniture) → 검사 → 걸리면 한 번 고치기.
// node tools/add-furniture.mjs <분류> "<가구 설명>"     분류: shelf storage sofa chair table desk bed kids light
// 모델 바꾸기: MINIATYR_MODEL=sonnet node tools/add-furniture.mjs …   (기본 haiku)
// 결과는 src/data/originals.js 에 덧붙는다(id 가 같으면 그 자리를 바꾼다). 그다음 썸네일: npm run thumbs -- 48 <id>
import fs from 'node:fs';
import { furniture } from './serve.mjs';
import { generate } from '../src/builders/custom.js';
import { CATS, CATALOG } from '../src/data/catalog.js';

const FILE = new URL('../src/data/originals.js', import.meta.url);
const [cat, ...words] = process.argv.slice(2), desc = words.join(' ').trim();
if (cat === 'all' || !CATS.some((c) => c.id === cat) || !desc) {
  console.error(`사용법: node tools/add-furniture.mjs <분류> "<가구 설명>"\n분류: ${CATS.filter((c) => c.id !== 'all').map((c) => c.id).join(' ')}`);
  process.exit(1);
}

const t0 = Date.now();
const { spec, model, issues } = await generate(desc, furniture, (p) => console.log(`${p}…`));
// 짜는 동안(1~3분) 파일을 손으로 고쳤을 수 있어 쓰기 직전에 다시 읽는다
const { ORIGINALS } = await import(`${FILE.href}?t=${t0}`);
const i = ORIGINALS.findIndex((o) => o.spec.id === spec.id), entry = { cat, desc, spec };
if (i < 0) ORIGINALS.push(entry); else ORIGINALS[i] = entry;

// 한 부품·한 단계가 한 줄이 되게 적는다(고칠 때 찾기 쉽고 diff 가 짧다)
const line = (k, v) => `      ${k}: ${Array.isArray(v) && typeof v[0] === 'object' && !Array.isArray(v[0]) ? `[\n${v.map((x) => `        ${JSON.stringify(x)},`).join('\n')}\n      ]` : JSON.stringify(v)},`;
const body = ORIGINALS.map((o) => `  { cat: ${JSON.stringify(o.cat)}, desc: ${JSON.stringify(o.desc)},\n    spec: {\n${Object.entries(o.spec).map(([k, v]) => line(k, v)).join('\n')}\n    } },`).join('\n');
const src = fs.readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n');
fs.writeFileSync(FILE, `${src.slice(0, src.indexOf('export const ORIGINALS'))}export const ORIGINALS = [\n${body}\n];\n`);

console.log(`${i < 0 ? '등록' : '바꿈'}: No.${CATALOG.filter((it) => !it.spec).length + (i < 0 ? ORIGINALS.length : i + 1)} ${spec.id} "${spec.name}" · ${model.dims.map(Math.round).join('×')}mm · 부품 ${model.parts.length}개 · ${Math.round((Date.now() - t0) / 1000)}초`);
if (issues.length) console.log(`검사에 걸린 곳(npm test 가 막는다 — 설명을 고쳐 다시 돌리거나 originals.js 를 손으로 고친다):\n${issues.map((s) => `- ${s}`).join('\n')}`);
