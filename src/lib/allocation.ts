/**
 * The Arizona Needs Index: the published method, as code. Plain TypeScript with no Astro
 * imports, so the site build and `npm run data:check` / `npm test` run the same functions.
 *
 * The published method:
 *  1. A county's need score (0 to 100) combines four measures: poverty 40%, child poverty
 *     30%, persistent poverty 15% and rural 15% (needScore).
 *  2. In each round, 90% of the pool is shared by need and 10% is a reserve shared among
 *     rural counties only (splitPool).
 *  3. An optional news adjustment can raise a county's share by up to +10% (splitPool).
 *     It is off unless a county is given an adjustment; the test run uses none.
 *  4. The minimum grant is $500. A county below it is raised to it, and the shortfall comes
 *     out of the other counties in proportion to their amounts (applyMinimum).
 *  5. Amounts are whole dollars that add up to the pool exactly (roundToDollars).
 *
 * All money is whole dollars. Nothing here reads the network, the clock or randomness.
 */

export const WEIGHTS = { poverty: 0.4, childPoverty: 0.3, persistentPoverty: 0.15, rural: 0.15 } as const;
export const BASE_SHARE = 0.9;
export const RURAL_RESERVE_SHARE = 0.1;
export const MAX_NEWS_ADJUSTMENT = 0.1;
export const MINIMUM_GRANT = 500;

/** The four measures behind a need score, each already scaled to 0 to 100. */
export interface Measures {
  poverty: number;
  childPoverty: number;
  persistentPoverty: number;
  rural: number;
}

const inRange = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100;

/** Need score, 0 to 100: the weighted sum of the four measures. Throws on a measure outside 0 to 100. */
export function needScore(m: Measures): number {
  for (const k of Object.keys(WEIGHTS) as (keyof Measures)[]) {
    if (!inRange(m[k])) throw new RangeError(`needScore: ${k} must be between 0 and 100`);
  }
  const s = m.poverty * WEIGHTS.poverty + m.childPoverty * WEIGHTS.childPoverty + m.persistentPoverty * WEIGHTS.persistentPoverty + m.rural * WEIGHTS.rural;
  return Math.min(100, Math.max(0, s));
}

export interface ShareInput {
  county: string;
  rural: boolean;
  /** What the county's share of the pool is based on (not negative). */
  weight: number;
  /** Optional news adjustment as a fraction (0.05 is +5%). Capped at +10%, never negative. */
  newsAdjustment?: number;
}

/** The news adjustment as applied: between 0 and +10%. */
export const cappedAdjustment = (a: number | undefined) => Math.min(MAX_NEWS_ADJUSTMENT, Math.max(0, Number.isFinite(a) ? (a as number) : 0));

/**
 * Step 2 and 3: the unrounded amount each county would get before the minimum.
 * 90% of the pool is shared by (adjusted) weight; 10% goes to rural counties by weight.
 * With no rural county, or no rural weight, the reserve joins the shared 90% rather than disappearing.
 */
export function splitPool(pool: number, counties: readonly ShareInput[]): number[] {
  if (!(pool >= 0) || !Number.isFinite(pool)) throw new RangeError('splitPool: pool must be a non-negative number');
  const w = counties.map((c) => {
    if (!(c.weight >= 0) || !Number.isFinite(c.weight)) throw new RangeError(`splitPool: ${c.county} has an invalid weight`);
    return c.weight * (1 + cappedAdjustment(c.newsAdjustment));
  });
  const total = w.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new RangeError('splitPool: the weights add up to zero');
  const ruralTotal = w.reduce((a, x, i) => a + (counties[i].rural ? x : 0), 0);
  const reserve = ruralTotal > 0 ? pool * RURAL_RESERVE_SHARE : 0;
  const base = pool - reserve;
  return w.map((x, i) => (base * x) / total + (reserve > 0 && counties[i].rural ? (reserve * x) / ruralTotal : 0));
}

