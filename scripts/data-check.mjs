// npm run data:check: the Index test-run numbers on the site obey the published method.
// Runs the same module the page uses (src/data/needsIndex.ts) and the same calculation
// (src/lib/allocation.ts), and compares with the recorded results in data/index-v0.1.json.
import { counties, needsIndex } from '../src/data/needsIndex.ts';
import { MINIMUM_GRANT, RURAL_RESERVE_SHARE } from '../src/lib/allocation.ts';
import raw from '../data/index-v0.1.json' with { type: 'json' };

const problems = [];
const check = (ok, message) => ok || problems.push(message);

const pool = raw.test_pool_usd;
check(pool === 100000, `the test pool must stay $100,000 (is ${pool})`);
check(raw.minimum_grant_usd === MINIMUM_GRANT, 'the JSON minimum grant differs from the method');
check(raw.rural_set_aside === RURAL_RESERVE_SHARE, 'the JSON rural set-aside differs from the method');
check(/test run/i.test(raw.status) && /not live grants/i.test(raw.status), 'the status must say "Test run, not live grants"');
check(counties.length === 15, `expected 15 counties, found ${counties.length}`);

const sum = counties.reduce((a, c) => a + c.grant, 0);
check(sum === pool, `allocations add up to ${sum}, not the pool ${pool}`);
for (const c of counties) {
  check(Number.isInteger(c.grant), `${c.county}: ${c.grant} is not whole dollars`);
  check(c.grant >= MINIMUM_GRANT, `${c.county}: ${c.grant} is below the $${MINIMUM_GRANT} minimum`);
  check(c.severity >= 0 && c.severity <= 100, `${c.county}: need score ${c.severity} is outside 0 to 100`);
  const recorded = raw.counties.find((r) => r.county === c.county);
  check(recorded && recorded.grant === c.grant, `${c.county}: calculated ${c.grant}, recorded ${recorded?.grant}`);
}

const ruralBefore = raw.counties.filter((c) => c.rural).reduce((a, c) => a + c.grant_before_minimum, 0);
const total = raw.counties.reduce((a, c) => a + c.grant_before_minimum, 0);
// The rural reserve is 10% of the pool, on top of the rural counties' share of the 90%.
check(ruralBefore >= pool * RURAL_RESERVE_SHARE, `rural counties get ${ruralBefore} before the minimum, less than the 10% reserve`);
check(Math.abs(total - pool) <= counties.length, `recorded pre-minimum amounts add up to ${total}, more than rounding away from ${pool}`);
check(needsIndex.counties.length === counties.length, 'county count differs between the record and the module');

if (problems.length) {
  console.error(`data:check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`data:check ok: ${counties.length} counties, $${sum.toLocaleString('en-US')} allocated of a $${pool.toLocaleString('en-US')} test pool, all at or above $${MINIMUM_GRANT}`);
