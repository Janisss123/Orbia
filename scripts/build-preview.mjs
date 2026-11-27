// Builds a self-contained preview of ORBIA (local mode, in-memory routing,
// relative asset URLs) for hosting under any sub-path, e.g. a claude.ai page.
// Output: dist-preview/orbia.html (an HTML fragment) + dist-preview/assets/*
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

execSync('npx vite build', {
  stdio: 'inherit',
  env: { ...process.env, VITE_ROUTER: 'memory', VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
});
const html = readFileSync('dist-preview/index.html', 'utf8');
const tags = [...html.matchAll(/<(script|link)\b[^>]*>(<\/script>)?/g)]
  .map((m) => m[0])
  .filter((t) => /assets\//.test(t))
  .map((t) => t.replace(/ crossorigin/g, ''));
const fragment = `<title>ORBIA</title>
<meta name="description" content="ORBIA — a daily pixel-art estimation game. How close can you get?">
<meta name="theme-color" content="#f3ead8">
${tags.join('\n')}
<div id="root"></div>
`;
writeFileSync('dist-preview/orbia.html', fragment);
console.log(fragment);
