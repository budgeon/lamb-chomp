/// <reference types="jest" />
/**
 * Sheep size and side (AC2, AC3, AC4), always through the real reducer.
 */
import * as fc from 'fast-check';

import { DIRS, LEVELS, isCleared, parseLevel, solve } from '../../game';
import type { Dir, Level, Move } from '../../game';
import { levelById } from '../../game/__testutils__/levels';
import { initialSession, sessionReducer } from '../session';
import type { Session } from '../session';
import { sheepPoses } from '../sheepPose';
import type { SheepPose, SheepSize, Side } from '../sheepPose';

function level(rows: string[]): Level {
  return { id: 'synthetic', rows, par: 1 };
}

const swipe = (s: Session, dir: Dir, sheep = 0) => sessionReducer(s, { type: 'swipe', sheep, dir });
const finish = (s: Session) => (s.run ? sessionReducer(s, { type: 'runEnd', runId: s.run.id }) : s);
const undo = (s: Session) => sessionReducer(s, { type: 'undo' });
const restart = (s: Session) => sessionReducer(s, { type: 'restart' });
const move = (s: Session, dir: Dir, sheep = 0) => finish(swipe(s, dir, sheep));
const sides = (s: Session): Side[] => sheepPoses(s).map((p) => p.side);
const sizes = (s: Session): SheepSize[] => sheepPoses(s).map((p) => p.size);

describe('side (AC2)', () => {
  // Open pasture with enough grass that none of these moves clears it.
  const OPEN = level(['g....', '..S..', '....g', '.g...']);

  it('starts left; a left run is as drawn, a right run mirrored, from the frame the run starts', () => {
    const s = initialSession(OPEN);
    expect(sides(s)).toEqual(['left']);
    const right = swipe(s, 'right');
    expect(right.run).not.toBeNull();
    expect(sides(right)).toEqual(['right']);
    expect(sides(finish(right))).toEqual(['right']);
    expect(sides(swipe(finish(right), 'left'))).toEqual(['left']);
  });

  it('up and down keep the side last faced, both ways', () => {
    const right = move(initialSession(OPEN), 'right');
    const rightUp = swipe(right, 'up');
    expect(rightUp.run).not.toBeNull();
    expect(sides(rightUp)).toEqual(['right']);
    const rightDown = swipe(finish(rightUp), 'down');
    expect(rightDown.run).not.toBeNull();
    expect(sides(rightDown)).toEqual(['right']);

    const left = move(initialSession(OPEN), 'left');
    const leftUp = swipe(left, 'up');
    expect(leftUp.run).not.toBeNull();
    expect(sides(leftUp)).toEqual(['left']);
    expect(sides(swipe(initialSession(OPEN), 'up'))).toEqual(['left']);
  });

  it('two sheep keep separate sides', () => {
    let s = initialSession(level(['S...g', '.....', 'S...g', 'ggggg']));
    expect(sides(s)).toEqual(['left', 'left']);
    s = move(s, 'right', 1);
    expect(sides(s)).toEqual(['left', 'right']);
    s = move(s, 'right', 0);
    expect(sides(s)).toEqual(['right', 'right']);
    s = move(s, 'left', 1);
    expect(sides(s)).toEqual(['right', 'left']);
  });

  it('a buffered swipe turns the sheep only when it is applied', () => {
    const running = swipe(initialSession(OPEN), 'right');
    const buffered = swipe(running, 'left');
    expect(buffered.queued).toBe('left');
    expect(sides(buffered)).toEqual(['right']);
    const applied = finish(buffered);
    expect(applied.run).not.toBeNull();
    expect(sides(applied)).toEqual(['left']);
  });

  it('a blocked swipe changes nothing', () => {
    const s = initialSession(level(['.S#', 'g..']));
    const blocked = swipe(s, 'right');
    expect(blocked.run).toBeNull();
    expect(sheepPoses(blocked)).toEqual(sheepPoses(s));

    // Facing right, then blocked by the rock on the left.
    const t = move(move(initialSession(level(['..#.', 'S...', 'gggg'])), 'right'), 'up');
    const blockedLeft = swipe(t, 'left');
    expect(blockedLeft.run).toBeNull();
    expect(sides(blockedLeft)).toEqual(['right']);
  });

  it('undo gives the earlier side, also mid-run; restart gives left', () => {
    const a = move(initialSession(OPEN), 'right');
    const b = move(a, 'up');
    const c = swipe(b, 'left');
    expect(sides(c)).toEqual(['left']);
    const u1 = undo(c); // mid-run
    expect(sides(u1)).toEqual(['right']);
    const u2 = undo(u1);
    expect(sides(u2)).toEqual(['right']);
    expect(sides(undo(u2))).toEqual(['left']);
    expect(sides(restart(b))).toEqual(['left']);
  });
});