/**
 * Step 4: raise every county below `minimum` to it, and take the shortfall out of the others
 * in proportion to their amounts. Taking from the others can push one of them under the
 * minimum, so this repeats until no county is below it. The amounts are first scaled to `pool`
 * (they may differ by a few dollars of source rounding). Throws if the minimum can't be met.
 * Returns unrounded amounts that add up to `pool`.
 */
export function applyMinimum(amounts: readonly number[], pool: number, minimum: number = MINIMUM_GRANT): { amounts: number[]; raised: boolean[] } {
  const n = amounts.length;
  if (n === 0) return { amounts: [], raised: [] };
  if (n * minimum > pool) throw new RangeError('applyMinimum: the pool is too small to give every county the minimum');
  if (amounts.some((a) => !(a >= 0) || !Number.isFinite(a))) throw new RangeError('applyMinimum: amounts must be non-negative numbers');
  const sum = amounts.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw new RangeError('applyMinimum: the amounts add up to zero');
  let current = amounts.map((a) => (a * pool) / sum);
  const raised: boolean[] = Array(n).fill(false);
  for (let pass = 0; pass <= n; pass++) {
    let changed = false;
    current.forEach((a, i) => {
      if (!raised[i] && a < minimum) {
        raised[i] = true;
        changed = true;
      }
    });
    if (!changed) break;
    const fixedTotal = raised.reduce((a, r) => a + (r ? minimum : 0), 0);
    const freeSum = amounts.reduce((a, x, i) => a + (raised[i] ? 0 : x), 0);
    // Free counties share what's left in proportion to their original amounts.
    current = amounts.map((x, i) => (raised[i] ? minimum : ((pool - fixedTotal) * x) / freeSum));
  }
  return { amounts: current, raised };
}

/**
 * Step 5: whole dollars that add up to `total` exactly. Each county is rounded to the nearest
 * dollar; any leftover dollar (the rounding drift, a few at most) is taken from, or given to, the
 * largest counties one dollar each, largest first (ties: the earlier county), and never takes a
 * county below `minimum`. This is the rule that reproduces the recorded test run exactly.
 * `locked` amounts (already whole, e.g. counties raised to the minimum) are not changed.
 */
export function roundToDollars(amounts: readonly number[], total: number, locked: readonly boolean[] = [], minimum: number = MINIMUM_GRANT): number[] {
  const out = amounts.map((a, i) => (locked[i] ? a : Math.round(a)));
  let drift = total - out.reduce((a, b) => a + b, 0);
  const bySize = amounts
    .map((a, i) => ({ i, a }))
    .filter((x) => !locked[x.i])
    .sort((x, y) => y.a - x.a || x.i - y.i);
  for (let guard = 0; drift !== 0 && guard < bySize.length * Math.abs(drift) + 1; guard++) {
    const step = drift > 0 ? 1 : -1;
    const target = bySize[guard % bySize.length]?.i;
    if (target === undefined || (step < 0 && out[target] + step < minimum)) continue;
    out[target] += step;
    drift -= step;
  }
  if (drift !== 0) throw new Error('roundToDollars: the amounts do not add up to the total');
  return out;
}

export interface Allocation {
  county: string;
  /** Whole dollars. */
  amount: number;
  /** True when the county was raised to the minimum. */
  raisedToMinimum: boolean;
}

/** Steps 4 and 5 for amounts that were already split (the recorded test-run amounts). */
export function finishAllocation(names: readonly string[], amounts: readonly number[], pool: number, minimum: number = MINIMUM_GRANT): Allocation[] {
  const { amounts: exact, raised } = applyMinimum(amounts, pool, minimum);
  const whole = roundToDollars(exact, pool, raised, minimum);
  return names.map((county, i) => ({ county, amount: whole[i], raisedToMinimum: raised[i] }));
}

/** The whole method: shares, then the minimum, then whole dollars. */
export function allocate(pool: number, counties: readonly ShareInput[], minimum: number = MINIMUM_GRANT): Allocation[] {
  return finishAllocation(
    counties.map((c) => c.county),
    splitPool(pool, counties),
    pool,
    minimum,
  );
}
