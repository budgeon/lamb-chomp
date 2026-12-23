# Ink and wash: the final art style (D10)

- `play-screen.png`: the approved play screen, Field 97 (`w5-17`) after three moves, 390 x 844 at 2x.
- `parts.png`: the seven tiles, the sheep (thin, half full, full, chewing), and all nine shop looks.
- `fences.png`: the approved fences, each all the way round a small paddock.
- `page-se.png` and `page-max.png`: the approved page, on an iPhone SE and a Pro Max, both at 2x.
- `ink_gen.py`: draws `play-screen.png` and `parts.png`. `python3 ink_gen.py` writes `Ink.dc.html` and `InkParts.dc.html` here. The tiles, the sheep, the pen and wash tools, and the single post, tree and cloud are defined in it. Its whole fences and landscape are only for those two pictures. No dependencies.
- `fences.py`: draws the parts of the three fences with the tools of `ink_gen.py`.
- `page.py`: draws the five pictures of the page the same way.
- `export_tiles.py`: hands the 32 board tile drawings to the export command below.
- `export_sheep.py`: does the same for the 31 sheep drawings.
- `export_fences.py`: does the same for the 23 fence drawings.
- `export_page.py`: does the same for the 5 page drawings.

## Exporting the pictures

The app's pictures in `assets/tiles/`, `assets/sheep/`, `assets/fences/` and `assets/page/` are exported from these scripts. Rebuild them with:

```
npm run art:tiles
npm run art:sheep
npm run art:fences
npm run art:page
```

All four need Python 3 and Google Chrome (set `CHROME_PATH` if Chrome is not in `/Applications`). Each also writes a `manifest.json` beside its pictures, which records checksums of the scripts and of every picture.

The sheep export has a body, a head and a closed-eye head for each fleece and size, a shadow for each size, and the selection ring. The app moves the head over the body and mirrors the sheep when it faces right. The chewing pose in `parts.png` is not exported.

The fence export has strips, posts, pickets and corners. The app cuts the strips to length and puts the parts together round a grid of any size (`src/play/fenceArt.ts`). The page export has the sky with its hills, the sun, the trees, the edge of the darker meadow and the foreground (`src/play/pageArt.ts`). Both are drawn in points at their final size and are never stretched.

**Any edit to `ink_gen.py` or `scripts/artExport.ts` needs all four exports**, even one that changes no drawing. Other edits need one:

| Edited file | Export |
|---|---|
| `export_tiles.py`, `scripts/export-tiles.ts` | `art:tiles` |
| `export_sheep.py`, `scripts/export-sheep.ts` | `art:sheep` |
| `fences.py`, `export_fences.py`, `scripts/export-fences.ts` | `art:fences` |
| `page.py`, `export_page.py`, `scripts/export-page.ts` | `art:page` |

The size of each fence and page picture is set in `src/play/fenceArt.ts` and `src/play/pageArt.ts`. A change there needs that export too. Jest fails until the pictures and manifest are rebuilt and committed. Never edit the PNGs by hand. CI does not need Python or Chrome.

## Changes since approval

`play-screen.png` and `parts.png` stay unchanged as the approved record. Three drawings were changed in `ink_gen.py` afterwards, all approved by the owner (the first two on 21 Dec 2026, the third on 22 Dec 2026):

- Tall grass seed heads are slightly shorter, so they cover at most 20% of the cell above.
- The dark blade colour in Moonlit Pasture is lighter (`#17595f` became `#1b6066`), so Black Sheep wool stands out on it.
- Black Sheep wool is slightly darker (`#3b3f5c` became `#363a55`), so it stands out on the tall grass of Moonlit Pasture and Autumn Field (#50).

The fences and page differ from `play-screen.png`, and the owner approved them from `fences.png`, `page-se.png` and `page-max.png` on 22 Dec 2026: the sun is smaller and beside the move counts, there is one group of trees, there are no birds or robin, and the title is plain dark ink.

The built page differs slightly from `page-se.png` and `page-max.png`. The star targets and best result use the darkest ink, so they are easier to read. The sky and meadow bands keep one shape and are cropped to the phone, so they run a little differently.

The tiles, sheep, fences and page are exported. The lettering and buttons in `play-screen.png` are still design references.
