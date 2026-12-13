// The leaderboard: lifetime coins earned (spending never lowers a rank), then wins, then name.
import { lifetimeCoins, totalWins, type Player } from './save';

export interface BoardRow {
  rank: number;
  player: Player;
  coins: number;
  wins: number;
}

export function rankPlayers(players: Player[]): BoardRow[] {
  const rows = players
    .map((player) => ({ rank: 0, player, coins: lifetimeCoins(player), wins: totalWins(player) }))
    .sort((a, b) => b.coins - a.coins || b.wins - a.wins || a.player.name.localeCompare(b.player.name));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.coins === r.coins && prev.wins === r.wins ? prev.rank : i + 1;
  });
  return rows;
}
