// Rebuild native modules (node-pty) against Electron's ABI after install.
// Non-fatal: if Electron or the rebuild tool isn't available (e.g. CI, or a
// metadata-only install), we skip with a warning instead of breaking install.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

if (process.env.SKIP_REBUILD) {
  console.log('postinstall: SKIP_REBUILD set, skipping native rebuild.');
  process.exit(0);
}

const bin = path.join(
  'node_modules', '.bin',
  process.platform === 'win32' ? 'electron-rebuild.cmd' : 'electron-rebuild'
);

if (!existsSync(bin)) {
  console.log('postinstall: electron-rebuild not found yet, skipping (run `npm run rebuild` later).');
  process.exit(0);
}

const c = spawn(bin, ['-f', '-w', 'node-pty'], { stdio: 'inherit', shell: process.platform === 'win32' });
c.on('error', (e) => { console.warn('postinstall: rebuild skipped —', e.message); process.exit(0); });
c.on('close', (code) => {
  if (code !== 0) console.warn(`postinstall: electron-rebuild exited ${code}. Run \`npm run rebuild\` manually.`);
  process.exit(0);
});
