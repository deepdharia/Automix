# Verification evidence

All quoted output below comes from commands actually executed in this cloud task. [VERIFICATION.txt](VERIFICATION.txt) contains the captured output (ANSI colours removed). No test outcomes were fabricated. Earlier failures were diagnosed and corrected before the milestone commits; final runs completed with no failed/skipped tests.

## Commands and outcomes

```text
npm ci
added 127 packages in 2s

npm run build
✓ built in 1.84s

npm test
Test Files  4 passed (4)
Tests  13 passed (13)

npm run test:e2e
10 passed (29.6s)

npm run test:production
1 passed (2.8s)

FFMPEG_PATH=/tmp/automix-test-tools/imageio_ffmpeg/binaries/ffmpeg-linux-x86_64-v7.0.2 npm run test:formats
6 passed (8.9s)
```

The thirteen unit tests cover grid math, transition planning, tempo limits/octave resolution, cache keys, silence, five-minute drift and fixture structure. **One unit test uses explicitly labeled MediaSession mocks** to verify handler routing; it does not validate a headphone or lock screen. All browser audio, worker, cache and file tests use real browser APIs and generated audio, not mocks.

The ten development-browser tests cover actual library/worker analysis, IndexedDB round trip, offline renders, import/play/pause/seek/skip/reorder, switching mix modes, removing the incoming track, automatic three-track handoff, real blend progress, keyboard/drag controls, viewport/reduced motion, tags/art, network observation, automated accessibility and the performance workload. The production test runs the built shell with network offline, including its real WASM/worker and Media Session metadata. Codec tests generate files with FFmpeg and require nonzero spectrum pixels drawn from the live AnalyserNode after playback starts.

## Offline audio measurements

The original synthetic fixture contains accented 120 and 128 BPM clicks with known 0.25 and 0.375 second offsets, plus different quiet tones. The test uses real analysis, the real Signalsmith WASM worker, production planner and gain/EQ helpers, and an OfflineAudioContext rendering of the complete six-second blend plus surrounding audio. Diagnostic channels isolate the two decks to measure each beat's sample peak. This checks this fixture, not every possible downbeat or piece of music.

Assertions are: beat peaks differ by **under 10 ms** throughout the measured overlap; peak absolute amplitude is below 1; every measured 20 ms window has RMS above 0.01 (no empty audio window); adjacent 20 ms RMS changes remain below 0.08; sustained 100 ms windows before/after the blend differ by under 1.5 dB; local tempo rate stays within the default limit and returns to unity (with sample-rounding tolerance).

Actual output:

```json
{
  "levelDifferenceDb": 0.8278505954366457,
  "minTempoRate": 0.936870997255252,
  "maxTempoRate": 1.0000000000000833,
  "analysis": {
    "aBpm": 120,
    "bBpm": 128.00052432370435,
    "aConfidence": 0.98,
    "bConfidence": 0.976713176309958
  },
  "plan": {
    "start": 22.25,
    "duration": 6,
    "incomingOffset": 0.3750153609831033,
    "rate": 0.9374961597542242,
    "smart": true,
    "reason": "Beat aligned \u00b7 120.0 BPM \u00b7 -6.3% tempo"
  },
  "prefixSeconds": 12.126416666666668,
  "maxBeatErrorMs": 0.7916666666680783,
  "beatErrorsMs": [
    0.37499999999823785, 0.5833333333349344, 0.4166666666662877, 0.166666666665094,
    0.6249999999994316, 0.4166666666662877, 0.12500000000059686, 0.7916666666680783, 0,
    0.166666666665094, 0.2500000000011937
  ],
  "peak": 0.6500000357627869,
  "minRms": 0.03204396518268437,
  "maxRms": 0.1131367382912305,
  "maxWindowJump": 0.07439960894951514
}
```

The level-window assertion is a numerical fixture criterion, not a promise of perceptual loudness continuity. Click transients intentionally produce short-window level changes. No listening session was performed; automated tests cannot judge how the transition sounds. The prefix-to-original join and arbitrary song pairs still need listening checks listed in the README.

## Performance and memory

The measured queue contains twenty five-minute stereo 44.1 kHz WAV File objects backed by **one shared original synthetic Blob**. Generation is excluded from long-task observation. Only the first two tracks are decoded/analyzed; later entries wait until they become next. A beat-aligned plan is required by the test. Sampling covers initial preparation and four seconds of playback, not a 100-minute queue run or the actual blend near the end of a five-minute track.

PSS/RSS are sampled every 100 ms for Chromium's initial process set. RSS can double-count shared pages; PSS apportions them. JS heap is sampled every 50 ms and does not measure native AudioBuffers, worker/native DSP memory, or every transient allocation. These are sampled observed peaks, not hard upper bounds. Other processes created later may not be included. Hardware and runtime affect the results.

Actual output:

```json
{
  "plannedTransition": "Beat aligned \u00b7 120.0 BPM \u00b7 +0.0% tempo",
  "queue": 20,
  "analysisMs": 1448,
  "longTasks": [
    {
      "phase": "analysis",
      "duration": 92
    }
  ],
  "frameCount": 240,
  "frameP95Ms": 16.800000000000182,
  "peakJsHeapBytes": 26847420,
  "decodedTracks": 2,
  "decodedBytes": 211680000,
  "peakDecodedBytes": 211680000,
  "contextState": "running",
  "audioTime": 5.96172335600907,
  "transition": null,
  "peakBrowserPssMiB": 813.650390625,
  "peakBrowserRssMiB": 1061.91796875,
  "peakJsHeapMiB": 25.603694915771484,
  "measurement": "100ms sampled PSS/RSS for initial Chromium process set; 50ms JS heap; 20 shared-Blob 5min stereo 44.1kHz WAVs"
}
```

