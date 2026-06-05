// Rebuild native modules (node-pty) against Electron's ABI after install.
// Non-fatal: if Electron / @electron/rebuild aren't available (e.g. CI or a
// metadata-only install), we skip with a warning instead of breaking install.
// Delegates to scripts/rebuild.mjs, which uses @electron/rebuild's API (the
// electron-rebuild CLI crashes under Node >= 24/26).
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

if (process.env.SKIP_REBUILD) {
  console.log('postinstall: SKIP_REBUILD set, skipping native rebuild.');
  process.exit(0);
}

// Both must be present for a rebuild to be possible.
if (!existsSync(path.join(here, '..', 'node_modules', 'electron')) ||
    !existsSync(path.join(here, '..', 'node_modules', '@electron', 'rebuild'))) {
  console.log('postinstall: electron / @electron/rebuild not present yet, skipping (run `npm run rebuild` later).');
  process.exit(0);
}

const c = spawn(process.execPath, [path.join(here, 'rebuild.mjs')], { stdio: 'inherit' });
c.on('error', (e) => { console.warn('postinstall: rebuild skipped —', e.message); process.exit(0); });
c.on('close', (code) => {
  if (code !== 0) console.warn('postinstall: rebuild did not complete. Run `npm run rebuild` manually.');
  process.exit(0); // never fail the install
});
