import { test, expect, vi } from 'vitest';
import { bindMediaSession } from '../../src/audio/media-session';
test('MOCK MediaSession action routing (does not test physical lock-screen/headphone controls)', () => {
  const handlers = new Map<string, MediaSessionActionHandler>(),
    mockSession = {
      setActionHandler: (action: string, handler: MediaSessionActionHandler) =>
        handlers.set(action, handler),
    } as unknown as MediaSession;
  const mockPlayer = {
    snapshot: () => ({ tracks: [], playing: false, position: 20 }),
    subscribe: () => () => {},
    play: vi.fn(),
    pause: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
    seek: vi.fn(),
  };
  bindMediaSession(mockPlayer as unknown as Parameters<typeof bindMediaSession>[0], mockSession);
  handlers.get('nexttrack')!({ action: 'nexttrack' });
  handlers.get('seekto')!({ action: 'seekto', seekTime: 7 });
  handlers.get('seekbackward')!({ action: 'seekbackward', seekOffset: 4 });
  expect(mockPlayer.next).toHaveBeenCalledOnce();
  expect(mockPlayer.seek).toHaveBeenNthCalledWith(1, 7);
  expect(mockPlayer.seek).toHaveBeenNthCalledWith(2, 16);
});
