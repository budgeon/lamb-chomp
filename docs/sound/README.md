# Sounds

The game's four sounds are cut from ten recordings. The owner chose them by ear on 27 December 2026.

- `recorded/` holds the recordings. Each is kept whole, so a sound can be cut again later. They are converted copies (mono, 44.1 kHz, 32-bit float WAV), **not the original downloads**; those are on the pages below.
- `scripts/soundMaker.ts` cuts, mixes and levels them.
- `npm run art:sounds` writes the finished files and `manifest.json` to `assets/sounds/`. Never edit those by hand.

## Where the recordings come from

| Sound | Files in `assets/sounds` | Recordings | Title | Author | Page | Licence |
|---|---|---|---|---|---|---|
| Bite | `bite1` to `bite5` | `cucumber_c0`, `cucumber_c1`, `cucumber_c2`, `cucumber_c4`, `cucumber_c6` | Crunch sounds (cucumber) | cogitollc | https://opengameart.org/content/crunch-sounds-cucumber | CC0 |
| Blocked swipe | `blocked` | `step_StoneL2`, `step_StoneR2` | Fantozzi's Footsteps (Grass/Sand & Stone) | Fantozzi | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone | CC0 |
| Flowerbed | `flowerbed` | `step_SandL1`, `step_SandR2` | Fantozzi's Footsteps (Grass/Sand & Stone) | Fantozzi | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone | CC0 |
| Cleared field | `clear` | `baa_baa` | Sheep bleat.wav | mikewest | https://freesound.org/s/414342/ | CC0 |

The sheep was re-posted by AntumDeluge at https://opengameart.org/content/sheep-baa. Its licence was checked on mikewest's own page.

A new recording needs its origin in `RECORDINGS` in `scripts/soundMaker.ts` and in the table above. `scripts/__tests__/exportedSounds.test.ts` fails without them.
