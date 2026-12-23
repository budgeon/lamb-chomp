"""Ink and wash: the dawn page behind the field screen, in five pictures. Units are points.

A window wider than one picture repeats it mirrored, so every line that reaches the left or right
edge runs level there: the two halves then meet without a kink. Everything else keeps off the edges."""
import math
import ink_gen as ink
from ink_gen import INK, P, blob, cat, daisy, f, loop, mix, pen, qpath, rnd, scrib, tree, wash

WIDTH = 480         # of the pictures that go right across
SKY_TOP = -240      # the horizon is y = 0
SHADE_HEIGHT = 40
FRONT_BOTTOM = 50   # the lower edge of the buttons is y = 0
PAPER = '#d3ebe6'   # under the sky washes
MEADOW = '#8cc4a4'
GROUND = '#57a07a'
# The two blue washes that reach the top of the sky: colour and strength.
BLUES = (('#8cc9cb', .75), ('#5fb0b8', .45))
GLAZE = .8          # wash() paints a glaze at this part of its strength
SHADE = mix(MEADOW, '#7ab795', .55 * GLAZE)

def sky_top():
    """What the washes add up to at the top edge, where the flat sky colour takes over."""
    c = PAPER
    for colour, op in BLUES: c = mix(c, colour, op * GLAZE)
    return c

def line(ys, step=24):
    """A long smooth line through even heights, level for its last 22 points and past both edges."""
    a, b = 42, WIDTH - 42; n = len(ys) - 1
    ends = lambda xs, y: [(x, y) for x in xs]
    return cat(ends((-60, -30, 0, 22), ys[0]) + [(a + (b - a) * i / n, y) for i, y in enumerate(ys)]
               + ends((WIDTH - 22, WIDTH, WIDTH + 30, WIDTH + 60), ys[-1]), step=step)

def glaze(ys, c, op, to):
    """A see-through wash with one visible edge; the rest of it lies off the picture at height `to`."""
    s = line(ys, 34); m = (s[0][1] + to) / 2
    return wash(s + [(WIDTH + 90, m), (WIDTH + 60, to), (WIDTH / 2, to), (-60, to), (-90, m)], c, op=op, step=34)

def band(ys, to, c, edge, R, ew=1.8):
    """Solid colour from a line down to `to`, with an ink edge."""
    s = line(ys); d = f'M-60 {f(to)}L{f(s[0][0])} {f(s[0][1])}'
    for a, b in zip(s[1:-1], s[2:]): d += f'Q{f(a[0])} {f(a[1])} {f((a[0]+b[0])/2)} {f((a[1]+b[1])/2)}'
    d += f'L{f(s[-1][0])} {f(s[-1][1])}L{WIDTH+60} {f(to)}Z'
    return P(d, c) + (pen([(x, y + 1) for x, y in s], ew * 2, edge, R, raw=True, lo=.6) if edge else ''), s

def sky():
    """Dawn washes, two clouds and the hills, down to the first line of the meadow."""
    R = rnd(77); low = 80; high = SKY_TOP - 60
    o = P(f'M-9 {SKY_TOP-9}H{WIDTH+9}V{low}H-9Z', PAPER)
    o += glaze([-134, -121, -138, -148, -132, -124, -138], *BLUES[0], high) + glaze([-164, -172, -177, -167, -160, -166, -174], *BLUES[1], high)
    o += glaze([-104, -93, -101, -109, -98, -95, -111], '#fde0a2', .95, low) + glaze([-62, -72, -65, -57, -71, -80, -79], '#fdb98a', .75, low)
    o += glaze([-36, -41, -44, -47, -52, -54, -54], '#f99a7c', .5, low)
    o += ink.cloud(318, -122, 40, R) + ink.cloud(408, -131, 26, R)
    o += band([-23, -20, -17, -26, -20, -21, -25], low, '#a3c9cf', '#6f9fae', R, 1.6)[0]
    b, s = band([-3, -2, -1, -4, -6, -4, -3], low, '#63a598', '#3a7a7a', R); o += b
    for x, y, a, q, c in ((116, 3, 44, 6, '#a9cf7a'), (328, 5, 44, 6, '#f0d070')): o += wash(blob(x, y, a, q, R, 8, .14), c, op=.75)
    h = len(s) // 2
    o += pen(s[:h + 1], 2, INK, R, raw=True) + pen(s[h:], 1.8, INK, R, raw=True)
    return o + band([9, 11, 12, 10, 9, 11, 9], low, MEADOW, '#5d9f88', R)[0]

def sun(r=13.5):
    """The sun, its middle at 0,0."""
    R = rnd(12)
    o = wash(blob(0, 0, r * 1.48, r * 1.42, R, 14, .05), '#fff0ae', op=.85) + wash(blob(0, 0, r, r, R, 12, .03), '#ffd23f', '#f0952b', 2.2)
    o += loop(blob(0, 0, r * 1.03, r * 1.03, R, 12, .02), 2.1, INK, 8, 3, 8)
    for i in range(9):
        a = math.pi * (1.02 + i * .12); u, v = math.cos(a), math.sin(a); l = r * (.25 if i % 2 else .42); q = r * 1.25
        o += pen([(q * u, q * v), ((q + l / 2) * u + .5, (q + l / 2) * v), ((q + l) * u, (q + l) * v)], 1.8, INK, R)
    return o

def trees():
    """Three trees on the horizon. They stay below the line of text above it."""
    R = rnd(31)
    return ''.join(tree(x, y, h, R) for x, y, h in ((-31, 9, 17), (-11, 11, 21), (31, 9, 15)))

def shade():
    """The soft upper edge of the darker stretch of meadow; turned over, its lower edge."""
    s = line([15, 13, 9, 8, 13, 23, 29], 40)
    return P(qpath(s + [(WIDTH + 90, 60), (WIDTH + 60, 90), (-60, 90), (-90, 60)]), SHADE, stroke='#7ab795', stroke_opacity='.28', stroke_width=1.5)

def foreground():
    """Pale meadow, the grass behind and below the buttons, tufts and daisies."""
    R = rnd(78); low = FRONT_BOTTOM + 40
    o = band([-147, -143, -146, -150, -145, -148, -145], low, mix(MEADOW, '#b9dcbb', .9), None, R)[0]
    for x, y, a, q, c in ((106, -120, 88, 20, '#93c9a4'), (382, -104, 80, 24, '#93c9a4'), (240, -150, 115, 18, '#d9ecc0')):
        o += wash(blob(x, y, a, q, R, 11, .12), c, op=.55, step=30)
    o += band([-32, -34, -28, -31, -26, -31, -28], low, '#84c08f', '#549a78', R)[0]
    o += band([3, 2, 5, 3, 1, 4, 3], low, GROUND, '#33795f', R)[0]
    for x, s in ((51, .9), (108, 1.1), (196, .8), (266, 1.15), (354, .85), (425, 1.1)): o += scrib(x, 25 + 8 * (s > 1), s, '#123c33', R)
    for x, y in ((148, 30), (227, 36), (310, 28), (390, 35)): o += daisy(x, y, 5.6, R)
    return o
