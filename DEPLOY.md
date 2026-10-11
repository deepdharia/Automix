# Run and deploy Automix Player

The build is static. No server, database service, account, API key or environment secret is required. Vercel deployment itself has **not** been performed or verified.

## Local workflow

Use Node 22.12+; the cloud run used Node 24.19.0 and npm 11.9.0.

```sh
npm ci
npm run dev
```

Build and serve the production output to exercise the service worker:

```sh
npm run build
npm run preview
```

`dist/` includes the HTML, assets, analysis/stretch workers, WASM, manifest, icons and generated `sw.js`. The Vite development server deliberately does not register the production service worker. Do not open `index.html` from a `file:` URL: ES modules, worker loading and service-worker security need an HTTP origin.

## Verification

Install Chromium and set `CHROMIUM_PATH` if it is not `/usr/bin/chromium`.

```sh
npm test
npm run test:e2e
npm run test:production
FFMPEG_PATH=/path/to/ffmpeg npm run test:formats
```

The last command needs the listed audio encoders; FFmpeg is only a test tool. Tests generate original synthetic audio and remove their temporary files. The checked-in verification report contains real outputs and exact coverage; desktop viewport emulation is not an Android or iOS test.

## Vercel

1. Import `deepdharia/Automix` from GitHub. Select the branch containing the app as Vercel's production branch, or merge that branch into `main` before deploying `main`.
2. Import it, select the repository root as the project root, and use the Vite preset.
3. Install with `npm ci`, build with `npm run build`, and publish the `dist` output directory. `vercel.json` supplies build/output settings and disables HTTP caching of `sw.js`.
4. Use a supported Node version (22 or 24). No app environment variables are required.
5. After deployment, open the HTTPS origin, add your own unprotected audio, select each mix mode and test transitions. Inspect the browser console for worker/WASM failures.
6. After the shell is cached, disconnect networking and reload. Re-add local files and test playback offline. Inspect the Cache Storage entries: they should contain app-shell files, no music or art blobs. Use the browser's install action if available.

The app currently assumes deployment at the origin root. A subdirectory deployment requires coordinated changes to Vite's base, manifest/scope, registration URL and shell paths; it has not been implemented or tested. Deploy the entire output together. Custom security headers must allow same-origin workers/WASM and the beat detector's Blob worker; test any CSP before making it a production requirement.

The service worker keeps the currently active shell stable while a newer one waits. Close all tabs/app windows and reopen to activate an update. If offline setup fails, reload while online. To clear an old shell, unregister its service worker and clear site data in browser tools (this also removes local analysis). App-shell updates never retain file handles, a queue, AudioContexts or playing processes across reloads.

## Limits of this deployment guide

The local production build, manifest installability check, app-shell cache and offline Smart playback were exercised. Vercel's build environment, CDN headers, custom domains, an actual home-screen install, background playback and physical media controls were not exercised. Follow the checks above on the deployed origin before treating those behaviors as verified.
