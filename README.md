# Quack!

A 2 vs 2 card game for phones starring the Captain Quack crew (the friends from Plushie Blast).
You and a teammate you pick play two random friends. Match the color or the number, stack Draw 2s
and Draw 4s, challenge a Draw 4 you think was a bluff, and tap **Quack!** when you're down to one
card. If either of you runs out first, your team wins coins for the shop and the family leaderboard.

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
| Hand order (by color) | `sortHand` in `src/engine/cards.ts` |
| Table themes and card backs | `src/ui/themes.ts`, `src/style.css` |
| Pack size, new cards per pack, gold chance, wins per pack | `src/game/collection.ts` |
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
