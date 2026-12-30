// Private DOMINION releases. This file also runs from a copied build, without npm or Vite.
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RELEASE_ROOT = 'DOMINION Private Builds';
export const ENTRY = '/?patrol=1';
const HOST = '127.0.0.1';
const HERE = dirname(fileURLToPath(import.meta.url));
const RELEASE_NAME = /^Patrol-\d{8}T\d{9}Z-[a-f0-9]{12}$/;
const TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
  '.hdr': 'image/vnd.radiance', '.webp': 'image/webp', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
}));

export function parseArgs(args) {
  const options = { port: 5199, latest: false, open: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--latest') options.latest = true;
    else if (args[i] === '--open') options.open = true;
    else if (args[i] === '--port') {
      const value = args[++i];
      if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65535) {
        throw new Error('--port requires a number from 1 to 65535.');
      }
      options.port = Number(value);
    } else {
      throw new Error('Usage: node serve-patrol.mjs [--latest] [--port 5199] [--open]');
    }
  }
  return options;
}

export function releaseDirectory(manifest) {
  if (manifest?.schema !== 1 || manifest.private !== true || manifest.entry !== ENTRY ||
      typeof manifest.directory !== 'string' || !RELEASE_NAME.test(manifest.directory)) {
    throw new Error('Invalid private Patrol release manifest.');
  }
  return manifest.directory;
}

async function requireDirectory(folder) {
  const info = await lstat(folder);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`Unsafe release folder: ${folder}`);
}

async function locateRelease(latest) {
  let folder = HERE;
  let expected;
  if (latest) {
    const builds = resolve(HERE, '..', '..', RELEASE_ROOT);
    const pointer = join(builds, 'latest.json');
    try {
      await requireDirectory(builds);
      expected = releaseDirectory(JSON.parse(await readFile(pointer, 'utf8')));
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw new Error('No Patrol release found. Build one from the project with node scripts/create-patrol-release.mjs.');
      }
      throw error;
    }
    folder = join(builds, expected);
  }
  await requireDirectory(folder);
  const marker = join(folder, 'release.json');
  const manifest = JSON.parse(await readFile(marker, 'utf8').catch(error => {
    if (error.code === 'ENOENT') {
      throw new Error(`Missing ${marker}. From the project use node scripts/serve-patrol.mjs --latest.`);
    }
    throw error;
  }));
  const directory = releaseDirectory(manifest);
  if (expected && expected !== directory) throw new Error('Latest pointer and installed release disagree.');
  const site = join(folder, 'site');
  await requireDirectory(site);
  if (!(await lstat(join(site, 'index.html'))).isFile()) throw new Error('Patrol index.html is missing.');
  return { root: await realpath(site), directory };
}

// Inspect the raw origin-form target before URL normalization can hide dot segments.
// Refuse Windows device paths, alternate data streams, encoded separators and double escapes.
export function requestPath(target) {
  if (typeof target !== 'string' || !target.startsWith('/')) return null;
  const raw = target.split('?', 1)[0];
  if (raw === '/') return 'index.html';
  if (/%(?:2f|5c)/i.test(raw)) return null;
  let decoded;
  try { decoded = decodeURIComponent(raw.slice(1)); } catch { return null; }
  const parts = decoded.split('/');
  if (parts.some(part => !part || part.startsWith('.') || /[. ]$/.test(part) ||
    /[\\:%?#*<>"|\x00-\x1f\x7f]/.test(part) ||
    /^(?:con|prn|aux|nul|(?:com|lpt)[1-9\u00b9\u00b2\u00b3])(?:\.|$)/i.test(part))) return null;
  return decoded;
}

export function isInside(root, file) {
  const path = relative(root, file);
  return path !== '' && path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

async function lookupFile(root, name) {
  const candidate = resolve(root, name);
  if (!isInside(root, candidate)) return null;
  try {
    const file = await realpath(candidate);
    if (!isInside(root, file)) return null; // Junctions and symlinks cannot escape the site.
    const info = await stat(file);
    if (!info.isFile()) return null;
    return { size: info.size, stream: range => createReadStream(file, range) };
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'ENAMETOOLONG', 'EINVAL', 'ELOOP'].includes(error.code)) return null;
    throw error;
  }
}