describe('size (AC3)', () => {
  /** One run that eats `eaten` of `total` bites, on a field with one or two sheep. */
  function afterEating(eaten: number, total: number, sheepCount: 1 | 2): Session {
    const pad = (row: string) => row.padEnd(12, '.');
    const rows = [pad(`S${'g'.repeat(eaten)}`), pad(sheepCount === 2 ? 'S' : ''), pad('g'.repeat(total - eaten))];
    const s = initialSession(level(rows));
    expect(s.start.sheep).toHaveLength(sheepCount);
    return move(s, 'right');
  }

  it.each<[eaten: number, total: number, sheepCount: 1 | 2, size: SheepSize]>([
    // One sheep, 9 bites: half full at exactly 3, full at exactly 6.
    [2, 9, 1, 'thin'],
    [3, 9, 1, 'half'],
    [4, 9, 1, 'half'],
    [5, 9, 1, 'half'],
    [6, 9, 1, 'full'],
    [7, 9, 1, 'full'],
    // 10 bites: the thresholds fall between whole bites.
    [3, 10, 1, 'thin'],
    [4, 10, 1, 'half'],
    [6, 10, 1, 'half'],
    [7, 10, 1, 'full'],
    // Two sheep, 12 bites, a fair share of 6: half full at exactly 2, full at exactly 4.
    [1, 12, 2, 'thin'],
    [2, 12, 2, 'half'],
    [3, 12, 2, 'half'],
    [4, 12, 2, 'full'],
    [5, 12, 2, 'full'],
  ])('%i of %i bites with %i sheep is %s', (eaten, total, sheepCount, size) => {
    expect(sizes(afterEating(eaten, total, sheepCount))[0]).toBe(size);
  });

  it('is per sheep: the one that ate nothing stays thin', () => {
    expect(sizes(afterEating(5, 12, 2))).toEqual(['full', 'thin']);
  });

  it('tall grass counts twice, once per pass', () => {
    // 6 bites in all, 2 of them in the one tall grass cell.
    const s = initialSession(level(['SG..', 'gggg']));
    const once = move(s, 'right');
    expect(sizes(once)).toEqual(['thin']); // 1 of 6
    const twice = move(once, 'left');
    expect(sizes(twice)).toEqual(['half']); // 2 of 6
  });

  it('leaves out the run now playing, and counts it once the run ends', () => {
    const running = swipe(initialSession(level(['Sgggg', 'g....'])), 'right');
    expect(running.run).not.toBeNull();
    expect(sizes(running)).toEqual(['thin']);
    expect(sizes(finish(running))).toEqual(['full']);
  });

  it('with a buffered swipe, the new size shows as the next run starts', () => {
    const running = swipe(initialSession(level(['Sgggg', '....g', 'g....'])), 'right');
    const next = finish(swipe(running, 'down'));
    expect(next.run).not.toBeNull();
    expect(sizes(next)).toEqual(['full']); // 4 of 6; the cell being eaten now is not counted
  });

  it('undo and restart take the size back', () => {
    const full = afterEating(6, 9, 1);
    expect(sizes(full)).toEqual(['full']);
    expect(sizes(undo(full))).toEqual(['thin']);
    expect(sizes(restart(full))).toEqual(['thin']);
  });
});

