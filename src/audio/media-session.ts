import type { Player } from './engine';
export function bindMediaSession(
  player: Pick<Player, 'snapshot' | 'subscribe' | 'play' | 'pause' | 'next' | 'previous' | 'seek'>,
  session: MediaSession,
) {
  const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
    play: () => {
      void player.play();
    },
    pause: () => player.pause(),
    previoustrack: () => {
      void player.previous();
    },
    nexttrack: () => {
      void player.next();
    },
    seekto: (d) => {
      if (d.seekTime !== undefined) void player.seek(d.seekTime);
    },
    seekbackward: (d) => {
      void player.seek(player.snapshot().position - (d.seekOffset ?? 10));
    },
    seekforward: (d) => {
      void player.seek(player.snapshot().position + (d.seekOffset ?? 10));
    },
    stop: () => {
      player.pause();
      void player.seek(0);
    },
  };
  for (const [action, handler] of Object.entries(handlers))
    try {
      session.setActionHandler(action as MediaSessionAction, handler!);
    } catch {
      /* This OS/browser does not expose that action. */
    }
  let key = '',
    lastPositionUpdate = 0;
  const update = () => {
    const s = player.snapshot(),
      t = s.tracks.find((t) => t.id === s.current),
      nextKey = t ? `${t.id}|${t.title}|${t.artist}|${t.art}` : '';
    if (key !== nextKey) {
      key = nextKey;
      session.metadata = t
        ? new MediaMetadata({
            title: t.title,
            artist: t.artist,
            album: 'Local library',
            artwork: t.art ? [{ src: t.art }] : [],
          })
        : null;
    }
    session.playbackState = s.playing ? 'playing' : t ? 'paused' : 'none';
    if (
      t?.duration &&
      session.setPositionState &&
      (performance.now() - lastPositionUpdate > 1000 || !s.playing)
    ) {
      lastPositionUpdate = performance.now();
      try {
        session.setPositionState({
          duration: t.duration,
          position: Math.max(0, Math.min(s.position, t.duration)),
          playbackRate: 1,
        });
      } catch {
        /* Optional position reporting: playback is unaffected. */
      }
    }
  };
  update();
  const unsubscribe = player.subscribe(update);
  return () => {
    unsubscribe();
    for (const action of Object.keys(handlers))
      try {
        session.setActionHandler(action as MediaSessionAction, null);
      } catch {
        /* Unsupported action */
      }
  };
}
