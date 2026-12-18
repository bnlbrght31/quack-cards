// The QUACK bingo screen: three duck friends' little cards at the top, Captain Quack's call in the
// middle, your card below and the big QUACK! button. The game clock only runs while the app is on
// screen, so nobody wins while the phone is locked.
import { COLUMNS, FREE, callsAt, deal, friendClaims, hasLine, label, lineOf, type Deal } from '../bingo/bingo';
import type { SavedBingo } from '../bingo/saved';
import { FRIEND_NAMES, type FriendId } from '../engine/cards';
import type { Sfx } from './audio';
import { faceUrl } from './card-view';
import { h, type Screen } from './dom';
import { confirmBox } from './screens/common';
import { tableClass } from './themes';

/** "Get ready" before the first call. */
export const READY_MS = 2500;
const TICK_MS = 100;
/** How long the winning line shows before the result. */
const END_SHOW_MS = 2200;
/** Each friend's quack pitch, by seat. */
const QUACKS: [number, number, number][] = [
  [560, 470, 0.26],
  [720, 610, 0.22],
  [430, 360, 0.3],
  [840, 700, 0.2],
];

export interface BingoCtx {
  me: { name: string; avatar: FriendId };
  game: SavedBingo;
  /** Tap my own squares (else called numbers mark themselves). */
  tap: boolean;
  table: string;
  sfx: Sfx;
  onSave(game: SavedBingo): void;
  /** Seat 0 is the kid; 1–3 the friends. */
  onEnd(winner: number): void;
  onLeave(): void;
}

export class BingoTable implements Screen {
  el: HTMLElement;
  private d: Deal;
  private ms: number;
  private marks: Set<number>;
  private claims: { seat: number; ms: number }[];
  private calledCount = -1;
  private timer = 0;
  private last = 0;
  private over = false;
  private dead = false;
  private squares: HTMLElement[] = [];
  private minis: HTMLElement[][] = [];
  private ball: HTMLElement;
  private strip: HTMLElement;
  private status: HTMLElement;
  private quackBtn: HTMLElement;
  private onVisible = () => this.visibility();

  constructor(private ctx: BingoCtx) {
    const g = ctx.game;
    this.d = deal(g.seed);
    this.ms = g.ms;
    this.marks = new Set(g.marks);
    this.claims = friendClaims(this.d, g.level);
    warmUpVoice();

    const mute = h('button', { class: 'icon-btn', 'aria-label': 'Sound on or off' }, ctx.sfx.muted ? '🔇' : '🔊');
    mute.addEventListener('click', () => {
      ctx.sfx.setMuted(!ctx.sfx.muted);
      mute.textContent = ctx.sfx.muted ? '🔇' : '🔊';
      if (ctx.sfx.muted) stopVoice();
    });

    const friends = g.friends.map((f, k) => {
      const seat = k + 1;
      const cells = this.d.cards[seat].map((n) => h('i', { class: n === FREE ? 'free' : '' }));
      this.minis[seat] = cells;
      return h(
        'div',
        { class: 'bg-friend' },
        h('img', { class: 'avatar', src: faceUrl(f), alt: '' }),
        h('span', { class: 'bg-friend-name' }, FRIEND_NAMES[f]),
        h('div', { class: 'bg-mini', 'aria-hidden': 'true' }, ...cells),
      );
    });

    this.ball = h('div', { class: 'bg-ball', 'aria-live': 'polite' });
    this.strip = h('div', { class: 'bg-strip', 'aria-label': 'Earlier calls' });
    const card = this.d.cards[0];
    const grid = h(
      'div',
      { class: 'bg-card' },
      ...[...COLUMNS].map((c) => h('div', { class: 'bg-head' }, c)),
      ...card.map((n, i) => {
        const sq =
          n === FREE
            ? h('div', { class: 'bg-sq free marked', role: 'img', 'aria-label': 'Free square' }, h('img', { src: faceUrl('captain', 'happy'), alt: '' }))
            : h('button', { class: 'bg-sq', onclick: () => this.tapSquare(i) }, String(n));
        this.squares[i] = sq;
        return sq;
      }),
    );
    this.status = h('div', { class: 'bg-status', role: 'status' });
    this.quackBtn = h('button', { class: 'big-btn bg-quack', onclick: () => this.claim() }, 'QUACK!');

    this.el = h(
      'div',
      { class: `screen board-game bingo ${tableClass(ctx.table)}` },
      h('div', { class: 'topbar' }, h('button', { class: 'icon-btn', 'aria-label': 'Leave game', onclick: () => this.askLeave() }, '✕'), h('div', { class: 'bb-title' }, 'QUACK Bingo'), mute),
      h('div', { class: 'bg-friends' }, ...friends),
      h('div', { class: 'bg-call' }, this.ball, this.strip),
      grid,
      h('div', { class: 'bg-foot' }, this.status, this.quackBtn),
    );
    this.render();
    document.addEventListener('visibilitychange', this.onVisible);
    this.start();
  }

  destroy(): void {
    this.dead = true;
    this.stop();
    stopVoice();
    document.removeEventListener('visibilitychange', this.onVisible);
  }

  // ---- the clock ---------------------------------------------------------------------------

