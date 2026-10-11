import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
export function appShell(): Plugin {
  return {
    name: 'automix-app-shell',
    apply: 'build',
    async closeBundle() {
      const assets = await readdir('dist/assets');
      const shell = [
        '/',
        '/index.html',
        '/manifest.webmanifest',
        '/icon.svg',
        '/icon-192.png',
        '/icon-512.png',
        ...assets.map((name) => `/assets/${name}`),
      ];
      const hash = createHash('sha256');
      for (const path of shell.filter((p) => p !== '/')) hash.update(await readFile(`dist${path}`));
      const version = hash.digest('hex').slice(0, 16);
      await writeFile(
        'dist/sw.js',
        `const CACHE='automix-shell-${version}';const SHELL=${JSON.stringify(shell)};const ALLOWED=new Set(SHELL);\nself.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL))));\nself.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('automix-shell-')&&key!==CACHE).map(key=>caches.delete(key)))),self.clients.claim()])));\nself.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||!ALLOWED.has(url.pathname))return;event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(url.pathname))||fetch(event.request)));});\n`,
      );
    },
  };
}
