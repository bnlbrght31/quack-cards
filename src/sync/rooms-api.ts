// The family's Play together rooms on the sync server: list them, make one, and the address of a
// room's WebSocket. A server without rooms (an older Worker) answers 404, so `list` returns null
// and the app hides Play together.
export interface RoomEntry {
  code: string;
  makerName: string;
  humans: number;
  phase: 'lobby' | 'playing' | 'done';
}

export interface RoomsApi {
  /** The open rooms, or null when rooms aren't available (offline or an older server). */
  list(family: string): Promise<RoomEntry[] | null>;
  make(family: string, makerName: string): Promise<{ room: string } | { error: string }>;
  socketUrl(family: string, room: string): string;
}

export function roomsApi(baseUrl: string, fetcher: typeof fetch = (...a) => fetch(...a)): RoomsApi {
  const root = baseUrl.replace(/\/$/, '');
  const rooms = (family: string) => `${root}/v1/family/${encodeURIComponent(family)}/rooms`;
  return {
    async list(family) {
      try {
        const res = await fetcher(rooms(family), { cache: 'no-store' });
        if (!res.ok) return null;
        const body = (await res.json()) as { rooms?: RoomEntry[] };
        return Array.isArray(body.rooms) ? body.rooms.map(({ code, makerName, humans, phase }) => ({ code, makerName, humans, phase })) : null;
      } catch {
        return null;
      }
    },
    async make(family, makerName) {
      try {
        const res = await fetcher(rooms(family), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ makerName }),
        });
        const body = (await res.json().catch(() => ({}))) as { room?: string; error?: string };
        return res.ok && body.room ? { room: body.room } : { error: body.error ?? `http-${res.status}` };
      } catch {
        return { error: 'offline' };
      }
    },
    socketUrl(family, room) {
      return `${root.replace(/^http/, 'ws')}/v1/family/${encodeURIComponent(family)}/room/${encodeURIComponent(room)}`;
    },
  };
}
