// The app: which screen is showing, the save, sound and family sync.
import { FRIENDS, FRIEND_NAMES, type FriendId } from './engine/cards';
import { newGame, type Difficulty } from './engine/game';
import { openPack } from './game/collection';
import { dayKey, daysBefore, settleDays } from './game/daily';
import { award, addPlayer, awardCoins, balance, buy, equip, recordResult, removePlayer, setGame, totalWins, COINS, MAX_PLAYERS, type Player, type SavedGame } from './game/save';
import { chasing, countStreak, hasTree, letGo, loadStreak, savePrice, saveStreak } from './game/streak';
import { Boards } from './app-boards';
import { gameDef, type GameDef, type GameId, type PageId } from './boards';
import type { Level } from './boards/rules';
import { ANY, person } from './game/results';
import { SaveStore, localKeyValue, requestPersistentStorage } from './game/store';
import { SYNC_URL } from './sync/config';
import { QuackSync, httpApi } from './sync/quack-sync';
import { RoomSession, isPaid, loadSavedRoom, markPaid, paidKey } from './sync/room-session';
import { roomsApi, type RoomEntry } from './sync/rooms-api';
import type { RoomMsg } from './engine/room-protocol';
import { goneScreen, lobbyScreen, seatName } from './ui/screens/lobby';
import { knowsGame } from './ui/board-table';
import { roomIsDealing } from './ui/deal';
import { togetherScreen } from './ui/screens/together';
import { Sfx } from './ui/audio';
import type { Screen } from './ui/dom';
import { binderScreen } from './ui/screens/binder';
import { boardScreen, type BoardView } from './ui/screens/board';
import { grownupsScreen } from './ui/screens/grownups';
import { boardGameScreen, boardResultScreen, newBoardScreen, pickGameScreen, quackScreen, updateNeededScreen, type GamesNav } from './ui/screens/games';
import { newGameScreen, newPlayerScreen, profilesScreen, resultScreen } from './ui/screens/menus';
import { packScreen } from './ui/screens/pack';
import { shopScreen } from './ui/screens/shop';
import { Table } from './ui/table';
import { BINGO_COINS, SEATS } from './bingo/bingo';
import { roomGameId, roomLevel } from './bingo/room';
import { loadBingo, saveBingo, setTapMode, tapMode, type SavedBingo } from './bingo/saved';
import { BingoTable, READY_MS } from './ui/bingo-table';
import { bingoScreen, newBingoScreen } from './ui/screens/bingo';
import type { StreakView } from './ui/screens/streak';

/** Players a device may add by hand (linked families can bring more). */
const MAX_LOCAL = MAX_PLAYERS;

const now = () => new Date().toISOString();
const SEEN_KEY = 'qk-crowns-seen';
/** A crown older than this is old news on a newly linked device: no celebration. */
const CELEBRATE_DAYS = 3;

export class App implements GamesNav {
  store = new SaveStore();
  sfx = new Sfx();
  sync = new QuackSync(this.store, SYNC_URL ? httpApi(SYNC_URL) : null);
  private current: Screen | null = null;
  /** Redraws the game page on screen, if one is (its Play together button may appear). */
  private refreshPage: (() => void) | null = null;
  private boards = new Boards(this);
  // Play together
  private rooms = SYNC_URL ? roomsApi(SYNC_URL) : null;
  private roomsOk = false;
  private tablesOk = false;
  private session: RoomSession | null = null;
  /** Which room screen is showing (null = none, or the kid went elsewhere). */
  private roomScreen: 'lobby' | 'table' | 'result' | null = null;
  private roomTable: { table: Table; gameNo: number; g: SavedGame } | null = null;
  /** Reconnecting to a saved room: if it's gone, just go home quietly. */
  private resuming = false;
  private playerId: string | null = null;
  /** A new version was downloaded: reload at the next calm moment (the player picker). */
  updateReady = false;

