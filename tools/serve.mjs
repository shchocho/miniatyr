// 의존성 없는 정적 서버. `npm start` → http://localhost:5173
// 창구가 하나 있다: POST /api/furniture (말로 설명한 가구 → 부품 목록 JSON, 아래 furniture()). 기본은 이 PC 화면에서만 받는다.
// 직접 띄운 서버에서는 MINIATYR_ORIGINS=https://그 주소 로 그 화면도 받게 한다. 그때는 앞에 둔 Caddy 가 이 창구를 서버 주인만 쓰게 막는다.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || process.argv[2] || 5173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

/**
 * 이 PC 에 깔린 Claude Code 를 한 번 불러 부품 목록 JSON 을 받는다(이 PC 에 이미 연결된 구독을 쓴다).
 * 도구를 모두 끄고(--tools "") 설정·플러그인도 읽지 않으므로 모델은 글만 돌려준다. 받은 JSON 은 화면 쪽 cleanSpec 이 검사한다.
 * 명령 줄은 상수뿐이고 사용자 글은 표준 입력으로만 들어간다.
 */
const PROMPT = path.join(root, 'tools', 'furniture-prompt.md');
const MODEL = /^[a-z0-9.-]{1,40}$/.test(process.env.MINIATYR_MODEL || '') ? process.env.MINIATYR_MODEL : 'haiku';
// 잘못 적힌 주소는 켤 때 바로 오류로 멈춘다(new URL)
const ORIGINS = (process.env.MINIATYR_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => new URL(s).origin);
let busy = false;
export function furniture(text) {
  return new Promise((resolve, reject) => {
    const cmd = `claude -p --model ${MODEL} --tools "" --strict-mcp-config --disable-slash-commands --no-session-persistence --setting-sources "" --system-prompt-file "${PROMPT}" --output-format json`;
    const child = spawn(cmd, { shell: true, cwd: os.tmpdir(), windowsHide: true });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('시간이 너무 오래 걸려 멈췄습니다.')); }, 180000);
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => { clearTimeout(timer); reject(new Error('Claude Code 를 실행하지 못했습니다.')); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const r = JSON.parse(out);
        if (r.is_error) throw new Error(/log ?in/i.test(String(r.result)) ? 'Claude Code 가 계정에 연결되어 있지 않습니다. 터미널에서 claude 를 한 번 실행해 주세요.' : '모델이 답하지 못했습니다.');
        const body = String(r.result), a = body.indexOf('{'), b = body.lastIndexOf('}');
        resolve(JSON.parse(body.slice(a, b + 1)));
      } catch (e) { reject(e instanceof SyntaxError ? new Error(out ? '모델의 답이 JSON 이 아니었습니다.' : 'Claude Code 가 설치되어 있지 않거나 답이 없습니다.') : e); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(text);
  });
}

function api(req, res, p) {
  const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
  // 다른 사이트가 이 창구를 몰래 부르지 못하게: 주소·출처가 이 서버이고 본문이 JSON 일 때만 받는다
  const origins = [`http://localhost:${p}`, `http://127.0.0.1:${p}`, ...ORIGINS];
  if (req.method !== 'POST' || !origins.some((o) => new URL(o).host === req.headers.host) || !origins.includes(req.headers.origin) || !/^application\/json/.test(req.headers['content-type'] || '')) return send(403, { error: '이 MINIATYR 화면에서만 쓸 수 있습니다.' });
  if (busy) return send(429, { error: '앞선 가구를 아직 만들고 있습니다.' });
  let body = '';
  req.on('data', (d) => { body += d; if (body.length > 60000) req.destroy(); });
  req.on('end', async () => {
    let text = '';
    try { text = String(JSON.parse(body).text || '').trim(); } catch { /* 아래에서 거절 */ }
    if (!text) return send(400, { error: '가구 설명이 비어 있습니다.' });
    if (busy) return send(429, { error: '앞선 가구를 아직 만들고 있습니다.' });   // 본문을 받는 사이에 다른 요청이 먼저 시작했을 때
    busy = true;
    try { send(200, { spec: await furniture(text) }); } catch (e) { send(502, { error: e.message }); } finally { busy = false; }
  });
}

export function start(p = port) {
  const hosts = new Set([`localhost:${p}`, `127.0.0.1:${p}`, ...ORIGINS.map((o) => new URL(o).host)]);
  const server = http.createServer((req, res) => {
    // DNS 리바인딩 막기: 이 PC 주소(*.localhost 포함)와 MINIATYR_ORIGINS 의 주소로 온 요청만 받는다
    const host = req.headers.host || '';
    if (!hosts.has(host) && !host.endsWith(`.localhost:${p}`)) { res.writeHead(403); res.end(); return; }
    if (req.url === '/api/furniture') return api(req, res, p);
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end(); return; }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(root, rel);
    // 저장소 폴더 안만 내준다(D:miniatyr2 처럼 이름이 이어지는 옆 폴더도 막는다)
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    // 숨김 폴더·파일(.git·.claude 등)은 없는 것으로 친다
    if (path.relative(root, file).split(path.sep).some((s) => s.startsWith('.'))) { res.writeHead(404); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(data);
    });
  });
  // 이 PC 에서만 열린다(같은 네트워크의 다른 기기에서는 보이지 않는다)
  return new Promise((resolve) => server.listen(p, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  start().then(() => console.log(`MINIATYR → http://localhost:${port}`));
}
