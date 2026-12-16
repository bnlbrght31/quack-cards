// The game table (layout A): teammate across the top with a face-up fan, opponents on the sides
// holding fanned backs, deck and discard in the middle, your fan at the bottom with Quack! under it.
//
// The engine decides everything; this file asks the right player for an action, applies it, and
// plays the resulting events back as animations and short messages a kid can follow.
import { brainFor, chooseAction, willQuack } from '../engine/ai';
import { COLOR_FRIEND, COLORS, FRIEND_NAMES, isWild, sortHand, type Card, type Color, type FriendId } from '../engine/cards';
import { GAME_CLOCK_MS, IllegalAction, QUACK_GRACE_MS, TURN_MS, apply, canChallenge, legalPlays, topCard, type Action, type GameEvent, type GameState } from '../engine/game';
import type { GameMsg, SeatlessAction } from '../engine/room-protocol';
import type { SavedGame } from '../game/save';
import type { Sfx } from './audio';
import { cardBack, cardFace, CARD_RATIO, faceUrl } from './card-view';
import { DEAL_FLY_MS, DEAL_GAP_MS, FLIP_MS, RIFFLE_MS, RIFFLES, dealOrder } from './deal';
import { h, type Screen } from './dom';
import { fanPositions, fanLayout } from './fan';
import { tableClass } from './themes';

export interface TableCtx {
  playerName: string;
  playerAvatar: FriendId;
  back: string;
  table: string;
  sfx: Sfx;
  /** A brand new game: open with the shuffle and deal. */
  deal?: boolean;
  onSave(g: SavedGame): void;
  onEnd(g: SavedGame, winnerTeam: number): void;
  onLeave(): void;
  /**
   * Play together: the room runs the game and this table only shows it and sends taps. Names and
   * faces are by seat as this table sees it (0 = you, 2 = teammate). Updates come in through
   * `receive`.
   */
  remote?: {
    send(a: SeatlessAction): void;
    leave(): void;
    names: string[];
    avatars: FriendId[];
  };
}

export { QUACK_GRACE_MS };

const COLOR_WORD: Record<Color, string> = { red: 'red', yellow: 'yellow', green: 'green', blue: 'blue' };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Pick = (a: Action) => void;

export class Table implements Screen {
  el: HTMLElement;
  private s: GameState;
  private dead = false;
  private busy = false;
  /** Set while waiting for the kid: resolves with their action. */
  private pick: Pick | null = null;
  /** Set during the Quack! grace window: resolves when they tap it. */
  private quackWait: (() => void) | null = null;
  private resize: ResizeObserver | null = null;
  /** Time left on the game clock, and on your turn (null when it isn't your move). */
  private clockLeft: number;
  private turnLeft: number | null = null;
  private lastTick = 0;
  private ticker = 0;
  /** Set while the wild color picker is open: closes it with a color. */
  private pickerDone: ((c: Color | null) => void) | null = null;

  private seatEls: HTMLElement[] = [];
  private fanEls: HTMLElement[] = [];
  private deckEl!: HTMLElement;
  private discardEl!: HTMLElement;
  private badgeEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private keepBtn!: HTMLButtonElement;
  private arrowEl!: HTMLElement;
  private colorDot!: HTMLElement;
  private quackBtn!: HTMLButtonElement;
  private layer!: HTMLElement;
  private sheet: HTMLElement | null = null;
  private clockEl!: HTMLElement;
  private ringEl!: HTMLElement;
  private tagEls: HTMLElement[] = [];
  /** Play together: room updates waiting to be shown, in order. */
  private inbox: { msg: GameMsg; done?: { team: number }; at: number }[] = [];
  private pumping = false;
  /** While the cards are being dealt: how many each seat has so far. Null once the game is on. */
  private dealt: number[] | null = null;
  private dealWord = 'Shuffling…';

