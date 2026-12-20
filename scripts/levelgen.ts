/**
 * Seeded level generator and scorer for Lamb Chomp worlds.
 *
 *   npm run levelgen -- --world=w1 --out=.delivery/candidates/world1.json \
 *     --shortlist=.delivery/shortlist.md [--seed=N] [--plan=plan.json] [--cap=N]
 *
 * Flags:
 *   --world=ID       built-in world spec (see WORLDS below). Default w1.
 *   --spec=FILE      JSON WorldSpec instead of a built-in world.
 *   --seed=N         overrides the spec seed (bands with their own `seed` keep it).
 *   --out=FILE       candidates JSON (required unless --from is given).
 *   --from=FILE      skip generation; re-render the shortlist from an existing
 *                    candidates JSON.
 *   --shortlist=FILE markdown shortlist to write (optional).
 *   --plan=FILE      JSON shortlist plan: [{ slot, options: [{ id, note, hint? }] }].
 *                    Without a plan the shortlist takes the best-scored
 *                    candidates per band. Worlds with flowerbeds also accept
 *                    { flags: string[], slots: [...] } and render a summary
 *                    table, the flags, then the boards.
 *   --cap=N          state cap for the full state-space analysis (default 3,000,000).
 *                    Capped candidates are rejected, never accepted half-analysed.
 *   --bands=A,B      run only the named bands (World 5 was generated in three runs this way).
 *
 * Two-sheep worlds (World 5, `sheep: 2`) use a fast two-sheep search and full walk (twoSheepPar,
 * analyseTwoSheep, cross-checked against solve() and analyse() in the levelgen test), require both
 * sheep to matter (see evaluateTwoSheep), and render their shortlist with renderSheepShortlist.
 *
 * Every board is reproducible on its own: the board for (seed, band, attempt)
 * is generated from an RNG seeded by those three numbers only. The candidate
 * list is reproducible for the same seed, spec and src/game/levels/levels.json:
 * boards that duplicate or nearly duplicate a shipped level are dropped, so
 * shipping new levels changes which boards survive.
 *
 * The rules and the par search are the production ones in src/game (slide,
 * runPath, parseLevel, solve). The full state-space walk below (distinct par
 * solutions, dead ends) is analysis only and is cross-checked against solve().
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DIRS, LEVELS, isCleared, parseLevel, slide, solve } from '../src/game';
import { runPath } from '../src/game/rules';
import type { Dir, Level, State } from '../src/game';

// ---------------------------------------------------------------- specs

export interface BandSpec {
  /** Short band name, used in candidate ids. */
  name: string;
  /** Allowed board sizes as [width, height]. */
  sizes: [number, number][];
  /** Inclusive range for the number of rocks. */
  rocks: [number, number];
  /** Inclusive range for the random-walk length that seeds the grass. */
  walk: [number, number];
  /** Inclusive par range to keep. */
  par: [number, number];
  /** Chance per leftover soil cell that greedy fill tries to turn it into grass. */
  fill: number;
  /** Minimum share of open cells (not rock, not sheep) that hold grass. */
  minCoverage: number;
  /** Minimum share of rocks that each change par when removed on their own. */
  minRockShare: number;
  /** Tall grass: inclusive range for the number of `G` cells. Omit in worlds without tall grass. */
  tall?: [number, number];
  /** Chance that the upgrade pass tries a grass cell as tall grass. */
  tallChance?: number;
  /** Inclusive range of par-ceiling moves held back from the grass fill for the tall-grass upgrade pass. */
  tallSlack?: [number, number];
  /**
   * Minimum share of `G` cells that each change par when flattened to `g` on their own. 0 accepts
   * tall strips, where the cells matter only together (flattening all of them must still change par).
   */
  minTallShare?: number;
  /** Mud: inclusive range for the number of `m` cells, placed after the rocks. Omit in worlds without mud. */
  mud?: [number, number];
  /** Minimum share of `m` cells that each change par (or solvability) when turned to soil on their own. */
  minMudShare?: number;
  /**
   * Flowerbeds: inclusive range for the number of `f` cells, placed after the rocks and mud. Omit in worlds
   * without flowerbeds. Turning a flowerbed into soil can only keep or lower par, so a flowerbed matters when
   * par drops without it.
   */
  flowers?: [number, number];
  /** Minimum share of `f` cells that each lower par when turned to soil on their own. */
  minFlowerShare?: number;
  /**
   * Place flowerbeds after the grass fill instead of before the walk: the fill stops this many moves (inclusive
   * range) short of its ceiling, and a flowerbed pass then puts beds on soil cells where each one raises par while
   * the field stays clearable within the fill's full ceiling. Omit to place beds at random before the walk.
   */
  flowerSlack?: [number, number];
  /**
   * With flowerSlack: when the par-raising beds run out before the drawn count, a second pass over the same cells
   * may add beds that keep par (never lower it). The evaluation still requires all beds together to lower par
   * and `minFlowerShare` of them to matter on their own.
   */
  neutralBeds?: boolean;
  /**
   * Per-band RNG seed and band index, overriding the world seed and the band's position. Lets one world
   * spec reproduce boards that came from separate runs (World 3). Omit both to use the defaults.
   */
  seed?: number;
  seedIndex?: number;
  /**
   * Near-duplicate share for this band, overriding the world's. World 4's later bands use just above 0.8, so no
   * board agrees with a shipped level (or an earlier board) on more than 80% of its cells.
   */
  nearDuplicate?: number;
  /**
   * Two-sheep worlds only: cell characters that must matter in this band, overriding the world's `mustMatter`
   * (World 5 checks rocks, then tall grass, mud or flowerbeds as each joins).
   */
  mustMatter?: string[];
  /** Candidates to keep for this band: the best-scored `count` out of `pool` accepted boards. */
  count: number;
  pool: number;
  /** Attempts before giving up on the band. */
  maxAttempts: number;
}

export interface WorldSpec {
  world: string;
  seed: number;
  sheep: 1 | 2;
  /**
   * Cell characters that must matter: flattening all of them must change par or solvability.
   * Tall grass `G` flattens to grass `g`; anything else (rocks) flattens to soil.
   */
  mustMatter: string[];
  /** Reject a board whose cells match an accepted one (under symmetry) at or above this share. */
  nearDuplicate: number;
  /** Weight of log10(distinct par solutions) in the score (default 0.8). */
  routePenalty?: number;
  bands: BandSpec[];
}

