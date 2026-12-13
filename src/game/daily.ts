// The daily race: whoever wins the most coins in a day gets a crown, worth DAILY_PRIZE coins and a
// gold pack (save.ts counts the coins, collection.ts the pack).
//
// Each device counts its own wins per day (Player.daily), so the family's totals come together
// as devices sync. A finished day is settled by whichever device gets there first, from what it
// has synced by then. A phone that was offline all day can later crown a second winner, and a
// crown is never taken back (crowns only ever merge as a union).
import { daysBefore } from './days';
import type { Player, SaveData } from './save';

export { dayKey, daysBefore } from './days';

/** How far back a finished day can still be settled. */
export const SETTLE_DAYS = 7;

export const dayCoins = (p: Player, day: string): number => Object.values(p.daily[day] ?? {}).reduce((a, b) => a + b, 0);

export const winnersOf = (players: Player[], day: string): Player[] => players.filter((p) => p.crowns[day]);

/** Crown the winners of every finished day in the last week that has none yet. */
export function settleDays(save: SaveData, today: string, now: string): SaveData {
  const from = daysBefore(today, SETTLE_DAYS);
  const days = new Set<string>();
  for (const p of save.players) for (const day of Object.keys(p.daily)) if (day < today && day >= from) days.add(day);
  let players = save.players;
  for (const day of [...days].sort()) {
    const best = Math.max(0, ...players.map((p) => dayCoins(p, day)));
    if (best <= 0) continue;
    players = players.map((p) => (dayCoins(p, day) === best && !p.crowns[day] ? { ...p, crowns: { ...p.crowns, [day]: now } } : p));
  }
  return players === save.players || players.every((p, i) => p === save.players[i]) ? save : { ...save, players };
}

export interface DailyRow {
  rank: number;
  player: Player;
  coins: number;
}

/** Everyone's coins for one day, most first; ties share a rank. */
export function dailyBoard(players: Player[], day: string): DailyRow[] {
  const rows = players
    .map((player) => ({ rank: 0, player, coins: dayCoins(player, day) }))
    .sort((a, b) => b.coins - a.coins || a.player.name.localeCompare(b.player.name));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.coins === r.coins ? prev.rank : i + 1;
  });
  return rows;
}
