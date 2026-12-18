// QUACK bingo in a Play together room: a 4-seat table on the sync server (bingo/room.ts says what
// the moves mean). Boards owns the connection and hands every table message here; this draws the
// lobby, the game and the result, and when this phone is the caller it posts the calls and the duck
// friends' QUACK!s.
import type { BoardsHost } from './app-boards';
import { BINGO_COINS, deal, type Deal } from './bingo/bingo';
import { CLAIM, Caller, callerSeat, replayRoom, roomFriends, roomLevel, roomSeed } from './bingo/room';
import { tapMode } from './bingo/saved';
import { FRIEND_NAMES } from './engine/cards';
import type { TableClientMsg, TableMsg } from './engine/table-protocol';
import { person, type Opponent } from './game/results';
import { awardCoins, recordResult } from './game/save';
import { localKeyValue } from './game/store';
import { isPaid, markPaid, paidKey } from './sync/room-session';
import { BingoTable, type BingoPlayer } from './ui/bingo-table';
import { bingoLobbyScreen } from './ui/screens/bingo';
import { boardResultScreen, type BoardResult } from './ui/screens/games';

/** How often the caller looks at its clock. */
const TICK_MS = 200;
/** A move that didn't land (beaten to its place in the list, or dropped) goes again after this. */
const RESEND_MS = 1500;

export interface BingoSession {
  readonly last: TableMsg | null;
  readonly connected: boolean;
  send(msg: TableClientMsg): void;
}

interface Game {
  gameNo: number;
  d: Deal;
  players: BingoPlayer[];
  /** Which seats are duck friends. */
  ducks: boolean[];
  table: BingoTable;
  caller: Caller;
}

export class BingoRoom {
  private game: Game | null = null;
  private result: BoardResult | null = null;
  /** What the game on screen paid this phone (for the result). */
  private won = { gameNo: 0, coins: 0 };
  /** My QUACK! is on its way to the table. */
  private claiming = false;
  private sent = { n: -1, at: 0 };
  private timer = 0;

  constructor(
    private host: BoardsHost,
    private session: BingoSession,
    /** Leave the room for good. */
    private leave: () => void,
  ) {}

  destroy(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  /** Every message from the table. */
  table(msg: TableMsg): void {
    if (msg.phase === 'lobby') return this.lobby(msg);
    if (this.game?.gameNo !== msg.gameNo) this.open(msg);
    const g = this.game as Game;
    const state = replayRoom(g.d, msg.moves);
    if (state.winner !== null) {
      this.claiming = false;
      this.settle(msg, g, state.winner);
    }
    if (this.result) this.presence(msg);
    else g.table.update(state.calls, state.winner, msg.seats.map((s) => !!s && (!s.connected || s.gone)));
    this.drive();
  }

  /** The connection came or went. */
  status(): void {
    const msg = this.session.last;
    if (msg?.phase === 'lobby') this.lobby(msg);
  }

  /** The room closed. True when the result screen said so (else Boards shows why). */
  gone(): boolean {
    this.destroy();
    if (!this.result) return false;
    this.result.setAgain(null, 'The room closed.');
    return true;
  }

  private lobby(msg: TableMsg): void {
    this.host.show(
      bingoLobbyScreen({
        msg,
        connected: this.session.connected,
        start: () => this.session.send({ t: 'start' }),
        leave: () => this.host.showHome(),
      }),
    );
  }

  private open(msg: TableMsg): void {
    const me = this.host.player();
    const level = roomLevel(msg.game) ?? 'medium';
    const seed = roomSeed(msg.id, msg.gameNo);
    const friends = roomFriends(seed, msg.seats);
    const players = friends.map((f, i) => {
      const s = msg.seats[i];
      return s ? { name: s.name, avatar: s.avatar } : { name: FRIEND_NAMES[f ?? 'captain'], avatar: f ?? 'captain' };
    });
    const ducks = friends.map((f) => f !== null);
    const d = deal(seed);
    const { gameNo } = msg;
    this.result = null;
    this.claiming = false;
    this.sent = { n: -1, at: 0 };
    const table = new BingoTable({
      players,
      seat: msg.you,
      seed,
      marks: [],
      tap: tapMode(localKeyValue, me.id),
      table: me.equipped.table,
      sfx: this.host.sfx,
      claim: () => {
        this.claiming = true;
        this.drive();
      },
      leaveBox: ['Leave the room?', 'You can’t come back to this game.', 'Leave'],
      onLeave: () => {
        this.leave();
        this.host.showHome();
      },
      onEnd: (winner) => {
        const mine = winner === msg.you;
        const coins = this.won.gameNo === gameNo ? this.won.coins : 0;
        const foe = players[winner];
        this.result = boardResultScreen(this.host, { result: mine ? 0 : 1, foe, coins, againFirst: () => this.session.send({ t: 'again', gameNo }) });
        this.host.show(this.result);
        if (this.session.last) this.presence(this.session.last);
      },
    });
    this.game = { gameNo, d, players, ducks, table, caller: new Caller(d, level, ducks.flatMap((x, i) => (x ? [i] : []))) };
    this.host.show(table);
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.drive(), TICK_MS);
  }

