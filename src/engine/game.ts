// The rules, as a pure reducer: apply(state, action) → new state + the events that happened, in
// order, for the table to animate. The given state is never changed.
//
// House rules (see the design doc): stack Draw 2 on Draw 2 and Draw 4 on either; challenge the
// last Draw 4 of a stack; draw 1 when you can't (or don't want to) play; Quack! on your last card.
import { isWild, makeDeck, type Card, type Color } from './cards';
import { stepRng } from './rng';

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface GameState {
  /** Hands by seat: 0 = you (bottom), 1 = left, 2 = teammate (top), 3 = right. */
  hands: Card[][];
  /** Draw pile; the end of the array is the top. */
  deck: Card[];
  /** Discard pile; the end of the array is the top. */
  discard: Card[];
  /** The color in play (a wild's chosen color). */
  color: Color;
  turn: number;
  dir: 1 | -1;
  /** Stacked draw total waiting for the seat to move (0 = none). */
  pending: number;
  pendingKind: 'draw2' | 'wild4' | null;
  /** The last Draw 4 of the pending stack: who, the color in play before it, and whether they held that color. */
  lastWild4: { seat: number; guilty: boolean; color: Color } | null;
  /** The card just drawn this turn, which may be played; "keep" ends the turn instead. */
  drawn: number | null;
  /** Seat has called Quack! since it last drew. */
  quacked: boolean[];
  /** Seat that went down to one card without calling Quack! (catchable). */
  unquacked: number | null;
  /** Winning team (0 = you + teammate, 1 = opponents), or null while playing. */
  winner: number | null;
  rngState: number;
}

export type Action =
  | { type: 'play'; seat: number; cardId: number; color?: Color }
  | { type: 'draw'; seat: number }
  | { type: 'keep'; seat: number }
  | { type: 'take'; seat: number }
  | { type: 'challenge'; seat: number }
  | { type: 'quack'; seat: number }
  | { type: 'catch' }
  /** The seat's 10 seconds ran out: take a waiting stack, keep a drawn card, or draw 1 and pass. */
  | { type: 'timeout'; seat: number }
  /** The game clock ran out: the team holding fewer points wins. */
  | { type: 'timeUp' };

export type GameEvent =
  | { type: 'play'; seat: number; card: Card; color: Color }
  | { type: 'draw'; seat: number; count: number; reason: 'normal' | 'stack' | 'challenge' | 'quack' }
  | { type: 'skip'; seat: number }
  | { type: 'reverse'; dir: 1 | -1 }
  | { type: 'challenge'; seat: number; target: number; guilty: boolean; count: number }
  | { type: 'quack'; seat: number }
  | { type: 'caught'; seat: number }
  | { type: 'reshuffle' }
  | { type: 'turn'; seat: number }
  | { type: 'win'; team: number; seat: number }
  | { type: 'timeUp'; team: number; points: [number, number] };

export class IllegalAction extends Error {}

export const SEATS = 4;
export const HAND_SIZE = 7;
export const QUACK_PENALTY = 2;
export const CHALLENGE_PENALTY = 2;
/** The game clock, and each kid's time to move. */
export const GAME_CLOCK_MS = 3 * 60_000;
export const TURN_MS = 10_000;
/** How long a room waits for the shuffle-and-deal animation before its clocks start. */
export const DEAL_MS = 3000;
/** How long you have to tap Quack! after going down to one card. */
export const QUACK_GRACE_MS = { easy: 4000, medium: 2500, hard: 1500 } as const;

export const teamOf = (seat: number): number => seat % 2;
export const partnerOf = (seat: number): number => (seat + 2) % SEATS;

export function nextSeat(s: GameState, from: number = s.turn): number {
  return (from + s.dir + SEATS) % SEATS;
}

/** Points a card counts against its team when the clock runs out. */
export function cardPoints(card: Card): number {
  if (card.kind === 'num') return card.value ?? 0;
  return isWild(card) ? 50 : 20;
}

/** Points still in each team's hands: [you + teammate, opponents]. */
export function teamPoints(s: GameState): [number, number] {
  const pts: [number, number] = [0, 0];
  s.hands.forEach((hand, seat) => hand.forEach((c) => (pts[teamOf(seat)] += cardPoints(c))));
  return pts;
}

export const topCard = (s: GameState): Card => s.discard[s.discard.length - 1];

