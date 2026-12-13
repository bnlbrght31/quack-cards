import { emptySave, parseSave, serializeSave, type SaveData } from './save';

const KEY = 'qk-save-v1';

/** Minimal key-value storage, so tests (or IndexedDB later) can stand in for localStorage. */
export interface KeyValue {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

/** localStorage, wrapped so a blocked or full store never breaks the game. */
export const localKeyValue: KeyValue = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode or storage full: the game keeps working, it just won't remember.
    }
  },
};

/** The one copy of the save data in memory, written through to storage on every change. */
export class SaveStore {
  data: SaveData;

  constructor(private kv: KeyValue = localKeyValue) {
    // The device id lives in its own key (never synced); the save carries a copy while loaded.
    this.data = { ...parseSave(kv.get(KEY)), deviceId: deviceId(kv) };
  }

  private listeners = new Set<() => void>();

  update(change: (save: SaveData) => SaveData): SaveData {
    const before = this.data;
    this.data = change(this.data);
    if (this.data === before) return this.data;
    this.kv.set(KEY, serializeSave(this.data));
    for (const fn of this.listeners) fn();
    return this.data;
  }

  /** Called after every saved change (syncing listens). Returns a function that stops it. */
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  reset(): void {
    this.update(() => ({ ...emptySave(), deviceId: this.data.deviceId }));
  }
}

const DEVICE_KEY = 'qk-device-id';

/**
 * This device's own id, kept outside the save so syncing never copies it. Per-device counters
 * (coins earned, wins) are filed under it.
 */
export function deviceId(kv: KeyValue = localKeyValue, make: () => string = randomId): string {
  const have = kv.get(DEVICE_KEY);
  if (have) return have;
  const id = make();
  kv.set(DEVICE_KEY, id);
  return id;
}

function randomId(): string {
  try {
    if (crypto.randomUUID) return `d-${crypto.randomUUID()}`;
  } catch {
    // fall through (no https on the phone-on-Wi-Fi dev setup)
  }
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Ask the browser not to clear our storage. Safari can wipe site data that hasn't been used
 * for a while unless the game is installed to the Home Screen .
 */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Not supported: nothing to do.
  }
}
