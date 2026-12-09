# Milestone 6: districts that drive differently (phase 1)

Every district now has its own road surface, rule, passengers, difficulty and sound. All values are in `src/config/districts.ts`.

| District | Road (grip) | Rule shown at start | Passengers | Rides (blocks) | Money | Unlock |
|---|---|---|---|---|---|---|
| Midtown | asphalt (1.0) | Rush hour: hurried passengers tip double when on time | many in a hurry | 2–5 | ×1 | 0 ★ |
| Brownstones | cobble (0.88) | Every crash costs tip; a clean ride pays +30 % | cakes, grandpas | 2–7 | ×1.25 | 2 ★ |
| Harbor | gravel (0.74) | Jumps pay double | party guests | 3–8 | ×1.5 | 5 ★ |
| Financial District | asphalt, more traffic, tall towers | Every second saved pays double | bankers in a hurry | 4–9 | ×1.8 | 8 ★ |

- The rule is shown as a toast when a round starts and when arriving in a district, on the district cards and under the district chip on the start screen. Rule values are in `ruleConfig`.
- Later districts have more traffic or less grip and longer rides, but pay more.
- Sound: each district has an ambience bed (city, birds, harbour with gulls and ship horns), distant honks and sirens at its own rate, and a music variant (`musicRate`, lowpass `musicTone`).
- New CC0 sounds: `gulls.mp3`, `shiphorn.mp3`, `amb_birds.mp3` (see `public/sfx/CREDITS.md`).
- District names are localised (`nameDe`, `dname()`).

## Look per district
Each district has its own style (`theme` in `districts.ts`), built in `src/world/DistrictDress.ts` (lamps, centre crossing, plazas, roofs, harbour waterfront, ground textures) and `src/world/CityDecor.ts` (facades, shop names, screens):

| District | Streets | Centre crossing | Extras |
|---|---|---|---|
| Midtown | billboards, fire escapes | Times-Square-style screens | art-deco tower |
| Brownstones | rowhouses in mixed colours, stoops with railings and door lamps, bay windows, flower boxes, cornices, chimneys, autumn trees, cast-iron lamps, cobble texture | string lights and bunting, café tables, cinema marquees | fountains on the plazas |
| Harbor | warehouses with roll-up doors, hazard posts, sawtooth roofs, painted signs, sodium lamps, concrete slabs | party lights, neon signs, flags | quay with water, moored container ship, quay cranes, tug, sailboats, lighthouse with a turning beam, gulls; anchor sculptures |
| Financial District | glass towers (shiny curtain walls), stone pilasters, lobby canopies with flags, helipads and spires with red lights, steel lamps | stock tickers and market screens | stock exchange with columns (drive up the steps), golden globes on the plazas |

Shop names, blade signs, screen ads and ticker texts are fictional and themed per district.

## Next
- Phase 2: obstacles per district (traffic lights and jams, speed bumps and double-parked vans, harbour basin, cranes and container jumps, dead ends, tunnels with reverb, garage shortcuts).
- Phase 3: Park district, Bridge & Island district (wind, toll gates), rival taxis.
