# Quack! card collection and daily race: design

Approved in chat 2026-12-13 ("that sounds good, go for it").

## Why

The kids want something to chase besides the coin total: packs of picture cards to collect, a
badge for finishing the set, and a daily race for the most coins that hands out a prize.

## What Ben set

- A pack has **5 cards**, at least **3 of them new**.
- **50 cards** in the collection, **10 of them gold** (the rarest).
- Finishing the set puts a **badge on the player's picture**.
- **Daily leaderboard** for coins. Whoever is 1st for the day gets **10,000 coins and a gold pack**
  (at least **2 new gold cards**).
- The collection is **just a binder screen**. Cards do nothing in the game.

## My calls (proposed in chat, accepted)

- A **regular pack every 2 wins**, any difficulty. 40 regular cards at 3 new a pack is about
  14 packs (28 wins).
- **Gold stays rare in regular packs.** Each of a pack's 2 open slots has a 5% chance to be gold
  (about 1 pack in 10). The "3 new" promise covers regular cards only. Gold comes mostly from
  winning the day.
- **A gold pack is 5 gold cards**, at least 2 new. Near the end, a pack gives whatever new cards
  are left (fewer than 3 or 2).
- **Duplicates** show as "×2" in the binder and do nothing else.
- **The daily race** is a "Today" tab on the leaderboard. It counts coins won from games that day
  (the prize itself doesn't count). The day ends at midnight on the device. A day needs at least
  one win to have a winner, and ties all win.
- The prize pops up the next time the app opens. **The winner is settled by whatever the phones
  have synced.** A phone that was offline all day can crown a second winner later, and rewards
  already given are never taken back.
- **The badge** is a gold star on the player's picture everywhere it shows.

## Card art

The pictures come from the Captain Quack Shorts drawing code (`~/Desktop/claude/youtube_shorts`).
It is read only, never written to.

- **40 regular cards:** a still from each posted episode, and several scenes from the two films.
  Cast portraits fill the rest. Each card has a name (the episode or character).
- **10 gold cards:** the six Quack! friends plus four more stars, drawn as portraits on gold foil,
  with a shiny frame in the app.
- **Left out:** anything made from the kids' photos (the kids-only Cybertruck versions), the
  real-footage SIU videos, the fan-art version, and "QUNO" (its name parodies the trademarked card
  game this app must never name). No family names on cards.

Rendered once by a tool in this repo with Homebrew's Python and pycairo, saved as small JPEGs in
`public/cards/` (about 2 MB in all, cached for offline play).

## Data (synced like coins, merges in any order)

Per player:

- `daily`: day (YYYY-MM-DD, device local) → device → coins won that day. Per-device counters,
  merged by taking the larger.
- `crowns`: day → when it was awarded. Union, earliest time wins. Lifetime coins = earned +
  10,000 × crowns, so the prize counts on the main leaderboard and in the shop.
- `packs`: pack id → `{at, cards}` for each opened pack. Regular packs are `r1, r2…` (one per 2
  wins), and gold packs are `g:<day>` (one per crown). Unopened = earned ids not yet in `packs`.
  The collection is every card in every opened pack. If two offline devices open the same pack,
  the earlier opening wins, so the other device's cards from it disappear (rare).

Devices still running the old version drop these fields when they sync, but the next updated
device merges them back. The app updates itself when it opens.

## Screens

- **Result:** a win that completes a pair shows "New pack!" with an Open button.
- **Home:** a Binder button with the count (23/50), and "Open pack" with a count when packs are
  waiting.
- **Pack opening:** tap the pack, then 5 cards flip one by one. New cards get a NEW tag and gold
  cards shine.
- **Binder:** the gold section, then regular cards. Missing cards show as numbered blanks. Tap a
  card to see it big, with its name and duplicate count.
- **Leaderboard:** All time | Today tabs. Today shows yesterday's 👑 winner.
- **Crown notice:** "You won yesterday's race! +10,000 and a gold pack" once per device.

## Non-goals

Trading, cards that change the game, selling duplicates, buying packs with coins.
