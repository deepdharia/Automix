# Automix Player

A static player for audio files selected from your device. React + Vite + TypeScript: React keeps the queue and accessible controls declarative while the audio engine owns its own timeline.

There is no backend, account, streaming integration, telemetry, or bundled music. File bytes and tags are processed locally; analysis is stored in local IndexedDB. Only app-shell resources are fetched. Network-observation tests confirmed no outbound requests or uploads during the tested import/playback flow. The queue and file handles do **not** survive a reload: add the files again. Cached analysis can survive.

## Run and test

Tested toolchain: Node 24.19.0, npm 11.9.0, Linux x86_64. Use Node 22.12+ (the metadata package requires Node 22). Exact dependency versions and integrity records are in `package-lock.json`.

```sh
npm ci
npm run dev
npm run build
npm test
npm run test:e2e
npm run test:production
```

Playwright configs default to `/usr/bin/chromium`. Set `CHROMIUM_PATH` to another installed Chromium executable. The tests use real Web Audio in a headless browser, without an autoplay-policy bypass. `test:production` rebuilds and tests the actual static output, service worker, offline playback, manifest, and Media Session metadata. The only mocked platform is the **explicitly labeled MediaSession action-routing unit test**; physical hardware controls are not tested.

Codec checks require FFmpeg with `libmp3lame`, AAC, FLAC and `libvorbis` encoders:

```sh
FFMPEG_PATH=/path/to/ffmpeg npm run test:formats
```

The cloud run used FFmpeg 7.0.2 from the `imageio-ffmpeg==0.6.0` wheel, installed outside the checkout. FFmpeg is a test-fixture generator, not shipped with the application. No copyrighted recordings are used. Missing FFmpeg causes an explicit test failure; codec checks are never silently marked as passed.

See [DEPLOY.md](DEPLOY.md) for Vercel and [docs/VERIFICATION.md](docs/VERIFICATION.md) for real output, measurements, and coverage limits.

## Modes and scheduling

- **Off / gapless:** native `AudioBufferSourceNode`s meet exactly at decoded buffer boundaries. Recorded silence is preserved; this is not a guarantee about every encoder's padding.
- **Crossfade:** equal-power AudioParam curves, with the requested length clamped for short tracks and the remaining audio. Leading silence is skipped according to analysis.
- **Smart Automix:** a conservative, estimated steady 4/4 grid. Find a lower-energy outro, start on an estimated bar boundary, and begin the incoming file at its first estimated accented downbeat. Resolve BPM half/double-time interpretations, then match the incoming tempo if both grid confidences are at least 0.75 and the rate is within the selected limit (default ±8%). Otherwise show the crossfade reason.

The incoming tempo holds through the blend and returns to its original tempo over four output seconds in small DSP blocks. Signalsmith performs pitch-preserving stretching; the offline fixture independently measured its 330 Hz component unchanged during tempo matching. Equal-power gain curves, a low-shelf bass swap at 180 Hz, and RMS/peak-based gain matching are scheduled on the audio clock. Loudness matching is basic, not perceptual LUFS normalization; it caps gain at 4× and each track's analyzed peak at 0.65. It is not a mastering limiter or a guarantee against clipping on arbitrary audio.

A worker prepares only a bounded incoming prefix (blend plus ramp/guard). Native sources play that prefix, then join the untouched original remainder with a 40 ms complementary-gain overlap. Audio sources and gain/EQ envelopes use `AudioContext.currentTime`; no JavaScript timer sets a beat or starts a blend. Animation frames update only visuals and position. Source `ended` events advance the queue; decoding the next file still needs the browser event loop.

Seeking, pausing, reordering, removing, or changing mix settings cancels the scheduled incoming deck and retains the outgoing track's position. Resuming creates fresh sources and replans the remainder, possibly falling back when too little audio is left. Skip chooses the next nonfailed track. Shuffle is a one-time shuffle of the other tracks, keeping the current track first. Decode failures have a visible explanation and suggest unprotected WAV / another browser. DRM cannot be distinguished reliably from other decode errors and cannot be decrypted here.

## Analysis, cache, and memory

`web-audio-beat-detector` filters a bounded, mono excerpt in an OfflineAudioContext and estimates BPM in its worker. A separate worker scans the complete decoded PCM for waveform, energy, silence edges, RMS/peak and onset regularity. It checks octave interpretations against onset spacing and fits a grid without accumulating hop-quantisation drift. An amplitude accent is a **downbeat hypothesis**, not a musical metre classifier.

The library produced half-time 60 BPM on the original 120 BPM synthetic impulse fixture and missed some higher-frequency clicks. The worker's measured onset-spacing fallback handled those fixtures. Confidence is conservative; tempo changes, weak accents, syncopation, live drums and odd metres can give a wrong estimate or trigger crossfade. This has not been evaluated against a real-song corpus.

Only the current and next track are decoded. Other queue entries show **Waiting** until they become next. Once an outgoing deck is finished its buffers are released. Analysis data is small and keyed by JSON `[algorithmVersion, name, size, lastModified]`; a new algorithm version invalidates old results. No content hash is computed, so distinct files with identical identifying metadata can collide. When IndexedDB is unavailable, playback continues and warns that analysis cannot be retained. The database may be removed by the browser; it has no built-in cache-clear UI.

Original buffers, a bounded processed prefix, native decoder buffers, worker copies and browser overhead all consume memory. The per-file guards reject encoded files over 256 MiB and decoded PCM over 160 MiB. The decoded guard is checked **after** browser decoding, so it cannot prevent an initial allocation spike or an OS termination. This is not a strict process-memory ceiling. See the 20-track measurement in the verification report; mobile memory behavior is untested.

