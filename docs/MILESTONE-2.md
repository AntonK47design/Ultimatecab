# Milestone 2 – Core loop

Live: https://antonk47design.github.io/Ultimatecab/ (test track: `?track=test`, tuning panel: `?debug`)

## What is in
- **City**: 6 × 6 blocks with a road grid, raised sidewalks, buildings with window facades (one draw call),
  a park, a plaza with ramps, hydrants, trash cans and pushable parked cars. Fictional street names.
- **Traffic**: 20–40 cars and vans (by graphics quality), kept around the taxi (far cars are recycled out of sight), drive in the right lane, turn at intersections,
  queue behind each other, stop for the taxi and honk. A hard hit knocks a car loose so it can be shoved;
  it is recycled out of sight later. Near misses count against traffic too. Settings: `src/config/traffic.ts`.
- **Crash damage**: hits dent the taxi where it was struck (flat-shaded vertex dents), lights break,
  bumpers hang and then fall off, the roof sign bends, a wrecked hood smokes. Visual only, resets each round.
  Settings: `src/config/damage.ts`.
- **Passengers**: 5 people wait on the sidewalks with a turquoise sign (wish icon + ride length in blocks)
  and wave when the taxi comes close. Stop next to them (< 10 km/h) to pick up.
  Three wishes plus "just a ride":
  - *In a hurry*: countdown on the card; on time = base tip + stunt tips doubled; late = half fare.
  - *Cake*: crashes and hard landings damage the cake (gauge); tip scales with what is left.
  - *Party*: every stunt tip × 3.
- **Navigation**: 3D arrow above the taxi (turquoise = passenger, pink = destination), distance label,
  pink light column at the destination.
- **Payout**: fare by blocks + time bonus against par time + stunt tips + wish tip. Extra round time per delivery.
- **Stunts and combo**: jump (airtime), drift (duration), near miss past parked cars. Each stunt raises
  the combo (+25 % per level); it runs out after 7 s without a stunt, a hard crash breaks it.
  Tips are only banked with a passenger aboard.
- **Round**: 60 s start; timer turns pink, pulses and ticks under 10 s. Results with money, rides,
  best tip, record highlight; local top 10 in localStorage.
- **Screens**: start (logo, taxi in the city, Drive, Garage placeholder, Leaderboard, Settings),
  pause (Resume, Restart, Settings, Main menu), results (Again, Continue +20 s, Double money), settings
  (music, effects, vibration, graphics quality).
- **Audio**: gibberish passenger voices (hail, destination, whee, scream, scold, cheer, ...), cash register,
  combo blips, countdown ticks, cake splat, record jingle.
- **Text**: Nunito (OFL) with tabular numbers, English/German strings in `src/ui/i18n.ts`.

## City life (added after M2)
- **Traffic**: lane-following cars on the grid, stop for the taxi, other cars and crossing pedestrians,
  honk when blocked, get knocked loose by hard hits. Tuning: `src/config/traffic.ts`.
- **Vehicle types**: sedan, compact, SUV, pickup, van, box truck and bus, shared by traffic and parked cars.
  Mix weights and colours: `src/world/vehicleModels.ts`.
- **Taxi damage** (visual only): dents, broken lights, hanging/falling bumpers, tilted roof sign, smoke.
  Tuning: `src/config/damage.ts`.
- **Facades**: fire escapes, shop signs, blade signs, green sidewalk sheds and pipe scaffolding with tarp.
  A bright billboard crossing in the centre with animated screens and news tickers (fictional brands only).
  Tuning: `src/config/decor.ts`.
- **Pedestrians**: walk the sidewalks, cross at corners (traffic waits), dive out of the taxi's path,
  get up and shake a fist. They are never hit or hurt and have no physics body. Tuning: `src/config/pedestrians.ts`.

## Tuning
All rules and money values: `src/config/rules.ts`. City layout: `src/config/city.ts`.

## Deviations / notes
- Combo timeout (7 s) added so the combo display ends on its own.
- Rewarded ads are stubbed (`LocalPlatform.showRewardedAd` shows a 1.2 s fake break); real SDKs follow in M4.
- No camera swing on delivery yet; confetti, cheer and cash sound instead.
- Parked cars and props are not reset between rounds.
- The music bus exists but there is no music track yet (planned with the audio milestone).
- Measured: about 75–100 draw calls and ~135k triangles in the city.
