# Game design

## Pitch

Each level is a small fenced pasture. Swipe to send a sheep running; it eats every grass tile it crosses and stops when something blocks it. Clear the field in as few runs as you can.

One-thumb play, no timers. The puzzle is the order and direction of the swipes.

## Components in v1

| Component | Level char | Behaviour |
|---|---|---|
| Bare soil | `.` | Nothing to eat. Sheep pass over it. |
| Grass | `g` | Eaten in one pass, becomes soil. |
| Tall grass | `G` | First pass makes it grass, second pass clears it. |
| Rock | `#` | Stops a run. The sheep halts on the cell before it. |
| Mud | `m` | The sheep stops on the mud cell the moment it enters. |
| Flowerbed | `f` | Entering it fails the field. Plan around it. |
| Sheep | `S` | Starts on soil. One or two per field. Sheep block each other. |

The board edge is a fence and stops a run like a rock.

## Rules in order

1. The player picks a direction (and a sheep, if there are two).
2. The sheep moves one cell at a time. Before each step: if the next cell is off the board, a rock or another sheep, the run ends.
3. On entering a cell: a flowerbed fails the field and ends the run; grass or tall grass loses one level; mud ends the run.
4. A swipe that moves the sheep zero cells is not a move and is not counted.
5. The field is cleared when no cell has grass left.

## Scoring

- Par is the minimum number of moves, computed by breadth-first search over (sheep positions, grass state). On screen it is called **Shepherd's best**; code and level data keep `par` (D7).
- Rating, with `best` = par and `moves` = moves used to clear the field (D7):
  - exactly `best`: three stars plus the shepherd's best badge;
  - up to `best + max(1, ceil(0.15 × best))`: three stars;
  - up to `best + max(3, ceil(0.40 × best))`: two stars;
  - any other clear: one star.
- Undo and solver hints do not affect the rating; only the final move count counts.
- The best result per field is kept: the star count and whether the badge was earned.

## Level format

A level is an array of equal-length strings using the characters above, plus its par. In `src/game/levels/levels.json` each level also has a permanent `id`, an optional `hint`, and an optional `world`:

```json
{ "id": "field-03", "world": 2, "par": 9, "rows": ["ggggGg","g.g#Sg","g.g.Gg","g#g.gg","ggggGg","ggg###"] }
```

`world` is an integer from 1 to 5. A level without it is not yet in a built world and is listed under "More fields" at the end of the field list; since World 5 (19 Dec 2026) every shipped level has a world, so that group only appears if a world-less level is added. Worlds are contiguous and ascending in play order, each holds 15–20 levels, and world-less levels come last. `npm run gate:levels` enforces this, and the field list groups its tiles by `world`.

Sheep are indexed in scan order (left to right, top to bottom) in the prototype. `tools/gen.js` numbers sheep in the order it placed them, so its printed two-sheep solutions can have the indices swapped relative to the prototype. `tools/check.js` uses prototype order.

## The eight prototype fields

| Field | Size | Introduces | Par |
|---|---|---|---|
| 1 | 5×5 | Sliding and the fence | 5 |
| 2 | 6×6 | Rocks | 8 |
| 3 | 6×6 | Tall grass | 9 |
| 4 | 6×6 | Mud | 9 |
| 5 | 6×6 | Flowerbeds | 10 |
| 6 | 6×6 | Two sheep | 10 |
| 7 | 6×7 | Mud, flowers and tall grass together | 12 |
| 8 | 6×7 | Two sheep and every obstacle | 13 |

All eight came from the generator, not hand design. They are solvable at par but some are less elegant than others. In fields 6 and 8 the par solution leans mostly on one sheep, which undersells the two-sheep idea; hand-tuned levels should force real cooperation.

## Worlds

About 100 fields in five worlds of 20, each introducing one component: W1 sliding and rocks, W2 tall grass, W3 mud, W4 flowerbeds, W5 two sheep. The prototype fields open their worlds. Level ids are permanent save keys (`field-01`, `w1-03`, ...); the play order is the order of `src/game/levels/levels.json`. See D8 in `docs/DECISIONS.md`.

