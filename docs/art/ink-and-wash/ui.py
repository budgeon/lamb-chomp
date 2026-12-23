"""Ink and wash: panels, heading swashes, stars, icons and lines for the app's screens. Units are points.

A panel is four pictures, one for each corner, with long straight arms. The app cuts them where they meet in
the middle, so any width works and nothing is stretched. For that, an arm depends only on the distance from
its corner, and two neighbours share it: they have the same line and washes at every place a cut can fall.
The corners are drawn freely. The canvas of every picture is in src/play/uiArt.ts."""
import math
import ink_gen as ink
from ink_gen import INK, P, blob, mix, pen, rnd, wash
from page import line

OVER = 30           # how far an arm runs past the edge it is cut at
M = 1.5             # from the edge of a panel to the middle of its line
STEP = 5            # between two points of an arm

# Fill, lower wash, edge wash, and how much of the edge wash's colour shows. The dull panels carry softer text,
# which is too weak on a full edge wash.
CREAM = ('#fff8e6', '#dcebe4', '#9cc4c4', .9)
BUTTER = ('#ffd23f', '#f7b82e', '#dc8f1d', .9)
DULL = ('#cfdcd0', '#bccdc2', '#8fa99c', .75)
LOCKED = ('#c3d6cb', '#b3c9bd', '#8fae9f', .75)
CARD = ('#fff8e6', '#f3e6c4', '#c9b98a', .9)
ROW = ('#fffaf0', '#eef0dc', '#bccdb4', .9)

# Arm width and height, corner radius, and how high the lower wash stands.
BUTTON = dict(arm=(256, 32), r=12.5, low=15)
TILE = dict(arm=(124, 124), r=12.5, low=29)
BIG = dict(arm=(280, 224), r=18, low=34)
WIDE = dict(arm=(280, 48), r=12.5, low=21)
PILL = dict(arm=(90, 18), r=6, low=6)

PANELS = {
    'cream': dict(BUTTON, colours=CREAM, line=2.4, seed=5),
    'butter': dict(BUTTON, colours=BUTTER, line=2.4, seed=12),
    'dull': dict(BUTTON, colours=DULL, line=2.4, seed=8),
    'thin': dict(BUTTON, colours=CREAM, line=1.6, seed=17, low=13),
    'tile-cream': dict(TILE, colours=CREAM, line=2.4, seed=67),
    'tile-butter': dict(TILE, colours=BUTTER, line=3, seed=63),
    'tile-locked': dict(TILE, colours=LOCKED, line=1.5, seed=70, ink='#5d7a70'),
    'card': dict(BIG, colours=CARD, line=2.8, seed=31),
    'row': dict(WIDE, colours=ROW, line=1.8, seed=80),
    'row-trying': dict(WIDE, colours=ROW, line=3.4, seed=81, ring='#f0a91c'),
    'pill': dict(PILL, colours=BUTTER, line=1.6, seed=33),
}

def smooth(pts):
    """An open smooth curve through the midpoints. Absolute and finely rounded, so that a piece of it depends only
    on the points beside it: ink_gen's qpath() is shorter but drifts by up to a third of a point."""
    n = lambda p: f'{p[0]:.2f} {p[1]:.2f}'
    mid = lambda a, b: ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    return n(pts[0]) + 'L' + n(mid(pts[0], pts[1])) + ''.join(f'Q{n(q)} {n(mid(q, z))}' for q, z in zip(pts[1:-1], pts[2:])) + 'L' + n(pts[-1])

def wander(R, lo, hi, every, length):
    """A slow random curve, level at each of its random heights, as a function of the distance."""
    ys = [R.uniform(lo, hi) for _ in range(int(length / every) + 3)]
    def at(d):
        i, t = divmod(d / every, 1); a, b = ys[int(i)], ys[int(i) + 1]
        return a + (b - a) * t * t * (3 - 2 * t)
    return at

class Arm:
    """One side of a panel, shared by the two corners at its ends: how the line and washes run along it."""
    def __init__(self, seed, length, width):
        R = rnd(seed); far = length + OVER
        self.at = wander(R, -.55, .55, 31, far)                  # the line's middle, inwards
        swell, grain = wander(R, .54, 1.26, 29, far), wander(R, -.07, .07, 7, far)
        self.half = lambda d: width / 2 * (swell(d) + grain(d))  # half its thickness: never under 45% of the nominal
        self.pool = wander(R, .4, 3.7, 23, far)                  # how wide the pigment pools along it
        self.low = wander(R, -1.2, 1.2, 27, far)                 # the lower wash: its upper edge
        self.foot = wander(R, 4.6, 5.8, 33, far)                 # and its lower one
        self.ring = wander(R, 1.15, 1.7, 26, far)                # half the ring's thickness

