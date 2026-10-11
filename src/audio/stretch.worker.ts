/// <reference lib="webworker" />
import { createSignalsmithStretch } from 'signalsmith-stretch-js';
import wasmUrl from '../../node_modules/signalsmith-stretch-js/dist/wasm/signalsmith-stretch-wasm.wasm?url';
let engine: ReturnType<typeof createSignalsmithStretch> | undefined;
self.onmessage = async ({ data }) => {
  const { id, channels, sampleRate, offset, rate, blend } = data;
  let stream;
  try {
    engine ??= createSignalsmithStretch({ wasmUrl });
    const stretch = await engine;
    stream = await stretch.createStreamProcessor({
      sampleRate,
      channels: channels.length,
      timeRatio: 1 / rate,
      maxBlockSize: 1024,
      quality: 'balanced',
    });
    const latency = stream.latencyFrames,
      chunks: Float32Array[][] = [],
      map: [number, number][] = [[0, offset]];
    let desired = 0,
      input = 0;
    for (let i = 0; i < channels[0].length; i += 1024) {
      const n = Math.min(1024, channels[0].length - i);
      const outputTime = desired / sampleRate;
      const ramp = Math.max(0, Math.min(1, (outputTime - blend) / 4));
      const currentRate = rate + (1 - rate) * ramp;
      input += n;
      desired += n / currentRate;
      // The binding's setter uses a cumulative output target. Feed the cumulative
      // ratio so each block receives the intended local rate, with no output spike.
      stream.setTimeRatio(desired / input);
      chunks.push(stream.process(channels.map((c: Float32Array) => c.subarray(i, i + n))));
      map.push([Math.round(desired) / sampleRate, offset + input / sampleRate]);
    }
    // Drain the DSP's history at unity speed before flush. After a rate ramp,
    // flush alone uses the final cumulative ratio and can return too few frames
    // to compensate the initial latency. These zeros are tail input, never fake output.
    for (let n = 0; n < 2; n++) {
      const total = input + (n + 1) * 1024;
      stream.setTimeRatio((desired + (n + 1) * 1024) / total);
      chunks.push(stream.process(channels.map(() => new Float32Array(1024))));
    }
    chunks.push(stream.flush());
    const size = Math.round(desired),
      joinedLength = chunks.reduce((n, c) => n + c[0].length, 0);
    const output = Array.from({ length: channels.length }, (_, c) => {
      const joined = new Float32Array(joinedLength);
      let at = 0;
      for (const chunk of chunks) {
        joined.set(chunk[c], at);
        at += chunk[c].length;
      }
      return joined.slice(latency, latency + size);
    });
    if (output[0].length !== size) throw new Error('Time-stretch tail length was incomplete.');
    const result = {
      channels: output,
      sampleRate,
      offset,
      inputEnd: offset + input / sampleRate,
      map,
      duration: size / sampleRate,
    };
    self.postMessage(
      { id, result },
      output.map((c) => c.buffer),
    );
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  } finally {
    stream?.dispose();
  }
};
