# Decision log

Newest first. Each entry says what was decided, why, and what is still open.

## D12. Sound effects

- **Date:** 27 Dec 2026
- **Status:** The sounds, the switch's place and silent mode were chosen by the owner, who heard three sets of sounds first. After the phone tests below, the owner also agreed to ship with `react-native-audio-api`. Both of those tests used a small separate app, Sound Test.
- **Tried in the app:** the owner tried a Release build on an iPhone 17 Pro Max on 27 Dec 2026 and said "all good". The list they were given covered the four sounds, the switch, silent mode, music from another app, leaving and returning ten times, Siri or a call, and headphones or Bluetooth if at hand. They gave one answer for the whole list, not a result for each point.
- **Decision:**
  - **Sounds (Recorded):** cucumber crunches for the bites, footsteps on stone for a blocked swipe and on sand for a flowerbed, and a sheep's baa for a cleared field. Not chosen: Script (every sound made by a program) and Mixed (recorded crunches with made or part-made sounds for the rest). All the recordings are CC0; their origins are in `docs/sound/README.md`.
  - **Same moments as haptics.** Both take their times from `src/play/haptics.ts`. With Reduce Motion there is at most one sound for each run.
  - **Switch (layout A):** Sound sits beside Haptics in the bar under the field list, so the bar gets no higher. It is on by default. Not chosen: two rows, and a Settings button that opens a panel.
  - **Silent mode mutes the game.** The cost: someone who always keeps the phone silent hears nothing while the switch says `Sound: On`.
  - **Other apps' music keeps playing**, at its own volume. The game's audio is set to mix with it.
  - **Stored in `settings.json`**, which stays at version 1. The new `sound` key is optional, no code reads the version, and the haptics version keeps keys it does not know, so a higher number would do nothing. `progress.json` does not change.
  - **Part 1 of #69 is fixed here,** because the fault could now lose two choices. If the app was closed in the middle of a save, only `settings.json.tmp` could be left, and the next launch ignored it. It is now used when `settings.json` is missing. #69 stays open for part 2.
- **Package:** `react-native-audio-api` 1.0.3 is a new direct dependency with native code. Expo's own `expo-audio` was tested first, on the owner's iPhone. Both tests were measured from a screen recording:

  | | `expo-audio` 58.0.12 | `react-native-audio-api` 1.0.3 |
  |---|---|---|
  | Bites found | 73 of 104 | 99 of 99 |
  | Gap between bites (planned 70 ms, limit 50 to 90) | 43 to 256 ms; 31 of 44 outside the limit | 70.0 ms; 0 of 86 outside |
  | Sound against its square on the screen | 229 ms after, in the pre-mixed control run | 15 to 36 ms before |
  | The owner, by ear | "all fine", and later "seems like sound is landing fine" | "everything seems good" |

  - **Why not `expo-audio`:** it sounded fine to the owner, but the recording missed the limits. Not finding a bite does not prove it was silent. But a pre-mixed control run in the same recording had all 8 bites, exactly 70 ms apart. The owner was shown this and chose to test the other library.
  - **Why the new one is steady:** `expo-audio` was asked for each bite by a JavaScript timer, and each start then took a varying time. The new library keeps the sounds in memory and gets a whole run at once, with exact times on the audio clock.
  - **How the engine is run:** it runs only with sound on and the app in front. It starts at launch, on each return from the background, after an interruption and when the switch is turned on. If it fails or iOS refuses the start, the app tries once more after half a second, then waits for the next return, the end of an interruption or the switch. If sound is turned off or the app goes to the background during an interruption, the engine is stopped when the interruption ends, because the library starts it again by itself.
  - **Small exceptions:**
    - A sound within 12 ms of its start is not dropped: a bite plays, anything else may start and then fade.
    - The bite that proves the switch may come up to 300 ms late while the engine starts.
    - Going to the background stops the sound at once, without a fade, so it could click.
    - If iOS never reports that an interruption is over, sound stays off until the next return to the app or use of the switch.
  - **Not measured:** interruptions (a call or Siri), silent mode, other apps' music and headphones have no measured result, only the owner's overall answer above.