The field list groups fields by their `world` value (see Level format), not by position. When a prototype field moves into its world (for example `field-04` into World 3), it gets `"world": N` set at that time.

| World | Fields | Components | Par | Status |
|---|---|---|---|---|
| 1 | field-01, field-02, w1-03 … w1-20 | grass, soil, rock, one sheep | 5 → 14 | Built (2 Dec 2026) |
| 2 | field-03, w2-02 … w2-20 | adds tall grass | 9, then 6 → 16 | Built (4 Dec 2026) |
| 3 | field-04, w3-02 … w3-20 | adds mud | 9, then 6 → 17 | Built (8 Dec 2026) |
| 4 | field-05, w4-02 … w4-14, field-07, w4-16 … w4-20 | adds flowerbeds | 10, then 7 → 18 (field-07, par 12, at slot 15 is a breather) | Built (18 Dec 2026) |
| 5 | field-06, w5-02 … w5-14, field-08, w5-16 … w5-20 | adds a second sheep (every field has two) | 10, then 7 → 17 (field-08, par 13, at slot 15 is a breather) | Built (19 Dec 2026) |

## Shop and cosmetics

Coins are earned by play only: a first clear pays a base amount plus a star bonus, a better rating on a replay pays the difference, and reaching the shepherd's best pays a small badge bonus once per field (D6, D7). There is **no world-complete bonus**: `worldCompleteBonus` is 0, and the economy gate fails if the config counts a bonus the app does not pay (D9). The Shop opens from the coin pill on the field list. It spends coins on cosmetics; there are no coin packs, remove-ads or ads yet (they come in the IAP run, D9). The numbers live in `src/economy/config.ts`.

**Catalogue v1 (D9).** Three slots, each with one free starter and two paid looks; 1450 coins for the six paid looks.

| Slot | id | Name | Price |
|---|---|---|---|
| Sheep skin | `skin-classic` | Classic Wool | starter |
| Sheep skin | `skin-black` | Black Sheep | 100 |
| Sheep skin | `skin-golden` | Golden Fleece | 400 |
| Fence | `fence-timber` | Timber Rail | starter |
| Fence | `fence-picket` | White Picket | 150 |
| Fence | `fence-hedge` | Hawthorn Hedge | 250 |
| Paddock | `paddock-summer` | Summer Pasture | starter |
| Paddock | `paddock-autumn` | Autumn Field | 200 |
| Paddock | `paddock-moonlit` | Moonlit Pasture | 350 |

- Starters are always owned, never stored in the save, and equipped on a new save. Every look is drawn (see below).
- Buying a look also equips it. Tapping a row tries the look on in the Shop's preview without changing anything; leaving the Shop resets the preview.
- `npm run gate:economy` checks the catalogue against the 100 shipped levels: the cheapest look within World 1 (15 fields), every look and the whole set within 100 fields. A typical player affords the first look at field 6 and the whole set by field 89 of 100; a player who clears every field at par has it all by field 58.
- Parked for a later catalogue update (ids reserved): `skin-cream`, `skin-spotted`, `fence-stone`, `paddock-spring`.
- Paddocks are drawn in the Ink and wash style (D10): each has its own grass, tall grass and soil pictures, and the rock, mud and flowerbed drawings are shared. The pictures are in `assets/tiles/`, exported from `docs/art/ink-and-wash/` with `npm run art:tiles`.
- Sheep are drawn too (D10). Each fleece has a body, a head and a closed-eye head in three sizes; the shadows and the selection ring are shared. The pictures are in `assets/sheep/`, exported with `npm run art:sheep`. The Shop's previews and fleece swatches show the sheep half full, facing left.
- Fences are drawn all the way round the grid (D10). The pictures are in `assets/fences/`, exported with `npm run art:fences`, and `src/play/fenceArt.ts` works out where each part goes.
  - A fence has a fixed size in points. Long strips are cut to length, pickets and flowers show whole, and posts and corners are placed. Nothing is stretched.
  - It lies outside the grid and reaches at most 23 pt from it at the sides and 26 pt above and below (Jest). `cellSize()` does not read these numbers. Its 6 pt `FENCE` is only the margin that keeps cells the size they were in the prototype.
  - Paint order: a strip of grass, the far row and sides, the paper, the near row over the paper's 2 pt rim, the tiles, the sheep.
  - The Shop's previews show the whole fence. A fence swatch shows a piece of the near row at full size.
