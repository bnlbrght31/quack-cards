// The computer players. Each one decides from what it is allowed to see: its own hand, its
// teammate's hand (teammates' hands are face-up to each other) and the public table.
//
//   easy    — random legal card, never bluffs a Draw 4, never challenges, stacks half the time
//   medium  — half the time a hard choice, half the time random; bluffs sometimes, challenges sometimes
//   hard    — scores every move, bluffs when the next opponent is close to winning, challenges on the odds
//   partner — your teammate: hard, but always honest (never bluffs a Draw 4)
import { COLORS, isWild, makeDeck, type Card, type Color } from './cards';
import { canChallenge, legalPlays, nextSeat, partnerOf, type Action, type Difficulty, type GameState } from './game';

export type Brain = 'easy' | 'medium' | 'hard' | 'partner';
type Rand = () => number;

/** Your teammate (seat 2) is always the partner brain; the opponents play at the chosen difficulty. */
export function brainFor(seat: number, d: Difficulty): Brain {
  return seat === 2 ? 'partner' : d;
}

/** Whether a computer player remembers to call Quack! (only easy ones forget). */
export function willQuack(brain: Brain, rand: Rand): boolean {
  return brain === 'easy' ? rand() >= 0.3 : true;
}

const DECK_COUNT_BY_COLOR = (() => {
  const counts: Record<Color, number> = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of makeDeck()) if (c.color) counts[c.color]++;
  return counts;
})();
const DECK_SIZE = makeDeck().length;

/** log of n choose k, for the challenge odds. */
function logChoose(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  let r = 0;
  for (let i = 0; i < k; i++) r += Math.log(n - i) - Math.log(i + 1);
  return r;
}

/**
 * The chance that `target` held a card of `color`, from what `seat` can see: its own hand, its
 * partner's hand and the discard pile are known; everything else is equally likely to be anywhere.
 */
export function chanceHeldColor(s: GameState, seat: number, target: number, color: Color): number {
  const seen = [...s.hands[seat], ...s.hands[partnerOf(seat)], ...s.discard];
  const unseen = DECK_SIZE - seen.length;
  const unseenColor = DECK_COUNT_BY_COLOR[color] - seen.filter((c) => c.color === color).length;
  const h = s.hands[target].length;
  if (unseenColor <= 0 || h <= 0) return 0;
  return 1 - Math.exp(logChoose(unseen - unseenColor, h) - logChoose(unseen, h));
}

const countColor = (cards: Card[], color: Color): number => cards.filter((c) => c.color === color).length;

/** The color to name for a wild: the one we (and, for smart brains, our partner) hold most of. */
function pickColor(s: GameState, seat: number, without: Card, brain: Brain, rand: Rand): Color {
  const mine = s.hands[seat].filter((c) => c.id !== without.id);
  if (brain === 'easy' && rand() < 0.5) return COLORS[Math.floor(rand() * 4)];
  const partner = brain === 'hard' || brain === 'partner' ? s.hands[partnerOf(seat)] : [];
  let best: Color = COLORS[Math.floor(rand() * 4)];
  let bestScore = -1;
  for (const color of COLORS) {
    const score = countColor(mine, color) + 0.5 * countColor(partner, color) + rand() * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = color;
    }
  }
  return best;
}

const play = (s: GameState, seat: number, card: Card, brain: Brain, rand: Rand): Action =>
  isWild(card)
    ? { type: 'play', seat, cardId: card.id, color: pickColor(s, seat, card, brain, rand) }
    : { type: 'play', seat, cardId: card.id };

/** Would playing this Draw 4 be a bluff (we hold a card of the color in play)? */
const isBluff = (s: GameState, seat: number, card: Card): boolean =>
  card.kind === 'wild4' && s.pending === 0 && s.hands[seat].some((c) => c.color === s.color);