## UI and platform features

Generated gradients/vinyl artwork are used when no embedded art exists. Embedded art drives a pastel accent and ambient color. The two decks display measured waveforms, estimated beats, blend/entry markers, playheads and audio-clock blend progress. The spectrum comes from an AnalyserNode and is empty when audio is silent. It contains no prerecorded animation or fabricated audio values.

Controls have accessible names, visible focus and 44 px targets. Use Space for play/pause, left/right for ±5 second seeking, N/P for next/previous; focused controls keep their native keyboard behavior. Queue arrows provide keyboard and touch reordering in addition to desktop drag and drop. Reduced motion removes transitions and reduces canvas refresh frequency. Automated axe checks and viewport tests passed, but this is not a complete screen-reader or manual WCAG audit.

The production build generates a versioned service worker allowlist of app-shell paths, including local parser chunks and WASM. It caches no music files or album art. Updates wait until old tabs close; live playback processes do not survive a reload. Installation is through the browser's own controls. HTTPS (or localhost for local tests) is required. Manifest installability and offline reload/playback were checked in a persistent Chromium profile; an actual home-screen installation was not performed.

Media Session supplies title, artist, artwork, playback state, position and play/pause/skip/seek handlers when available. Browser metadata/state were checked. Actual lock-screen/headphone action delivery, background playback and OS suspension/resume were not tested.

## Browser and format matrix

| Target                                       | Actual coverage                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Chromium desktop 154.0.8037.57, Debian Linux | Tested with Playwright, real live/offline Web Audio, development and production builds; PWA check used a persistent profile |
| Google Chrome desktop (branded executable)   | **Untested**; Chromium's protocol calls itself Chrome, which does not establish a branded Chrome test                       |
| Chrome on Android                            | **Untested**; the 390 px desktop viewport test is layout emulation only                                                     |
| Safari on iOS                                | **Untested**                                                                                                                |
| All other browsers/devices                   | **Untested**                                                                                                                |

In the tested Chromium build, original synthetic WAV (16-bit PCM), MP3 (LAME), M4A (AAC), ADTS AAC, FLAC and OGG (Vorbis) decoded, played and produced nonzero live spectrum data. Codec fixtures are twelve seconds of mono 24 kHz audio. The performance fixture separately exercises stereo 44.1 kHz WAVs. Other encoders, sample rates, bit depths, multichannel audio, DRM-protected files and other containers are **untested**. The file picker accepts audio candidates; acceptance does not promise decoding support.

## Library choices and licenses

Exact runtime pins:

| Package                   | Version | License | Evaluation                                                                                                    |
| ------------------------- | ------- | ------- | ------------------------------------------------------------------------------------------------------------- |
| `web-audio-beat-detector` | 8.2.39  | MIT     | Exists; registry modified 2026-08-26; real library + worker/cache fixture exercised                           |
| `music-metadata`          | 12.1.1  | MIT     | Exists; registry modified 2026-10-11; ID3 tags and embedded art in a generated WAV exercised                  |
| `signalsmith-stretch-js`  | 0.2.0   | MIT     | Exists; release 2026-07-14; real worker PCM/WASM processing exercised; wrapper pins Signalsmith Stretch 1.3.2 |

Candidates inspected and rejected without using them: `essentia.js` 0.1.3 (AGPL-3.0), `soundtouchjs` 0.3.0 (LGPL-2.1), `rubberband-wasm` 3.3.0 (GPLv2). These do not satisfy the requested permissive-license restriction. The official `signalsmith-stretch` 1.3.2 worklet package and an MIT fork were inspected, but this application uses the PCM bindings above rather than their worklet scheduling interfaces.

The PCM binding's streaming ratio setter uses a cumulative output target. The adapter supplies a cumulative ratio to get the intended local block rate. After a ramp its flush alone returned too little history to compensate the initial latency; explicitly draining silent tail input before flush fixed the length check. Output is real DSP output, not padded passing results. Vite warns about the library's Node-only `node:module` branch being externalized. The browser worker/WASM path passed both online and offline production tests; no TLS or integrity verification was bypassed. License texts are retained in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Structure and milestones

```text
src/analysis/       worker analysis, metadata, versioned IndexedDB cache
src/audio/          player, planner, gain/EQ scheduling, stretch worker, Media Session
src/components/     artwork, SVG icons, live waveform/spectrum renderer
src/App.tsx         queue and accessible player controls
scripts/           app-shell service-worker build plugin, icon generator
public/            manifest and original app icons
 tests/unit/        math/cache/analysis tests; explicitly mocked MediaSession routing
 tests/e2e/         real browser workflow, offline audio, accessibility and performance
 tests/production/  built-app offline/PWA checks
 tests/formats/     FFmpeg-generated codec capability checks
```

The git history has separate commits for import/gapless, crossfade, analysis/cache, Smart Automix, UI, PWA/Media Session, and final documentation/validation. Commits are local; no push or deployment was performed. Cloud tasks already have an isolated checkout: use it rather than creating a worktree unless explicitly requested.

## Listening checks still needed

Automated tests cannot tell whether a mix sounds good. No listening session was performed. Try steady 120→128 BPM and the reverse; listen for doubled kicks/flams through the blend, pitch/formant artifacts during the four-second recovery ramp, low-end dips/bumps at the bass swap, gain changes and the join to the original remainder. Then try very different tempos, live drums, quiet intros, long trailing silence and short tracks: confirm the displayed fallback matches what happens. Pause, seek, skip, reorder and remove the incoming track mid-blend, checking for stale audio or sudden jumps. Test background playback, physical media controls and your own device/format combination separately.
