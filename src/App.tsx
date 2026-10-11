import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { player } from './audio/engine';
import { Artwork, DeckArtwork, accentFromArt, trackHue } from './components/Artwork';
import { Icon } from './components/Icon';
import { Visualizer } from './components/Visualizer';
import type { MixMode } from './audio/types';
const time = (value: number) =>
  `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
export function App() {
  const s = useSyncExternalStore(player.subscribe, player.snapshot),
    input = useRef<HTMLInputElement>(null),
    [dragging, setDragging] = useState(false),
    [accent, setAccent] = useState<{ ambient: string; accent: string } | null>(null),
    [queueOpen, setQueueOpen] = useState(true);
  const current = s.tracks.find((t) => t.id === s.current),
    index = s.tracks.findIndex((t) => t.id === s.current),
    next =
      s.tracks.find((t) => t.id === s.transition?.incoming) ??
      s.tracks.slice(index + 1).find((t) => t.status !== 'failed');
  useEffect(() => {
    let active = true;
    setAccent(null);
    if (current?.art)
      void accentFromArt(current.art)
        .then((color) => {
          if (active) setAccent(color);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [current?.art]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        /INPUT|SELECT|TEXTAREA|BUTTON|SUMMARY/.test(e.target.tagName)
      )
        return;
      if (e.code === 'Space') {
        e.preventDefault();
        s.playing ? player.pause() : void player.play();
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        void player.seek(s.position + 5);
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void player.seek(s.position - 5);
      }
      if (e.key.toLowerCase() === 'n') void player.next();
      if (e.key.toLowerCase() === 'p') void player.previous();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [s.playing, s.position]);
  return (
    <main
      style={
        {
          '--accent': accent?.accent || '#cbbbff',
          '--ambient': accent?.ambient || `hsl(${trackHue(current?.title ?? 'automix')} 45% 45%)`,
        } as CSSProperties
      }
      className={dragging ? 'dragging' : ''}
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes('Files')) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files.length) void player.add([...e.dataTransfer.files]);
      }}
    >
      <header>
        <a className="brand" href="/" aria-label="Automix Player home">
          <span className="brand-mark">
            <Icon name="wave" />
          </span>
          automix<span className="brand-tag">PLAYER</span>
        </a>
        <div className="header-actions">
          <span className="local-label">
            <span /> Local library
          </span>
          {s.tracks.length > 0 && (
            <button className="add-button" onClick={() => input.current?.click()}>
              <Icon name="plus" />
              Add music
            </button>
          )}
        </div>
      </header>
      <input
        hidden
        type="file"
        multiple
        ref={input}
        accept="audio/*,.mp3,.m4a,.aac,.flac,.wav,.ogg"
        aria-label="Audio files"
        onChange={(e) => {
          if (e.target.files) void player.add([...e.target.files]);
          e.target.value = '';
        }}
      />
      {dragging && (
        <div className="drop-overlay">
          <Icon name="plus" />
          <strong>Drop your music here</strong>
        </div>
      )}
      {!s.tracks.length ? (
        <section className="empty">
          <div className="eyebrow">YOUR COLLECTION. A CONTINUOUS FLOW.</div>
          <Artwork />
          <h1>
            Your music.
            <br />
            <em>In motion.</em>
          </h1>
          <p>Add your audio files to start listening.</p>
          <button className="primary" onClick={() => input.current?.click()}>
            <Icon name="plus" />
            Add music
          </button>
          <small>Files stay on your device. No account needed.</small>
        </section>
      ) : (
        <>
          <div className="section-intro">
            <div>
              <span className="eyebrow">THE LISTENING ROOM</span>
              <h1>Let the music flow.</h1>
            </div>
            <button
              className="quiet"
              aria-expanded={queueOpen}
              onClick={() => setQueueOpen(!queueOpen)}
            >
              {queueOpen ? 'Hide queue' : 'Show queue'}{' '}
              <span className="count">{s.tracks.length}</span>
            </button>
          </div>
          <div className={`player-layout ${queueOpen ? '' : 'queue-hidden'}`}>
            <div className="listening-column">
              <section className="playing card">
                <div className="now-label">
                  <span className={`status-dot ${s.playing ? 'live' : ''}`} />
                  {s.preparing ? 'PREPARING AUDIO' : s.playing ? 'NOW PLAYING' : 'READY TO PLAY'}
                  <span className="file-type">
                    {current?.file.name.split('.').at(-1)?.toUpperCase()}
                  </span>
                </div>
                <DeckArtwork outgoing={current} incoming={next} />
                <div className="track-info">
                  <h2>{current?.title}</h2>
                  <p>{current?.artist}</p>
                </div>
                <div className="timeline">
                  <input
                    aria-label="Seek"
                    aria-valuetext={`${time(s.position)} of ${time(current?.duration ?? 0)}`}
                    type="range"
                    min="0"
                    max={current?.duration ?? 0}
                    step=".1"
                    value={Math.min(s.position, current?.duration ?? 0)}
                    disabled={!current?.duration}
                    onChange={(e) => void player.seek(Number(e.target.value))}
                  />
                  <div>
                    <span>{time(s.position)}</span>
                    <span>{time(current?.duration ?? 0)}</span>
                  </div>
                </div>
                <div className="controls">
                  <button
                    className="icon-button quiet"
                    aria-label="Shuffle queue"
                    onClick={() => void player.shuffle()}
                  >
                    <Icon name="shuffle" />
                  </button>
                  <button
                    className="icon-button quiet"
                    aria-label="Previous"
                    onClick={() => void player.previous()}
                  >
                    <Icon name="previous" />
                  </button>
                  <button
                    className={`play-button ${s.playing ? 'is-playing' : ''}`}
                    aria-label={s.playing ? 'Pause' : 'Play'}
                    onClick={() => (s.playing ? player.pause() : void player.play())}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path className="play-glyph" d="M8 4 20 12 8 20Z" />
                      <g className="pause-glyph">
                        <rect x="7" y="5" width="4" height="14" rx="1" />
                        <rect x="14" y="5" width="4" height="14" rx="1" />
                      </g>
                    </svg>
                  </button>
                  <button
                    className="icon-button quiet"
                    aria-label="Next"
                    onClick={() => void player.next()}
                  >
                    <Icon name="next" />
                  </button>
                  <label className="volume-control">
                    <Icon name="volume" />
                    <input
                      aria-label="Volume"
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={s.volume}
                      onChange={(e) => player.setVolume(Number(e.target.value))}
                    />
                  </label>
                </div>
              </section>
              <section className="mix-card card">
                <div className="card-heading">
                  <div>
                    <span className="eyebrow">BETWEEN THE TRACKS</span>
                    <h2>Transition studio</h2>
                  </div>
                  <span className="mode-pill">
                    {s.mode === 'smart'
                      ? 'Smart Automix'
                      : s.mode === 'crossfade'
                        ? 'Crossfade'
                        : 'Gapless'}
                  </span>
                </div>
                <div className="deck-label">
                  <span>
                    <b>A</b> {current?.title}
                  </span>
                  <small>
                    {current?.analysis?.bpm
                      ? `${current.analysis.bpm.toFixed(1)} BPM · estimated`
                      : 'No reliable beat grid'}
                  </small>
                </div>
                <Visualizer outgoing={current} incoming={next} />
                <div className="incoming-label">
                  <span>
                    <b>B</b> {next?.title ?? 'No next track'}
                  </span>
                  <small>
                    {next?.analysis?.bpm
                      ? `${next.analysis.bpm.toFixed(1)} BPM · estimated`
                      : next
                        ? 'Analysis pending / no beat grid'
                        : ''}
                  </small>
                </div>
                <div className="transition-caption">
                  <span className="status-dot" />
                  <span>
                    {s.transition?.label ??
                      (s.mode === 'smart'
                        ? 'Beat matching when confidence allows. Otherwise, crossfade.'
                        : 'Add a next track and press Play to schedule a transition.')}
                  </span>
                </div>
                {s.transition && (
                  <div
                    className="blend-progress"
                    role="progressbar"
                    aria-label="Blend progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(
                      Math.max(
                        0,
                        Math.min(
                          1,
                          (player.diagnostics().audioTime - s.transition.start) /
                            Math.max(0.001, s.transition.end - s.transition.start),
                        ),
                      ) * 100,
                    )}
                  >
                    <span
                      style={{
                        transform: `scaleX(${Math.max(0, Math.min(1, (player.diagnostics().audioTime - s.transition.start) / Math.max(0.001, s.transition.end - s.transition.start)))})`,
                      }}
                    />
                  </div>
                )}
              </section>
            </div>
            <aside className={`queue-column ${queueOpen ? 'open' : ''}`}>
              <section className="queue card">
                <div className="card-heading">
                  <h2>
                    Play queue <small>{s.tracks.length} tracks</small>
                  </h2>
                  <span className="eyebrow">DRAG TO REORDER</span>
                </div>
                <div className="queue-scroll">
                  {s.tracks.map((t, i) => (
                    <div
                      className={`queue-item ${t.id === s.current ? 'current' : ''}`}
                      key={t.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const data = e.dataTransfer.getData('text/plain');
                        if (data) void player.reorder(Number(data), i);
                      }}
                    >
                      <span className="queue-number">
                        {t.id === s.current ? <Icon name="wave" /> : String(i + 1).padStart(2, '0')}
                      </span>
                      <Artwork track={t} className="queue-art" />
                      <button
                        className="track-title"
                        aria-current={t.id === s.current ? 'true' : undefined}
                        onClick={() => void player.select(t.id)}
                      >
                        <span>{t.title}</span>
                        <small>
                          {t.status === 'analyzing'
                            ? `Analyzing · ${Math.round(t.progress * 100)}%`
                            : t.status === 'waiting'
                              ? 'Waiting · prepares when next'
                              : t.status === 'failed'
                                ? 'Failed · select for details'
                                : `${t.artist} · Ready`}
                        </small>
                        {t.status === 'analyzing' && (
                          <progress
                            aria-label={`Analysis progress for ${t.title}`}
                            max="1"
                            value={t.progress}
                          />
                        )}
                      </button>
                      <div className="queue-actions">
                        <button
                          className="quiet icon-button"
                          aria-label={`Move ${t.title} up`}
                          disabled={i === 0}
                          onClick={() => void player.reorder(i, i - 1)}
                        >
                          <Icon name="up" />
                        </button>
                        <button
                          className="quiet icon-button"
                          aria-label={`Move ${t.title} down`}
                          disabled={i === s.tracks.length - 1}
                          onClick={() => void player.reorder(i, i + 1)}
                        >
                          <Icon name="down" />
                        </button>
                        <button
                          className="quiet icon-button"
                          aria-label={`Remove ${t.title}`}
                          onClick={() => void player.remove(t.id)}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="settings card">
                <div className="card-heading">
                  <h2>Make it your mix</h2>
                  <Icon name="wave" />
                </div>
                <label>
                  Mix mode
                  <select
                    aria-label="Mix mode"
                    value={s.mode}
                    onChange={(e) => void player.settings({ mode: e.target.value as MixMode })}
                  >
                    <option value="off">Off · gapless</option>
                    <option value="crossfade">Crossfade</option>
                    <option value="smart">Smart Automix</option>
                  </select>
                </label>
                <label>
                  Crossfade length <span>{s.crossfade} seconds</span>
                  <input
                    aria-label="Crossfade seconds"
                    type="range"
                    min="1"
                    max="16"
                    value={s.crossfade}
                    onChange={(e) => void player.settings({ crossfade: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Tempo match limit <span>±{s.tempoLimit}%</span>
                  <input
                    aria-label="Tempo match limit"
                    type="range"
                    min="1"
                    max="16"
                    value={s.tempoLimit}
                    onChange={(e) => void player.settings({ tempoLimit: Number(e.target.value) })}
                  />
                </label>
                <p>{s.transition?.label ?? 'Settings apply immediately.'}</p>
                <details>
                  <summary>About this mix</summary>
                  <p>
                    Smart Automix estimates a steady 4/4 beat grid. Live drums, unusual rhythms, and
                    ambiguous downbeats can fall back to crossfade. Off joins decoded audio exactly;
                    recorded silence remains.
                  </p>
                  <p>
                    Space: play/pause · ←/→: seek 5s · N/P: next/previous. Use the queue arrows for
                    keyboard reordering.
                  </p>
                </details>
              </section>
            </aside>
          </div>
        </>
      )}
      <div className={`notice ${s.message ? 'visible' : ''}`}>
        <p role="status">{s.message}</p>
        {s.message && (
          <button
            className="quiet icon-button"
            aria-label="Dismiss message"
            onClick={() => player.dismissMessage()}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <footer>
        <span>Made for the music you own.</span>
        <span>Local files · On-device analysis</span>
      </footer>
    </main>
  );
}
