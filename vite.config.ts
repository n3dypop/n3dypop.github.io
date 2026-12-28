import { defineConfig } from 'vite';
import { renderWorks } from './src/works.ts';

export default defineConfig({
  // Relative URLs, so the build works at a domain root and in a subdirectory.
  base: './',
  server: { port: 5178, strictPort: true },
  preview: { port: 5179, strictPort: true },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 700,
    license: { fileName: 'licenses/packages.txt' },
    rolldownOptions: { input: ['index.html', '404.html'] },
  },
  plugins: [
    {
      // The works are plain HTML in the built page; no script is needed to read them.
      name: 'works',
      transformIndexHtml: { order: 'pre', handler: (html) => html.replace('<!-- works -->', renderWorks()) },
    },
  ],
});
