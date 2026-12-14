# Quack! play together (multiplayer) — design

## Why
The kids want to play Quack! with each other on their own devices, and sometimes with the
grandparents, who live in another house. Today every game is one kid against bots on one device.

## Goals
- 2–4 people, each on their own phone or iPad, in one game, from anywhere with internet.
- Same game as solo: same rules, 3:00 clock, 10 seconds a turn, same table, same sounds.
- Rooms are joined with a short **room code**. Only devices linked to the family can make or join one
  (the grandparents are already in the family group).
- Empty seats are filled by bots.
- A win pays coins and packs and counts on the leaderboard and in the daily race, like a solo win.

## Non-goals
- Playing strangers, matchmaking, or public rooms.
- Chat or voice (they'll be on FaceTime or in the same room).
- Watching a game without playing, two players on one device, more than one game per room at a time.

## Anti-goals (a failure even if it "works")
- A game that freezes because one kid's phone locked or lost signal.
- Setup a grandparent can't do over the phone in under a minute.
- Any way to see an opponent's hand.
- Breaking solo play, or making solo need the internet.

## Approaches
1. **A room on the sync server runs the game (picked).** A new Durable Object per room on the
   existing Worker. It holds the game, runs the same engine as the app, runs the bots and the clocks,
   and sends each device only what it may see. Phones only send taps. A locked phone just becomes a
   bot until it comes back. The free plan covers it.
2. *One phone runs the game, the server only passes messages along.* Cheaper on the server, but the
   game dies whenever that phone locks or loses signal, which kids' phones do constantly.
3. *Use the slow family sync (polling the family document).* No new server parts, but seconds of
   lag on every move, which is too slow for 10-second turns.

## How it works for the family
**Home screen:** a new "👫 Play together" button, shown only when the device is linked to the family
and the sync server is up to date.

**Make a room:** choose the bots' level (Easy / Medium / Hard). A room code appears in big letters,
easy to say on the phone: a word and two digits, like **DUCK 42**. Below it are the four seats as a
little table: you, your teammate across from you, and two opponents. Open seats say "Bot".

**Join a room:** "Join" shows the family's open rooms ("Sam's room · DUCK 42 · 2 of 4") to tap. There
is also a box to type the code. The joiner then taps an open seat. Teams are fixed by seat: across
from each other means the same team.

**Start:** the room maker taps Start once at least 2 people are in. Empty seats become bots, using
the friend characters as now.

**The table:** each device shows its own player at the bottom, with the teammate across the top. The
house rule stays: you can see your teammate's hand but not play it. Opponents' hands stay face down.
Real players show their own name and picture. The clock, the turn ring, Quack! and the color picker
all work as in solo.

**Someone drops out:** if a player's connection drops (locked phone, lost signal, app closed), a bot
plays their seat until they come back. Opening the app again puts them back in their seat. If
everyone leaves, the room closes after 2 minutes.

**The end:** every device shows the result screen. Each device awards its own player, using the
room's level for coins (so the same 1,000 / 5,000 / 10,000). A device that was away at the end gets
the result when it comes back (finished rooms are kept for 10 minutes), and a room is never paid
twice. "Play again" from the maker starts a new game with the same seats.

## Server design (my calls)
- **Routes:** rooms live under the family code, so only family devices can find or join them:
  `/v1/family/:code/rooms` (list, make) and `/v1/family/:code/room/:room` (WebSocket). The room object
  is named `<family code>:<room code>`. The family object keeps the small list of open rooms, with an
  expiry.
- **Room object:** a new SQLite-backed Durable Object class (a new migration tag in `wrangler.toml`),
  using the hibernatable WebSocket API. Bot moves, the 10-second turn, the 3:00 clock and the Quack!
  catch window run on Durable Object alarms.
- **One engine:** the Worker runs the same `src/engine` code as the app (cards, game, ai, rng). The
  builder chooses how it gets there (a copy script plus a check that the copies match is fine), but
  there must never be two versions of the rules.
- **What each device gets:** its own hand, its teammate's hand, everyone's card counts, the top card,
  color, direction, stack, both clocks, and the play-by-play events for the animations. Never the
  deck order or an opponent's cards.
- **Who someone is:** each device gets a seat token when it joins, which it uses to reconnect. A
  player's name and picture come from their Quack! profile on that device.
- **Limits:** at most 4 open rooms per family, and a message size cap like the existing routes.
- **Deploying:** the Worker needs `npm run deploy` in `captain_quack_match3/worker`. Ask Ben before
  every deploy.

## Changes in the app
- `src/engine` doesn't change, except to export anything the server needs.
- The table gets a "remote" mode: the same screen and animations, but driven by messages from the
  room instead of the local loop. Solo play stays exactly as it is.
- New screens: Play together (make / join), the room lobby with the 4 seats, and room-closed or
  can't-connect messages a kid can follow.
- Saving: a device remembers the room it's in (room code and seat token), so reopening the app
  goes back to the table.

## Testing
- Worker: unit tests for the room logic with a fake clock (joining, seats, start with bots, turn
  timeout, clock end, a dropped player going to a bot and back, finished-room replay, no hidden
  cards in any message).
- App: tests for the remote table's handling of messages, and the award-once rule.
- End to end on the Mac: `wrangler dev` plus two or three browser windows playing one game,
  including locking one "phone" (closing its tab) mid-game.

## Left to the builder
The code word list (kid-friendly, no look-alike words), the exact message format, how the remote
mode reuses the table's animation code, the reconnect back-off, and the copy on each screen.