- The page behind the field screen is a dawn landscape (D10), the same for every look. The pictures are in `assets/page/`, exported with `npm run art:page`, and `src/play/pageArt.ts` places them.
  - The horizon is 2 pt below the measured top of the paddock area, so it is in the same place on every field. The foreground follows the buttons, and flat meadow fills the space between.
  - Pictures are never scaled. A window narrower than 480 pt crops them about the centre. A wider one repeats them, every second copy mirrored.
  - The sun shows only at the default system text size and in windows at least 375 pt wide. Elsewhere text can reach it on some phones, so one simple rule leaves it out on all of them, even where it would be clear (Jest).
  - With text below the default size, or in a window narrower than 375 pt, the star targets and best result are drawn 2 pt higher, which keeps them at least 1 pt clear of the fence (Jest). The layout and cells do not change.
- The lettering, buttons, cards, field list and Shop are drawn too (D10). The pictures are in `assets/ui/`, exported with `npm run art:ui`, and `src/play/uiArt.ts` holds their sizes.
  - **Fonts:** Caveat Brush for headings, buttons and numbers, Kalam Bold for the rest. All text is live text; only the yellow brush stroke behind a heading is a picture. `★`, `☆` and `✓` are drawn, because neither font has them. If the fonts are not ready within 1 second of launch, the app uses the system font until the next launch.
  - **Text size:** text grows with the iOS text size up to XXXL (1.353 times) and stops there. World titles stop at 1.2 times, and all text at 1.118 times in a window narrower than 375 pt. "Lamb Chomp", "Fields", "Shop" and "Field cleared" keep one size.
  - The rows of the field screen have set heights (`src/play/textLayout.ts`), so the fonts cannot change a cell. At the default text size every cell is the size it was before (Jest). Larger text makes the rows higher, which can leave less room for the paddock.
  - A panel (button, tile, card or Shop row) is put together from four quarters, cut where they meet. Nothing is stretched. A plain body in the panel's own colour lies behind them, so it is solid before the pictures appear. Cards and Shop rows are at most 560 pt wide. In a wide window (an iPad on its side) the field list is a centred column of at most 1008 pt, and Undo and Restart at most 512 pt each; `src/play/columns.ts` takes these limits from the drawings. Jest checks every panel on every screen up to 1376 pt.
  - A pressed button is drawn 2 pt lower without its shadow. A disabled button and a locked tile are flat, dull and solid.
  - The field list and Shop stand on flat pale green `#dfe9cf`, under a strip of the dawn sky behind the top bar.
