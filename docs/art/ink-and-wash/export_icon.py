"""Prints the icons and the splash picture as JSON for scripts/export-icon.ts: 8 SVG bodies in points, and the
colours and eye places the tests measure. Run it through `npm run art:icon`, not by hand. No dependencies."""
import json
import ink_gen as ink
import icon

def drawings():
    # merge() turns the script's <pen> elements into paths. Without it the ink lines are missing.
    return {name: ink.merge(body) for name, body in icon.pictures().items()}

def signatures():
    return dict(wool=icon.F['w'], ink=ink.INK, face=icon.F['face'], ear=icon.F['ear'],
                backgrounds=[icon.YELLOW, icon.YELLOW_LOW, icon.YELLOW_HIGH],
                eyes=icon.eyes(), eyeRadius=icon.EYE_RADIUS)

if __name__ == '__main__':
    print(json.dumps(dict(drawings=drawings(), signatures=signatures())))
