import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { player } from './audio/engine';
import { bindMediaSession } from './audio/media-session';
if ('mediaSession' in navigator) bindMediaSession(player, navigator.mediaSession);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/sw.js')
      .catch(() =>
        player.notify(
          'Offline setup failed. Reload while online to retry; music playback is still available.',
        ),
      );
  });
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
