// Unit test for the Needs Index calculation (src/lib/allocation.ts), run directly by Node's
// type stripping. No network, no clock: random cases use a fixed seed.
// Usage: node scripts/gate/allocation-unit.mjs   (exit 1 on any failure)
import {
  WEIGHTS,
  MINIMUM_GRANT,
  MAX_NEWS_ADJUSTMENT,
  needScore,
  splitPool,
  applyMinimum,
  roundToDollars,
  allocate,
  finishAllocation,
  cappedAdjustment,
} from '../../src/lib/allocation.ts';

const problems = [];
let checks = 0;
const ok = (cond, message) => {
  checks++;
  if (!cond) problems.push(message);
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// Fixed-seed generator (mulberry32), so a failure is reproducible.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- weights and scores ----
ok(near(sum(Object.values(WEIGHTS)), 1), 'the four weights must add up to 100%');
ok(WEIGHTS.poverty === 0.4 && WEIGHTS.childPoverty === 0.3 && WEIGHTS.persistentPoverty === 0.15 && WEIGHTS.rural === 0.15, 'weights are 40/30/15/15');
ok(near(needScore({ poverty: 100, childPoverty: 100, persistentPoverty: 100, rural: 100 }), 100), 'all measures at 100 give a score of 100');
ok(needScore({ poverty: 0, childPoverty: 0, persistentPoverty: 0, rural: 0 }) === 0, 'all measures at 0 give a score of 0');
ok(near(needScore({ poverty: 50, childPoverty: 20, persistentPoverty: 80, rural: 100 }), 20 + 6 + 12 + 15), 'weighted sum is 40/30/15/15 of the measures');
for (const bad of [-1, 100.1, NaN, Infinity]) {
  let threw = false;
  try {
    needScore({ poverty: bad, childPoverty: 0, persistentPoverty: 0, rural: 0 });
  } catch {
    threw = true;
  }
  ok(threw, `needScore rejects a measure of ${bad}`);
}
{
  const r = rng(1);
  let inRange = true;
  for (let i = 0; i < 2000; i++) {
    const s = needScore({ poverty: r() * 100, childPoverty: r() * 100, persistentPoverty: r() * 100, rural: r() < 0.5 ? 0 : 100 });
    if (!(s >= 0 && s <= 100)) inRange = false;
  }
  ok(inRange, 'scores stay between 0 and 100 for 2000 random counties');
}

// ---- the 90% / 10% split ----
{
  const counties = [
    { county: 'A', rural: true, weight: 10 },
    { county: 'B', rural: true, weight: 30 },
    { county: 'C', rural: false, weight: 60 },
    { county: 'D', rural: false, weight: 100 },
  ];
  const pool = 100000;
  const x = splitPool(pool, counties);
  ok(near(sum(x), pool), 'the split adds up to the pool');
  // Non-rural counties only share the 90%: C gets 60/200 of 90,000.
  ok(near(x[2], 90000 * (60 / 200)), 'a non-rural county gets only its share of the 90%');
  // Rural counties get their share of the 90% plus the whole 10% reserve between them.
  const ruralTotal = x[0] + x[1];
  ok(near(ruralTotal, 90000 * (40 / 200) + 10000), 'rural counties get their 90% share plus exactly the 10% reserve');
  ok(near(x[1] / x[0], 3), 'the reserve is shared among rural counties in proportion to need');
}
{
  // No rural county: the reserve joins the shared pool instead of vanishing.
  const x = splitPool(1000, [{ county: 'A', rural: false, weight: 1 }, { county: 'B', rural: false, weight: 3 }]);
  ok(near(sum(x), 1000) && near(x[1], 750), 'with no rural county the whole pool is shared by need');
}

// ---- news adjustment ----
ok(cappedAdjustment(undefined) === 0 && cappedAdjustment(-0.5) === 0, 'no adjustment (or a negative one) counts as zero');
ok(cappedAdjustment(0.05) === 0.05 && cappedAdjustment(0.1) === MAX_NEWS_ADJUSTMENT, 'adjustments up to +10% pass through');
ok(cappedAdjustment(0.5) === 0.1 && cappedAdjustment(Infinity) === 0, 'an adjustment over +10% is capped at +10% (and a non-number is zero)');
{
  const base = [{ county: 'A', rural: false, weight: 50 }, { county: 'B', rural: false, weight: 50 }];
  const same = splitPool(10000, base);
  ok(near(same[0], 5000), 'without an adjustment two equal counties split evenly (adjustment is off by default)');
  const adj = splitPool(10000, [{ ...base[0], newsAdjustment: 0.1 }, base[1]]);
  ok(near(adj[0] / adj[1], 1.1) && near(sum(adj), 10000), 'a +10% adjustment raises a share by 10% and the pool still adds up');
  const capped = splitPool(10000, [{ ...base[0], newsAdjustment: 0.9 }, base[1]]);
  ok(near(capped[0] / capped[1], 1.1), 'a larger adjustment is held to +10%');
}

// ---- the minimum grant ----
{
  const { amounts, raised } = applyMinimum([171, 1000, 3000, 6000], 10000, 500);
  ok(near(sum(amounts), 10000), 'after the minimum the amounts still add up to the pool');
  ok(raised[0] && !raised[1] && amounts[0] === 500, 'a county below the minimum is raised to it');
  // The others give up the shortfall in proportion to their amounts.
  ok(near(amounts[2] / amounts[1], 3) && near(amounts[3] / amounts[1], 6), 'the others keep their proportions: the shortfall comes out of them proportionally');
}
{
  // A county pushed under the minimum by taking the shortfall is raised too.
  const { amounts, raised } = applyMinimum([10, 20, 525, 9445], 10000, 500);
  ok(raised[0] && raised[1] && amounts[0] === 500 && amounts[1] === 500 && amounts[2] >= 500, 'the minimum is applied again until nobody is below it');
}
{
  let threw = false;
  try {
    applyMinimum([1, 1, 1], 1000, 500);
  } catch {
    threw = true;
  }
  ok(threw, 'a pool too small for the minimum is refused');
}

// ---- whole dollars ----
ok(JSON.stringify(roundToDollars([1.4, 2.4, 3.2], 7, [], 0)) === JSON.stringify([1, 2, 4]), 'whole dollars add up to the total: the leftover dollar goes to the largest county');
{
  // The largest county absorbs the drift, one dollar at a time.
  const r = roundToDollars([10.5, 20.5, 69.0], 100, [], 0);
  ok(sum(r) === 100 && r.every(Number.isInteger), 'rounding drift is settled to the total');
}

// ---- whole method, random cases ----
{
  const r = rng(20261201);
  let sums = true;
  let mins = true;
  let whole = true;
  let reserveOk = true;
  for (let t = 0; t < 400; t++) {
    const n = 2 + Math.floor(r() * 14);
    const pool = 5000 + Math.floor(r() * 995000);
    const counties = Array.from({ length: n }, (_, i) => ({
      county: `C${i}`,
      rural: r() < 0.4,
      weight: r() < 0.15 ? r() * 0.2 : r() * 100,
      newsAdjustment: r() < 0.3 ? r() * 0.2 : undefined,
    }));
    if (!(sum(counties.map((c) => c.weight)) > 0)) continue;
    let res;
    try {
      res = allocate(pool, counties);
    } catch (e) {
      if (n * MINIMUM_GRANT > pool) continue;
      problems.push(`allocate threw on a valid case (${n} counties, pool ${pool}): ${e.message}`);
      continue;
    }
    if (sum(res.map((x) => x.amount)) !== pool) sums = false;
    if (res.some((x) => x.amount < MINIMUM_GRANT)) mins = false;
    if (res.some((x) => !Number.isInteger(x.amount))) whole = false;
    // The reserve: when no county is raised by the minimum, rural counties get at least 10% of the pool.
    if (res.every((x) => !x.raisedToMinimum)) {
      const ruralTotal = sum(res.filter((_, i) => counties[i].rural).map((x) => x.amount));
      if (counties.some((c) => c.rural) && ruralTotal < pool * 0.1 - n) reserveOk = false;
    }
  }
  ok(sums, 'allocations add up exactly to the pool in 400 random rounds');
  ok(mins, 'no county is below $500 in 400 random rounds');
  ok(whole, 'every amount is a whole dollar in 400 random rounds');
  ok(reserveOk, 'rural counties get at least the 10% reserve in 400 random rounds');
}

// ---- the recorded test run ----
{
  const recorded = [7932, 8717, 2871, 774, 2336, 1533, 4277, 3752, 2736, 2024, 171, 14670, 2746, 41574, 3888];
  const names = recorded.map((_, i) => `county ${i}`);
  const res = finishAllocation(names, recorded, 100000);
  ok(sum(res.map((x) => x.amount)) === 100000, 'the recorded test run adds up to $100,000 exactly (the record is $1 over before the minimum)');
  ok(res[10].amount === 500 && res[10].raisedToMinimum && res.filter((x) => x.raisedToMinimum).length === 1, 'only the smallest county is raised to $500');
}

if (problems.length) {
  console.error(`allocation unit test failed (${problems.length} of ${checks}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`allocation unit test ok: ${checks} checks`);
