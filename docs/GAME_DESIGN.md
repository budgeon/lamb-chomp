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
- A blocked swipe gives a small head-shake instead of nothing.
- Input is buffered by one swipe so fast players are not ignored.

Still to add: chewing animation, haptics on each bite, sound, a satisfying cleared-field finish.

## Ideas parked for after v1

- Regrowing grass (grows back after N moves)
- Gates and pressure plates (one sheep holds a gate for another)
- Wolves and cliffs as fail hazards
- Breeds that only eat one type of grass
- Wool growth and shearing as a cosmetic meta layer (breeds, hats, pasture themes)
- A daily field
- Solver-backed hints, which are also the natural thing to sell or gate behind an ad