  /** Post what this phone owes the table now: my QUACK!, or (as the caller) the next call or a duck friend's. */
  private drive(): void {
    const msg = this.session.last;
    const g = this.game;
    if (!g || !msg || msg.phase !== 'playing' || msg.gameNo !== g.gameNo || !this.session.connected) return;
    const state = replayRoom(g.d, msg.moves);
    if (state.winner !== null) return;
    const now = performance.now();
    let move: { seat: number; m: number } | null = null;
    if (this.claiming) move = { seat: msg.you, m: CLAIM };
    else if (callerSeat(msg.seats) === msg.you) {
      const next = g.caller.next(state, now);
      if (next) move = { seat: next.seat ?? msg.you, m: next.m };
    }
    const n = msg.moves.length;
    if (!move || (this.sent.n === n && now - this.sent.at < RESEND_MS)) return;
    this.sent = { n, at: now };
    this.session.send({ t: 'move', gameNo: msg.gameNo, n, ...move });
  }

  /** Count and pay a finished game, once, the moment the winning QUACK! arrives. */
  private settle(msg: TableMsg, g: Game, winner: number): void {
    const me = this.host.player().id;
    const key = paidKey(msg, me);
    if (isPaid(localKeyValue, key)) return;
    markPaid(localKeyValue, key);
    const won = winner === msg.you;
    const against: Opponent[] = g.players.flatMap((p, i) => (i === msg.you ? [] : [g.ducks[i] ? (p.avatar as Opponent) : person(p.name)]));
    const coins = won ? BINGO_COINS[roomLevel(msg.game) ?? 'medium'] : 0;
    this.host.store.update((s) => {
      const counted = recordResult(s, me, { game: 'bingo', level: 'people', against, won });
      return coins ? awardCoins(counted, me, coins) : counted;
    });
    this.won = { gameNo: msg.gameNo, coins };
  }

  /** Play again: who's still here and who has tapped it. */
  private presence(msg: TableMsg): void {
    const r = this.result;
    if (!r) return;
    const others = msg.seats.flatMap((s, i) => (s && !s.gone && i !== msg.you ? [{ s, i }] : []));
    const { gameNo } = msg;
    if (others.length === 0) r.setAgain(null, 'Everyone else left.');
    else if (msg.ready[msg.you]) r.setAgain(null, 'Waiting for the others…');
    else {
      const keen = others.find(({ i }) => msg.ready[i]);
      r.setAgain(() => this.session.send({ t: 'again', gameNo }), keen ? `${keen.s.name} wants to play again!` : undefined);
    }
  }
}
