// The open-board games in the app: solo against a bot, and on two phones through a table on the sync
// server (bingo rooms, up to four phones, use the same tables: app-bingo-room.ts). app.ts owns
// everything else and lends what's needed through `BoardsHost`.
import { BingoRoom } from './app-bingo-room';
import { roomLevel } from './bingo/room';
import { gameDef, payout, ROOM_LEVEL, type GameDef, type GameId, type PageId } from './boards';
import { replay, type Level, type Move, type Side } from './boards/rules';
import { loadBoard, nextFirst, saveBoard, type SavedBoard } from './boards/saved';
import { FRIENDS, FRIEND_NAMES, type FriendId } from './engine/cards';
import type { TableClientMsg, TableMsg } from './engine/table-protocol';
import { person } from './game/results';
import { awardCoins, recordResult, type Player } from './game/save';
import { localKeyValue, type SaveStore } from './game/store';
import { SYNC_URL } from './sync/config';
import { RoomSession, TABLE_KEY, isPaid, loadSavedRoom, markPaid, paidKey } from './sync/room-session';
import type { Sfx } from './ui/audio';
import { BoardTable } from './ui/board-table';
import type { Screen } from './ui/dom';
import { boardResultScreen, updateNeededScreen, waitingScreen, type BoardResult, type GamesNav } from './ui/screens/games';
import { goneScreen } from './ui/screens/lobby';

type TableSession = RoomSession<TableMsg, { game: string; seats?: number }, TableClientMsg>;

export interface BoardsHost extends GamesNav {
  readonly store: SaveStore;
  readonly sfx: Sfx;
  readonly familyCode: string | null;
  show(screen: Screen): void;
}

export class Boards {
  private session: TableSession | null = null;
  /** The two-phone game on screen. */
  private table: { board: BoardTable; gameNo: number } | null = null;
  private result: BoardResult | null = null;
  /** What the game on screen just paid (for the result). */
  private won = { gameNo: 0, coins: 0 };
  /** Coming back to a saved table: if it's gone, just go home quietly. */
  private resuming = false;
  /** The bingo room on screen, when the table is one. */
  private bingo: BingoRoom | null = null;

  constructor(private host: BoardsHost) {}

  // ---- against a bot -----------------------------------------------------------------------

  saved(page: PageId): SavedBoard | null {
    const b = loadBoard(localKeyValue, this.host.player().id, page);
    const g = b && gameDef(b.game);
    // A finished game was already paid for: nothing to come back to.
    return b && g && g.rules.result(replay(g.rules, b.first, b.moves)) === null ? b : null;
  }

  start(id: GameId, level: Level, foe?: FriendId): void {
    const me = this.host.player();
    const game = gameDef(id) as GameDef;
    const others = FRIENDS.filter((f) => f !== me.avatar);
    const b: SavedBoard = { game: id, level, foe: foe ?? others[Math.floor(Math.random() * others.length)], first: nextFirst(localKeyValue, me.id, game.page), moves: [] };
    saveBoard(localKeyValue, me.id, game.page, b);
    this.play(b, me);
  }

  resume(page: PageId): void {
    const b = this.saved(page);
    if (b) this.play(b, this.host.player());
    else this.host.showGame(page);
  }

  private play(b: SavedBoard, me: Player): void {
    const game = gameDef(b.game) as GameDef;
    const foe = { name: FRIEND_NAMES[b.foe], avatar: b.foe };
    this.host.show(
      new BoardTable({
        game,
        me,
        foe,
        table: me.equipped.table,
        sfx: this.host.sfx,
        first: b.first,
        moves: b.moves,
        level: b.level,
        onMoves: (moves) => {
          // The last move ends it: pay now, so closing the app on the spot can't lose or repeat it.
          const result = game.rules.result(replay(game.rules, b.first, moves));
          saveBoard(localKeyValue, me.id, game.page, result === null ? { ...b, moves } : null);
          if (result !== null) {
            this.host.store.update((s) => recordResult(s, me.id, { game: game.page, level: b.level, against: [b.foe], won: result === 0 }));
            this.pay(me.id, payout(game, b.level, result));
          }
        },
        onLeave: () => this.host.showGame(game.page),
        onEnd: (result, score) =>
          this.host.show(boardResultScreen(this.host, { result, score, foe, coins: payout(game, b.level, result), againFirst: () => this.start(b.game, b.level, b.foe) })),
      }),
    );
  }

  private pay(playerId: string, coins: number): void {
    if (coins > 0) this.host.store.update((s) => awardCoins(s, playerId, coins));
  }

  // ---- two phones --------------------------------------------------------------------------

  /** Back into a table this player was at. */
  resumeTable(playerId: string): boolean {
    const t = loadSavedRoom(localKeyValue, TABLE_KEY);
    if (!t || t.playerId !== playerId || !SYNC_URL || this.host.familyCode !== t.family) return false;
    this.resuming = true;
    this.open(t.room, undefined, t.token);
    return true;
  }

  open(room: string, make?: { game: string; seats?: number }, token?: string): void {
    const family = this.host.familyCode;
    if (!family || !SYNC_URL) return this.host.showHome();
    this.session?.stop();
    const p = this.host.player();
    const session: TableSession = new RoomSession({ base: SYNC_URL, family, room, me: { name: p.name, avatar: p.avatar, playerId: p.id }, make, token, kv: localKeyValue, path: 'table' });
    this.session = session;
    this.table = null;
    this.result = null;
    this.bingo?.destroy();
    this.bingo = null;
    this.won = { gameNo: 0, coins: 0 };
    this.showWaiting(null);
    session.subscribe((e) => {
      if (this.session !== session) return;
      if (e.t === 'status') this.onStatus(session);
      else if (e.t === 'gone') this.onGone(e.why);
      else this.onTable(session, e as TableMsg);
    });
  }

