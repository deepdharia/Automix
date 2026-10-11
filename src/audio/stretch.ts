export interface StretchedPrefix {
  channels: Float32Array<ArrayBuffer>[];
  sampleRate: number;
  offset: number;
  inputEnd: number;
  map: [number, number][];
  duration: number;
}
// Bounded prefix only: the untouched remainder plays from the original AudioBuffer.
const worker = new Worker(new URL('./stretch.worker.ts', import.meta.url), { type: 'module' });
let id = 0;
const requests = new Map<
  number,
  { resolve: (r: StretchedPrefix) => void; reject: (error: Error) => void }
>();
worker.onmessage = ({ data }) => {
  const request = requests.get(data.id);
  if (!request) return;
  requests.delete(data.id);
  if (data.error) request.reject(new Error(data.error));
  else request.resolve(data.result);
};
worker.onerror = () => {
  requests.forEach((r) => r.reject(new Error('Time stretching stopped. Reload to retry.')));
  requests.clear();
};
export function stretchPrefix(buffer: AudioBuffer, offset: number, rate: number, blend: number) {
  const start = Math.round(offset * buffer.sampleRate),
    length = Math.min(buffer.length - start, Math.ceil((blend * rate + 6) * buffer.sampleRate));
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => {
    const data = new Float32Array(length);
    buffer.copyFromChannel(data, i, start);
    return data;
  });
  const task = id++;
  return new Promise<StretchedPrefix>((resolve, reject) => {
    requests.set(task, { resolve, reject });
    worker.postMessage(
      { id: task, channels, sampleRate: buffer.sampleRate, offset, rate, blend },
      channels.map((x) => x.buffer),
    );
  });
}
export function interpolate(map: [number, number][], time: number, inverse = false) {
  const x = inverse ? 1 : 0,
    y = inverse ? 0 : 1;
  let low = 0,
    high = map.length - 1;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (map[mid][x] <= time) low = mid;
    else high = mid;
  }
  const a = map[low],
    b = map[high];
  return a[y] + ((time - a[x]) / (b[x] - a[x] || 1)) * (b[y] - a[y]);
}
