"""Ink and wash: the three fences as parts that the app puts together round a grid of any size.

Everything is in points and drawn at its final size. Three kinds of part (sizes and edges: src/play/fenceArt.ts):
- strips that the app cuts to length. They run past the canvas where a cut end is hidden under a post or bush.
- strips of whole repeats at a fixed pitch, which the app only cuts between two repeats.
- stamps: posts and corner bushes.
Along a strip, 0 is its start. Across it, 0 is what the function says. `fences.png` is the approved look."""
import math
from ink_gen import INK, P, blob, daisy, dot, f, limb, pen, post, qpath, rnd, scrib, wash, woolpts

LONG = 580            # longest strip, in points
OVER = 34             # how far a drawing runs past a canvas edge it is cut at
VERGE = dict(fill='#5d9b43', edge='#2f6b3a')

def rail(a, b, at, seed, c, hi=None, w=4.6, up=False):
    """A bar from a to b, lying at y = at, or standing at x = at."""
    R = rnd(seed); n = max(3, round((b - a) / 60)); j = .6 if up else .7
    pts = [(a + (b - a) * i / n, at + R.uniform(-j, j)) for i in range(n + 1)]
    return limb([(y, x) for x, y in pts] if up else pts, w, c, seed, 2.3, .9, hi, 20)

# ---------- Timber Rail ----------
WOOD, WOOD_HI, WOOD2, WOOD2_HI = '#c48a55', '#eec48f', '#a9703f', '#d6a272'

def timber_post(seed):
    """Foot at 0,0."""
    return post(0, 0, 23, seed, 8.4) + ''.join(scrib(x, 1, .46, INK, rnd(seed + x), 2.8) for x in (-3, 4))

def timber_rails(ys, seeds):
    return ''.join(rail(-OVER, LONG + OVER, y, s, WOOD, WOOD_HI) for y, s in zip(ys, seeds))

def timber_side():
    """x = 0 is the line of the posts, y = 0 the top of the grid."""
    return rail(-4, LONG + OVER, -1.4, 7, WOOD, WOOD_HI, up=True) + rail(-2, LONG + OVER, 2.3, 17, WOOD2, WOOD2_HI, 3, up=True)

# ---------- White Picket ----------
WHITE, SHADE = '#fffdf4', '#a9c0cf'
PITCH = 10.8          # of the pickets in a row

def line(pts): return 'M' + 'L'.join(f'{f(x)} {f(y)}' for x, y in pts)

def picket(x, y, h, seed, w=7.4):
    """Foot at x, y."""
    q = w / 2; t = y - h + rnd(seed).uniform(-.8, .8)
    k = [(x - q, y), (x - q, y - h * .5), (x - q + .2, t + 4.6), (x, t), (x + q - .2, t + 4.6), (x + q, y - h * .5), (x + q, y)]
    o = P(line(k) + 'Z', WHITE) + P(line([(x + q * .2, y), (x + q * .25, t + 2), (x + q - .2, t + 4.6), (x + q, y)]) + 'Z', SHADE)
    return (o + pen(k[:4], 1.8, INK, rnd(seed), 9) + pen(k[3:], 2.1, INK, rnd(seed + 9), 9)
            + pen([(x - q, y - .3), (x, y + .3), (x + q, y - .3)], 1.5, INK, rnd(seed)))

def picket_post():
    """Foot at 0,0."""
    q = 5; t = -24; seed = 0
    k = [(-q, 0), (-q, -12), (-q, t + 5), (q, t + 5), (q, -12), (q, 0)]
    c = [(-q - 1.6, t + 6), (-q - 1.2, t + 3.4), (0, t - 1.6), (q + 1.2, t + 3.4), (q + 1.6, t + 6)]
    return (P(line(k) + 'Z', WHITE) + P(line([(.8, 0), (.8, t + 5), (q, t + 5), (q, 0)]) + 'Z', SHADE)
            + pen(k[:3], 2.2, INK, rnd(seed), 9, .5) + pen(k[3:], 2.6, INK, rnd(seed + 1), 9, .5)
            + pen([(-q, 0), (0, .5), (q, 0)], 2, INK, rnd(seed))
            + P(line(c) + 'Z', WHITE) + P(line([(0, t - 1.6), (q + 1.2, t + 3.4), (q + 1.6, t + 6), (1, t + 6)]) + 'Z', SHADE)
            + pen(c + [c[0]], 2.2, INK, rnd(seed + 2), 5, .6, raw=True))

