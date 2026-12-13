import { registerSW } from 'virtual:pwa-register';

const updateSW = registerSW({
  onNeedRefresh() {
    // Auto-apply updates so drivers always get the latest app shell.
    updateSW(true).catch((err) => console.error('PWA update failed:', err));
  },
  onOfflineReady() {
    console.info('TripTrack is ready for offline use.');
  },
});

export {};