// Ignore malformed and multipart ranges. An unsatisfiable single range needs a 416.
export function byteRange(header, size) {
  const match = typeof header === 'string' && /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return undefined;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start >= size || end < start) return null;
  return { start, end };
}

export function createHandler({ root, directory, port }, lookup = lookupFile) {
  const hosts = new Set([HOST, 'localhost'].map(host => port === 80 ? host : `${host}:${port}`));
  return async (req, res) => {
    const { method, headers } = req;
    const base = {
      'X-Dominion-Release': directory, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    };
    function finish(status, extra) {
      res.writeHead(status, { ...base, ...extra });
      res.end();
    }
    try {
      if (!hosts.has(headers.host) || (headers.origin && headers.origin !== 'http://' + headers.host)) {
        return finish(403);
      }
      if (method !== 'GET' && method !== 'HEAD') return finish(405, { Allow: 'GET, HEAD' });
      const name = requestPath(req.url);
      if (!name) return finish(400);
      const type = TYPES.get(extname(name).toLowerCase());
      if (!type) return finish(404);
      const file = await lookup(root, name);
      if (!file) return finish(404);
      const { size } = file;
      const tag = `"${directory}-${size}"`;
      const transport = {
        'Accept-Ranges': 'bytes', ETag: tag, 'Content-Type': type,
        'Cache-Control': name === 'index.html' ? 'no-store' :
          /-[\w-]{8}\.(?:js|css)$/.test(basename(name)) ?
            'private, max-age=31536000, immutable' : 'private, no-cache',
      };
      const tags = headers['if-none-match']?.split(',').map(t => t.trim().replace(/^W\//, ''));
      if (tags?.includes(tag) || tags?.includes('*')) return finish(304, transport);
      const range = method === 'GET' && (!headers['if-range'] || headers['if-range'] === tag)
        ? byteRange(headers.range, size) : undefined;
      if (range === null) return finish(416, { 'Content-Range': `bytes */${size}` });
      if (range) transport['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
      transport['Content-Length'] = range ? range.end - range.start + 1 : size;
      if (method === 'HEAD') return finish(200, transport);
      res.writeHead(range ? 206 : 200, { ...base, ...transport });
      await pipeline(file.stream(range), res);
    } catch (error) {
      if (res.destroyed) return; // Browser cancelled a pending asset request.
      if (res.headersSent) res.destroy();
      else finish(500);
      console.error('Patrol asset error:', error.code || error.message);
    }
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { port } = options;
  const release = await locateRelease(options.latest);
  const url = `http://${HOST}:${port}${ENTRY}`;
  const server = createServer(createHandler({ ...release, port }));
  function openBrowser(){
    if (options.open && process.platform === 'win32') {
      const launcher = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe');
      execFile(launcher, ['url.dll,FileProtocolHandler', url], { windowsHide: true }, error => {
        if (error) console.error(`Browser launch failed. Open ${url} manually.`);
      });
    }
  }
  server.on('error', async error => {
    if (error.code === 'EADDRINUSE' && options.open) {
      try {
        const response = await fetch(url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(2000)});
        if (response.ok && response.headers.get('x-dominion-release') === release.directory) {
          console.log('Existing DOMINION session ' + url);
          openBrowser();
          return;
        }
      } catch {}
    }
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Close your previous Patrol launcher or specify another --port.`
      : `Patrol server failed: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, HOST, () => {
    console.log(`DOMINION / ${release.directory} / PRIVATE LOCAL PLAY ONLY\n${url}`);
    console.log('Keep this window open while playing. Press Ctrl+C to stop.');
    openBrowser();
  });
}

if (import.meta.main ?? (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)) {
  main().catch(error => {
    console.error(`Patrol could not start: ${error.message}`);
    process.exitCode = 1;
  });
}