def picket_rails():
    """y = 0 is the foot of the row."""
    return ''.join(rail(-OVER, LONG + OVER, y, s, '#e3ebee', w=3.6) for y, s in ((-12.4, 7), (-5.6, 5)))

def picket_row(n=53):
    """Picket i stands in the middle of its repeat, i * PITCH to (i + 1) * PITCH, with its foot at y = 0."""
    return ''.join(picket((i + .5) * PITCH, 0, 20, i * 7 + 3) for i in range(n))

def picket_row_tufts(n=13):
    """One tuft for every four pickets, after the second. Lies over picket_row, from the same start."""
    return ''.join(scrib((i + .5) * PITCH + 5, 1.4, .42, INK, rnd(i), 2.8) for i in range(1, n * 4, 4))

def picket_side_rail():
    """x = 0 is the line of the posts, y = 0 the top of the grid."""
    return rail(-2, LONG + OVER, 0, 3, '#cfdbe2', w=3.4, up=True)

def picket_side(seed):
    """One picket of a side, which is seen along its length: each stands in front of the last. Foot at 0,0."""
    return picket(0, 0, 17, seed, 8.6)

# ---------- Hawthorn Hedge ----------
LEAF, LEAF_DARK, LEAF_LIGHT = '#3f8a3c', '#1f5c34', '#8ccb45'
ROW_REPEAT, SIDE_REPEAT = 32, 21   # one flower or berry group

def berry(x, y): return dot(x, y, 2.5, INK) + dot(x, y, 1.8, '#e8402f') + dot(x - .6, y - .7, .5, '#fff')

def curl(x, y, rx, ry, l, seed, R): return pen(woolpts(x, y, rx, ry, 3, l, seed, 7)[:14], 1.2, INK, R, raw=True)

def bumps(a, b, at, side, size, swing):
    """Leafy edge from a to b (backwards when b < a), as (along, across) points."""
    k = round(abs(b - a) / 8.4)
    return [(a + (b - a) * (i + t) / k, at + side * abs(math.sin(math.pi * t)) * (size + swing * math.sin(i * 2.1)))
            for i in range(k) for t in (0, .25, .5, .75)]

def rim(k, R): return ''.join(pen(k[a:a + 18], 2.1, INK, R, raw=True, lo=.5) for a in range(0, len(k), 16))

