# Milestone 3 – Midtown complete

## What's new
- **Round length**: on the start screen (and the leaderboard) choose 1, 2, 3, 5 or 10 minutes.
  Deliveries still add time. Records and the leaderboard are kept separately per length.
  Choices: `rules.roundMinutes` in `src/config/rules.ts`.
- **Midtown, 10 × 10 blocks** (was 6 × 6), with the billboard crossing in the very centre.
  - Skyscraper core: buildings get taller towards the middle (`centreHeightBoost`).
  - Landmark: a fictional art-deco tower with setbacks, a golden crown and a needle spire.
  - Park of 2 × 2 blocks, two plazas with ramps.
  - Two building sites: plywood fence with gaps to drive in, dirt jump ramps, crates, cones,
    pipes and a tower crane.
  - More scaffolds, new fictional street names.
  - Layout: `src/config/city.ts`.
- **Passengers in a big city**: waiting passengers appear within 170 m of the taxi; any left far
  behind wave somewhere closer instead. Rides go up to 9 blocks.
- **Dynamic music** (`src/audio/Music.ts`): a procedural surf / garage-rock band.
  - Instruments: drums, bass, distorted rhythm guitar, tremolo-picked lead with spring echo,
    clean arpeggio guitar.
  - Menus: calm arpeggio, bass and soft hats.
  - Driving: full band, with a drum fill and a crash as it comes in.
  - Under 10 s: tempo 152 → 168 BPM, four-on-the-floor kick, tambourine, claps and tom fills.
  - Combo 3+: the lead guitar plays the melody.
  - Changes always happen on the next bar line. The composition is original.
- **City ambience** (`src/audio/Ambience.ts`, its own bus):
  - A traffic bed that swells towards the centre.
  - Distant sirens every 14–32 s.
  - Pigeons cooing and fluttering near the park and plazas.
  - Jackhammers and steel clanks near building sites and scaffolds.
  - All synthesised and spatial.
- **Performance**:
  - The static city is merged per 150 m render chunk, so the camera frustum skips what is off
    screen. Façade metal shares the static layer.
  - Props are instanced (one draw call per kind).
  - Camera far plane = fog end.
  - View distance per graphics quality: low 150 m, medium 190 m, high 220 m.
  - Dynamic resolution as before.

## Measured (desktop, software GL)
About 90–100 draw calls and 230–270k triangles in the city. Targets: under 150 calls and under 300k
triangles.

## How to test
- Start screen: pick a round length, drive, check the timer (e.g. 10:00).
- Listen:
  - The menu music is calm; the band kicks in when you press Drive.
  - Chain stunts to combo 3 and the lead guitar comes in.
  - In the last 10 s the tempo rises and percussion joins.
- Drive to the building sites:
  - East of the centre (south-east of the billboard crossing): crane, ramps, jackhammer noise.
  - North-west corner.
- The art-deco tower is north-east of the centre. The park is in the south-west.

## Tuning
- Music and ambience: `src/config/audio.ts`.
- City: `src/config/city.ts`.
- View distance: `src/config/game.ts`.
