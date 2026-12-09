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

## Next
- Phase 2: obstacles per district (traffic lights and jams, speed bumps and double-parked vans, harbour basin, cranes and container jumps, dead ends, tunnels with reverb, garage shortcuts).
- Phase 3: Park district, Bridge & Island district (wind, toll gates), rival taxis.
