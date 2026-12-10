# Milestone 5 – Progress and reasons to come back

## Districts
Four maps on the same road grid (traffic and pedestrians work unchanged), defined in `src/config/districts.ts`:

| District | Look | Landmark | Money | Unlock |
|---|---|---|---|---|
| Midtown | skyscrapers, billboard crossing | art-deco tower | ×1 | start |
| Brooklyn | brownstones, street trees, water tanks, big park | granite bridge tower with cables | ×1.25 | 2 stars |
| The Bronx | brick blocks, fire escapes, elevated train on an avenue | ballpark | ×1.5 | 5 stars |
| Harbor Docks | warehouses, container yards with ramps | ship-to-shore crane over the street | ×1.8 | 8 stars |

Switching rebuilds the world in place: everything that is not core (taxi, effects, markers)
is removed from the scene and disposed, every physics body except the taxi's is removed, then the
new district is built behind a title card (≈1–2 s). Two ways to switch:

- **From the menu** (district map, `Game.travel`).
- **While driving** (`Game.driveThrough`, the M5 acceptance "loads without interrupting the ride"):
  every district has tunnel gates at the ends of its middle avenue and street (north, east, west),
  one per other district, with the name over the gate. Open gates are dark tunnels with a light strip;
  locked ones are shutters with a padlock (driving up shows how many stars unlock it). Driving into an
  open gate shows the title card while the next district loads, then the taxi rolls out of that
  district's gate back to where it came from, with the same speed, damage, time, money, combo and passenger.
  The passenger gets a new address 3–6 blocks away (par, rush countdown and tourist sight are recalculated).

## Stars
Each district has three goals in money per round minute (`starGoals`). The best rate per district
is saved; stars unlock the next districts.

## Career (`src/game/Career.ts`, saved in the `progress` key)
- Bank: every round's money (also after Continue / Double) goes to the bank.
- Garage: Engine (top speed, acceleration), Tires (grip), Taxi meter (+1 s extra time per delivery and level), 4 levels each;
  seven paint jobs. Prices in `src/config/career.ts`.
- Daily bonus: once per day, streak of 7 days ($50 … $400), can be doubled with a rewarded ad (`daily`).
- Garage vehicles (`src/config/cars.ts`), each with its own body, colliders, sound and handling:
  - **Yellow Cab** – the all-rounder (start).
  - **London Cab** ($1,500) – tall and black with an amber roof lamp, heavy, sways more, very tight turning circle.
  - **Scooter** ($2,500) – light and quick off the line, leans into corners (wheels included), rider in a
    yellow helmet and a lit TAXI box on the rack. Physics keeps four narrow invisible wheel rays.
  The "Classic" paint job is each vehicle's own colour; other paint jobs work on all of them.
  The garage turns the selected vehicle slowly in 3D next to the panel.
- Daily task: one per day (deliveries, intact cakes, money, jumps, tourists, drifts, close calls,
  sleeping grandpas, money in a district), $250.

## Passenger wishes (all five from the brief)
| Wish | Symbol | Rule | Reward |
|---|---|---|---|
| In a hurry | stopwatch | own countdown | stunt tips doubled on time, half fare when late |
| Cake | cake | gauge drops with every hit and hard landing | big tip if the cake survives |
| Party | disco ball | wants jumps and drifts | stunt tips ×3 |
| Tourist | camera | a gold light column marks a sight (landmark, plaza, park, Times Square) | tip when the taxi passes it; the detour is added to par |
| Sleeping grandpa | Zzz | no horn, no full braking at speed, no hard crashes or landings | tip if he sleeps through; he snores while asleep |

Values in `src/config/rules.ts`.

## UI
Start screen: bank and total stars (top right), district chip with stars (opens the district map),
leaderboard and daily task on the right (landscape) or in the menu (portrait).
Results: stars of the district, next goal, money banked, unlock banner, Garage button.
Local leaderboards are per district and round length.