  constructor(private root: HTMLElement) {
    // iOS counts a click as a real tap for sound; pointerdown gets the sound going a moment sooner.
    for (const type of ['pointerdown', 'click']) root.addEventListener(type, () => this.sfx.unlock());
  }

  async start(): Promise<void> {
    requestPersistentStorage();
    this.settle();
    this.showProfiles();
    // Finished days are settled from the family's numbers once a sync has brought them in.
    this.sync.subscribe((st) => {
      if (st.kind === 'ok') {
        this.settle();
        void this.checkRooms();
      }
    });
    if (this.sync.code) void this.sync.syncNow();
    document.addEventListener('visibilitychange', () => {
      this.boards.visible(document.visibilityState === 'visible');
      if (document.visibilityState !== 'visible') return;
      this.settle();
      if (this.sync.code) void this.sync.syncNow();
      // Back from sleep: a room's socket may be dead without knowing it.
      this.session?.kick();
    });
  }

  /** Crown the winners of finished days (only from synced numbers when the family is linked). */
  private settle(): void {
    const st = this.sync.state.kind;
    if (this.sync.code && st !== 'ok' && st !== 'waiting') return;
    const today = dayKey(new Date());
    const before = this.store.data;
    const after = settleDays(before, today, now());
    if (after !== before) this.store.update(() => after);
  }

  private seenCrowns(): Set<string> {
    try {
      const raw = JSON.parse(localKeyValue.get(SEEN_KEY) ?? '[]');
      return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      return new Set();
    }
  }

  unseenCrowns(): string[] {
    const p = this.player();
    const seen = this.seenCrowns();
    const from = daysBefore(dayKey(new Date()), CELEBRATE_DAYS);
    return Object.keys(p.crowns).filter((day) => day >= from && !seen.has(`${p.id}:${day}`)).sort();
  }

  markCrownsSeen(): void {
    const p = this.player();
    const seen = this.seenCrowns();
    for (const day of Object.keys(p.crowns)) seen.add(`${p.id}:${day}`);
    localKeyValue.set(SEEN_KEY, JSON.stringify([...seen].slice(-200)));
  }

  show(screen: Screen): void {
    this.refreshPage = null;
    this.current?.destroy?.();
    this.current = screen;
    this.root.replaceChildren(screen.el);
  }

  // ---- data -------------------------------------------------------------------------------

  players(): Player[] {
    return this.store.data.players;
  }

  player(): Player {
    const p = this.store.data.players.find((x) => x.id === this.playerId);
    if (!p) throw new Error('no player');
    return p;
  }

  savedGame(): SavedGame | null {
    return (this.playerId && this.store.data.games[this.playerId]) || null;
  }

  canAddPlayer(): boolean {
    return this.players().length < Math.max(MAX_LOCAL, 12);
  }

  choosePlayer(id: string): void {
    this.playerId = id;
    // Back into a Play together room this player was in.
    const saved = loadSavedRoom(localKeyValue);
    if (saved && saved.playerId === id && this.rooms && this.sync.code === saved.family) {
      this.resuming = true;
      this.openRoom(saved.room, undefined, saved.token);
      return;
    }
    if (this.boards.resumeTable(id)) return;
    this.showHome();
  }

  addPlayer(name: string, avatar: FriendId): void {
    const before = new Set(this.players().map((p) => p.id));
    this.store.update((s) => addPlayer(s, name, avatar, now()));
    const added = this.players().find((p) => !before.has(p.id));
    if (added) this.choosePlayer(added.id);
  }

  // ---- screens -------------------------------------------------------------------------------

  showProfiles(): void {
    if (this.updateReady) {
      location.reload();
      return;
    }
    this.playerId = null;
    this.session?.stop();
    this.session = null;
    this.boards.stop();
    this.roomScreen = null;
    this.show(profilesScreen(this));
  }

  showNewPlayer(): void {
    this.show(newPlayerScreen(this));
  }

