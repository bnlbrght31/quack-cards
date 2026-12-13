// Calendar days as 'YYYY-MM-DD' strings, which sort in date order.

const pad = (n: number): string => String(n).padStart(2, '0');

/** The day on this device's clock. */
export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The day n days before `day`. */
export function daysBefore(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** How many days of daily coins are kept (older ones can't change a race any more). */
export const KEEP_DAYS = 14;

/** Drop the days more than KEEP_DAYS before `newest`. */
export function keepRecent<T>(byDay: Record<string, T>, newest: string): Record<string, T> {
  const cutoff = daysBefore(newest, KEEP_DAYS);
  const out: Record<string, T> = {};
  for (const [day, v] of Object.entries(byDay)) if (day >= cutoff) out[day] = v;
  return out;
}