  constructor(
    private g: SavedGame,
    private ctx: TableCtx,
  ) {
    this.s = g.state;
    this.clockLeft = g.clockMs ?? GAME_CLOCK_MS;
    if (ctx.deal && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.dealt = [0, 0, 0, 0];
    this.el = this.build();
    requestAnimationFrame(() => {
      if (this.dead) return;
      this.render();
      this.resize = new ResizeObserver(() => this.render());
      this.resize.observe(this.el);
      this.lastTick = performance.now();
      this.ticker = window.setInterval(() => this.tick(), 200);
      this.showClock();
      if (this.ctx.remote) void this.pump();
      else void this.run();
    });
  }

  destroy(): void {
    this.dead = true;
    this.resize?.disconnect();
    window.clearInterval(this.ticker);
  }

  // ---- the clocks ----------------------------------------------------------------------------

  private tick(): void {
    const now = performance.now();
    // Capped, so a locked phone or a hidden tab doesn't eat the clock.
    const dt = Math.min(1000, now - this.lastTick);
    this.lastTick = now;
    if (this.dead || this.dealt || this.s.winner !== null || document.hidden) return;
    this.clockLeft = Math.max(0, this.clockLeft - dt);
    this.showClock();
    if (this.clockLeft === 0 && !this.ctx.remote) {
      this.pickerDone?.(null);
      this.pick?.({ type: 'timeUp' });
      return;
    }
    if (this.turnLeft === null || this.busy || !this.pick) return;
    const before = Math.ceil(this.turnLeft / 1000);
    this.turnLeft = Math.max(0, this.turnLeft - dt);
    const secs = Math.ceil(this.turnLeft / 1000);
    if (secs < before && secs > 0 && secs <= 3) this.ctx.sfx.tick();
    this.showRing();
    if (this.turnLeft === 0) {
      this.turnLeft = null;
      // In a room, the room plays the timeout and sends the result.
      if (this.ctx.remote) return this.showRing();
      // Mid-wild: play it with the color they hold most. Otherwise draw (or take the stack) and pass.
      if (this.pickerDone) this.pickerDone(this.bestColor());
      else this.pick({ type: 'timeout', seat: 0 });
    }
  }

  private showClock(): void {
    // A room's clock starts with the deal on top; nobody needs to see 3:03.
    const secs = Math.ceil(Math.min(this.clockLeft, GAME_CLOCK_MS) / 1000);
    this.clockEl.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    this.clockEl.classList.toggle('low', secs <= 30);
    this.clockEl.setAttribute('aria-label', `${secs} seconds left in the game`);
  }

  private showRing(): void {
    const on = this.turnLeft !== null && this.s.winner === null;
    this.ringEl.hidden = !on;
    if (!on) return;
    const left = this.turnLeft as number;
    this.ringEl.style.setProperty('--p', String(left / TURN_MS));
    this.ringEl.classList.toggle('hurry', left <= 3000);
  }

  /** The color you hold the most of (for a wild the clock plays for you). */
  private bestColor(): Color {
    const n = (c: Color) => this.s.hands[0].filter((x) => x.color === c).length;
    return COLORS.reduce((best, c) => (n(c) > n(best) ? c : best), this.s.color);
  }

  // ---- who's who ------------------------------------------------------------------------

  private friend(seat: number): FriendId {
    if (seat === 0) return this.ctx.playerAvatar;
    if (this.ctx.remote) return this.ctx.remote.avatars[seat];
    if (seat === 2) return this.g.teammate;
    return this.g.opponents[seat === 1 ? 0 : 1];
  }

  private name(seat: number): string {
    if (seat === 0) return 'You';
    return this.ctx.remote ? this.ctx.remote.names[seat] : FRIEND_NAMES[this.friend(seat)];
  }

  // ---- building and drawing ---------------------------------------------------------------

  private build(): HTMLElement {
    this.ringEl = h('span', { class: 'turn-ring', hidden: true, 'aria-hidden': 'true' });
    const who = (seat: number) =>
      h(
        'div',
        { class: `who who-${seat}` },
        seat === 0
          ? h('span', { class: 'avatar-wrap' }, this.ringEl, h('img', { class: 'avatar', src: faceUrl(this.friend(seat)), alt: '' }))
          : h('img', { class: 'avatar', src: faceUrl(this.friend(seat)), alt: '' }),
        (this.tagEls[seat] =
          seat === 2
            ? h('span', { class: 'tag team' }, this.name(2), h('small', {}, 'your team'))
            : h('span', { class: 'tag' }, seat === 0 ? this.ctx.playerName : this.name(seat))),
      );
    const fan = (seat: number) => {
      const f = h('div', { class: `fan fan-${seat}` });
      this.fanEls[seat] = f;
      return f;
    };

    this.deckEl = h('button', { class: 'pile deck', 'aria-label': 'Draw a card', onclick: () => this.tapDeck() });
    this.discardEl = h('div', { class: 'pile discard' });
    this.badgeEl = h('div', { class: 'stack-badge', hidden: true });
    this.colorDot = h('div', { class: 'color-dot' });
    this.arrowEl = h('span', { class: 'arrow' }, '↻');
    this.statusEl = h('span', { class: 'status' });
    this.keepBtn = h('button', { class: 'keep-btn', hidden: true, onclick: () => this.pick?.({ type: 'keep', seat: 0 }) }, 'Keep it') as HTMLButtonElement;
    this.quackBtn = h('button', { class: 'quack', onclick: () => this.tapQuack() }, 'Quack!');
    this.layer = h('div', { class: 'layer' });
    this.clockEl = h('div', { class: 'game-clock', role: 'timer' });

    const seat = (n: number, ...kids: HTMLElement[]) => {
      const el = h('div', { class: `seat seat-${n}` }, ...kids);
      this.seatEls[n] = el;
      return el;
    };

    return h(
      'div',
      { class: `screen table ${tableClass(this.ctx.table)}` },
      h(
        'div',
        { class: 'topbar' },
        h('button', { class: 'icon-btn', 'aria-label': 'Leave game', onclick: () => this.askLeave() }, '✕'),
        h(
          'div',
          { class: 'topbar-right' },
          this.clockEl,
          h('button', {
            class: 'icon-btn',
            'aria-label': 'Sound on or off',
            onclick: (e: Event) => {
              this.ctx.sfx.setMuted(!this.ctx.sfx.muted);
              (e.currentTarget as HTMLElement).textContent = this.ctx.sfx.muted ? '🔇' : '🔊';
            },
          }, this.ctx.sfx.muted ? '🔇' : '🔊'),
        ),
      ),
      seat(2, who(2), fan(2)),
      h(
        'div',
        { class: 'middle' },
        seat(1, who(1), h('div', { class: 'side' }, fan(1))),
        h(
          'div',
          { class: 'center' },
          h('div', { class: 'piles' }, this.deckEl, h('div', { class: 'discard-wrap' }, this.discardEl, this.badgeEl)),
          h('div', { class: 'status-row' }, this.arrowEl, this.colorDot, this.statusEl, this.keepBtn),
        ),
        seat(3, who(3), h('div', { class: 'side' }, fan(3))),
      ),
      seat(0, fan(0)),
      h('div', { class: 'bottombar' }, who(0), this.quackBtn, h('div', { class: 'spacer' })),
      this.layer,
    );
  }

  /** Card widths for this screen size. */
  private sizes() {
    const w = this.el.clientWidth || 390;
    const hgt = this.el.clientHeight || 800;
    const lg = Math.round(Math.max(48, Math.min(86, w * 0.19, hgt * 0.095)));
    return { lg, md: Math.round(lg * 0.62), sm: Math.round(lg * 0.5), pile: Math.round(lg * 1.05) };
  }

  private render(): void {
    if (this.dead) return;
    const s = this.s;
    const z = this.sizes();
    const mine = s.turn === 0 && this.pick !== null;
    const playable = new Set(mine ? legalPlays(s, 0).map((c) => c.id) : []);

    for (let seat = 0; seat < 4; seat++) this.renderHand(seat, mine, playable);

    // Piles.
    this.deckEl.replaceChildren(cardBack(this.ctx.back, z.pile));
    this.deckEl.classList.toggle('can-draw', mine && s.pending === 0 && s.drawn === null && playable.size === 0);
    this.discardEl.replaceChildren(cardFace(topCard(s), z.pile));
    this.discardEl.style.visibility = this.colorDot.style.visibility = this.dealt ? 'hidden' : '';
    this.discardEl.dataset.color = s.color;
    this.colorDot.dataset.color = s.color;
    this.colorDot.replaceChildren(h('img', { src: faceUrl(COLOR_FRIEND[s.color]), alt: `${COLOR_WORD[s.color]} in play` }));
    this.badgeEl.hidden = s.pending === 0;
    this.badgeEl.textContent = `+${s.pending}`;
    this.arrowEl.textContent = s.dir === 1 ? '↻' : '↺';

    const on = s.winner === null && !this.dealt;
    for (let seat = 0; seat < 4; seat++) this.seatEls[seat].classList.toggle('active', s.turn === seat && on);
    (this.el.querySelector('.who-0') as HTMLElement).classList.toggle('active', s.turn === 0 && on);
    this.statusEl.textContent = this.statusText();
    this.statusEl.classList.toggle('mine', s.turn === 0 && !this.dealt);
    this.keepBtn.hidden = !(mine && s.drawn !== null);

    const canQuack = (this.pick !== null || this.quackWait !== null) && s.hands[0].length <= 2 && !s.quacked[0];
    this.quackBtn.disabled = !canQuack;
    const needed = this.quackWait !== null || (mine && s.hands[0].length === 2 && legalPlays(s, 0).length > 0);
    this.quackBtn.classList.toggle('pulse', canQuack && needed && (this.g.difficulty === 'easy' || this.quackWait !== null));
    this.quackBtn.classList.toggle('done', s.quacked[0] && s.hands[0].length <= 2);
  }

  private renderHand(seat: number, mine = false, playable?: Set<number>): void {
    const z = this.sizes();
    const hand = this.dealt ? this.s.hands[seat].slice(0, this.dealt[seat]) : this.s.hands[seat];
    if (seat === 0) {
      // Leave room for the outer cards' tilt so the fan never pokes off the screen.
      const width = (this.fanEls[0].clientWidth || this.el.clientWidth) - z.lg;
      this.renderFan(0, sortHand(hand), { w: z.lg, faceUp: true, playable, mine, width });
    } else if (seat === 2) {
      this.renderFan(2, sortHand(hand), { w: z.md, faceUp: true, width: Math.min(this.el.clientWidth * 0.7, 300) });
    } else {
      const side = this.fanEls[seat].parentElement as HTMLElement;
      this.renderFan(seat, hand, { w: z.sm, faceUp: false, width: Math.max(120, side.clientHeight || 200) });
    }
  }

  private statusText(): string {
    const s = this.s;
    if (this.dealt) return this.dealWord;
    if (s.winner !== null) return s.winner === 0 ? 'Your team wins!' : 'So close!';
    if (s.turn !== 0) return `${this.name(s.turn)} is thinking…`;
    if (this.quackWait) return 'Quick! Tap Quack!';
    if (s.pending > 0) return `Stack, or take ${s.pending}`;
    if (s.drawn !== null) return 'Play it?';
    return legalPlays(s, 0).length ? 'Your turn' : 'Your turn: draw a card';
  }

  private renderFan(seat: number, cards: Card[], o: { w: number; faceUp: boolean; width: number; playable?: Set<number>; mine?: boolean }): void {
    const fanEl = this.fanEls[seat];
    const n = cards.length;
    const spots = fanPositions(n, o.width, o.w);
    const scroll = fanLayout(n, o.width, o.w).scroll;
    const cardH = Math.round(o.w * CARD_RATIO);
    const lift = Math.round(o.w * 0.32);
    const arc = spots.reduce((m, p) => Math.max(m, p.y), 0);
    fanEl.classList.toggle('scroll', scroll);
    fanEl.style.width = seat === 1 || seat === 3 ? `${o.width}px` : '';
    fanEl.style.height = `${cardH + arc + (o.mine ? lift : 4)}px`;
    const inner = h('div', { class: 'fan-inner' });
    inner.style.width = scroll ? `${spots[n - 1].x + o.w + 8}px` : `${o.width}px`;
    inner.style.height = fanEl.style.height;
    cards.forEach((card, i) => {
      const el = o.faceUp ? cardFace(card, o.w) : cardBack(this.ctx.back, o.w);
      const p = spots[i];
      const up = o.playable?.has(card.id) ?? false;
      el.style.left = `${p.x}px`;
      el.style.top = `${(o.mine ? lift : 2) + p.y}px`;
      el.style.transform = `rotate(${p.rot}deg)${up ? ` translateY(-${lift}px)` : ''}`;
      if (o.mine) {
        el.classList.toggle('playable', up);
        el.classList.toggle('dull', o.playable !== undefined && o.playable.size > 0 && !up && this.s.turn === 0);
        el.addEventListener('click', () => this.tapCard(card, el));
      }
      inner.append(el);
    });
    fanEl.replaceChildren(inner);
  }

  // ---- the game loop ------------------------------------------------------------------------

  /** Open a new game: riffle the deck, deal around the table, turn over the first card. */
  private async deal(): Promise<void> {
    const dealt = this.dealt;
    if (!dealt) return;
    const { sfx } = this.ctx;
    this.render();
    for (let i = 0; i < RIFFLES && !this.dead; i++) {
      sfx.shuffle();
      await this.riffle();
    }
    this.dealWord = 'Dealing…';
    this.render();
    const order = dealOrder(this.s.hands.map((x) => x.length), this.s.turn);
    await Promise.all(
      order.map(async (seat, i) => {
        await sleep(i * DEAL_GAP_MS);
        if (this.dead) return;
        sfx.flick();
        await this.fly(this.deckEl, this.fanEls[seat], cardBack(this.ctx.back, this.sizes().md), DEAL_FLY_MS);
        dealt[seat]++;
        if (!this.dead) this.renderHand(seat);
      }),
    );
    if (this.dead) return;
    this.dealt = null;
    sfx.swap();
    this.render();
    await this.discardEl.firstElementChild
      ?.animate([{ transform: 'translateX(-110%) rotateY(90deg)' }, { transform: 'translateX(0) rotateY(0) rotate(5deg)' }], { duration: FLIP_MS, easing: 'ease-out' })
      .finished.catch(() => undefined);
  }

  /** The deck splits in two and the halves slide back together, card by card. */
  private async riffle(): Promise<void> {
    const host = this.el.getBoundingClientRect();
    const at = this.deckEl.getBoundingClientRect();
    const w = this.sizes().pile;
    const cards = Array.from({ length: 8 }, (_, i) => {
      const card = cardBack(this.ctx.back, w);
      card.classList.add('flying');
      card.style.left = `${at.left - host.left}px`;
      card.style.top = `${at.top - host.top}px`;
      this.layer.append(card);
      const side = i % 2 ? 1 : -1;
      const out = `translate(${side * w * 0.6}px, ${-i * 2}px) rotate(${side * 10}deg)`;
      // The bottom cards fall first, so the halves weave together.
      const back = 0.55 + i * 0.055;
      const anim = card.animate(
        [{ transform: 'none' }, { transform: out, offset: 0.35 }, { transform: out, offset: back - 0.1 }, { transform: 'none', offset: back }, { transform: 'none' }],
        { duration: RIFFLE_MS, easing: 'ease-in-out' },
      );
      return { card, done: anim.finished.catch(() => undefined) };
    });
    await Promise.all(cards.map((c) => c.done));
    for (const c of cards) c.card.remove();
  }

  private async run(): Promise<void> {
    await this.deal();
    while (!this.dead && this.s.winner === null) {
      if (this.clockLeft === 0) {
        await this.act({ type: 'timeUp' });
        continue;
      }
      if (this.s.unquacked !== null) {
        await this.resolveUnquacked();
        continue;
      }
      if (this.s.turn === 0) {
        const action = await this.askKid();
        if (this.dead) return;
        await this.act(action);
      } else {
        await sleep(650 + Math.random() * 400);
        if (this.dead) return;
        if (this.clockLeft === 0) continue;
        const seat = this.s.turn;
        const brain = brainFor(seat, this.g.difficulty);
        const action = chooseAction(this.s, seat, brain, Math.random);
        if (action.type === 'play' && this.s.hands[seat].length === 2 && willQuack(brain, Math.random)) await this.act({ type: 'quack', seat });
        await this.act(action);
      }
    }
    if (this.dead || this.s.winner === null) return;
    this.render();
    this.showRing();
    if (this.s.winner === 0) this.ctx.sfx.fanfare();
    else this.ctx.sfx.aww();
    await sleep(1400);
    if (!this.dead) this.ctx.onEnd(this.g, this.s.winner);
  }

  // ---- Play together --------------------------------------------------------------------------

  /** A room update: the game as this seat sees it, what just happened, and (at the end) who won. */
  receive(msg: GameMsg, done?: { team: number }): void {
    this.inbox.push({ msg, done, at: performance.now() });
    void this.pump();
  }

  /** Show who is away (a bot plays for them) next to their name. */
  setNames(names: string[]): void {
    if (!this.ctx.remote) return;
    this.ctx.remote.names = names;
    for (const seat of [1, 2, 3]) {
      const tag = this.tagEls[seat];
      if (tag) tag.firstChild!.textContent = names[seat];
    }
  }

  private async pump(): Promise<void> {
    if (this.pumping || this.dead) return;
    this.pumping = true;
    while (this.inbox.length && !this.dead) {
      const { msg, done, at } = this.inbox.shift()!;
      this.cancelAsk();
      const before = this.s;
      this.s = msg.view;
      this.g = { ...this.g, state: msg.view };
      await this.deal();
      if (this.dead) return;
      if (msg.events.length) {
        this.busy = true;
        await this.playback(before, msg.events);
        this.busy = false;
      }
      this.clockLeft = Math.max(0, msg.clockLeft - (performance.now() - at));
      this.showClock();
      this.render();
      if (done) {
        this.inbox = [];
        this.pumping = false;
        if (this.ctx.remote) await this.finish(done.team);
        return;
      }
      if (!this.inbox.length) this.offer(msg);
    }
    this.pumping = false;
  }

  /** Our move (or our Quack! to call): wait for a tap and send it to the room. */
  private offer(msg: GameMsg): void {
    const s = this.s;
    const remote = this.ctx.remote;
    if (!remote || s.winner !== null) return;
    if (s.unquacked === 0) {
      this.quackWait = () => {
        this.quackWait = null;
        remote.send({ type: 'quack' });
        this.render();
      };
      this.render();
      return;
    }
    if (s.turn !== 0) return;
    this.pick = (a) => {
      this.pick = null;
      this.turnLeft = null;
      this.showRing();
      this.closeSheet();
      const { seat: _seat, ...rest } = a as Action & { seat: number };
      remote.send(rest as SeatlessAction);
    };
    this.turnLeft = msg.turnLeft ?? TURN_MS;
    this.showRing();
    this.render();
    this.showTurnSheet();
  }

  private cancelAsk(): void {
    this.pick = null;
    this.quackWait = null;
    this.turnLeft = null;
    this.pickerDone?.(null);
    this.closeSheet();
    this.showRing();
  }

  private async finish(team: number): Promise<void> {
    this.render();
    this.showRing();
    if (team === 0) this.ctx.sfx.fanfare();
    else this.ctx.sfx.aww();
    await sleep(1400);
    if (!this.dead) this.ctx.onEnd(this.g, team);
  }

  /** Someone went down to one card without calling Quack!. */
  private async resolveUnquacked(): Promise<void> {
    const seat = this.s.unquacked as number;
    if (seat === 0) {
      const tapped = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          this.quackWait = null;
          resolve(false);
        }, QUACK_GRACE_MS[this.g.difficulty]);
        this.quackWait = () => {
          clearTimeout(timer);
          this.quackWait = null;
          resolve(true);
        };
        this.render();
      });
      if (this.dead) return;
      if (tapped) {
        await this.act({ type: 'quack', seat: 0 });
        return;
      }
    } else {
      await sleep(700);
    }
    if (!this.dead) await this.act({ type: 'catch' });
  }

  private askKid(): Promise<Action> {
    return new Promise<Action>((resolve) => {
      this.pick = (a) => {
        this.pick = null;
        this.turnLeft = null;
        this.showRing();
        this.closeSheet();
        resolve(a);
      };
      this.turnLeft = TURN_MS;
      this.showRing();
      this.render();
      this.showTurnSheet();
    });
  }

  private async act(action: Action): Promise<void> {
    if (this.dead) return; // left the table: never save over whatever game comes next
    let r: { state: GameState; events: GameEvent[] };
    try {
      r = apply(this.s, action);
    } catch (e) {
      if (e instanceof IllegalAction) return;
      throw e;
    }
    this.busy = true;
    const before = this.s;
    this.s = r.state;
    this.g = { ...this.g, state: r.state, clockMs: Math.round(this.clockLeft) };
    this.ctx.onSave(this.g);
    await this.playback(before, r.events);
    this.busy = false;
    this.render();
  }

  // ---- kid input ---------------------------------------------------------------------------

  private async tapCard(card: Card, el: HTMLElement): Promise<void> {
    if (!this.pick || this.busy) return;
    const legal = legalPlays(this.s, 0).some((c) => c.id === card.id);
    if (!legal) {
      this.ctx.sfx.invalid();
      el.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '0' }], { duration: 220 });
      return;
    }
    if (isWild(card)) {
      const color = await this.pickColor();
      if (!color || !this.pick) return;
      this.pick({ type: 'play', seat: 0, cardId: card.id, color });
    } else {
      this.pick({ type: 'play', seat: 0, cardId: card.id });
    }
  }

  private tapDeck(): void {
    if (!this.pick || this.busy || this.s.pending > 0 || this.s.drawn !== null) return;
    this.pick({ type: 'draw', seat: 0 });
  }

  private tapQuack(): void {
    if (this.quackBtn.disabled) return;
    this.ctx.sfx.unlock();
    if (this.quackWait) {
      this.quackWait();
      return;
    }
    if (!this.pick || this.busy) return;
    if (this.ctx.remote) {
      // The room says so back (with the Quack! sound) in a moment.
      this.ctx.remote.send({ type: 'quack' });
      return;
    }
    // Calling it before your last-but-one card: apply right away, it's still your turn.
    const r = apply(this.s, { type: 'quack', seat: 0 });
    this.s = r.state;
    this.g = { ...this.g, state: r.state };
    this.ctx.onSave(this.g);
    this.ctx.sfx.quack();
    this.bubble(0, 'Quack!');
    this.render();
  }

  private pickColor(): Promise<Color | null> {
    return new Promise((resolve) => {
      const done = (c: Color | null) => {
        this.pickerDone = null;
        box.remove();
        resolve(c);
      };
      this.pickerDone = done;
      const box = h(
        'div',
        { class: 'overlay' },
        h(
          'div',
          { class: 'picker' },
          h('div', { class: 'picker-title' }, 'Pick a color'),
          h(
            'div',
            { class: 'picker-grid' },
            ...COLORS.map((c) =>
              h('button', { class: `color-btn c-${c}`, 'aria-label': COLOR_WORD[c], onclick: () => done(c) }, h('img', { src: faceUrl(COLOR_FRIEND[c]), alt: '' })),
            ),
          ),
          h('button', { class: 'text-btn', onclick: () => done(null) }, 'Back'),
        ),
      );
      this.layer.append(box);
    });
  }

  /** The panel for a pending stack (Stack / Challenge / Take) or a drawn card (Keep). */
  private showTurnSheet(): void {
    const s = this.s;
    if (s.pending > 0) {
      const fromSeat = this.lastPlayer();
      const stackers = legalPlays(s, 0);
      const isFour = s.pendingKind === 'wild4';
      const challenge = canChallenge(s, 0) && s.lastWild4;
      const who = this.name(s.lastWild4?.seat ?? fromSeat);
      const buttons: HTMLElement[] = [];
      if (stackers.length) buttons.push(h('div', { class: 'sheet-hint' }, `Stack: tap a glowing card → +${s.pending + (stackers.some((c) => c.kind === 'draw2') ? 2 : 4)}`));
      if (challenge && s.lastWild4) {
        const c = COLOR_WORD[s.lastWild4.color];
        buttons.push(
          h(
            'button',
            { class: 'sheet-btn challenge', onclick: () => this.pick?.({ type: 'challenge', seat: 0 }) },
            'Challenge! 🔍',
            h('small', {}, `Did ${who} have ${c}? Then ${who} draws ${s.pending}. If not, you draw ${s.pending + 2}.`),
          ),
        );
      }
      buttons.push(h('button', { class: 'sheet-btn take', onclick: () => this.pick?.({ type: 'take', seat: 0 }) }, `Take ${s.pending} cards`));
      this.openSheet(
        h('div', { class: 'sheet-title' }, `${this.name(fromSeat)} played ${isFour ? 'Draw 4' : 'Draw 2'}!`),
        h('div', { class: 'sheet-sub' }, 'Stack is ', h('b', {}, `+${s.pending}`), isFour && s.lastWild4 ? ` · it was ${COLOR_WORD[s.lastWild4.color]}` : ''),
        ...buttons,
      );
    }
  }

  private lastPlayer(): number {
    // The seat before you in the current direction played the top card.
    return (0 - this.s.dir + 4) % 4;
  }

  private openSheet(...kids: HTMLElement[]): void {
    this.closeSheet();
    this.sheet = h('div', { class: 'sheet' }, ...kids);
    // Sit just above your hand, so the glowing cards you can stack stay in sight.
    const host = this.el.getBoundingClientRect();
    const hand = this.fanEls[0].getBoundingClientRect();
    this.sheet.style.bottom = `${Math.max(8, host.bottom - hand.top + 4)}px`;
    this.layer.append(this.sheet);
  }

  private closeSheet(): void {
    this.sheet?.remove();
    this.sheet = null;
  }

  private askLeave(): void {
    const box = h(
      'div',
      { class: 'overlay' },
      h(
        'div',
        { class: 'picker' },
        h('div', { class: 'picker-title' }, 'Leave the game?'),
        h('p', {}, this.ctx.remote ? 'A bot will take your seat.' : 'It’s saved. You can keep playing later.'),
        h('button', { class: 'big-btn', onclick: () => box.remove() }, 'Keep playing'),
        h('button', {
          class: 'text-btn',
          onclick: () => {
            if (this.ctx.remote) this.ctx.remote.leave();
            else if (this.s.winner === null) this.ctx.onSave({ ...this.g, clockMs: Math.round(this.clockLeft) });
            this.ctx.onLeave();
          },
        }, 'Leave'),
      ),
    );
    this.layer.append(box);
  }

  // ---- playback ------------------------------------------------------------------------------

  private async playback(before: GameState, events: GameEvent[]): Promise<void> {
    const sfx = this.ctx.sfx;
    for (const e of events) {
      if (this.dead) return;
      switch (e.type) {
        case 'play': {
          const from = e.seat === 0 ? (this.fanEls[0].querySelector(`[data-id="${e.card.id}"]`) as HTMLElement | null) : null;
          if (from) from.style.visibility = 'hidden';
          await this.fly(from ?? this.fanEls[e.seat], this.discardEl, cardFace(e.card, this.sizes().pile), 260);
          sfx.swap();
          this.discardEl.replaceChildren(cardFace(e.card, this.sizes().pile));
          this.discardEl.dataset.color = e.color;
          this.render();
          if (isWild(e.card)) await this.toast(`${this.name(e.seat)} picked ${COLOR_WORD[e.color]}!`, e.color, 700);
          break;
        }
        case 'draw': {
          if (e.count === 0) break;
          const shown = Math.min(e.count, 6);
          const flights: Promise<void>[] = [];
          for (let i = 0; i < shown; i++) {
            flights.push(sleep(i * 90).then(() => this.fly(this.deckEl, this.fanEls[e.seat], cardBack(this.ctx.back, this.sizes().md), 280)));
          }
          sfx.select();
          if (e.reason === 'stack') void this.toast(`${this.name(e.seat)} ${e.seat === 0 ? 'take' : 'takes'} ${e.count}!`, null, 900);
          await Promise.all(flights);
          this.render(); // show the new cards before the next message
          break;
        }
        case 'skip':
          sfx.beep();
          await this.toast(e.seat === 0 ? 'You’re skipped!' : `${this.name(e.seat)} is skipped!`, null, 800);
          break;
        case 'reverse':
          sfx.beep(true);
          this.arrowEl.textContent = e.dir === 1 ? '↻' : '↺';
          this.arrowEl.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 500 });
          await this.toast('Reverse!', null, 700);
          break;
        case 'challenge': {
          const target = this.name(e.target);
          const color = before.lastWild4 ? COLOR_WORD[before.lastWild4.color] : '';
          const msg = e.guilty
            ? `${target} had a ${color} card! ${target} ${e.target === 0 ? 'draw' : 'draws'} ${e.count}.`
            : `${target} had no ${color}! ${this.name(e.seat)} ${e.seat === 0 ? 'draw' : 'draws'} ${e.count}.`;
          sfx.horn();
          await this.toast(msg, null, 2000);
          break;
        }
        case 'quack':
          sfx.quack();
          this.bubble(e.seat, 'Quack!');
          break;
        case 'caught':
          sfx.aww();
          await this.toast(e.seat === 0 ? 'Oops! You forgot to Quack! +2' : `${this.name(e.seat)} forgot to Quack! +2`, null, 1300);
          break;
        case 'reshuffle':
          sfx.shuffle();
          await this.toast('Shuffling the pile…', null, 600);
          break;
        case 'timeUp': {
          sfx.horn();
          const [ours, theirs] = e.points;
          const tie = ours === theirs ? ' Tied, so fewer cards wins!' : '';
          await this.toast(`Time’s up! Your team ${ours} points · ${this.name(1)} & ${this.name(3)} ${theirs}.${tie}`, null, tie ? 3200 : 2400);
          break;
        }
        case 'turn':
        case 'win':
          break;
      }
    }
  }

  private async fly(from: HTMLElement, to: HTMLElement, card: HTMLElement, ms: number): Promise<void> {
    const host = this.el.getBoundingClientRect();
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const w = parseFloat(card.style.width) || 50;
    const hh = parseFloat(card.style.height) || 72;
    card.classList.add('flying');
    card.style.left = `${a.left - host.left + a.width / 2 - w / 2}px`;
    card.style.top = `${a.top - host.top + a.height / 2 - hh / 2}px`;
    this.layer.append(card);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const anim = card.animate(
      [{ transform: 'translate(0,0) rotate(0)' }, { transform: `translate(${dx}px, ${dy}px) rotate(${(Math.random() - 0.5) * 16}deg)` }],
      { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' },
    );
    await anim.finished.catch(() => undefined);
    card.remove();
  }

  private async toast(text: string, color: Color | null, ms: number): Promise<void> {
    const t = h('div', { class: `toast${color ? ` c-${color}` : ''}` }, text);
    this.layer.append(t);
    await sleep(ms);
    t.remove();
  }

  private bubble(seat: number, text: string): void {
    const anchor = seat === 0 ? this.quackBtn : (this.el.querySelector(`.who-${seat}`) as HTMLElement);
    const host = this.el.getBoundingClientRect();
    const r = anchor.getBoundingClientRect();
    const b = h('div', { class: 'bubble' }, text);
    b.style.left = `${r.left - host.left + r.width / 2}px`;
    b.style.top = `${r.top - host.top - 8}px`;
    this.layer.append(b);
    setTimeout(() => b.remove(), 1200);
  }
}
