# Quack! — design

A phone card game starring the Captain Quack crew, made for young kids (5 and up) who already
play Plushie Blast. You match cards by color or by number/symbol and try to empty your hand first.
It is a shedding game in the same family as Crazy Eights. The name, cards and art are our own.

## Why

The kids asked for a card game like the one they play at the kitchen table, on the phone, with
the same friends as Plushie Blast. Success means they pick it up without help, a 5-year-old can
win on Easy, a 9-year-old has to try on Hard, and siblings compare coins on a shared board.

## Goals

- **2 vs 2, always.** You and a teammate you pick play against two random friends. Your teammate's
  hand is face-up for you to see, though you can't play from it. If either of you runs out first,
  your team wins.
- **Coins for winning.** Easy pays 5, Medium 10, Hard 20. Losing costs nothing and shows a
  friendly "So close!" screen.
- **Unlocks.** Kids spend coins on card backs (one per friend) and table themes.
- **A family leaderboard across devices,** ranked by lifetime coins earned. Spending never lowers rank.
- An installable, offline web app on GitHub Pages, like Plushie Blast.

## Non-goals

- Online play against other people. Every other player at the table is the computer.
- Ads, purchases, timers, lives and energy.
- The real trademarked game's name, card look or logo.

## Anti-goals (fail even if it works)

- A rule the app enforces differently from the family's house rules (below).
- A kid who can't tell what just happened to them (+6 out of nowhere, a turn skipped silently).
- Anything a 5-year-old has to read to make a choice. Every choice has a picture and plain words.

## House rules (set by Ben)

- Classic deck, 108 cards. Each of the four colors (red, yellow, green, blue) has one 0, two of each
  1–9, two Skip, two Reverse and two Draw 2. There are also 4 Wild and 4 Wild Draw 4.
- **Deal and start.** Each player gets 7 cards. *My call:* the starting card is flipped again until it's a
  number card, so the game never opens with a surprise.
- **Seats, clockwise.** You (bottom) → left opponent → teammate (top) → right opponent. Reverse flips direction.
- **Drawing.** If you can't play, you draw 1, and you can play it right away if it fits. Otherwise your turn ends.
  *My call:* you may also tap the deck when you have a playable card (as in the real game).
