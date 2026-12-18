# QUACK Bingo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bingo game (columns Q U A C K, "QUACK!" instead of "Bingo!") vs 3 duck friends on one phone, built so rooms on several phones can be added later.

**Architecture:** Pure `src/bingo/bingo.ts`: one seed → four cards + the call order; everything else (who has a line, when each friend calls QUACK!) is a function of the seed, the level and the game clock. `src/ui/bingo-table.ts` runs the clock (paused while the app is hidden) and draws. `src/bingo/saved.ts` keeps the game in progress and the tap toggle per kid in local storage. app.ts gets a bingo page, start/resume, pay + leaderboard result.

**Tech Stack:** TypeScript, Vite, Vitest, Web Audio (existing `Sfx.quack`), Web Speech for calls.

**Spec:** `docs/superpowers/specs/2026-12-17-quack-bingo-design.md`

## Global Constraints
- Columns Q 1–15, U 16–30, A 31–45, C 46–60, K 61–75; middle square free (Captain Quack).
- A call every 4,000 ms. Friend delay after their line: Easy 8,000 / Medium 4,000 / Hard 1,500 ms.
- Coins 500 / 2,500 / 5,000; no packs; not the Christmas streak. Leaderboard game id `bingo`.
- The button and the friends' shout say **QUACK!**, with `sfx.quack`.
- Public repo: no family names; no-reply commit email.

## Review Focus
- Phone locked / app in background mid-game → the clock stops; friends don't win while away.
- Leave and come back → same cards, same calls so far, same marks, same clock.
- Tap mode: tapping an uncalled number does nothing; QUACK! with a line only of *marked* squares.
- Kid's QUACK! at the same moment a friend's is due → the earlier time wins; ties go to the kid.
- Muted → no quack, no voice.

---

### Task 1: rules (`src/bingo/bingo.ts`, `src/bingo/bingo.test.ts`)
**Produces:** `CALL_MS`, `FRIEND_DELAY: Record<Level, number>`, `BINGO_COINS`, `FREE = 0`,
`deal(seed): { cards: number[][] /* 4 × 25, index 12 = FREE; seat 0 is the kid */; calls: number[] /* 1..75 */ }`,
`label(n): string` ("Q-7"), `callsAt(ms): number` (how many calls made by game time `ms`; first call at 0),
`hasLine(card, marked: (i: number) => boolean): boolean`, `lineAt(card, calls): number` (call count when an auto-marked card first has a line),
`friendClaims(deal, level): { seat: 1|2|3; ms: number }[]` sorted, `firstClaim(...)`.
Tests: column ranges + unique numbers + free middle; same seed → same deal; calls are a permutation of 1–75; `lineAt` on a hand-made card; claim times = (lineAt−1)·CALL_MS + delay; label format.

### Task 2: saved game + toggle (`src/bingo/saved.ts` + test)
**Produces:** `SavedBingo { seed; level; friends: FriendId[3]; ms; marks: number[] }`, `loadBingo/saveBingo(kv, playerId, b|null)`, `tapMode/setTapMode(kv, playerId, on)`. Junk in storage → null / default off.

### Task 3: screen + wiring
`src/ui/bingo-table.ts` (`BingoTable implements Screen`, ctx: me, friends, saved, tap, sfx, onSave, onEnd(winner seat), onLeave); `src/game/results.ts` + `src/ui/screens/board.ts` add `bingo`; `src/ui/screens/games.ts` bingo tile, bingo page with the toggle, level pick; `src/app.ts` showBingo/startBingo/resumeBingo + result via `boardResultScreen` (score line optional); CSS.
Verify: `npm test`, `npm run build`, Chrome check (mark, false QUACK!, win, friend win, leave + resume, short phone home screen).
