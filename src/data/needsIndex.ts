/**
 * The Arizona Needs Index v0.1 test run, read from data/index-v0.1.json at build time.
 * Every number on the page comes from here; nothing is typed in by hand.
 * The status string ("Test run, not live grants") must travel with the numbers.
 */
import raw from '../../data/index-v0.1.json';

export interface County {
  county: string;
  severity: number;
  rural: boolean;
  grant_before_minimum: number;
  grant: number;
}

export const needsIndex = raw;
export const counties: County[] = [...raw.counties].sort((a, b) => b.severity - a.severity);

/** The five highest need scores, as in the drafts' bar chart. */
export const topCounties = counties.slice(0, 5);

/** Money as whole dollars, e.g. $12,345 (no decimals anywhere on the site). */
const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const usd = (n: number) => USD.format(n);
export const score = (n: number) => n.toFixed(1);