  showHome(): void {
    if (!this.playerId || !this.players().some((p) => p.id === this.playerId)) return this.showProfiles();
    this.settle();
    this.leaveRooms();
    this.show(pickGameScreen(this));
    void this.checkRooms();
  }

  /** The menus mean out of any room (a bot takes the seat in a game). */
  private leaveRooms(): void {
    this.session?.leave();
    this.session = null;
    this.roomTable = null;
    this.roomScreen = null;
    this.boards.leave();
  }

  showQuack(): void {
    this.leaveRooms();
    this.show(quackScreen(this));
    this.refreshPage = () => this.showQuack();
    void this.checkRooms();
  }

  // ---- board games -----------------------------------------------------------------------------

  get familyCode(): string | null {
    return this.sync.code;
  }

  showGame(page: PageId): void {
    this.leaveRooms();
    this.show(boardGameScreen(this, page));
    this.refreshPage = () => this.showGame(page);
    void this.checkRooms();
  }

  hasSavedBoard(page: PageId): boolean {
    return this.boards.saved(page) !== null;
  }

  resumeBoard(page: PageId): void {
    this.boards.resume(page);
  }

  showNewBoard(page: PageId): void {
    this.show(newBoardScreen(this, page));
  }

  startBoard(id: GameId, level: Level): void {
    this.boards.start(id, level);
  }

  canPlayTables(): boolean {
    return this.tablesOk && this.canPlayTogether();
  }

  showTablesTogether(page: PageId): void {
    this.openTogether(page);
  }

  // ---- Play together ---------------------------------------------------------------------------

  canPlayTogether(): boolean {
    return this.roomsOk && !!this.sync.code && !!this.rooms;
  }

  /** Whether the family's sync server has rooms and tables (an older one doesn't); shows the buttons when it does. */
  private async checkRooms(): Promise<void> {
    const code = this.sync.code;
    if (this.roomsOk && this.tablesOk) return;
    const has = async (which: 'rooms' | 'tables') => !!(code && this.rooms && (await this.rooms.list(code, which)) !== null);
    const [rooms, tables] = await Promise.all([this.roomsOk || has('rooms'), this.tablesOk || has('tables')]);
    if (rooms === this.roomsOk && tables === this.tablesOk) return;
    this.roomsOk = rooms;
    this.tablesOk = tables;
    this.refreshPage?.();
  }

  showTogether(): void {
    this.openTogether('quack');
  }

  /** The family's open rooms for every game, or null when they can't be reached. */
  private async allRooms(): Promise<RoomEntry[] | null> {
    const code = this.sync.code;
    if (!this.rooms || !code) return null;
    const [cards, tables] = await Promise.all([this.rooms.list(code), this.tablesOk ? this.rooms.list(code, 'tables') : []]);
    return cards && [...cards, ...(tables ?? [])];
  }

  private joinRoom(r: RoomEntry): void {
    if (!r.game) this.openRoom(r.code);
    else if (knowsGame(r.game) || roomLevel(r.game)) this.boards.open(r.code);
    else this.show(updateNeededScreen(() => this.showHome()));
  }

  private openTogether(game: 'quack' | 'bingo' | PageId): void {
    this.roomScreen = null;
    const here = togetherScreen({
      game,
      back: () => (game === 'quack' ? this.showQuack() : game === 'bingo' ? this.showBingo() : this.showGame(game)),
      list: () => this.allRooms(),
      join: (r) => this.joinRoom(r),
      joinCode: async (code) => {
        const found = (await this.allRooms())?.find((r) => r.code === code);
        // Gone back, or started something else, while we looked.
        if (this.current !== here) return;
        this.joinRoom(found ?? { code, makerName: '', humans: 0, phase: 'lobby' });
      },
      make: async (what) => {
        if (!this.rooms || !this.sync.code) return 'Play together needs the family link (Grown-ups).';
        const g: GameDef | null = 'game' in what ? gameDef(what.game.id) : null;
        const bingo = 'bingo' in what ? roomGameId(what.bingo) : null;
        const r = await this.rooms.make(this.sync.code, this.player().name, g?.id ?? bingo ?? undefined);
        if (this.current !== here) return null;
        if ('room' in r) {
          if (g) this.boards.open(r.room, { game: g.id });
          else if (bingo) this.boards.open(r.room, { game: bingo, seats: SEATS });
          else if ('level' in what) this.openRoom(r.room, { level: what.level });
          return null;
        }
        if (r.error === 'too-many') return 'Your family already has 4 rooms open. Join one instead!';
        if (r.error === 'offline') return 'Can’t reach the internet right now.';
        return 'Couldn’t make a room. Try again?';
      },
    });
    this.show(here);
  }

