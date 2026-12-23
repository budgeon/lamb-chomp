"""Prints the fences as JSON for scripts/export-fences.ts: 23 SVG bodies in points, and the colours of the
grass under the fence. Run it through `npm run art:fences`, not by hand. No dependencies."""
import json
import fences
import ink_gen as ink

def drawings():
    # merge() turns the script's <pen> elements into paths. Without it the ink lines are missing.
    return {name: ink.merge(body) for name, body in fences.parts().items()}

def signatures():
    # The app draws the verge as a plain view, with a darker rim as wash() would give it.
    v = fences.VERGE
    return dict(verge=dict(fill=v['fill'], edge=ink.mix(v['fill'], v['edge'], .7)))

if __name__ == '__main__':
    print(json.dumps(dict(drawings=drawings(), signatures=signatures())))