export const WORLDS: Record<string, WorldSpec> = {
  w1: {
    world: 'w1',
    seed: 20261202,
    sheep: 1,
    mustMatter: ['#'],
    nearDuplicate: 0.86,
    bands: [
      {
        name: 'E',
        sizes: [
          [5, 5],
          [5, 6],
          [6, 5],
        ],
        rocks: [1, 4],
        walk: [5, 8],
        par: [5, 7],
        fill: 0.9,
        minCoverage: 0.75,
        minRockShare: 0.5,
        count: 16,
        pool: 60,
        maxAttempts: 6000,
      },
      {
        name: 'A',
        sizes: [
          [5, 6],
          [6, 5],
          [6, 6],
        ],
        rocks: [2, 5],
        walk: [7, 11],
        par: [7, 8],
        fill: 0.85,
        minCoverage: 0.75,
        minRockShare: 0.5,
        count: 12,
        pool: 50,
        maxAttempts: 6000,
      },
      {
        name: 'B',
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [3, 7],
        walk: [9, 14],
        par: [9, 11],
        fill: 0.85,
        minCoverage: 0.75,
        minRockShare: 0.5,
        count: 24,
        pool: 90,
        maxAttempts: 8000,
      },
      {
        name: 'C',
        sizes: [
          [6, 7],
          [7, 6],
          [7, 7],
        ],
        rocks: [4, 8],
        walk: [12, 18],
        par: [12, 14],
        fill: 0.8,
        minCoverage: 0.72,
        minRockShare: 0.5,
        count: 20,
        pool: 80,
        maxAttempts: 10000,
      },
    ],
  },
  w2: {
    world: 'w2',
    seed: 20261204,
    sheep: 1,
    mustMatter: ['G'],
    nearDuplicate: 0.86,
    bands: [
      {
        name: 'E',
        sizes: [
          [5, 5],
          [5, 6],
          [6, 5],
        ],
        rocks: [0, 2],
        walk: [3, 5],
        par: [5, 8],
        fill: 0.85,
        minCoverage: 0.65,
        minRockShare: 0.5,
        tall: [2, 6],
        tallChance: 0.7,
        tallSlack: [1, 3],
        minTallShare: 0,
        count: 20,
        pool: 40,
        maxAttempts: 20000,
      },
      {
        name: 'A',
        sizes: [
          [5, 6],
          [6, 5],
          [6, 6],
        ],
        rocks: [1, 4],
        walk: [5, 8],
        par: [8, 11],
        fill: 0.85,
        minCoverage: 0.65,
        minRockShare: 0.5,
        tall: [3, 8],
        tallChance: 0.7,
        tallSlack: [2, 4],
        minTallShare: 0.5,
        count: 18,
        pool: 30,
        maxAttempts: 20000,
      },
      {
        name: 'B',
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [2, 6],
        walk: [7, 11],
        par: [11, 13],
        fill: 0.85,
        minCoverage: 0.62,
        minRockShare: 0.5,
        tall: [3, 9],
        tallChance: 0.7,
        tallSlack: [2, 4],
        minTallShare: 0.5,
        count: 14,
        pool: 20,
        maxAttempts: 12000,
      },
      {
        name: 'C',
        sizes: [
          [6, 7],
          [7, 6],
          [7, 7],
        ],
        rocks: [3, 7],
        walk: [9, 13],
        par: [13, 16],
        fill: 0.8,
        minCoverage: 0.62,
        minRockShare: 0.5,
        tall: [3, 10],
        tallChance: 0.7,
        tallSlack: [2, 5],
        minTallShare: 0.5,
        count: 14,
        pool: 20,
        maxAttempts: 3000,
      },
    ],
  },
  /**
   * World 3 (mud), from three runs on 7-8 Dec 2026: bands S, E, A (seed 20261207, indices 2, 0, 1),
   * T, B (seed 20261208, indices 0, 1) and C (seed 20261209, index 0). Per-band seeds keep every board
   * reproducible by (seed, index, attempt). Run before the World 3 levels shipped; now those boards are
   * dropped as duplicates of shipped levels. Mud bands bound the par-without and single-cell searches
   * (see evaluate).
   */
  w3: {
    world: 'w3',
    seed: 20261207,
    sheep: 1,
    mustMatter: ['m'],
    nearDuplicate: 0.86,
    routePenalty: 1.2,
    bands: [
      {
        name: 'S',
        seed: 20261207,
        seedIndex: 2,
        sizes: [[5, 5]],
        rocks: [0, 2],
        mud: [1, 2],
        walk: [3, 6],
        par: [5, 6],
        fill: 0.9,
        minCoverage: 0.7,
        minRockShare: 0.5,
        minMudShare: 0.5,
        count: 8,
        pool: 30,
        maxAttempts: 20000,
      },
      {
        name: 'E',
        seed: 20261207,
        seedIndex: 0,
        sizes: [
          [5, 5],
          [5, 6],
          [6, 5],
        ],
        rocks: [0, 3],
        mud: [1, 3],
        walk: [4, 7],
        par: [5, 8],
        fill: 0.9,
        minCoverage: 0.7,
        minRockShare: 0.5,
        minMudShare: 0.5,
        count: 16,
        pool: 50,
        maxAttempts: 20000,
      },
      {
        name: 'A',
        seed: 20261207,
        seedIndex: 1,
        sizes: [
          [5, 6],
          [6, 5],
          [6, 6],
        ],
        rocks: [1, 4],
        mud: [1, 3],
        walk: [6, 9],
        par: [8, 9],
        fill: 0.85,
        minCoverage: 0.7,
        minRockShare: 0.5,
        minMudShare: 0.5,
        count: 10,
        pool: 30,
        maxAttempts: 20000,
      },
      {
        name: 'T',
        seed: 20261208,
        seedIndex: 0,
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [1, 4],
        mud: [1, 3],
        walk: [5, 9],
        par: [9, 11],
        fill: 0.85,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        tall: [2, 5],
        tallChance: 0.7,
        tallSlack: [1, 3],
        minTallShare: 0.5,
        count: 12,
        pool: 30,
        maxAttempts: 8000,
      },
      {
        name: 'B',
        seed: 20261208,
        seedIndex: 1,
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [2, 5],
        mud: [2, 4],
        walk: [7, 11],
        par: [11, 14],
        fill: 0.85,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        tall: [3, 7],
        tallChance: 0.7,
        tallSlack: [2, 4],
        minTallShare: 0.5,
        count: 16,
        pool: 32,
        maxAttempts: 8000,
      },
      {
        name: 'C',
        seed: 20261209,
        seedIndex: 0,
        sizes: [
          [6, 7],
          [7, 6],
          [7, 7],
        ],
        rocks: [2, 6],
        mud: [2, 4],
        walk: [9, 14],
        par: [14, 17],
        fill: 0.8,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        tall: [3, 8],
        tallChance: 0.7,
        tallSlack: [2, 5],
        minTallShare: 0.5,
        count: 20,
        pool: 36,
        maxAttempts: 6000,
      },
    ],
  },
  /**
   * World 4 (flowerbeds). Bands E and A (seed 20261218, indices 0, 1; 18 Dec 2026, regeneration 0) hold the
   * w4-02..05 options and run first, in that order, so they reproduce exactly. Bands B, N (seed 20261221, indices
   * 0, 1), U (seed 20261222, index 0) and D (seed 20261223, index 0) come from regeneration 1 (three separate runs):
   * 2-4 flowerbeds per board (`neutralBeds`) and no board over 80% like a shipped level (band `nearDuplicate`).
   * Every band places its flowerbeds after the grass (`flowerSlack`).
   */
  w4: {
    world: 'w4',
    seed: 20261218,
    sheep: 1,
    mustMatter: ['f'],
    nearDuplicate: 0.86,
    routePenalty: 1.5,
    bands: [
      {
        name: 'E',
        seed: 20261218,
        seedIndex: 0,
        sizes: [
          [5, 5],
          [5, 5],
          [5, 6],
          [6, 5],
        ],
        rocks: [0, 3],
        flowers: [1, 3],
        flowerSlack: [1, 2],
        walk: [5, 8],
        par: [6, 8],
        fill: 0.85,
        minCoverage: 0.65,
        minRockShare: 0.5,
        minFlowerShare: 0.5,
        count: 16,
        pool: 50,
        maxAttempts: 20000,
      },
      {
        name: 'A',
        seed: 20261218,
        seedIndex: 1,
        sizes: [
          [5, 6],
          [6, 5],
          [6, 6],
        ],
        rocks: [1, 4],
        flowers: [1, 3],
        flowerSlack: [1, 3],
        walk: [6, 9],
        par: [8, 10],
        fill: 0.85,
        minCoverage: 0.65,
        minRockShare: 0.5,
        minFlowerShare: 0.5,
        count: 10,
        pool: 40,
        maxAttempts: 20000,
      },
      {
        name: 'B',
        seed: 20261221,
        seedIndex: 0,
        sizes: [
          [5, 6],
          [6, 5],
          [6, 6],
        ],
        rocks: [1, 4],
        flowers: [2, 2],
        flowerSlack: [2, 3],
        neutralBeds: true,
        walk: [6, 9],
        par: [9, 10],
        fill: 0.85,
        minCoverage: 0.6,
        minRockShare: 0.5,
        minFlowerShare: 0.5,
        nearDuplicate: 0.800001,
        count: 8,
        pool: 30,
        maxAttempts: 30000,
      },
      {
        name: 'N',
        seed: 20261221,
        seedIndex: 1,
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [1, 4],
        mud: [1, 2],
        flowers: [2, 3],
        flowerSlack: [2, 4],
        neutralBeds: true,
        walk: [6, 10],
        par: [10, 12],
        fill: 0.85,
        minCoverage: 0.58,
        minRockShare: 0.5,
        minMudShare: 0.5,
        minFlowerShare: 0.5,
        nearDuplicate: 0.800001,
        count: 10,
        pool: 36,
        maxAttempts: 30000,
      },
      {
        name: 'U',
        seed: 20261222,
        seedIndex: 0,
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [1, 4],
        mud: [1, 3],
        flowers: [2, 3],
        flowerSlack: [2, 4],
        neutralBeds: true,
        walk: [5, 9],
        par: [11, 14],
        fill: 0.85,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        minFlowerShare: 0.5,
        tall: [2, 5],
        tallChance: 0.7,
        tallSlack: [1, 3],
        minTallShare: 0.5,
        nearDuplicate: 0.800001,
        count: 12,
        pool: 40,
        maxAttempts: 30000,
      },
      {
        name: 'D',
        seed: 20261223,
        seedIndex: 0,
        sizes: [
          [6, 7],
          [7, 6],
          [7, 7],
        ],
        rocks: [2, 6],
        mud: [1, 3],
        flowers: [3, 4],
        flowerSlack: [2, 4],
        neutralBeds: true,
        walk: [4, 7],
        par: [14, 18],
        fill: 0.85,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        minFlowerShare: 0.5,
        tall: [3, 8],
        tallChance: 0.7,
        tallSlack: [2, 3],
        minTallShare: 0.5,
        nearDuplicate: 0.800001,
        count: 16,
        pool: 44,
        maxAttempts: 40000,
      },
    ],
  },
  /**
   * World 5 (two sheep), from three runs on 19 Dec 2026 (`--bands=`): early E, A (seed 20261219, indices 0, 1),
   * mid T, M (seed 20261224, indices 0, 1) and late F, L (seed 20261225, indices 0, 1). Each band names the
   * cells that must matter (rocks, then tall grass, mud, flowerbeds); every band also requires both sheep to
   * matter (see evaluateTwoSheep). A full run reproduces the early bands exactly; later bands can differ from
   * their own run because earlier bands' boards join the near-duplicate reference.
   */
  w5: {
    world: 'w5',
    seed: 20261219,
    sheep: 2,
    mustMatter: ['#'],
    nearDuplicate: 0.800001,
    routePenalty: 1.5,
    bands: [
      {
        name: 'E',
        seed: 20261219,
        seedIndex: 0,
        sizes: [
          [5, 5],
          [5, 5],
          [5, 6],
          [6, 5],
        ],
        rocks: [1, 4],
        walk: [5, 8],
        par: [7, 9],
        fill: 0.9,
        minCoverage: 0.7,
        minRockShare: 0.5,
        mustMatter: ['#'],
        count: 20,
        pool: 90,
        maxAttempts: 20000,
      },
      {
        name: 'A',
        seed: 20261219,
        seedIndex: 1,
        sizes: [
          [5, 6],
          [6, 5],
          [6, 6],
        ],
        rocks: [2, 5],
        walk: [6, 10],
        par: [9, 11],
        fill: 0.85,
        minCoverage: 0.68,
        minRockShare: 0.5,
        mustMatter: ['#'],
        count: 14,
        pool: 60,
        maxAttempts: 20000,
      },
      {
        name: 'T',
        seed: 20261224,
        seedIndex: 0,
        sizes: [
          [6, 6],
          [5, 6],
          [6, 5],
        ],
        rocks: [0, 3],
        walk: [6, 10],
        par: [10, 12],
        fill: 0.85,
        minCoverage: 0.62,
        minRockShare: 0.5,
        tall: [2, 5],
        tallChance: 0.7,
        tallSlack: [1, 3],
        minTallShare: 0.5,
        mustMatter: ['G'],
        count: 12,
        pool: 36,
        maxAttempts: 20000,
      },
      {
        name: 'M',
        seed: 20261224,
        seedIndex: 1,
        sizes: [
          [6, 6],
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [0, 3],
        mud: [2, 4],
        walk: [6, 10],
        par: [11, 13],
        fill: 0.85,
        minCoverage: 0.58,
        minRockShare: 0.5,
        minMudShare: 0.5,
        mustMatter: ['m'],
        count: 12,
        pool: 36,
        maxAttempts: 20000,
      },
      {
        name: 'F',
        seed: 20261225,
        seedIndex: 0,
        sizes: [
          [6, 6],
          [6, 7],
          [7, 6],
        ],
        rocks: [1, 4],
        mud: [0, 2],
        flowers: [1, 3],
        flowerSlack: [1, 3],
        neutralBeds: true,
        walk: [6, 10],
        par: [13, 15],
        fill: 0.85,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        minFlowerShare: 0.5,
        tall: [1, 4],
        tallChance: 0.7,
        tallSlack: [1, 3],
        minTallShare: 0.5,
        mustMatter: ['f'],
        count: 14,
        pool: 50,
        maxAttempts: 20000,
      },
      {
        name: 'L',
        seed: 20261225,
        seedIndex: 1,
        sizes: [
          [6, 7],
          [7, 6],
        ],
        rocks: [2, 5],
        mud: [1, 2],
        flowers: [2, 3],
        flowerSlack: [2, 4],
        neutralBeds: true,
        walk: [6, 10],
        par: [15, 17],
        fill: 0.85,
        minCoverage: 0.55,
        minRockShare: 0.5,
        minMudShare: 0.5,
        minFlowerShare: 0.5,
        tall: [2, 5],
        tallChance: 0.7,
        tallSlack: [2, 3],
        minTallShare: 0.5,
        mustMatter: ['f'],
        count: 16,
        pool: 60,
        maxAttempts: 20000,
      },
    ],
  },
};

// ---------------------------------------------------------------- rng

/** mulberry32, the same generator as tools/gen.js. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function attemptSeed(seed: number, band: number, attempt: number): number {
  return (seed ^ Math.imul(band + 1, 0x9e3779b1) ^ Math.imul(attempt + 1, 0x85ebca6b)) >>> 0;
}

const pick = <T>(R: () => number, xs: readonly T[]): T => xs[Math.floor(R() * xs.length)];
const between = (R: () => number, [lo, hi]: [number, number]): number => lo + Math.floor(R() * (hi - lo + 1));

// ---------------------------------------------------------------- boards

export type Board = string[];

function toLevel(id: string, rows: Board, par = 1): Level {
  return { id, rows, par };
}

const HALF = 25;
const popcount = (x: number): number => {
  let n = 0;
  for (let v = x >>> 0; v; v &= v - 1) n++;
  return n;
};

/**
 * Can the field be cleared within `depth` moves? The same answer as
 * `solve(level, { maxDepth: depth }) !== null`, but much faster: runs come from the production
 * runPath (precomputed per cell and direction), grass is held in bitmasks, and a branch is cut
 * when the grass left needs more cells than the remaining moves can cross. One sheep and at most
 * 50 cells only; anything else falls back to solve(). Used only inside the generator's fill
 * loops; every par the generator reports comes from solve() and the full analysis.
 */
export function fitsWithin(rows: Board, depth: number): boolean {
  const level = toLevel('tmp', rows);
  const start = parseLevel(level);
  const n = start.width * start.height;
  // Two sheep (World 5): the same bounded search over both sheep, in twoSheepPar below.
  if (start.sheep.length === 2 && n <= 2 * HALF) return twoSheepPar(rows, depth) !== null;
  if (start.sheep.length !== 1 || n > 2 * HALF) return solve(level, { maxDepth: depth }) !== null;
  // Per cell and direction: [end, mask lo, mask hi], end -1 when blocked or trampling.
  const runs = new Int32Array(n * 12);
  let longest = 1;
  for (let p = 0; p < n; p++) {
    DIRS.forEach((dir, d) => {
      const { path, trample } = runPath({ ...start, sheep: [p] }, 0, dir);
      const o = p * 12 + d * 3;
      runs[o] = path.length && !trample ? path[path.length - 1] : -1;
      for (const c of path) {
        if (c < HALF) runs[o + 1] |= 1 << c;
        else runs[o + 2] |= 1 << (c - HALF);
      }
      longest = Math.max(longest, path.length);
    });
  }
  // a = cells with grass left, b = cells still tall.
  let a0 = 0;
  let a1 = 0;
  let b0 = 0;
  let b1 = 0;
  start.grass.forEach((g, c) => {
    const bit = 1 << (c < HALF ? c : c - HALF);
    if (g >= 1) {
      if (c < HALF) a0 |= bit;
      else a1 |= bit;
    }
    if (g >= 2) {
      if (c < HALF) b0 |= bit;
      else b1 |= bit;
    }
  });
  if (!a0 && !a1) return true;
  type Node = [number, number, number, number, number];
  const seen = new Set<string>();
  let frontier: Node[] = [[start.sheep[0], a0, a1, b0, b1]];
  for (let d = 1; d <= depth && frontier.length; d++) {
    const budget = longest * (depth - d);
    const next: Node[] = [];
    for (const [pos, x0, x1, y0, y1] of frontier) {
      for (let k = 0; k < 4; k++) {
        const o = pos * 12 + k * 3;
        const end = runs[o];
        if (end < 0) continue;
        const m0 = runs[o + 1];
        const m1 = runs[o + 2];
        const n0 = (x0 & ~m0) | (y0 & m0);
        const n1 = (x1 & ~m1) | (y1 & m1);
        if (!n0 && !n1) return true;
        const t0 = y0 & ~m0;
        const t1 = y1 & ~m1;
        if (popcount(n0) + popcount(n1) + popcount(t0) + popcount(t1) > budget) continue;
        const key = `${end},${n0},${n1},${t0},${t1}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push([end, n0, n1, t0, t1]);
      }
    }
    frontier = next;
  }
  return false;
}

// ---------------------------------------------------------------- two sheep (World 5)

/**
 * Two-sheep move table for one terrain: for sheep at p and the other sheep at q, per direction, where the run
 * ends and which cells it crosses. Built with the production runPath, so it carries the exact rules; only the
 * grass bookkeeping (bitmasks) is done here. Terrain and start positions do not change while a board's grass is
 * filled, so the last table is cached.
 */
interface TwoSheepTable {
  n: number;
  start: [number, number];
  /** Per (p, q, dir): [end or -1 when blocked, mask lo, mask hi, flags]. flags: 1 trample, 2 stopped by the other sheep. */
  runs: Int32Array;
  longest: number;
}

let twoTableKey = '';
let twoTable: TwoSheepTable | null = null;

function twoSheepTable(rows: Board): TwoSheepTable {
  const key = rows.map((r) => r.replace(/[gG]/g, '.')).join('/');
  if (twoTable && key === twoTableKey) return twoTable;
  const level = toLevel('tmp', rows);
  const start = parseLevel(level);
  const n = start.width * start.height;
  const runs = new Int32Array(n * n * 16).fill(-1);
  let longest = 1;
  for (let p = 0; p < n; p++) {
    if (start.cells[p] === '#') continue;
    const alone = DIRS.map((dir) => runPath({ ...start, sheep: [p] }, 0, dir).path.length);
    for (let q = 0; q < n; q++) {
      if (q === p || start.cells[q] === '#') continue;
      DIRS.forEach((dir, d) => {
        const { path, trample } = runPath({ ...start, sheep: [p, q] }, 0, dir);
        const o = ((p * n + q) * 4 + d) * 4;
        if (!path.length) return;
        runs[o] = path[path.length - 1];
        runs[o + 1] = 0;
        runs[o + 2] = 0;
        for (const c of path) {
          if (c < HALF) runs[o + 1] |= 1 << c;
          else runs[o + 2] |= 1 << (c - HALF);
        }
        runs[o + 3] = (trample ? 1 : 0) | (path.length < alone[d] ? 2 : 0);
        longest = Math.max(longest, path.length);
      });
    }
  }
  twoTable = { n, start: [start.sheep[0], start.sheep[1]], runs, longest };
  twoTableKey = key;
  return twoTable;
}

/** Grass of a board as [cells with grass left lo, hi, cells still tall lo, hi]. */
function grassMasks(rows: Board): [number, number, number, number] {
  const m: [number, number, number, number] = [0, 0, 0, 0];
  rows.join('').split('').forEach((ch, c) => {
    const [i, bit] = c < HALF ? [0, 1 << c] : [1, 1 << (c - HALF)];
    if (ch === 'g' || ch === 'G') m[i] |= bit;
    if (ch === 'G') m[i + 2] |= bit;
  });
  return m;
}

/**
 * Open-addressing set of two-sheep states, five int32 words each: grass lo, grass hi, tall lo, tall hi, and
 * sheep 0 | sheep 1 << 6 | failed << 12. Ids are given in insertion order.
 */
class StateSet {
  words = new Int32Array(5 * 4096);
  slots = new Int32Array(8192).fill(-1);
  size = 0;
  /** True when the last add() inserted a new state. */
  added = false;

  private hash(a: number, b: number, c: number, d: number, e: number): number {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ b ^ (h >>> 15), 0xc2b2ae35);
    h = Math.imul(h ^ c ^ (h >>> 13), 0x27d4eb2f);
    h = Math.imul(h ^ d ^ (h >>> 16), 0x165667b1);
    h = Math.imul(h ^ e ^ (h >>> 15), 0x85ebca6b);
    return (h ^ (h >>> 16)) >>> 0;
  }

  add(a: number, b: number, c: number, d: number, e: number): number {
    if (this.size * 2 >= this.slots.length) this.grow();
    const mask = this.slots.length - 1;
    const W = this.words;
    for (let i = this.hash(a, b, c, d, e) & mask; ; i = (i + 1) & mask) {
      const id = this.slots[i];
      if (id < 0) {
        const id2 = this.size++;
        if (5 * this.size > W.length) {
          const bigger = new Int32Array(W.length * 2);
          bigger.set(W);
          this.words = bigger;
        }
        const o = 5 * id2;
        this.words[o] = a;
        this.words[o + 1] = b;
        this.words[o + 2] = c;
        this.words[o + 3] = d;
        this.words[o + 4] = e;
        this.slots[i] = id2;
        this.added = true;
        return id2;
      }
      const o = 5 * id;
      if (W[o] === a && W[o + 1] === b && W[o + 2] === c && W[o + 3] === d && W[o + 4] === e) {
        this.added = false;
        return id;
      }
    }
  }

  private grow(): void {
    const slots = new Int32Array(this.slots.length * 2).fill(-1);
    const mask = slots.length - 1;
    const W = this.words;
    for (let id = 0; id < this.size; id++) {
      const o = 5 * id;
      let i = this.hash(W[o], W[o + 1], W[o + 2], W[o + 3], W[o + 4]) & mask;
      while (slots[i] >= 0) i = (i + 1) & mask;
      slots[i] = id;
    }
    this.slots = slots;
  }
}

const POS_MASK = 63;

/**
 * Two-sheep par within `depth` moves, or null: the same answer as solve(level, { maxDepth: depth })?.par, much
 * faster (bitmask grass, the move table above, and a cut when the grass left needs more cells than the
 * remaining moves can cross). Boards of at most 50 cells.
 */
export function twoSheepPar(rows: Board, depth: number): number | null {
  const T = twoSheepTable(rows);
  const [g0, g1, t0, t1] = grassMasks(rows);
  if (!g0 && !g1) return 0;
  const { n, runs, longest } = T;
  const set = new StateSet();
  set.add(g0, g1, t0, t1, T.start[0] | (T.start[1] << 6));
  let frontier = [0];
  for (let d = 1; d <= depth && frontier.length; d++) {
    const budget = longest * (depth - d);
    const next: number[] = [];
    for (const id of frontier) {
      const o = 5 * id;
      const W = set.words;
      const x0 = W[o];
      const x1 = W[o + 1];
      const y0 = W[o + 2];
      const y1 = W[o + 3];
      const pos = W[o + 4];
      const ps = [pos & POS_MASK, (pos >>> 6) & POS_MASK];
      for (let i = 0; i < 2; i++) {
        const p = ps[i];
        const q = ps[1 - i];
        for (let k = 0; k < 4; k++) {
          const r = ((p * n + q) * 4 + k) * 4;
          const end = runs[r];
          if (end < 0 || runs[r + 3] & 1) continue;
          const m0 = runs[r + 1];
          const m1 = runs[r + 2];
          const n0 = (x0 & ~m0) | (y0 & m0);
          const n1 = (x1 & ~m1) | (y1 & m1);
          if (!n0 && !n1) return d;
          const u0 = y0 & ~m0;
          const u1 = y1 & ~m1;
          if (popcount(n0) + popcount(n1) + popcount(u0) + popcount(u1) > budget) continue;
          const np = i === 0 ? end | (q << 6) : q | (end << 6);
          const child = set.add(n0, n1, u0, u1, np);
          if (set.added) next.push(child);
        }
      }
    }
    frontier = next;
  }
  return null;
}

/** Analysis of a two-sheep board, plus how the par solutions use the sheep. */
export interface TwoSheepAnalysis extends Analysis {
  /** Over all par solutions, the fewest moves made by sheep 0 and by sheep 1 (scan order). */
  minSheepMoves: [number, number];
  /** Over all par solutions, the fewest moves whose run ends against the other sheep. */
  minStops: number;
  /** One par solution read off the walked graph (sheep in scan order). */
  solution: { sheep: number; dir: Dir }[];
}

/**
 * The same walk as analyse() (same states, par, routes, dead ends and traps), for two sheep, using the move
 * table and typed arrays so millions of states fit in memory. Cross-checked against analyse() in the levelgen
 * test. Also walks the par routes for the fewest moves per sheep and the fewest stopper moves.
 */
export function analyseTwoSheep(level: Level, stateCap: number): TwoSheepAnalysis {
  const T = twoSheepTable(level.rows);
  const { n, runs } = T;
  const [g0, g1, t0, t1] = grassMasks(level.rows);
  const set = new StateSet();
  set.add(g0, g1, t0, t1, T.start[0] | (T.start[1] << 6));
  let cap = 1 << 16;
  let depth = new Int32Array(cap);
  let paths = new Float64Array(cap);
  let flags = new Uint8Array(cap); // 1 cleared, 2 failed
  let eStart = new Int32Array(cap);
  let eLen = new Uint8Array(cap);
  let edges = new Int32Array(1 << 18); // child | sheep << 29 | stopped-by-sheep << 30
  let edgeCount = 0;
  paths[0] = 1;
  const ensure = (size: number): void => {
    if (size <= cap) return;
    const grow = <A extends Int32Array | Float64Array | Uint8Array>(a: A, make: (k: number) => A): A => {
      const b = make(cap * 2);
      b.set(a);
      return b;
    };
    depth = grow(depth, (k) => new Int32Array(k));
    paths = grow(paths, (k) => new Float64Array(k));
    flags = grow(flags, (k) => new Uint8Array(k));
    eStart = grow(eStart, (k) => new Int32Array(k));
    eLen = grow(eLen, (k) => new Uint8Array(k));
    cap *= 2;
  };
  let frontier: number[] = [0];
  let capped = false;
  while (frontier.length && !capped) {
    const next: number[] = [];
    for (const id of frontier) {
      const W = set.words;
      const o = 5 * id;
      const x0 = W[o];
      const x1 = W[o + 1];
      const y0 = W[o + 2];
      const y1 = W[o + 3];
      const pos = W[o + 4];
      const ps = [pos & POS_MASK, (pos >>> 6) & POS_MASK];
      eStart[id] = edgeCount;
      for (let i = 0; i < 2; i++) {
        const p = ps[i];
        const q = ps[1 - i];
        for (let k = 0; k < 4; k++) {
          const r = ((p * n + q) * 4 + k) * 4;
          const end = runs[r];
          if (end < 0) continue;
          const m0 = runs[r + 1];
          const m1 = runs[r + 2];
          const trample = runs[r + 3] & 1;
          const n0 = (x0 & ~m0) | (y0 & m0);
          const n1 = (x1 & ~m1) | (y1 & m1);
          const np = (i === 0 ? end | (q << 6) : q | (end << 6)) | (trample << 12);
          const child = set.add(n0, n1, y0 & ~m0, y1 & ~m1, np);
          if (set.added) {
            ensure(set.size);
            depth[child] = depth[id] + 1;
            paths[child] = 0;
            flags[child] = trample ? 2 : !n0 && !n1 ? 1 : 0;
            if (!flags[child]) next.push(child);
            if (set.size > stateCap) capped = true;
          }
          if (edgeCount >= edges.length) {
            const bigger = new Int32Array(edges.length * 2);
            bigger.set(edges);
            edges = bigger;
          }
          edges[edgeCount++] = child | (i << 29) | ((runs[r + 3] & 2 ? 1 : 0) << 30);
          eLen[id]++;
          if (depth[child] === depth[id] + 1) paths[child] = Math.min(PATH_COUNT_CAP, paths[child] + paths[id]);
        }
      }
    }
    frontier = next;
  }
  const total = set.size;
  const CHILD = (1 << 29) - 1;
  const blank = (): TwoSheepAnalysis => ({
    par: null,
    parSolutions: 0,
    parSolutionsCapped: false,
    states: total,
    deadStates: 0,
    deadRatio: 0,
    optimalMoves: 0,
    trapMoves: 0,
    trapRate: 0,
    capped: true,
    minSheepMoves: [0, 0],
    minStops: 0,
    solution: [],
  });
  if (capped) return blank();

  // Distance to a cleared state, by BFS over reversed edges (incoming lists in CSR form).
  const inStart = new Int32Array(total + 1);
  for (let e = 0; e < edgeCount; e++) inStart[(edges[e] & CHILD) + 1]++;
  for (let i = 0; i < total; i++) inStart[i + 1] += inStart[i];
  const incoming = new Int32Array(edgeCount);
  const fill = inStart.slice(0, total);
  for (let id = 0; id < total; id++) {
    for (let e = eStart[id], end = e + eLen[id]; e < end; e++) incoming[fill[edges[e] & CHILD]++] = id;
  }
  const INF = 0x7fffffff;
  const toGoal = new Int32Array(total).fill(INF);
  let queue: number[] = [];
  for (let i = 0; i < total; i++) {
    if (flags[i] !== 1) continue;
    toGoal[i] = 0;
    queue.push(i);
  }
  while (queue.length) {
    const nq: number[] = [];
    for (const c of queue) {
      for (let e = inStart[c]; e < inStart[c + 1]; e++) {
        const p = incoming[e];
        if (toGoal[p] !== INF) continue;
        toGoal[p] = toGoal[c] + 1;
        nq.push(p);
      }
    }
    queue = nq;
  }

  let par: number | null = null;
  for (let i = 0; i < total; i++) if (flags[i] === 1 && (par === null || depth[i] < par)) par = depth[i];
  let parSolutions = 0;
  for (let i = 0; i < total; i++) if (flags[i] === 1 && depth[i] === par) parSolutions += paths[i];
  let deadStates = 0;
  for (let i = 0; i < total; i++) if (toGoal[i] === INF || flags[i] === 2) deadStates++;

  let optimalMoves = 0;
  let trapMoves = 0;
  const minMoves: [number, number] = [INF, INF];
  let minStops = INF;
  const solution: { sheep: number; dir: Dir }[] = [];
  if (par !== null) {
    // Par routes: states with depth + toGoal = par, joined by edges one deeper. Ids follow BFS order, so a
    // forward pass in id order sees every par-route parent before its child.
    const best = [new Uint8Array(total).fill(255), new Uint8Array(total).fill(255), new Uint8Array(total).fill(255)];
    best[0][0] = 0;
    best[1][0] = 0;
    best[2][0] = 0;
    for (let i = 0; i < total; i++) {
      if (flags[i] === 1 || toGoal[i] === INF || depth[i] + toGoal[i] !== par) continue;
      for (let e = eStart[i], end = e + eLen[i]; e < end; e++) {
        const c = edges[e] & CHILD;
        optimalMoves++;
        if (toGoal[c] === INF) trapMoves++;
        if (depth[c] !== depth[i] + 1 || toGoal[c] === INF || depth[c] + toGoal[c] !== par) continue;
        const s = (edges[e] >>> 29) & 1;
        const stop = (edges[e] >>> 30) & 1;
        best[0][c] = Math.min(best[0][c], best[0][i] + (s === 0 ? 1 : 0));
        best[1][c] = Math.min(best[1][c], best[1][i] + (s === 1 ? 1 : 0));
        best[2][c] = Math.min(best[2][c], best[2][i] + stop);
      }
    }
    for (let i = 0; i < total; i++) {
      if (flags[i] !== 1 || depth[i] !== par) continue;
      minMoves[0] = Math.min(minMoves[0], best[0][i]);
      minMoves[1] = Math.min(minMoves[1], best[1][i]);
      minStops = Math.min(minStops, best[2][i]);
    }
    // One par solution: from the start, always take the first edge that gets one move closer to clearing.
    for (let i = 0; flags[i] !== 1; ) {
      let moved = false;
      let k = 0;
      const W = set.words;
      const ps = [W[5 * i + 4] & POS_MASK, (W[5 * i + 4] >>> 6) & POS_MASK];
      for (let s = 0; s < 2 && !moved; s++) {
        for (let d = 0; d < 4 && !moved; d++) {
          if (runs[((ps[s] * n + ps[1 - s]) * 4 + d) * 4] < 0) continue;
          const c = edges[eStart[i] + k++] & CHILD;
          if (toGoal[c] === toGoal[i] - 1) {
            solution.push({ sheep: s, dir: DIRS[d] });
            i = c;
            moved = true;
          }
        }
      }
      if (!moved) throw new Error('par route lost while reading a solution');
    }
  }
  return {
    par,
    parSolutions: Math.min(parSolutions, PATH_COUNT_CAP),
    parSolutionsCapped: parSolutions >= PATH_COUNT_CAP,
    states: total,
    deadStates,
    deadRatio: deadStates / total,
    optimalMoves,
    trapMoves,
    trapRate: optimalMoves ? trapMoves / optimalMoves : 0,
    capped: false,
    minSheepMoves: minMoves,
    minStops,
    solution,
  };
}

/**
 * Build a board: rocks and sheep at random, grass along a random walk, then greedy fill.
 * With band.tall set, the grass fill stops `tallSlack` moves short of the par ceiling, and an
 * upgrade pass then turns grass into tall grass while the full ceiling holds.
 * Bands without `tall` draw exactly the same random numbers as before tall grass existed.
 */
export function generateBoard(world: WorldSpec, band: BandSpec, R: () => number): Board | null {
  const [w, h] = pick(R, band.sizes);
  const n = w * h;
  const cells: string[] = Array<string>(n).fill('.');
  const free = (): number => {
    for (;;) {
      const p = Math.floor(R() * n);
      if (cells[p] === '.') return p;
    }
  };
  const rocks = between(R, band.rocks);
  for (let i = 0; i < rocks; i++) cells[free()] = '#';
  // Mud draws random numbers only in bands that set it, so worlds without mud generate exactly as before.
  if (band.mud) {
    const mud = between(R, band.mud);
    for (let i = 0; i < mud; i++) cells[free()] = 'm';
  }
  // Flowerbeds likewise draw random numbers only in bands that set them.
  if (band.flowers && !band.flowerSlack) {
    const flowers = between(R, band.flowers);
    for (let i = 0; i < flowers; i++) cells[free()] = 'f';
  }
  const sheep: number[] = [];
  // Each sheep's cell is taken at once, so two sheep never share a cell. One sheep draws exactly as before.
  for (let i = 0; i < world.sheep; i++) {
    const p = free();
    sheep.push(p);
    cells[p] = 'S';
  }

  // Random walk over an empty-grass board using the production runPath.
  const terrain = cells.map((c) => (c === '#' || c === 'm' || c === 'f' ? c : '.')) as State['cells'];
  let walker: State = {
    width: w,
    height: h,
    cells: terrain,
    grass: Array<number>(n).fill(0),
    sheep: sheep.slice(),
    moves: 0,
    failed: false,
    trampled: -1,
  };
  const passed = new Set<number>();
  const steps = between(R, band.walk);
  for (let m = 0; m < steps; m++) {
    for (let t = 0; t < 20; t++) {
      const i = Math.floor(R() * walker.sheep.length);
      const dir = pick(R, DIRS);
      const { path, trample } = runPath(walker, i, dir);
      if (!path.length || trample) continue;
      for (const p of path) passed.add(p);
      const next = walker.sheep.slice();
      next[i] = path[path.length - 1];
      walker = { ...walker, sheep: next };
      break;
    }
  }
  for (const p of passed) if (cells[p] === '.') cells[p] = 'g';
  if (!cells.includes('g')) return null;
  const tall = band.tall;
  const tallChance = band.tallChance ?? 0;
  let tallCount = 0;

  const rowsOf = (): Board => Array.from({ length: h }, (_, y) => cells.slice(y * w, y * w + w).join(''));
  const fits = (depth: number): boolean => fitsWithin(rowsOf(), depth);
  // Fill towards a par drawn from the band, so pars spread across the range instead of piling at the ceiling.
  const ceiling = between(R, band.par);
  // With tall grass, the grass fill stops short of the ceiling; the upgrade pass spends the held-back moves.
  const fillCeiling = tall ? Math.max(1, ceiling - between(R, band.tallSlack ?? [0, 0])) : ceiling;
  // Flowerbeds after the fill: the grass fill and the tall-grass pass both stop `flowerSlack` moves short, and a
  // last flowerbed pass spends those moves, so every bed is judged on the finished grass.
  const flowersAfter = band.flowers && band.flowerSlack ? band.flowers : null;
  const flowerSlack = flowersAfter ? between(R, band.flowerSlack ?? [0, 0]) : 0;
  const grassCeiling = Math.max(1, fillCeiling - flowerSlack);
  const tallCeiling = flowersAfter ? Math.max(1, ceiling - flowerSlack) : ceiling;
  if (!fits(grassCeiling)) return null;

  // Greedy fill: more grass wherever the field stays clearable within the par ceiling.
  const order = [...Array(n).keys()].map((p) => [p, R()] as const).sort((a, b) => a[1] - b[1]);
  for (const [p, roll] of order) {
    if (cells[p] !== '.' || roll > band.fill) continue;
    cells[p] = 'g';
    if (!fits(grassCeiling)) cells[p] = '.';
  }
  if (tall) {
    // Upgrade pass: grass to tall grass, in a fresh random order, within the full ceiling.
    const grassOrder = [...Array(n).keys()].map((p) => [p, R()] as const).sort((a, b) => a[1] - b[1]);
    for (const [p] of grassOrder) {
      if (cells[p] !== 'g' || tallCount >= tall[1] || R() >= tallChance) continue;
      cells[p] = 'G';
      if (fits(tallCeiling)) tallCount++;
      else cells[p] = 'g';
    }
    if (tallCount < tall[0]) return null;
  }
  if (flowersAfter) {
    // Flowerbed pass: soil cells first, then grass cells, in a random order. Keep a bed only when it raises par
    // and the field still clears within the full ceiling (a bed on grass also removes that grass).
    const want = between(R, flowersAfter);
    let par = 1;
    while (!fits(par)) par++;
    let placed = 0;
    const bedOrder = [...Array(n).keys()]
      .map((p) => [p, R() + (cells[p] === '.' ? 0 : 1)] as const)
      .sort((a, b) => a[1] - b[1]);
    for (const [p] of bedOrder) {
      if (placed >= want) break;
      const was = cells[p];
      if (was !== '.' && was !== 'g') continue;
      cells[p] = 'f';
      if (fits(par) || !fits(ceiling)) {
        cells[p] = was;
        continue;
      }
      placed++;
      while (!fits(par)) par++;
    }
    if (band.neutralBeds) {
      for (const [p] of bedOrder) {
        if (placed >= want) break;
        const was = cells[p];
        if (was !== '.' && was !== 'g') continue;
        cells[p] = 'f';
        if (fits(par - 1) || !fits(ceiling)) {
          cells[p] = was;
          continue;
        }
        placed++;
        while (!fits(par)) par++;
      }
    }
    if (placed < flowersAfter[0]) return null;
  }
  return rowsOf();
}

// ---------------------------------------------------------------- symmetry

function transforms(rows: Board): Board[] {
  const h = rows.length;
  const w = rows[0].length;
  const at = (x: number, y: number) => rows[y][x];
  const make = (W: number, H: number, f: (x: number, y: number) => string): Board =>
    Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => f(x, y)).join(''));
  return [
    rows,
    make(w, h, (x, y) => at(w - 1 - x, y)),
    make(w, h, (x, y) => at(x, h - 1 - y)),
    make(w, h, (x, y) => at(w - 1 - x, h - 1 - y)),
    make(h, w, (x, y) => at(y, x)),
    make(h, w, (x, y) => at(y, h - 1 - x)),
    make(h, w, (x, y) => at(w - 1 - y, x)),
    make(h, w, (x, y) => at(w - 1 - y, h - 1 - x)),
  ];
}

const canonical = (rows: Board): string =>
  transforms(rows)
    .map((r) => r.join('/'))
    .sort()[0];

/** Best cell-for-cell agreement between two boards over all symmetries (0 when sizes never match). */
function similarity(a: Board, b: Board): number {
  let best = 0;
  for (const t of transforms(b)) {
    if (t.length !== a.length || t[0].length !== a[0].length) continue;
    let same = 0;
    for (let y = 0; y < a.length; y++) for (let x = 0; x < a[0].length; x++) if (a[y][x] === t[y][x]) same++;
    best = Math.max(best, same / (a.length * a[0].length));
  }
  return best;
}

// ---------------------------------------------------------------- analysis

export interface Analysis {
  par: number | null;
  /** Distinct move sequences of length par that clear the field. */
  parSolutions: number;
  /** True when parSolutions hit PATH_COUNT_CAP and is a lower bound. */
  parSolutionsCapped: boolean;
  /** Reachable states, including the start. */
  states: number;
  /** Reachable states from which the field can no longer be cleared (flowerbed failures included). */
  deadStates: number;
  deadRatio: number;
  /** Moves available from states on some par path. */
  optimalMoves: number;
  /** Of those, moves that lead into a dead state. */
  trapMoves: number;
  trapRate: number;
  /** True when the walk stopped at the state cap; nothing else in the result is trustworthy then. */
  capped: boolean;
}

const PATH_COUNT_CAP = 1e9;
const keyOf = (s: State): string => s.sheep.join(',') + '|' + s.grass.join('');

/** Walks the whole reachable state graph with the production slide(). */
export function analyse(level: Level, stateCap: number): Analysis {
  const start = parseLevel(level);
  const ids = new Map<string, number>([[keyOf(start), 0]]);
  const depth: number[] = [0];
  const paths: number[] = [1];
  const cleared: boolean[] = [isCleared(start)];
  const failed: boolean[] = [false];
  const out: number[][] = [[]];
  let frontier: { id: number; s: State }[] = [{ id: 0, s: start }];
  let capped = false;

  while (frontier.length && !capped) {
    const next: { id: number; s: State }[] = [];
    for (const { id, s } of frontier) {
      for (let i = 0; i < s.sheep.length; i++) {
        for (const dir of DIRS) {
          const r = slide(s, i, dir);
          if (!r.moved) continue;
          const k = keyOf(r.state) + (r.failed ? '|F' : '');
          let child = ids.get(k);
          if (child === undefined) {
            child = depth.length;
            ids.set(k, child);
            depth.push(depth[id] + 1);
            paths.push(0);
            cleared.push(isCleared(r.state));
            failed.push(r.failed);
            out.push([]);
            if (!r.failed && !cleared[child]) next.push({ id: child, s: r.state });
            if (depth.length > stateCap) capped = true;
          }
          out[id].push(child);
          if (depth[child] === depth[id] + 1) paths[child] = Math.min(PATH_COUNT_CAP, paths[child] + paths[id]);
        }
      }
    }
    frontier = next;
  }

  const n = depth.length;
  // Distance to a cleared state, by BFS over reversed edges.
  const incoming: number[][] = Array.from({ length: n }, () => []);
  out.forEach((cs, from) => cs.forEach((c) => incoming[c].push(from)));
  const toGoal: number[] = Array<number>(n).fill(Infinity);
  let queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!cleared[i]) continue;
    toGoal[i] = 0;
    queue.push(i);
  }
  while (queue.length) {
    const nq: number[] = [];
    for (const c of queue) {
      for (const p of incoming[c]) {
        if (toGoal[p] !== Infinity) continue;
        toGoal[p] = toGoal[c] + 1;
        nq.push(p);
      }
    }
    queue = nq;
  }

  let par: number | null = null;
  for (let i = 0; i < n; i++) if (cleared[i] && (par === null || depth[i] < par)) par = depth[i];
  let parSolutions = 0;
  for (let i = 0; i < n; i++) if (cleared[i] && depth[i] === par) parSolutions += paths[i];
  const deadStates = toGoal.filter((d, i) => d === Infinity || failed[i]).length;

  let optimalMoves = 0;
  let trapMoves = 0;
  if (par !== null) {
    for (let i = 0; i < n; i++) {
      if (cleared[i] || depth[i] + toGoal[i] !== par) continue;
      for (const c of out[i]) {
        optimalMoves++;
        if (toGoal[c] === Infinity) trapMoves++;
      }
    }
  }
  return {
    par,
    parSolutions: Math.min(parSolutions, PATH_COUNT_CAP),
    parSolutionsCapped: parSolutions >= PATH_COUNT_CAP,
    states: n,
    deadStates,
    deadRatio: deadStates / n,
    optimalMoves,
    trapMoves,
    trapRate: optimalMoves ? trapMoves / optimalMoves : 0,
    capped,
  };
}

// ---------------------------------------------------------------- candidates

export interface Candidate {
  id: string;
  band: string;
  seed: number;
  bandIndex: number;
  attempt: number;
  width: number;
  height: number;
  rows: Board;
  par: number;
  /** One par solution from the production solver; sheep in scan (prototype) order. */
  solution: string[];
  parSolutions: number;
  parSolutionsCapped: boolean;
  states: number;
  deadStates: number;
  deadRatio: number;
  trapRate: number;
  coverage: number;
  grassCells: number;
  rocks: number;
  /** Par with every mustMatter cell turned into soil (null = unsolvable). */
  parWithout: number | null;
  /** How many single rocks change par when removed on their own. */
  rocksThatMatter: number;
  /** Tall grass cells, and how many change par when flattened to grass on their own. */
  tallCells: number;
  tallThatMatter: number;
  /** Mud cells, and how many change par (or solvability) when turned to soil on their own. Mud bands only. */
  mudCells?: number;
  mudThatMatter?: number;
  /** Flowerbed cells, and how many lower par when turned to soil on their own. Flowerbed bands only. */
  flowerCells?: number;
  flowersThatMatter?: number;
  /**
   * Two-sheep worlds only. Per sheep (scan order): par with that sheep turned into soil (null = unsolvable; a
   * number above par + MUD_WITHOUT_SLACK is not searched for and also shows as null, see sheepRemovedExact),
   * par with that sheep turned into a rock (the par of solutions that never move it; null = none within
   * par + MUD_WITHOUT_SLACK), the fewest moves each sheep makes in any par solution, and the fewest moves in any
   * par solution whose run ends against the other sheep.
   */
  sheepRemoved?: [number | null, number | null];
  sheepRemovedExact?: [boolean, boolean];
  sheepFrozen?: [number | null, number | null];
  minSheepMoves?: [number, number];
  minStops?: number;
  score: number;
}

function count(rows: Board, ch: string): number {
  return rows.join('').split(ch).length - 1;
}

/** What a component turns into when it is taken away: tall grass becomes grass, anything else soil. */
const FLATTEN: Record<string, string> = { G: 'g' };

function stripChars(rows: Board, chars: string[]): Board {
  return rows.map((r) => [...r].map((c) => (chars.includes(c) ? (FLATTEN[c] ?? '.') : c)).join(''));
}

function setCell(rows: Board, x: number, y: number, ch: string): Board {
  return rows.map((row, yy) => (yy === y ? row.slice(0, x) + ch + row.slice(x + 1) : row));
}

function moveText(world: WorldSpec, m: { sheep: number; dir: Dir }): string {
  const d = { up: 'U', down: 'D', left: 'L', right: 'R' }[m.dir];
  return world.sheep > 1 ? `${m.sheep}${d}` : d;
}

/**
 * Hand-made feel: high coverage, components that each matter, traps along the par route, few par routes.
 * Boards without tall grass score exactly as in World 1. With tall grass, the tall cells that matter
 * and the moves their second passes cost carry the component weight, and rocks only a small one
 * (a rockless board is fine there).
 */
export function scoreOf(c: Omit<Candidate, 'score' | 'id'>, routePenalty = 0.8): number {
  const rockShare = c.rocks ? c.rocksThatMatter / c.rocks : 0;
  // Tall grass: the share of single G cells that matter, plus how many moves the second passes cost in all.
  const tallGap = c.parWithout === null ? 3 : Math.min(3, c.par - c.parWithout);
  // Mud: the share of single mud cells that matter, how far par moves without any mud, then tall grass and rocks.
  const mudGap = c.parWithout === null ? 3 : Math.min(3, Math.abs(c.par - c.parWithout));
  // Flowerbeds: the share of single beds that matter, how far par drops without any, then mud, tall grass, rocks.
  const flowerGap = c.parWithout === null ? 3 : Math.min(3, c.par - c.parWithout);
  const component = c.flowerCells
    ? ((c.flowersThatMatter ?? 0) / c.flowerCells) * 2 +
      flowerGap * 0.5 +
      (c.mudCells ? ((c.mudThatMatter ?? 0) / c.mudCells) * 1 : 0) +
      (c.tallCells ? (c.tallThatMatter / c.tallCells) * 1 : 0) +
      (c.rocks ? rockShare * 0.5 : 0.5)
    : c.mudCells
    ? ((c.mudThatMatter ?? 0) / c.mudCells) * 2 +
      mudGap * 0.5 +
      (c.tallCells ? (c.tallThatMatter / c.tallCells) * 1 : 0) +
      (c.rocks ? rockShare * 0.5 : 0.5)
    : c.tallCells
    ? (c.tallThatMatter / c.tallCells) * 3 + tallGap * 0.5 + (c.rocks ? rockShare : 1)
    : rockShare * 3;
  return (
    c.coverage * 4 + component + c.trapRate * 4 + c.deadRatio * 2 - Math.log10(Math.max(1, c.parSolutions)) * routePenalty
  );
}

/** Diagnostics only (stderr): attempts slower than 10 s are logged with the last evaluate() step reached. */
let evalStep = '';
function slowLog(what: string, t0: number): void {
  const secs = (Date.now() - t0) / 1000;
  if (secs >= 10) console.error(`slow: ${what} took ${secs.toFixed(1)} s`);
}

export function evaluate(
  world: WorldSpec,
  band: BandSpec,
  rows: Board,
  stateCap: number,
): { cand?: Omit<Candidate, 'id' | 'seed' | 'bandIndex' | 'attempt' | 'band'>; reason?: string } {
  if (world.sheep === 2) return evaluateTwoSheep(world, band, rows, stateCap);
  const lvl = toLevel('cand', rows);
  evalStep = 'par';
  const res = solve(lvl, { maxDepth: band.par[1] });
  if (!res) return { reason: 'unsolvable within par ceiling' };
  if (res.par < Math.max(4, band.par[0])) return { reason: 'par below range' };
  const open = rows.join('').length - count(rows, '#') - count(rows, 'S');
  const grassCells = count(rows, 'g') + count(rows, 'G');
  const coverage = grassCells / open;
  if (coverage < band.minCoverage) return { reason: 'coverage' };

  // Mud bands bound the searches below: a board that becomes unsolvable makes an unbounded solve() walk
  // its whole state space, which dominated run time. "Changes par" is decided exactly with fitsWithin
  // (cleared within par but not within par - 1 means par is unchanged); parWithout is searched to
  // par + MUD_WITHOUT_SLACK and null means unsolvable or longer than that.
  evalStep = 'without';
  const bounded = Boolean(band.mud || band.flowers);
  const changesPar = (b: Board): boolean => !(fitsWithin(b, res.par) && !fitsWithin(b, res.par - 1));
  const without = solve(toLevel('no-comp', stripChars(rows, world.mustMatter)), {
    maxDepth: bounded ? res.par + MUD_WITHOUT_SLACK : 80,
  });
  const parWithout = without ? without.par : null;
  if (parWithout === res.par) return { reason: 'component does not matter' };
  // Without flowerbeds a field can only get easier, so par must drop (checked exactly, not assumed).
  if (band.flowers && (parWithout === null || parWithout > res.par)) {
    throw new Error(`removing flowerbeds made ${rows.join('/')} harder`);
  }

  evalStep = 'rocks';
  let rocksThatMatter = 0;
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch !== '#') return;
      if (bounded) {
        if (changesPar(setCell(rows, x, y, '.'))) rocksThatMatter++;
        return;
      }
      const s = solve(toLevel('one', setCell(rows, x, y, '.')), { maxDepth: 80 });
      if (!s || s.par !== res.par) rocksThatMatter++;
    }),
  );
  const rocks = count(rows, '#');
  if (rocks && rocksThatMatter / rocks < band.minRockShare) return { reason: 'rocks that do nothing' };

  // Flattening one tall cell can only keep or lower par (every old solution still clears it).
  evalStep = 'tall';
  let tallThatMatter = 0;
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch !== 'G') return;
      const s = solve(toLevel('one', setCell(rows, x, y, 'g')), { maxDepth: res.par });
      if (!s) throw new Error(`flattening a tall cell made ${rows.join('/')} need more than par`);
      if (s.par !== res.par) tallThatMatter++;
    }),
  );
  const tallCells = count(rows, 'G');
  if (tallCells && tallThatMatter / tallCells < (band.minTallShare ?? 0)) {
    return { reason: 'tall grass that does nothing' };
  }

  // Mud: each cell turned to soil on its own (null par = unsolvable counts as mattering).
  evalStep = 'mud';
  let mudThatMatter = 0;
  const mudCells = count(rows, 'm');
  if (band.mud) {
    rows.forEach((r, y) =>
      [...r].forEach((ch, x) => {
        if (ch !== 'm') return;
        if (changesPar(setCell(rows, x, y, '.'))) mudThatMatter++;
      }),
    );
    if (mudCells && mudThatMatter / mudCells < (band.minMudShare ?? 0)) return { reason: 'mud that does nothing' };
  }

  // Flowerbeds: each bed turned to soil on its own can only keep or lower par, so it matters when the field
  // clears within par - 1 without it.
  evalStep = 'flowers';
  let flowersThatMatter = 0;
  const flowerCells = count(rows, 'f');
  if (band.flowers) {
    rows.forEach((r, y) =>
      [...r].forEach((ch, x) => {
        if (ch !== 'f') return;
        if (fitsWithin(setCell(rows, x, y, '.'), res.par - 1)) flowersThatMatter++;
      }),
    );
    if (flowerCells && flowersThatMatter / flowerCells < (band.minFlowerShare ?? 0)) {
      return { reason: 'flowerbeds that do nothing' };
    }
  }

  // The full state-space walk is the expensive part, so it runs only on boards that passed every cheap check.
  // The accepted W1 set is the same as before this reorder, but the rejection-reason tallies can differ:
  // a board that fails a cheap check and would also hit the state cap is now counted under the cheap reason.
  evalStep = 'analyse';
  const a = analyse(lvl, stateCap);
  if (a.capped) return { reason: 'state cap hit (raise --cap)' };
  if (a.par !== res.par) throw new Error(`analysis par ${a.par} != solver par ${res.par} for ${rows.join('/')}`);

  const base = {
    width: rows[0].length,
    height: rows.length,
    rows,
    par: res.par,
    solution: res.solution.map((m) => moveText(world, m)),
    parSolutions: a.parSolutions,
    parSolutionsCapped: a.parSolutionsCapped,
    states: a.states,
    deadStates: a.deadStates,
    deadRatio: round(a.deadRatio),
    trapRate: round(a.trapRate),
    coverage: round(coverage),
    grassCells,
    rocks,
    parWithout,
    rocksThatMatter,
    tallCells,
    tallThatMatter,
    ...(band.mud ? { mudCells, mudThatMatter } : {}),
    ...(band.flowers ? { flowerCells, flowersThatMatter } : {}),
  };
  const meta = { band: band.name, seed: 0, bandIndex: 0, attempt: 0 };
  return { cand: { ...base, score: round(scoreOf({ ...base, ...meta }, world.routePenalty)) } };
}

/** How far past par a mud band searches for the par without mud. */
const MUD_WITHOUT_SLACK = 8;

/** Rows with sheep k (scan order) turned into `ch`: soil removes the sheep, a rock freezes it in place. */
function sheepTo(rows: Board, k: number, ch: string): Board {
  let seen = -1;
  return rows.map((r) => [...r].map((c) => (c === 'S' && ++seen === k ? ch : c)).join(''));
}

/** Par within `max` moves (fast bounded search, one or two sheep), or null. */
function boundedPar(rows: Board, max: number): number | null {
  if (!fitsWithin(rows, max)) return null;
  let lo = 0;
  let hi = max;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fitsWithin(rows, mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * World 5: two sheep. The sheep checks run first because they are cheap and reject most boards: no par solution
 * may leave a sheep still (each sheep turned into a rock must raise par), and removing either sheep must change
 * par or make the field unsolvable. Then the band's components must matter as in Worlds 1-4 (decided exactly
 * with the bounded search), and the whole state space is walked with analyseTwoSheep. Par is cross-checked
 * against solve(), whose solution is the one stored.
 */
function evaluateTwoSheep(
  world: WorldSpec,
  band: BandSpec,
  rows: Board,
  stateCap: number,
): { cand?: Omit<Candidate, 'id' | 'seed' | 'bandIndex' | 'attempt' | 'band'>; reason?: string } {
  const lvl = toLevel('cand', rows);
  if (count(rows, 'S') !== 2) return { reason: 'not two sheep' };
  evalStep = 'par';
  const par = twoSheepPar(rows, band.par[1]);
  if (par === null) return { reason: 'unsolvable within par ceiling' };
  if (par < Math.max(4, band.par[0])) return { reason: 'par below range' };
  const open = rows.join('').length - count(rows, '#') - count(rows, 'S');
  const grassCells = count(rows, 'g') + count(rows, 'G');
  const coverage = grassCells / open;
  if (coverage < band.minCoverage) return { reason: 'coverage' };

  evalStep = 'sheep';
  const changesPar = (b: Board): boolean => !(fitsWithin(b, par) && !fitsWithin(b, par - 1));
  for (const k of [0, 1]) if (fitsWithin(sheepTo(rows, k, '#'), par)) return { reason: 'a par solution leaves one sheep still' };
  for (const k of [0, 1]) if (!changesPar(sheepTo(rows, k, '.'))) return { reason: 'par unchanged without one sheep' };

  evalStep = 'without';
  const mustMatter = band.mustMatter ?? world.mustMatter;
  const parWithout = boundedPar(stripChars(rows, mustMatter), par + MUD_WITHOUT_SLACK);
  if (parWithout === par) return { reason: 'component does not matter' };
  if (band.flowers && mustMatter.includes('f') && (parWithout === null || parWithout > par)) {
    throw new Error(`removing flowerbeds made ${rows.join('/')} harder`);
  }

  evalStep = 'rocks';
  let rocksThatMatter = 0;
  let tallThatMatter = 0;
  let mudThatMatter = 0;
  let flowersThatMatter = 0;
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch === '#' && changesPar(setCell(rows, x, y, '.'))) rocksThatMatter++;
    }),
  );
  const rocks = count(rows, '#');
  if (rocks && rocksThatMatter / rocks < band.minRockShare) return { reason: 'rocks that do nothing' };

  evalStep = 'tall';
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch !== 'G') return;
      const flat = setCell(rows, x, y, 'g');
      if (!fitsWithin(flat, par)) throw new Error(`flattening a tall cell made ${rows.join('/')} need more than par`);
      if (fitsWithin(flat, par - 1)) tallThatMatter++;
    }),
  );
  const tallCells = count(rows, 'G');
  if (tallCells && tallThatMatter / tallCells < (band.minTallShare ?? 0)) return { reason: 'tall grass that does nothing' };

  evalStep = 'mud';
  const mudCells = count(rows, 'm');
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch === 'm' && changesPar(setCell(rows, x, y, '.'))) mudThatMatter++;
    }),
  );
  if (mudCells && mudThatMatter / mudCells < (band.minMudShare ?? 0)) return { reason: 'mud that does nothing' };

  evalStep = 'flowers';
  const flowerCells = count(rows, 'f');
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch === 'f' && fitsWithin(setCell(rows, x, y, '.'), par - 1)) flowersThatMatter++;
    }),
  );
  if (flowerCells && flowersThatMatter / flowerCells < (band.minFlowerShare ?? 0)) {
    return { reason: 'flowerbeds that do nothing' };
  }

  evalStep = 'analyse';
  const a = analyseTwoSheep(lvl, stateCap);
  if (a.capped) return { reason: 'state cap hit (raise --cap)' };
  if (a.par !== par) throw new Error(`analysis par ${a.par} != bounded par ${par} for ${rows.join('/')}`);
  if (!a.minSheepMoves[0] || !a.minSheepMoves[1]) {
    throw new Error(`a par solution of ${rows.join('/')} leaves a sheep still, but freezing it raised par`);
  }
  evalStep = 'solve';
  const res = solve(lvl, { maxDepth: par });
  if (!res || res.par !== par) throw new Error(`solve() par ${res?.par} != analysis par ${par} for ${rows.join('/')}`);

  evalStep = 'sheep par';
  const sheepRemoved: [number | null, number | null] = [null, null];
  const sheepRemovedExact: [boolean, boolean] = [false, false];
  const sheepFrozen: [number | null, number | null] = [null, null];
  for (const k of [0, 1]) {
    const gone = sheepTo(rows, k, '.');
    const one = analyse(toLevel('no-sheep', gone), 3_000_000);
    sheepRemoved[k] = one.capped ? boundedPar(gone, par + MUD_WITHOUT_SLACK) : one.par;
    sheepRemovedExact[k] = !one.capped;
    sheepFrozen[k] = boundedPar(sheepTo(rows, k, '#'), par + MUD_WITHOUT_SLACK);
  }

  const base = {
    width: rows[0].length,
    height: rows.length,
    rows,
    par,
    solution: res.solution.map((m) => moveText(world, m)),
    parSolutions: a.parSolutions,
    parSolutionsCapped: a.parSolutionsCapped,
    states: a.states,
    deadStates: a.deadStates,
    deadRatio: round(a.deadRatio),
    trapRate: round(a.trapRate),
    coverage: round(coverage),
    grassCells,
    rocks,
    parWithout,
    rocksThatMatter,
    tallCells,
    tallThatMatter,
    mudCells,
    mudThatMatter,
    flowerCells,
    flowersThatMatter,
    sheepRemoved,
    sheepRemovedExact,
    sheepFrozen,
    minSheepMoves: a.minSheepMoves,
    minStops: a.minStops,
  };
  const meta = { band: band.name, seed: 0, bandIndex: 0, attempt: 0 };
  // Two sheep: the World 1-4 score, plus the share of par moves the less-used sheep must make, plus a stopper bonus.
  const balance = Math.min(1, (Math.min(...a.minSheepMoves) * 2) / par);
  const score = scoreOf({ ...base, ...meta }, world.routePenalty) + balance * 2 + (a.minStops > 0 ? 0.5 : 0);
  return { cand: { ...base, score: round(score) } };
}

const round = (x: number): number => Math.round(x * 1000) / 1000;

/** Best-scored first, but taken round-robin across par values so the band's par range stays covered. */
function spreadByPar(cands: Candidate[], n: number): Candidate[] {
  const byPar = new Map<number, Candidate[]>();
  for (const c of [...cands].sort((a, b) => b.score - a.score || a.attempt - b.attempt)) {
    byPar.set(c.par, [...(byPar.get(c.par) ?? []), c]);
  }
  const queues = [...byPar.keys()].sort((a, b) => a - b).map((p) => byPar.get(p) ?? []);
  const out: Candidate[] = [];
  while (out.length < n && queues.some((q) => q.length)) {
    for (const q of queues) {
      const c = q.shift();
      if (c && out.length < n) out.push(c);
    }
  }
  return out.sort((a, b) => a.par - b.par || b.score - a.score);
}

function generate(world: WorldSpec, stateCap: number): Candidate[] {
  const kept: Candidate[] = [];
  const seen = new Set<string>(LEVELS.map((l) => canonical(l.rows)));
  const reference: Board[] = LEVELS.map((l) => l.rows);
  world.bands.forEach((band, bi) => {
    const reasons = new Map<string, number>();
    const bandSeed = band.seed ?? world.seed;
    const bandIndex = band.seedIndex ?? bi;
    let attempt = 0;
    const accepted: Candidate[] = [];
    const t0 = Date.now();
    for (; attempt < band.maxAttempts && accepted.length < band.pool; attempt++) {
      if (attempt && attempt % 500 === 0) {
        const secs = Math.round((Date.now() - t0) / 1000);
        console.error(`band ${band.name}: ${accepted.length} accepted / ${attempt} tried, ${secs}s`);
      }
      const R = rng(attemptSeed(bandSeed, bandIndex, attempt));
      const tGen = Date.now();
      const rows = generateBoard(world, band, R);
      slowLog(`band ${band.name} attempt ${attempt}: generateBoard`, tGen);
      const tally = (r: string) => reasons.set(r, (reasons.get(r) ?? 0) + 1);
      if (!rows) {
        tally('no board');
        continue;
      }
      const canon = canonical(rows);
      if (seen.has(canon)) {
        tally('duplicate or mirror');
        continue;
      }
      if ([...reference, ...accepted.map((k) => k.rows)].some((b) => similarity(rows, b) >= (band.nearDuplicate ?? world.nearDuplicate))) {
        tally('near-duplicate');
        continue;
      }
      const tEval = Date.now();
      const { cand, reason } = evaluate(world, band, rows, stateCap);
      slowLog(`band ${band.name} attempt ${attempt}: evaluate (${reason ?? 'accepted'}, last step ${evalStep})`, tEval);
      if (!cand) {
        tally(reason ?? 'rejected');
        continue;
      }
      seen.add(canon);
      const id = `${world.world}${band.name.toLowerCase()}-${String(attempt).padStart(4, '0')}`;
      accepted.push({ id, band: band.name, seed: bandSeed, bandIndex, attempt, ...cand });
    }
    const best = spreadByPar(accepted, band.count);
    const inBand = best.length;
    kept.push(...best);
    reference.push(...best.map((b) => b.rows));
    const why = [...reasons].map(([r, k]) => `${r} ${k}`).join(', ');
    console.log(
      `band ${band.name}: kept ${inBand}/${band.count} best of ${accepted.length} after ${attempt} attempts (${why || 'no rejects'})`,
    );
  });
  return kept;
}

// ---------------------------------------------------------------- shortlist

interface PlanOption {
  id: string;
  note: string;
  hint?: string;
}
interface PlanSlot {
  slot: string;
  options: PlanOption[];
}

function autoPlan(world: WorldSpec, cands: Candidate[]): PlanSlot[] {
  return world.bands.map((b) => ({
    slot: `band ${b.name} (par ${b.par[0]}-${b.par[1]})`,
    options: cands
      .filter((c) => c.band === b.name)
      .sort((x, y) => y.score - x.score)
      .slice(0, 12)
      .map((c) => ({ id: c.id, note: '' })),
  }));
}

/**
 * The near-duplicate threshold the generator really applies, for the shortlist legends: each band's
 * `nearDuplicate ?? world.nearDuplicate`, grouped by value in band order. A whole percentage t reads "t% and up";
 * a value just above one (World 4's and World 5's 0.800001) reads "anything over" that percentage. With more
 * than one threshold, each phrase names its bands.
 */
export function nearDuplicateLegend(world: WorldSpec): string {
  const groups = new Map<number, string[]>();
  for (const band of world.bands) {
    const t = band.nearDuplicate ?? world.nearDuplicate;
    groups.set(t, [...(groups.get(t) ?? []), band.name]);
  }
  const phrase = (t: number): string => {
    const pct = t * 100;
    const whole = Math.round(pct);
    return Math.abs(pct - whole) < 1e-9 ? `${whole}% and up` : `anything over ${Math.floor(pct)}%`;
  };
  const names = (xs: string[]): string => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
  const parts = [...groups].map(([t, bands]) => (groups.size > 1 ? `${phrase(t)} for ${names(bands)}` : phrase(t)));
  return parts.join(', ');
}

function renderShortlist(world: WorldSpec, cands: Candidate[], plan: PlanSlot[], source: string): string {
  const byId = new Map(cands.map((c) => [c.id, c]));
  const lines: string[] = [
    `# Shortlist: ${world.world}`,
    '',
    `Generated by \`npm run levelgen\` from ${source} (seed ${world.seed}). ${cands.length} candidates in total.`,
    'Solutions use prototype sheep order (scan order). Par solutions are counted exactly unless marked ">=".',
    'Dead ends: reachable states from which the field can no longer be cleared. Traps: share of moves from',
    'states on a par route that lead into a dead end.',
    world.mustMatter.includes('m')
      ? 'Mud: par with every m turned to soil (must differ from par), and how many single m cells change par when turned to soil alone. Tall grass: single G cells that matter. Rocks: single rocks that matter.'
      : world.mustMatter.includes('G')
      ? 'Tall grass: par with every G flattened to g, and how many single G cells change par when flattened alone. Rocks: how many single rocks change par when removed.'
      : 'Rocks: par with all rocks turned to soil, and how many single rocks change par when removed.',
    '',
    '| Slot | Options |',
    '|---|---|',
    ...plan.map(
      (slot) =>
        `| ${slot.slot} | ${slot.options
          .map((o, i) => `${slot.options.length > 1 ? String.fromCharCode(65 + i) + ' ' : ''}${o.id} (par ${byId.get(o.id)?.par ?? '?'})`)
          .join(' / ')} |`,
    ),
    '',
  ];
  for (const slot of plan) {
    lines.push(`## ${slot.slot}`, '');
    slot.options.forEach((o, i) => {
      const c = byId.get(o.id);
      if (!c) throw new Error(`plan refers to unknown candidate ${o.id}`);
      const letter = String.fromCharCode(65 + i);
      lines.push(
        `### ${slot.options.length > 1 ? letter + ': ' : ''}${c.id} (par ${c.par}, ${c.width}x${c.height})`,
        '',
        '```',
        ...c.rows,
        '```',
        '',
        `- par ${c.par}; distinct par solutions ${c.parSolutionsCapped ? '>=' : ''}${c.parSolutions}`,
        `- dead ends ${c.deadStates}/${c.states} states (${pct(c.deadRatio)}); traps on par routes ${pct(c.trapRate)}`,
        world.mustMatter.includes('m')
          ? `- coverage ${pct(c.coverage)} (${c.grassCells} grass); mud ${c.mudCells ?? 0}, par with mud turned to soil ${c.parWithout ?? `unsolvable or over ${c.par + MUD_WITHOUT_SLACK}`} (mud matters: ${c.parWithout === c.par ? 'NO' : 'yes'}), single mud cells that matter ${c.mudThatMatter ?? 0}/${c.mudCells ?? 0}; tall grass ${c.tallCells ? `${c.tallCells} (single G that matter ${c.tallThatMatter}/${c.tallCells})` : 'none'}; rocks that matter ${c.rocksThatMatter}/${c.rocks}`
          : world.mustMatter.includes('G')
          ? `- coverage ${pct(c.coverage)} (${c.grassCells} grass); tall grass ${c.tallCells}, par with tall grass flattened ${c.parWithout ?? 'unsolvable'}, single G cells that matter ${c.tallThatMatter}/${c.tallCells}; rocks that matter ${c.rocksThatMatter}/${c.rocks}`
          : `- coverage ${pct(c.coverage)} (${c.grassCells} grass); rocks ${c.rocks}, without rocks par ${c.parWithout ?? 'unsolvable'}, single rocks that matter ${c.rocksThatMatter}/${c.rocks}`,
        `- solution: ${c.solution.join(' ')}`,
        `- rows: \`${JSON.stringify(c.rows)}\``,
        `- reproduce: seed ${c.seed}, band ${c.band} (index ${c.bandIndex}), attempt ${c.attempt}`,
      );
      if (o.note) lines.push(`- teaches: ${o.note}`);
      if (o.hint) lines.push(`- suggested hint: "${o.hint}"`);
      lines.push('');
    });
  }
  return lines.join('\n');
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;

/** Replays a one-sheep solution with the production slide(); returns the moves used, or throws. */
function replay(c: Candidate): number {
  const dirs: Record<string, Dir> = { U: 'up', D: 'down', L: 'left', R: 'right' };
  let s = parseLevel(toLevel(c.id, c.rows));
  for (const m of c.solution) {
    const sheep = m.length > 1 ? Number(m[0]) : 0;
    const r = slide(s, sheep, dirs[m[m.length - 1]]);
    if (!r.moved || r.failed) throw new Error(`${c.id}: move ${m} is blocked or fails`);
    s = r.state;
  }
  if (!isCleared(s) || s.moves !== c.par) throw new Error(`${c.id}: solution does not clear the field in ${c.par}`);
  return s.moves;
}

/** Most similar shipped level (all symmetries), as [share, id]. */
function nearestShipped(rows: Board): [number, string] {
  let best: [number, string] = [0, '-'];
  for (const l of LEVELS) {
    const sim = similarity(rows, l.rows);
    if (sim > best[0]) best = [sim, l.id];
  }
  return best;
}

/**
 * Shortlist for worlds with flowerbeds (World 4): a summary table, then flags for the owner, then the boards.
 * Each option is replayed with the production slide() and compared with the shipped levels and the other options.
 */
function renderFlowerShortlist(world: WorldSpec, cands: Candidate[], plan: PlanSlot[], flags: string[], source: string): string {
  const byId = new Map(cands.map((c) => [c.id, c]));
  const get = (id: string): Candidate => {
    const c = byId.get(id);
    if (!c) throw new Error(`plan refers to unknown candidate ${id}`);
    return c;
  };
  const options = plan.flatMap((slot) => slot.options.map((o) => get(o.id)));
  const nearestOption = (c: Candidate): [number, string] => {
    let best: [number, string] = [0, '-'];
    for (const o of options) {
      if (o.id === c.id) continue;
      const sim = similarity(c.rows, o.rows);
      if (sim > best[0]) best = [sim, o.id];
    }
    return best;
  };
  const mudText = (c: Candidate): string => (c.mudCells ? `${c.mudThatMatter ?? 0}/${c.mudCells}` : '-');
  const tallText = (c: Candidate): string => (c.tallCells ? `${c.tallThatMatter}/${c.tallCells}` : '-');
  const routes = (c: Candidate): string => `${c.parSolutionsCapped ? '>=' : ''}${c.parSolutions}`;
  const lines: string[] = [
    `# Shortlist: ${world.world}`,
    '',
    `Generated by \`npm run levelgen\` from ${source}. ${cands.length} candidates in total; ${options.length} options for ${plan.length} slots.`,
    'Every option was solved by BFS (par cross-checked against solve()), its whole state space was walked (no state cap hit),',
    'and its par solution was replayed with the production slide(). One sheep, so solutions are plain directions (U D L R).',
    '',
    '- **Routes:** distinct move sequences of length par that clear the field.',
    '- **Dead:** share of reachable states from which the field can no longer be cleared, flowerbed failures included.',
    '- **Beds:** number of flowerbeds. **No beds:** par with every flowerbed turned into soil. It must be lower than par.',
    '- **Single beds / Mud / Tall / Rocks:** how many single cells of that kind change par when removed on their own (beds and mud to soil, tall grass to grass).',
    `- **Nearest shipped / option:** best cell-for-cell agreement over all 8 symmetries with any shipped level / any other option (the generator drops ${nearDuplicateLegend(world)}).`,
    '',
    '## Summary',
    '',
    '| Slot | Opt | Id | Size | Par | Routes | Dead | Cover | Beds | No beds | Single beds | Mud | Tall | Rocks | Nearest shipped | Nearest option |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const slot of plan) {
    slot.options.forEach((o, i) => {
      const c = get(o.id);
      const [ss, sid] = nearestShipped(c.rows);
      const [os, oid] = nearestOption(c);
      lines.push(
        `| ${i ? '' : slot.slot} | ${String.fromCharCode(65 + i)} | ${c.id} | ${c.width}x${c.height} | ${c.par} | ${routes(c)} | ${pct(c.deadRatio)} | ${pct(c.coverage)} | ${c.flowerCells ?? 0} | ${c.parWithout ?? 'none'} | ${c.flowersThatMatter ?? 0}/${c.flowerCells ?? 0} | ${mudText(c)} | ${tallText(c)} | ${c.rocksThatMatter}/${c.rocks} | ${pct(ss)} ${sid} | ${pct(os)} ${oid} |`,
      );
    });
  }
  lines.push('', '## Flags for the owner', '', ...(flags.length ? flags.map((f) => `- ${f}`) : ['- None.']), '', '## Boards', '');
  for (const slot of plan) {
    lines.push(`### ${slot.slot}`, '');
    slot.options.forEach((o, i) => {
      const c = get(o.id);
      const used = replay(c);
      const [ss, sid] = nearestShipped(c.rows);
      const [os, oid] = nearestOption(c);
      lines.push(
        `#### ${String.fromCharCode(65 + i)}: ${c.id} (par ${c.par}, ${c.width}x${c.height})`,
        '',
        '```',
        ...c.rows,
        '```',
        '',
        `- par ${c.par}; distinct par solutions ${routes(c)}; dead ends ${c.deadStates}/${c.states} states (${pct(c.deadRatio)}); traps on par routes ${pct(c.trapRate)}`,
        `- coverage ${pct(c.coverage)} (${c.grassCells} grass cells); par with every flowerbed turned to soil ${c.parWithout ?? 'none'} (${c.parWithout !== null && c.parWithout < c.par ? 'lower: flowerbeds matter' : 'NOT LOWER'})`,
        `- single flowerbeds that change par ${c.flowersThatMatter ?? 0}/${c.flowerCells ?? 0}; single mud cells that change par ${c.mudCells ? `${c.mudThatMatter ?? 0}/${c.mudCells}` : 'none (no mud)'}; tall grass ${c.tallCells ? `single G that matter ${c.tallThatMatter}/${c.tallCells}` : 'none'}; rocks that matter ${c.rocksThatMatter}/${c.rocks}`,
        `- solution (replayed with slide(): cleared in ${used}): ${c.solution.join(' ')}`,
        `- nearest shipped level ${sid} (${pct(ss)} of cells agree); nearest other option ${oid} (${pct(os)})`,
        `- rows: \`${JSON.stringify(c.rows)}\``,
        `- reproduce: seed ${c.seed}, band ${c.band} (index ${c.bandIndex}), attempt ${c.attempt}`,
      );
      if (o.note) lines.push(`- teaches: ${o.note}`);
      if (o.hint) lines.push(`- suggested hint: "${o.hint}"`);
      lines.push('');
    });
  }
  return lines.join('\n');
}

/** How the two sheep share a solution, replayed with the production slide(). */
interface Teamwork {
  /** Moves and grass passes eaten per sheep. */
  moves: [number, number];
  eaten: [number, number];
  /** 1-based move numbers whose run ends against the other sheep. */
  stops: string[];
  /** Grass passes left when only the other sheep's moves are replayed (blocked moves skipped), per dropped sheep. */
  leftWithout: [number, number];
}

function teamwork(c: Candidate): Teamwork {
  const dirs: Record<string, Dir> = { U: 'up', D: 'down', L: 'left', R: 'right' };
  const moves = c.solution.map((m) => ({ sheep: Number(m[0]), dir: dirs[m[1]] }));
  const t: Teamwork = { moves: [0, 0], eaten: [0, 0], stops: [], leftWithout: [0, 0] };
  let s = parseLevel(toLevel(c.id, c.rows));
  moves.forEach((m, k) => {
    const alone = runPath({ ...s, sheep: [s.sheep[m.sheep]] }, 0, m.dir).path.length;
    const r = slide(s, m.sheep, m.dir);
    if (runPath(s, m.sheep, m.dir).path.length < alone) t.stops.push(`${k + 1} (${c.solution[k]})`);
    t.moves[m.sheep]++;
    t.eaten[m.sheep] += grassLeft(s) - grassLeft(r.state);
    s = r.state;
  });
  for (const drop of [0, 1]) {
    let d = parseLevel(toLevel(c.id, c.rows));
    for (const m of moves) {
      if (m.sheep === drop) continue;
      const r = slide(d, m.sheep, m.dir);
      if (r.moved && !r.failed) d = r.state;
    }
    t.leftWithout[drop] = grassLeft(d);
  }
  return t;
}

const grassLeft = (s: State): number => s.grass.reduce((a, g) => a + g, 0);

/**
 * Shortlist for two-sheep worlds (World 5), in World 4's format: a summary table, flags, then the boards. Each
 * option is replayed with the production slide(), checked for both sheep mattering, and compared with the
 * shipped levels and the other options.
 */
function renderSheepShortlist(world: WorldSpec, cands: Candidate[], plan: PlanSlot[], flags: string[], source: string): string {
  const byId = new Map(cands.map((c) => [c.id, c]));
  const get = (id: string): Candidate => {
    const c = byId.get(id);
    if (!c) throw new Error(`plan refers to unknown candidate ${id}`);
    return c;
  };
  const options = plan.flatMap((slot) => slot.options.map((o) => get(o.id)));
  const nearestOption = (c: Candidate): [number, string] => {
    let best: [number, string] = [0, '-'];
    for (const o of options) {
      if (o.id === c.id) continue;
      const sim = similarity(c.rows, o.rows);
      if (sim > best[0]) best = [sim, o.id];
    }
    return best;
  };
  const share = (k: number | undefined, n: number | undefined): string => (n ? `${k ?? 0}/${n}` : '-');
  const routes = (c: Candidate): string => `${c.parSolutionsCapped ? '>=' : ''}${c.parSolutions}`;
  const removed = (c: Candidate, k: number): string => {
    const p = c.sheepRemoved?.[k] ?? null;
    if (p !== null) return String(p);
    return c.sheepRemovedExact?.[k] ? 'unsolvable' : `>${c.par + MUD_WITHOUT_SLACK}`;
  };
  const frozen = (c: Candidate, k: number): string => String(c.sheepFrozen?.[k] ?? `>${c.par + MUD_WITHOUT_SLACK}`);
  const both = (c: Candidate): string => {
    const [a, b] = c.minSheepMoves ?? [0, 0];
    return `${a && b ? 'yes' : 'NO'} ${a}+${b}, stop ${c.minStops ?? 0}`;
  };
  const lines: string[] = [
    `# Shortlist: ${world.world}`,
    '',
    `Generated by \`npm run levelgen\` from ${source}. ${cands.length} candidates in total; ${options.length} options for ${plan.length} slots.`,
    'Every option was solved by BFS (par cross-checked against solve()), its whole state space was walked (no state cap hit),',
    'and its par solution was replayed with the production slide(). Moves are written sheep then direction (`0R`, `1U`), with',
    'sheep in prototype order: sheep 0 is the first S in scan order (left to right, top to bottom), sheep 1 the second.',
    '',
    '- **Routes:** distinct move sequences of length par that clear the field.',
    '- **Dead:** share of reachable states from which the field can no longer be cleared, flowerbed failures included.',
    '- **Beds / Mud / Tall / Rocks:** cells of that kind that change par when removed on their own (beds and mud to soil, tall grass to grass, rocks to soil), out of all of them.',
    '- **Both sheep:** "yes a+b" means every par solution moves sheep 0 at least a times and sheep 1 at least b times (exact, over all par solutions). "stop k": every par solution has at least k moves whose run ends against the other sheep.',
    '- **No sheep 0 / No sheep 1:** par with that sheep turned into soil; it must be unsolvable or differ from par. ">N" means not solvable within N moves.',
    `- **Nearest shipped / option:** best cell-for-cell agreement over all 8 symmetries with any shipped level / any other option (the generator drops ${nearDuplicateLegend(world)}).`,
    '',
    '## Summary',
    '',
    '| Slot | Opt | Id | Size | Par | Routes | Dead | Cover | Beds | Mud | Tall | Rocks | Both sheep | No sheep 0 | No sheep 1 | Nearest shipped | Nearest option |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const slot of plan) {
    slot.options.forEach((o, i) => {
      const c = get(o.id);
      const [ss, sid] = nearestShipped(c.rows);
      const [os, oid] = nearestOption(c);
      lines.push(
        `| ${i ? '' : slot.slot} | ${String.fromCharCode(65 + i)} | ${c.id} | ${c.width}x${c.height} | ${c.par} | ${routes(c)} | ${pct(c.deadRatio)} | ${pct(c.coverage)} | ${share(c.flowersThatMatter, c.flowerCells)} | ${share(c.mudThatMatter, c.mudCells)} | ${share(c.tallThatMatter, c.tallCells)} | ${share(c.rocksThatMatter, c.rocks)} | ${both(c)} | ${removed(c, 0)} | ${removed(c, 1)} | ${pct(ss)} ${sid} | ${pct(os)} ${oid} |`,
      );
    });
  }
  lines.push('', '## Flags for the owner', '', ...(flags.length ? flags.map((f) => `- ${f}`) : ['- None.']), '', '## Boards', '');
  for (const slot of plan) {
    lines.push(`### ${slot.slot}`, '');
    slot.options.forEach((o, i) => {
      const c = get(o.id);
      const used = replay(c);
      const t = teamwork(c);
      if (!t.leftWithout[0] || !t.leftWithout[1]) throw new Error(`${c.id}: one sheep's moves can be dropped`);
      const [ss, sid] = nearestShipped(c.rows);
      const [os, oid] = nearestOption(c);
      const mm = (band: string): string[] => world.bands.find((b) => b.name === band)?.mustMatter ?? world.mustMatter;
      const what = mm(c.band).map((ch) => ({ '#': 'rock', G: 'tall grass', m: 'mud', f: 'flowerbed' })[ch] ?? ch).join(', ');
      lines.push(
        `#### ${String.fromCharCode(65 + i)}: ${c.id} (par ${c.par}, ${c.width}x${c.height})`,
        '',
        '```',
        ...c.rows,
        '```',
        '',
        `- par ${c.par}; distinct par solutions ${routes(c)}; dead ends ${c.deadStates}/${c.states} states (${pct(c.deadRatio)}); traps on par routes ${pct(c.trapRate)}`,
        `- coverage ${pct(c.coverage)} (${c.grassCells} grass cells); par with every ${what} cell removed ${c.parWithout ?? `unsolvable or over ${c.par + MUD_WITHOUT_SLACK}`}; single cells that change par: beds ${share(c.flowersThatMatter, c.flowerCells)}, mud ${share(c.mudThatMatter, c.mudCells)}, tall ${share(c.tallThatMatter, c.tallCells)}, rocks ${share(c.rocksThatMatter, c.rocks)}`,
        `- both sheep: every par solution moves sheep 0 at least ${c.minSheepMoves?.[0]} times and sheep 1 at least ${c.minSheepMoves?.[1]} times; par if sheep 0 never moves (turned to rock) ${frozen(c, 0)}, if sheep 1 never moves ${frozen(c, 1)}; par with sheep 0 removed ${removed(c, 0)}, with sheep 1 removed ${removed(c, 1)}`,
        `- solution (replayed with slide(): cleared in ${used}): ${c.solution.join(' ')}`,
        `- teamwork in this solution: sheep 0 makes ${t.moves[0]} moves and eats ${t.eaten[0]} grass passes, sheep 1 makes ${t.moves[1]} and eats ${t.eaten[1]}; runs ending against the other sheep: ${t.stops.length ? t.stops.join(', ') : 'none'} (fewest in any par solution: ${c.minStops ?? 0}); dropping sheep 0's moves leaves ${t.leftWithout[0]} grass passes, dropping sheep 1's leaves ${t.leftWithout[1]}`,
        `- nearest shipped level ${sid} (${pct(ss)} of cells agree); nearest other option ${oid} (${pct(os)})`,
        `- rows: \`${JSON.stringify(c.rows)}\``,
        `- reproduce: seed ${c.seed}, band ${c.band} (index ${c.bandIndex}), attempt ${c.attempt}`,
      );
      if (o.note) lines.push(`- teaches: ${o.note}`);
      if (o.hint) lines.push(`- suggested hint: "${o.hint}"`);
      lines.push('');
    });
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- cli

function flag(name: string): string | undefined {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : undefined;
}

function main(): void {
  const specFile = flag('spec');
  const worldId = flag('world') ?? 'w1';
  const base: WorldSpec | undefined = specFile
    ? (JSON.parse(readFileSync(specFile, 'utf8')) as WorldSpec)
    : WORLDS[worldId];
  if (!base) {
    console.error(`Unknown world ${worldId}. Built-in: ${Object.keys(WORLDS).join(', ')}`);
    process.exit(2);
  }
  const seedFlag = flag('seed');
  const world: WorldSpec = { ...base, seed: seedFlag ? Number(seedFlag) : base.seed };
  // --bands=E,A runs only those bands (World 5 splits its run this way). Bands without their own seedIndex
  // would take a different index, so the filter is meant for specs whose bands all set one.
  const bandsFlag = flag('bands');
  if (bandsFlag) world.bands = world.bands.filter((b) => bandsFlag.split(',').includes(b.name));
  const stateCap = Number(flag('cap') ?? 3_000_000);

  const from = flag('from');
  const outFile = flag('out');
  let cands: Candidate[];
  let source: string;
  if (from) {
    const data = JSON.parse(readFileSync(from, 'utf8')) as { spec: WorldSpec; candidates: Candidate[] };
    cands = data.candidates;
    Object.assign(world, data.spec);
    source = from;
  } else {
    if (!outFile) {
      console.error('Give --out=FILE for the candidates JSON (or --from=FILE to re-render a shortlist).');
      process.exit(2);
    }
    const t0 = Date.now();
    cands = generate(world, stateCap);
    const file = resolve(outFile);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ generator: 'scripts/levelgen.ts', spec: world, stateCap, candidates: cands }, null, 1) + '\n');
    console.log(`${cands.length} candidates -> ${outFile} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    source = outFile;
  }

  const shortlist = flag('shortlist');
  if (shortlist) {
    const planFile = flag('plan');
    // A plan is a list of slots, or (flowerbed worlds) { flags, slots } with flags for the owner.
    const raw = planFile ? (JSON.parse(readFileSync(planFile, 'utf8')) as PlanSlot[] | { flags?: string[]; slots: PlanSlot[] }) : null;
    const plan = raw ? (Array.isArray(raw) ? raw : raw.slots) : autoPlan(world, cands);
    const flags = raw && !Array.isArray(raw) ? (raw.flags ?? []) : [];
    const file = resolve(shortlist);
    mkdirSync(dirname(file), { recursive: true });
    const text = world.sheep === 2
      ? renderSheepShortlist(world, cands, plan, flags, source)
      : world.mustMatter.includes('f')
      ? renderFlowerShortlist(world, cands, plan, flags, source)
      : renderShortlist(world, cands, plan, source);
    writeFileSync(file, text + '\n');
    console.log(`shortlist -> ${shortlist}`);
  }
}

// Run only as a script (tsx), not when imported (the jest test imports fitsWithin).
if (require.main === module) main();
