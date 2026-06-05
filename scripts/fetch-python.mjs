// Build-time fetch of a self-contained python-build-standalone runtime.
//
//   node scripts/fetch-python.mjs                 # for the host platform
//   node scripts/fetch-python.mjs --target win-x64
//   node scripts/fetch-python.mjs --target mac-arm64
//
// Downloads the `install_only` archive (which has working venv/pip — unlike the
// python.org Windows "embeddable" zip) and unpacks it into resources/python.
import { mkdir, rm, readdir, rename } from 'node:fs/promises';
import { existsSync, createWriteStream } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'resources', 'python');

// python-build-standalone "triple" per our supported targets.
const TRIPLES = {
  'win-x64': 'x86_64-pc-windows-msvc',
  'mac-arm64': 'aarch64-apple-darwin',
  'mac-x64': 'x86_64-apple-darwin',
  'linux-x64': 'x86_64-unknown-linux-gnu',
  'linux-arm64': 'aarch64-unknown-linux-gnu',
};

function hostTarget() {
  const a = process.arch === 'arm64' ? 'arm64' : 'x64';
  const p = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
  return `${p}-${a}`;
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const target = arg('target', hostTarget());
const triple = TRIPLES[target];
if (!triple) {
  console.error(`Unknown --target "${target}". Options: ${Object.keys(TRIPLES).join(', ')}`);
  process.exit(1);
}

// We resolve the runtime URL from uv's authoritative python-build-standalone
// manifest on raw.githubusercontent.com. Why not the GitHub releases API?
//   - api.github.com responses are huge (hundreds of assets/release) and get
//     truncated on some corporate networks -> JSON parse errors.
//   - raw.githubusercontent.com behaves like a normal file download and is
//     reliable on the same networks.
// The manifest gives an exact, versioned download URL per platform.
const UV_METADATA =
  'https://raw.githubusercontent.com/astral-sh/uv/main/crates/uv-python/download-metadata.json';

// Map our target -> the manifest's (os, arch family, libc) selectors.
const META_SELECTOR = {
  'win-x64': { os: 'windows', arch: 'x86_64', libc: 'none' },
  'mac-arm64': { os: 'darwin', arch: 'aarch64', libc: 'none' },
  'mac-x64': { os: 'darwin', arch: 'x86_64', libc: 'none' },
  'linux-x64': { os: 'linux', arch: 'x86_64', libc: 'gnu' },
  'linux-arm64': { os: 'linux', arch: 'aarch64', libc: 'gnu' },
};

async function resolveFromManifest() {
  const want = META_SELECTOR[target];
  const minor = Number(arg('py', '3.12').split('.')[1]); // datamaker-py needs >=3.11
  const res = await fetch(UV_METADATA, { headers: { 'User-Agent': 'datamaker-local-runner' } });
  if (!res.ok) throw new Error(`manifest fetch ${res.status}`);
  const meta = await res.json();

  const matches = Object.values(meta).filter(
    (e) =>
      e.name === 'cpython' &&
      e.major === 3 &&
      e.minor === minor &&
      !e.prerelease &&
      (e.variant == null) &&
      e.os === want.os &&
      e.arch?.family === want.arch &&
      e.libc === want.libc &&
      typeof e.url === 'string'
  );
  if (matches.length === 0) {
    throw new Error(`No CPython 3.${minor} build for ${target} in uv manifest`);
  }
  // Newest patch / build wins.
  matches.sort(
    (a, b) => b.patch - a.patch || String(b.build).localeCompare(String(a.build))
  );
  const best = matches[0];
  console.log(`• selected cpython-3.${best.minor}.${best.patch} (build ${best.build}) for ${target}`);
  return best.url;
}

// Deterministic pinned fallbacks (older plain-install_only builds known to
// exist) in case the manifest can't be fetched/parsed. Downloads come straight
// from the releases CDN, which is reliable even where the API is not.
function pinnedUrls() {
  const base = 'https://github.com/astral-sh/python-build-standalone/releases/download';
  const pins = [
    ['20241016', '3.12.7'],
    ['20240814', '3.12.5'],
  ];
  return pins.map(([tag, ver]) => `${base}/${tag}/cpython-${ver}+${tag}-${triple}-install_only.tar.gz`);
}

async function candidateUrls() {
  const urls = [];
  try {
    urls.push(await resolveFromManifest());
  } catch (e) {
    console.warn(`manifest resolve failed (${e.message}); will try pinned fallbacks.`);
  }
  urls.push(...pinnedUrls());
  return urls;
}

async function download(url, dest) {
  console.log(`↓ ${url}`);
  const res = await fetch(url, { headers: { 'User-Agent': 'datamaker-local-runner' } });
  if (!res.ok) throw new Error(`download ${res.status}`);
  await new Promise((resolve, reject) => {
    const file = createWriteStream(dest);
    res.body.pipe?.(file) ?? streamWeb(res, file);
    file.on('finish', resolve);
    file.on('error', reject);
  });
}

// Node 18+ web stream -> file fallback.
async function streamWeb(res, file) {
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    file.write(Buffer.from(value));
  }
  file.end();
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { stdio: 'inherit', ...opts });
    c.on('error', reject);
    c.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exit ${code}`))));
  });
}

async function main() {
  const urls = await candidateUrls();
  const tmp = path.join(os.tmpdir(), `pbs-${Date.now()}.tar.gz`);

  let used = null;
  for (const url of urls) {
    try {
      await download(url, tmp);
      used = url;
      break;
    } catch (e) {
      console.warn(`  ✗ ${e.message}`);
    }
  }
  if (!used) {
    throw new Error('Could not download a runtime from the manifest or any pinned URL.');
  }

  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  // `tar` is available on macOS, Linux, and modern Windows (bsdtar).
  await run('tar', ['-xzf', tmp, '-C', OUT]);

  // Archives unpack to a top-level "python/" dir; flatten it into OUT.
  const entries = await readdir(OUT);
  if (entries.length === 1 && entries[0] === 'python') {
    const inner = path.join(OUT, 'python');
    for (const e of await readdir(inner)) {
      await rename(path.join(inner, e), path.join(OUT, e));
    }
    await rm(inner, { recursive: true, force: true });
  }
  await rm(tmp, { force: true });

  const probe = target.startsWith('win')
    ? path.join(OUT, 'python.exe')
    : path.join(OUT, 'bin', 'python3');
  console.log(existsSync(probe) ? `✓ Python ready at ${probe}` : `⚠ Expected interpreter not found at ${probe}`);
}

main().catch((e) => {
  console.error('fetch-python failed:', e.message);
  process.exit(1);
});
