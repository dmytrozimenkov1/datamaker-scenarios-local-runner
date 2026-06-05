import type { DatamakerApi } from '../preload/preload';

declare global {
  interface Window {
    api: DatamakerApi;
  }
}

export {};
