import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

mkdirSync('dist', { recursive: true });

// Webview assets are copied into dist/ because node_modules is not shipped in the .vsix.
copyFileSync('node_modules/mermaid/dist/mermaid.min.js', 'dist/mermaid.min.js');

/** Prefix every selector in a highlight.js theme with a scope class. */
function scopeCss(css, scope) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/([^{}]+)\{/g, (_, selectors) => {
      const scoped = selectors
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => `${scope} ${s}`)
        .join(', ');
      return `${scoped} {`;
    });
}

writeFileSync(
  'dist/hljs-themes.css',
  [
    scopeCss(readFileSync('node_modules/highlight.js/styles/github.css', 'utf8'), '.theme-light'),
    scopeCss(readFileSync('node_modules/highlight.js/styles/github-dark.css', 'utf8'), '.theme-dark'),
  ].join('\n'),
);

const ctx = await esbuild.context({
  entryPoints: ['src/extension.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node16',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  minify: production,
  sourcemap: !production,
  logLevel: 'info',
});

// Separate bundle of the renderer used by the tests (no vscode dependency).
await esbuild.build({
  entryPoints: ['src/render.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node16',
  outfile: 'dist/render.js',
  logLevel: 'warning',
});

if (watch) {
  await ctx.watch();
} else {
  await ctx.rebuild();
  await ctx.dispose();
}
