// 가구 창구(/api/furniture)의 출처 검사: 이 PC 화면과 MINIATYR_ORIGINS 에 적은 서버 화면만 통과한다.
// 통과하면 빈 설명이라 400, 막히면 403 이다. Claude 는 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.MINIATYR_ORIGINS = 'https://miniatyr.example.test';
const { start } = await import('../tools/serve.mjs');
const PORT = 5199;

const post = (host, origin) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, path: '/api/furniture', method: 'POST',
    headers: { host, origin, 'content-type': 'application/json' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  req.on('error', reject);
  req.end('{"text":""}');
});

const get = (host, path) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, path, headers: { host } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  req.on('error', reject);
  req.end();
});

test('정적 파일: 깨진 주소에 멈추지 않고, 숨김 폴더와 낯선 Host(DNS 리바인딩)는 막는다', async () => {
  const server = await start(PORT);
  const me = `localhost:${PORT}`;
  try {
    assert.equal(await get(me, '/index.html'), 200);
    assert.equal(await get(`miniatyr.localhost:${PORT}`, '/index.html'), 200);
    assert.equal(await get('miniatyr.example.test', '/index.html'), 200);
    assert.equal(await get(me, '/%E0%A4%A'), 400);
    assert.equal(await get(me, '//'), 400);
    assert.equal(await get(me, '/index.html'), 200);   // 위 두 요청 뒤에도 서버가 살아 있다
    assert.equal(await get(me, '/.git/HEAD'), 404);
    assert.equal(await get(me, '/%5C.git%5CHEAD'), 404);
    assert.equal(await get('evil.test', '/index.html'), 403);
    assert.equal(await get(`evil.test:${PORT}`, '/index.html'), 403);
  } finally {
    server.close();
  }
});

test('창구는 이 PC 와 MINIATYR_ORIGINS 의 화면에서만 받는다', async () => {
  const server = await start(PORT);
  try {
    assert.equal(await post(`localhost:${PORT}`, `http://localhost:${PORT}`), 400);
    assert.equal(await post('miniatyr.example.test', 'https://miniatyr.example.test'), 400);
    assert.equal(await post('miniatyr.example.test', 'https://evil.test'), 403);
    assert.equal(await post('evil.test', 'https://miniatyr.example.test'), 403);
    assert.equal(await post(`localhost:${PORT}`, 'https://evil.test'), 403);
  } finally {
    server.close();
  }
});
