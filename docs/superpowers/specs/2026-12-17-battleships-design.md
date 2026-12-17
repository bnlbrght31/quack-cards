# Battleships — design

## What
A third open-board game, against a bot or someone on another phone. A 10×10 sea and five ships each:
the **Titanic** (5), Battleship (4), Cruiser (3), Submarine (3) and Destroyer (2). Sink all of theirs first.

## Three ways to fire (picked like Dots & Boxes' sizes)
| Mode | Shots a turn |
|---|---|
| Hot streak | Keep firing until you miss |
| Salvo | One for every ship you still have afloat |
| One shot | One |

Shots land one at a time, even in a salvo. Hits say "Hit!"; a ship's name only shows once it's sunk
(your own ships are named when they're hit).

## Screens
- **Placing:** your sea with a random spread. Tap a ship to turn it; Shuffle for a new spread; Ready.
  The side going first sends its ships out first; the other can get ready meanwhile, and theirs go out
  as soon as it's their turn.
- **Battle:** the sea being fired at is big (theirs on your turn, yours on theirs); the other is small,
  beside the list of their ships still to sink. A shot stays on show for a moment before the view
  turns. The score is ships sunk. At the end their hidden ships are shown.

## How it's built
- `src/boards/ships.ts`: the rules and bots. Moves 0–99 are shots; 100–299 place the next ship
  (`100 + cell × 2 + down`), so a whole game is still one list of small whole numbers and the sync
  server doesn't change. Both fleets are in that list; the screen just doesn't show the other one.
- Bots: Easy mostly fires anywhere; Medium fires anywhere until it hits, then follows the ship;
  Hard works out where ships could still be, but hunts like Medium a third of the time so it can be
  beaten. Simulated: Medium beats Easy 78–96% and Hard 27–33%.
- Coins as Dots & Boxes Big (500 / 2,500 / 5,000; 2,500 on two phones).