  private start(): void {
    if (this.timer || this.over || this.dead || document.visibilityState === 'hidden') return;
    this.last = performance.now();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  private stop(): void {
    window.clearInterval(this.timer);
    this.timer = 0;
  }

  private visibility(): void {
    if (document.visibilityState === 'hidden') {
      this.stop();
      stopVoice();
      this.save();
    } else this.start();
  }

  private tick(): void {
    const now = performance.now();
    // Never more than a tick at once: a stalled phone shouldn't skip calls.
    this.ms += Math.min(now - this.last, TICK_MS * 3);
    this.last = now;
    const first = this.claims[0];
    if (first && this.ms >= first.ms) return this.end(first.seat);
    if (callsAt(this.ms) !== this.calledCount) {
      this.render();
      this.save();
    }
  }

  private save(): void {
    if (!this.over) this.ctx.onSave({ ...this.ctx.game, ms: this.ms, marks: [...this.marks] });
  }

  // ---- what the kid does -------------------------------------------------------------------

  private called(): Set<number> {
    return new Set(this.d.calls.slice(0, callsAt(this.ms)));
  }

  private marked(seat: number, called: Set<number>): (i: number) => boolean {
    const card = this.d.cards[seat];
    return seat === 0 && this.ctx.tap ? (i) => this.marks.has(i) && called.has(card[i]) : (i) => called.has(card[i]);
  }

  private tapSquare(i: number): void {
    if (this.over || !this.ctx.tap || this.marks.has(i)) return;
    if (!this.called().has(this.d.cards[0][i])) return;
    this.marks.add(i);
    this.ctx.sfx.select();
    this.render();
    this.save();
  }

  private claim(): void {
    if (this.over) return;
    const called = this.called();
    if (!hasLine(this.d.cards[0], this.marked(0, called))) {
      this.ctx.sfx.invalid();
      this.status.textContent = 'Not yet! You need 5 in a row.';
      this.quackBtn.classList.remove('nope');
      void this.quackBtn.offsetWidth;
      this.quackBtn.classList.add('nope');
      return;
    }
    this.end(0);
  }

  private end(seat: number): void {
    this.over = true;
    this.stop();
    stopVoice();
    this.ctx.sfx.quack(...QUACKS[seat]);
    const called = this.called();
    const line = lineOf(this.d.cards[seat], this.marked(seat, called));
    const name = seat === 0 ? 'You' : FRIEND_NAMES[this.ctx.game.friends[seat - 1]];
    this.render();
    if (seat === 0) for (const i of line) this.squares[i].classList.add('win');
    else for (const i of line) this.minis[seat][i].classList.add('win');
    this.status.textContent = `${name}: QUACK!`;
    this.quackBtn.classList.add(seat === 0 ? 'yay' : 'gone');
    this.el.classList.add(seat === 0 ? 'won' : 'lost');
    window.setTimeout(() => !this.dead && this.ctx.onEnd(seat), END_SHOW_MS);
  }

  private askLeave(): void {
    this.save();
    confirmBox(this.el, 'Leave bingo?', 'Your card waits for you. Come back to keep playing.', 'Leave', () => this.ctx.onLeave());
  }

  // ---- drawing -----------------------------------------------------------------------------

  private render(): void {
    const count = callsAt(this.ms);
    const fresh = count > this.calledCount && this.calledCount >= 0;
    this.calledCount = count;
    const called = this.called();
    const latest = count ? this.d.calls[count - 1] : null;
    if (latest === null) {
      this.ball.textContent = 'Get ready…';
      this.ball.className = 'bg-ball waiting';
    } else {
      const col = Math.floor((latest - 1) / 15);
      this.ball.replaceChildren(h('span', { class: 'bg-ball-letter' }, COLUMNS[col]), h('span', { class: 'bg-ball-num' }, String(latest)));
      this.ball.className = `bg-ball c${col}`;
      this.ball.setAttribute('aria-label', label(latest));
      if (fresh && !this.over) {
        this.ball.classList.add('pop');
        say(label(latest), this.ctx.sfx.muted);
      }
    }
    this.strip.replaceChildren(...this.d.calls.slice(Math.max(0, count - 6), Math.max(0, count - 1)).reverse().map((n) => h('span', { class: `bg-chip c${Math.floor((n - 1) / 15)}` }, label(n))));
    const mine = this.marked(0, called);
    this.squares.forEach((sq, i) => {
      if (this.d.cards[0][i] === FREE) return;
      sq.classList.toggle('marked', mine(i));
    });
    for (let seat = 1; seat < this.minis.length; seat++) {
      const theirs = this.marked(seat, called);
      this.minis[seat].forEach((cell, i) => cell.classList.toggle('on', this.d.cards[seat][i] === FREE || theirs(i)));
    }
    if (!this.over) this.status.textContent = latest === null ? (this.ctx.tap ? 'Tap your numbers when they’re called!' : 'Your numbers mark themselves. Watch for 5 in a row!') : this.ctx.tap ? 'Got it? Tap it!' : 'Five in a row? Tap QUACK!';
  }
}

// ---- Captain Quack's voice (the phone's own; quietly nothing where there isn't one) ----------

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

/** iOS only lets speech start inside a tap: say nothing now, so later calls are allowed. */
function warmUpVoice(): void {
  try {
    synth()?.speak(new SpeechSynthesisUtterance(''));
  } catch {
    // no voice
  }
}

function say(text: string, muted: boolean): void {
  const s = synth();
  if (!s || muted) return;
  try {
    s.cancel();
    const u = new SpeechSynthesisUtterance(text.replace('-', ', '));
    u.rate = 0.95;
    u.pitch = 1.3;
    s.speak(u);
  } catch {
    // no voice
  }
}

function stopVoice(): void {
  try {
    synth()?.cancel();
  } catch {
    // no voice
  }
}
