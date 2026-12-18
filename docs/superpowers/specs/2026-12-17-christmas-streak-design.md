# Christmas streak challenge (short design)

## Why
A Christmas-time goal for the kids in the Quack! card game: win 10 games in a row and earn a
Christmas tree on your picture. Losing doesn't have to end it — coins can buy the streak back,
which gives the coins something exciting to be spent on.

## What Ben decided
- 10 wins in a row earns a 🎄 badge on the player's picture.
- Any difficulty counts.
- After a loss the player may spend coins to save the streak; the price goes up each save in the
  same run: **5,000, then 10,000, then 20,000, then 40,000…** (doubles; resets when a new run starts).
- The challenge runs through **January 1, 2027**; after that it disappears and the 🎄 stays for good.
- Play-together (room) games count too, wins and losses.
- A loss shows "Save your streak?" with the price, **Save** and **Let it go**; only **Let it go** if
  the player can't afford it.
- The home screen shows progress, e.g. "🎄 4 of 10". Losing on the clock is a loss.

## Approaches
1. **Streak on the device, badge and saves synced through existing fields (picked).** The running
   count lives in each phone's local storage per player. A save is recorded as an owned "item"
   (`xmas-save:<when>:<price>`) whose price is read from its id, so the existing
   "balance = lifetime − what you own" math charges it and the existing owned-union merge syncs it
   with no new sync code. The badge is an owned item `badge-xmas-2026` at price 0.
2. Sync the streak itself across devices. Rejected: a streak is an ordered history, and two phones
   playing at once can't be merged sensibly; the existing merge rules are all "take the larger".
3. A new `Player` field for the badge and saves. Rejected: needs merge + parse + Worker-side changes
   for no gain over reusing `owned`.

## Design
- `src/game/streak.ts` (pure): `CHALLENGE_END = '2027-01-01'`, `STREAK_GOAL = 10`, save price by
  saves-used-this-run, state `{ count, savesUsed, pendingLoss }` per player in local storage.
  Win → count+1 (reaching 10 grants the badge; streak can keep going but nothing more happens).
  Loss → `pendingLoss = true` until the player chooses; starting another game counts as Let it go.
- `priceOf` learns `xmas-save:*` ids (price from the id). Badge id costs 0.
- `playerFace` shows 🎄 in the opposite corner from the ⭐ when `owned['badge-xmas-2026']`.
- Solo results screen and room results screen get the Save / Let it go choice on a loss while the
  challenge is on and the player hasn't got the badge yet; the home screen shows "🎄 n of 10".
- Board games (tic-tac-toe, Dots) do **not** count — the challenge is for Quack! only.
- No Worker change (owned already syncs).

## Left to the builder (my calls)
- Quitting a solo game mid-way isn't a loss (solo games are saved and resume). Leaving a room
  mid-game isn't counted either way.
- Once a player has the 🎄 the challenge UI hides for them.
- A ties-on-clock result counts as whatever the game already calls it (win or loss for the team).
