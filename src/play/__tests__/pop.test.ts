/// <reference types="jest" />
/**
 * Tile pop data (tile pop spec, AC1 to 3, 6 to 8, 12, 14, 15, 17): bite times,
 * the shape of the shrink and the clippings, and the pictures each cell holds
 * through runs, undo, restart and resizes. Driven by the real session reducer
 * and board view. Pure, no React.
 */
import * as fc from 'fast-check';

import { DIRS, LEVELS, slide } from '../../game';
import type { Dir, Level } from '../../game';
import { buildBoardView } from '../boardView';
import {
  CLIPPINGS,
  CLIPPING_BOX,
  CLOCKS,
  POP,
  SHRINK_ORIGIN,
  advancePops,
  clippingAt,
  clockBase,
  endPops,
  shrinkAt,
  startPops,
} from '../pop';
import type { Pops, PopsInput, TileLayer } from '../pop';
import { STEP_MS, initialSession, sessionReducer } from '../session';
import type { Session, SessionAction } from '../session';

function level(rows: string[]): Level {
  return { id: 'synthetic', rows, par: 1 };
}

function input(s: Session, over: Partial<PopsInput> = {}): PopsInput {
  return { board: buildBoardView(s.game, s.selected), run: s.run, cell: 48, paddock: 'summer', enabled: true, ...over };
}

/** A session with its pops, as `Board` keeps them. `over` changes the next inputs. */
class Field {
  s: Session;
  pops: Pops;
  over: Partial<PopsInput> = {};

  constructor(lvl: Level) {
    this.s = initialSession(lvl);
    this.pops = startPops(input(this.s));
  }

  /** Dispatch without a render. */
  dispatch(a: SessionAction): this {
    this.s = sessionReducer(this.s, a);
    return this;
  }

  render(): this {
    this.pops = advancePops(this.pops, input(this.s, this.over));
    return this;
  }

  swipe(dir: Dir, sheep = 0): this {
    return this.dispatch({ type: 'swipe', sheep, dir }).render();
  }

  runEnd(): this {
    return this.dispatch({ type: 'runEnd', runId: this.s.run!.id }).render();
  }

  clockEnd(runId: number): this {
    this.pops = endPops(this.pops, runId, buildBoardView(this.s.game, this.s.selected));
    return this;
  }

  keys(p: number): number[] {
    return this.pops.tiles[p].layers.map((l) => l.key);
  }
}

const field = (...rows: string[]) => new Field(level(rows));

/** Tile cells that hold more than one picture. */
const popping = (pops: Pops) =>
  Object.keys(pops.tiles)
    .map(Number)
    .filter((p) => pops.tiles[p].layers.length > 1);

describe('bite moments (AC1, AC2)', () => {
  it.each([
    ['right', ['Sg.G'], [1, 3]],
    ['left', ['G.gS'], [2, 0]],
    ['down', ['S', 'g', '.', 'G'], [1, 3]],
    ['up', ['G', '.', 'g', 'S'], [2, 0]],
  ] as [Dir, string[], number[]][])('%s: the tile of step k changes (k + 0.6) x 70 ms after the base', (dir, rows, cells) => {
    const f = field(...rows).swipe(dir);
    const base = clockBase(1);
    expect(popping(f.pops)).toEqual([...cells].sort((a, b) => a - b));
    const [near, far] = cells;
    const nearCue = f.pops.tiles[near].layers[0].in!;
    const farCue = f.pops.tiles[far].layers[0].in!;
    expect(nearCue.slot).toBe(1);
    expect(nearCue.at - base).toBeCloseTo(42, 6);
    expect(farCue.at - base).toBeCloseTo(182, 6);

    // The new picture waits at the bottom; the old one keeps its key and shrinks from the same moment.
    expect(f.pops.tiles[near]).toEqual({
      run: 1,
      layers: [
        { key: 1, in: nearCue },
        { key: 0, kind: 'grass', out: nearCue },
      ],
    });
    expect(f.pops.tiles[far].layers[1]).toEqual({ key: 0, kind: 'tall grass', out: farCue });
    expect(f.pops.live).toHaveLength(1);
    expect(f.pops.live[0].bites).toEqual([
      { p: near, tall: false, at: nearCue },
      { p: far, tall: true, at: farCue },
    ]);
    expect(f.pops.live[0].end).toBeCloseTo(182 + 340, 6);
  });

  it('a biteless run and a blocked swipe pop nothing', () => {
    const f = field('S..', 'g..').swipe('right');
    expect(f.pops.last!.id).toBe(1);
    expect(f.pops.tiles).toEqual({});
    expect(f.pops.live).toEqual([]);
    const before = f.pops;
    f.runEnd().swipe('up');
    expect(f.pops).toBe(before);
  });
});

