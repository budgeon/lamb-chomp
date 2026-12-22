# Ink and wash: the final art style (D10)

- `play-screen.png`: the approved play screen, Field 97 (`w5-17`) after three moves, 390 x 844 at 2x.
- `parts.png`: the seven tiles, the sheep (thin, half full, full, chewing), and all nine shop looks.
- `ink_gen.py`: draws both. `python3 ink_gen.py` writes `Ink.dc.html` and `InkParts.dc.html` here. All colours, tiles, sheep, fences and landscape are defined in it. No dependencies.
- `export_tiles.py`: hands the 32 board tile drawings to the export command below.
- `export_sheep.py`: does the same for the 31 sheep drawings.

## Exporting the tiles and sheep

The app's pictures, `assets/tiles/*.png` and `assets/sheep/*.png`, are exported from `ink_gen.py`. Rebuild them with:

```
npm run art:tiles
npm run art:sheep
```

Both need Python 3 and Google Chrome (set `CHROME_PATH` if Chrome is not in `/Applications`). Each also writes a `manifest.json` beside its pictures, which records checksums of the scripts and of every picture.

The sheep export has a body, a head and a closed-eye head for each fleece and size, a shadow for each size, and the selection ring. The app moves the head over the body and mirrors the sheep when it faces right. The chewing pose in `parts.png` is not exported.

**Any edit to `ink_gen.py` or `scripts/artExport.ts` needs both exports**, even one that changes no drawing. An edit to `export_tiles.py` or `scripts/export-tiles.ts` needs `art:tiles`; one to `export_sheep.py` or `scripts/export-sheep.ts` needs `art:sheep`. Jest fails until the pictures and manifest are rebuilt and committed. Never edit the PNGs by hand. CI does not need Python or Chrome.

## Changes since approval

`play-screen.png` and `parts.png` stay unchanged as the approved record. Three drawings were changed in `ink_gen.py` afterwards, all approved by the owner (the first two on 21 Dec 2026, the third on 22 Dec 2026):

- Tall grass seed heads are slightly shorter, so they cover at most 20% of the cell above.
- The dark blade colour in Moonlit Pasture is lighter (`#17595f` became `#1b6066`), so Black Sheep wool stands out on it.
- Black Sheep wool is slightly darker (`#3b3f5c` became `#363a55`), so it stands out on the tall grass of Moonlit Pasture and Autumn Field (#50).

The tiles and sheep are exported so far. The fences, page and screens here are still design references.
