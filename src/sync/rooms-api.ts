// The family's Play together rooms on the sync server: list them, make one, and the address of a
// room's WebSocket. A server without rooms (an older Worker) answers 404, so `list` returns null
// and the app hides Play together.
export interface RoomEntry {
  code: string;
  makerName: string;
  humans: number;
  phase: 'lobby' | 'playing' | 'done';
  /** Which game a two-player table is for (missing = the card game). */
  game?: string;
}

/** Card game rooms, or two-player tables. */
export type ListName = 'rooms' | 'tables';

export interface RoomsApi {
  /** The open rooms, or null when rooms aren't available (offline or an older server). */
  list(family: string, which?: ListName): Promise<RoomEntry[] | null>;
  make(family: string, makerName: string, game?: string): Promise<{ room: string } | { error: string }>;
  socketUrl(family: string, room: string, path?: 'room' | 'table'): string;
}

export function roomsApi(baseUrl: string, fetcher: typeof fetch = (...a) => fetch(...a)): RoomsApi {
  const root = baseUrl.replace(/\/$/, '');
  const rooms = (family: string, which: ListName = 'rooms') => `${root}/v1/family/${encodeURIComponent(family)}/${which}`;
  return {
    async list(family, which) {
      try {
        const res = await fetcher(rooms(family, which), { cache: 'no-store' });
        if (!res.ok) return null;
        const body = (await res.json()) as { rooms?: RoomEntry[] };
        return Array.isArray(body.rooms) ? body.rooms.map(({ code, makerName, humans, phase, game }) => ({ code, makerName, humans, phase, ...(game ? { game } : {}) })) : null;
      } catch {
        return null;
      }
    },
    async make(family, makerName, game) {
      try {
        const res = await fetcher(rooms(family, game ? 'tables' : 'rooms'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ makerName, ...(game ? { game } : {}) }),
        });
        const body = (await res.json().catch(() => ({}))) as { room?: string; error?: string };
        return res.ok && body.room ? { room: body.room } : { error: body.error ?? `http-${res.status}` };
      } catch {
        return { error: 'offline' };
      }
    },
    socketUrl(family, room, path = 'room') {
      return `${root.replace(/^http/, 'ws')}/v1/family/${encodeURIComponent(family)}/${path}/${encodeURIComponent(room)}`;
    },
  };
}
