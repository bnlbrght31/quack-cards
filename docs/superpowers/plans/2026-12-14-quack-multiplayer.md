# Quack! Play Together Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 2–4 family devices play one Quack! game through a room on the sync server, with bots in the empty seats.

**Architecture:** A new `RoomObject` Durable Object on the Plushie Blast Worker runs the game with a copy of Quack!'s engine and talks to phones over hibernatable WebSockets. Its timers (bots, the 10 s turn, the 3:00 clock, the Quack! window) run on DO alarms. The family object keeps the list of open rooms. The app gets a remote mode for `Table`, plus a Play together screen and a lobby.

**Tech Stack:** Cloudflare Workers + SQLite-backed Durable Objects (free plan), TypeScript, Vitest, Vite PWA.

**Spec:** `docs/superpowers/specs/2026-12-13-quack-multiplayer-design.md` (Ben 2026-12-14: join by list **and** typed code).

## Global Constraints
- Both repos are public: commit with `279152268+bnlbrght31@users.noreply.github.com` only, no family names or ages.
- Never redeploy the Worker or push quack-cards `main` without asking Ben.
- Solo play is unchanged and never needs the network.
- The rules live once, in `quack_cards/src/engine`. The Worker's `src/quack/shared/` is a generated copy (`npm run copy-quack`), checked by a test.
- Room code: a word and 2 digits, stored as `duck42` and shown as `DUCK 42`. Pattern `^[a-z]{3,6}\d{2}$`.
- At most 4 open rooms per family. An empty room closes after 2 min, a finished one after 10 min, any room after 3 h.
- The free plan only allows SQLite DO classes, so the migration is `new_sqlite_classes = ["RoomObject"]`, tag `v3`.

## Review Focus
- The player whose turn it is drops mid-turn → a bot moves for them within ~1 s. No freeze.
- Two devices tap at once, or an action comes from a seat whose turn it isn't → ignored, nothing breaks.
- No message carries the deck or an opponent's cards (tested on every message type).
- A device that reconnects after the game ended gets the result once and is paid once.
- A room code typed with spaces or capitals ("Duck 42") joins the same room.

---

### Task 1: Shared protocol + engine copy (quack_cards + worker)
**Files:** Create `quack_cards/src/engine/room-protocol.ts`. Move `QUACK_GRACE_MS` into `engine/game.ts` (`ui/table.ts` re-exports it). Create `worker/scripts/copy-quack.mjs`, `worker/src/quack/shared/*` (generated) and `worker/src/quack/shared.test.ts`.

**Interfaces (Produces):**
- `ClientMsg` = `{t:'hello', token?, name, avatar: FriendId, playerId, make?: {level: Difficulty}}`
  | `{t:'sit', seat}` | `{t:'start'}` | `{t:'again'}` | `{t:'leave'}` | `{t:'act', action: SeatlessAction}`
- `SeatlessAction` = an engine `Action` without `seat`, limited to play / draw / keep / take / challenge / quack.
- `SeatView = {name, avatar, bot: boolean, connected: boolean} | null`
- `RoomMsg = {t:'room', id, code, you, token, maker, level, phase:'lobby'|'playing'|'done', seats: SeatView[4], gameNo, game?: GameMsg, result?: {team: 0|1, points:[n,n], byClock}}` (absolute seats; `team` relative to you, 0 = your team)
- `GameMsg = {view: GameState, events: GameEvent[], clockLeft, turnLeft: number|null}`, rotated so you are seat 0
- `GoneMsg = {t:'gone', why:'not-found'|'full'|'closed'|'started'}`
- `normalizeRoomCode(input): string | null`, `showRoomCode(code): string`
- [ ] Tests: `normalizeRoomCode(' Duck 42 ')==='duck42'`, `normalizeRoomCode('duck4')===null`, `showRoomCode('duck42')==='DUCK 42'`; worker shared copy equals source (skipped when `../../quack_cards` is absent).

### Task 2: Room registry in the family object (worker)
**Files:** Create `worker/src/rooms.ts` + test. Modify `route.ts` (+test).
- `handleRooms(storage, method, body, now, query): Reply`. GET → `{rooms: RoomEntry[]}` (stale ones dropped). POST `{makerName}` → `{room}`, or 429 `too-many` past 4. PUT `{room, humans, phase}` → 204. DELETE `?room=` → 204.
- `RoomEntry = {code, makerName, humans, phase, createdAt, updatedAt}`. Stale = updated more than 3 h ago.
- Route: `/v1/family/:code/rooms` → `{kind:'family', action:'rooms'}`. `/v1/family/:code/room/:room` → `{kind:'room', code, room}`.
- [ ] Tests: make → list shows it; a 5th room is refused; codes are unique; PUT updates humans/phase; DELETE removes; stale entries drop; route cases, including a bad room code → null.

