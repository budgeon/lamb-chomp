"""Prints the page as JSON for scripts/export-page.ts: 5 SVG bodies in points, and the flat colours that
continue them. Run it through `npm run art:page`, not by hand. No dependencies."""
import json
import ink_gen as ink
import page

def drawings():
    o = {'page-sky': page.sky(), 'page-sun': page.sun(), 'page-trees': page.trees(),
         'page-shade': page.shade(), 'page-foreground': page.foreground()}
    # merge() turns the script's <pen> elements into paths. Without it the ink lines are missing.
    return {name: ink.merge(body) for name, body in o.items()}

def signatures():
    return dict(fills=dict(skyTop=page.sky_top(), meadow=page.MEADOW, shade=page.SHADE, ground=page.GROUND))

if __name__ == '__main__':
    print(json.dumps(dict(drawings=drawings(), signatures=signatures())))
