# Quack! game clock, turn timer and sorted hands (short design)

**Why:** the kids asked for faster games with a little pressure, and for tidier hands.

## Rules (decided by the grown-up)
- Every game has a 3:00 clock. Each turn of yours has 10 seconds.
- If nobody is out when the clock hits 0:00, the **team** with fewer points in hand wins
  (numbers = face value, Skip/Reverse/+2 = 20, Wild/Wild +4 = 50).
- Hands are sorted by color.

## My calls
- When your 10 s run out: take a waiting +2/+4 stack, keep a card you already drew, or draw 1 and pass
  (even if the drawn card could be played). Mid-wild, the clock plays it with the color you hold most.
- Points tie → fewer cards wins → a full tie goes to your team. A tie is explained on screen.
- Bots aren't timed (they move in about a second). The clock pauses when the game is left and resumed,
  and when the phone is locked or the app hidden.
- Same timers on every level; a win on the clock pays coins and packs like any win.
- Sort order: red, yellow, green, blue, wilds; numbers low→high, then Skip, Reverse, +2. Display only.

## Approaches
Engine actions (`timeout`, `timeUp`) in the pure reducer, driven by a UI ticker — chosen so the rules
are tested and a future multiplayer server can run the same clock. A UI-only timer was rejected.