### Task 3: Room logic (worker, pure)
**Files:** Create `worker/src/quack/room.ts`, `worker/src/quack/view.ts`, tests.
- `Room` is plain JSON: seats (token, name, avatar, playerId, bot, connected), maker, level, phase, gameNo, game, clockEnd, turnDeadline, botAt, quackAt, closeAt, createdAt, result.
- Each `(room, …, now, rand) → {room, events}`: `makeRoom`, `hello`, `sit`, `start`, `act`, `again`, `leave`, `disconnect`, `due`, plus `nextAlarm(room)`.
- `viewFor(room, seat, events) → RoomMsg`: rotate seats and teams. Hide opponents' hands as placeholder cards (same count, id < 0). Deck `[]`, discard `[top]`.
- [ ] Tests (fake clock):
  - maker sits at 0, joiners take the next open seat, a 5th hello gets `full`
  - only the maker can start, and only with ≥ 2 humans; bots fill the rest with distinct friends not used by humans
  - acts out of turn are ignored
  - `due` runs bots after their delay, times out a connected human after 10 s, catches an unquacked seat, ends on the clock
  - a disconnected human's turn is bot-played; reconnecting restores the seat
  - leave in the lobby frees the seat and passes maker on; leave mid-game turns the seat into a bot
  - `again` resets for a new game
  - close timers 2 min / 10 min / 3 h
  - no view contains another seat's cards (except the teammate's) or the deck

### Task 4: RoomObject + Worker wiring (worker)
**Files:** Modify `worker/src/index.ts`, `wrangler.toml`, `README.md`.
- WebSocket upgrade at `/v1/family/:code/room/:room` → `ROOM.idFromName(code+':'+room)`. The object accepts it with `state.acceptWebSocket`, keeps the token in `serializeAttachment`, stores the `Room` under key `room`, sets alarms from `nextAlarm`, reports to the family registry (PUT/DELETE) on changes, and on close deletes its storage and sends `gone closed`.
- [ ] `npx tsc -p worker` clean. `wrangler dev` smoke test: make a room over HTTP, then two `ws` clients join, start, and get a view each.

### Task 5: App room client (quack_cards)
**Files:** Create `src/sync/rooms-api.ts`, `src/sync/room-session.ts`, tests.
- `roomsApi(baseUrl)`: `list(family)`, `make(family, makerName)`, `socketUrl(family, room)`, `supported(family) → boolean` (rooms route answers 200).
- `RoomSession`: connects, sends hello (with a saved token when reconnecting), reconnects with back-off 1→8 s, `send(ClientMsg)`, `subscribe(fn)`, `close()`. It saves `{family, room, token, playerId}` under `qk-room` and clears it on gone/leave.
- `paidKey`, `markPaid` / `isPaid` (`qk-room-paid`, the last 100 entries).
- [ ] Tests with a fake WebSocket: hello carries the token after the first room message; a reconnect after close; gone clears the saved session; the award-once helper.

### Task 6: Table remote mode (quack_cards)
**Files:** Modify `src/ui/table.ts`.
- `TableCtx.remote?: {send(a: SeatlessAction), leave(), names: string[4], avatars: FriendId[4]}` (local seat order) and `Table.receive(g: GameMsg, done?: {team})`.
- In remote mode: no local loop and no local timeouts. Updates are queued and played in order with the existing playback. Kid input is sent instead of applied. An incoming update cancels an open prompt. Quack! sends. Leave → `remote.leave()`.
- [ ] Solo behavior unchanged: the existing tests plus a manual check.

### Task 7: Screens + app wiring (quack_cards)
**Files:** Create `src/ui/screens/together.ts` (make + join) and `src/ui/screens/lobby.ts`. Modify `src/app.ts`, `menus.ts` (home button, resultScreen options), `style.css`, `README.md`.
- Home shows "👫 Play together" only when linked and `supported()`.
- Together: three level buttons; open rooms (refreshed every 5 s while showing); a code box + Join.
- Lobby: big code, the four seats around a table (you at the bottom), tap an open seat to move, Start (maker, ≥ 2 humans), Leave.
- Phase routing: lobby → lobby; playing → remote Table; done → result (award once) → "Back to room" (non-maker) / Play again (maker).
- Resume: choosing a player who has a saved session reconnects to it.

### Task 8: End-to-end check
- `wrangler dev` on :8787 + `VITE_SYNC_URL=http://localhost:8787` vite. Use 3 Playwright contexts on one family code: make, join by list, join by typed code, start, play a few turns, close one context mid-game (a bot takes over), reopen (back in the seat), finish a game on a short clock, check coins on each device. Zero page errors.