  private openRoom(room: string, make?: { level: Difficulty }, token?: string): void {
    const code = this.sync.code;
    if (!code || !SYNC_URL) return this.showHome();
    this.session?.stop();
    const p = this.player();
    const session = new RoomSession({
      base: SYNC_URL,
      family: code,
      room,
      me: { name: p.name, avatar: p.avatar, playerId: p.id },
      make,
      token,
      kv: localKeyValue,
    });
    this.session = session;
    this.roomTable = null;
    session.subscribe((e) => {
      if (this.session === session) this.onRoom(e);
    });
    this.showLobby(null);
  }

  private showLobby(msg: RoomMsg | null): void {
    this.roomScreen = 'lobby';
    this.show(
      lobbyScreen(
        {
          connected: () => !!this.session?.connected,
          sit: (seat) => (this.sfx.select(), this.session?.send({ t: 'sit', seat })),
          start: () => this.session?.send({ t: 'start' }),
          again: () => this.session?.send({ t: 'again' }),
          leave: () => this.leaveRoom(),
        },
        msg,
      ),
    );
  }

  private leaveRoom(): void {
    this.session?.leave();
    this.session = null;
    this.roomTable = null;
    this.showHome();
  }

  private onRoom(e: Parameters<Parameters<RoomSession['subscribe']>[0]>[0]): void {
    const session = this.session as RoomSession;
    if (e.t === 'status') {
      if (this.roomScreen === 'lobby') this.showLobby(session.last);
      return;
    }
    if (e.t === 'gone') {
      const was = this.roomScreen;
      this.session = null;
      this.roomTable = null;
      if (was === 'result' || was === null) return;
      if (this.resuming && (e.why === 'not-found' || e.why === 'closed')) {
        this.resuming = false;
        return this.showHome();
      }
      this.roomScreen = null;
      this.show(goneScreen(e.why, () => this.showHome(), () => this.showTogether()));
      return;
    }
    this.resuming = false;
    if (e.phase === 'lobby') {
      if (this.roomScreen === 'lobby' || this.roomScreen === null || this.roomScreen === 'table') this.showLobby(e);
      return;
    }
    const t = this.roomTable;
    if (e.phase === 'playing') {
      if (t && t.gameNo === e.gameNo && this.roomScreen === 'table') {
        t.table.setNames(this.roomNames(e));
        if (e.game) t.table.receive(e.game);
      } else {
        this.openRoomTable(e);
      }
      return;
    }
    // done
    if (t && t.gameNo === e.gameNo && this.roomScreen === 'table') {
      this.roomScreen = 'result'; // the table plays the ending, then shows the result
      if (e.game && e.result) t.table.receive(e.game, { team: e.result.team });
    } else if (this.roomScreen === 'lobby') {
      // Came back after the game ended: the result (paid once), else the room between games.
      if (e.result && !isPaid(localKeyValue, paidKey(e, this.player().id))) this.roomEnded(e);
      else this.showLobby(e);
    }
  }

  /** Seat names as a table shows them (0 = you). */
  private roomNames(msg: RoomMsg): string[] {
    return [0, 1, 2, 3].map((i) => seatName(msg.seats[(msg.you + i) % 4]));
  }