describe('undo to any depth (AC2, AC3)', () => {
  /** Independent model: bites from the runs, sides from the swipes, thresholds as fractions. */
  interface Model {
    eaten: number[];
    sides: Side[];
  }
  function posesOf(m: Model, total: number): SheepPose[] {
    return m.eaten.map((e, i) => {
      const thirds = (3 * e * m.eaten.length) / total;
      return { size: thirds >= 2 ? 'full' : thirds >= 1 ? 'half' : 'thin', side: m.sides[i] };
    });
  }

  it('property: after any swipes, undo to depth n gives the poses first seen at depth n', () => {
    const stepArb = fc.record({ sheep: fc.integer({ min: 0, max: 1 }), dir: fc.constantFrom(...DIRS) });
    fc.assert(
      fc.property(
        fc.constantFrom(...LEVELS),
        fc.array(stepArb, { minLength: 1, maxLength: 25 }),
        (lvl, steps) => {
          let s = initialSession(lvl);
          const total = s.start.grass.reduce((a, b) => a + b, 0);
          const model: Model[] = [{ eaten: s.start.sheep.map(() => 0), sides: s.start.sheep.map(() => 'left') }];
          for (const { sheep, dir } of steps) {
            const who = sheep % s.start.sheep.length;
            const running = swipe(s, dir, who);
            if (running.run) {
              const last = model[model.length - 1];
              const eaten = [...last.eaten];
              eaten[who] += running.run.bites.length;
              const facing = [...last.sides];
              if (dir === 'left' || dir === 'right') facing[who] = dir;
              model.push({ eaten, sides: facing });
            }
            s = finish(running);
            expect(sheepPoses(s)).toEqual(posesOf(model[model.length - 1], total));
          }
          for (let n = model.length - 2; n >= 0; n--) {
            s = undo(s);
            expect(s.history).toHaveLength(n);
            expect(sheepPoses(s)).toEqual(posesOf(model[n], total));
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('par solutions of all 100 fields (AC4)', () => {
  const solutions = new Map<string, Move[]>();

  beforeAll(() => {
    for (const l of LEVELS) {
      const r = solve(l);
      if (r) solutions.set(l.id, r.solution);
    }
  }, 60_000);

  /** Poses at the start and after every move of the par solution. */
  function replay(l: Level): SheepPose[][] {
    let s = initialSession(l);
    const seen = [sheepPoses(s)];
    for (const m of solutions.get(l.id)!) {
      s = move(s, m.dir, m.sheep);
      seen.push(sheepPoses(s));
    }
    expect(isCleared(s.game)).toBe(true);
    return seen;
  }

  it('covers 100 fields, each with a solution', () => {
    expect(LEVELS).toHaveLength(100);
    expect(solutions.size).toBe(100);
    expect(levelById('field-06').rows.join('').match(/S/g)).toHaveLength(2);
  });

  it('at least one sheep is full on every cleared field', () => {
    const none = LEVELS.filter((l) => {
      const seen = replay(l);
      return !seen[seen.length - 1].some((p) => p.size === 'full');
    });
    expect(none.map((l) => l.id)).toEqual([]);
  });

  it('every one-sheep field shows all three sizes, in order', () => {
    const oneSheep = LEVELS.filter((l) => parseLevel(l).sheep.length === 1);
    expect(oneSheep).toHaveLength(80);
    const wrong = oneSheep.filter((l) => {
      const shown = [...new Set(replay(l).map(([p]) => p.size))];
      return shown.join() !== 'thin,half,full';
    });
    expect(wrong.map((l) => l.id)).toEqual([]);
  });
});
