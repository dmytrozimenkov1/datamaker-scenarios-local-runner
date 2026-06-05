// Optional: fetch the single-file `uv` binary into resources/bin for fast,
// reliable venv + package management. Falls back to bundled pip/venv if absent.
//
//   node scripts/fetch-uv.mjs --target win-x64
import { mkdir, rm, rename, readdir, chmod } from 'node:fs/promises';
import { createWriteStream, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'resources', 'bin');

const ASSET = {
  'win-x64': { name: 'uv-x86_64-pc-windows-msvc.zip', bin: 'uv.exe', zip: true },
  'mac-arm64': { name: 'uv-aarch64-apple-darwin.tar.gz', bin: 'uv', zip: false },
  'mac-x64': { name: 'uv-x86_64-apple-darwin.tar.gz', bin: 'uv', zip: false },
  'linux-x64': { name: 'uv-x86_64-unknown-linux-gnu.tar.gz', bin: 'uv', zip: false },
  'linux-arm64': { name: 'uv-aarch64-unknown-linux-gnu.tar.gz', bin: 'uv', zip: false },
};

function hostTarget() {
  const a = process.arch === 'arm64' ? 'arm64' : 'x64';
  const p = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
  return `${p}-${a}`;
}
function arg(name, fb) { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : fb; }

const target = arg('target', hostTarget());
const spec = ASSET[target];
if (!spec) { console.error(`Unknown --target ${target}`); process.exit(1); }

function run(cmd, args) {
  return new Promise((res, rej) => {
    const c = spawn(cmd, args, { stdio: 'inherit' });
    c.on('error', rej); c.on('close', (code) => (code === 0 ? res() : rej(new Error(`${cmd} ${code}`))));
  });
}
async function download(url, dest) {
  const r = await fetch(url, { headers: { 'User-Agent': 'datamaker-local-runner' } });
  if (!r.ok) throw new Error(`download ${r.status}`);
  const file = createWriteStream(dest);
  const reader = r.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; file.write(Buffer.from(value)); }
  await new Promise((res) => file.end(res));
}

async function main() {
  const url = `https://github.com/astral-sh/uv/releases/latest/download/${spec.name}`;
  const tmp = path.join(os.tmpdir(), spec.name);
  console.log(`↓ ${url}`);
  await download(url, tmp);
  await mkdir(OUT, { recursive: true });
  const work = path.join(os.tmpdir(), `uv-x-${Date.now()}`);
  await mkdir(work, { recursive: true });
  if (spec.zip) await run('tar', ['-xf', tmp, '-C', work]); // bsdtar reads zip on Windows
  else await run('tar', ['-xzf', tmp, '-C', work]);

  // Locate the binary (archives may nest it in a folder).
  const found = await find(work, spec.bin);
  if (!found) throw new Error(`uv binary not found in archive`);
  const dest = path.join(OUT, spec.bin);
  await rename(found, dest);
  if (!spec.zip) await chmod(dest, 0o755);
  await rm(tmp, { force: true });
  await rm(work, { recursive: true, force: true });
  console.log(existsSync(dest) ? `✓ uv ready at ${dest}` : `⚠ uv missing at ${dest}`);
}
async function find(dir, name) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = await find(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}
main().catch((e) => { console.error('fetch-uv failed:', e.message); process.exit(1); });