/** How much a smart player likes a card. Higher is better. */
function score(s: GameState, seat: number, card: Card): number {
  const hand = s.hands[seat];
  const next = nextSeat(s, seat);
  const nextCards = s.hands[next].length;
  const partner = s.hands[partnerOf(seat)];
  const danger = nextCards <= 2 ? 8 : nextCards <= 3 ? 5 : 0;
  let v = 0;
  switch (card.kind) {
    case 'draw2':
      v = 3 + danger;
      break;
    case 'skip':
      v = 2 + danger;
      break;
    case 'reverse':
      // Sends the turn to the other opponent: good when the next one is the closer to winning.
      v = 1 + (nextCards < s.hands[(seat - s.dir + 4) % 4].length ? 3 : 0);
      break;
    case 'wild':
      v = hand.length > 2 ? -5 : 1;
      break;
    case 'wild4':
      v = 2 + danger - (hand.length > 3 ? 6 : 0);
      break;
    default:
      v = 0;
  }
  if (card.color) v += 0.5 * countColor(hand, card.color) + 0.7 * countColor(partner, card.color);
  return v;
}

function smartChoice(s: GameState, seat: number, cards: Card[], rand: Rand): Card {
  let best = cards[0];
  let bestScore = -Infinity;
  for (const c of cards) {
    const v = score(s, seat, c) + rand() * 0.1;
    if (v > bestScore) {
      bestScore = v;
      best = c;
    }
  }
  return best;
}

/** Cards this brain is willing to play now (honest brains drop bluff Draw 4s). */
function candidates(s: GameState, seat: number, brain: Brain, rand: Rand): Card[] {
  const legal = legalPlays(s, seat);
  return legal.filter((c) => {
    if (!isBluff(s, seat, c)) return true;
    if (brain === 'easy' || brain === 'partner') return false;
    if (brain === 'medium') return rand() < 0.2;
    return s.hands[nextSeat(s, seat)].length <= 3; // hard
  });
}

function respondToStack(s: GameState, seat: number, brain: Brain, rand: Rand): Action {
  const stackers = legalPlays(s, seat);
  const challengeable = canChallenge(s, seat);
  if (brain === 'easy') {
    if (stackers.length > 0 && rand() < 0.5) return play(s, seat, stackers[Math.floor(rand() * stackers.length)], brain, rand);
    return { type: 'take', seat };
  }
  let p = 0;
  if (challengeable && s.lastWild4) p = chanceHeldColor(s, seat, s.lastWild4.seat, s.lastWild4.color);
  // Challenging costs 2 extra cards when wrong and saves the whole stack when right.
  const worthIt = p > 2 / (s.pending + 2) + 0.05;
  const smart = brain !== 'medium' || rand() < 0.5;
  if (challengeable && smart && p > 0.7) return { type: 'challenge', seat };
  if (stackers.length > 0) {
    const cheapest = stackers.find((c) => c.kind === 'draw2') ?? stackers[0];
    return play(s, seat, cheapest, brain, rand);
  }
  if (challengeable && (smart ? worthIt : rand() < 0.25)) return { type: 'challenge', seat };
  return { type: 'take', seat };
}

/** The action a computer player takes on its turn. Only reads what that seat may see. */
export function chooseAction(s: GameState, seat: number, brain: Brain, rand: Rand): Action {
  if (s.pending > 0) return respondToStack(s, seat, brain, rand);

  if (s.drawn !== null) {
    const card = candidates(s, seat, brain, rand).find((c) => c.id === s.drawn);
    if (!card) return { type: 'keep', seat };
    if ((brain === 'hard' || brain === 'partner') && isWild(card) && s.hands[seat].length > 3) return { type: 'keep', seat };
    return play(s, seat, card, brain, rand);
  }

  const cards = candidates(s, seat, brain, rand);
  if (cards.length === 0) return { type: 'draw', seat };
  if (brain === 'easy') {
    // Easy friends dawdle: sometimes they draw when they could play, and they'd rather play a number.
    if (rand() < 0.2) return { type: 'draw', seat };
    const numbers = cards.filter((c) => c.kind === 'num');
    const pool = numbers.length > 0 && rand() < 0.7 ? numbers : cards;
    return play(s, seat, pool[Math.floor(rand() * pool.length)], brain, rand);
  }
  const smart = brain === 'hard' || brain === 'partner' || (brain === 'medium' && rand() < 0.5);
  const card = smart ? smartChoice(s, seat, cards, rand) : cards[Math.floor(rand() * cards.length)];
  return play(s, seat, card, brain, rand);
}
