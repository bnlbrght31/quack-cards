// The screen for an open-board game (Tic-tac-toe, Dots & Boxes), against a bot or another phone.
// You are always side 0 and gold; the other player is side 1 and blue. The rules decide everything;
// this file shows the board, plays moves one at a time, and asks whoever's turn it is.
import { gameDef, type GameDef } from '../boards';
import { lineAt, nearestLine, type Dots } from '../boards/dots';
import { replay, step, type Level, type Move, type Side } from '../boards/rules';
import { ROUNDS, type Cell, type Round, type Ttt } from '../boards/ttt';
import type { FriendId } from '../engine/cards';
import type { Sfx } from './audio';
import { faceUrl } from './card-view';
import { h, type Screen } from './dom';
import { confirmBox } from './screens/common';
import { tableClass } from './themes';

/** How long someone's phone can be away before a bot plays for them. */
export const AWAY_MS = 20_000;
const ROUND_SHOW_MS = 1700;
const END_SHOW_MS = 1500;
/** Space around the dots, in boxes. */
const PAD = 0.35;

export interface Presence {
  name: string;
  connected: boolean;
  gone: boolean;
}

export interface BoardCtx {
  game: GameDef;
  me: { name: string; avatar: FriendId };
  foe: { name: string; avatar: FriendId };
  table: string;
  sfx: Sfx;
  first: Side;
  moves: Move[];
  /** How well the bot plays. */
  level: Level;
  /** Against a bot: every change, to save. */
  onMoves?(moves: Move[]): void;
  /** On two phones: moves go to the table, and come back through `update`. */
  send?(n: number, move: Move): void;
  onLeave(): void;
  onEnd(result: Side | 'tie', score: [number, number]): void;
}

export class BoardTable implements Screen {
  el: HTMLElement;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private s: any;
  private shown: Move[];
  private target: Move[];
  private busy = false;
  private dead = false;
  private ended = false;
  /** A move sent to the table that hasn't come back yet. */
  private sent: number | null = null;
  private online = true;
  private foe: Presence;
  private awayAt = 0;
  private botTimer = 0;
  private aim: number | null = null;
  private chips: HTMLElement[] = [];
  private scores: HTMLElement[] = [];
  private names: HTMLElement[] = [];
  private board: HTMLElement;
  private status: HTMLElement;
  private sub: HTMLElement;

  constructor(private ctx: BoardCtx) {
    const { game } = ctx;
    this.foe = { name: ctx.foe.name, connected: true, gone: false };
    this.shown = [...ctx.moves];
    this.target = this.shown;
    this.s = replay(game.rules, ctx.first, this.shown);
    this.board = h('div', { class: `bboard bb-${game.page}` });
    this.status = h('div', { class: 'status bb-status', role: 'status' });
    this.sub = h('div', { class: 'bb-sub' });
    const chip = (side: Side, name: string, avatar: FriendId) =>
      (this.chips[side] = h(
        'div',
        { class: `bchip side-${side}` },
        h('img', { class: 'avatar', src: faceUrl(avatar), alt: '' }),
        (this.names[side] = h('span', { class: 'bchip-name' }, name)),
        (this.scores[side] = h('span', { class: 'bchip-score' }, '0')),
      ));
    const mute = h('button', { class: 'icon-btn', 'aria-label': 'Sound on or off' }, ctx.sfx.muted ? '🔇' : '🔊');
    mute.addEventListener('click', () => {
      ctx.sfx.setMuted(!ctx.sfx.muted);
      mute.textContent = ctx.sfx.muted ? '🔇' : '🔊';
    });
    this.el = h(
      'div',
      { class: `screen board-game ${tableClass(ctx.table)}` },
      h('div', { class: 'topbar' }, h('button', { class: 'icon-btn', 'aria-label': 'Leave game', onclick: () => this.askLeave() }, '✕'), h('div', { class: 'bb-title' }, game.name), mute),
      h('div', { class: 'bchips' }, chip(0, ctx.me.name, ctx.me.avatar), chip(1, ctx.foe.name, ctx.foe.avatar)),
      h('div', { class: 'bboard-wrap' }, this.board),
      h('div', { class: 'bb-foot' }, this.status, this.sub),
    );
    if (game.page === 'dots') this.listenForLines();
    this.render();
    this.next();
  }

  destroy(): void {
    this.dead = true;
    window.clearTimeout(this.botTimer);
  }

  // ---- what happens ------------------------------------------------------------------------

  /** The list of moves as it now stands (two phones, or our own after a tap). */
  update(moves: Move[]): void {
    this.sent = null;
    this.target = moves;
    void this.pump();
  }

  /** Who's here: the other player, and whether this phone is connected. */
  setPresence(foe: Presence, online: boolean): void {
    if (this.foe.connected && !foe.connected) this.awayAt = performance.now();
    this.foe = foe;
    this.online = online;
    if (!online) this.sent = null;
    this.names[1].textContent = `${foe.name}${foe.gone ? ' 🤖' : foe.connected ? '' : ' 💤'}`;
    if (!this.busy) this.next();
  }

  private get turn(): Side | null {
    return this.ctx.game.rules.turn(this.s);
  }

