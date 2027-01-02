import { defineConfig } from 'vite';
import fs from 'fs';
import { resolve } from 'path';
import twig from 'vite-plugin-twig-drupal';
import sdcPlugin from './.storybook/sdc-plugin.js';

const componentDir = resolve(import.meta.dirname, './components');
const distDir = resolve(import.meta.dirname, './dist');

export default defineConfig(() => ({
  plugins: [
    twig({
      namespaces: {
        civictheme: componentDir,
      },
    }),
    sdcPlugin({ path: componentDir }),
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
