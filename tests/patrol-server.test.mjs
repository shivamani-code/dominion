import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { test } from 'node:test';
import {
  ENTRY, byteRange, createHandler, isInside, parseArgs, releaseDirectory, requestPath,
} from '../scripts/serve-patrol.mjs';

// No sockets or filesystem writes. Real handler and streams, tiny in-memory resources.
const directory = 'Patrol-20261226T113547826Z-c4daa5372fc3';
const host = '127.0.0.1:5199';
const manifest = { schema: 1, directory, private: true, entry: '/?patrol=1' };
const fixtures = new Map([
  ['index.html', '<main>Patrol</main>'], ['assets/city.bin', '0123456789'],
  ['assets/script-Abcd_123.js', 'export {}'], ['assets/empty.bin', ''],
  ['assets/scene.gltf', '{}'], ['assets/model.glb', 'glTF'], ['assets/sky.hdr', 'RGBE'],
  ['assets/decoder.wasm', 'WASM'], ['assets/texture.webp', 'WEBP'], ['favicon.svg', '<svg/>'],
]);

async function request(url, headers = {}, method = 'GET', id = directory) {
  const result = { lookups: 0, streams: 0, body: '' };
  const handler = createHandler({ root: '/fixture', directory: id, port: 5199 }, async (root, name) => {
    result.lookups++;
    if (!fixtures.has(name)) return null;
    const bytes = Buffer.from(fixtures.get(name));
    return {
      size: bytes.length,
      stream(range) {
        result.streams++;
        return Readable.from([range ? bytes.subarray(range.start, range.end + 1) : bytes]);
      },
    };
  });
  const response = new Writable({
    write(chunk, _, done) { result.body += chunk.toString(); done(); },
  });
  response.writeHead = (status, fields) => {
    result.status = status;
    result.headers = fields;
  };
  await handler({ url, method, headers: { host, ...headers } }, response);
  return result;
}

test('headless default, project switch and explicit launcher', () => {
  assert.equal(ENTRY, '/?patrol=1');
  assert.deepEqual(parseArgs([]), { port: 5199, open: false, latest: false });
  assert.deepEqual(parseArgs(['--latest', '--port', '5200', '--open']), { port: 5200, latest: true, open: true });
  for (const bad of [['--port'], ['--port', '0'], ['--port', '65536'], ['--port', '12x'], ['--host', '0.0.0.0'], ['--root', '.']]) {
    assert.throws(() => parseArgs(bad));
  }
});

test('pointer accepts only a private release in the fixed sibling directory', () => {
  assert.equal(releaseDirectory(manifest), directory);
  for (const bad of [{ directory: '../dist' }, { directory: directory + '/site' }, { directory: 'C:\\temp' },
    { private: false }, { schema: 0 }, { entry: 'https://example.org' }]) {
    assert.throws(() => releaseDirectory({ ...manifest, ...bad }));
  }
  assert.throws(() => releaseDirectory(null));
});

test('decoded paths retain valid asset names and ignore query parameters', () => {
  assert.equal(requestPath('/?patrol=1'), 'index.html');
  assert.equal(requestPath('/assets/test%20rock.glb?cache=1'), 'assets/test rock.glb');
  assert.equal(requestPath('/assets/scenes/v6.gltf'), 'assets/scenes/v6.gltf');
});

test('unsafe paths are rejected before any file lookup', async () => {
  for (const path of [
    '', 'http://example.org/file.js', '//host/file.js', '/../secret.js', '/%2e%2e/other.js',
    '/%252e%252e/a.js', '/x/%2E./a.bin', '/a%2fb.js', '/a%5cb.js', '/..\\private.js',
    '/a//b.js', '/bad%00.js', '/a%3Ab.js', '/.env', '/a./b.bin', '/a%20/b.bin',
    '/COM1.txt', '/LPT%C2%B2.txt', '/AUX.txt', '/c:/assets/a.glb', '/index.html::$DATA', '/bad%EF.js',
  ]) {
    const response = await request(path);
    assert.equal(response.status, 400, path);
    assert.equal(response.lookups, 0);
  }
});

test('resolved paths cannot escape by sibling prefix or resolved link', () => {
  const root = resolve('fixture/site');
  assert.ok(isInside(root, resolve(root, 'assets/city.bin')));
  assert.equal(isInside(root, root), false);
  assert.equal(isInside(root, resolve(root, '../site2/file.js')), false);
  assert.equal(isInside(root, resolve(root, '../private/file.js')), false);
});

