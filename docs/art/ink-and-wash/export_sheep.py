"""Prints the sheep as JSON for scripts/export-sheep.ts: 31 SVG bodies, the colours the tests measure
against, and the point each head turns about. Run it through `npm run art:sheep`, not by hand. No dependencies."""
import json
import ink_gen as ink

FLEECES = dict(classic=ink.FL['classic'], black=ink.FL['black'], golden=ink.FL['gold'])

def drawings():
    """Name -> SVG body. A body draws one cell as 0..100 units and may reach a little outside it."""
    o = {'ring': ink.ring()}
    for size in ink.HEADS:
        o[f'shadow-{size}'] = ink.sheep_shadow(size)
        for name, fleece in FLEECES.items():
            o[f'{name}-{size}-body'] = ink.sheep_body(fleece, size)
            o[f'{name}-{size}-head'] = ink.sheep_head(fleece, size)
            o[f'{name}-{size}-munch'] = ink.sheep_head(fleece, size, True)
    # merge() turns the script's <pen> elements into paths. Without it the ink lines are missing.
    return {name: ink.merge(body) for name, body in o.items()}

def signatures():
    return dict(wools={f'skin-{name}': fleece['w'] for name, fleece in FLEECES.items()},
                ring=dict(yellow=ink.RING, ink=ink.INK))

def heads():
    """Centre of each head, in % of the cell."""
    return {size: [x, y] for size, (x, y, _scale, _tilt) in ink.HEADS.items()}

if __name__ == '__main__':
    print(json.dumps(dict(drawings=drawings(), signatures=signatures(), heads=heads())))
