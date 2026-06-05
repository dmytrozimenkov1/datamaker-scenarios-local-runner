import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron/simple';

// Renderer is a normal browser app: it talks to the main process only through
// the typed `window.api` bridge exposed by the preload script. No Node APIs
// are used in renderer code, so contextIsolation can stay on with sandboxing.
export default defineConfig(({ command }) => {
  const isServe = command === 'serve';
  return {
    plugins: [
      react(),
      electron({
        main: {
          entry: 'electron/main.ts',
          vite: {
            build: {
              outDir: 'dist-electron',
              rollupOptions: {
                // node-pty is a native addon; never bundle it. electron and
                // node builtins are externalized by the plugin automatically.
                external: ['node-pty'],
              },
            },
          },
        },
        preload: {
          input: 'preload/preload.ts',
          vite: {
            build: {
              outDir: 'dist-electron',
            },
          },
        },
        // Renderer stays pure-browser; no polyfills needed.
        renderer: isServe ? {} : undefined,
      }),
    ],
    build: {
      outDir: 'dist',
    },
    server: {
      port: 5173,
    },
  };
});
