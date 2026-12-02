/**
 * Seeded level generator and scorer for Lamb Chomp worlds.
 *
 *   npm run levelgen -- --world=w1 --out=.delivery/candidates/world1.json \
 *     --shortlist=.delivery/shortlist.md [--seed=N] [--plan=plan.json] [--cap=N]
 *
 * Flags:
 *   --world=ID       built-in world spec (see WORLDS below). Default w1.
 *   --spec=FILE      JSON WorldSpec instead of a built-in world.
 *   --seed=N         overrides the spec seed.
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
 * Every candidate is reproducible on its own: the board for (seed, band,
 * attempt) is generated from an RNG seeded by those three numbers only.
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
  /** Cell characters that must matter: replacing all of them with soil must change par. */
  mustMatter: string[];
  /** Reject a board whose cells match an accepted one (under symmetry) at or above this share. */
  nearDuplicate: number;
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

/** Build a board: rocks and sheep at random, grass along a random walk, then greedy fill. */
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
  const sheep: number[] = [];
  for (let i = 0; i < world.sheep; i++) sheep.push(free());
  for (const p of sheep) cells[p] = 'S';

  // Random walk over an empty-grass board using the production runPath.
  const terrain = cells.map((c) => (c === '#' ? '#' : '.')) as State['cells'];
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

  const rowsOf = (): Board => Array.from({ length: h }, (_, y) => cells.slice(y * w, y * w + w).join(''));
  // Fill towards a par drawn from the band, so pars spread across the range instead of piling at the ceiling.
  const ceiling = between(R, band.par);
  if (!solve(toLevel('tmp', rowsOf()), { maxDepth: ceiling })) return null;

  // Greedy fill: more grass wherever the field stays clearable within the par ceiling.
  const order = [...Array(n).keys()].map((p) => [p, R()] as const).sort((a, b) => a[1] - b[1]);
  for (const [p, roll] of order) {
    if (cells[p] !== '.' || roll > band.fill) continue;
    cells[p] = 'g';
    if (!solve(toLevel('tmp', rowsOf()), { maxDepth: ceiling })) cells[p] = '.';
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
  score: number;
}

function count(rows: Board, ch: string): number {
  return rows.join('').split(ch).length - 1;
}

function stripChars(rows: Board, chars: string[]): Board {
  return rows.map((r) => [...r].map((c) => (chars.includes(c) ? '.' : c)).join(''));
}

function moveText(world: WorldSpec, m: { sheep: number; dir: Dir }): string {
  const d = { up: 'U', down: 'D', left: 'L', right: 'R' }[m.dir];
  return world.sheep > 1 ? `${m.sheep}${d}` : d;
}

/** Hand-made feel: high coverage, rocks that each matter, traps along the par route, few par routes. */
function scoreOf(c: Omit<Candidate, 'score' | 'id'>): number {
  const rockShare = c.rocks ? c.rocksThatMatter / c.rocks : 0;
  return (
    c.coverage * 4 + rockShare * 3 + c.trapRate * 4 + c.deadRatio * 2 - Math.log10(Math.max(1, c.parSolutions)) * 0.8
  );
}

function evaluate(
  world: WorldSpec,
  band: BandSpec,
  rows: Board,
  stateCap: number,
): { cand?: Omit<Candidate, 'id' | 'seed' | 'bandIndex' | 'attempt' | 'band'>; reason?: string } {
  const lvl = toLevel('cand', rows);
  const res = solve(lvl, { maxDepth: band.par[1] });
  if (!res) return { reason: 'unsolvable within par ceiling' };
  if (res.par < Math.max(4, band.par[0])) return { reason: 'par below range' };
  const open = rows.join('').length - count(rows, '#') - count(rows, 'S');
  const grassCells = count(rows, 'g') + count(rows, 'G');
  const coverage = grassCells / open;
  if (coverage < band.minCoverage) return { reason: 'coverage' };

  const a = analyse(lvl, stateCap);
  if (a.capped) return { reason: 'state cap hit (raise --cap)' };
  if (a.par !== res.par) throw new Error(`analysis par ${a.par} != solver par ${res.par} for ${rows.join('/')}`);

  const without = solve(toLevel('no-comp', stripChars(rows, world.mustMatter)), { maxDepth: 80 });
  const parWithout = without ? without.par : null;
  if (parWithout === res.par) return { reason: 'component does not matter' };

  let rocksThatMatter = 0;
  rows.forEach((r, y) =>
    [...r].forEach((ch, x) => {
      if (ch !== '#') return;
      const one = rows.map((row, yy) => (yy === y ? row.slice(0, x) + '.' + row.slice(x + 1) : row));
      const s = solve(toLevel('one', one), { maxDepth: 80 });
      if (!s || s.par !== res.par) rocksThatMatter++;
    }),
  );
  const rocks = count(rows, '#');
  if (rocks && rocksThatMatter / rocks < band.minRockShare) return { reason: 'rocks that do nothing' };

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
  };
  return { cand: { ...base, score: round(scoreOf({ ...base, band: band.name, seed: 0, bandIndex: 0, attempt: 0 })) } };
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
    let attempt = 0;
    const accepted: Candidate[] = [];
    for (; attempt < band.maxAttempts && accepted.length < band.pool; attempt++) {
      const R = rng(attemptSeed(world.seed, bi, attempt));
      const rows = generateBoard(world, band, R);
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
      const { cand, reason } = evaluate(world, band, rows, stateCap);
      if (!cand) {
        tally(reason ?? 'rejected');
        continue;
      }
      seen.add(canon);
      const id = `${world.world}${band.name.toLowerCase()}-${String(attempt).padStart(4, '0')}`;
      accepted.push({ id, band: band.name, seed: world.seed, bandIndex: bi, attempt, ...cand });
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
    'states on a par route that lead into a dead end. Rocks: par with all rocks turned to soil, and how many',
    'single rocks change par when removed.',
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
        `- coverage ${pct(c.coverage)} (${c.grassCells} grass); rocks ${c.rocks}, without rocks par ${c.parWithout ?? 'unsolvable'}, single rocks that matter ${c.rocksThatMatter}/${c.rocks}`,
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

main();
