"""Prints the board tiles as JSON for scripts/export-tiles.ts: 32 SVG bodies plus the colours the
readability test measures against. Run it through `npm run art:tiles`, not by hand. No dependencies."""
import json
import ink_gen as ink

PADDOCKS = dict(summer=ink.SUMMER, autumn=ink.AUTUMN, moonlit=ink.MOON)
SOIL_EXTRAS = ('', 'hoof', '', 'stub')

def drawings():
    """Name -> SVG body. A body draws one cell as 0..100 units and may reach a little outside it."""
    o = {}
    for name, p in PADDOCKS.items():
        for i in range(3): o[f'{name}-grass-{i}'] = ink.grass(p, 30 + i)
        for i in range(2): o[f'{name}-tall-{i}'] = ink.tall(p, 60 + i)
        for i, extra in enumerate(SOIL_EXTRAS): o[f'{name}-soil-{i}'] = ink.soil(p, i + 1, extra)
    # Pieces are transparent around the drawing: the app lays them over soil-0.
    o.update({'rock-0': ink.rock(0), 'rock-1': ink.rock(1), 'mud': ink.mud(), 'flowerbed': ink.bed(), 'trampled-flowerbed': ink.bed(True)})
    # merge() turns the script's <pen> elements into paths. Without it the ink lines are missing.
    return {name: ink.merge(body) for name, body in o.items()}

def signatures():
    o = {name: dict(grass=p['g'], tall=p['gd'], soil=p['s'], paper=p['gap']) for name, p in PADDOCKS.items()}
    # Copies of literals inside rock(), mud() and poppy(). The readability test checks they are in the pictures.
    o['shared'] = dict(rock='#aebdc4', mud='#4b2d22', flowerbed=['#ee4430', '#ff6a45'])
    return o

if __name__ == '__main__':
    print(json.dumps(dict(drawings=drawings(), signatures=signatures())))
