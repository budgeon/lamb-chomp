"""Prints the panels, swashes, stars, icons and lines as JSON for scripts/export-ui.ts: 69 SVG bodies in points,
and the panels' colours. Run it through `npm run art:ui`, not by hand. No dependencies."""
import json
import ink_gen as ink
import ui

def drawings():
    # merge() turns the script's <pen> elements into paths. Without it the ink lines are missing.
    return {name: ink.merge(body) for name, body in ui.parts().items()}

def signatures():
    return dict(panels={name: dict(fill=p['colours'][0], line=p.get('ink', ink.INK)) for name, p in ui.PANELS.items()})

if __name__ == '__main__':
    print(json.dumps(dict(drawings=drawings(), signatures=signatures())))