  private roomGame(msg: RoomMsg): SavedGame {
    const avatars = [0, 1, 2, 3].map((i) => msg.seats[(msg.you + i) % 4]?.avatar ?? 'captain');
    return { state: msg.game!.view, difficulty: msg.level, teammate: avatars[2], opponents: [avatars[1], avatars[3]], clockMs: msg.game!.clockLeft };
  }

  private openRoomTable(msg: RoomMsg): void {
    if (!msg.game) return;
    const me = this.player();
    const g = this.roomGame(msg);
    const avatars = [me.avatar, g.opponents[0], g.teammate, g.opponents[1]];
    const table = new Table(g, {
      playerName: me.name,
      playerAvatar: me.avatar,
      back: me.equipped.back,
      table: me.equipped.table,
      sfx: this.sfx,
      deal: roomIsDealing(msg.game.clockLeft),
      onSave: () => {},
      onLeave: () => this.showHome(),
      onEnd: () => {
        const last = this.session?.last;
        if (last?.result) this.roomEnded(last);
        else this.showHome();
      },
      remote: {
        send: (action) => this.session?.send({ t: 'act', action }),
        leave: () => {
          this.session?.leave();
          this.session = null;
          this.roomTable = null;
        },
        names: this.roomNames(msg),
        avatars,
      },
    });
    this.roomTable = { table, gameNo: msg.gameNo, g };
    this.roomScreen = 'table';
    this.show(table);
    table.receive({ ...msg.game, events: [] });
  }

  /** A room game finished: pay a win (once), then the result screen. */
  private roomEnded(msg: RoomMsg): void {
    const result = msg.result;
    if (!result) return this.showHome();
    const me = this.player();
    const won = result.team === 0;
    const key = paidKey(msg, me.id);
    let paidNow = false;
    let tree = false;
    if (!isPaid(localKeyValue, key)) {
      const against = [1, 3].map((i) => {
        const seat = msg.seats[(msg.you + i) % 4];
        return !seat || seat.bot ? (seat?.avatar ?? 'captain') : person(seat.name);
      });
      this.store.update((s) => recordResult(s, me.id, { game: 'quack', level: msg.level, against, won }));
      if (won) this.store.update((s) => award(s, me.id, msg.level));
      tree = this.countForStreak(won);
      markPaid(localKeyValue, key);
      paidNow = won;
    }
    const newPack = paidNow && totalWins(this.player()) % 2 === 0;
    const g = this.roomTable?.gameNo === msg.gameNo ? this.roomTable.g : this.roomGame(msg);
    const names = this.roomNames(msg);
    this.roomScreen = 'result';
    this.show(
      resultScreen(
        this,
        g,
        won,
        won && paidNow ? COINS[msg.level] : 0,
        () => {
          const last = this.session?.last;
          if (!this.session || !last) return this.showHome();
          if (last.phase === 'playing') this.openRoomTable(last);
          else this.showLobby(last);
        },
        newPack,
        { names: [names[1], names[3]], againLabel: this.session ? 'Back to room' : 'Home', clock: result.byClock ? result.points : null, tree },
      ),
    );
  }

  showBinder(): void {
    this.show(
      binderScreen({
        player: () => this.player(),
        showHome: () => this.showHome(),
        showPack: () => this.showPack(),
        tap: () => this.sfx.select(),
      }),
    );
  }

  showPack(packId?: string): void {
    this.show(
      packScreen({
        player: () => this.player(),
        open: (packId) => {
          const r = openPack(this.store.data, this.player().id, packId, now(), Math.random);
          if (!r) return null;
          this.store.update(() => r.save);
          return r.cards;
        },
        showPack: () => this.showPack(),
        showBinder: () => this.showBinder(),
        showHome: () => this.showHome(),
        sound: (kind) => {
          if (kind === 'open') this.sfx.bubble();
          else if (kind === 'flip') this.sfx.select();
          else if (kind === 'new') this.sfx.pop(2);
          else if (kind === 'gold') this.sfx.star(3);
          else this.sfx.fanfare();
        },
      }, packId),
    );
  }