/** Whether a card may go on the pile, ignoring whose turn it is and the drawn-card rule. */
export function fits(s: GameState, card: Card): boolean {
  if (s.pending > 0) {
    if (card.kind === 'wild4') return true;
    return s.pendingKind === 'draw2' && card.kind === 'draw2';
  }
  if (isWild(card)) return true;
  if (card.color === s.color) return true;
  const top = topCard(s);
  if (card.kind === 'num') return top.kind === 'num' && top.value === card.value;
  return card.kind === top.kind;
}

export function legalPlays(s: GameState, seat: number): Card[] {
  if (s.winner !== null || seat !== s.turn) return [];
  if (s.drawn !== null) return s.hands[seat].filter((c) => c.id === s.drawn && fits(s, c));
  return s.hands[seat].filter((c) => fits(s, c));
}

export function canChallenge(s: GameState, seat: number): boolean {
  return s.winner === null && seat === s.turn && s.pendingKind === 'wild4' && s.lastWild4 !== null;
}

function shuffleWith(s: GameState, cards: Card[]): void {
  for (let i = cards.length - 1; i > 0; i--) {
    const r = stepRng(s.rngState);
    s.rngState = r.state;
    const j = Math.floor(r.value * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
}

/** A fresh game: shuffled deck, 7 cards each, a number card face up, seat 0 to play. */
export function newGame(seed: number): GameState {
  const s: GameState = {
    hands: [[], [], [], []],
    deck: makeDeck(),
    discard: [],
    color: 'red',
    turn: 0,
    dir: 1,
    pending: 0,
    pendingKind: null,
    lastWild4: null,
    drawn: null,
    quacked: [false, false, false, false],
    unquacked: null,
    winner: null,
    rngState: seed >>> 0,
  };
  shuffleWith(s, s.deck);
  for (let i = 0; i < HAND_SIZE; i++) for (let seat = 0; seat < SEATS; seat++) s.hands[seat].push(s.deck.pop() as Card);
  // Flip until a number card shows; anything else goes to the bottom of the deck.
  for (;;) {
    const card = s.deck.pop() as Card;
    if (card.kind === 'num') {
      s.discard.push(card);
      s.color = card.color as Color;
      break;
    }
    s.deck.unshift(card);
  }
  return s;
}

/** Move up to `count` cards into a hand, reshuffling the discard pile in when the deck runs out. */
function drawCards(s: GameState, seat: number, count: number, events: GameEvent[]): number {
  let got = 0;
  for (; got < count; got++) {
    if (s.deck.length === 0) {
      if (s.discard.length <= 1) break;
      const top = s.discard.pop() as Card;
      s.deck = s.discard;
      s.discard = [top];
      shuffleWith(s, s.deck);
      events.push({ type: 'reshuffle' });
    }
    s.hands[seat].push(s.deck.pop() as Card);
  }
  if (got > 0) s.quacked[seat] = false;
  return got;
}

function draw(s: GameState, seat: number, count: number, reason: 'normal' | 'stack' | 'challenge' | 'quack', events: GameEvent[]): void {
  const reshuffles: GameEvent[] = [];
  const got = drawCards(s, seat, count, reshuffles);
  events.push(...reshuffles, { type: 'draw', seat, count: got, reason });
}

function clearStack(s: GameState): void {
  s.pending = 0;
  s.pendingKind = null;
  s.lastWild4 = null;
}

function passTurn(s: GameState, to: number, events: GameEvent[]): void {
  s.turn = to;
  s.drawn = null;
  events.push({ type: 'turn', seat: to });
}

const illegal = (why: string): never => {
  throw new IllegalAction(why);
};

export function apply(state: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  if (state.winner !== null) illegal('game over');
  const s: GameState = structuredClone(state);
  const events: GameEvent[] = [];

  if (action.type === 'catch') {
    const seat = s.unquacked;
    if (seat === null) return { state, events };
    s.unquacked = null;
    events.push({ type: 'caught', seat });
    draw(s, seat, QUACK_PENALTY, 'quack', events);
    return { state: s, events };
  }

  if (action.type === 'timeUp') {
    const points = teamPoints(s);
    const cards = [0, 1].map((team) => s.hands.reduce((n, h, seat) => n + (teamOf(seat) === team ? h.length : 0), 0));
    // Fewer points wins; then fewer cards; a full tie goes to your team.
    const team = points[1] < points[0] || (points[1] === points[0] && cards[1] < cards[0]) ? 1 : 0;
    s.winner = team;
    s.drawn = null;
    events.push({ type: 'timeUp', team, points });
    return { state: s, events };
  }

  if (action.type === 'quack') {
    if (s.hands[action.seat].length > 2) illegal('quack needs two cards or fewer');
    s.quacked[action.seat] = true;
    if (s.unquacked === action.seat) s.unquacked = null;
    events.push({ type: 'quack', seat: action.seat });
    return { state: s, events };
  }

  const seat = action.seat;
  if (seat !== s.turn) illegal('not your turn');
  const hand = s.hands[seat];

  switch (action.type) {
    case 'play': {
      const card = hand.find((c) => c.id === action.cardId);
      if (!card || !legalPlays(s, seat).some((c) => c.id === card.id)) illegal('card not playable');
      const played = card as Card;
      if (isWild(played) && !action.color) illegal('a wild needs a color');
      const colorBefore = s.color;
      s.hands[seat] = hand.filter((c) => c.id !== played.id);
      s.discard.push(played);
      s.color = isWild(played) ? (action.color as Color) : (played.color as Color);
      events.push({ type: 'play', seat, card: played, color: s.color });

      if (s.hands[seat].length === 0) {
        s.winner = teamOf(seat);
        s.drawn = null;
        events.push({ type: 'win', team: s.winner, seat });
        return { state: s, events };
      }
      if (s.hands[seat].length === 1 && !s.quacked[seat]) s.unquacked = seat;

      if (played.kind === 'draw2' || played.kind === 'wild4') {
        s.pending += played.kind === 'draw2' ? 2 : 4;
        s.pendingKind = played.kind;
        if (played.kind === 'wild4') {
          const guilty = s.hands[seat].some((c) => c.color === colorBefore);
          s.lastWild4 = { seat, guilty, color: colorBefore };
        }
        passTurn(s, nextSeat(s), events);
      } else if (played.kind === 'skip') {
        const skipped = nextSeat(s);
        events.push({ type: 'skip', seat: skipped });
        passTurn(s, nextSeat(s, skipped), events);
      } else if (played.kind === 'reverse') {
        s.dir = s.dir === 1 ? -1 : 1;
        events.push({ type: 'reverse', dir: s.dir });
        passTurn(s, nextSeat(s), events);
      } else {
        passTurn(s, nextSeat(s), events);
      }
      return { state: s, events };
    }

    case 'draw': {
      if (s.pending > 0) illegal('take the stack instead');
      if (s.drawn !== null) illegal('already drew');
      const before = s.hands[seat].length;
      draw(s, seat, 1, 'normal', events);
      const got = s.hands[seat].length > before ? s.hands[seat][s.hands[seat].length - 1] : null;
      if (got && fits(s, got)) s.drawn = got.id;
      else passTurn(s, nextSeat(s), events);
      return { state: s, events };
    }

    case 'keep': {
      if (s.drawn === null) illegal('nothing drawn');
      passTurn(s, nextSeat(s), events);
      return { state: s, events };
    }

    case 'take': {
      if (s.pending === 0) illegal('nothing to take');
      draw(s, seat, s.pending, 'stack', events);
      clearStack(s);
      passTurn(s, nextSeat(s), events);
      return { state: s, events };
    }

    case 'timeout': {
      if (s.pending > 0) {
        draw(s, seat, s.pending, 'stack', events);
        clearStack(s);
      } else if (s.drawn === null) {
        draw(s, seat, 1, 'normal', events);
      }
      passTurn(s, nextSeat(s), events);
      return { state: s, events };
    }

    case 'challenge': {
      if (!canChallenge(s, seat)) illegal('nothing to challenge');
      const { seat: target, guilty } = s.lastWild4 as { seat: number; guilty: boolean; color: Color };
      const total = s.pending;
      clearStack(s);
      if (guilty) {
        events.push({ type: 'challenge', seat, target, guilty, count: total });
        draw(s, target, total, 'challenge', events);
        // The challenger now takes a normal turn.
      } else {
        events.push({ type: 'challenge', seat, target, guilty, count: total + CHALLENGE_PENALTY });
        draw(s, seat, total + CHALLENGE_PENALTY, 'challenge', events);
        passTurn(s, nextSeat(s), events);
      }
      return { state: s, events };
    }
  }
}