describe('shrinkAt and clippingAt (AC3)', () => {
  it('last 260 and 340 ms', () => {
    expect(POP).toEqual({ shrinkMs: 260, clippingMs: 340 });
  });

  it('the old picture is unchanged up to 0, follows the mock-up keyframes and stays gone', () => {
    const close = (ms: number, opacity: number, sx: number, sy: number) => {
      const v = shrinkAt(ms);
      expect(v.opacity).toBeCloseTo(opacity, 9);
      expect(v.sx).toBeCloseTo(sx, 9);
      expect(v.sy).toBeCloseTo(sy, 9);
    };
    for (const ms of [-10_000, -1, 0]) expect(shrinkAt(ms)).toEqual({ opacity: 1, sx: 1, sy: 1 });
    close(65, 0.9875, 0.965, 0.905); // eased time 0.125, a quarter of the way to the first keyframe
    close(130, 0.95, 0.86, 0.62);
    close(195, 0.2375, 0.6275, 0.23); // eased time 0.875
    close(260, 0, 0.55, 0.1);
    close(10_000, 0, 0.55, 0.1);
    expect(SHRINK_ORIGIN).toEqual({ x: 0.5, y: 66 / 76 });
  });

  const MOCKUP = [
    [-25, -19, -150, 0],
    [24, -24, 130, 20],
    [-12, -30, 90, 30],
    [17, -13, -110, 45],
  ];

  it.each([0, 1, 2, 3])('clipping %i: unseen before the bite, at rest until its delay, up, then down and gone', (i) => {
    const [dx, up, turn, delay] = MOCKUP[i];
    const close = (ms: number, opacity: number, x: number, y: number, degrees: number) => {
      const v = clippingAt(i, ms);
      expect(v.opacity).toBeCloseTo(opacity, 9);
      expect(v.x * 66).toBeCloseTo(x, 9);
      expect(v.y * 66).toBeCloseTo(y, 9);
      expect(v.turn).toBeCloseTo(degrees, 9);
    };
    for (const ms of [-10_000, -0.001]) expect(clippingAt(i, ms).opacity).toBe(0);
    close(0, 1, 0, 0, 0);
    close(delay, 1, 0, 0, 0);
    const top = delay + (340 - delay) * (Math.asin(0.45) / (Math.PI / 2));
    close(top, 1, 0.7 * dx, up, 0.55 * turn);
    close(340, 0, dx, 10, turn);
    close(10_000, 0, dx, 10, turn);
    expect(clippingAt(i, 340).opacity).toBe(0);
  });

  it('the clippings rest where the mock-up puts them, and the first two take the tall colour', () => {
    CLIPPINGS.forEach((c, i) => expect(c.left * 66).toBeCloseTo(30 + 0.35 * MOCKUP[i][0], 9));
    expect(CLIPPINGS.map((c) => c.tall)).toEqual([true, true, false, false]);
    const box = Object.values(CLIPPING_BOX).map((v) => Math.round(v * 66 * 1e6) / 1e6);
    expect(box).toEqual([34, 5, 13, 1, 5]);
  });

  it('are worklets that capture only plain values', () => {
    for (const fn of [shrinkAt, clippingAt]) {
      const w = fn as unknown as { __workletHash?: number; __closure?: unknown };
      expect(typeof w.__workletHash).toBe('number');
      expect(JSON.parse(JSON.stringify(w.__closure))).toEqual(w.__closure);
    }
  });
});