def hedge_row():
    """Leaves and stems. y = 0 is the middle of the row."""
    R = rnd(3); a, b = -OVER, LONG + OVER; o = ''
    for i in range(-1, LONG // ROW_REPEAT + 2):
        x = (i + .5) * ROW_REPEAT; o += limb([(x, 11), (x + .6, 7), (x, 3)], 3, '#85502f', i + 3, 2)
    k = bumps(a, b, -7.5, -1, 2.6, 1.3) + bumps(b, a, 6.6, 1, 2.6, 1.3); o += P(qpath(k), LEAF)
    for i in range(-2, 2 * LONG // ROW_REPEAT + 3):
        x = (i + .5) * ROW_REPEAT / 2
        o += wash([(x - 11, 3), (x, 1.5), (x + 11, 3), (x + 10, 8), (x, 9), (x - 10, 8)], LEAF_DARK, op=.9, step=9)
        if i % 2: o += wash(blob(x + R.uniform(-4, 4), -5.2, R.uniform(8, 13), 2.8, R, 8, .16), LEAF_LIGHT, op=.9)
        o += curl(x + R.uniform(-4, 4), R.uniform(-1, 3), 3.4, 2.2, 1.4, i, R)
    return o + rim(k, R)

def hedge_row_blooms(n=17):
    """Lies over hedge_row. Every third repeat has three berries and no daisy.
    All keep clear of the ends of their repeat, so no corner bush cuts into them."""
    R = rnd(8); o = ''
    for i in range(n):
        x = (i + .5) * ROW_REPEAT; dx, dy = R.uniform(-6, -2), R.uniform(-5, 1)
        if i % 3 != 1: o += daisy(x + dx, dy, 5, R)
        o += berry(x + 9, R.uniform(-3, 5))
        if i % 3 == 1: o += berry(x - 3, -4) + berry(x + 3, 3)
    return o

def hedge_side():
    """Leaves. x = 0 is the middle of the side."""
    R = rnd(30); a, b = -OVER, LONG + OVER
    k = [(x, y) for y, x in bumps(a, b, 5, 1, 2.3, 1.2) + bumps(b, a, -5, -1, 2.3, 1.2)]; o = P(qpath(k), LEAF)
    for i in range(-1, LONG // SIDE_REPEAT + 2):
        y = (i + .5) * SIDE_REPEAT
        o += wash([(1.5, y - 11), (6, y - 10), (6.6, y), (6, y + 11), (1.5, y + 10), (2.6, y)], LEAF_DARK, op=.9, step=8)
        o += wash(blob(-2.8, y + R.uniform(-3, 3), 2.6, 7, R, 8, .16), LEAF_LIGHT, op=.9) + curl(R.uniform(-2, 2), y + 7, 2.8, 2.2, 1.3, i, R)
    return o + rim(k, R)

def hedge_side_blooms(n=26):
    """Lies over hedge_side. A daisy in every third repeat, a berry in the others."""
    R = rnd(31); o = ''
    for i in range(n):
        y = (i + .5) * SIDE_REPEAT
        o += daisy(R.uniform(-1.6, 1.6), y, 4.8, R) if i % 3 == 1 else berry(R.uniform(-3, 3), y + R.uniform(-3, 3))
    return o

def bush(x, y, seed, rx=8.8, ry=10.4):
    R = rnd(seed); q = woolpts(x, y, rx, ry, 8, 2.1, seed, 6); o = P(qpath(q), LEAF)
    o += wash([(x - rx * .85, y + ry * .25), (x - rx * .2, y + ry * .45), (x + rx * .6, y + ry * .1), (x + rx * .95, y), (x + rx * .75, y + ry * .8), (x, y + ry * .98), (x - rx * .7, y + ry * .8)], LEAF_DARK, op=.9, step=8)
    o += wash([(x - rx * .7, y - ry * .35), (x - rx * .1, y - ry * .8), (x + rx * .5, y - ry * .6), (x + rx * .1, y - ry * .25), (x - rx * .4, y - ry * .05)], LEAF_LIGHT, op=.9, step=8)
    o += pen(q + q[:3], 2.1, INK, R, raw=True, lo=.6)
    return o + curl(x + R.uniform(-.5, .5) * rx, y + R.uniform(-.2, .4) * ry, 3, 2, 1.3, seed, R)

def hedge_corner(at, seed, flower, flower_seed, fruit):
    """0,0 is the corner of the grid."""
    return bush(*at, seed) + daisy(*flower, 5.4, rnd(flower_seed)) + berry(*fruit)

def parts():
    o = {f'timber-post-{i}': timber_post(100 + i) for i in range(3)}
    o.update({
        'timber-rails-back': timber_rails((-16.5, -7.5), (23, 32)),    # y = 0: the top of the grid
        'timber-rails-front': timber_rails((7.5, 16), (43, 2)),        # y = 0: the bottom of the grid
        'timber-side': timber_side(),
        'picket-rails': picket_rails(),
        'picket-row': picket_row(),
        'picket-row-tufts': picket_row_tufts(),
        'picket-side-rail': picket_side_rail(),
        **{f'picket-side-{i}': picket_side(5 * i) for i in range(3)},
        'picket-side-tuft': scrib(0, 0, .4, INK, rnd(2), 2.8),
        'picket-post': picket_post(),
        'hedge-row': hedge_row(),
        'hedge-row-blooms': hedge_row_blooms(),
        'hedge-side': hedge_side(),
        'hedge-side-blooms': hedge_side_blooms(),
        'hedge-corner-tl': hedge_corner((-11, -12), 50, (-9, -14), 0, (-16, -7)),
        'hedge-corner-tr': hedge_corner((11, -12), 51, (9, -14), 1, (15, -7)),
        'hedge-corner-bl': hedge_corner((-11, 12.5), 60, (-15, 10), 4, (-7, 16)),
        'hedge-corner-br': hedge_corner((11, 12.5), 61, (15, 10), 5, (7, 16)),
    })
    return o
