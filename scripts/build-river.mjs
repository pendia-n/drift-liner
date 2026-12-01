import { build } from 'esbuild';
await build({
  entryPoints: ['src/river.ts'],
  bundle: true,
  minify: true,
  target: 'es2022',
  format: 'esm',
  outfile: 'public/river.js',
});