- **Stacking.** A Draw 2 can go on a Draw 2 of any color. A Draw 4 can go on a Draw 2 or a Draw 4. A Draw 2
  can't go on a Draw 4. The total keeps growing until a player can't (or won't) add to it. That player
  draws the whole total and loses their turn.
- **Challenge.** When the top of the stack is a Draw 4, the player facing it can Stack (if able),
  Take it, or Challenge. A challenge checks the *last* Draw 4: did its player hold a card of the color in play
  when they played it? (Wilds don't count.)
  - Guilty: the player who put down the Draw 4 draws the whole total. The challenger then takes a normal turn.
  - Innocent: the challenger draws the total + 2 and loses their turn.
  - A result card always explains what happened ("Mono had a red card! Mono draws 8.").
- **Quack!** If you get down to one card without tapping Quack!, you're caught and draw 2. *My call:* you can tap it
  before playing your second-to-last card, or within a short grace window after (Easy 4 s, Medium 2.5 s,
  Hard 1.5 s). On Easy the button pulses when it's needed. Computer players quack too, and Easy opponents
  sometimes forget, which shows "Bull forgot to Quack! +2".
- **Winning.** The first player to empty their hand wins for their team, even when their last card is an action card.
- **Empty deck.** The discard pile, minus its top card, is shuffled back in.

## Difficulty (picked before each game)

- **Easy.** Opponents play a random legal card, never bluff a Draw 4, never challenge, stack only half the time,
  and forget to Quack 30% of the time.
- **Medium.** Opponents play sensible cards (actions on the opposing team, wilds held back). They bluff a Draw 4
  sometimes and challenge sometimes.
- **Hard.** Opponents score each move. They aim actions at whichever opponent is lowest, avoid hurting their own
  teammate, pick wild colors with their teammate's hand in mind, and challenge when the odds say the Draw 4
  was a bluff (using the cards they can see).
- **Your teammate** is a good, honest player at every level: it never bluffs. *My call:* this keeps the
  kid's partner a model to learn from.
- Every computer player sees only its own hand and its teammate's (the same as the kid).

## Screens

1. **Who's playing?** Big avatar buttons for each kid's profile (up to 5 on a device), plus "+".
2. **Home.** Play, Shop, Leaderboard and the kid's coin count. A small Grown-ups button (hold to open, as in Plushie Blast).
3. **New game.** Pick a difficulty (Easy / Medium / Hard, shown as friend faces with the coins they pay), then pick a
   teammate from the six friends. Opponents are drawn at random from the rest.
4. **Table (layout A, approved).** Teammate across the top with a small face-up fan. Opponents left and right
   holding fanned card backs, with no counts. Deck and discard pile in the middle, a direction arrow and a
   turn label below them. Your fanned hand at the bottom with the Quack! button under it.
   - Every hand is a fan of overlapping cards, and each card's corner shows its color and number.
   - On your turn, playable cards lift up with a yellow glow and the rest dim slightly.
   - A yellow ring marks whose turn it is.
   - A big hand (15+ cards) tightens its fan, and can scroll sideways if it still doesn't fit.
   - Draw 4 sheet: a panel slides up with Stack / Challenge / Take buttons, each saying in plain words what happens.
   - Wild: four big color buttons, each with its friend face.
5. **Result.** Win: coins fly into the counter and the teammate celebrates. Loss: "So close!" and Play again.
6. **Shop.** Card backs and table themes, priced in coins. The kid taps one to buy it and taps an owned one to use it.
7. **Leaderboard.** Rank, avatar, name, lifetime coins and wins. It shows the whole family when linked, otherwise this device.
8. **Grown-ups.** Link with the Plushie Blast family code, edit/remove players, mute.

## Cards and art

- Every color has a friend so color isn't the only cue: red = Niña Dino, yellow = Captain Quack,
  green = Big Dino, blue = Cow. Wild = Mono, Wild Draw 4 = Bull.
- A card face has the corner index (number or symbol) top-left, plus a big center symbol with the friend face behind it.
- Friend faces are Plushie Blast's piece PNGs, copied into `public/faces/`.
- **Card backs:** one per friend, a pattern drawn in CSS/SVG with the face in the middle. Captain's anchor back is free.
- **Tables:** Green Felt (free), Beach, Ship Deck, Toy Room, Night Sea, Candy. All CSS gradients and SVG, no image files.
- **Prices (my call):** card backs 25 coins, tables 50. An Easy player buys a back after 5 wins.
- Sounds are synthesized as in Plushie Blast. The Quack! button plays the Captain's quack.

## Saving and family sync (approach A, chosen by Ben)

- Quack! is its own repo and app, `quack_cards/`, deployed to GitHub Pages and built with the same tools as Plushie Blast
  (Vite + TypeScript, no framework, Vitest, a service worker generated at build).
- **Local save:** profiles `{id, name, avatar, editedAt}`, per-profile `earned: {deviceId: coins}`, `wins: {deviceId: n}`,
  `owned: {itemId: boughtAt}`, `equipped: {back, table, at}`, and a `deleted` map.
- **Coin balance = lifetime earned − price of everything owned.** Since spending is derived from the owned set, two devices
  can never double-spend, and merging is simple:
  - Per-device counters merge by taking the max.
  - Owned items merge as a union.
  - Equipped items and names go to whichever was changed last.
  - A deleted player stays deleted.
- **Worker change (in the Plushie Blast repo):** add a route `/v1/family/:code/quack` that stores a second versioned
  document under the key `quack` in the same family Durable Object, with the same GET/PUT/DELETE rules.
  Plushie Blast's own route is unchanged. Ben has to deploy it (`npm run deploy` in `worker/`), and I ask before that.
- **Linking:** in Grown-ups, enter the family code. Quack! reads the Plushie Blast family document once to import players
  (same ids, names, avatars), then syncs its own `quack` document. Players added in Quack! later are just Quack! players.
- Without the Worker route (or offline), everything works on the device. The leaderboard shows this device's players.

## What's left to the builder

- Animation timings, exact AI weights (tune by simulation: on Easy, a "Medium-strength kid" plus teammate should win
  about 70% of games, on Medium about 55% and on Hard about 40%), and card art details.
