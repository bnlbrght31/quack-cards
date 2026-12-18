# Christmas Streak Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Win 10 Quack! games in a row (any level, solo or Play together) before 2027-01-02 to earn a 🎄 on your picture; after a loss, coins can save the streak (5,000, doubling each save in a run).

**Architecture:** A pure `src/game/streak.ts` owns the per-device streak (local storage, per player) and the save/badge item ids. Saves and the badge are `owned` entries so the existing balance math and owned-union sync carry them. app.ts records results; menus/games screens show the choice and progress.

**Tech Stack:** TypeScript, Vite, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-christmas-streak-design.md`

## Global Constraints
- Goal 10 wins; any difficulty; challenge is on while `dayKey(now) <= '2027-01-01'`.
- Save price for the n-th save in a run (n from 0): `5000 * 2 ** n`.
- Badge id `badge-xmas-2026` (price 0); save ids `xmas-save:<iso time>:<price>`.
- Only Quack! card games count, not board games. No Worker change.
- Public repo: commit with the no-reply email, no family names in code.

## Review Focus
- Room result shown twice (re-open, Back to room) must not count the game twice → record inside the existing `isPaid` guard.
- A pending loss left open, then another game ends → it's "Let it go" first, then the new result.
- Can't afford the save → only Let it go; the Save button must not let balance go negative.
- Two devices buy saves → both charged (distinct ids), never lost in merge.
- After 2027-01-01 or once badged: no prompts, no progress line, results unchanged.

---

### Task 1: streak.ts + priceOf

**Files:** Create `src/game/streak.ts`, `src/game/streak.test.ts`; modify `src/game/shop.ts` (`priceOf`).

**Interfaces (produces):**
- `STREAK_GOAL = 10`, `CHALLENGE_LAST_DAY = '2027-01-01'`, `XMAS_BADGE = 'badge-xmas-2026'`
- `interface Streak { count: number; saves: number; pending: boolean }`
- `challengeOn(day: string): boolean`, `hasTree(p: Player): boolean`
- `loadStreak(kv, playerId): Streak`, `savePrice(s: Streak): number`
- `recordResult(save: SaveData, kv, playerId, won: boolean, day): SaveData` — no-op if challenge off or badged; resolves an open pending as let-go first; win → count+1, reaching 10 adds the badge to `owned`; loss → pending.
- `saveStreak(save, kv, playerId, nowIso): SaveData | null` — null unless pending and `balance >= price`; adds `xmas-save:<now>:<price>` to owned, pending=false, saves+1.
- `letGo(kv, playerId): void` — count 0, saves 0, pending false.
- `priceOf('xmas-save:…:<price>')` returns the price; badge 0.

Tests: win ×10 grants badge; loss then save keeps count and charges 5,000 then 10,000; let go resets price; can't afford → null; pending + next result resolves; off after 2027-01-01; balance reflects saves after parse/merge round-trip.

### Task 2: UI + wiring

**Files:** modify `src/app.ts` (solo `onEnd`, `roomEnded`, `startGame`), `src/ui/screens/menus.ts` (`resultScreen` choice), `src/ui/screens/games.ts` (progress on Quack tile + page, Save button when pending), `src/ui/screens/common.ts` (`playerFace` 🎄), `src/style.css`.

- Result screen on a loss while pending: "🎄 Your streak was N! Save it for X 🪙?" with Save / Let it go (Save hidden if unaffordable). On a win while on: "🎄 N of 10"; at 10: "You earned the Christmas tree!" + fanfare.
- `startGame` resolves pending as let-go.
- Verify: `npm test`, `npm run build`, browser check of loss→save flow.
