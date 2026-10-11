import { guess } from 'web-audio-beat-detector';
import type { Analysis } from '../audio/types';
import { readAnalysis, writeAnalysis } from './cache';
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let counter = 0;
const requests = new Map<
  number,
  {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
    progress?: (value: number) => void;
  }
>();
worker.onmessage = ({ data }) => {
  const request = requests.get(data.id);
  if (!request) return;
  if ('progress' in data) {
    request.progress?.(data.progress);
    return;
  }
  requests.delete(data.id);
  if (data.error) request.reject(new Error(data.error));
  else request.resolve(data.result);
};
worker.onerror = () => {
  for (const r of requests.values())
    r.reject(new Error('The analysis worker stopped. Reload the app to retry.'));
  requests.clear();
};
function request<T>(
  payload: Record<string, unknown>,
  transfer: Transferable[] = [],
  progress?: (value: number) => void,
): Promise<T> {
  const id = counter++;
  return new Promise((resolve, reject) => {
    requests.set(id, { resolve: (value) => resolve(value as T), reject, progress });
    worker.postMessage({ id, ...payload }, transfer);
  });
}
function yieldTask() {
  return new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}
export async function metadata(file: File) {
  return request<{ title?: string; artist?: string; art?: Blob }>({ kind: 'metadata', file });
}
export async function analyze(
  file: File,
  buffer: AudioBuffer,
  progress: (value: number) => void,
): Promise<{ analysis: Analysis; cached: boolean; warning?: string }> {
  let cacheAvailable = true;
  try {
    const cached = await readAnalysis(file);
    if (cached) return { analysis: cached, cached: true };
  } catch {
    cacheAvailable = false;
  }
  progress(0.25);
  let bpm: number | null = null;
  // Give the library a bounded mono excerpt instead of letting its render graph
  // acquire a full five-minute buffer and force a later full main-thread copy.
  const hintContext = new OfflineAudioContext(
      1,
      Math.min(buffer.length, 45 * buffer.sampleRate),
      buffer.sampleRate,
    ),
    hint = hintContext.createBuffer(1, hintContext.length, buffer.sampleRate);
  for (let offset = 0; offset < hint.length; offset += 131072) {
    const chunk = new Float32Array(Math.min(131072, hint.length - offset));
    buffer.copyFromChannel(chunk, 0, offset);
    hint.copyToChannel(chunk, 0, offset);
    await yieldTask();
  }
  try {
    const result = await guess(hint, { minTempo: 60, maxTempo: 180 });
    bpm = result.bpm;
  } catch {
    /* No stable beat: worker onset validation remains available. */
  }
  progress(0.4);
  const job = counter++;
  await request({
    kind: 'begin',
    job,
    length: buffer.length,
    channelCount: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
    bpm,
  });
  for (let offset = 0; offset < buffer.length; offset += 131072) {
    const length = Math.min(131072, buffer.length - offset),
      channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => {
        const chunk = new Float32Array(length);
        buffer.copyFromChannel(chunk, i, offset);
        return chunk;
      });
    await request(
      { kind: 'chunk', job, offset, channels },
      channels.map((c) => c.buffer),
    );
  }
  const analysis = await request<Analysis>({ kind: 'analyze', job }, [], progress);
  if (cacheAvailable)
    try {
      await writeAnalysis(file, analysis);
    } catch {
      cacheAvailable = false;
    }
  return {
    analysis,
    cached: false,
    warning: cacheAvailable
      ? undefined
      : 'Analysis cache is unavailable. Playback still works; allow browser storage to retain analysis.',
  };
}
