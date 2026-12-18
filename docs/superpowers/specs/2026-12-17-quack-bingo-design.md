# QUACK Bingo (design)

## Why
Another game for the kids in the Quack! app, after Tic-tac-toe, Dots & Boxes and Battleships.
Bingo with the columns spelled Q U A C K. Ben wants it vs duck friends first and on several phones
(join a room, like the other games) later.

## What Ben decided
- Columns Q U A C K.
- A **toggle**: tap your own squares, or let squares mark themselves. Either way the kid taps
  **QUACK!** to win (the game's "Bingo!"), with a duck quack.
- First: the kid vs duck friends on one phone. Later: several phones, joining a room the same way
  as the other games.

## Approaches
1. **Its own game module, driven by a seed and a clock (picked).** A seed fixes everyone's card and
   the order of calls; the screen calls one number every few seconds. Solo needs nothing else. A
   later room only has to share the seed, the start time and who called QUACK! when, so the sync
   server stays a relay.
2. Fit it into the turn-based board-game `Rules` (calls as moves). Rejected: bingo has no turns,
   everyone marks at once, and `step()` rejects moves from the side not on turn.
3. Build the several-phone version now. Rejected for now (Ben: duck friends first), but approach 1
   is chosen so it can be added without redoing the game.

## Design
- **Card:** 5×5, column Q = 1–15, U = 16–30, A = 31–45, C = 46–60, K = 61–75; the middle square is
  a free Captain Quack. Any full row, column or diagonal wins.
- **Calls:** one every 4 s, shown big ("Q‑7") with the last 5 calls in a strip, and read aloud by
  the phone's voice (Web Speech) when sound is on.
- **Tap mode on:** the kid taps called numbers to mark them; tapping a number not yet called does
  nothing. **Off:** called numbers mark themselves. The toggle is remembered per kid.
- **QUACK! button** (the game's "Bingo!"; a quack sound when it's good): with a line of marked squares, the kid wins; without one, a friendly
  "Not yet!" wobble and no penalty.
- **Friends:** 3 duck friends with their own cards (small cards at the top, their marks shown).
  When a friend's card gets a line, they shout QUACK! (and quack, each at their own pitch) after a delay set by the level:
  Easy 8 s, Medium 4 s, Hard 1.5 s. First valid QUACK! wins; the game ends there.
- **Coins:** 500 / 2,500 / 5,000 for a win (Easy/Medium/Hard), like Big Dots and Battleships
  (it's 1 kid against 3 cards). No packs. Doesn't count toward the Christmas streak.
- **Picker:** a Bingo tile joins the board games on the home screen.
- **Leave and come back:** a game in progress is saved (seed + calls so far + marks) and resumes.
- **Later, several phones:** a room shares the seed and start time; each phone runs the same calls;
  QUACK! claims go through the room and the earliest valid one wins; empty seats are duck friends.
  Not part of this build.

## Left to the builder (my calls)
- Call speed, friend delays and coins above are starting numbers to tune after the kids play.
- The voice is the phone's built-in one; if it sounds bad, numbers just show on screen.
- Friends never miss a number, so some friend always calls QUACK! and every game ends (about
  2 minutes). A kid who misses numbers in tap mode can tap them later while they're still in
  the strip or on the board.

## Rooms on several phones (added 2026-12-18)
Ben chose **up to four phones** and OK'd the sync-server deploy. Empty seats are duck friends.

**Approaches:** (1) the existing two-seat table with no server change: rejected because two is
too small for a family game. (2) **Chosen:** the table on the sync server gets a seat count of
2–4, fixed when the room is made. The server still only relays numbered moves and knows nothing
about bingo.

- **Server table:** `make` may carry `seats` (2–4, default 2). People join the first empty seat.
  A full table starts by itself, which keeps the two-player games working as before. With room to
  spare, the maker taps **Start** once at least 2 people are in. In the lobby, someone leaving frees
  their seat, and the maker leaving closes the room. Play again starts when everyone still at the
  table has tapped it, with at least 2 people left.
- **Game ids:** `bingo-easy`, `bingo-medium`, `bingo-hard`. The level sets how fast the duck
  friends are and what the winner gets (500 / 2,500 / 5,000, as solo).
- **Seed:** a hash of the table id + game number, so every phone deals the same 4 cards and calls.
  Seat k plays card k. Each empty seat gets a duck friend picked from the seed, never one of the
  humans' pictures.
- **Moves:** `m = k` (1–75) is "call number k" and counts only when it is the next call. `m = 900` is
  QUACK! for that move's seat, and counts only if that card has a line among the numbers called so
  far. The first valid QUACK! in the list wins.
- **The caller:** the lowest seat with a phone that is connected calls the numbers (2.5 s to get
  ready, then every 4 s) and shouts for the duck friends after their delay. If that phone drops
  out, the next one takes over. All phones locked means the game waits.
- **Each phone:** its own card big, the other 3 small with names, the kid's own tap toggle, and the
  voice reading calls. A kid's QUACK! is checked on the phone first ("Not yet!"), then sent, and sent
  again until it lands or someone else wins.
- **Leaving:** ✕ leaves the room for good (the card can't be finished later). A seat whose kid left
  just stops shouting. Results count as game `bingo`, level `people`.
