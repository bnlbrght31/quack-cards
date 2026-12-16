# More games: Tic-tac-toe and Dots & Boxes — design

## Why
The kids want more to play inside Quack! than the card game: tic-tac-toe and the game where you draw
lines between dots to make boxes. They'd play a bot, or someone on another phone (a sibling, or the
grandparents from their house).

## Goals
- A game picker as the first screen after "Who's playing?".
- Tic-tac-toe and Dots & Boxes against a bot (Easy / Medium / Hard), working offline.
- The same two games on two phones, joined from the family's room list or with a room code.
- Wins pay coins that count toward the shop, the leaderboard and the daily race.
- Adding another open-board game later (four in a row, checkers) needs no server change.

## Non-goals
- Two players sharing one phone.
- More than two players, teams, chat, or watching a game.
- Any change to the card game, its rooms, its payouts or its packs.

## Anti-goals (a failure even if it "works")
- A quick game that pays so well the card game and the shop stop mattering.
- A kid stuck waiting because the other phone locked or lost signal.
- A bot that can never be beaten.
- Lines so thin that small fingers draw the wrong one.

## Approaches for two phones
1. **The server passes moves along; the phones know the rules (picked).** A room holds two seats and
   the list of moves. Both phones replay the same list, so they always agree. Less to build, and new
   games need only an app update. The server can't catch a tampered app, which is fine in a family.
2. *The server runs each game, as it does for the card game.* Needed there because hands are secret.
   Here nothing is hidden, and every new game would mean more server code and a redeploy.

## The screens

**Pick a game** (replaces today's Home; crown notices and waiting packs show here):

```
 Sam                    🪙 12,000
        Pick a game
 ┌──────────────────────────────┐
 │  🦆  Quack!     ▶ Keep playing│
 └──────────────────────────────┘
 ┌─────────────┐ ┌──────────────┐
 │ Tic-tac-toe │ │ Dots & Boxes │
 └─────────────┘ └──────────────┘
        📦 Open pack
   Shop       Binder      Leaders
```

**Each game's own page:** Keep playing (if one is saved), New game, Play together. For the card game
these are exactly today's buttons. ‹ goes back to the picker.

**New game:** Dots & Boxes first asks Small or Big. Then Easy / Medium / Hard, each showing its
coins. The opponent is a random friend who isn't the player's own.

**Play together:** Join lists all of the family's open rooms with the game's name on each, plus the
code box. Any code works from any game's page. Make starts a room for the game you're in (Dots & Boxes
asks the size; there is no bot level).

**Board:** both players' faces and scores at the top, a glow on whose turn it is, the board in the
middle, and a line of status text. The player's own table color from the shop is the background. You
are always gold and the other player is always blue, so two kids with the same friend can still tell
their pieces apart.

**Result:** who won, the score, coins counting up, Play again and Home.

## The games

### Tic-tac-toe
- A match is 5 rounds; the most round wins takes it. It stops early once the other side can't catch up.
- The first move alternates each round. Pieces are the players' friends, not X and O.
- A won round flashes its line of three, then the next round starts by itself.
- If wins are level after 5 rounds, the match is a tie and each player gets half the win's coins.

### Dots & Boxes
- Small is 3×3 boxes (9) and Big is 5×5 (25). Both are odd, so there is always a winner.
- Draw one line a turn. Closing a box fills it with your friend and gives you another turn.
- **Drawing a line:** touch the board and the nearest open line lights up; slide to change it; lift to
  draw it. Sliding off the board cancels.

### Both
- No turn clock. Who goes first alternates with each new game.
- Reduced motion skips the flourishes. Every square and line has a spoken label.

## Coins

| | Easy | Medium | Hard | Two phones |
|---|---|---|---|---|
| Dots & Boxes, Big | 500 | 2,500 | 5,000 | 2,500 |
| Dots & Boxes, Small | 200 | 1,000 | 2,000 | 1,000 |
| Tic-tac-toe match | 200 | 1,000 | 2,000 | 1,000 |

Coins only: these wins don't count toward card packs or the leaderboard's win count, which both stay
about the card game. A loss costs nothing.

## Bots

| | Tic-tac-toe | Dots & Boxes |
|---|---|---|
| Easy | Takes a win half the time, otherwise random | Usually closes a box it can, otherwise random |
| Medium | Takes wins and blocks, otherwise random | Always closes boxes, avoids setting one up while it can |
| Hard | Perfect, except about 1 move in 5 is random | As Medium, and gives away the fewest boxes when it must |

Simulated games tune these: the Medium bot, standing in for a kid, should beat Easy well over half the
time and beat Hard at least 1 match in 5.

## Two phones
- The game starts as soon as the second person joins.
- **Away:** hiding or locking the phone disconnects it at once and shows 💤. After 20 seconds a bot
  (Medium) plays that seat until the person is back. Reopening the app goes straight to the game.
- **Leaving** (✕ or Home): the bot takes the seat for the rest of the game.
- The bot runs on the phone that is still there. If both are gone, the game waits.
- **Play again** starts when both have tapped it; the first to tap sees "Waiting for …". If the other
  player has left, it offers Home.
- A win is paid once per game, on the winner's phone, even after a reconnect.
- A game's room closes 2 minutes after the last person goes. A room still waiting for its second
  player waits 10, so the maker can leave the app to text the code. Nothing lasts past 3 hours.

## How it's built

**App (`quack_cards`)**
- One small rules interface, one file per game: start, legal moves, apply a move, whose turn, score,
  result, bot move. A game is its list of moves (`{seat, move}`), and replaying the list gives the
  board. Illegal moves are skipped, so two phones can never disagree.
- One shared board screen handles turns, bots, status and the result; each game draws its own board.
- Games in progress are saved as their move list, per player and per game, in their own storage key on
  this device. The synced save format doesn't change, so older versions keep working.
- A new coins-only award sits beside today's, filed under the same per-device and per-day counters.

**Server (Plushie Blast Worker)**
- A new `TableObject` beside `RoomObject`, with its own list in the family object and its own routes.
  Phones still on an older version never see these rooms, and the card game's rooms aren't touched.
- Codes look the same as now (DUCK 42). A new code is never one that either list is using.
- It stores the game's id, two seats, the moves, the game number and who is ready to play again. It
  accepts a move only if it is the next in the list and comes from that seat, or from the other seat
  while that one is away or gone. It never looks at what a move means.
- It stays on the free plan: there are no server timers during play, only for closing.
- A phone that doesn't know a room's game says "Update Quack! to play this one."

## Testing
- Rules and bots: unit tests, plus simulated matches for the win rates above.
- Server: seats, move order, away and leaving, play again, closing, and code clashes between lists.
- In a browser at 390 and 320 px: each game solo and on two phones, including a locked phone, someone
  leaving, and Play again. Also that a saved card game survives playing the others.

## Going live
The Worker first, then Plushie Blast's repo, then the app. Each needs an OK first. Until the Worker is
updated, the new games show without Play together.