describe('run end, undo and restart (AC6, AC7)', () => {
  it('run end and selecting a sheep keep the same object', () => {
    const f = field('Sgg', 'S.g').swipe('right');
    const during = f.pops;
    expect(popping(during)).toEqual([1, 2]);
    expect(f.dispatch({ type: 'select', sheep: 1 }).render().pops).toBe(during);
    expect(f.runEnd().pops).toBe(during);
    expect(f.render().pops).toBe(during);
  });

  it.each(['undo', 'restart'] as const)('%s settles every tile, during the run and after it', (type) => {
    for (const ended of [false, true]) {
      const f = field('SgG', '..g').swipe('right');
      if (ended) f.runEnd();
      f.dispatch({ type }).render();
      expect(f.pops.live).toEqual([]);
      expect(f.pops.tiles).toEqual({ 1: { run: 1, layers: [{ key: 0 }] }, 2: { run: 1, layers: [{ key: 0 }] } });
      const settled = f.pops;
      expect(f.render().pops).toBe(settled);
      expect(f.clockEnd(1).pops).toBe(settled);
    }
  });

  it('undoing a biteless run settles the pops of the run before it', () => {
    const f = field('Sg.', '..g').swipe('right').runEnd().swipe('left');
    expect(f.s.run!.bites).toEqual([]);
    expect(popping(f.pops)).toEqual([1]);
    f.dispatch({ type: 'undo' }).render();
    expect(f.pops.live).toEqual([]);
    // That bite itself still stands: the new picture stays.
    expect(f.pops.tiles[1].layers).toEqual([{ key: 1 }]);
  });

  it('a restart that puts the sheep back on the same cell is caught by the tiles', () => {
    const f = field('Sg.', '..g').swipe('right').runEnd().swipe('left').runEnd();
    expect(f.s.game.sheep[0]).toBe(f.s.start.sheep[0]);
    f.dispatch({ type: 'restart' }).render();
    expect(f.pops.live).toEqual([]);
    expect(f.pops.tiles[1].layers).toEqual([{ key: 0 }]);
  });

  it('undo keeps the layer that holds the restored picture, at each depth', () => {
    const twice = () => field('S.G.', '...g').swipe('right').runEnd().swipe('left');
    expect(twice().keys(2)).toEqual([2, 1, 0]);
    const once = twice().dispatch({ type: 'undo' }).render();
    expect(once.pops.tiles[2].layers).toEqual([{ key: 1 }]);
    const all = twice().dispatch({ type: 'restart' }).render();
    expect(all.pops.tiles[2].layers).toEqual([{ key: 0 }]);
  });

  it('an undo and a swipe in one render drop the undone pops and play the new run', () => {
    const f = field('Sg', 'g.').swipe('right');
    f.dispatch({ type: 'undo' }).swipe('down');
    expect(f.pops.tiles[1]).toEqual({ run: 1, layers: [{ key: 0 }] });
    expect(popping(f.pops)).toEqual([2]);
    expect(f.pops.live.map((r) => r.id)).toEqual([2]);

    const same = field('Sg', 'g.').swipe('right');
    same.dispatch({ type: 'undo' }).swipe('right');
    expect(same.pops.tiles[1].run).toBe(2);
    expect(same.pops.tiles[1].layers).toHaveLength(2);
    expect(same.pops.live.map((r) => r.id)).toEqual([2]);
  });
});

describe('overlapping runs (AC7)', () => {
  it('a tall tile eaten twice, 140 ms apart: three layers, the tall one cut at the second bite', () => {
    const f = field('S.G.', '...g').swipe('right');
    const first = f.pops.live[0];
    const cueA = first.bites[0].at;
    f.runEnd().swipe('left');
    const cueB = f.pops.live[1].bites[0].at;
    expect(f.pops.tiles[2]).toEqual({
      run: 2,
      layers: [
        { key: 2, in: cueB },
        { key: 1, kind: 'grass', in: cueA, out: cueB },
        { key: 0, kind: 'tall grass', out: cueA, cut: cueB },
      ],
    });
    // The first run's clock and clippings go on as they were.
    expect(f.pops.live[0]).toBe(first);
    // Bites at 112 ms, and 42 ms into a run that starts at 210 ms.
    expect(3 * STEP_MS + (cueB.at - clockBase(2)) - (cueA.at - clockBase(1))).toBeCloseTo(140, 6);
  });

  it('endPops for run 1 leaves a tile that run 2 is popping', () => {
    const f = field('SgG.', '...g').swipe('right').runEnd().swipe('left');
    const tall = f.pops.tiles[2];
    f.clockEnd(1);
    expect(f.pops.tiles[2]).toBe(tall);
    expect(f.pops.tiles[1].layers).toEqual([{ key: 1 }]);
    expect(f.pops.live.map((r) => r.id)).toEqual([2]);
    f.clockEnd(2);
    expect(f.pops.tiles[2].layers).toEqual([{ key: 2 }]);
    expect(f.pops.live).toEqual([]);
    expect(f.clockEnd(2).pops).toBe(f.pops);
  });

  it('the pops of run 1 can still play when run 6 starts, on another clock', () => {
    const f = field('SG', 'GG');
    for (const dir of ['right', 'down', 'left', 'up', 'right', 'down'] as Dir[]) {
      if (f.s.run) f.runEnd();
      f.swipe(dir);
    }
    // Run 1's clock lasts 42 + 340 ms; run 6 starts at 350 ms.
    expect(f.pops.live[0].end).toBeGreaterThan(5 * STEP_MS);
    expect(f.pops.live.map((r) => r.id)).toEqual([1, 2, 3, 5, 6]); // run 4 ate nothing
    expect(new Set(f.pops.live.map((r) => r.bites[0].at.slot)).size).toBe(5);
  });
});

