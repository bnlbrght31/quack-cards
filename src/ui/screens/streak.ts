// The Christmas challenge on screen: a row of ten trees that light up, the Save / Let it go choice
// after a loss, and the celebration when the tenth win lands.
import { fmtCoins } from '../../game/save';
import { STREAK_GOAL } from '../../game/streak';
import { h } from '../dom';

export interface StreakView {
  count: number;
  /** A loss waiting for Save or Let it go. */
  pending: boolean;
  price: number;
  afford: boolean;
}

export interface StreakNav {
  /** The player's streak, or null when they aren't chasing the tree (earned it, or it's over). */
  streak(): StreakView | null;
  saveStreak(): boolean;
  letGoStreak(): void;
}

/** Ten little trees, the first `count` lit. */
function treeRow(count: number): HTMLElement {
  return h(
    'div',
    { class: 'tree-row', role: 'img', 'aria-label': `${count} of ${STREAK_GOAL} wins in a row` },
    ...Array.from({ length: STREAK_GOAL }, (_, i) => h('span', { class: i < count ? 'lit' : '' }, '🎄')),
  );
}

function progress(count: number): HTMLElement[] {
  return [h('div', { class: 'streak-title' }, `🎄 Christmas challenge: ${count} of ${STREAK_GOAL}`), treeRow(count)];
}

/**
 * The challenge box, or null when there's nothing to show. `tree` celebrates the win that just
 * earned it. `afterChoice` runs once Save or Let it go has been picked.
 */
export function streakBox(nav: StreakNav, opts: { tree?: boolean; afterChoice?: () => void } = {}): HTMLElement | null {
  if (opts.tree) {
    return h(
      'div',
      { class: 'streak-box earned' },
      h('div', { class: 'big-tree', 'aria-hidden': 'true' }, '🎄'),
      h('div', { class: 'streak-title' }, 'You earned the Christmas tree!'),
      h('div', { class: 'streak-sub' }, `${STREAK_GOAL} wins in a row. Look at your picture!`),
    );
  }
  const v = nav.streak();
  if (!v) return null;
  const box = h('div', { class: 'streak-box' });
  if (!v.pending) {
    box.append(...progress(v.count));
    return box;
  }
  const done = (saved: boolean) => {
    const now = nav.streak();
    box.replaceChildren(...progress(now?.count ?? 0), h('div', { class: 'streak-sub' }, saved ? 'Streak saved! Keep going!' : 'A new streak starts next game.'));
    opts.afterChoice?.();
  };
  box.append(
    h('div', { class: 'streak-title' }, `🎄 Your streak was ${v.count} in a row!`),
    treeRow(v.count),
    h('div', { class: 'streak-sub' }, v.afford ? `Save it for ${fmtCoins(v.price)} 🪙?` : `Saving it costs ${fmtCoins(v.price)} 🪙. Not enough coins this time.`),
    h(
      'div',
      { class: 'streak-buttons' },
      v.afford ? h('button', { class: 'big-btn save-streak', onclick: () => done(nav.saveStreak()) }, `Save it · ${fmtCoins(v.price)} 🪙`) : null,
      h('button', { class: 'big-btn alt', onclick: () => (nav.letGoStreak(), done(false)) }, 'Let it go'),
    ),
  );
  return box;
}
