import type { PlayerState, Track } from './types';
import { basicAnalysis, planTransition } from './planner';
import { bassSwap, loudnessLevel, scheduleBlend } from './scheduling';
import { analyze, metadata } from '../analysis/client';
import { interpolate, stretchPrefix, type StretchedPrefix } from './stretch';

interface Deck {
  id: string;
  sources: AudioBufferSourceNode[];
  nodes: AudioNode[];
  gain: GainNode;
  eq: BiquadFilterNode;
  start: number;
  end: number;
  offset: number;
  level: number;
  prefix?: StretchedPrefix;
}
/** Native sources and AudioParams use AudioContext time; RAF only publishes visuals. */
export class Player {
  state: PlayerState = {
    tracks: [],
    current: null,
    playing: false,
    position: 0,
    mode: 'off',
    crossfade: 6,
    tempoLimit: 8,
    volume: 0.8,
    transition: null,
    message: '',
    preparing: false,
  };
  private listeners = new Set<() => void>();
  private ctx?: AudioContext;
  private master?: GainNode;
  analyser?: AnalyserNode;
  private decoded = new Map<string, AudioBuffer>();
  private active?: Deck;
  private scheduled?: Deck;
  private generation = 0;
  private serial: Promise<unknown> = Promise.resolve();
  private frame = 0;
  private lastPublish = 0;
  private peakDecodedBytes = 0;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.state;
  private emit() {
    this.state = { ...this.state, tracks: [...this.state.tracks] };
    this.listeners.forEach((fn) => fn());
  }
  private context() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.state.volume;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }
  async add(files: File[]) {
    for (const file of files) {
      if (
        this.state.tracks.some(
          (t) =>
            t.file.name === file.name &&
            t.file.size === file.size &&
            t.file.lastModified === file.lastModified,
        )
      )
        continue;
      const track: Track = {
        id: crypto.randomUUID(),
        file,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: 'Local file',
        status: 'waiting',
        progress: 0,
      };
      this.state.tracks.push(track);
      void metadata(file)
        .then((m) => {
          if (!this.state.tracks.includes(track)) return;
          track.title = m.title || track.title;
          track.artist = m.artist || track.artist;
          if (m.art) track.art = URL.createObjectURL(m.art);
          this.emit();
        })
        .catch(() => {
          /* Optional tags: keep the file name. */
        });
    }
    if (!this.state.current) this.state.current = this.state.tracks[0]?.id ?? null;
    this.emit();
    await this.prepare();
    if (this.state.playing && !this.scheduled) await this.scheduleNext(this.generation);
  }
  private nextTrack() {
    const i = this.state.tracks.findIndex((t) => t.id === this.state.current);
    return this.state.tracks.slice(i + 1).find((t) => t.status !== 'failed');
  }
  private async decode(t: Track) {
    const existing = this.decoded.get(t.id);
    if (existing) return existing;
    t.status = 'analyzing';
    t.progress = 0.05;
    this.emit();
    try {
      if (t.file.size > 256 * 1024 * 1024)
        throw new Error(
          'File exceeds 256 MiB. Split it into shorter tracks to reduce decoding memory.',
        );
      const buffer = await this.context().decodeAudioData(await t.file.arrayBuffer());
      if (buffer.length * buffer.numberOfChannels * 4 > 160 * 1024 * 1024)
        throw new Error(
          'Decoded audio exceeds 160 MiB. Split or downsample the track and add it again.',
        );
      t.duration = buffer.duration;
      try {
        const result = await analyze(t.file, buffer, (v) => {
          t.progress = v;
          this.emit();
        });
        t.analysis = result.analysis;
        if (result.warning) this.state.message = result.warning;
      } catch {
        t.analysis = basicAnalysis(buffer.duration);
        this.state.message =
          'Beat analysis failed. Plain playback and crossfades remain available; reload to retry analysis.';
      }
      t.status = 'ready';
      t.progress = 1;
      this.decoded.set(t.id, buffer);
      this.peakDecodedBytes = Math.max(this.peakDecodedBytes, this.decodedBytes());
      this.emit();
      return buffer;
    } catch (error) {
      t.status = 'failed';
      t.progress = 1;
      t.error =
        error instanceof Error && /exceeds/.test(error.message)
          ? error.message
          : 'This browser could not decode this file. It may be damaged, unsupported, or DRM-protected. Try an unprotected WAV or another browser.';
      this.state.message = `${t.title}: ${t.error}`;
      this.emit();
      return null;
    }
  }
  private prepare() {
    this.serial = this.serial
      .catch(() => {})
      .then(async () => {
        const id = this.state.current,
          current = this.state.tracks.find((t) => t.id === id);
        if (!current) return;
        this.state.preparing = true;
        this.emit();
        for (const key of this.decoded.keys())
          if (key !== id && key !== this.nextTrack()?.id) this.decoded.delete(key);
        await this.decode(current);
        if (this.state.current !== id) {
          this.decoded.delete(id!);
          this.state.preparing = false;
          this.emit();
          return;
        }
        let next = this.nextTrack();
        while (next) {
          const nextId = next.id;
          const buffer = await this.decode(next);
          if (this.state.current !== id) {
            this.decoded.delete(nextId);
            break;
          }
          if (buffer) break;
          next = this.nextTrack();
        }
        this.state.preparing = false;
        this.emit();
      });
    return this.serial;
  }
  private position(deck: Deck, now: number) {
    const elapsed = Math.max(0, now - deck.start);
    if (deck.prefix) {
      if (elapsed <= deck.prefix.duration) return interpolate(deck.prefix.map, elapsed);
      return deck.prefix.inputEnd + (elapsed - deck.prefix.duration);
    }
    return deck.offset + elapsed;
  }
  private timeAt(deck: Deck, position: number) {
    if (deck.prefix && position <= deck.prefix.inputEnd)
      return deck.start + interpolate(deck.prefix.map, position, true);
    if (deck.prefix) return deck.start + deck.prefix.duration + position - deck.prefix.inputEnd;
    return deck.start + position - deck.offset;
  }
  private makeDeck(t: Track, when: number, offset: number, prefix?: StretchedPrefix): Deck {
    const ctx = this.context(),
      original = this.decoded.get(t.id)!,
      gain = ctx.createGain(),
      eq = ctx.createBiquadFilter();
    eq.type = 'lowshelf';
    eq.frequency.value = 180;
    eq.connect(gain);
    gain.connect(this.master!);
    const analysis = t.analysis!;
    const level =
      this.state.mode === 'smart'
        ? loudnessLevel(analysis.rms, analysis.peak)
        : Math.min(1, 0.65 / Math.max(0.0001, analysis.peak));
    gain.gain.value = level;
    const deck: Deck = {
      id: t.id,
      sources: [],
      nodes: [eq, gain],
      gain,
      eq,
      start: when,
      end: when + original.duration - offset,
      offset,
      level,
      prefix,
    };
    const source = (buffer: AudioBuffer, start: number, seek: number, fade?: GainNode) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.connect(fade ?? eq);
      s.start(start, seek);
      deck.sources.push(s);
      return s;
    };
    if (prefix) {
      const processed = ctx.createBuffer(
        prefix.channels.length,
        prefix.channels[0].length,
        prefix.sampleRate,
      );
      prefix.channels.forEach((c, i) => processed.copyToChannel(c, i));
      const join = Math.min(0.04, prefix.duration / 4),
        tail = original.duration - prefix.inputEnd;
      const g = ctx.createGain();
      g.connect(eq);
      deck.nodes.push(g);
      source(processed, when, 0, g);
      if (tail > 0.001) {
        g.gain.setValueAtTime(1, when + prefix.duration - join);
        g.gain.linearRampToValueAtTime(0, when + prefix.duration);
        const h = ctx.createGain();
        h.gain.value = 0;
        h.connect(eq);
        h.gain.setValueAtTime(0, when + prefix.duration - join);
        h.gain.linearRampToValueAtTime(1, when + prefix.duration);
        deck.nodes.push(h);
        source(original, when + prefix.duration - join, Math.max(0, prefix.inputEnd - join), h);
      }
      deck.end = when + prefix.duration + Math.max(0, tail);
      prefix.channels = [];
    } else source(original, when, offset);
    return deck;
  }
  async play() {
    const ctx = this.context();
    await ctx.resume();
    if (this.state.playing) return;
    const generation = ++this.generation;
    await this.prepare();
    if (generation !== this.generation) return;
    const t = this.state.tracks.find((t) => t.id === this.state.current),
      buffer = t && this.decoded.get(t.id);
    if (!t || !buffer) {
      this.state.message = t?.error
        ? `${t.title}: ${t.error}`
        : 'Choose a playable file or add an unprotected WAV.';
      this.emit();
      return;
    }
    const offset = Math.min(this.state.position, Math.max(0, buffer.duration - 0.01));
    this.state.preparing = true;
    this.emit();
    const prepared = await this.prepareTransition(t, offset);
    this.state.preparing = false;
    this.emit();
    if (generation !== this.generation) return;
    this.stopSources();
    this.active = this.makeDeck(t, ctx.currentTime + 0.12, offset);
    this.state.playing = true;
    this.attachTransition(prepared, generation);
    this.emit();
    this.tick();
  }
  private async prepareTransition(current: Track, position: number) {
    const next = this.nextTrack(),
      buffer = next && this.decoded.get(next.id);
    if (!next || !buffer) return;
    let plan = planTransition(
      current.analysis!,
      next.analysis!,
      this.state.mode,
      this.state.crossfade,
      this.state.tempoLimit,
      position,
    );
    let prefix: StretchedPrefix | undefined;
    if (plan.smart) {
      try {
        prefix = await stretchPrefix(buffer, plan.incomingOffset, plan.rate, plan.duration);
      } catch {
        plan = {
          ...plan,
          smart: false,
          rate: 1,
          incomingOffset: next.analysis!.intro,
          reason: 'Crossfade · time stretching failed; reload to retry',
        };
      }
    }
    return { next, plan, prefix };
  }
  private attachTransition(
    prepared: Awaited<ReturnType<Player['prepareTransition']>>,
    generation: number,
  ) {
    if (!prepared || !this.active || generation !== this.generation) return;
    const { next, plan, prefix } = prepared;
    const ctx = this.context(),
      out = this.active;
    const start = this.timeAt(out, plan.start);
    if (start < ctx.currentTime + 0.04) {
      this.state.message =
        'The next track was not ready in time. Choose Next to continue, or use shorter files.';
      this.emit();
      return;
    }
    const incoming = this.makeDeck(next, start, plan.incomingOffset, prefix);
    this.scheduled = incoming;
    scheduleBlend(out.gain, incoming.gain, start, plan.duration, out.level, incoming.level);
    if (plan.smart) bassSwap(out.eq, incoming.eq, start, plan.duration);
    const end = start + plan.duration;
    out.sources.forEach((s) => {
      s.stop(end);
      s.onended = () => this.handoff(generation);
    });
    this.state.transition = { incoming: next.id, start, end, label: plan.reason };
  }
  private async scheduleNext(generation: number) {
    if (!this.active || this.scheduled || !this.state.playing) return;
    const current = this.state.tracks.find((t) => t.id === this.state.current);
    if (!current) return;
    const prepared = await this.prepareTransition(
      current,
      this.position(this.active, this.context().currentTime),
    );
    this.attachTransition(prepared, generation);
    this.emit();
  }
  private handoff(generation: number) {
    if (
      generation !== this.generation ||
      !this.state.playing ||
      !this.scheduled ||
      !this.state.transition ||
      this.context().currentTime < this.state.transition.end - 0.01
    )
      return;
    const next = this.scheduled;
    this.disposeDeck(this.active);
    this.active = next;
    this.scheduled = undefined;
    this.state.current = next.id;
    this.state.transition = null;
    this.state.position = this.position(next, this.context().currentTime);
    this.emit();
    void this.prepare().then(() => this.scheduleNext(generation));
  }
  private tick = () => {
    cancelAnimationFrame(this.frame);
    if (!this.state.playing || !this.active) return;
    const now = this.context().currentTime;
    if (this.state.transition && now >= this.state.transition.end) this.handoff(this.generation);
    if (this.active) this.state.position = this.position(this.active, now);
    if (this.active && now >= this.active.end && !this.scheduled) {
      this.state.playing = false;
      this.state.position = 0;
      this.stopSources();
      this.emit();
      return;
    }
    if (performance.now() - this.lastPublish > 65) {
      this.lastPublish = performance.now();
      this.emit();
    }
    this.frame = requestAnimationFrame(this.tick);
  };
  private disposeDeck(deck?: Deck) {
    if (!deck) return;
    deck.sources.forEach((s) => {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      s.disconnect();
    });
    deck.nodes.forEach((n) => n.disconnect());
  }
  private stopSources() {
    this.disposeDeck(this.active);
    this.disposeDeck(this.scheduled);
    this.active = undefined;
    this.scheduled = undefined;
    this.state.transition = null;
    cancelAnimationFrame(this.frame);
  }
  pause() {
    if (this.state.playing && this.active)
      this.state.position = this.position(this.active, this.context().currentTime);
    ++this.generation;
    this.stopSources();
    this.state.playing = false;
    this.emit();
  }
  async seek(position: number) {
    const was = this.state.playing;
    this.pause();
    this.state.position = Math.max(
      0,
      Math.min(position, this.state.tracks.find((t) => t.id === this.state.current)?.duration ?? 0),
    );
    this.emit();
    if (was) await this.play();
  }
  async select(id: string) {
    this.pause();
    this.state.current = id;
    this.state.position = 0;
    this.state.message = '';
    this.emit();
    await this.play();
  }
  async next() {
    const next = this.nextTrack();
    if (next) await this.select(next.id);
    else {
      this.pause();
      this.state.message = 'End of queue. Add music or choose a track.';
      this.emit();
    }
  }
  async previous() {
    if (this.state.position > 3) return this.seek(0);
    const i = this.state.tracks.findIndex((t) => t.id === this.state.current);
    if (i > 0) await this.select(this.state.tracks[i - 1].id);
    else await this.seek(0);
  }
  setVolume(volume: number) {
    this.state.volume = Math.max(0, Math.min(1, volume));
    if (this.master)
      this.master.gain.setTargetAtTime(this.state.volume, this.context().currentTime, 0.02);
    this.emit();
  }
  async settings(settings: Partial<Pick<PlayerState, 'mode' | 'crossfade' | 'tempoLimit'>>) {
    const was = this.state.playing;
    this.pause();
    Object.assign(this.state, settings);
    this.emit();
    if (was) await this.play();
  }
  async reorder(from: number, to: number) {
    if (
      from === to ||
      from < 0 ||
      to < 0 ||
      from >= this.state.tracks.length ||
      to >= this.state.tracks.length
    )
      return;
    const was = this.state.playing;
    this.pause();
    const [track] = this.state.tracks.splice(from, 1);
    this.state.tracks.splice(to, 0, track);
    this.emit();
    await this.prepare();
    if (was) await this.play();
  }
  async shuffle() {
    const current = this.state.current,
      was = this.state.playing;
    this.pause();
    const selected = this.state.tracks.find((t) => t.id === current),
      others = this.state.tracks.filter((t) => t.id !== current);
    for (let i = others.length - 1; i > 0; i--) {
      const random = new Uint32Array(1);
      crypto.getRandomValues(random);
      const j = random[0] % (i + 1);
      [others[i], others[j]] = [others[j], others[i]];
    }
    this.state.tracks = selected ? [selected, ...others] : others;
    this.emit();
    await this.prepare();
    if (was) await this.play();
  }
  async remove(id: string) {
    const was = this.state.playing;
    this.pause();
    const i = this.state.tracks.findIndex((t) => t.id === id);
    if (i < 0) return;
    const [removed] = this.state.tracks.splice(i, 1);
    if (removed.art) URL.revokeObjectURL(removed.art);
    this.decoded.delete(id);
    if (id === this.state.current) {
      this.state.current = this.state.tracks[Math.min(i, this.state.tracks.length - 1)]?.id ?? null;
      this.state.position = 0;
    }
    this.emit();
    await this.prepare();
    if (was && this.state.current) await this.play();
  }
  dismissMessage() {
    this.state.message = '';
    this.emit();
  }
  notify(message: string) {
    this.state.message = message;
    this.emit();
  }
  private decodedBytes() {
    return [...this.decoded.values()].reduce((n, b) => n + b.length * b.numberOfChannels * 4, 0);
  }
  diagnostics() {
    return {
      decodedTracks: this.decoded.size,
      decodedBytes: this.decodedBytes(),
      peakDecodedBytes: this.peakDecodedBytes,
      contextState: this.ctx?.state,
      scheduledStart: this.scheduled?.start,
      audioTime: this.ctx?.currentTime ?? 0,
      transition: this.state.transition,
    };
  }
  deckPosition(id: string) {
    const deck =
      this.active?.id === id ? this.active : this.scheduled?.id === id ? this.scheduled : undefined;
    return deck ? this.position(deck, this.context().currentTime) : 0;
  }
}
export const player = new Player();