- **What it costs:**
  - **Not an Expo package.** It is pinned to an exact version, and `expo install --check` does not cover it. Check its React Native support at every SDK upgrade.
  - **Its plugin turns on background audio and an Android foreground service by default.** Our `app.json` entry must keep both off.
  - **Open issues in the library** (27 Dec 2026):
    - #1238: iOS can raise an error when the engine starts that the app cannot catch, and the app closes. Reported on 0.13.2. The maintainer could not reproduce it on newer code, and it was not seen in our tests. A crash at launch could repeat and keep the player from the switch, so one sighting means stopping to ask the owner about a small native patch.
    - #1547: during an interruption such as a call, two threads may use the same queue. Found by reading the code; no crash is reported.
    - #1209: sound can stay off after the audio output changes, for example with Bluetooth. Reported while recording with the phone locked.
  - **Battery is not measured.** The engine runs while the game is open with sound on, even when nothing sounds.
  - **Bluetooth headphones add their own delay.** The app can make up only about 34 ms of it before a run's first bite.
  - **Apple's upload check** may ask for a microphone message, because the library contains recording code. Not known until the first upload.
- **Android:** not built or tried with this library. The app watches for interruptions on iOS only, because on Android asking for them would stop the player's music.
- **Release:** it needs a new native build and a store release. An over-the-air update cannot add it.

## D11. Haptics and the nudge

- **Date:** 25 Dec 2026
- **Status:** Patterns and movement chosen by the owner, who felt the haptics in a small tester app and watched the moving options. The answer was "crisp haptics and nudge". The owner raised nothing against the other recommendations, so they stand.
- **Tried in the app:** the owner tried a Release build on an iPhone 17 Pro Max on 25 Dec 2026 and said "feels good". `expo-haptics` cannot get the hardware ready ahead of time, so the first tap after a quiet spell could come slightly late; the owner was asked to check for that and reported nothing.
- **Decision:**
  - **Haptics (H2, Crisp):** a light impact for each bite, two rigid impacts 110 ms apart for a blocked swipe, the error notification for a flowerbed, and the success notification for a cleared field, with the hop. Not chosen: H1, Gentle and H3, Hearty.
  - **Blocked swipe (S2, Nudge):** the whole sheep leans 10% of a cell towards the obstacle and springs back, 51 ms out and 169 ms back. This replaces the head-shake planned from the prototype. Not chosen: S1, a head-shake, and S3, a smaller lean with a shake.
  - **Reduce Motion:** nothing moves; a blocked swipe closes the sheep's eyes for 280 ms. Haptics still play, but at most one for each run, because the sheep and tiles change at once and a rhythm would trail behind.
  - **Switch:** in a fixed bar at the bottom of the field list, on by default. The end of the list would be hard to find, and the top bar has no room on an iPhone SE. The bar takes about 54 pt from the list there.
  - **Stored apart from the save:** the switch is kept in `settings.json`. `progress.json` stays at version 2, and a fault in the settings cannot harm a player's progress.
  - **Android:** bites use the short clock tick, because a light impact there is a 50 ms buzz and quick bites would run together. Not tried on a device.
- **Package:** `expo-haptics` 58.0.8 is a new direct dependency with native code.
- **Release:** it needs a new native build and a store release. An over-the-air update cannot add it.

## D10. Final art style: Ink and wash

- **Date:** 21 Dec 2026
- **Status:** Decided by the owner, after comparing six styles and three mixes on the same field.
- **Decision:** the final art is **Ink and wash**, in its first version and with its own sheep. The approved pictures and the script that draws them are in `docs/art/ink-and-wash/`.
  - **Technique:** a sketchbook look. Tapered dark ink lines (`#1c2333`), flat washes that pool darker at the edges, and slivers of bare paper that also draw the grid. No blur, gradients or blend modes.
  - **Page:** a dawn sky, misty hills and an inked sun. This replaces the prototype's dark spruce page. Butter yellow (`#ffd23f`) stays the accent.
  - **Sheep:** scribbled wool, a long pale face, dot eyes and sideways ears. Doubtful when thin, content when half full, smug when full, eyes closed when chewing. It gets rounder as it eats.
  - **Tiles:** each kind has its own shape as well as its own colour: tufted grass, tall grass with seed heads, bare soil, cross-hatched rock, glossy mud, and poppies and daisies in a twig frame.
  - **Lettering:** Caveat Brush for the title, headings, buttons and numbers; Kalam Bold for the rest.
  - **Shop looks:** the same nine ids and prices (D9), redrawn in this style.
