# Ink and wash: the final art style (D10)

- `play-screen.png`: the approved play screen, Field 97 (`w5-17`) after three moves, 390 x 844 at 2x.
- `parts.png`: the seven tiles, the sheep (thin, half full, full, chewing), and all nine shop looks.
- `fences.png`: the approved fences, each all the way round a small paddock.
- `page-se.png` and `page-max.png`: the approved page, on an iPhone SE and a Pro Max, both at 2x.
- `screens-*.png`: the approved lettering, buttons and screens, at 2x. `-se` is an iPhone SE and `-max` a Pro Max. Scores, coins and field numbers are samples.
  - `screens-field-se.png`, `screens-field-max.png`: playing.
  - `screens-start-se.png`: before the first move, with both buttons disabled.
  - `screens-failed-se.png`: flowers trampled.
  - `screens-xxxl-se.png`: field 100 at iOS text size XXXL.
  - `screens-cleared-se.png`: the cleared card.
  - `screens-list-se.png`, `screens-list-max.png`: the field list.
  - `screens-shop-se.png`, `screens-confirm-se.png`: the Shop, and its card before buying.
- `icon-sizes.png`: the approved app icon at 60, 40, 29 and 20 pt, at 2x and at 3x, with iOS's rounded corners, on a light and a dark wallpaper.
- `splash-se.png` and `splash-max.png`: the approved splash screen, on an iPhone SE at 2x and a Pro Max at 3x. These three pictures are put together from the exported files by `npm run art:icon`. They are not screenshots.
- `ink_gen.py`: draws `play-screen.png` and `parts.png`. `python3 ink_gen.py` writes `Ink.dc.html` and `InkParts.dc.html` here. The tiles, the sheep, the pen and wash tools, and the single post, tree and cloud are defined in it. Its whole fences and landscape are only for those two pictures. No dependencies.
- `fences.py`: draws the parts of the three fences with the tools of `ink_gen.py`.
- `page.py`: draws the five pictures of the page the same way.
- `ui.py`: draws the panels (buttons, tiles, cards, Shop rows), the brush strokes behind headings, stars, icons and lines. It uses one tool of `page.py`.
- `icon.py`: draws the app icon with its dark and tinted versions, the Android icons, the favicon and the splash picture. It uses only `ink_gen.py`.
- `export_tiles.py`: hands the 32 board tile drawings to the export command below.
- `export_sheep.py`: does the same for the 31 sheep drawings.
- `export_fences.py`: does the same for the 23 fence drawings.
- `export_page.py`: does the same for the 5 page drawings.
- `export_ui.py`: does the same for the 69 drawings of `ui.py`.
- `export_icon.py`: does the same for the 8 drawings of `icon.py`.

## Exporting the pictures

The app's pictures in `assets/tiles/`, `assets/sheep/`, `assets/fences/`, `assets/page/`, `assets/ui/` and `assets/icon/` are exported from these scripts. Rebuild them with:

```
npm run art:tiles
npm run art:sheep
npm run art:fences
npm run art:page
npm run art:ui
npm run art:icon
```

All six need Python 3 and Google Chrome (set `CHROME_PATH` if Chrome is not in `/Applications`). Each also writes a `manifest.json` beside its pictures, which records checksums of the scripts and of every picture.

The sheep export has a body, a head and a closed-eye head for each fleece and size, a shadow for each size, and the selection ring. The app moves the head over the body and mirrors the sheep when it faces right. The chewing pose in `parts.png` is not exported.

The fence export has strips, posts, pickets and corners. The app cuts the strips to length and puts the parts together round a grid of any size (`src/play/fenceArt.ts`). The page export has the sky with its hills, the sun, the trees, the edge of the darker meadow and the foreground (`src/play/pageArt.ts`). Both are drawn in points at their final size and are never stretched.

The UI export has four quarters for each of 11 panels. The app cuts them where they meet, so a panel of any size is never stretched (`src/play/uiArt.ts`). Lettering is not exported: it is live text in the two fonts of `assets/fonts/`, where their licences are too.

The icon export keeps one file per drawing, at the scale its use needs, because `app.json` takes one picture for each use. The three iOS icons and the Android background are written without an alpha channel. A changed icon or splash needs a new native build and a store release: an over-the-air update cannot change them.

**Any edit to `ink_gen.py` or `scripts/artExport.ts` needs all six exports**, even one that changes no drawing. `page.py` is a source of two. Other edits need one:

| Edited file | Export |
|---|---|
| `export_tiles.py`, `scripts/export-tiles.ts` | `art:tiles` |
| `export_sheep.py`, `scripts/export-sheep.ts` | `art:sheep` |
| `fences.py`, `export_fences.py`, `scripts/export-fences.ts` | `art:fences` |
| `page.py` | `art:page` and `art:ui` |
| `export_page.py`, `scripts/export-page.ts` | `art:page` |
| `ui.py`, `export_ui.py`, `scripts/export-ui.ts` | `art:ui` |
| `icon.py`, `export_icon.py`, `scripts/export-icon.ts`, `scripts/iconArt.ts` | `art:icon` |

The size of each fence, page and UI picture is set in `src/play/fenceArt.ts`, `src/play/pageArt.ts` and `src/play/uiArt.ts`. A change there needs that export too. The canvas and scale of each icon and splash picture are in `scripts/iconArt.ts`. Jest fails until the pictures and manifest are rebuilt and committed. Never edit the PNGs by hand. CI does not need Python or Chrome.

## Changes since approval

`play-screen.png` and `parts.png` stay unchanged as the approved record. Three drawings were changed in `ink_gen.py` afterwards, all approved by the owner (the first two on 21 Dec 2026, the third on 22 Dec 2026):

- Tall grass seed heads are slightly shorter, so they cover at most 20% of the cell above.
- The dark blade colour in Moonlit Pasture is lighter (`#17595f` became `#1b6066`), so Black Sheep wool stands out on it.
- Black Sheep wool is slightly darker (`#3b3f5c` became `#363a55`), so it stands out on the tall grass of Moonlit Pasture and Autumn Field (#50).

The fences and page differ from `play-screen.png`, and the owner approved them from `fences.png`, `page-se.png` and `page-max.png` on 22 Dec 2026: the sun is smaller and beside the move counts, there is one group of trees, there are no birds or robin, and the title is plain dark ink.

The built page differs slightly from `page-se.png` and `page-max.png`. The star targets and best result use the darkest ink, so they are easier to read. The sky and meadow bands keep one shape and are cropped to the phone, so they run a little differently.

The built screens differ slightly from the `screens-*.png` pictures, which the owner approved on 22 Dec 2026:

- Every tile of a kind has the same outline, and outlines are tidier.
- Disabled buttons and locked tiles have a lighter edge wash, so their text is easier to read.
- Hints are 15 pt instead of 15.5, to leave the paddock enough room at large text sizes.
- Unselected Shop tabs have a thinner outline, so the selected one differs in more than colour.
- At XXXL the move counts and the text on Undo and Restart grow more than in `screens-xxxl-se.png`.

MOVES and SHEPHERD'S BEST are in capitals, not in small letters as in `play-screen.png`.
