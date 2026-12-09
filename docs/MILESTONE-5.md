# Milestone 5 – Progress and reasons to come back

## Districts
Four maps on the same road grid (traffic and pedestrians work unchanged), defined in `src/config/districts.ts`:

| District | Look | Landmark | Money | Unlock |
|---|---|---|---|---|
| Midtown | skyscrapers, billboard crossing | art-deco tower | ×1 | start |
| Brooklyn | brownstones, street trees, water tanks, big park | granite bridge tower with cables | ×1.25 | 2 stars |
| The Bronx | brick blocks, fire escapes, elevated train on an avenue | ballpark | ×1.5 | 5 stars |
| Harbor Docks | warehouses, container yards with ramps | ship-to-shore crane over the street | ×1.8 | 8 stars |

Switching rebuilds the world in place (`Game.travel`): everything that is not core (taxi, effects, markers)
is removed from the scene and disposed, every physics body except the taxi's is removed, then the
new district is built behind a title card (≈1–2 s).

## Stars
Each district has three goals in money per round minute (`starGoals`). The best rate per district
is saved; stars unlock the next districts.

## Career (`src/game/Career.ts`, saved in the `progress` key)
- Bank: every round's money (also after Continue / Double) goes to the bank.
- Garage: Engine (top speed, acceleration), Tires (grip), Taxi meter (+3 s per round), 4 levels each;
  seven paint jobs. Prices in `src/config/career.ts`.
- Daily bonus: once per day, streak of 7 days ($50 … $400), can be doubled with a rewarded ad (`daily`).
- Daily task: one per day (deliveries, money, jumps, drifts, close calls, money in a district), $250.

## UI
Start screen: bank and total stars (top right), district chip with stars (opens the district map),
leaderboard and daily task on the right (landscape) or in the menu (portrait).
Results: stars of the district, next goal, money banked, unlock banner, Garage button.
Local leaderboards are per district and round length.