- **Why:** the owner liked it best. It has the most personality of the six, and the sheep's expressions carry the joke of the game.
- **Not chosen:** Storybook paddock (the runner-up), Cut paper, Toy farm, Block print, Felt and stitch, Storybook with a new sheep, and Ink and wash with either Storybook sheep.
- **Costs accepted:** it is a busy style, so expressions are small at game size. New poses, hats and fences need careful drawing in the same line. Getting rounder must swap between drawn sizes, because stretching distorts the ink line. The tile pop is the one exception (see below).
- **Settled with the tiles (first art run, 21 Dec 2026).** That run built only the tiles.
  - **PNGs, not live SVG:** the paths are too detailed to draw every frame. `npm run art:tiles` exports 32 drawings at three scales from `ink_gen.py` to `assets/tiles/`, and Jest fails if the script and the pictures no longer match. The later art should be exported too.
  - **Drawing order:** rows draw back to front with sheep on top, so tall grass never hides a sheep's feet or ring. Tall grass covers at most 20% of the cell above, enforced by Jest. The mockup's covered 22%, so its seed heads were shortened.
  - **Top row:** seed heads there may cross the fence rail (owner's choice). Cutting them at the fence would leave a flat edge, and headroom inside the fence would have shrunk the cells on some fields.
  - **Readability rule:** fixed floors on each tile's main colour, plus checks on the pixels of the pictures (owner's choice). The rule, its numbers and what it gives up are in `docs/GAME_DESIGN.md`.
  - **Moonlit dark blade:** `#17595f` became `#1b6066` (owner's choice). The flat Black Sheep wool of that time was 1.493:1 on it, just under the 1.5:1 floor, and 1.653:1 on the new blade.
  - `play-screen.png` and `parts.png` stay as approved, so they show neither the shorter seed heads nor the new Moonlit blade.
- **Settled with the sheep (second art run, 22 Dec 2026).** The owner approved these choices from pictures. How the chew feels still has to be judged on a phone.
  - **Facing:** the drawing faces left, and a run to the right mirrors it. Up and down keep the last side, so no new art is needed. Sheep start a field facing left. A blocked swipe does not turn the sheep, and undo brings the earlier side back.
  - **Size:** thin, half full from 1/3 of a fair share, full from 2/3. The fair share is the field's grass divided by the number of sheep, with tall grass counted twice. Each sheep shows what it ate itself, so on a two-sheep field one may finish less than full. The size changes when a run ends, by swapping pictures. Nothing is stretched, and nothing is saved.
  - **Chew:** the head is a separate picture over the body. It dips 14% of the cell for each bite (it was 5%). After a run that ate, the sheep munches two or three times with its eyes closed, and a new move cuts that short. The drawn chewing pose is not used, because it exists in one size only.
  - **Black Sheep (#50):** the wool `#3b3f5c` became `#363a55`. The first colour was 1.419:1 on Moonlit tall grass and 1.495:1 on Autumn tall grass, under the 1.5:1 floor. The new one is at least 1.538:1. The readability rule did not change.
  - **Golden Fleece:** keeps the approved `#ffd24a`. That is nearly the selection ring's yellow, which an older test forbade. The owner agreed to replace that test: the ring must have ink on both sides with at least 3:1 contrast to its yellow (lowest measured 8.9), and a sheep at rest must leave at least 65% of the yellow uncovered (lowest measured 69.7%).
  - **Selection ring:** the drawn ring, yellow with an ink line on each side, under the sheep and over its shadow.
  - **Shop:** the previews and the fleece swatches show the drawn sheep half full, facing left.
  - **Export:** `npm run art:sheep` writes 31 drawings at three scales to `assets/sheep/`, with the same checks as the tiles.
  - `play-screen.png` and `parts.png` stay as approved, so they show the first Black Sheep colour.
- **Settled with the fences and page (third art run, 22 Dec 2026).** The owner approved the drawings from pictures: `fences.png`, `page-se.png` and `page-max.png` in `docs/art/ink-and-wash/`. They still have to be judged on a phone.
  - **Fences:** Timber Rail, White Picket and Hawthorn Hedge are each drawn all the way round, with sides and corners.
  - **Fixed size:** a fence has the same size in points on every field and phone. It is put together from strips cut to length and whole posts, pickets and corners. Nothing is stretched.
  - **Cells keep their size:** the fence lies outside the grid and is not part of the cell size formula. It reaches at most 23 pt from the grid at the sides and 26 pt above and below, enforced by Jest. The hedge has no room to grow at the sides of a 7-column field on an iPhone SE.
  - **Drawing order:** the far row and the sides go behind the paper, and the near row goes over the paper's 2 pt rim. The whole fence is behind the tiles and sheep.
  - **Page:** a dawn landscape behind the field screen, the same for every paddock and fence. The horizon is at the top of the paddock area, so it stays put from field to field. A window wider than 480 pt repeats the pictures, every second copy mirrored.
  - **Text size and narrow windows:** the sun is left out when the system text size is not the default or the window is narrower than 375 pt, because elsewhere text can reach it on some phones. One simple rule leaves it out on all of them, even where it would be clear. With smaller text or a narrower window the star row is drawn 2 pt higher, clear of the fence.
  - **Differences from `play-screen.png`:** a smaller sun beside the move counts, one group of trees, and no birds or robin. The title is plain dark ink until the lettering run.
  - **Text:** dark ink, at least 4.5:1 on every pixel behind it (lowest measured 5.42). Disabled buttons are a solid colour instead of see-through. The rule is in `docs/GAME_DESIGN.md`.
  - **Shop:** the previews show the whole fence, and the fence swatches show a piece of it at full size.
  - **Export:** `npm run art:fences` writes 23 drawings to `assets/fences/` and `npm run art:page` writes 5 to `assets/page/`, at three scales and with the same kind of checks as the tiles.
- **Settled with the lettering, buttons and screens (fourth art run, 23 Dec 2026).** The owner approved the drawings and the spec on 22 Dec 2026: the ten `screens-*.png` pictures in `docs/art/ink-and-wash/`. How the screens look and feel on a phone still has to be judged.
  - **Text size (#56):** text stops growing at iOS text size XXXL. The title and headings keep one size, so the title row is made to fit an iPhone SE at every text size.
  - **Wording:** no word changes. MOVES and SHEPHERD'S BEST keep their capitals; `play-screen.png` shows them in small letters.
  - **Field list and Shop:** a strip of the dawn sky over flat pale green `#dfe9cf`. This replaces the dark page, on which the fence outlines almost vanished.
  - **Fonts:** Caveat Brush and Kalam Bold load when the app starts, through `expo-font` 58.0.12, now a direct dependency. Their licences (SIL OFL 1.1) are beside them in `assets/fonts/`. A credits line in the app comes later (#58). If the fonts fail or take more than a second, the app opens in the system font, with smaller headings so the title row still fits.
  - **Panels:** buttons, tiles, cards and Shop rows are each put together from four quarters. Nothing is stretched. A plain body in the panel's own colour lies behind them, so a button or tile is never see-through while its pictures load.
  - **Cells keep their size:** the rows round the paddock have set heights that do not depend on the fonts. At the default text size every cell is the size it was, enforced by Jest.
  - **Differences from the approved pictures:** every tile of a kind has the same outline, outlines are tidier, the edge wash on disabled and locked panels is lighter, hints are 15 pt instead of 15.5, and unselected Shop tabs have a thinner outline. At XXXL the move counts and the Undo and Restart text grow more than in `screens-xxxl-se.png`.
  - **Export:** `npm run art:ui` writes 69 drawings at three scales to `assets/ui/`, with the same kind of checks as the tiles.
- **Settled with the icon and splash (fifth art run, 23 Dec 2026).** The owner approved the spec, the drawings and the final sheet: `icon-sizes.png`, `splash-se.png` and `splash-max.png` in `docs/art/ink-and-wash/`, plus the Android icons and the favicon. The owner checked the icon and the launch on an iPhone 17 Pro Max on 23 Dec 2026 and found them good. The Android ones have not been seen on a device.
  - **Icon:** the woolly face, eating, on butter yellow. The owner chose it from four drawings. It has no text, and it wears Classic Wool whatever fleece is equipped.
  - **Dark and tinted:** iOS gets a drawing of its own for each: the same face on a night sky, and in grey on black.
  - **Floors:** Jest measures the committed icon at small sizes. Wool at 40 px is only just over its floor: 15.94% against 15%. The numbers are in `docs/GAME_DESIGN.md`.
  - **Splash:** the full sheep on a strip of turf, without the name, on `#8ec9cb`, the blue at the top of the page's sky. A drawn name could not grow with the text size or be read by VoiceOver.
  - **Hand-over:** the splash stays until the first screen is in place, then dissolves in 200 ms, also with Reduce Motion, because nothing moves. If the first screen never reports ready, the splash leaves after 3 seconds.
  - **Minimum time (owner, 23 Dec 2026, after seeing the build on a phone):** the splash stays at least 1.5 seconds from when the app's code starts. This replaces the first choice, no minimum. Until the splash starts to leave, the screen under it takes no touches and is hidden from VoiceOver, so nobody can move a sheep they cannot see.
  - **Android and web:** the Android icons and the favicon were placeholders, so they are replaced too. The themed icon is a line drawing, because a solid shape looks like a photo negative in light mode.
  - **Smaller splash on Android:** the picture is 190 dp wide there, against 280 pt on iPhone. Android 12 and later cut it to a circle 192 dp across.
  - **Package:** `expo-splash-screen` 58.0.16 is a new direct dependency with native code.
  - **Release:** a changed icon or splash needs a new native build and a store release. An over-the-air update cannot change them.
  - **Export:** `npm run art:icon` writes 8 pictures to `assets/icon/`, one scale each, with the same kind of checks as the tiles.
- **Settled with the tile pop (23 Dec 2026).** The owner chose the look from three moving mock-ups and approved the spec. The owner tried it on 23 Dec 2026 and said "Feels good".
  - **Look:** C, With clippings. The old grass shrinks away over the new picture, and four small clippings hop up and fall.
  - **Not chosen:** A, Soil pop (the new picture grows into place) and B, Grass shrinks (C without the clippings).
  - **Moment:** tiles used to change at the swipe. They now change as the sheep bites them, in step with the head dips.
  - **Flowerbed:** it changes to trampled when the sheep arrives, with no pop, because it is not eaten. Changing at the swipe gave the fail away early.
  - **Reduce Motion:** tiles change at the swipe, as before. The sheep does not slide there either: it goes straight to its end cell.
  - **Squashed on purpose:** the old grass is squashed towards its roots as it goes. This is a deliberate exception to "do not stretch the ink line". It lasts 260 ms and the picture is fading out. Sheep, fences and panels are still never stretched.

## D9. Cosmetics catalogue v1 and save v2

- **Date:** 20 Dec 2026
- **Status:** Decided by the owner. Builds on D6; changes what D6's economy implied about a world-complete bonus.
- **Decision:**
  - **Shop only, for now.** The coin shop sells cosmetics for coins earned by play. Coin packs and remove-ads are deferred to a later run with the `native` flag, through RevenueCat (D4). There are no ads in the app yet, so remove-ads has nothing to remove; its meaning belongs with the hints run.
  - **The catalogue: 9 items, 3 slots.** Each slot has one free starter (always owned, never stored in the save, equipped on a new save) and two paid looks. The six paid looks cost **1450 coins** in total:

    | Slot | Starter (free) | Paid looks |
    |---|---|---|
    | Sheep skin | Classic Wool | Black Sheep 100, Golden Fleece 400 |
    | Fence | Timber Rail | White Picket 150, Hawthorn Hedge 250 |
    | Paddock | Summer Pasture | Autumn Field 200, Moonlit Pasture 350 |

    This replaces the 10-item placeholder list (3050 coins, more than any player could earn). Cream Fleece, Spotted Fleece, Dry Stone Wall and Spring Meadow are parked for a later catalogue update; their ids (`skin-cream`, `skin-spotted`, `fence-stone`, `paddock-spring`) are reserved. Buying a look also equips it. The looks were placeholder colours at first; D10 redrew all nine.
  - **Every look is reachable by play alone** (D6: no coin pressure). On the 100 shipped levels a typical player (3★ + badge, 2★, 1★, 2★ repeating) earns 1625 coins: the first look at field 6, the whole set by field 89. A player who clears every field at par has it all by field 58. The economy gate enforces this: the cheapest look within World 1 (15 fields), each look and the whole set within 100 fields. Coin packs, when they come, are a shortcut, not a wall.
  - **No world-complete bonus.** `worldCompleteBonus` is 0. The config and simulation used to count +50 per world, but the app never paid it, so the gate overstated a typical player's coins by 250. The economy gate now fails if the config sets a bonus the app does not pay, and the simulation's world sizes must match the shipped levels. Paying a bonus later is its own `economy`/`save`/`ui` change, which then drops that check.
  - **The Shop is an overlay**, like the field screen. Expo Router comes in its own run (or with IAP, which needs a native build anyway), since it adds native modules for no player-facing gain here.
  - **Save v2.** `progress.json` gains `spent` (coins ever spent in the Shop), `purchased` (coins ever credited by coin packs; 0 until IAP), `owned` (paid ids, sorted; starters never stored; unknown ids kept) and `equipped` (one id per slot, always a starter or an owned look of that slot). v1 saves migrate with nothing lost. The coin rule replaces `min(saved, rebuilt)`: with `available = max(0, rebuilt − spent + purchased)`, valid coins with nothing lost are kept; valid coins with something lost or repaired become `min(saved, available)`; invalid coins become `available`. So a load never adds coins, a repair never refunds spending or wipes bought coins, and a dropped field is never paid twice (#12).
  - **Accepted risk: hand-edited saves.** The save is local and offline, with no server, so someone who edits it (jailbreak or backup tools) can give themselves coins or looks, as they already could with coins in v1. The game is single-player with no leaderboard, so this is accepted. **Real-money entitlements never come from the save:** coin packs and remove-ads must take their entitlement from StoreKit/RevenueCat, and remove-ads must never be a save flag.
- **Why:** a small, finished set that every player can complete from play keeps the coin economy a retention layer (D6) rather than a paywall. Shipping the shop without IAP keeps this run JS-only and fully testable on the Simulator, and the v2 save already has `purchased` ready for coin packs.
- **Still to do:**
  - coin packs and remove-ads (native run, RevenueCat sandbox; credits `purchased`);
  - decide whether to pay a world-complete bonus;
  - move to Expo Router.
- **Known consequence:** a build with v2 saves must never be followed by an older store build: the older build reads v2 as newer and goes read-only (it never corrupts the save, but progress is not saved until the player updates).

## D8. Worlds, permanent level ids, and remote level delivery

- **Date:** 2 Dec 2026
- **Status:** Decided by the owner.
- **Decision:**
  - **Five worlds of 20 fields**, each introducing one component: W1 sliding and rocks, W2 tall grass, W3 mud, W4 flowerbeds, W5 two sheep. The eight prototype fields become the openers of their worlds (field-01 and field-02 open W1, field-03 opens W2, field-04 W3, field-05 W4, field-06 W5; field-07 and field-08 go late in their worlds). Until a world is built, its prototype fields stay after the last finished world, unchanged.
  - **Level ids are permanent.** Saved progress is keyed by id, so once a level ships its id and layout never change. A bad level is replaced by adding a new one, not by editing it. Ids name the level, not its position (new ids look like `w1-03`); the play order is the order in `levels.json`. Nothing has been released yet, so moving the prototype fields within the order is allowed this once.
  - **Levels stay in this repo.** The solver and the level gate check every level against the same rules the app ships, so splitting levels into their own repo would let the two drift apart.
  - **v1 bundles all levels in the app**, so the game works offline.
  - **Remote delivery later.** Levels are data, not code, so new ones can reach installed apps without a store update: through a hosted level feed (which the daily field will also use) or EAS Update. Either is published from this repo's CI.
- **Why:** new levels without an app update keep the game fresh after launch, but only if level data stays compatible with older apps and never breaks players' saved stars.
- **Still to do:** before any remote delivery, in a `/deliver-feature` run: add a `formatVersion` and a per-level list of the components it uses, so an older app skips a downloaded level that uses a component it does not know (for example regrowing grass from a later update) instead of breaking.

## D7. Shepherd's best and the star tiers

- **Date:** 27 Nov 2026
- **Status:** Decided by the owner. Replaces the star rule in D2's "stars against par".
- **Decision:**
  - **Name.** On screen, par is called **Shepherd's best**: the true minimum number of moves, found by breadth-first search. Code, level data and tools keep the name `par`.
  - **Rating.** With `best` = the shepherd's best and `moves` = the moves used to clear:

    | Result | Condition |
    |---|---|
    | 3 stars and the **shepherd's best badge** | `moves == best` |
    | 3 stars | `moves <= best + max(1, ceil(0.15 × best))` |
    | 2 stars | `moves <= best + max(3, ceil(0.40 × best))` |
    | 1 star | any clear |

    For example, best 5: 3★ at 6, 2★ at 7–8. Best 9: 3★ at 10–11, 2★ at 12–13. Best 14: 3★ at 15–17, 2★ at 18–20.

    Compute the margins in integers, as `ceil(15 × best / 100)` and `ceil(40 × best / 100)`. For 15% and 40% the floating-point form happens to give the same result for every best up to 100,000, but other percentages do not: `0.07 × 100` is `7.000000000000001`, which would round up to 8. Integer maths keeps the result independent of float rounding if the percentages are ever tuned. (Corrected 27 Nov 2026: an earlier version of this entry wrongly said `0.15 × 20` was `3.0000000000000004`.)
  - **Badge.** The badge (for example a golden crook) is separate from the stars, so the familiar 3-star scale stays. The best result per field is kept: its star count, and whether the badge was earned.
  - **Undo and hints are free.** The rating depends only on the final move count. Undo restores the move count, and a field cleared with a solver hint can still earn 3 stars and the badge.
  - **Coins.** Reaching the shepherd's best pays a small extra bonus on top of the 3-star bonus, once per field. A replay that first reaches it pays the bonus as an upgrade, in line with `replay: 'star-upgrade-only'`.
- **Why:**
  - A fixed par + 2 was harsh on short fields and loose on long ones; margins that scale with the field are fairer as fields grow toward 100.
  - Making the exact minimum a separate badge gives expert players a goal without making 3 stars feel out of reach.
  - Undo is a thinking tool in a puzzle game, so it should not cost stars.
- **Still to do:** in the progression feature, with the `rules`, `ui`, `economy` and `save` flags:
  - add the rating function to the pure module with tests (boundary cases at each tier);
  - rename the on-screen PAR label;
  - show the targets on screen, since scaled margins need explaining;
  - store the best stars and badge per field;
  - add and tune the bonus in `src/economy/config.ts`, so the economy gate's balance simulation still passes.
- **Known consequence:** hints and undo can hand out 3 stars and the badge, so coin rewards must stay once per field. That was already the rule.

## D6. Business model: free, ad-light, with coins and cosmetics

- **Date:** 25 Nov 2026
- **Status:** Decided by the owner.
- **Decision:** Free to download. Rewarded ads for solver hints only (no forced interstitials). Coins are earned by playing and spent on cosmetics (sheep skins, fences, paddock themes). Optional coin packs, plus a "remove ads" purchase.
- **Why:** Paid installs (~$2.32 CPI on iOS) make full hybrid-casual a money pit without a publisher. A play-earned coin economy works as a retention layer with organic players. The full hybrid-casual version (interstitials, coin pressure, offers) was rejected.
- **Cost to plan for:** a shop, coin balancing, and art for every cosmetic.

## D5. The game is called Lamb Chomp

- **Update (25 Nov 2026):** Name check done. No app named Lamb Chomp turned up on the App Store, Google Play or itch.io (web search). lambchomp.com/.app/.game appear unregistered. Risk confirmed: Classic Media (NBCUniversal) has pending "Lamb Chop" filings in US class 9 (serial 98502379, 2024) and class 28 (serial 99370593, 2025), plus a UK filing covering classes 9/28/41. **The owner keeps the name and accepts the risk.** Alternative names are being brainstormed as a backup. Fallback notes: "Sheep Sweep" is now a 2025 Steam game, and meadowmunch.com is taken.

- **Date:** 13 Nov 2026
- **Status:** Decided by the owner.
- **Decision:** The name is **Lamb Chomp**. "Ewe Turn" was only the working title of the first prototype and is retired.
- **How we got here:** A brainstorm produced about fifteen candidates. The owner's shortlist was Sheep Sweep, Lamb Chomp and Meadow Munch. Claude's pick was Sheep Sweep (descriptive, has "sheep" in the title for store search), with Lamb Chomp as runner-up for personality. The owner chose Lamb Chomp.
- **What a quick web search found (11 Nov 2026):** no existing game with the exact name Lamb Chomp. This was a web search only, not an App Store, Google Play or trademark search.
- **Open risk:** the name is one letter away from Lamb Chop, the well-known puppet character. This is the one trademark concern raised across the shortlist. It was flagged from general knowledge, not from a search, and nobody involved is a lawyer.
- **Still to do before anything public carries the name:**
  1. Search the App Store and Google Play directly for "Lamb Chomp".
  2. Run the name through the USPTO trademark search, looking at games and entertainment classes, and at Lamb Chop marks.
  3. Check domain and social handle availability.
  4. If any of these comes back badly, the fallbacks are Sheep Sweep, then Meadow Munch (which has near neighbours: a classroom game called Munch Meadow and an iOS game called Meow Munch).

## D4. Tech stack: React Native + Expo

- **Date:** 11 Nov 2026 (options); decided 25 Nov 2026
- **Status:** Decided by the owner.
- **Decision:** **React Native with Expo, TypeScript.** Rules and solver in a pure, tested TS module (port `slide()` first, prove it against `tools/check.js`). Native rendering and animation via Reanimated and/or React Native Skia. Ads through Google Mobile Ads (AdMob, rewarded only); coin packs and remove-ads through RevenueCat.
- **Why:** The owner wants a truly native mobile app. React Native renders natively while keeping TypeScript, so the rules module and solver port directly. Capacitor (embedded browser view) was the faster path but not native. Unity's ad-mediation advantage doesn't matter for the ad-light model (D6).
- **Options discussed:**
  - **Unity 6, 2D, C#.** Claude's answer to "ideal stack". Chosen for monetization tooling: the major ad and mediation providers ship official Unity integrations. Free until $200,000 in revenue or funding. Suggested companions: AppLovin MAX or Unity LevelPlay for ads, Unity IAP, Firebase for analytics, crash reporting and remote config, DOTween for animation, levels as JSON.
  - **React/TypeScript with Capacitor.** The prototype is already web code, so it carries over most directly. Rules in a pure TypeScript module, rendering in DOM/SVG or canvas.
  - **Godot.** Best fit if the game goes premium or ad-free. Light, free, strong 2D. Ads go through community plugins, and no mediation platform ships its own Godot SDK.
- **The deciding question was** the business model (D6), plus the wish to go native.

## D3. Build it regardless of the market read

- **Date:** 11 Nov 2026
- **Status:** Decided by the owner.
- **Decision:** Build the game even though the honest market read is "big genre, hard distribution". See `MARKET_NOTES.md`.
- **Note:** A Google Play game called Grass Munchers already uses nearly the same slide-and-eat mechanic. Mechanics cannot be owned, so this does not block anything, but it should be played before going further to find where Lamb Chomp can differ.
- **Update (25 Nov 2026):** Grass Munchers has been delisted from Google Play, so it can't be played. See `MARKET_NOTES.md` for what is known.

## D2. v1 scope

- **Date:** 11 Nov 2026
- **Status:** Frozen by the owner, 25 Nov 2026.
- **In:** rocks, tall grass, mud, flowerbeds, two sheep, stars against par, undo, restart, plus the coin economy and cosmetics shop from D6.
- **Parked:** regrowing grass, gates and pressure plates, wolves, cliffs, sheep breeds that eat only one grass type, herding with a sheepdog.
- **Target:** about 100 levels at launch, in worlds of 15–20 that each introduce one component.

## D1. Core mechanic is slide-to-graze

- **Date:** 10 Nov 2026
- **Status:** Decided. The owner played the prototype and said all the mechanics feel good.
- **Decision:** Swipe, and the sheep runs until something stops it, eating everything it crosses.
- **Alternatives considered:** draw-the-path (one continuous route over every grass tile; calmer, less distinctive) and herding (control a sheepdog, sheep flee; most personality, hardest to make fair).
