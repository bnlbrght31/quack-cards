// Whole games played by computer players only, for balance tests: the kid's seat (0) is played
// by `kidBrain`, everyone else as they would be in a real game at difficulty `d`.
import { brainFor, chooseAction, willQuack, type Brain } from './ai';
import { apply, newGame, type Difficulty } from './game';
import { createRng } from './rng';

export const MAX_ACTIONS = 4000;

export function playGame(seed: number, d: Difficulty, kidBrain: Brain): { winner: number; turns: number } {
  const rand = createRng(seed ^ 0x9e3779b9);
  let s = newGame(seed);
  let turns = 0;
  for (let i = 0; i < MAX_ACTIONS && s.winner === null; i++) {
    const seat = s.turn;
    const brain = seat === 0 ? kidBrain : brainFor(seat, d);
    const action = chooseAction(s, seat, brain, rand);
    if (action.type === 'play' && s.hands[seat].length === 2 && willQuack(brain, rand)) s = apply(s, { type: 'quack', seat }).state;
    const r = apply(s, action);
    s = r.state;
    turns += r.events.filter((e) => e.type === 'turn').length;
    if (s.winner === null && s.unquacked !== null) s = apply(s, { type: 'catch' }).state;
  }
  return { winner: s.winner ?? -1, turns };
}
