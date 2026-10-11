/// <reference lib="webworker" />
import { parseBlob } from 'music-metadata';
import { analyzePCM } from './math';
const jobs = new Map<
  number,
  { channels: Float32Array[]; sampleRate: number; bpm: number | null }
>();
self.onmessage = async ({ data }) => {
  const { id, kind } = data;
  try {
    if (kind === 'metadata') {
      const m = await parseBlob(data.file, { skipCovers: false });
      const picture = m.common.picture?.[0];
      self.postMessage({
        id,
        result: {
          title: m.common.title,
          artist: m.common.artist,
          art: picture
            ? new Blob([picture.data as Uint8Array<ArrayBuffer>], { type: picture.format })
            : undefined,
        },
      });
    } else if (kind === 'begin') {
      jobs.set(data.job, {
        channels: Array.from({ length: data.channelCount }, () => new Float32Array(data.length)),
        sampleRate: data.sampleRate,
        bpm: data.bpm,
      });
      self.postMessage({ id, result: true });
    } else if (kind === 'chunk') {
      const job = jobs.get(data.job)!;
      data.channels.forEach((c: Float32Array, i: number) => job.channels[i].set(c, data.offset));
      self.postMessage({ id, result: true });
    } else {
      const job = jobs.get(data.job);
      if (!job) throw new Error('Analysis data was lost. Reload and add the file again.');
      jobs.delete(data.job);
      const result = analyzePCM(job.channels, job.sampleRate, job.bpm, (progress) =>
        self.postMessage({ id, progress }),
      );
      self.postMessage({ id, result });
    }
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : 'Analysis failed' });
  }
};
