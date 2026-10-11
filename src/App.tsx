import { useRef, useSyncExternalStore } from 'react';
import { player } from './audio/engine';
export function App() {
  const s = useSyncExternalStore(player.subscribe, player.snapshot);
  const input = useRef<HTMLInputElement>(null);
  const current = s.tracks.find(t => t.id === s.current);
  return <main onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void player.add([...e.dataTransfer.files]); }}>
    <header><h1>Automix<span> / local listening</span></h1>{s.tracks.length > 0 && <button onClick={() => input.current?.click()}>Add music</button>}</header>
    <input hidden type="file" multiple ref={input} accept="audio/*,.mp3,.m4a,.aac,.flac,.wav,.ogg" aria-label="Audio files" onChange={e => { void player.add([...e.target.files!]); e.target.value = ''; }} />
    {!s.tracks.length ? <section className="empty"><div className="record">♫</div><h2>Your music. In motion.</h2><p>Add your audio files to start listening.</p><button className="primary" onClick={() => input.current?.click()}>Add music</button></section> : <>
      <section className="playing"><p>NOW PLAYING</p><div className="record">♫</div><h2>{current?.title}</h2><p>{current?.artist}</p><input aria-label="Seek" type="range" min="0" max={current?.duration ?? 0} step=".1" value={Math.min(s.position, current?.duration ?? 0)} onChange={e => void player.seek(Number(e.target.value))}/><div className="controls"><button aria-label="Previous" onClick={() => void player.previous()}>⏮</button><button className="primary" aria-label={s.playing ? 'Pause' : 'Play'} onClick={() => s.playing ? player.pause() : void player.play()}>{s.playing ? 'Ⅱ' : '▶'}</button><button aria-label="Next" onClick={() => void player.next()}>⏭</button><label>Volume<input aria-label="Volume" type="range" min="0" max="1" step=".01" value={s.volume} onChange={e => player.setVolume(Number(e.target.value))}/></label></div></section>
      <section className="queue"><h2>Up next <small>{s.tracks.length} tracks</small></h2>{s.tracks.map((t,i) => <div className="queue-item" key={t.id} draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(i))} onDragOver={e => e.preventDefault()} onDrop={e => { e.stopPropagation(); e.preventDefault(); void player.reorder(Number(e.dataTransfer.getData('text/plain')), i); }}><button className="track-title" onClick={() => void player.select(t.id)}>{t.title}<small>{t.error ?? t.status}</small></button><button aria-label={`Move ${t.title} up`} disabled={i === 0} onClick={() => void player.reorder(i, i-1)}>↑</button><button aria-label={`Remove ${t.title}`} onClick={() => void player.remove(t.id)}>×</button></div>)}</section>
      <section className="settings"><label>Mix mode<select aria-label="Mix mode" value={s.mode} onChange={e => void player.settings({mode:e.target.value as 'off'|'crossfade'})}><option value="off">Off · gapless</option><option value="crossfade">Crossfade</option></select></label><label>Crossfade seconds<input aria-label="Crossfade seconds" type="range" min="1" max="16" value={s.crossfade} onChange={e=>void player.settings({crossfade:Number(e.target.value)})}/>{s.crossfade}s</label><p>{s.transition?.label}</p></section>
    </>}
    <p role="status">{s.message || (s.preparing ? 'Preparing audio…' : '')}</p>
  </main>;
}