  private get myMove(): boolean {
    return !this.busy && !this.dead && this.turn === 0 && this.sent === null && this.online;
  }

  /** Show new moves one at a time, then ask for the next. */
  private async pump(): Promise<void> {
    if (this.busy || this.dead) return;
    this.busy = true;
    const { rules, page } = this.ctx.game;
    const { sfx } = this.ctx;
    // Not simply more of the same game (a reconnect found something else): show it as it is.
    if (!this.shown.every((m, i) => this.target[i]?.seat === m.seat && this.target[i]?.m === m.m)) {
      this.shown = [...this.target];
      this.s = replay(rules, this.ctx.first, this.shown);
    }
    while (this.shown.length < this.target.length && !this.dead) {
      const move = this.target[this.shown.length];
      const before = this.s;
      this.shown.push(move);
      this.s = step(rules, before, move);
      if (this.s === before) continue;
      const scored = rules.score(this.s)[move.seat] > rules.score(before)[move.seat];
      sfx.knock();
      if (page === 'ttt' && (this.s as Ttt).rounds.length > (before as Ttt).rounds.length) {
        const round = (this.s as Ttt).rounds.at(-1) as Round;
        this.render(round);
        if (round.winner === 0) sfx.combo();
        else if (round.winner === 1) sfx.beep();
        this.say(round.winner === null ? 'Nobody wins this round!' : round.winner === 0 ? 'You win this round!' : `${this.foe.name} wins this round!`);
        if (rules.result(this.s) === null) await wait(ROUND_SHOW_MS);
      } else {
        this.render();
        if (scored) {
          sfx.pop(move.seat === 0 ? 4 : 1);
          await wait(220);
        }
      }
    }
    this.busy = false;
    if (!this.dead) this.next();
  }

  /** Whose move is it? Ours: light up. A bot's: think, then play. Or it's over. */
  private next(): void {
    window.clearTimeout(this.botTimer);
    const result = this.ctx.game.rules.result(this.s);
    if (result !== null) {
      if (this.ended) return;
      this.ended = true;
      const { sfx } = this.ctx;
      this.render();
      this.say(result === 'tie' ? 'It’s a tie!' : result === 0 ? 'You win!' : `${this.foe.name} wins!`);
      if (result === 0) sfx.fanfare();
      else if (result === 1) sfx.aww();
      else sfx.star(2);
      window.setTimeout(() => {
        if (!this.dead) this.ctx.onEnd(result, this.ctx.game.rules.score(this.s));
      }, END_SHOW_MS);
      return;
    }
    this.render();
    if (this.turn !== 1) return;
    if (!this.ctx.send) this.botTimer = window.setTimeout(() => this.botMove(), 600 + Math.random() * 500);
    else if (this.online && !this.foe.connected && this.sent === null) {
      const left = this.foe.gone ? 0 : AWAY_MS - (performance.now() - this.awayAt);
      this.botTimer = window.setTimeout(() => this.botMove(), Math.max(900, left));
    }
  }

  private botMove(): void {
    if (this.dead || this.busy || this.turn !== 1) return;
    this.play(1, this.ctx.game.rules.bot(this.s, this.ctx.level, Math.random));
  }

  private play(seat: Side, m: number): void {
    if (this.ctx.send) {
      this.sent = m;
      this.ctx.send(this.shown.length, { seat, m });
      this.render();
      return;
    }
    const moves = [...this.shown, { seat, m }];
    this.ctx.onMoves?.(moves);
    this.update(moves);
  }

  private tap(m: number): void {
    if (!this.myMove) return;
    if (!this.ctx.game.rules.legal(this.s).includes(m)) return this.ctx.sfx.invalid();
    this.play(0, m);
  }

  private askLeave(): void {
    if (!this.ctx.send || this.foe.gone) return this.ctx.onLeave();
    confirmBox(this.el, 'Leave the game?', 'A bot will finish it for you.', 'Leave', () => this.ctx.onLeave());
  }

  // ---- drawing -----------------------------------------------------------------------------

  private say(text: string): void {
    this.status.textContent = text;
    this.status.classList.remove('mine');
  }

  private render(round?: Round): void {
    const { rules, page } = this.ctx.game;
    const turn = this.turn;
    const score = rules.score(this.s);
    for (const side of [0, 1] as const) {
      this.scores[side].textContent = String(score[side]);
      this.chips[side].classList.toggle('on', turn === side && !round);
    }
    if (!round && turn !== null) {
      const bot = !this.ctx.send || !this.foe.connected;
      this.status.textContent = !this.online ? 'Reconnecting…' : turn === 0 ? 'Your turn' : !this.foe.connected && !this.foe.gone && this.ctx.send ? `Waiting for ${this.foe.name}…` : bot ? `${this.foe.name} is thinking…` : `${this.foe.name}’s turn`;
      this.status.classList.toggle('mine', turn === 0 && this.online);
    }
    this.board.classList.toggle('mine', turn === 0 && !round);
    if (page === 'ttt') this.drawTtt(round);
    else this.drawDots();
  }

