# Milestone 4 – Platform integration (Playgama Bridge → Playgama, YouTube Playables, …)

## What's new
- **Playgama Bridge SDK** (`@playgama/bridge`, shipped inside the build, no CDN request).
  - It is the first script in `<head>`.
  - `main.ts` initialises it before loading any game code (the game is a dynamic import).
  - Loading progress is reported to the platform.
  - `game_ready` is sent after the first rendered frame.
- **Saving only through Bridge storage**: `src/game/Save.ts`, keys `settings`, `scores`,
  `audio`, `progress`.
  - All keys are read in one call at startup.
  - Writes happen only on real changes: settings, a round result, sliders on release.
  - No `localStorage` is used anywhere.
- **Pause and audio state**:
  - The platform's `isAudioEnabled` is applied at startup, then its audio and pause events
    are followed.
  - Ads and tab switches mute and freeze the game.
  - New sound on/off button (top right, saved).
- **Ads**:
  - Rewarded: "Continue +20 s" (once per round) and "Double money". The reward is granted only
    on the `rewarded` state. The buttons are hidden where rewarded ads are not supported.
  - Interstitial: when leaving the results of every second round (Again / Main menu). The SDK
    decides frequency on top.
  - On our own website (SDK mock platform) a 1.2 s fake "AD" break stays, so the flow can be
    tried.
- **Leaderboards**:
  - `money_1min` (main), `money_2min`, `money_3min`, `money_5min`, `money_10min` are set in
    `public/playgama-bridge-config.json`.
  - The score goes to the board of the chosen round length wherever the platform has
    leaderboards (YouTube: the main board).
  - The local top 10 stays.
- **Lifecycle messages**: `level_started`, `level_completed`, `level_paused`, `level_resumed`.
- **Controls follow `device.type`**:
  - Touch buttons and touch hints on phones and tablets only.
  - Keyboard hints on desktop.
  - Esc is no longer used: pause is **P**.
- **Onboarding**: the first round shows short prompts. They cover finding a passenger,
  stopping next to them, following the arrow and stopping in the light, then a tip about
  stunts. They are remembered in the save.
- **Language**: English (default and fallback, rule 3.4.1). The German strings are kept but
  not offered.

## Playgama console
- Draft game "Taxi Mayhem" (id `cmxfxatbt0zp9l90h0eb60ot0`).
- Category Driving, description and how-to-play filled in.
- Devices: desktop, Android, iOS. Landscape. English.
- Archive `taxi-mayhem-0.4.0` uploaded.

## Open points against the Playgama / YouTube rules
- **3.3.2**: sound "synthesized in code ... is not accepted". All our audio (engine, music,
  voices, ambience) is procedural Web Audio. To pass moderation it has to become recorded or
  produced audio files (ogg/mp3).
- **YouTube Playables**: requires portrait **and** landscape. The game is landscape-only
  (rotate hint).
- Covers (square, portrait, landscape) are still missing in the console.