describe('random play on the shipped levels (AC7, AC15)', () => {
  /** A `Field` on a simulated clock: runs and pops end when their time comes. */
  class Timed extends Field {
    now = 0;
    started = new Map<number, number>();

    /** The value of clock `slot`: the latest run started on it, stopped at its end. */
    clock(slot: number): number {
      let value = 0;
      for (const [id, at] of this.started) if (id % CLOCKS === slot) value = clockBase(id) + this.now - at;
      return value;
    }

    act(a: SessionAction): void {
      const before = this.pops;
      this.dispatch(a).render();
      const run = this.s.run;
      if (run && run.id !== before.last?.id) {
        this.started.set(run.id, this.now);
        const eaten = run.bites.map((k) => run.from + ((run.to - run.from) / run.cells) * (k + 1));
        const touched = this.s.game.failed ? [...eaten, run.to] : eaten;
        for (const p of this.s.game.cells.keys()) {
          if (!touched.includes(p)) expect(this.pops.tiles[p]).toBe(before.tiles[p]);
          else expect(this.pops.tiles[p].run).toBe(run.id);
        }
      }
      this.check();
    }

    /** Let `ms` pass; run ends and pop ends happen on time and in order. */
    wait(ms: number): void {
      const until = this.now + ms;
      for (;;) {
        const { run } = this.s;
        const ends = this.pops.live.map((r) => ({ at: this.started.get(r.id)! + r.end, id: r.id, pop: true }));
        if (run) ends.push({ at: this.started.get(run.id)! + run.cells * STEP_MS, id: run.id, pop: false });
        ends.sort((a, b) => a.at - b.at);
        if (ends.length === 0 || ends[0].at > until) break;
        this.now = ends[0].at;
        if (ends[0].pop) this.clockEnd(ends[0].id);
        else this.act({ type: 'runEnd', runId: ends[0].id });
        this.check();
      }
      this.now = until;
    }

    /** No two live runs share a clock, and every tile shows exactly one picture that is not on its way out. */
    check(): void {
      const slots = this.pops.live.map((r) => r.id % CLOCKS);
      for (const r of this.pops.live) for (const b of r.bites) expect(b.at.slot).toBe(r.id % CLOCKS);
      expect(new Set(slots).size).toBe(slots.length);
      const past = (c: TileLayer['in']) => c !== undefined && this.clock(c.slot) >= c.at;
      for (const tile of Object.values(this.pops.tiles)) {
        const whole = tile.layers.filter((l) => (!l.in || past(l.in)) && !past(l.out) && !past(l.cut));
        expect(whole).toHaveLength(1);
        expect(new Set(tile.layers.map((l) => l.key)).size).toBe(tile.layers.length);
      }
    }

    finish(): void {
      this.wait(5_000);
      expect(this.s.run).toBeNull();
      expect(this.pops.live).toEqual([]);
      for (const tile of Object.values(this.pops.tiles)) expect(tile.layers).toEqual([{ key: tile.layers[0].key }]);
    }

    /** The swipes that would move a sheep now. */
    moves(): { sheep: number; dir: Dir }[] {
      return this.s.game.sheep.flatMap((_, sheep) =>
        DIRS.filter((dir) => slide(this.s.game, sheep, dir).moved).map((dir) => ({ sheep, dir })),
      );
    }
  }

  const levelArb = fc.integer({ min: 0, max: LEVELS.length - 1 });

  it('any mix of swipes, undo, restart and waits', () => {
    const stepArb = fc.record({
      type: fc.constantFrom('swipe', 'swipe', 'swipe', 'swipe', 'undo', 'restart'),
      sheep: fc.integer({ min: 0, max: 1 }),
      dir: fc.constantFrom(...DIRS),
      wait: fc.integer({ min: 0, max: 200 }),
    });
    fc.assert(
      fc.property(levelArb, fc.array(stepArb, { maxLength: 25 }), (n, steps) => {
        const f = new Timed(LEVELS[n]);
        for (const { type, sheep, dir, wait } of steps) {
          if (type === 'swipe') f.act({ type, sheep: sheep % f.s.game.sheep.length, dir });
          else {
            f.act({ type: type as 'undo' | 'restart' });
            expect(f.pops.live).toEqual([]);
            expect(popping(f.pops)).toEqual([]);
          }
          f.wait(wait);
        }
        f.finish();
      }),
      { numRuns: 200 },
    );
  });

  it('the fastest play the session allows: a swipe waiting at every run end', () => {
    fc.assert(
      fc.property(levelArb, fc.array(fc.nat(), { minLength: 1, maxLength: 25 }), (n, picks) => {
        const f = new Timed(LEVELS[n]);
        for (const pick of picks) {
          const moves = f.moves();
          if (moves.length === 0) break;
          f.act({ type: 'swipe', ...moves[pick % moves.length] });
          // The first swipe starts a run; each later one waits for the run before it to end.
          if (f.s.queued) f.wait(f.started.get(f.s.run!.id)! + f.s.run!.cells * STEP_MS - f.now);
        }
        f.finish();
      }),
      { numRuns: 200 },
    );
  });
});