  private drawTtt(flash?: Round): void {
    const s = this.s as Ttt;
    // Over: keep the last round on show.
    const round = flash ?? (this.turn === null ? s.rounds.at(-1) : undefined);
    const cells: Cell[] = round?.cells ?? s.cells;
    this.sub.textContent = `Round ${Math.min(ROUNDS, s.rounds.length + (round ? 0 : 1))} of ${ROUNDS} · most wins takes it`;
    const last = this.shown.at(-1)?.m;
    const fresh = round || cells.some((c) => c !== null) ? last : undefined;
    this.board.replaceChildren(
      ...cells.map((c, i) => {
        const pending = c === null && this.sent === i && this.turn === 0;
        const owner = pending ? 0 : c;
        const state = owner === null ? 'empty' : owner === 0 ? 'yours' : `${this.foe.name}’s`;
        return h(
          'button',
          {
            class: `cell${owner === null ? '' : ` side-${owner}`}${pending ? ' pending' : ''}${round?.line?.includes(i) ? ' win' : round?.line ? ' dim' : ''}${fresh === i ? ' fresh' : ''}`,
            'aria-label': `Row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}: ${state}`,
            onclick: () => this.tap(i),
          },
          owner === null ? null : h('img', { src: faceUrl(owner === 0 ? this.ctx.me.avatar : this.ctx.foe.avatar, round?.line && round.winner === owner ? 'happy' : ''), alt: '', draggable: 'false' }),
        );
      }),
    );
  }

  private drawDots(): void {
    const s = this.s as Dots;
    const n = this.ctx.game.n;
    const pct = (units: number) => `${(units / (n + 2 * PAD)) * 100}%`;
    const last = this.shown.at(-1)?.m;
    const place = (el: HTMLElement, x: number, y: number) => {
      el.style.left = pct(x + PAD);
      el.style.top = pct(y + PAD);
      return el;
    };
    const left = s.boxes.filter((b) => b === null).length;
    this.sub.textContent = left ? `${left} ${left === 1 ? 'box' : 'boxes'} left · close one to go again` : '';
    const boxes = s.boxes.flatMap((owner, b) => {
      if (owner === null) return [];
      const el = place(h('div', { class: `dbox side-${owner}` }, h('img', { src: faceUrl(owner === 0 ? this.ctx.me.avatar : this.ctx.foe.avatar), alt: '', draggable: 'false' })), b % n, Math.floor(b / n));
      el.style.width = el.style.height = pct(1);
      return [el];
    });
    const lines = s.lines.map((owner, m) => {
      const l = lineAt(n, m);
      const pending = owner === null && this.sent === m;
      const where = l.across ? `Line across, row ${l.y + 1}, box ${l.x + 1}` : `Line down, box row ${l.y + 1}, column ${l.x + 1}`;
      const el = place(
        h('button', {
          class: `dline ${l.across ? 'across' : 'down'}${owner !== null ? ` side-${owner}` : pending ? ` side-${this.turn} pending` : ' open'}${m === last ? ' last' : ''}`,
          'data-m': m,
          'aria-label': `${where}: ${owner === null ? 'open' : 'drawn'}`,
          // A finger goes through the board below; this is for screen readers and keyboards.
          onclick: () => this.tap(m),
        }),
        l.x,
        l.y,
      );
      el.style[l.across ? 'width' : 'height'] = pct(1);
      return el;
    });
    const spots = Array.from({ length: (n + 1) ** 2 }, (_, i) => place(h('span', { class: 'dot' }), i % (n + 1), Math.floor(i / (n + 1))));
    this.board.replaceChildren(...boxes, ...lines, ...spots);
    this.showAim(this.aim);
  }

  /** Touch near a line and it lights up, slide to change it, lift to draw it, slide off to cancel. */
  private listenForLines(): void {
    const at = (e: PointerEvent): number | null => {
      const n = this.ctx.game.n;
      const r = this.board.getBoundingClientRect();
      const unit = (n + 2 * PAD) / r.width;
      return nearestLine(n, (e.clientX - r.left) * unit - PAD, (e.clientY - r.top) * unit - PAD, this.ctx.game.rules.legal(this.s));
    };
    let finger: number | null = null;
    this.board.addEventListener('pointerdown', (e) => {
      if (!this.myMove || finger !== null) return;
      finger = e.pointerId;
      this.board.setPointerCapture(e.pointerId);
      this.showAim(at(e));
      this.ctx.sfx.select();
    });
    this.board.addEventListener('pointermove', (e) => {
      if (e.pointerId === finger) this.showAim(at(e));
    });
    this.board.addEventListener('pointerup', (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      const m = at(e);
      this.showAim(null);
      if (m !== null) this.tap(m);
    });
    this.board.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== finger) return;
      finger = null;
      this.showAim(null);
    });
  }

  private showAim(m: number | null): void {
    this.aim = m;
    for (const el of this.board.querySelectorAll('.aim')) el.classList.remove('aim');
    if (m !== null) this.board.querySelector(`[data-m="${m}"]`)?.classList.add('aim');
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Whether this version of the app can play a table's game. */
export const knowsGame = (id: unknown): boolean => gameDef(id) !== null;
