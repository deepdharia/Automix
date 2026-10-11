import { useEffect, useRef } from 'react';
import type { Track } from '../audio/types';
import { player } from '../audio/engine';
import { beatsInRange, planTransition } from '../audio/planner';
export function Visualizer({ outgoing, incoming }: { outgoing?: Track; incoming?: Track }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let frame = 0,
      last = 0;
    const el = canvas.current!,
      ctx = el.getContext('2d')!,
      reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      if (document.hidden || performance.now() - last < (reduced ? 200 : 16)) return;
      last = performance.now();
      const width = el.clientWidth,
        height = el.clientHeight,
        dpr = Math.min(2, devicePixelRatio);
      if (el.width !== width * dpr || el.height !== height * dpr) {
        el.width = width * dpr;
        el.height = height * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const state = player.snapshot(),
        diagnostics = player.diagnostics();
      const plan =
        outgoing?.analysis && incoming?.analysis
          ? planTransition(
              outgoing.analysis,
              incoming.analysis,
              state.mode,
              state.crossfade,
              state.tempoLimit,
            )
          : undefined;
      [outgoing, incoming].forEach((track, deck) => {
        const top = deck * 92,
          mid = top + 38,
          a = track?.analysis,
          color = deck === 0 ? '#c9b7ff' : '#8adad0';
        if (!a) {
          ctx.fillStyle = '#a7acc1';
          ctx.font = '12px system-ui';
          ctx.fillText(track ? 'Analysis pending' : 'Add another track to blend', 16, mid);
          return;
        }
        const position = player.deckPosition(track!.id);
        const duration = a.duration;
        const x = (t: number) => (t / Math.max(0.01, duration)) * (width - 24) + 12;
        ctx.strokeStyle = '#34394e';
        ctx.beginPath();
        ctx.moveTo(12, mid);
        ctx.lineTo(width - 12, mid);
        ctx.stroke();
        if (a.bpm) {
          for (const beat of beatsInRange(a.firstBeat, a.bpm, 0, duration)) {
            const at = x(beat);
            ctx.strokeStyle =
              Math.abs(
                (beat - a.firstBeat) / (240 / a.bpm) -
                  Math.round((beat - a.firstBeat) / (240 / a.bpm)),
              ) < 0.01
                ? '#596179'
                : '#292e40';
            ctx.beginPath();
            ctx.moveTo(at, top + 7);
            ctx.lineTo(at, top + 69);
            ctx.stroke();
          }
        }
        ctx.fillStyle = color;
        const max = Math.max(...a.waveform, 0.01);
        a.waveform.forEach((v, i) => {
          const at = 12 + (i / 240) * (width - 24),
            h = Math.max(1, (v / max) * 24);
          ctx.globalAlpha = (i / 240) * duration <= position ? 0.95 : 0.38;
          ctx.fillRect(at, mid - h, Math.max(1, (width - 24) / 240 - 1), h * 2);
        });
        ctx.globalAlpha = 1;
        if (plan) {
          const point = deck === 0 ? plan.start : plan.incomingOffset;
          ctx.fillStyle = color;
          ctx.fillRect(x(point), top + 5, 2, 66);
          ctx.font = '10px system-ui';
          ctx.fillText(
            deck === 0 ? 'BLEND' : 'ENTRY',
            Math.min(width - 46, x(point) + 4),
            top + 83,
          );
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x(position), top + 4, 1.5, 66);
      });
      const analyser = player.analyser;
      const spectrum = new Uint8Array(128);
      if (analyser) analyser.getByteFrequencyData(spectrum);
      const y = 202;
      for (let i = 0; i < 48; i++) {
        const h = (spectrum[Math.floor((i * 128) / 48)] / 255) * 42;
        ctx.fillStyle = i < 24 ? '#c9b7ff' : '#8adad0';
        ctx.globalAlpha = 0.7;
        ctx.fillRect(
          12 + (i * (width - 24)) / 48,
          y + 44 - h,
          Math.max(1, (width - 24) / 48 - 3),
          h,
        );
      }
      ctx.globalAlpha = 1;
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [outgoing?.id, outgoing?.analysis, incoming?.id, incoming?.analysis]);
  return (
    <canvas
      ref={canvas}
      className="visualizer"
      role="img"
      aria-label="Two-deck waveform, beat grids, blend markers, playheads, and live audio spectrum"
    />
  );
}