The retained two original decoded tracks use 211,680,000 bytes (201.87 MiB). Sampled browser PSS peaks at 813.65 MiB, RSS at 1061.92 MiB, and JS heap at 25.60 MiB. Analysis took 1448 ms; playback frame interval p95 was 16.8 ms.

This final run recorded one 92 ms analysis long task and no steady-playback long tasks in the four-second observation. Earlier runs recorded analysis tasks up to 151 ms and steady-playback tasks of 51–56 ms. Whole-buffer copies were replaced by bounded worker transfers, but native decoding/acquisition and runtime overhead can still stall the main thread. **Uninterrupted 60 fps is not established.** Mobile memory and long-duration/background playback are untested.

## Production PWA and media metadata

```json
{
  "browser": "Chrome/154.0.8037.57",
  "manifestErrors": 0,
  "installabilityErrors": [],
  "cachedShellResources": 25,
  "offlineReload": true,
  "offlineSmartPlayback": true,
  "media": {
    "title": "Offline 120",
    "state": "playing"
  },
  "localAudioAddedToShellCache": 0
}
```

The binary is Debian's **Chromium 154.0.8037.57**. Its DevTools protocol identifies itself as Chrome, which does not establish that branded Google Chrome was tested. A persistent temporary browser profile was used because incognito contexts correctly report `in-incognito` as an installability blocker. Manifest criteria passed; an actual installed app/home-screen launch was not tested. The service worker cached only its allowed shell resources and no local audio. MediaSession metadata/state were verified; physical action delivery was not.

## Codec results

Original, generated twelve-second mono 24 kHz fixtures; one encoding per listed container:

```text
CODEC {"format":"wav","decoded":true,"playing":true,"nonzeroLiveSpectrumPixels":716}
CODEC {"format":"mp3","decoded":true,"playing":true,"nonzeroLiveSpectrumPixels":2552}
CODEC {"format":"m4a","decoded":true,"playing":true,"nonzeroLiveSpectrumPixels":1298}
CODEC {"format":"aac","decoded":true,"playing":true,"nonzeroLiveSpectrumPixels":630}
CODEC {"format":"flac","decoded":true,"playing":true,"nonzeroLiveSpectrumPixels":827}
CODEC {"format":"ogg","decoded":true,"playing":true,"nonzeroLiveSpectrumPixels":2049}
```

All six fixtures decoded and produced live analyser output here. Other encoders, DRM, bit depths/rates, other containers and devices are untested. The invalid-file test verifies the human error and its DRM possibility wording; it does not use a real DRM recording.

## Accessibility, privacy, and visual checks

```text
AXE 1280 []
AXE 390 []
PASS: axe AA checks (empty/player), visible keyboard focus, 44px controls
UI {"viewport":390,"width":390,"transition":"0s"} PASS: keyboard, drag reorder, volume, settings, queue panel, 390px layout and reduced motion
METADATA {"title":"Amber Current","artist":"Synthetic Artist","accent":"rgb(253 207 196)","outboundRequests":0,"nonGetRequests":0}
```

Screenshots from the synthetic-file desktop and narrow layouts were inspected. Axe checks static, fully visible panels after the intentional entry fade. They are not a full manual screen-reader audit or certification. Network observations cover the tested file workflow; source inspection confirms no app upload/backend path. A desktop viewport resize is not an Android/iOS test.

## Browser matrix and unverified work

| Target                                         | Status                                                      |
| ---------------------------------------------- | ----------------------------------------------------------- |
| Chromium desktop 154.0.8037.57 / Debian x86_64 | Tested headlessly with real APIs, both dev and built output |
| Branded Google Chrome desktop                  | Untested                                                    |
| Chrome on Android                              | Untested                                                    |
| Safari on iOS                                  | Untested                                                    |
| Other browsers/devices                         | Untested                                                    |

Vercel deployment/CDN headers, physical media controls, actual home-screen installation, OS interruptions and background playback, real-song beat accuracy, arbitrary-file clipping safety and listening quality are unverified. There is no perceptual quality claim.

## Diagnosed setup/test issues

- npm's default cache directory was unwritable; `NPM_CONFIG_CACHE=/tmp/automix-npm` fixed installation without modifying system permissions.
- Vite needed ES-module worker output for the metadata parser's dynamic chunks. Explicit dependency prebundling prevents the development optimizer from reloading a test page during first analysis.
- The beat library reported a half-time tempo and missed some clicks; onset-spacing/regularity fallback and regression fixed the generated fixtures. A five-minute case exposed drift that short fixtures missed and now has a regression test.
- The stretch binding's cumulative-rate behavior and insufficient post-ramp flush length required the documented adapter and real DSP tail draining.
- The first codec spectrum check ran before the synthetic lead-in silence finished. It now waits for an actual nonzero analyser signal with a deadline, rather than assuming audio exists 350 ms after clicking.
- The panel entry fade made an accessibility snapshot transiently low-contrast; the check now waits for full opacity before checking the unchanged AA criteria.
- PWA installability was blocked in incognito; a fresh persistent profile produced the recorded zero-error result.
- Vite still prints the documented Node-branch externalization warning; browser WASM processing and offline production behavior passed.

No assertions were disabled, no package verification was bypassed, and no real files were uploaded to generate these results.

## Additional pitch measurement

The existing offline fixture was extended with an independent, windowed frequency measurement of the incoming 330 Hz tone during the tempo-matched blend. The acceptance bound is under 2 Hz error; plain resampling would shift this tone to approximately 309 Hz. The affected test was rerun:

```text
npm run test:e2e -- --grep "actual WASM"
"pitchHz": 330
1 passed (2.3s)
```

The full additional output is appended to VERIFICATION.txt. This validates this tone, not subjective preservation of vocals or formants.
