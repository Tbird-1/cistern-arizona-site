/**
 * The Arizona Needs Index v0.1 test run: the one data module behind the chart and the table.
 *
 * Source record: data/index-v0.1.json (need score, rural flag, and each county's amount from the
 * 90% / 10% split, before the minimum). The amounts people see (`grant`) are calculated here by
 * the published method in src/lib/allocation.ts (the $500 minimum, then whole dollars that add up
 * to the pool exactly), not typed in. `npm run data:check` proves they equal the recorded ones.
 *
 * The status string ("Test run, not live grants") must travel with the numbers.
 */
import raw from '../../data/index-v0.1.json' with { type: 'json' };
import { finishAllocation } from '../lib/allocation.ts';

export interface County {
  county: string;
  /** Need score, 0 to 100. */
  severity: number;
  rural: boolean;
  /** The amount from the 90% / 10% split, before the minimum (as recorded). */
  grant_before_minimum: number;
  /** The test allocation after the minimum, in whole dollars. Calculated, not typed. */
  grant: number;
  /** True when the county was raised to the minimum grant. */
  raisedToMinimum: boolean;
}

export const needsIndex = raw;

const allocation = finishAllocation(
  raw.counties.map((c) => c.county),
  raw.counties.map((c) => c.grant_before_minimum),
  raw.test_pool_usd,
  raw.minimum_grant_usd,
);

export const counties: County[] = raw.counties
  .map((c, i) => ({ ...c, grant: allocation[i].amount, raisedToMinimum: allocation[i].raisedToMinimum }))
  .sort((a, b) => b.severity - a.severity);

/** The five highest need scores, as in the drafts' bar chart. */
export const topCounties = counties.slice(0, 5);

/** Counties raised to the minimum grant (the table says so). */
export const raisedCounties = counties.filter((c) => c.raisedToMinimum);

/** Money as whole dollars, e.g. $12,345 (no decimals anywhere on the site). */
const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const usd = (n: number) => USD.format(n);
export const score = (n: number) => n.toFixed(1);
