import { defineConfig } from 'vite';
import { readFileSync, readdirSync } from 'node:fs';

// Keep the earlier asset library available to the editor without shipping
// unused characters, music, and vehicle packs in the production game.
export default defineConfig({
  publicDir: 'src/public',
  build: { copyPublicDir: false },
  plugins: [{
    name: 'skyhook-media',
    apply: 'build',
    generateBundle() {
      const sounds = readdirSync('src/public/sound')
        .filter(name => /^(kai-.+|two-taps)\.mp3$/.test(name));
      const materials=readdirSync('src/public/materials').filter(name=>/\.(?:hdr|jpg)$/.test(name));
      for (const fileName of ['mark.svg', ...materials.map(name=>'materials/'+name), ...sounds.map(name => 'sound/' + name)]) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync('src/public/' + fileName) });
      }
    },
  }],
  server: { port: 5173, open: false },
});
