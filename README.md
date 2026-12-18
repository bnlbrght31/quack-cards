# Quack!

A 2 vs 2 card game for phones starring the Captain Quack crew (the friends from Plushie Blast).
You and a teammate you pick play two random friends. Match the color or the number, stack Draw 2s
and Draw 4s, challenge a Draw 4 you think was a bluff, and tap **Quack!** when you're down to one
card. If either of you runs out first, your team wins coins for the shop and the family leaderboard.

It also has **Tic-tac-toe**, **Dots & Boxes** and **Battleships** (three ways to fire, and the big ship is the
Titanic), against a bot or someone on another phone, and **QUACK Bingo** (columns Q U A C K; shout
QUACK! for five in a row) against three duck friends, or with up to 4 phones in a room.

Installable web app (Vite + TypeScript, no framework), works offline, deploys to GitHub Pages.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # rules, computer players, balance sim, saves, sync, fan layout
npm run build
node tools/render-icons.mjs   # redraw the Home Screen icons (macOS + Chrome)
```

## Where the knobs are

| What | File |
| --- | --- |
| House rules (stacking, challenge, Quack! penalty) | `src/engine/game.ts` |
| How the computer players think, per difficulty | `src/engine/ai.ts` (`score`, `candidates`, `respondToStack`) |
| Win-rate check for tuning | `src/engine/simulate.test.ts` (prints the rates) |
| Coins per win | `COINS` in `src/game/save.ts` |
| Shop items and prices | `src/game/shop.ts` |
| Quack! grace window per difficulty | `QUACK_GRACE_MS` in `src/engine/game.ts` |
| Game clock (3:00), time per turn (10 s), card points when time runs out | `GAME_CLOCK_MS`, `TURN_MS`, `cardPoints` in `src/engine/game.ts` |
| Shuffle and deal at the start: speed of each part | `src/ui/deal.ts` (the whole thing must fit in `DEAL_MS`, `src/engine/game.ts`, which is how long a Play together room waits for it) |
| Hand order (by color) | `sortHand` in `src/engine/cards.ts` |
| Play together: room codes, messages | `src/engine/room-protocol.ts` (then `npm run copy-quack` in Plushie Blast's `worker/`) |
| Play together: bots, timers, closing rooms | Plushie Blast `worker/src/quack/room.ts` (redeploy the Worker) |
| Board games: names, sizes, coins | `GAMES` in `src/boards/index.ts` |
| Board games: rules and bots (`HARD_SLIP` = how beatable Hard is) | `src/boards/ttt.ts`, `src/boards/dots.ts`, `src/boards/ships.ts`; `boards.test.ts` prints win rates |
| Battleships: the fleet (names, lengths), the three firing modes | `FLEET`, `Mode` in `src/boards/ships.ts`; modes' names in `GAMES`, `src/boards/index.ts` |
| QUACK Bingo: call speed, how fast friends shout, coins | `CALL_MS`, `FRIEND_DELAY`, `BINGO_COINS` in `src/bingo/bingo.ts` |
| Board games: how long before a bot covers an away phone | `AWAY_MS` in `src/ui/board-table.ts` |
| Table themes and card backs | `src/ui/themes.ts`, `src/style.css` |
| Pack size, new cards per pack, gold chance, wins per pack | `src/game/collection.ts` |
| Wins leaderboard: what's counted, the periods (last week = 7 days, last month = 30), how ranks are ordered | `src/game/results.ts` (`PERIOD_DAYS`, `RESULT_DAYS`, `rankWins`) |
| Daily race prize (coins) | `DAILY_PRIZE` in `src/game/save.ts`; settling rules in `src/game/daily.ts` |
| Collection cards (names, which frame of which episode) | `src/game/card-list.json`, then `/opt/homebrew/bin/python3 tools/render_cards.py --sheet` |

## Family leaderboard

Quack! shares Plushie Blast's sync server (a Cloudflare Worker in the Plushie Blast repo). It keeps
its own document next to Plushie Blast's, at `/v1/family/:code/quack`. In Quack!'s Grown-ups screen,
enter the family code from Plushie Blast → Grown-ups → Family sync. The kids come over with their
names and friends.

## Going live (one-time steps)

1. **Worker:** in the Plushie Blast repo, merge branch `quack-route`, then `cd worker && npm run deploy`.
   Until then Quack! still works and its Grown-ups screen says the family board is waiting for the update.
2. **Repo:** create a GitHub repo for this folder, push `main`.
3. **Sync address:** add a repository variable `VITE_SYNC_URL` with the same value Plushie Blast uses.
4. **Pages:** Settings → Pages → Source: GitHub Actions. Every push to `main` tests, builds and deploys.
5. On each phone or iPad: open the site in Safari → Share → Add to Home Screen.

## Play together

Rooms run on the Plushie Blast sync server (`worker/src/quack/` there), which runs a generated copy
of `src/engine`. After changing anything in `src/engine`, run `npm run copy-quack` in that `worker/`
folder and redeploy it; its tests fail while the copies differ. A game's page only shows Play together when
the family is linked and the server answers `/v1/family/:code/rooms`.

The board games use simpler rooms (`/tables` and `/table/:code`, `worker/src/quack/table.ts`): the server
keeps the two seats and the list of moves, and each phone plays that list through `src/boards`. To add a
game, write its `Rules`, add it to `GAMES`, and draw its board in `src/ui/board-table.ts`; the server
doesn't change.

QUACK Bingo rooms use the same tables with 4 seats (`make.seats`) and a Start button for the maker.
Every phone deals from the table id, one phone calls the numbers and shouts for the duck friends, and
the first good QUACK! in the move list wins: see `src/bingo/room.ts` and `src/app-bingo-room.ts`.

Try it on the Mac: `npx wrangler dev --port 8787` in Plushie Blast's `worker/`, then
`VITE_SYNC_URL=http://localhost:8787 npx vite` here, and open two browser windows linked to the same
made-up family code.
