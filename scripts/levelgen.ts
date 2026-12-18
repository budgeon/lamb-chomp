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
 *                    candidates per band.
 *   --cap=N          state cap for the full state-space analysis (default 3,000,000).
 *                    Capped candidates are rejected, never accepted half-analysed.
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
   * Per-band RNG seed and band index, overriding the world seed and the band's position. Lets one world
   * spec reproduce boards that came from separate runs (World 3). Omit both to use the defaults.
   */
  seed?: number;
  seedIndex?: number;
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

const WORLDS: Record<string, WorldSpec> = {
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
};

// ---------------------------------------------------------------- rng

/** mulberry32, the same generator as tools/gen.js. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function attemptSeed(seed: number, band: number, attempt: number): number {
  return (seed ^ Math.imul(band + 1, 0x9e3779b1) ^ Math.imul(attempt + 1, 0x85ebca6b)) >>> 0;
}

const pick = <T>(R: () => number, xs: readonly T[]): T => xs[Math.floor(R() * xs.length)];
const between = (R: () => number, [lo, hi]: [number, number]): number => lo + Math.floor(R() * (hi - lo + 1));

// ---------------------------------------------------------------- boards

type Board = string[];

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

/**
 * Build a board: rocks and sheep at random, grass along a random walk, then greedy fill.
 * With band.tall set, the grass fill stops `tallSlack` moves short of the par ceiling, and an
 * upgrade pass then turns grass into tall grass while the full ceiling holds.
 * Bands without `tall` draw exactly the same random numbers as before tall grass existed.
 */
function generateBoard(world: WorldSpec, band: BandSpec, R: () => number): Board | null {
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
  const sheep: number[] = [];
  for (let i = 0; i < world.sheep; i++) sheep.push(free());
  for (const p of sheep) cells[p] = 'S';

  // Random walk over an empty-grass board using the production runPath.
  const terrain = cells.map((c) => (c === '#' || c === 'm' ? c : '.')) as State['cells'];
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
  if (!fits(fillCeiling)) return null;

  // Greedy fill: more grass wherever the field stays clearable within the par ceiling.
  const order = [...Array(n).keys()].map((p) => [p, R()] as const).sort((a, b) => a[1] - b[1]);
  for (const [p, roll] of order) {
    if (cells[p] !== '.' || roll > band.fill) continue;
    cells[p] = 'g';
    if (!fits(fillCeiling)) cells[p] = '.';
  }
  if (tall) {
    // Upgrade pass: grass to tall grass, in a fresh random order, within the full ceiling.
    const grassOrder = [...Array(n).keys()].map((p) => [p, R()] as const).sort((a, b) => a[1] - b[1]);
    for (const [p] of grassOrder) {
      if (cells[p] !== 'g' || tallCount >= tall[1] || R() >= tallChance) continue;
      cells[p] = 'G';
      if (fits(ceiling)) tallCount++;
      else cells[p] = 'g';
    }
    if (tallCount < tall[0]) return null;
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
function scoreOf(c: Omit<Candidate, 'score' | 'id'>, routePenalty = 0.8): number {
  const rockShare = c.rocks ? c.rocksThatMatter / c.rocks : 0;
  // Tall grass: the share of single G cells that matter, plus how many moves the second passes cost in all.
  const tallGap = c.parWithout === null ? 3 : Math.min(3, c.par - c.parWithout);
  // Mud: the share of single mud cells that matter, how far par moves without any mud, then tall grass and rocks.
  const mudGap = c.parWithout === null ? 3 : Math.min(3, Math.abs(c.par - c.parWithout));
  const component = c.mudCells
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

function evaluate(
  world: WorldSpec,
  band: BandSpec,
  rows: Board,
  stateCap: number,
): { cand?: Omit<Candidate, 'id' | 'seed' | 'bandIndex' | 'attempt' | 'band'>; reason?: string } {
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
  const bounded = Boolean(band.mud);
  const changesPar = (b: Board): boolean => !(fitsWithin(b, res.par) && !fitsWithin(b, res.par - 1));
  const without = solve(toLevel('no-comp', stripChars(rows, world.mustMatter)), {
    maxDepth: bounded ? res.par + MUD_WITHOUT_SLACK : 80,
  });
  const parWithout = without ? without.par : null;
  if (parWithout === res.par) return { reason: 'component does not matter' };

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
  };
  const meta = { band: band.name, seed: 0, bandIndex: 0, attempt: 0 };
  return { cand: { ...base, score: round(scoreOf({ ...base, ...meta }, world.routePenalty)) } };
}

/** How far past par a mud band searches for the par without mud. */
const MUD_WITHOUT_SLACK = 8;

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
      if ([...reference, ...accepted.map((k) => k.rows)].some((b) => similarity(rows, b) >= world.nearDuplicate)) {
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
    const plan = planFile ? (JSON.parse(readFileSync(planFile, 'utf8')) as PlanSlot[]) : autoPlan(world, cands);
    const file = resolve(shortlist);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, renderShortlist(world, cands, plan, source) + '\n');
    console.log(`shortlist -> ${shortlist}`);
  }
}

// Run only as a script (tsx), not when imported (the jest test imports fitsWithin).
if (require.main === module) main();
