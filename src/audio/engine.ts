import type { PlayerState, Track } from './types';
import { basicAnalysis, planTransition } from './planner';
import { scheduleBlend } from './scheduling';
import { analyze, metadata } from '../analysis/client';

/** Audio scheduling uses AudioContext time. Animation frames only publish UI state. */
export class Player {
  state: PlayerState = { tracks: [], current: null, playing: false, position: 0, mode: 'off', crossfade: 6, tempoLimit: 8, volume: .8, transition: null, message: '', preparing: false };
  private listeners = new Set<() => void>();
  private ctx?: AudioContext;
  private master?: GainNode;
  analyser?: AnalyserNode;
  private decoded = new Map<string, AudioBuffer>();
  private sources: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  private base = 0;
  private offset = 0;
  private scheduled?: { id: string; start: number; end: number; duration: number; offset: number };
  private generation = 0;
  private serial: Promise<unknown> = Promise.resolve();
  private frame = 0;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.state;
  private emit() { this.state = { ...this.state, tracks: [...this.state.tracks] }; this.listeners.forEach(fn => fn()); }
  private context() {
    if (!this.ctx) {
      this.ctx = new AudioContext(); this.master = this.ctx.createGain(); this.master.gain.value = this.state.volume;
      this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 256;
      this.master.connect(this.analyser); this.analyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }
  async add(files: File[]) {
    for (const file of files) {
      if (this.state.tracks.some(t => t.file.name === file.name && t.file.size === file.size && t.file.lastModified === file.lastModified)) continue;
      const track:Track={ id: crypto.randomUUID(), file, title: file.name.replace(/\.[^.]+$/, ''), artist: 'Local file', status: 'waiting', progress: 0 };
      this.state.tracks.push(track);
      void metadata(file).then(m=>{track.title=m.title||track.title;track.artist=m.artist||track.artist;if(m.art)track.art=URL.createObjectURL(m.art);this.emit();}).catch(()=>{/* Tags are optional; retain the usable file name. */});
    }
    if (!this.state.current) this.state.current = this.state.tracks[0]?.id ?? null;
    this.emit(); await this.prepare();
  }
  private nextTrack() { const i = this.state.tracks.findIndex(t => t.id === this.state.current); return this.state.tracks.slice(i + 1).find(t => t.status !== 'failed'); }
  private async decode(t: Track) {
    const existing = this.decoded.get(t.id); if (existing) return existing;
    t.status = 'analyzing'; t.progress = .15; this.emit();
    try {
      const bytes = await t.file.arrayBuffer(); const buffer = await this.context().decodeAudioData(bytes);
      t.duration = buffer.duration;
      try {const result=await analyze(t.file,buffer,value=>{t.progress=value;this.emit();});t.analysis=result.analysis;if(result.warning)this.state.message=result.warning;}
      catch {t.analysis=basicAnalysis(buffer.duration);this.state.message='Beat analysis failed. This file can still play with a plain crossfade; reload to retry analysis.';}
      t.status = 'ready'; t.progress = 1; this.decoded.set(t.id, buffer); this.emit(); return buffer;
    } catch {
      t.status = 'failed'; t.progress = 1;
      t.error = 'This browser could not decode this file. It may be damaged, unsupported, or DRM-protected. Try an unprotected WAV or another browser.';
      this.state.message = `${t.title}: ${t.error}`; this.emit(); return null;
    }
  }
  private prepare() {
    this.serial = this.serial.catch(() => {}).then(async () => {
      const current = this.state.tracks.find(t => t.id === this.state.current);
      if (!current) return;
      this.state.preparing = true; this.emit();
      for (const [id] of this.decoded) if (id !== current.id && id !== this.nextTrack()?.id) this.decoded.delete(id);
      await this.decode(current);
      let next = this.nextTrack();
      while (next) { if (await this.decode(next)) break; next = this.nextTrack(); }
      this.state.preparing = false; this.emit();
    });
    return this.serial;
  }
  async play() {
    const ctx = this.context(); await ctx.resume();
    if (this.state.playing) return;
    const generation = ++this.generation;
    await this.prepare(); if (generation !== this.generation) return;
    const buffer = this.decoded.get(this.state.current ?? '');
    if (!buffer) { this.state.message = 'Choose a playable file or add an unprotected WAV.'; this.emit(); return; }
    this.stopSources(); this.base = ctx.currentTime + .08; this.offset = Math.min(this.state.position, Math.max(0, buffer.duration - .01));
    this.startSource(buffer, this.base, this.offset);
    this.state.playing = true; this.scheduleNext(buffer.duration - this.offset); this.emit(); this.tick();
  }
  private startSource(buffer: AudioBuffer, when: number, offset: number) {
    const ctx = this.context(), source = ctx.createBufferSource(), gain = ctx.createGain(); source.buffer = buffer; source.connect(gain); gain.connect(this.master!); source.start(when, offset); this.sources.push({source,gain}); return {source,gain};
  }
  private scheduleNext(remaining: number) {
    const next = this.nextTrack(); const buffer = next && this.decoded.get(next.id);
    if (!next || !buffer) return;
    const current = this.state.tracks.find(t=>t.id===this.state.current)!;
    const plan = planTransition(current.analysis ?? basicAnalysis(current.duration!), next.analysis ?? basicAnalysis(buffer.duration), this.state.mode, this.state.crossfade, this.state.tempoLimit, this.offset);
    const start = this.base + remaining - plan.duration;
    const outgoing = this.sources[0]; const incoming = this.startSource(buffer,start,plan.incomingOffset);
    scheduleBlend(outgoing.gain,incoming.gain,start,plan.duration);
    outgoing.source.stop(start+plan.duration);
    this.scheduled = { id: next.id, start, end: start+plan.duration, duration: buffer.duration, offset: plan.incomingOffset };
    this.state.transition = { incoming: next.id, start, end: start+plan.duration, label: plan.reason };
  }
  private tick = () => {
    cancelAnimationFrame(this.frame);
    if (!this.state.playing) return;
    const now = this.context().currentTime;
    if (this.scheduled && now >= this.scheduled.end) {
      const next = this.scheduled; this.state.current = next.id; this.base = next.start; this.offset = next.offset; this.scheduled = undefined; this.state.transition = null;
      this.sources[0]?.source.disconnect(); this.sources[0]?.gain.disconnect();
      this.sources = this.sources.slice(-1);
      void this.prepare().then(() => { if (this.state.playing && this.state.current === next.id) this.scheduleNext(next.duration); });
    }
    this.state.position = Math.max(0, now - this.base + this.offset);
    const duration = this.state.tracks.find(t => t.id === this.state.current)?.duration ?? 0;
    if (!this.scheduled && duration && this.state.position >= duration) { this.state.playing = false; this.state.position = 0; this.stopSources(); }
    this.emit(); this.frame = requestAnimationFrame(this.tick);
  };
  private stopSources() { this.sources.forEach(({source,gain}) => { try { source.stop(); } catch { /* already ended */ } source.disconnect(); gain.disconnect(); }); this.sources = []; this.scheduled = undefined; this.state.transition = null; cancelAnimationFrame(this.frame); }
  pause() { ++this.generation; this.stopSources(); this.state.playing = false; this.emit(); }
  async seek(position: number) { const was = this.state.playing; this.pause(); this.state.position = Math.max(0, Math.min(position, this.state.tracks.find(t => t.id === this.state.current)?.duration ?? 0)); this.emit(); if (was) await this.play(); }
  async select(id: string) { this.pause(); this.state.current = id; this.state.position = 0; this.emit(); await this.play(); }
  async next() { const next = this.nextTrack(); if (next) await this.select(next.id); else { this.pause(); this.state.message = 'End of queue. Add music or choose a track.'; this.emit(); } }
  async previous() { if (this.state.position > 3) return this.seek(0); const i = this.state.tracks.findIndex(t => t.id === this.state.current); if (i > 0) await this.select(this.state.tracks[i - 1].id); else await this.seek(0); }
  setVolume(volume: number) { this.state.volume = volume; this.master?.gain.setTargetAtTime(volume, this.context().currentTime, .02); this.emit(); }
  async settings(settings: Partial<Pick<PlayerState,'mode'|'crossfade'|'tempoLimit'>>) { const was=this.state.playing; this.pause(); Object.assign(this.state,settings); this.emit(); if(was) await this.play(); }
  async reorder(from: number, to: number) { const was = this.state.playing; this.pause(); const [track] = this.state.tracks.splice(from, 1); if (track) this.state.tracks.splice(to, 0, track); this.emit(); await this.prepare(); if (was) await this.play(); }
  async remove(id: string) { const was = this.state.playing; this.pause(); const i = this.state.tracks.findIndex(t => t.id === id); const [removed] = this.state.tracks.splice(i, 1); if (removed?.art) URL.revokeObjectURL(removed.art); this.decoded.delete(id); if (id === this.state.current) { this.state.current = this.state.tracks[Math.min(i, this.state.tracks.length - 1)]?.id ?? null; this.state.position = 0; } this.emit(); await this.prepare(); if (was && this.state.current) await this.play(); }
  diagnostics() { return { decodedTracks: this.decoded.size, decodedBytes: [...this.decoded.values()].reduce((n,b) => n + b.length * b.numberOfChannels * 4, 0), contextState: this.ctx?.state, scheduledStart: this.scheduled?.start, audioTime:this.ctx?.currentTime ?? 0 }; }
}
export const player = new Player();
