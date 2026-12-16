# More games Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline). Steps use checkboxes.

**Goal:** Tic-tac-toe and Dots & Boxes inside Quack!, against a bot or on two phones, behind a game picker.

**Architecture:** A game is `first` plus a list of `{seat, m}` moves; a pure rules object replays it. One
board screen plays any rules object, solo or remote. For two phones a new `TableObject` on the Worker
keeps seats and moves and never reads them.

**Tech Stack:** TypeScript, Vite, Vitest; Cloudflare Worker with SQLite Durable Objects.

**Spec:** `docs/superpowers/specs/2026-12-16-more-games-design.md`

## Global Constraints
- No family names or ages, and no trademarked game names, in either repo. Commit with the no-reply email.
- The card game's engine, rooms, payouts and packs don't change. The synced save format doesn't change.
- Nothing is pushed or deployed without an OK.
- Works at 390 and 320 px wide, and with reduced motion.

## Review Focus
1. Both players tap at the same moment, or a bot and a returning player both move: one move counts (Task 3).
2. A phone reconnects after the game ended: result shown, paid once (Task 5, browser).
3. The maker leaves the app to text the code: the room is still there (Task 3).
4. An old or damaged saved board game: ignored, never a crash (Task 4).
5. Both players have the same friend: pieces still told apart by color (Task 4, browser).

### Task 1: Rules and bots
**Files:** create `src/boards/rules.ts`, `ttt.ts`, `dots.ts`, `index.ts`, `boards.test.ts`
**Produces:** `Side = 0|1`; `Move {seat: Side; m: number}`; `Level = Difficulty`; `Rules<S> {start(first), turn(s): Side|null,
legal(s): number[], apply(s, m): S, score(s): [number, number], result(s): Side|'tie'|null, bot(s, level, rand): number}`;
`replay(rules, first, moves)`; `GAMES: Record<GameId, GameDef>` with `GameId = 'ttt'|'dots3'|'dots5'`,
`GameDef {id, page: 'ttt'|'dots', name, size, coins: Record<Level, number>, rules}`; `nearestLine(n, x, y, open)`.
- [ ] Tests: a won line ends a round and alternates the first move; 5 rounds; early finish when it can't be
  caught; level = tie; closing a box keeps the turn; one line can close two boxes; 3×3 never ties; replay
  skips a wrong seat or taken square; bots only move legally; Medium beats Easy > 55% and Hard ≥ 20%;
  `nearestLine` picks the closest open line and returns null off the board.
- [ ] Implement until green; commit.

### Task 2: Protocol, coins and saved boards
**Files:** create `src/engine/table-protocol.ts`, `src/boards/saved.ts` (+ test); modify `src/game/save.ts` (+ test)
**Produces:** `TableClientMsg` = hello `{token?, name, avatar, playerId, make?: {game}}` | move `{gameNo, n, seat, m}` |
again `{gameNo}` | leave; `TableMsg {t:'table', id, code, you, token, game, phase:'lobby'|'playing', gameNo, seats, moves, ready}`;
`awardCoins(save, id, coins, day?)`; `loadBoard/saveBoard(kv, playerId, page)`.
- [ ] Tests: `awardCoins` adds to earned and daily but not wins; a board round-trips; junk loads as null.
- [ ] Implement; commit.

### Task 3: Server
**Files (captain_quack_match3/worker):** create `src/quack/table.ts` (+ test); modify `src/rooms.ts`, `src/route.ts`,
`src/index.ts`, `wrangler.toml` (v4 `TableObject`), copy script + shared test, `README.md`
**Produces:** `/v1/family/:code/tables` (list/make with `game`), `/v1/family/:code/table/:room` (WebSocket)
- [ ] Tests: second person starts the game; wrong `n`, wrong game number or someone else's seat is refused;
  the other seat may be moved only while away or gone; both ready starts the next game with moves cleared; a
  gone seat can't be ready; close times 10 min / 2 min / 3 h; codes never clash across the two lists.
- [ ] Implement; run the whole Plushie suite; commit.

### Task 4: Board screen (solo)
**Files:** create `src/ui/board-table.ts`, `src/ui/screens/games.ts`, `src/app-boards.ts`; modify `menus.ts`, `app.ts`, `style.css`
**Produces:** picker, game pages, new-game choices, `BoardTable` with `update(moves)`, result screen
- [ ] Build; check each game in a browser against a bot, then leave and Keep playing; commit.

### Task 5: Two phones
**Files:** modify `src/sync/room-session.ts` (+ test), `rooms-api.ts`, `together.ts`, `app-boards.ts`, `app.ts`
- [ ] Tests: a table session uses its own storage key and path; `pause()` drops the socket and doesn't
  reconnect until `kick()`.
- [ ] Browser: join by list and by code, locked phone, leaving, Play again, reconnect after the end; commit.

### Task 6: Finish
- [ ] README, full suites, 320 px and reduced motion, self-review of both diffs, memory.