- Which drawing a cell shows depends only on its kind, column and row (`src/play/tiles.ts`), so undo and restart always bring back the same picture. Hoof prints and leftover tufts on soil are decoration. Tiles draw row by row from the top, with sheep above all of them. Tall grass covers at most 20% of the cell above (Jest), and in the top row its seed heads cross the fence rail.
- **Readability rule** (Jest, `src/theme/__tests__/readability.test.ts`). A player must be able to tell grass, tall grass, soil, rock, mud and flowerbed apart in every paddock, and see every sheep on them. A drawn tile has many colours, so each kind has a **signature colour**, its main colour in the drawing script, and the committed pictures are measured pixel by pixel. The floors are fixed numbers. They never move with the art and must not be lowered to make a tile pass.

  | Check | What must hold | Floor | Lowest: Summer | Autumn | Moonlit |
  |---|---|---|---|---|---|
  | R1 | Signature colours of every two kinds: CIE76 colour distance (ΔE) | 23.779 | 37.08 | 30.12 | 30.87 |
  | R1 | The same pairs: WCAG contrast | 1.00801:1 | 1.142 | 1.123 | 1.064 |
  | R2 | Share of the cell within ΔE 10 of its signature colour | 12.5% | 13.98% | 13.98% | 13.98% |
  | R3 | Share of the cell where two kinds, lined up, differ by at least ΔE 23.779 | 40% | 45.36% | 47.56% | 42.70% |
  | R4 | Contrast of every wool with grass, tall grass and soil, for both the signature colour and the picture's average colour | 1.5:1 | 1.530 | 1.620 | 1.538 |
  | R5 | Share of the central area of grass and soil that reaches 1.5:1 against every wool | 85% | 86.66% | 87.82% | 88.15% |

  - Signature colours of grass / tall grass / soil: Summer `#7fc043` / `#2f7430` / `#bd8250`, Autumn `#e58f35` / `#97401d` / `#8a6274`, Moonlit `#4fae9d` / `#1b6066` / `#7f8cc4`. Shared: rock `#aebdc4`, mud `#4b2d22`, flowerbed `#ee4430` and `#ff6a45`. R1 checks each flowerbed red on its own; R2 counts them together.
  - The R1 floors are the least distinct pairs of the flat Summer colours the drawings replaced. R4 keeps the old 1.5:1. R2, R3 and R5 are new.
  - R1 to R4 use the whole cell, including the bare paper at its edge. **R5 uses only the central area:** the cell without a strip along each side, 8 of its 152 pixels at 2x (about 5%). That strip is mostly paper, which draws the grid line and is always close to Golden Fleece. With it included, the lowest results (Golden Fleece on grass) would be 82–83%, under the floor.
  - **What changed for the player:** flat grass and tall grass differed by the ΔE floor in every pixel. Drawn, they do so in about half: the lowest pair of drawings is 45% in Summer, 49% in Autumn and 43% in Moonlit. Shape, blades against tall stalks with seed heads, carries the rest. The average colours of whole drawn tiles would not meet the old ΔE floor for some kinds (in Summer, mud and flowerbed are 5.6 apart and grass and tall grass 10.8, against 23.779), which is why the rule uses signature colours plus pixel checks.
  - The wools are Classic Wool `#fffaf0`, Black Sheep `#363a55` and Golden Fleece `#ffd24a`. Their lowest R4 results are 2.119, 1.538 (Moonlit tall grass) and 1.530 (Summer grass). Their lowest R5 results are 99.5%, 94.2% and 86.7%.
  - Black Sheep is slightly darker than first drawn because of this rule: `#3b3f5c` was 1.419 on Moonlit tall grass and 1.495 on Autumn tall grass (#50). Jest keeps it as an example that must fail.
- **Selection ring** (Jest, `src/theme/__tests__/cosmetics.test.ts`). Golden Fleece is nearly the ring's yellow, so the ring's ink lines keep the two apart. The ink on both sides must have at least 3:1 contrast to the yellow, and a sheep at rest must leave at least 65% of the yellow uncovered, for every fleece, size and side. The lowest measured are 8.9:1 and 69.7%.
- **Text on the page** (Jest, `src/theme/__tests__/pageContrast.test.ts`). Text that stands on the landscape must have at least 4.5:1 WCAG contrast with every pixel behind it. The test puts the exported pictures together at iPhone SE and Pro Max size and measures a box around each text, at every text size. No box may overlap the sun or trees.
  - The ink is `#1c2333`; its lowest result is 5.42:1, on the star targets and best result, where they cross the edge of the hills.
  - All text on the page uses this ink. The softer `#2f3a52` of the third art run would be 3.92:1 on the star targets row. Jest keeps this as an example that must fail.
- **Text on buttons, tiles and cards** (Jest, `panelContrast.test.ts`, `topBarContrast.test.ts` and `textContrast.test.tsx` in `src/theme/__tests__/`). The same 4.5:1 floor, on every pixel of the panel where text may stand.
  - Lowest measured with the ink: 6.39:1 on butter, 8.60:1 on the cards and 8.75:1 on cream buttons. Headings on their brush stroke: 8.82:1.
  - Disabled buttons and locked tiles use `#33443f`: 4.74:1 and 4.83:1.
  - The outline of everything that can be tapped has at least 3:1 with the flat page colours beside it.

**Save v2.** `progress.json` (version 2) holds, in this key order:

```json
{
  "version": 2,
  "coins": 125,
  "spent": 250,
  "purchased": 0,
  "owned": ["fence-hedge"],
  "equipped": { "sheep-skin": "skin-classic", "fence": "fence-hedge", "paddock": "paddock-summer" },
  "fields": { "field-01": { "stars": 3, "badge": true, "bestMoves": 5 } }
}
```

- `coins` is the spendable balance; `spent` the coins ever spent in the Shop; `purchased` the coins ever credited by coin packs (always 0 until IAP); `owned` the paid ids, sorted (starters never stored, unknown ids kept for forward compatibility); `equipped` one id per slot, always a starter or an owned look of that slot (otherwise the slot falls back to its starter).
- A v1 save migrates to v2 with nothing lost: `spent` and `purchased` 0, nothing owned, the starters equipped. An older build reading a v2 save treats it as newer and goes read-only, so it never overwrites it.
- **Coin rule on load.** `rebuilt` is the coins the kept field entries are worth; `available = max(0, rebuilt − spent + purchased)`. Valid coins with nothing lost are kept as saved. Valid coins with something lost or repaired (a dropped or corrected field entry, or a repaired `spent`, `purchased` or `owned`) become `min(saved, available)`. Invalid coins become `available`. A load never adds coins, never refunds spending and never pays a dropped field twice.
- A hand-edited save can grant coins or looks; that risk is accepted (D9). Real-money entitlements never come from the save.

## How the generator works

`scripts/levelgen.ts` is the level generator. It uses the production rules and solver in `src/game/` (no copy of the rules), and it is seeded, so its output is reproducible for the same seed, spec and `src/game/levels/levels.json`. The last matters because candidates that duplicate or nearly duplicate a shipped level are dropped, so shipping new levels changes which boards survive.

```
npm run levelgen -- --world=w1 --out=.delivery/candidates/world1.json        # generate and score
npm run levelgen -- --from=.delivery/candidates/world1.json \
  --plan=.delivery/candidates/world1-plan.json --shortlist=.delivery/shortlist.md   # render a shortlist
```

Other flags: `--seed=N`, `--spec=file.json` (a world spec instead of a built-in one), `--cap=N` (state cap for the full state-space walk; a capped candidate is rejected, never accepted half-analysed). Without `--plan`, the shortlist takes the best-scored candidates per band.

1. A world spec has bands (board sizes, rock count, random-walk length, par range, coverage floor, how many to keep). Each attempt is seeded by (seed, band, attempt), so every candidate can be reproduced on its own.
2. Place rocks (then mud, in bands with `mud`; then flowerbeds, in bands with `flowers` and no `flowerSlack`) and the sheep, do a random walk of legal slides, and mark every crossed cell as grass. Then greedily turn leftover soil into grass while the field stays clearable within a par ceiling drawn from the band. In bands with tall grass (`tall`, `tallChance`, `tallSlack`) the grass fill stops a few moves short of the par ceiling, and a last pass upgrades grass to tall grass while the field stays clearable within the full ceiling. In bands with `flowerSlack` (all of W4) the grass fill and the tall-grass pass also stop a few moves short, and a last pass puts flowerbeds on soil cells (then grass cells) only where each one raises par while the field stays clearable within the full ceiling; with `neutralBeds`, once no further bed raises par, beds that keep par may be added to reach the band's bed count.
3. Score each board by walking its whole reachable state graph with the production `slide`: BFS par (cross-checked against `solve()`), the number of distinct par-length solutions, dead-end states (states from which the field can no longer be cleared, flowerbed failures included), the trap rate (share of moves from states on a par route that lead into a dead end), and grass coverage.
4. Component check: flattening the world's component (rocks or mud to soil, tall grass to grass) must change par or make the field unsolvable. At least half the rocks must each change par when removed on their own, and in W2 at least half the tall-grass cells must each change par when flattened on their own (reported as k/n; set per band by `minTallShare`). The exception is the teaching fields w2-02 … w2-05 (the E band, `minTallShare: 0`), where tall strips matter only as a whole, so only flattening all tall grass has to change par. w2-05 was kept as a teaching field by owner decision. In W3 at least half the mud cells must each change par (or solvability) when turned to soil on their own (`minMudShare`). In W4 turning every flowerbed into soil must lower par (without flowerbeds a field can only get easier), and at least half the beds must each lower par when turned to soil on their own (`minFlowerShare`). Mud bands decide "changes par" exactly with the fast bounded search and look for the par without mud only up to par + 8, because an unbounded search on a board that turns unsolvable walks its whole state space. W3 bands also carry their own `seed` and `seedIndex`, because its candidates came from three separate runs; `routePenalty` (default 0.8) sets how hard the score penalises many par routes (1.2 in W3). In W5 (two sheep, `sheep: 2`) every par solution must move both sheep (turning either sheep into a rock must raise par), and turning either sheep into soil must change par or make the field unsolvable. The search uses a two-sheep bitmask BFS (`twoSheepPar`) and a typed-array state walk (`analyseTwoSheep`), cross-checked against `solve()` and `analyse()` in the levelgen test; the walk also reports, over all par solutions, the fewest moves of each sheep and the fewest runs that end against the other sheep. Each W5 band names the cells that must matter (`mustMatter`: rocks, then tall grass, mud or flowerbeds), and `--bands=` runs a subset of bands (W5 came from three runs).
5. Drop duplicates and mirrors of existing levels (all 8 symmetries) and near-duplicates (86% or more of cells equal; a band can set its own `nearDuplicate`, as W4's regenerated bands do at just above 80%). Keep the best-scored boards per band, spread across its par range.
6. A person picks from the shortlist (`/new-levels`); the picks go into `levels.json` with their par, and `npm run gate:levels` checks them.

`tools/gen.js` is the legacy generator that made the eight prototype fields. It is kept for reference and is not used for new levels.

## Feel

Things that worked in the prototype and should survive:

- The sheep gets visibly rounder as it eats.
- Tiles pop as they are eaten, in step with the run.
- A blocked swipe gets an answer instead of nothing: the sheep nudges at the obstacle.
- Input is buffered by one swipe so fast players are not ignored.

Built in the app:

- **Fattening.** Each sheep is drawn thin, half full or full. It turns half full at 1/3 of its fair share and full at 2/3. The fair share is the field's grass divided by the number of sheep, and tall grass counts twice. The size changes when the run ends, by swapping pictures, never by stretching. On a cleared field at least one sheep is full; with two sheep, each shows what it ate itself. Undo and restart bring the earlier size back.
- **Facing.** Sheep start facing left. A run to the left or right turns the sheep as the run starts; up and down keep the side. A blocked swipe does not turn it, and undo brings the earlier side back. Size and side are worked out from the moves made (`src/play/sheepPose.ts`), so neither is saved.
- **Chew.** The sheep's head dips by 14% of the cell once for each cell it eats on a run (grass to soil, or tall grass to grass). Soil, mud and flowerbeds are not bites. Each dip starts at the prototype's tile pop moment, 0.6 of a step into the cell, and every dip ends by the time the sheep stops. Depth and timing live in `src/play/chew.ts`.
- **Munches.** After a run that ate, the sheep munches with its eyes closed: twice after one or two bites, three times after more, for 0.56 or 0.82 seconds. The head goes down 22% of the cell with a 10 degree nod. Nothing waits for the munches. A new move cuts them short, and undo or restart ends them at once. There are none after a run that clears the field or ends in a flowerbed, or when a buffered swipe starts the next run straight away.
- **Tile pop.** Each tile changes as the sheep bites it, at the moment the head starts to dip (0.6 of a step into the cell), not at the swipe. The old grass squashes down towards its roots and fades in 260 ms, with the new picture already under it. Four small clippings in the paddock's grass colours hop up and fall, and are gone 340 ms after the bite. They fly over the tiles and under the sheep. Tall grass pops to grass, and a second pass pops it to soil.
  - A flowerbed the sheep runs into changes to trampled at the same point of its step, as the sheep arrives. It has no pop, because it is not eaten.
  - Only the pictures wait. The move count, the VoiceOver labels and Undo and Restart change at the swipe.
  - The last pop outlasts the run by up to 312 ms. Nothing waits for it. Undo and restart end every pop at once.
  - Timing and movement live in `src/play/pop.ts`; the bite moment is shared with `src/play/chew.ts`.
- **Nudge.** When a swipe is blocked, the whole sheep leans 10% of a cell towards the obstacle in 51 ms and springs back in 169 ms. The shadow and the selection ring stay on the ground, and the sheep does not turn. It is not a move, and nothing waits for it. Another blocked swipe starts it again from where the sheep is. A new run ends it within 30 ms; undo and restart end it at once. The numbers live in `src/play/nudge.ts`.
- **Haptics.** Each event has its own feel:

  | Event | Haptic | When |
  |---|---|---|
  | Bite | light impact | as the head starts to dip and the tile pops; one per bite |
  | Flowerbed | error notification | as the bed changes to trampled |
  | Cleared field | success notification | with the hop, 350 ms after the run ends |
  | Blocked swipe | two rigid impacts, 110 ms apart | when the swipe is applied: at once, or at the end of the run if it was buffered |

  - A flowerbed or blocked swipe right after a bite waits until 100 ms after that bite, so the two do not blur. A bite more than 70 ms late is skipped.
  - Undo, restart, opening the field list or another field, and leaving the app stop what is still to come. Nothing is played later to catch up. Skipping the celebration plays the clear at once, if it has not played yet.
  - Buttons, choosing a sheep and the Shop have no haptics.
  - The patterns and times live in `src/play/haptics.ts`; `src/haptics/` plays them.
- **Sound.** Each event has a short sound, at the same moment as its haptic (D12):

  | Event | Sound | Length |
  |---|---|---|
  | Bite | a crunch; five variants, never the same one twice in a row | 0.12 s |
  | Flowerbed | a rustle | 0.43 s |
  | Cleared field | a sheep's baa | 0.87 s |
  | Blocked swipe | two knocks, 110 ms apart, in one file | 0.25 s |

  - Bites overlap: a new one never cuts off the one before. The 100 ms wait after a bite is the same as for haptics.
  - A run's bites and its flowerbed are handed to the audio engine together when the run starts, each with its own time. A slow moment in the app then cannot change the rhythm. The clear is handed over when the run ends.
  - Undo, restart, opening the field list or another field, leaving the app and turning sound off drop what is still to come. A flowerbed, clear or blocked sound already playing fades out in 30 ms. A bite already playing finishes, except when leaving the app or turning sound off, which fade it too. Nothing is played later to catch up. Skipping the celebration plays the clear at once, unless it has started or is less than 50 ms away.
  - Buttons, choosing a sheep and the Shop have no sounds, and there is no music.
  - The iPhone's silent mode mutes the game. Music from other apps keeps playing.
  - If audio is missing or fails, the game plays on in silence.
  - The sounds each event plays are in `src/play/sound.ts`; `src/sound/` plays them. The files are in `assets/sounds/`, made from the recordings in `docs/sound/` with `npm run art:sounds`.
- **Sound and Haptics switches.** Two buttons side by side in a fixed bar at the bottom of the field list, `Sound: On` or `Sound: Off`, then `Haptics: On` or `Haptics: Off`. Both are on by default, and each works without changing the other. Turning sound on plays one bite, which is silent too in silent mode. Turning haptics on plays one bite tap. The nudge shows either way. The choices are kept in `settings.json`, apart from the saved progress. iOS plays no haptics when its own System Haptics setting is off or in Low Power Mode, whatever the switch says.
- **Cleared-field finish.** When the last grass goes, a butter wash brightens the paddock and fades (0–400 ms), every sheep hops once (350–850 ms), and the cleared card fades in at about 0.9 s (200 ms fade). A tap anywhere during the celebration skips straight to the card; the tap does nothing else. Undo and re-clear celebrates again. Timeline in `src/play/finish.ts`.
- **Recorded first.** The save, stars and coins are written the moment the field is cleared, before the celebration, so skipping it or leaving the screen never loses a clear.
- **Reduce Motion.** With the system setting on (read at launch) there are no dips or munches, no tile pops, no bob, no nudge, no wash and no hop. The sheep does not slide: it goes straight to its end cell, and the tiles (a trampled flowerbed too) change at the swipe. The sheep still changes size and side. The card mounts as soon as the field is cleared and keeps only its 200 ms fade. On a blocked swipe the sheep's eyes close for 280 ms and nothing moves. Haptics and sounds still play, but at most one of each for each run, at the swipe: the flowerbed, the clear, or one bite if the sheep ate. A blocked swipe keeps its two taps and its sound.

## App icon and launch

The app icon and splash screen are drawn too (D10). The pictures are in `assets/icon/`, exported with `npm run art:icon`. The app never loads them: iOS, Android and the browser read them through `app.json`, not from the app's code. A changed app icon or splash therefore needs a new native build and a store release.

**Launch, in order:**

1. The splash: the sheep on its strip of turf, centred on `#8ec9cb`, the blue at the top of the page's sky. The picture is 280 pt wide on iPhone and 190 dp on Android, where it has to fit a circle 192 dp across.
2. The splash stays while the save is read, the fonts load and the first screen is laid out.
3. When the first screen is ready and 1.5 seconds have passed, the splash dissolves into it in 200 ms. Nothing moves, so Reduce Motion keeps the dissolve.

- **Ready** means the first screen is laid out in its final place, every picture drawn so far has loaded or failed, and two more frames have passed. The first screen is a field, or the field list when every field is cleared. The list is in place once its opening scroll is done.
- **Minimum time:** the splash stays at least 1.5 seconds, counted from when the app's code starts. A first screen that is ready later than that does not wait any longer. If "ready" never comes, the splash leaves after 3 seconds. The rules are in `src/launch/launch.ts`.
- **No input under the splash:** until it starts to leave, no swipe, tap or button works, and the screen under it is hidden from VoiceOver and TalkBack (`src/components/UnderSplash.tsx`). Otherwise a swipe would move a sheep nobody can see.
- Nothing after launch brings the splash back: not opening a field, the list or the Shop.

**Icon floors** (Jest, `scripts/__tests__/iconLegibility.test.ts`). The icon must be easy to recognise when iOS shows it small. If a drawing misses a floor, change the drawing and show it to the owner again. Never lower the floor.

| Check | Size | Floor | Measured |
|---|---|---|---|
| Wool against each yellow of the background, signature colours | - | ΔE 23.779 (as R1) | 43.05 (lowest) |
| Ink against wool, signature colours | - | 4.5:1 | 15.09 |
| Ink against the face, signature colours | - | 4.5:1 | 10.07 |
| Width of the sheep, as a share of the icon | 1024 px | 60% | 95.8% |
| Pixels within ΔE 10 of the wool colour | 40 px (20 pt at 2x) | 15% | **15.94%** |
| Darkest pixel of each eye against the face colour | 58 px (29 pt at 2x) | 3:1 | 10.07 (both) |

- **Method:** the committed `icon.png` is scaled down by area averaging in linear light, which is how light adds up in the eye. The wool share counts only the pixels inside iOS's rounded corners.
- **Wool at 40 px is only just over its floor**, by less than one percentage point. The method matters here: averaging the stored sRGB values instead gives 14.4%, which would miss. A small change to the fleece or its ink lines can fail this check.
- Jest keeps two bad copies that must fail: the icon blurred, and its wool in the background's yellow.

## Ideas parked for after v1

- Regrowing grass (grows back after N moves)
- Gates and pressure plates (one sheep holds a gate for another)
- Wolves and cliffs as fail hazards
- Breeds that only eat one type of grass
- Wool growth and shearing as a cosmetic meta layer (breeds, hats, pasture themes)
- A daily field
- Solver-backed hints, which are also the natural thing to sell or gate behind an ad
