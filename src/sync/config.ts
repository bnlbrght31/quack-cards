/**
 * Where the family sync server lives (the Plushie Blast Worker). Set at build time:
 *   live site   →  GitHub repo variable VITE_SYNC_URL (passed in by .github/workflows/deploy.yml)
 *   .env.local  →  VITE_SYNC_URL=http://localhost:8787  (with `npm run dev` in Plushie Blast's worker/)
 * Empty means this build has no sync (the Grown-ups screen says so).
 */
export const SYNC_URL: string = (import.meta.env.VITE_SYNC_URL as string | undefined)?.trim() ?? '';
