/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // Local mode = no Supabase project configured at build time. The local adapter
  // (and the bundled question pool it needs) is compiled out of backend builds.
  const localMode = !env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY;
  // Embedded preview build (npm run build:preview): relative asset URLs so it
  // can be hosted under any sub-path, and in-memory routing.
  const embedded = env.VITE_ROUTER === 'memory';
  return {
    base: embedded ? './' : '/',
    plugins: [react()],
    define: {
      __LOCAL_MODE__: JSON.stringify(localMode),
    },
    resolve: {
      alias: {
        '@core': fileURLToPath(new URL('./supabase/functions/_shared/core', import.meta.url)),
        '@content': fileURLToPath(new URL('./content', import.meta.url)),
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      outDir: embedded ? 'dist-preview' : 'dist',
      copyPublicDir: !embedded,
      chunkSizeWarningLimit: 1600,
      // keep fonts as files: cacheable, and compatible with a strict font-src CSP
      assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
      rollupOptions: {
        output: {
          manualChunks: {
            phaser: ['phaser'],
            supabase: ['@supabase/supabase-js'],
          },
        },
      },
    },
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
      testTimeout: 30000,
    },
  };
});