  showNewGame(): void {
    this.show(newGameScreen(this));
  }

  startGame(d: Difficulty, teammate: FriendId): void {
    const me = this.player();
    if (loadStreak(localKeyValue, me.id).pending) letGo(localKeyValue, me.id);
    const pool = FRIENDS.filter((f) => f !== teammate && f !== me.avatar);
    const others = pool.length >= 2 ? pool : FRIENDS.filter((f) => f !== teammate);
    const shuffled = [...others].sort(() => Math.random() - 0.5);
    const g: SavedGame = { state: newGame(Math.floor(Math.random() * 2 ** 31)), difficulty: d, teammate, opponents: [shuffled[0], shuffled[1]] };
    this.store.update((s) => setGame(s, me.id, g));
    this.openTable(g, true);
  }

  resumeGame(): void {
    const g = this.savedGame();
    if (g) this.openTable(g);
    else this.showHome();
  }

  private openTable(g: SavedGame, deal = false): void {
    const me = this.player();
    const id = me.id;
    this.show(
      new Table(g, {
        playerName: me.name,
        playerAvatar: me.avatar,
        back: me.equipped.back,
        table: me.equipped.table,
        sfx: this.sfx,
        deal,
        onSave: (next) => this.store.update((s) => setGame(s, id, next)),
        onLeave: () => this.showHome(),
        onEnd: (end, team) => {
          const won = team === 0;
          this.store.update((s) => {
            const cleared = recordResult(setGame(s, id, null), id, { game: 'quack', level: end.difficulty, against: end.opponents, won });
            return won ? award(cleared, id, end.difficulty) : cleared;
          });
          const tree = this.countForStreak(won);
          const newPack = won && totalWins(this.player()) % 2 === 0;
          this.show(resultScreen(this, end, won, won ? COINS[end.difficulty] : 0, () => this.startGame(end.difficulty, end.teammate), newPack, { tree }));
        },
      }),
    );
  }

  // ---- QUACK bingo ---------------------------------------------------------------------------

  showBingo(): void {
    this.leaveRooms();
    this.show(bingoScreen(this));
    this.refreshPage = () => this.showBingo();
    void this.checkRooms();
  }

  showBingoTogether(): void {
    this.openTogether('bingo');
  }

  hasSavedBingo(): boolean {
    return loadBingo(localKeyValue, this.player().id) !== null;
  }

  showNewBingo(): void {
    this.show(newBingoScreen(this));
  }

  bingoTap(): boolean {
    return tapMode(localKeyValue, this.player().id);
  }

  setBingoTap(on: boolean): void {
    setTapMode(localKeyValue, this.player().id, on);
    this.sfx.select();
  }

  startBingo(level: Level): void {
    const me = this.player();
    const pool = [...FRIENDS.filter((f) => f !== me.avatar)].sort(() => Math.random() - 0.5);
    const game: SavedBingo = { seed: Math.floor(Math.random() * 2 ** 31), level, friends: pool.slice(0, 3), ms: -READY_MS, marks: [] };
    saveBingo(localKeyValue, me.id, game);
    this.playBingo(game);
  }

  resumeBingo(): void {
    const game = loadBingo(localKeyValue, this.player().id);
    if (game) this.playBingo(game);
    else this.showBingo();
  }