test('host, origin and method checks precede lookup', async () => {
  for (const headers of [{ host: 'example.org:5199' }, { host: '127.0.0.1:5197' }, { origin: 'https://example.org' }]) {
    const response = await request('/', headers);
    assert.equal(response.status, 403);
    assert.equal(response.lookups, 0);
  }
  const post = await request('/', {}, 'POST');
  assert.equal(post.status, 405);
  assert.equal(post.headers.Allow, 'GET, HEAD');
  assert.equal(post.lookups, 0);
  assert.equal((await request('/', { host: 'localhost:5199', origin: 'http://localhost:5199' })).status, 200);
});

test('direct Patrol navigation serves fresh HTML and no guessed SPA fallback', async () => {
  const response = await request('/?patrol=1');
  assert.equal(response.status, 200);
  assert.equal(response.body, fixtures.get('index.html'));
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.match(response.headers['Content-Type'], /^text\/html/);
  assert.equal(response.headers['Cross-Origin-Resource-Policy'], 'same-origin');
  for (const path of ['/release.json', '/scripts/missing.js', '/assets', '/Start-Patrol.cmd', '/docs/reference.jpg']) {
    assert.equal((await request(path)).status, 404);
  }
});

test('HEAD has GET metadata without starting a stream', async () => {
  const response = await request('/assets/city.bin', { range: 'bytes=0-2' }, 'HEAD');
  assert.equal(response.status, 200);
  assert.equal(response.headers['Content-Length'], 10);
  assert.equal(response.headers['Accept-Ranges'], 'bytes');
  assert.equal(response.headers['Content-Type'], 'application/octet-stream');
  assert.equal(response.body, '');
  assert.equal(response.streams, 0);
});

test('browser model, texture, sky, decoder and icon MIME types are explicit', async () => {
  for (const [path, type] of [
    ['/assets/scene.gltf', 'model/gltf+json'], ['/assets/model.glb', 'model/gltf-binary'],
    ['/assets/sky.hdr', 'image/vnd.radiance'], ['/assets/decoder.wasm', 'application/wasm'],
    ['/assets/texture.webp', 'image/webp'], ['/favicon.svg', 'image/svg+xml'],
  ]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers['Content-Type'], type);
    assert.equal(response.headers['X-Content-Type-Options'], 'nosniff');
  }
});

test('closed, open, clamped and suffix ranges return the correct bytes', async () => {
  for (const [range, body, span] of [['bytes=0-0', '0', '0-0'], ['bytes=2-5', '2345', '2-5'],
    ['bytes=7-', '789', '7-9'], ['bytes=8-22', '89', '8-9'], ['bytes=-3', '789', '7-9'],
    ['bytes=-200', '0123456789', '0-9']]) {
    const response = await request('/assets/city.bin', { range });
    assert.equal(response.status, 206);
    assert.equal(response.headers['Content-Range'], 'bytes ' + span + '/10');
    assert.equal(response.headers['Content-Length'], body.length);
    assert.equal(response.body, body);
  }
});

test('unsatisfiable and empty ranges never open asset streams', async () => {
  for (const range of ['bytes=10-', 'bytes=-0', 'bytes=7-2']) {
    const response = await request('/assets/city.bin', { range });
    assert.equal(response.status, 416);
    assert.equal(response.headers['Content-Range'], 'bytes */10');
    assert.equal(response.streams, 0);
  }
  assert.equal((await request('/assets/empty.bin', { range: 'bytes=0-' })).status, 416);
  assert.equal(byteRange('bytes=-', 10), undefined);
  assert.equal(byteRange('bytes=0-1,3-4', 10), undefined);
  assert.equal((await request('/assets/city.bin', { range: 'items=1-2' })).status, 200);
});

test('only hashed app bundles receive immutable caching', async () => {
  const script = await request('/assets/script-Abcd_123.js');
  assert.match(script.headers['Cache-Control'], /immutable/);
  assert.match(script.headers['Content-Type'], /javascript/);
  assert.equal((await request('/assets/city.bin')).headers['Cache-Control'], 'private, no-cache');
});

test('stable URLs revalidate per release, including partial transfers', async () => {
  const url = '/assets/city.bin';
  const tag = (await request(url)).headers.ETag;
  const unchanged = await request(url, { 'if-none-match': 'W/' + tag });
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.streams, 0);
  const updated = await request(url, { 'if-none-match': tag }, 'GET', directory.replace(/3$/, '4'));
  assert.equal(updated.status, 200);
  assert.notEqual(updated.headers.ETag, tag);
  assert.equal((await request(url, { range: 'bytes=0-2', 'if-range': tag })).body, '012');
  assert.equal((await request(url, { range: 'bytes=0-2', 'if-range': '"old"' })).body, '0123456789');
});