def places(start, length):
    """Where the points of an arm lie. The first two are close, so the free corner ends within half a point."""
    return [start, start + 1] + [start + 1 + STEP * i for i in range(1, int((length + OVER - start) / STEP) + 1)]

def quarter(name, corner):
    """One corner of a panel at 0,0, with its arms running into the panel."""
    p = PANELS[name]; (w, h), r, width = p['arm'], p['r'], p['line']; c, c2, edge, much = p['colours']; colour = p.get('ink', INK)
    sx, sy = (1 if corner[1] == 'l' else -1), (1 if corner[0] == 't' else -1)
    put = lambda pts: [(sx * x, sy * y) for x, y in pts]
    across = Arm(f"{p['seed']} {corner[0]}", w, width); down = Arm(f"{p['seed']} {corner[1]}", h, width)
    R = rnd(f"{p['seed']} {corner}"); e = M + r
    # Every point of the outline: its place, the direction inwards, half the line's thickness and the pool's width.
    pts = [(M + down.at(d), d, 1, 0, down.half(d), down.pool(d)) for d in places(e, h)[::-1]]
    bump, fat, deep = R.uniform(-.5, .5), R.uniform(-.1, .22), R.uniform(.6, 2.2); n = max(3, round(r / 2.5))
    for i in range(1, n):
        t = i / n; a = math.pi * (1 + t / 2); u, v = -math.cos(a), -math.sin(a); s = math.sin(math.pi * t); go = lambda f: f[0](e) * (1 - t) + f[1](e) * t
        k = r - go((down.at, across.at)) - bump * s
        pts.append((e - u * k, e - v * k, u, v, go((down.half, across.half)) + width / 2 * fat * s, go((down.pool, across.pool)) + deep * s * min(1, r / 12)))
    pts += [(d, M + across.at(d), 0, 1, across.half(d), across.pool(d)) for d in places(e, w)]
    inward = lambda by: put([(x + u * by(q, g), y + v * by(q, g)) for x, y, u, v, q, g in pts])
    far = '%d %d' % put([(w + OVER, h + OVER)])[0]
    o = P(f'M{smooth(inward(lambda q, g: 0))}L{far}Z', mix(c, edge, much)) + P(f'M{smooth(inward(lambda q, g: g))}L{far}Z', c)
    if corner[0] == 'b': o += lower_wash(p, across, put, R)
    if 'ring' in p:
        k = r - 3.6; ring = [(M + 3.6 + down.at(d), d, 1, 0, down.ring(d)) for d in places(e, h)[::-1]]
        for i in range(1, 5):
            t = i / 5; a = math.pi * (1 + t / 2); u, v = -math.cos(a), -math.sin(a); q = k - down.at(e) * (1 - t) - across.at(e) * t
            ring.append((e - u * q, e - v * q, u, v, down.ring(e) * (1 - t) + across.ring(e) * t))
        ring += [(d, M + 3.6 + across.at(d), 0, 1, across.ring(d)) for d in places(e, w)]
        o += band(put, ring, p['ring'])
    o += band(put, [q[:5] for q in pts], colour)
    # A second stroke that never quite registers, as where two pen strokes meet. It ends inside the free corner.
    a, b, off = R.uniform(-.06, .3), R.uniform(.72, 1.06), R.uniform(.2, .6) * R.choice((-1, 1)); s = []
    for i in range(6):
        t = a + (b - a) * i / 5; q = math.pi * (1 + t / 2); k = r + off * (1 - i / 2.5)
        s.append((min(e, e + math.cos(q) * k), min(e, e + math.sin(q) * k)))
    return o + pen(put(s), width * R.uniform(1, 1.3), colour, R, raw=True, lo=.12)

def band(put, pts, colour):
    """A line drawn as a closed shape: out along one side and back along the other."""
    side = lambda s: put([(x + u * q * s, y + v * q * s) for x, y, u, v, q in pts])
    return P(f'M{smooth(side(-1))}L{smooth(side(1)[::-1])}Z', colour)

def lower_wash(p, arm, put, R):
    """A see-through wash along the foot of the panel. Heights are measured from the lower edge."""
    e, low, r = M + p['r'], p['low'], p['r'] + M; x = r * .36; w = p['arm'][0]
    if p['r'] < 10: foot, scale = 2.2, .35       # a pill has no room for more
    else: foot, scale = 0, 1
    base = lambda d: foot or arm.foot(d)
    top = [(d, low + arm.low(d) * scale) for d in places(e, w)]
    end = [(e * .72, low - R.uniform(0, 1) * scale), (x + 1, low * .86), (x, low * .6), (x + R.uniform(.5, 1.5) * scale, base(e) + (low - base(e)) * .2), (e * .72, base(e))]
    d = f'M{smooth(put(top[::-1] + end + [(q, base(q)) for q in places(e, w)]))}Z'
    return P(d, p['colours'][1], fill_opacity='.6', stroke=p['colours'][1], stroke_opacity='.38', stroke_width=1.5 * scale)