  private playBingo(game: SavedBingo): void {
    const me = this.player();
    this.show(
      new BingoTable({
        players: [{ name: me.name, avatar: me.avatar }, ...game.friends.map((f) => ({ name: FRIEND_NAMES[f], avatar: f }))],
        seat: 0,
        seed: game.seed,
        marks: game.marks,
        tap: tapMode(localKeyValue, me.id),
        table: me.equipped.table,
        sfx: this.sfx,
        solo: { ms: game.ms, level: game.level, onSave: (ms, marks) => saveBingo(localKeyValue, me.id, { ...game, ms, marks }) },
        leaveBox: ['Leave bingo?', 'Your card waits for you. Come back to keep playing.', 'Leave'],
        onLeave: () => this.showBingo(),
        onEnd: (winner) => {
          // Pay and count it once, then forget the game so it can't be finished twice.
          if (!loadBingo(localKeyValue, me.id)) return this.showBingo();
          saveBingo(localKeyValue, me.id, null);
          const won = winner === 0;
          const coins = won ? BINGO_COINS[game.level] : 0;
          this.store.update((s) => {
            const counted = recordResult(s, me.id, { game: 'bingo', level: game.level, against: game.friends, won });
            return coins ? awardCoins(counted, me.id, coins) : counted;
          });
          const foe = game.friends[Math.max(0, winner - 1)];
          this.show(boardResultScreen(this, { result: won ? 0 : 1, foe: { name: FRIEND_NAMES[foe], avatar: foe }, coins, againFirst: () => this.startBingo(game.level) }));
        },
      }),
    );
  }

  // ---- the Christmas challenge (streak.ts) -------------------------------------------------------

  /** A Quack! game ended: count it toward the streak. True when this win earned the tree. */
  private countForStreak(won: boolean): boolean {
    const id = this.player().id;
    const before = hasTree(this.player());
    this.store.update((s) => countStreak(s, localKeyValue, id, won, dayKey(new Date())));
    const tree = !before && hasTree(this.player());
    if (tree) this.sfx.fanfare();
    return tree;
  }

  streak(): StreakView | null {
    const p = this.player();
    if (!chasing(p, dayKey(new Date()))) return null;
    const s = loadStreak(localKeyValue, p.id);
    const price = savePrice(s);
    return { count: s.count, pending: s.pending, price, afford: balance(p) >= price };
  }

  saveStreak(): boolean {
    const next = saveStreak(this.store.data, localKeyValue, this.player().id, now());
    if (!next) return false;
    this.store.update(() => next);
    this.sfx.fanfare();
    return true;
  }

  letGoStreak(): void {
    letGo(localKeyValue, this.player().id);
    this.sfx.select();
  }

  showShop(): void {
    this.show(
      shopScreen({
        player: () => this.player(),
        buy: (itemId) => {
          const next = buy(this.store.data, this.player().id, itemId, now());
          if (!next) return false;
          this.store.update(() => next);
          return true;
        },
        equip: (itemId) => this.store.update((s) => equip(s, this.player().id, itemId, now())),
        showHome: () => this.showHome(),
        sound: (kind) => (kind === 'buy' ? this.sfx.fanfare() : kind === 'nope' ? this.sfx.invalid() : this.sfx.select()),
      }),
    );
  }

  showBoard(): void {
    let view: BoardView = { tab: 'all', filter: ANY };
    const render = () =>
      this.show(
        boardScreen(
          {
            players: () => this.players(),
            currentId: () => this.playerId,
            linked: () => !!this.sync.code,
            syncState: () => this.sync.state,
            today: () => dayKey(new Date()),
            showHome: () => {
              stop();
              this.showHome();
            },
          },
          view,
          (v) => {
            view = v;
            this.sfx.select();
            render();
          },
        ),
      );
    // Redraw when a sync brings in the family's newest numbers.
    const stop = this.sync.subscribe((st) => {
      if (st.kind === 'ok') render();
    });
    render();
    if (this.sync.code) void this.sync.syncNow();
  }

  showGrownups(): void {
    this.show(
      grownupsScreen({
        players: () => this.players(),
        syncAvailable: () => this.sync.available,
        code: () => this.sync.code,
        syncState: () => this.sync.state,
        link: (code) => this.sync.link(code),
        unlink: () => this.sync.unlink(),
        removePlayer: (id) => this.store.update((s) => removePlayer(s, id, now())),
        muted: () => this.sfx.muted,
        setMuted: (m) => this.sfx.setMuted(m),
        showProfiles: () => this.showProfiles(),
      }),
    );
  }
}
