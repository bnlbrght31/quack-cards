// The app: which screen is showing, the save, sound and family sync.
import { FRIENDS, type FriendId } from './engine/cards';
import { newGame, type Difficulty } from './engine/game';
import { award, addPlayer, buy, equip, removePlayer, setGame, COINS, MAX_PLAYERS, type Player, type SavedGame } from './game/save';
import { SaveStore, requestPersistentStorage } from './game/store';
import { SYNC_URL } from './sync/config';
import { QuackSync, httpApi } from './sync/quack-sync';
import { Sfx } from './ui/audio';
import type { Screen } from './ui/dom';
import { boardScreen } from './ui/screens/board';
import { grownupsScreen } from './ui/screens/grownups';
import { homeScreen, newGameScreen, newPlayerScreen, profilesScreen, resultScreen, type MenuNav } from './ui/screens/menus';
import { shopScreen } from './ui/screens/shop';
import { Table } from './ui/table';

/** Players a device may add by hand (linked families can bring more). */
const MAX_LOCAL = MAX_PLAYERS;

const now = () => new Date().toISOString();

export class App implements MenuNav {
  store = new SaveStore();
  sfx = new Sfx();
  sync = new QuackSync(this.store, SYNC_URL ? httpApi(SYNC_URL) : null);
  private current: Screen | null = null;
  private playerId: string | null = null;
  /** A new version was downloaded: reload at the next calm moment (the player picker). */
  updateReady = false;

  constructor(private root: HTMLElement) {
    root.addEventListener('pointerdown', () => this.sfx.unlock(), { once: true });
  }

  async start(): Promise<void> {
    requestPersistentStorage();
    this.showProfiles();
    if (this.sync.code) void this.sync.syncNow();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.sync.code) void this.sync.syncNow();
    });
  }

  private show(screen: Screen): void {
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
    this.show(profilesScreen(this));
  }

  showNewPlayer(): void {
    this.show(newPlayerScreen(this));
  }

  showHome(): void {
    if (!this.playerId || !this.players().some((p) => p.id === this.playerId)) return this.showProfiles();
    this.show(homeScreen(this));
  }

  showNewGame(): void {
    this.show(newGameScreen(this));
  }

  startGame(d: Difficulty, teammate: FriendId): void {
    const me = this.player();
    const pool = FRIENDS.filter((f) => f !== teammate && f !== me.avatar);
    const others = pool.length >= 2 ? pool : FRIENDS.filter((f) => f !== teammate);
    const shuffled = [...others].sort(() => Math.random() - 0.5);
    const g: SavedGame = { state: newGame(Math.floor(Math.random() * 2 ** 31)), difficulty: d, teammate, opponents: [shuffled[0], shuffled[1]] };
    this.store.update((s) => setGame(s, me.id, g));
    this.openTable(g);
  }

  resumeGame(): void {
    const g = this.savedGame();
    if (g) this.openTable(g);
    else this.showHome();
  }

  private openTable(g: SavedGame): void {
    const me = this.player();
    const id = me.id;
    this.show(
      new Table(g, {
        playerName: me.name,
        playerAvatar: me.avatar,
        back: me.equipped.back,
        table: me.equipped.table,
        sfx: this.sfx,
        onSave: (next) => this.store.update((s) => setGame(s, id, next)),
        onLeave: () => this.showHome(),
        onEnd: (end, team) => {
          const won = team === 0;
          this.store.update((s) => {
            const cleared = setGame(s, id, null);
            return won ? award(cleared, id, end.difficulty) : cleared;
          });
          this.show(resultScreen(this, end, won, won ? COINS[end.difficulty] : 0, () => this.startGame(end.difficulty, end.teammate)));
        },
      }),
    );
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
    const render = () =>
      this.show(
        boardScreen({
          players: () => this.players(),
          currentId: () => this.playerId,
          linked: () => !!this.sync.code,
          syncState: () => this.sync.state,
          showHome: () => {
            stop();
            this.showHome();
          },
        }),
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
