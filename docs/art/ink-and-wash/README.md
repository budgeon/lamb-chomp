# Ink and wash: the final art style (D10)

- `play-screen.png`: the approved play screen, Field 97 (`w5-17`) after three moves, 390 x 844 at 2x.
- `parts.png`: the seven tiles, the sheep (thin, half full, full, chewing), and all nine shop looks.
- `ink_gen.py`: draws both. `python3 ink_gen.py` writes `Ink.dc.html` and `InkParts.dc.html` here. All colours, tiles, sheep, fences and landscape are defined in it. No dependencies.
- `export_tiles.py`: hands the 32 board tile drawings to the export command below.

## Exporting the board tiles

The app's tile pictures, `assets/tiles/*.png`, are exported from `ink_gen.py`. Rebuild them with:

```
npm run art:tiles
```

It needs Python 3 and Google Chrome (set `CHROME_PATH` if Chrome is not in `/Applications`), and takes a few seconds. It also writes `assets/tiles/manifest.json`, which records checksums of the scripts and of every picture.

**Any edit to `ink_gen.py`, `export_tiles.py` or `scripts/export-tiles.ts` needs a re-export**, even one that does not touch the tiles. Jest fails until the pictures and manifest are rebuilt and committed. Never edit the PNGs by hand. CI does not need Python or Chrome.

## Changes since approval

`play-screen.png` and `parts.png` stay unchanged as the approved record. Two things were changed in `ink_gen.py` afterwards, both approved by the owner on 21 Dec 2026:

- Tall grass seed heads are slightly shorter, so they cover at most 20% of the cell above.
- The dark blade colour in Moonlit Pasture is lighter (`#17595f` became `#1b6066`), so Black Sheep wool stands out on it.

Only the tiles are exported so far. The sheep, fences and screens here are still design references.
