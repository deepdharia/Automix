import { useEffect, useRef, type CSSProperties } from 'react';
import type { Track } from '../audio/types';
import { player } from '../audio/engine';
export function trackHue(title: string) {
  return [...title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 17) % 360;
}
export function Artwork({ track, className = '' }: { track?: Track; className?: string }) {
  const hue = trackHue(track?.title ?? 'automix');
  return (
    <div className={`artwork ${className}`} style={{ '--art-hue': hue } as CSSProperties}>
      {track?.art ? (
        <img src={track.art} alt="" draggable={false} />
      ) : (
        <>
          <div className="art-orbit" />
          <div className="art-disc" />
          <span className="art-caption">{track ? 'LOCAL / ORIGINAL' : 'AM / 01'}</span>
        </>
      )}
    </div>
  );
}
export function DeckArtwork({ outgoing, incoming }: { outgoing?: Track; incoming?: Track }) {
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = () => {
      const { audioTime, transition } = player.diagnostics();
      const progress =
        transition && transition.end > transition.start
          ? Math.min(
              1,
              Math.max(0, (audioTime - transition.start) / (transition.end - transition.start)),
            )
          : 0;
      if (overlay.current)
        overlay.current.style.opacity = String(reduced ? (progress > 0.5 ? 1 : 0) : progress);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [outgoing?.id, incoming?.id]);
  return (
    <div className="deck-artwork">
      <Artwork track={outgoing} />
      <div ref={overlay} className="incoming-art">
        {incoming && <Artwork track={incoming} />}
      </div>
    </div>
  );
}
export async function accentFromArt(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0, 8, 8);
  const data = ctx.getImageData(0, 0, 8, 8).data;
  let r = 0,
    g = 0,
    b = 0;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  return {
    ambient: `rgb(${Math.round(r / 64)} ${Math.round(g / 64)} ${Math.round(b / 64)})`,
    accent: `rgb(${Math.round((r / 64) * 0.3 + 178)} ${Math.round((g / 64) * 0.3 + 178)} ${Math.round((b / 64) * 0.3 + 178)})`,
  };
}
