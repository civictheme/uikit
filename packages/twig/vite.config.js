import { defineConfig } from 'vite';
import fs from 'fs';
import { resolve } from 'path';
import twig from 'vite-plugin-twig-drupal';

const distDir = resolve(import.meta.dirname, './dist');

export default defineConfig(() => ({
  plugins: [
    twig({
      namespaces: {
        'base': resolve(import.meta.dirname, './components/00-base'),
        'atoms': resolve(import.meta.dirname, './components/01-atoms'),
        'molecules': resolve(import.meta.dirname, './components/02-molecules'),
        'organisms': resolve(import.meta.dirname, './components/03-organisms'),
        'templates': resolve(import.meta.dirname, './components/04-templates'),
      },
    }),
    // Vite's dev server ignores ./dist, its default output directory. The
    // build script writes the stylesheets Storybook imports there, so this
    // plugin watches the directory and reports each change to the dev server.
    {
      name: 'watch-dist',
      configureServer: (server) => {
        const timers = new Map();
        const watcher = fs.watch(distDir, (event, filename) => {
          if (!filename) {
            return;
          }
          clearTimeout(timers.get(filename));
          timers.set(filename, setTimeout(() => {
            server.watcher.emit('change', resolve(distDir, filename));
          }, 50));
        });
        server.httpServer?.on('close', () => watcher.close());
      },
    },
  ],
}));
