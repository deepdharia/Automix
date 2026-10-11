import { scheduleBlend } from '../src/audio/scheduling';
import { analyze } from '../src/analysis/client';
import { guess } from 'web-audio-beat-detector';
import { stretchPrefix } from '../src/audio/stretch';
import { planTransition } from '../src/audio/planner';
import { bassSwap, loudnessLevel } from '../src/audio/scheduling';
async function smartTransition() {
  const rate = 24000,
    ctx = new OfflineAudioContext(3, rate * 38, rate);
  function track(bpm: number, offset: number, tone: number) {
    const buffer = ctx.createBuffer(1, rate * 30, rate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      data[i] = 0.035 * Math.sin(2 * Math.PI * tone * t);
    }
    for (let beat = 0; offset + (beat * 60) / bpm < 29.5; beat++)
      for (let j = 0; j < 240; j++) {
        const i = Math.round((offset + (beat * 60) / bpm) * rate) + j;
        if (i < data.length)
          data[i] +=
            0.35 *
            Math.exp(-j / 35) *
            Math.cos((j / rate) * 2 * Math.PI * 1200) *
            (beat % 4 === 0 ? 1 : 0.6);
      }
    return buffer;
  }
  const a = track(120, 0.25, 220),
    b = track(128, 0.375, 330);
  const analysisA = (
      await analyze(new File(['a'], 'offline120.wav', { lastModified: 1 }), a, () => {})
    ).analysis,
    analysisB = (await analyze(new File(['b'], 'offline128.wav', { lastModified: 2 }), b, () => {}))
      .analysis;
  const plan = planTransition(analysisA, analysisB, 'smart', 6, 8);
  if (!plan.smart)
    throw new Error(
      `Smart fixture could not be planned: ${JSON.stringify({ plan, analysisA, analysisB })}`,
    );
  const prefix = await stretchPrefix(b, plan.incomingOffset, plan.rate, plan.duration);
  const processed = ctx.createBuffer(1, prefix.channels[0].length, rate);
  processed.copyToChannel(prefix.channels[0], 0);
  const sourceA = ctx.createBufferSource(),
    sourceB = ctx.createBufferSource(),
    eqA = ctx.createBiquadFilter(),
    eqB = ctx.createBiquadFilter(),
    gainA = ctx.createGain(),
    gainB = ctx.createGain(),
    merger = ctx.createChannelMerger(3);
  sourceA.buffer = a;
  sourceB.buffer = processed;
  eqA.type = eqB.type = 'lowshelf';
  eqA.frequency.value = eqB.frequency.value = 180;
  sourceA.connect(eqA);
  sourceB.connect(eqB);
  eqA.connect(gainA);
  eqB.connect(gainB);
  gainA.connect(merger, 0, 0);
  gainB.connect(merger, 0, 0);
  eqA.connect(merger, 0, 1);
  eqB.connect(merger, 0, 2);
  merger.connect(ctx.destination);
  const levelA = loudnessLevel(analysisA.rms, analysisA.peak),
    levelB = loudnessLevel(analysisB.rms, analysisB.peak);
  gainA.gain.value = levelA;
  gainB.gain.value = levelB;
  sourceA.start(0);
  sourceA.stop(plan.start + plan.duration);
  sourceB.start(plan.start);
  scheduleBlend(gainA, gainB, plan.start, plan.duration, levelA, levelB);
  bassSwap(eqA, eqB, plan.start, plan.duration);
  const rendered = await ctx.startRendering(),
    mixed = rendered.getChannelData(0),
    isolatedA = rendered.getChannelData(1),
    isolatedB = rendered.getChannelData(2);
  const peakTime = (data: Float32Array, time: number) => {
    let best = 0,
      at = 0;
    for (let i = Math.round((time - 0.04) * rate); i <= Math.round((time + 0.04) * rate); i++) {
      const v = Math.abs(data[i] ?? 0);
      if (v > best) {
        best = v;
        at = i;
      }
    }
    return at / rate;
  };
  let maxBeatError = 0;
  const beatErrors: number[] = [];
  for (let t = plan.start + 0.5; t < plan.start + plan.duration - 0.25; t += 0.5) {
    const delta = Math.abs(peakTime(isolatedA, t) - peakTime(isolatedB, t));
    beatErrors.push(delta * 1000);
    maxBeatError = Math.max(maxBeatError, delta);
  }
  let peak = 0,
    minRms = 1,
    maxRms = 0,
    maxWindowJump = 0,
    prior = 0;
  for (
    let i = Math.round((plan.start - 0.5) * rate);
    i < Math.round((plan.start + plan.duration + 0.5) * rate);
    i += 480
  ) {
    let energy = 0;
    for (let j = i; j < i + 480; j++) {
      peak = Math.max(peak, Math.abs(mixed[j]));
      energy += mixed[j] ** 2;
    }
    const rms = Math.sqrt(energy / 480);
    minRms = Math.min(minRms, rms);
    maxRms = Math.max(maxRms, rms);
    if (prior) maxWindowJump = Math.max(maxWindowJump, Math.abs(rms - prior));
    prior = rms;
  }
  const rms = (start: number) => {
    let energy = 0;
    const first = Math.round(start * rate),
      n = Math.round(0.1 * rate);
    for (let i = first; i < first + n; i++) energy += mixed[i] ** 2;
    return Math.sqrt(energy / n);
  };
  const levelDifferenceDb = Math.abs(
    20 * Math.log10(rms(plan.start - 0.3) / rms(plan.start + plan.duration + 0.2)),
  );
  const localRates = prefix.map
    .slice(1)
    .map((point, i) => (point[1] - prefix.map[i][1]) / (point[0] - prefix.map[i][0]));
  // Measure a known pure-tone component independently of tempo/beat alignment.
  // A resampling-only slowdown would move 330 Hz to approximately 309 Hz.
  let pitchHz = 0,
    pitchPower = 0;
  for (let frequency = 290; frequency <= 350; frequency++) {
    const coefficient = 2 * Math.cos((2 * Math.PI * frequency) / rate);
    let previous = 0,
      prior = 0;
    for (let i = 0; i < 4800; i++) {
      const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 4799);
      const value =
        isolatedB[Math.round((plan.start + 2.1) * rate) + i] * window +
        coefficient * previous -
        prior;
      prior = previous;
      previous = value;
    }
    const power = previous * previous + prior * prior - coefficient * previous * prior;
    if (power > pitchPower) {
      pitchPower = power;
      pitchHz = frequency;
    }
  }
  return {
    pitchHz,
    levelDifferenceDb,
    minTempoRate: Math.min(...localRates),
    maxTempoRate: Math.max(...localRates),
    analysis: {
      aBpm: analysisA.bpm,
      bBpm: analysisB.bpm,
      aConfidence: analysisA.confidence,
      bConfidence: analysisB.confidence,
    },
    plan,
    prefixSeconds: prefix.duration,
    maxBeatErrorMs: maxBeatError * 1000,
    beatErrorsMs: beatErrors,
    peak,
    minRms,
    maxRms,
    maxWindowJump,
  };
}
async function analysisCheck() {
  const rate = 24000,
    ctx = new OfflineAudioContext(1, rate * 12, rate),
    buffer = ctx.createBuffer(1, rate * 12, rate);
  const data = buffer.getChannelData(0);
  for (let beat = 0; beat < 23; beat++)
    for (let j = 0; j < 240; j++)
      data[Math.round((0.25 + beat * 0.5) * rate) + j] =
        Math.exp(-j / 30) * (beat % 4 === 0 ? 1 : 0.6);
  const file = new File(['synthetic-test-key'], 'analysis-120.wav', { lastModified: 1234 });
  let detection;
  try {
    detection = await guess(buffer, 0, 12, { minTempo: 60, maxTempo: 180 });
  } catch (e) {
    detection = String(e);
  }
  const first = await analyze(file, buffer, () => {}),
    second = await analyze(file, buffer, () => {});
  return {
    detection,
    bpm: first.analysis.bpm,
    offset: first.analysis.firstBeat,
    confidence: first.analysis.confidence,
    firstCached: first.cached,
    secondCached: second.cached,
  };
}
async function continuity(mode: 'off' | 'crossfade') {
  const rate = 24000,
    ctx = new OfflineAudioContext(1, rate * 8, rate);
  const a = ctx.createBuffer(1, rate * 5, rate),
    b = ctx.createBuffer(1, rate * 5, rate);
  for (let i = 0; i < a.length; i++) {
    a.getChannelData(0)[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / rate);
    b.getChannelData(0)[i] = 0.2 * Math.cos((2 * Math.PI * 330 * i) / rate);
  }
  const sourceA = ctx.createBufferSource(),
    sourceB = ctx.createBufferSource(),
    gainA = ctx.createGain(),
    gainB = ctx.createGain();
  sourceA.buffer = a;
  sourceB.buffer = b;
  sourceA.connect(gainA);
  sourceB.connect(gainB);
  gainA.connect(ctx.destination);
  gainB.connect(ctx.destination);
  const start = mode === 'off' ? 5 : 3,
    duration = mode === 'off' ? 0 : 2;
  sourceA.start(0);
  sourceB.start(start);
  scheduleBlend(gainA, gainB, start, duration);
  const output = (await ctx.startRendering()).getChannelData(0);
  let peak = 0,
    minRms = 1,
    maxRms = 0,
    maxJump = 0,
    last = 0;
  for (let i = rate * 2; i < rate * 7; i += 240) {
    let energy = 0;
    for (let j = i; j < i + 240; j++) {
      energy += output[j] ** 2;
      peak = Math.max(peak, Math.abs(output[j]));
    }
    const rms = Math.sqrt(energy / 240);
    minRms = Math.min(minRms, rms);
    maxRms = Math.max(maxRms, rms);
    if (last) maxJump = Math.max(maxJump, Math.abs(rms - last));
    last = rms;
  }
  return { mode, peak, minRms, maxRms, maxJump };
}
declare global {
  interface Window {
    audioHarness: {
      continuity: typeof continuity;
      analysisCheck: typeof analysisCheck;
      smartTransition: typeof smartTransition;
    };
  }
}
window.audioHarness = { continuity, analysisCheck, smartTransition };
