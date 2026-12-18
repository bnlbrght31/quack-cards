// Every sound is synthesized with the Web Audio API: no recorded or copyrighted audio.
// The quack is a port of the one in the Captain Quack Shorts (youtube_shorts/audio.py).

const MUTE_KEY = 'qk-muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Private mode or blocked storage: muting still works for this visit.
  }
}

/** Ask iOS for a 'playback' audio session (no tap needed), so the ring switch doesn't mute the game. */
function playbackSession(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session || session.type === 'playback') return;
  try {
    session.type = 'playback';
  } catch {
    // older browsers: keep the default
  }
}

let clipUrl: string | null = null;

/** A tenth of a second of silence as a WAV file (8 kHz, 8-bit mono), made here rather than shipped. */
function silentClip(): string {
  if (clipUrl) return clipUrl;
  const samples = 800;
  const buf = new ArrayBuffer(44 + samples);
  const v = new DataView(buf);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  text(36, 'data');
  v.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) v.setUint8(44 + i, 128);
  clipUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return clipUrl;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = readMuted();

  constructor() {
    playbackSession();
  }

  /**
   * iOS only allows audio to start inside a user gesture, so call this from taps (every tap is fine:
   * it does nothing once sound is going).
   *
   * iOS also mutes Web Audio while the ring switch is on silent. Two things make the game play like a
   * video app instead: a 'playback' audio session (Safari 17+), and playing a real media clip (a
   * fraction of a second of silence), which is what older iPhones, and some newer ones, need. The
   * in-game mute button still silences everything.
   */
  unlock(): void {
    playbackSession();
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    // After a phone call, Siri or a trip to the background iOS leaves the sound 'interrupted'.
    if (this.ctx.state !== 'running' || !this.silencePlayed) {
      this.playSilence();
      void this.ctx.resume().catch(() => {});
    }
  }

  private silenceTag: HTMLAudioElement | null = null;
  private silencePlayed = false;

  private playSilence(): void {
    try {
      if (!this.silenceTag) {
        this.silenceTag = new Audio(silentClip());
        this.silenceTag.setAttribute('playsinline', '');
        this.silenceTag.setAttribute('x-webkit-airplay', 'deny');
        this.silenceTag.preload = 'auto';
      }
      const played = this.silenceTag.play();
      this.silencePlayed = true;
      void played?.catch(() => (this.silencePlayed = false));
    } catch {
      // no media element here: Web Audio alone
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeMuted(muted);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (!this.ctx || !this.master || this.muted) return null;
    return { ctx: this.ctx, out: this.master };
  }

  /** A gain node with an attack/decay envelope, connected to the output. */
  private env(ctx: AudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  private tone(type: OscillatorType, f0: number, f1: number, t: number, dur: number, peak: number): void {
    const a = this.ready();
    if (!a) return;
    const osc = a.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    osc.connect(this.env(a.ctx, a.out, t, peak, 0.008, dur));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private sweep(f0: number, f1: number, dur: number, peak: number, q = 2): void {
    const a = this.ready();
    if (!a || !this.noise) return;
    const t = a.ctx.currentTime;
    const src = a.ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = a.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    src.connect(bp).connect(this.env(a.ctx, a.out, t, peak, dur * 0.3, dur * 0.7));
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /** Light tick when a piece is picked up. */
  select(): void {
    const a = this.ready();
    if (a) this.tone('sine', 1400, 1100, a.ctx.currentTime, 0.04, 0.12);
  }

  /** Soft whoosh for a swap. */
  swap(): void {
    this.sweep(700, 2600, 0.14, 0.18);
  }

  /** A card flicked off the deck. */
  flick(): void {
    this.sweep(2600, 1300, 0.05, 0.1, 1);
  }

  /** "Uh-uh" when a swap makes no match. */
  invalid(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    this.tone('triangle', 392, 370, t, 0.09, 0.22);
    this.tone('triangle', 294, 277, t + 0.11, 0.12, 0.22);
  }

  /** Bubbly pop. Each cascade step pops a little higher. */
  pop(step: number): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    const f = 520 * Math.pow(2, (Math.min(step, 8) - 1) * (3 / 12));
    this.tone('sine', f * 1.8, f, t, 0.11, 0.35);
    this.tone('sine', f * 2.7, f * 1.5, t + 0.03, 0.08, 0.12);
    this.sweep(3000, 1500, 0.05, 0.08, 1);
  }

  /** Quiet thump when falling pieces land. */
  land(): void {
    const a = this.ready();
    if (a) this.tone('sine', 150, 80, a.ctx.currentTime, 0.09, 0.16);
  }

  /** Captain Quack's quack: saw + square gliding down through three duck-ish formants. */
  quack(f0 = 560, f1 = 470, dur = 0.26): void {
    const a = this.ready();
    if (!a) return;
    const { ctx, out } = a;
    const t = ctx.currentTime;

    const voice = ctx.createGain();
    voice.gain.setValueAtTime(0.0001, t);
    voice.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
    voice.gain.setValueAtTime(0.5, t + dur * 0.6);
    voice.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    voice.connect(out);

    const formants: [number, number, number][] = [
      [1000, 3.6, 1.0],
      [2300, 5.8, 0.6],
      [3500, 7.0, 0.25],
    ];
    const bus = ctx.createGain();
    for (const [freq, q, gain] of formants) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq;
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain * 2.2;
      bus.connect(bp).connect(g).connect(voice);
    }
    const dry = ctx.createGain();
    dry.gain.value = 0.04;
    bus.connect(dry).connect(voice);

    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 28;
    for (const [type, level, detune] of [['sawtooth', 1, 1], ['square', 0.4, 1.002]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(f0 * detune, t);
      osc.frequency.linearRampToValueAtTime(f1 * detune, t + dur);
      const depth = ctx.createGain();
      depth.gain.value = 0.03 * f0;
      vibrato.connect(depth).connect(osc.frequency);
      const g = ctx.createGain();
      g.gain.value = level;
      osc.connect(g).connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
    vibrato.start(t);
    vibrato.stop(t + dur + 0.05);
  }

  /** Sparkly chime when a match makes a booster. */
  boosterMade(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    [880, 1319, 1760].forEach((f, i) => this.tone('sine', f, f, t + i * 0.05, 0.18, 0.14));
  }

  /** Rocket: a fast whoosh up. */
  rocket(): void {
    this.sweep(500, 5000, 0.32, 0.3, 4);
    const a = this.ready();
    if (a) this.tone('sawtooth', 220, 880, a.ctx.currentTime, 0.22, 0.05);
  }

  /** Bomb: a soft, low boom (big = the 5×5 combo). */
  bomb(big = false): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    this.tone('sine', big ? 120 : 160, 38, t, big ? 0.6 : 0.4, big ? 0.7 : 0.55);
    this.sweep(1800, 200, big ? 0.5 : 0.35, big ? 0.45 : 0.32, 0.7);
  }

  /** Rainbow: a quick run up a bright scale. */
  rainbow(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    [523, 587, 659, 784, 880, 1047, 1175, 1319].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.04, 0.14, 0.13));
  }

  /** Helicopter: a chopping whirr. */
  helicopter(): void {
    const a = this.ready();
    if (!a || !this.noise) return;
    const { ctx, out } = a;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const chop = ctx.createGain();
    chop.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 18;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(chop.gain);
    src.connect(lp).connect(chop).connect(this.env(ctx, out, t, 0.5, 0.05, 0.45));
    src.start(t);
    lfo.start(t);
    src.stop(t + 0.55);
    lfo.stop(t + 0.55);
  }

  /** Pieces turning into boosters during a rainbow combo. */
  convert(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    for (let i = 0; i < 6; i++) this.tone('sine', 1200 + i * 150, 1500 + i * 150, t + i * 0.045, 0.07, 0.08);
  }

  /** Countdown beep: "3", "2", "1" low, "Go!" high. */
  beep(high = false): void {
    const a = this.ready();
    if (a) this.tone('square', high ? 1046 : 523, high ? 1046 : 523, a.ctx.currentTime, high ? 0.35 : 0.14, 0.12);
  }

  /** Clock tick for the last seconds of Minute Rush. */
  tick(): void {
    const a = this.ready();
    if (a) this.tone('triangle', 1800, 1500, a.ctx.currentTime, 0.04, 0.16);
  }

  /** Ship's horn: time's up. Two low notes through a soft filter. */
  horn(): void {
    const a = this.ready();
    if (!a) return;
    const { ctx, out } = a;
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    lp.connect(out);
    for (const [f, start, dur] of [[147, 0, 0.45], [147, 0.55, 0.9]] as const) {
      for (const detune of [1, 1.006, 0.5]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f * detune;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + start);
        g.gain.exponentialRampToValueAtTime(0.18, t + start + 0.06);
        g.gain.setValueAtTime(0.18, t + start + dur - 0.1);
        g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
        osc.connect(g).connect(lp);
        osc.start(t + start);
        osc.stop(t + start + dur + 0.05);
      }
    }
  }

  /** New best score: a fanfare and a quack. */
  fanfare(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    [523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.11, i === 5 ? 0.45 : 0.12, 0.2));
    window.setTimeout(() => this.quack(620, 520, 0.26), 750);
  }

  /** A star pops onto the results card; each one rings higher (n = 1, 2, 3). */
  star(n: number): void {
    const a = this.ready();
    if (!a) return;
    const f = [784, 988, 1175][Math.min(Math.max(n, 1), 3) - 1];
    const t = a.ctx.currentTime;
    this.tone('triangle', f, f, t, 0.3, 0.22);
    this.tone('sine', f * 2, f * 2, t + 0.02, 0.25, 0.08);
  }

  /** A gentle "aww" for running out of moves (never harsh). */
  aww(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    this.tone('triangle', 523, 440, t, 0.28, 0.16);
    this.tone('triangle', 440, 349, t + 0.3, 0.45, 0.16);
  }

  /** Happy little arpeggio and a quack for a big combo. */
  combo(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.07, 0.16, 0.2));
    window.setTimeout(() => this.quack(600, 500, 0.24), 300);
  }

  /** Pick axe: a bright clink on stone. */
  pickaxe(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime + 0.3; // lands at the end of the swing
    this.tone('square', 2200, 1800, t, 0.06, 0.12);
    this.tone('sine', 3300, 3000, t, 0.12, 0.1);
    window.setTimeout(() => this.sweep(3000, 900, 0.12, 0.16, 2), 300);
  }

  /** Anchor: a whoosh down and a deep thunk. */
  anchor(): void {
    this.sweep(2400, 300, 0.36, 0.22, 3);
    const a = this.ready();
    if (a) this.tone('sine', 140, 45, a.ctx.currentTime + 0.34, 0.35, 0.5);
  }

  /** Fan: a long airy whoosh. */
  fan(): void {
    this.sweep(300, 1600, 0.5, 0.22, 1);
    window.setTimeout(() => this.sweep(1600, 600, 0.4, 0.16, 1), 380);
  }

  /** A wooden knock on a toy crate (`broke`: it bursts open). */
  knock(broke = false): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    this.tone('triangle', 260, 180, t, 0.08, 0.35);
    this.tone('square', 520, 300, t, 0.04, 0.08);
    if (broke) this.sweep(1200, 300, 0.25, 0.25, 1.5);
  }

  /** A bubble pop. */
  bubble(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    this.tone('sine', 500, 1600, t, 0.06, 0.3);
    this.tone('sine', 1800, 2400, t + 0.03, 0.04, 0.12);
  }

  /** A happy toot as a lost toy reaches home. */
  toyHome(): void {
    const a = this.ready();
    if (!a) return;
    const t = a.ctx.currentTime;
    [784, 988, 1175].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.07, 0.12, 0.18));
  }

  /** A soft, squelchy creep as seaweed grows. */
  grow(): void {
    const a = this.ready();
    if (!a) return;
    this.tone('sine', 180, 320, a.ctx.currentTime, 0.25, 0.25);
  }

  /** A little splash as sand washes away. */
  splash(): void {
    this.sweep(3500, 900, 0.3, 0.2, 1.2);
  }

  /** Swish up and down while the board shuffles. */
  shuffle(): void {
    this.sweep(400, 3000, 0.25, 0.2, 3);
    window.setTimeout(() => this.sweep(3000, 500, 0.25, 0.16, 3), 230);
  }
}