def swash(width, height, ragged, dy=0):
    """The yellow behind a heading that is `width` wide. 0,0 is the left end of the text, at the middle of its height.
    The brush ends `ragged` points outside the text, never inside it."""
    R = rnd(int(width)); o = ''; near, far = ragged
    for i in range(5):
        t = i / 4 - .5; a, b, y = -R.uniform(near, far), width + R.uniform(near, far), dy + t * height * .82; w = b - a
        o += pen([(a, y + 1.5), (a + w * .33, y - 1.4), (a + w * .68, y + 1), (b, y - 1.6)], height * .38, '#ffd23f', R, 18, lo=.5)
    x, y, w = -near, dy - height / 2, width + 2 * near
    return o + wash([(x + 4, y + height * .68), (x + w * .4, y + height * .8), (x + w * .8, y + height * .62), (x + w - 5, y + height * .86), (x + w * .5, y + height * .96), (x + 8, y + height * .92)], '#f7a823', op=.6, step=24)

def star(size, on):
    """0,0 is the top left of a `size` x `size` box."""
    body = ink.star(rnd(6), '#ffcf33' if on else '#fff8e6').split('>', 1)[1].rsplit('</svg>', 1)[0]
    return f'<g transform="scale({size / 20})">{ink.merge(body)}</g>'

STROKES = dict(
    undo=[[(4, 9), (12, 8), (19, 11), (18, 18), (10, 20)], [(9, 3.5), (6, 6), (3.5, 9)], [(3.5, 9), (6.5, 12), (10, 14)]],
    restart=[[(18.5, 7), (12, 4), (5, 8), (5, 16), (12, 20.5), (19, 16.5), (20, 13)], [(19.6, 2), (19.4, 5), (19, 8)], [(19, 8), (16, 8.4), (12.6, 8)]],
    tick=[[(3, 13), (8, 19), (12, 14), (21, 3)]])

def icon(kind):
    """In a box of 21 points."""
    return f'<g transform="scale(.875)">{ink.merge("".join(pen(s, 3.4, INK, rnd(4), 4, .5) for s in STROKES[kind]))}</g>'

def strip_line():
    """The ink line under the strip of sky, y = 0. Level at both ends like the pictures of the page."""
    ys = [.6, -.9, .3, 1.2, -.4, -1, .5]
    return pen([(x, y) for x, y in line(ys)], 3, INK, rnd(41), raw=True, lo=.6)

def rule(length=504):
    """Half the line under a world's title: a thin left end, then on past the cut. y = 0 is its middle."""
    R = rnd(50); at = wander(R, -.7, .7, 62, length + OVER); swell = wander(R, .72, 1.1, 34, length + OVER)
    grow = lambda x: .2 + .8 * math.sin(math.pi / 2 * min(1, x / 110)) ** .7
    pts = [(x, at(x), 0, 1, swell(x) * grow(x)) for x in range(1, length + OVER, 7)]
    return band(lambda p: p, pts, INK)

def swatch():
    """The patch of grass behind a fleece in the Shop, in a box of 32 points."""
    return wash(blob(16, 16, 17, 17, rnd(7), 8, .05), '#7fc043', '#58a02f', 1.6)

STAR_SIZES = (12, 14, 16, 19, 22, 26, 32)

def parts():
    o = {f'{name}-{corner}': quarter(name, corner) for name in PANELS for corner in ('tl', 'tr', 'bl', 'br')}
    # The widths are those of the headings in Caveat Brush at 38, 34, 32, 32 and 26 points.
    o['swash-title'] = swash(163, 30, (5, 10), 2)
    o['swash-title-narrow'] = swash(146, 27, (5, 10), 2)
    o['swash-fields'] = swash(67, 26, (6, 12))
    o['swash-shop'] = swash(54, 26, (6, 12))
    o['swash-cleared'] = swash(118, 22, (5, 8), 1)
    for s in STAR_SIZES: o[f'star-on-{s}'] = star(s, True); o[f'star-off-{s}'] = star(s, False)
    for kind in STROKES: o[f'icon-{kind}'] = icon(kind)
    return o | {'strip-line': strip_line(), 'rule': rule(), 'swatch-sheep': swatch()}
