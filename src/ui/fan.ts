// Where each card of a fanned hand goes. Cards overlap left to right, so only the left strip of
// each shows (enough for its corner: color and number). A big hand tightens first; once the strip
// would get too thin to read or tap, the fan goes flat and scrolls sideways instead.

/** Narrowest visible strip of a card, in px: still shows the corner and is still tappable. */
export const MIN_STEP = 16;
/** Widest overlap step, as a share of the card width (so a small hand still looks like a hand). */
const MAX_STEP_SHARE = 0.62;
const PAD = 12;

export interface Fan {
  /** Horizontal distance between neighboring cards. */
  step: number;
  /** Rotation between neighboring cards, in degrees. */
  angle: number;
  /** True when the hand is wider than the space and scrolls sideways (flat, no arc). */
  scroll: boolean;
}

export function fanLayout(n: number, width: number, cardW: number): Fan {
  if (n <= 1) return { step: 0, angle: 0, scroll: false };
  const fit = (width - cardW - PAD * 2) / (n - 1);
  const step = Math.min(cardW * MAX_STEP_SHARE, fit);
  if (step < MIN_STEP) return { step: MIN_STEP, angle: 0, scroll: true };
  return { step, angle: Math.min(8, 40 / n), scroll: false };
}

export interface CardSpot {
  /** Left edge of the card, in px from the container's left. */
  x: number;
  /** Drop below the line, in px (the arc). */
  y: number;
  /** Rotation in degrees. */
  rot: number;
}

export function fanPositions(n: number, width: number, cardW: number): CardSpot[] {
  const f = fanLayout(n, width, cardW);
  if (f.scroll) return Array.from({ length: n }, (_, i) => ({ x: i * f.step, y: 0, rot: 0 }));
  const mid = (n - 1) / 2;
  const left = width / 2 - cardW / 2 - mid * f.step;
  return Array.from({ length: n }, (_, i) => {
    const off = i - mid;
    return { x: left + i * f.step, y: off * off * 0.9 * Math.min(1, 7 / n), rot: off * f.angle };
  });
}

/** Total width a scrolling fan needs. */
export function fanWidth(n: number, cardW: number): number {
  return n <= 0 ? 0 : cardW + (n - 1) * MIN_STEP;
}