  /** Leave for good (a bot finishes the game on the other phone). */
  leave(): void {
    this.session?.leave();
    this.forget();
  }

  /** Stop, but remember the table (someone else is playing on this phone now). */
  stop(): void {
    this.session?.stop();
    this.forget();
  }

  private forget(): void {
    this.bingo?.destroy();
    this.bingo = null;
    this.session = null;
    this.table = null;
    this.result = null;
    this.resuming = false;
  }

  /** The app was hidden or is back. Hiding during a game tells the other player right away. */
  visible(on: boolean): void {
    if (on) this.session?.kick();
    else if (this.session?.last?.phase === 'playing') this.session.pause();
  }

  private showWaiting(msg: TableMsg | null): void {
    this.host.show(waitingScreen({ code: msg?.code ?? null, game: msg?.game ?? null, connected: !!this.session?.connected || !msg, leave: () => this.host.showHome() }));
  }

  private onStatus(session: TableSession): void {
    const msg = session.last;
    if (!msg) return;
    if (this.bingo) return this.bingo.status();
    if (msg.phase === 'lobby') this.showWaiting(msg);
    else this.presence(msg);
  }

  private onGone(why: 'not-found' | 'full' | 'closed' | 'started'): void {
    const quiet = this.resuming && (why === 'not-found' || why === 'closed' || why === 'started');
    const result = this.result;
    const game = this.session?.last?.game;
    const page = gameDef(game)?.page;
    const told = this.bingo?.gone() ?? false;
    this.forget();
    if (told) return;
    if (result) return result.setAgain(null, 'The room closed.');
    if (quiet) return this.host.showHome();
    const together = () => (roomLevel(game) ? this.host.showBingoTogether() : page ? this.host.showTablesTogether(page) : this.host.showHome());
    this.host.show(goneScreen(why, () => this.host.showHome(), together));
  }

  private presence(msg: TableMsg): void {
    const foe = msg.seats[msg.you === 0 ? 1 : 0];
    if (!foe) return;
    if (this.result) {
      const { gameNo } = msg;
      if (foe.gone) this.result.setAgain(null, `${foe.name} left.`);
      else if (msg.ready[msg.you]) this.result.setAgain(null, `Waiting for ${foe.name}…`);
      else this.result.setAgain(() => this.session?.send({ t: 'again', gameNo }), msg.ready[msg.you === 0 ? 1 : 0] ? `${foe.name} wants to play again!` : undefined);
      return;
    }
    this.table?.board.setPresence(foe, !!this.session?.connected);
  }

  private onTable(session: TableSession, msg: TableMsg): void {
    if (roomLevel(msg.game)) {
      this.resuming = false;
      this.bingo ??= new BingoRoom(this.host, session, () => this.leave());
      return this.bingo.table(msg);
    }
    const game = gameDef(msg.game);
    if (!game) {
      this.leave();
      return this.host.show(updateNeededScreen(() => this.host.showHome()));
    }
    this.resuming = false;
    if (msg.phase === 'lobby') return this.showWaiting(msg);
    // Seats as this phone sees them: 0 is always you.
    const mine = (seat: Side): Side => (seat === msg.you ? 0 : 1);
    const moves: Move[] = msg.moves.map((m) => ({ seat: mine(m.seat as Side), m: m.m }));
    this.settle(msg, game, moves, mine);
    if (this.table?.gameNo !== msg.gameNo) this.openBoard(session, msg, game, mine(((msg.gameNo - 1) % 2) as Side), moves);
    else if (!this.result) this.table.board.update(moves);
    this.presence(msg);
  }

  /** Pay a finished game, once, the moment its last move arrives. */
  private settle(msg: TableMsg, game: GameDef, moves: Move[], mine: (s: Side) => Side): void {
    const result = game.rules.result(replay(game.rules, mine(((msg.gameNo - 1) % 2) as Side), moves));
    const me = this.host.player().id;
    const key = paidKey(msg, me);
    if (result === null || isPaid(localKeyValue, key)) return;
    markPaid(localKeyValue, key);
    const foe = msg.seats[msg.you === 0 ? 1 : 0];
    this.host.store.update((s) => recordResult(s, me, { game: game.page, level: 'people', against: [foe ? person(foe.name) : person('?')], won: result === 0 }));
    this.won = { gameNo: msg.gameNo, coins: payout(game, ROOM_LEVEL, result) };
    this.pay(me, this.won.coins);
  }

  private openBoard(session: TableSession, msg: TableMsg, game: GameDef, first: Side, moves: Move[]): void {
    const me = this.host.player();
    const foe = msg.seats[msg.you === 0 ? 1 : 0] as NonNullable<TableMsg['seats'][1]>;
    const { gameNo } = msg;
    this.result = null;
    const board = new BoardTable({
      game,
      me,
      foe,
      table: me.equipped.table,
      sfx: this.host.sfx,
      first,
      moves,
      level: ROOM_LEVEL,
      send: (n, move) => session.send({ t: 'move', gameNo, n, seat: (move.seat === 0 ? msg.you : 1 - msg.you) as Side, m: move.m }),
      onLeave: () => this.host.showHome(),
      onEnd: (result, score) => {
        const coins = this.won.gameNo === gameNo ? this.won.coins : 0;
        this.result = boardResultScreen(this.host, { result, score, foe, coins, againFirst: () => session.send({ t: 'again', gameNo }) });
        this.host.show(this.result);
        if (session.last) this.presence(session.last);
      },
    });
    this.table = { board, gameNo };
    this.host.show(board);
  }
}
