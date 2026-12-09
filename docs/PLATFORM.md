# Platform integration (Playgama, YouTube Playables, other Bridge portals)

## Leaving a round
Leaving a round from the pause menu (Main menu or Restart) still counts:
- the money is banked into the career,
- the round is entered in the local top 10 (when it earned money),
- the leaderboard score is sent.

## Leaderboards
Leaderboards are listed in `public/playgama-bridge-config.json`.

| Board | Use |
|---|---|
| `best_round` | **Main board.** The best single round over every length and district. |
| `money_1min` … `money_10min` | One board per round length. |

- **Playgama:** the boards run as Bridge SaaS leaderboards (`saas.leaderboards.platforms: playgama, qa_tool`). All six exist in the developer console, with "best score" mode and highest first.
- **YouTube:** only `best_round` is sent. It always holds the best round in the save, so the score YouTube shows matches the game's own save.
- **The Leaderboard screen:**
  - It has a *World* tab wherever the platform can be read (`in_game`, e.g. Playgama SaaS or Yandex).
  - It has a *World ranking* button where the platform has its own overlay (`native_popup`).
  - The local list per district always stays.

## Ads
- **Interstitial** (`round_end`): requested at every natural pause, i.e. after each round when leaving the results or a paused round. The Bridge decides whether one really shows. There is no extra counter in the game.
- **Rewarded:**

  | Placement | Reward |
  |---|---|
  | `continue` | +20 s, once per round |
  | `double` | Doubles the round's money |
  | `daily` | Doubles the daily bonus |
  | `garage_cash` | +$250 in the garage, 3 per session |
  | `test_drive` | One round with a vehicle you have not bought yet |

- **Banner** (`menu`, bottom): shown on menus, pause and results, and hidden while driving. Only where `isBannerSupported` is true; that is false on Playgama and YouTube.
- On our own website (SDK mock) a 1.2 s fake "AD" break stands in for rewarded videos.

## In-app purchases
- Products: `remove_ads` (permanent), `coins_small` ($2,000) and `coins_large` ($6,000). They are listed in the Bridge config and in `src/config/shop.ts`.
- The shop appears in the garage only when the platform's catalog lists a product. Prices and titles come from the platform dashboard.
- `remove_ads` turns off interstitials and banners. Rewarded videos stay, because the player chooses them.
- Purchases still pending from a lost connection are granted and consumed on start.
- **Not done yet:** the products are not created in the Playgama console. `replace_in_app_products` needs the owner's explicit yes.

## Platform rules handled
- **Language:** taken from `platform.language` (`de` → German, everything else → English). No `navigator.language`.
- **YouTube:**
  - No Page Visibility API: pausing comes only from the SDK's pause events. Other platforms still mute and drop input when the tab is hidden.
  - No in-game mute button; YouTube has its own.
- `in_game_loading_started` / `in_game_loading_stopped` are sent around every district rebuild (travel and drive-through).
- **Analytics** (`analytics.send`):
  - `round_finished`, `round_left`
  - `tutorial_completed`
  - `upgrade_purchased`, `car_bought`
  - `district_travel`, `district_drive_through`
  - `rewarded_garage_cash`, `rewarded_test_drive`
  - `iap_purchased`, `iap_restored`
  - `all_stars`, `webgl_context_lost`
- **WebGL context loss:** the game pauses and stops drawing until the context is restored.
- **Frame rate:** capped at 60 fps, so 120 Hz screens don't burn battery.
- **Daily bonus popup:** not in a player's very first session; it appears from the next one on.
- **All stars:** when the last star of the game is earned, the results say the whole city is done for now and more districts will follow (YouTube design guideline: say when there is no more content).

## Sound (Playgama 3.3.2: no sound synthesized in code)
Every sound is a recording released under **CC0** on Freesound.
- **Files:** 47 small mp3 files plus two music loops in `public/sfx`, about 1.9 MB in total.
- **Sources:** `public/sfx/CREDITS.md` lists every source with its link and author.
- **Preparation:** `tools/sfx/process.py` cuts, loops, level-matches and encodes the recordings. `tools/sfx/picks.txt` lists the source ids.
- **Loading:** the sounds are fetched after the first playable frame, so loading time is unchanged. They are decoded once the player first taps or presses a key.
- **Music:** streamed through audio elements, so phones don't hold a decoded minute of stereo in memory. In the last seconds of a round it plays faster at the same pitch. It pauses with every pause, ad and platform pause.
- **Engine:** each vehicle has its own engine recording:

  | Vehicle | Recording |
  |---|---|
  | Yellow cab | Mini Cooper |
  | London cab | Diesel |
  | Scooter | 2-stroke scooter |

  The loop's pitch follows the rpm, and it opens up with throttle.
- **Voices:** one voice actor's NPC lines ("Hey", "Let's go", "Whoooo", "Nooo", ...). Each passenger plays them at its own pitch.
- **Code:** no oscillators and no generated noise are left in the code.

## Test button (our website only)
On `*.github.io` and `localhost`, Settings has **"TEST: unlock everything"**. It unlocks:
- every district, with three stars,
- every vehicle and paint job,
- every upgrade, at its maximum level,

and adds $100,000. The same build goes to the portals, so the button is decided at runtime from the host name. The portals never show it.
