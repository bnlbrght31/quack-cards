// Grown-ups: link the family (Plushie Blast family code), remove players, sound.
import type { Player } from '../../game/save';
import type { LinkResult, SyncState } from '../../sync/quack-sync';
import { h, type Screen } from '../dom';
import { confirmBox, friendFace, header, page } from './common';

export interface GrownupsNav {
  players(): Player[];
  syncAvailable(): boolean;
  code(): string | null;
  syncState(): SyncState;
  link(code: string): Promise<LinkResult>;
  unlink(): void;
  removePlayer(id: string): void;
  muted(): boolean;
  setMuted(m: boolean): void;
  showProfiles(): void;
}

function ago(at: number): string {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const hrs = Math.round(m / 60);
  return hrs < 24 ? `${hrs} h ago` : `${Math.round(hrs / 24)} days ago`;
}

function stateText(s: SyncState): string {
  switch (s.kind) {
    case 'off':
      return 'Not linked';
    case 'syncing':
      return 'Syncing…';
    case 'ok':
      return `Up to date (${ago(s.at)})`;
    case 'offline':
      return s.at ? `Offline. Last synced ${ago(s.at)}.` : 'Offline. Will sync when back online.';
    case 'waiting':
      return 'Linked. The sync server needs its Quack! update before the family board turns on.';
  }
}

const LINK_MESSAGES: Record<LinkResult, string> = {
  ok: 'Linked! The family board is on.',
  'not-found': 'That code wasn’t found. Check it in Plushie Blast → Grown-ups.',
  offline: 'Couldn’t reach the server. Try again when online.',
  'no-route': 'Linked. The family board turns on once the sync server is updated.',
};

export function grownupsScreen(nav: GrownupsNav): Screen {
  const root = page('grownups', null);
  let message = '';
  const draw = () => {
    const sync: HTMLElement[] = [];
    if (!nav.syncAvailable()) {
      sync.push(h('p', {}, 'This build has no sync server set, so the leaderboard shows this device only.'));
    } else if (nav.code()) {
      sync.push(
        h('p', {}, 'Family code: ', h('b', {}, nav.code() as string)),
        h('p', { class: 'muted' }, stateText(nav.syncState())),
        h('button', { class: 'small-btn', onclick: () => confirmBox(root, 'Unlink this device?', 'Players and coins stay on this device. The family board stops updating here.', 'Unlink', () => (nav.unlink(), draw())) }, 'Unlink'),
      );
    } else {
      const input = h('input', { class: 'name-input', placeholder: 'anchor-mango-puffin-27', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' }) as HTMLInputElement;
      const btn = h('button', { class: 'small-btn' }, 'Link') as HTMLButtonElement;
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        btn.textContent = 'Linking…';
        message = LINK_MESSAGES[await nav.link(input.value)];
        draw();
      });
      sync.push(h('p', {}, 'Use the family code from Plushie Blast → Grown-ups → Family sync. The kids come over with their names and friends.'), input, btn);
    }
    if (message) sync.push(h('p', { class: 'note' }, message));

    const players = nav.players().map((p) =>
      h(
        'div',
        { class: 'grown-player' },
        friendFace(p.avatar, 32),
        h('span', {}, p.name),
        h('button', { class: 'small-btn danger', onclick: () => confirmBox(root, `Remove ${p.name}?`, 'Their coins and unlocks are deleted on every linked device.', 'Remove', () => (nav.removePlayer(p.id), draw())) }, 'Remove'),
      ),
    );

    const mute = h('button', { class: 'small-btn', onclick: () => (nav.setMuted(!nav.muted()), draw()) }, nav.muted() ? 'Sound: off' : 'Sound: on');

    root.replaceChildren(
      header(() => nav.showProfiles(), 'Grown-ups'),
      h(
        'div',
        { class: 'menu-body' },
        h('div', { class: 'panel grown' }, h('h3', {}, 'Family leaderboard'), ...sync),
        h('div', { class: 'panel grown' }, h('h3', {}, 'Players'), ...(players.length ? players : [h('p', {}, 'No players yet.')])),
        h('div', { class: 'panel grown' }, h('h3', {}, 'Sound'), mute),
      ),
    );
  };
  draw();
  return { el: root };
}