describe('who and what pops (AC12, AC14, AC17)', () => {
  it('two sheep: a run by sheep 1 pops only cells on its own path', () => {
    const f = field('Sgg.', '....', 'Sg.G').swipe('right', 1);
    expect(popping(f.pops)).toEqual([9, 11]);
    expect(f.pops.live[0].bites.map((b) => b.p)).toEqual([9, 11]);
  });

  it('a fatal flowerbed is cut to trampled as the sheep arrives, with no shrink and no clippings', () => {
    const f = field('Sg.f').swipe('right');
    expect(f.s.game.failed).toBe(true);
    const cue = f.pops.tiles[3].layers[0].in!;
    expect(cue.at - clockBase(1)).toBeCloseTo((3 - 0.4) * 70, 6);
    expect(f.pops.tiles[3].layers).toEqual([
      { key: 1, in: cue },
      { key: 0, kind: 'flowerbed', cut: cue },
    ]);
    expect(f.pops.live[0].bites.map((b) => b.p)).toEqual([1]);
    // The run's clock lasts past the change, also when nothing was eaten.
    expect(clockBase(1) + f.pops.live[0].end).toBeGreaterThan(cue.at);
    f.runEnd();
    expect(f.pops.tiles[3].layers).toHaveLength(2);
    f.dispatch({ type: 'undo' }).render();
    expect(f.pops.tiles[3].layers).toEqual([{ key: 0 }]);

    const bare = field('S.f', 'g..').swipe('right');
    expect(bare.pops.live).toHaveLength(1);
    expect(bare.pops.live[0].bites).toEqual([]);
    expect(bare.runEnd().clockEnd(1).pops.tiles[2].layers).toEqual([{ key: 1 }]);
  });

  it('enabled false (Reduce Motion): no tiles and no live run, and nothing to update', () => {
    const f = field('SgG', '..g');
    f.over = { enabled: false };
    const start = f.pops;
    expect(f.swipe('right').pops).toBe(start);
    expect(f.runEnd().swipe('left').pops).toBe(start);
    expect(start.tiles).toEqual({});
    expect(start.live).toEqual([]);

    const mid = field('SgG', '..g').swipe('right');
    mid.over = { enabled: false };
    mid.render();
    expect(mid.pops.tiles).toEqual({});
    expect(mid.pops.live).toEqual([]);
  });
});

describe('resize, paddock change and mounting (AC8)', () => {
  it.each([
    ['resize', { cell: 60 }],
    ['paddock change', { paddock: 'autumn' }],
  ] as [string, Partial<PopsInput>][])('%s mid-run settles every tile on the committed picture and replays nothing', (_, over) => {
    const f = field('SG.', '..g').swipe('right');
    f.over = over;
    f.render();
    expect(f.pops.live).toEqual([]);
    expect(f.pops.tiles).toEqual({ 1: { run: 1, layers: [{ key: 1 }] } });
    expect(f.pops).toMatchObject(over);
    const settled = f.pops;
    expect(f.render().pops).toBe(settled);
    expect(f.runEnd().pops).toBe(settled);
    // The next run pops as usual, with new keys.
    f.swipe('left');
    expect(f.keys(1)).toEqual([2, 1]);
  });

  it('a board mounted during a run is settled and does not play it', () => {
    const s = sessionReducer(initialSession(level(['SgG', '..g'])), { type: 'swipe', sheep: 0, dir: 'right' });
    const mounted = startPops(input(s));
    expect(mounted.tiles).toEqual({});
    expect(mounted.live).toEqual([]);
    expect(advancePops(mounted, input(s))).toBe(mounted);
  });
});
