/**
 * Economy gate: simulates a typical player through the shipped worlds and
 * checks the coin economy invariants (one free starter per category, positive
 * integer prices, unique ids, world sizes that match levels.json, no unpaid
 * world bonus, each item and the whole catalogue affordable, rewarded-hint ads
 * only). Pure: reads config and levels, writes nothing.
 */
import { ECONOMY, type EconomyConfig } from '../../src/economy/config';
import { checkEconomy, levelsToAfford, paidItems, simulateEarnCurve } from '../../src/economy/check';

const errors = checkEconomy(ECONOMY);

if (errors.length === 0) {
  const curve = simulateEarnCurve(ECONOMY);
  const total = curve.length;
  console.log(
    `Earn curve: ${total} levels, worlds ${ECONOMY.simulation.worldSizes.join('/')}, ` +
      `star pattern ${ECONOMY.simulation.starPattern.join(',')}, ` +
      `badge pattern ${ECONOMY.simulation.badgePattern.map((b) => (b ? 'Y' : '-')).join(',')} ` +
      `(+${ECONOMY.earn.shepherdsBestBonus} per badge)`,
  );
  console.log('world  levels    coins at world end');
  let start = 1;
  ECONOMY.simulation.worldSizes.forEach((size, i) => {
    const end = start + size - 1;
    console.log(`${String(i + 1).padEnd(6)} ${`${start}-${end}`.padEnd(9)} ${curve[end - 1].coins}`);
    start = end + 1;
  });

  // The same simulation for a player who clears every field at par (3 stars + badge).
  const allPar: EconomyConfig = { ...ECONOMY, simulation: { ...ECONOMY.simulation, starPattern: [3], badgePattern: [true] } };
  const parCurve = simulateEarnCurve(allPar);

  console.log('\nstarters (free): ' + ECONOMY.catalog.filter((c) => c.starter).map((c) => `${c.id} (${c.category})`).join(', '));
  console.log('\npaid cosmetic      category    price  typical  all-par   (field to afford)');
  const paid = paidItems(ECONOMY.catalog);
  for (const item of [...paid].sort((a, b) => a.price - b.price)) {
    console.log(
      `${item.id.padEnd(18)} ${item.category.padEnd(11)} ${String(item.price).padStart(5)}  ` +
        `${String(levelsToAfford(curve, item.price)).padStart(7)}  ${String(levelsToAfford(parCurve, item.price)).padStart(7)}`,
    );
  }
  const catalogTotal = paid.reduce((s, c) => s + c.price, 0);
  const allAt = levelsToAfford(curve, catalogTotal);
  const allParAt = levelsToAfford(parCurve, catalogTotal);
  console.log(
    `\nWhole catalogue: ${catalogTotal} coins vs ${curve[total - 1].coins} earned by level ${total}; ` +
      `typical at level ${allAt}, all-par at level ${allParAt} ` +
      `(checked: within ${ECONOMY.thresholds.wholeCatalogWithinLevels})`,
  );
  console.log(`World-complete bonus: ${ECONOMY.earn.worldCompleteBonus} (checked: the app pays none, D9)`);
  console.log(`Ad placements: ${ECONOMY.ads.map((a) => `${a.id}=${a.kind}/${a.purpose}`).join(', ')}`);
  console.log('\neconomy gate: PASS');
} else {
  console.error('economy gate: FAIL');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
