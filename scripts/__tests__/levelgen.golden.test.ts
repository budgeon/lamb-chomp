/// <reference types="jest" />
/**
 * Pins the generator's World 1-4 output, one attempt at a time. Each fixture entry names a world, a band and
 * an attempt; the test reruns the per-attempt pipeline that generate() uses,
 *   rng(attemptSeed(band.seed ?? world.seed, band.seedIndex ?? bandIndex, attempt)) -> generateBoard -> evaluate,
 * and compares the rows and the whole evaluate result (the rejection reason, or the full candidate: par,
 * parWithout, component counts, score, solution, states, ...) with the golden fixture.
 *
 * It skips generate()'s duplicate filter on purpose, so shipping new levels never breaks it. Each attempt's RNG
 * is seeded only by (seed, band index, attempt), so a trimmed set of attempts is a faithful sample.
 *
 * The golden was recorded from the a9ac61d generator (with only `export` keywords added). A deliberate change to
 * generator output (a band spec, generateBoard, evaluate or scoreOf) means re-recording the fixture in the same
 * PR: run the scratch recorder, which imports scripts/levelgen.ts, runs the same pipeline for each
 * [world, band, attempt] in the fixture and writes fixtures/levelgen-golden.json with { recordedFrom, stateCap,
 * entries: [{ world, bandIndex, band, attempt, rows, result }] } (result is null when rows is null).
 */
import { WORLDS, attemptSeed, evaluate, generateBoard, rng } from '../levelgen';
import golden from './fixtures/levelgen-golden.json';

interface Entry {
  world: string;
  bandIndex: number;
  band: string;
  attempt: number;
  rows: string[] | null;
  result: { reason?: string; cand?: Record<string, unknown> } | null;
}

const entries = golden.entries as Entry[];
const label = (e: Entry) => `${e.world} band ${e.band} (index ${e.bandIndex}) attempt ${e.attempt}`;

describe('levelgen golden (World 1-4 per-attempt output)', () => {
  it('fixture covers accepted and rejected boards in every world, mud, both W4 thresholds and a null board', () => {
    for (const w of ['w1', 'w2', 'w3', 'w4']) {
      const ws = entries.filter((e) => e.world === w);
      expect(ws.some((e) => e.result?.cand)).toBe(true);
      expect(ws.some((e) => e.result?.reason)).toBe(true);
    }
    // Every entry still points at the band it was recorded for.
    for (const e of entries) expect(WORLDS[e.world].bands[e.bandIndex].name).toBe(e.band);
    const bandOf = (e: Entry) => WORLDS[e.world].bands[e.bandIndex];
    const w3 = entries.filter((e) => e.world === 'w3');
    expect(w3.some((e) => bandOf(e).mud)).toBe(true);
    expect(w3.some((e) => bandOf(e).mud && Number(e.result?.cand?.mudThatMatter) > 0)).toBe(true);
    const w4 = entries.filter((e) => e.world === 'w4');
    const threshold = (e: Entry) => bandOf(e).nearDuplicate ?? WORLDS[e.world].nearDuplicate;
    expect(w4.some((e) => threshold(e) === 0.86)).toBe(true);
    expect(w4.some((e) => threshold(e) === 0.800001)).toBe(true);
    expect(entries.some((e) => e.rows === null)).toBe(true);
  });

  it.each(entries.map((e) => [label(e), e] as const))('%s', (name, e) => {
    const world = WORLDS[e.world];
    const band = world.bands[e.bandIndex];
    const R = rng(attemptSeed(band.seed ?? world.seed, band.seedIndex ?? e.bandIndex, e.attempt));
    const rows = generateBoard(world, band, R);
    expect({ name, rows }).toEqual({ name, rows: e.rows });
    const result = rows ? evaluate(world, band, rows, golden.stateCap) : null;
    expect({ name, result }).toEqual({ name, result: e.result });
  }, 20_000);
});
