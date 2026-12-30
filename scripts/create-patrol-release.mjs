import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENTRY, RELEASE_ROOT, releaseDirectory, requestPath } from './serve-patrol.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const builds = resolve(project, '..', RELEASE_ROOT);
const publicRoot = join(project, 'public');

// Public is deliberately opt-in. Conversion reports, working files and reference media
// do not belong in a local game installation. Keep the older map/sky switches usable.
const assets = [
  'CREDITS.txt', 'character/doom.glb', 'enemy/sable-mech.glb', 'enemy/LICENSE.md',
  'pedestrians/walker-female.glb', 'pedestrians/walker-male.glb', 'pedestrians/NOTICE.md',
  'lighting/kloofendal_48d_partly_cloudy_puresky_2k.hdr', 'lighting/qwantani_sunset_puresky_2k.hdr',
  'environment-town10/town10-v6.gltf', 'environment-town10/town10-v5.gltf',
  'environment-town10/town10-v5.bin', 'environment-town10/CREDITS.txt', 'environment-town10/NOTICE.md',
  'environment-bistro/bistro-exterior.glb', 'environment-bistro/CREDITS.txt',
  'environment-bistro/LICENSE.txt', 'environment-bistro/draco/draco_decoder.js',
  'environment-bistro/draco/draco_decoder.wasm', 'environment-bistro/draco/draco_wasm_wrapper.js',
];

async function requireDirectory(path) {
  const info = await lstat(path);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`Expected a real directory: ${path}`);
}

async function fileSize(path) {
  const info = await lstat(path);
  if (!info.isFile() || !info.size) throw new Error(`Expected a nonempty regular file: ${path}`);
  return info.size;
}

async function inventory() {
  const paths = ['favicon.svg', ...assets.map(name => 'assets/' + name)];
  const checked = new Set();
  async function validateParents(dir) {
    if (checked.has(dir)) return;
    if (dir !== publicRoot) await validateParents(dirname(dir));
    await requireDirectory(dir);
    checked.add(dir);
  }
  for (const folder of ['preview-textures', 'textures-v6']) {
    const prefix = 'assets/environment-town10/' + folder;
    const dir = join(publicRoot, prefix);
    await validateParents(dir);
    const textures = (await readdir(dir)).filter(name => name.endsWith('.webp'));
    if (!textures.length) throw new Error(`No Town10 textures in ${dir}`);
    for (const name of textures) paths.push(prefix + '/' + name);
  }
  const files = [];
  for (const name of paths) {
    if (requestPath('/' + name) !== name) throw new Error(`Invalid public asset name: ${name}`);
    const source = join(publicRoot, name);
    await validateParents(dirname(source));
    files.push({ name, source, size: await fileSize(source) });
  }
  return files;
}

async function writeNew(path, data) {
  await writeFile(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}

async function createRelease() {
  if (process.argv.length !== 2) throw new Error('Usage: node scripts/create-patrol-release.mjs');
  console.log('Checking the project with its installed TypeScript compiler...');
  execFileSync(process.execPath, [join(project, 'node_modules/typescript/bin/tsc'), '--noEmit'], {
    cwd: project, stdio: 'inherit', windowsHide: true,
  });
  process.env.NODE_ENV = 'production';
  const { build } = await import('vite');
  const files = await inventory();
  const assetBytes = files.reduce((sum, file) => sum + file.size, 0);
  await mkdir(builds, { recursive: true });
  await requireDirectory(builds);
  const disk = await statfs(builds);
  if (disk.bavail * disk.bsize < assetBytes) throw new Error('Not enough disk space for a separate release.');

  const stamp = new Date().toISOString().replace(/[-:.]/g, '');
  const directory = `Patrol-${stamp}-${randomBytes(6).toString('hex')}`;
  const pointer = { schema: 1, private: true, directory, entry: ENTRY };
  releaseDirectory(pointer);
  const folder = join(builds, directory);
  const site = join(folder, 'site');
  await mkdir(folder); // Exclusive reservation. Even a name collision cannot reuse a release.
  await mkdir(site);

  console.log(`Building private release at ${folder}`);
  await build({
    root: project, base: '/', mode: 'production', configFile: false, envDir: false,
    build: {
      outDir: site, emptyOutDir: false, copyPublicDir: false,
      sourcemap: false, reportCompressedSize: false,
    },
  });
  const html = await readFile(join(site, 'index.html'), 'utf8');
  const entry = requestPath(html.match(/<script\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1]);
  if (!entry?.startsWith('assets/') || !entry.endsWith('.js')) {
    throw new Error('Production HTML does not point to a compiled local script.');
  }
  await fileSize(join(site, entry));

  const directories = new Set(files.map(file => dirname(join(site, file.name))));
  for (const path of directories) await mkdir(path, { recursive: true });
  for (const { name, source, size } of files) {
    const dest = join(site, name);
    await copyFile(source, dest, constants.COPYFILE_EXCL);
    if (await fileSize(dest) !== size) throw new Error(`Incomplete copy: ${name}`);
  }
  await copyFile(join(project, 'scripts/serve-patrol.mjs'), join(folder, 'serve-patrol.mjs'), constants.COPYFILE_EXCL);
  await copyFile(join(project, 'Start-Patrol.cmd'), join(folder, 'Start-Patrol.cmd'), constants.COPYFILE_EXCL);
  await writeNew(join(folder, 'release.json'), {
    ...pointer, completedUTC: new Date().toISOString(), client: entry, assetCount: files.length, assetBytes,
    usage: 'Private local use only. Do not redistribute. See site/assets/CREDITS.txt.',
  });

  // Only the pointer is replaceable. Failed or interrupted copies never become "latest".
  const pending = join(builds, '.' + directory + '.pending');
  await writeNew(pending, pointer);
  await rename(pending, join(builds, 'latest.json'));
  console.log(`Patrol ready for local testing: ${folder}\n${files.length} public files, ${assetBytes} bytes.\nRun node scripts/serve-patrol.mjs --latest`);
}

createRelease().catch(error => {
  console.error('Patrol packaging failed. Previous releases are unchanged.');
  console.error(error.message);
  process.exitCode = 1;
});
