// Rebuild native modules (node-pty) against Electron's ABI.
//
// We call @electron/rebuild's PROGRAMMATIC API instead of the `electron-rebuild`
// CLI: the CLI's yargs wrapper crashes under Node >= 24/26 with
// "require is not defined in ES module scope". The API path avoids yargs.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const { rebuild } = await import('@electron/rebuild');
  const electronVersion = require('electron/package.json').version;

  console.log(`Rebuilding node-pty for Electron ${electronVersion} (${process.arch})…`);
  const rebuilder = rebuild({
    buildPath: root,
    electronVersion,
    arch: process.arch,
    onlyModules: ['node-pty'],
    force: true,
  });

  rebuilder.on?.('module-found', (name) => console.log(`  • ${name}`));
  await rebuilder;
  console.log(`✓ node-pty rebuilt for Electron ${electronVersion}`);
}

main().catch((e) => {
  console.error('rebuild failed:', e?.message || e);
  console.error(
    'If this mentions build tools, run `xcode-select --install` (macOS) and retry.'
  );
  process.exit(1);
});
