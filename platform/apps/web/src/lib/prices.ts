// Today's plan prices for the website's own pages. Server only.
import { cache } from 'react';
import { type Plan, type PlanPrices, PLANS, withPrices } from '@tablebloom/shared';

export const PRICES_TAG = 'plan-prices';
export const apiOrigin = () => (process.env.API_ORIGIN ?? 'http://127.0.0.1:4000').replace(/\/$/, '');

// Next.js keeps fetched answers from one build to the next. A new address each time makes a new build ask again.
const started = Date.now();

/**
 * Pages are rebuilt when the team saves prices (/admin/refresh), and when the website is published.
 * There is no time limit on purpose: with `revalidate: <seconds>`, Next.js 16.5 left link prefetches open in the browser.
 * If the API is asleep during a rebuild, this throws and Next.js keeps serving the old page.
 */
export const getPlans = cache(async (): Promise<readonly Plan[]> => {
  try {
    // A sleeping API needs up to a minute to wake. Next.js gives a page 60 seconds.
    const r = await fetch(`${apiOrigin()}/v1/plans?t=${started}`, { cache: 'force-cache', next: { tags: [PRICES_TAG] }, signal: AbortSignal.timeout(45_000) });
    if (!r.ok) throw new Error(`Prices: HTTP ${r.status}`);
    return withPrices(((await r.json()) as { prices: PlanPrices }).prices);
  } catch (e) {
    // There is no older page to keep during a build or in development.
    if (process.env.NEXT_PHASE === 'phase-production-build' || process.env.NODE_ENV !== 'production') {
      console.warn(`Prices were not read from the API, so the first prices are used: ${(e as Error).message}`);
      return PLANS;
    }
    throw e;
  }
});
