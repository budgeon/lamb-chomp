# Next steps

The order agreed in the planning session. Steps 2 and 3 are the foundation; the rest builds on them.

## Before any code

- [x] Clear the name. Checked 25 Nov 2026: no app clash, domains free, Lamb Chop trademark risk accepted by the owner (D5). Still worth doing: register lambchomp.com and social handles.
- [x] ~~Play Grass Munchers~~. Not possible: delisted from Google Play by Nov 2026. What is known is in `MARKET_NOTES.md`.
- [x] Decide the business model: free, ad-light (rewarded hint ads), coins and cosmetics, coin packs, remove-ads (D6).
- [x] Decide the stack: React Native + Expo, TypeScript (D4).

## Build

1. [x] **Freeze v1 scope** (25 Nov 2026, D2). Rocks, tall grass, mud, flowerbeds, two sheep, stars against par, undo, restart, ~100 levels, coins and cosmetics shop. Everything else is parked.
2. [x] **Move the prototype into a real project.** Port the rules (state, slide, win check) into a pure module with tests, separate from rendering. Prove it by replaying the solutions in `tools/check.js`.
3. [x] **Build the level pipeline.** Turn `tools/gen.js` into a script that outputs candidates with a difficulty score, then hand-pick. Target about 100 levels, in worlds of 15–20 that each introduce one component. Done (19 Dec 2026): `scripts/levelgen.ts` (`npm run levelgen`), all five worlds built, 100 levels (D8).
4. [ ] **Wire monetization** according to the decision above. Solver-backed hints are the natural thing to sell or gate behind an ad. Coin packs and remove-ads come in their own native run through RevenueCat (D4, D9); the v2 save's `purchased` counter is ready for coin packs.
5. [ ] **Add the feel.** Final art style, chewing and fattening animations, haptics on each bite, sound, a cleared-field finish.
   - Done (21 Dec 2026): the chew and the cleared-field finish (#47); the art style is chosen, Ink and wash (D10); its tiles are built, in all three paddocks.
   - Done (22 Dec 2026): the drawn sheep in all three fleeces. They get rounder as they eat, turn left and right, dip deeper for each bite and munch after a run. The owner still has to judge the chew on a phone.
   - Done (22 Dec 2026): the three drawn fences, all the way round the paddock, and the dawn page behind the field screen. The owner still has to judge them on a phone.
   - Done (23 Dec 2026): the drawn lettering, buttons, field list, Shop and cleared card. The owner still has to judge them on a phone.
   - Done (23 Dec 2026): the drawn app icon and splash screen, the last run of the Ink and wash art. The owner checked both on an iPhone 17 Pro Max and found them good. The Android icons and splash have not been seen on a device.
   - Done (23 Dec 2026): the tile pop. Grass shrinks and throws clippings as the sheep bites it, and a flowerbed is trampled when the sheep arrives. The owner tried it on 23 Dec 2026 and said "Feels good".
   - Done (25 Dec 2026): haptics for each bite, a flowerbed, a cleared field and a blocked swipe, with a switch on the field list, and the nudge for a blocked swipe (D11). The owner tried them in the app on an iPhone on 25 Dec 2026 and said "feels good". They need a new native build and a store release.
   - Sound (27 Dec 2026): a short sound for each bite, a flowerbed, a cleared field and a blocked swipe, with a switch beside Haptics (D12). The owner chose the sounds by ear. Still to do: the owner tries the finished feature on an iPhone, including silent mode, other apps' music, a call or Siri, and headphones. It needs a new native build and a store release.
6. [ ] **Add a reason to return.** Stars and world progression first, then the coin economy and cosmetics shop (in v1 scope). A daily field after launch.
   - Done: stars, the shepherd's best badge and saved progress (D7); the field list grouped by world (D8).
   - Done (20 Dec 2026) for earned coins: the coin shop with catalogue v1 (3 free starters, 6 paid looks, 1450 coins, all reachable by play alone) and save v2 (D9).
   - Still to come: IAP coin packs and remove-ads (native run, RevenueCat, step 4); deciding whether to pay a world-complete bonus (0 for now, D9); moving to Expo Router; the daily field after launch.
7. [ ] **Playtest on TestFlight** with 10–20 people. Log level starts, completions, quits and moves against par. Fix the levels where people quit.
8. [ ] **Prepare the store listing.** Icon, screenshots and a 20-second gameplay clip. Add the credits line for the two fonts to the app first (#58).

## Suggested first session in Claude Code

1. ~~Confirm the stack and business model with the owner.~~ Done (D4, D6).
2. Scaffold the Expo project.
3. Port `slide()` and the win check, with tests that replay the eight par solutions.
4. Render field 1 and get one swipe working end to end.
