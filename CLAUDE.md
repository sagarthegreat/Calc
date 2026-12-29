# CLAUDE.md: 4X game prototype

Build a playable prototype of a full-history, hex-based 4X strategy game designed as a replacement for Civilization VI multiplayer. The design is in `docs/SPEC.md`. Read it fully before writing code, and re-read the relevant section before each milestone.

## Sources of truth, in order

1. **`docs/SPEC.md`**: the design. Where it defines a rule, follow it exactly.
2. **This file**: build decisions and the overrides listed below.
3. **Civilization VI (Gathering Storm ruleset)**: the default for anything the spec does not define.

When the spec is silent, use the Civ VI mechanic. When the spec contradicts Civ VI, the spec wins. Never "fix" a spec rule back toward Civ VI.

### Overrides to the spec

- **Messengers and religious units are units.** Messengers are bought with culture and religious units with faith. Both travel to foreign cities and act there. If any line in the spec says they are abstract, this override wins.
- Keep their actions simple: one "spread" action per turn, plus auto-travel to a chosen city, so they do not become micromanagement.
- **Politics works like religion (user decision).** Each city's citizens split between government families and lean to one at a majority. Every city spreads its owner's family to itself and nearby cities; messengers convert citizens. Politics acts through loyalty (cities leaning foreign lose it) and the economic victory (rival citizens leaning to your family boost your goods there). There are no unique philosophies, tenets, solidarity, restlessness or ideological wars.
- **Civilian goods are a city-center project that acts like tourism (user decision).** The Civilian Goods project turns a city's production into goods and ends every queue. Goods value builds presence in every met rival each turn; economic victory is presence beating every rival's home market, which grows with its production.

## Filling gaps with Civ VI

Use Civ VI behavior as the default for:

- Map generation, terrain yields, features, resources, rivers, coasts
- City founding, growth, food, housing-equivalent limits (combine with the spec's amenity rules)
- Districts, buildings, wonders, adjacency
- Tech and civic tree structure and era pacing
- Religion: founding, beliefs, spread pressure, the religious victory
- Tourism and the culture victory
- Space race projects and the science victory
- Great people
- Policy cards and government slots (the spec defers policy card design: use Civ VI's system as a placeholder, wired to the spec's government families and tiers)
- Unit stats, promotions, upgrade lines, movement and zone of control (adapted to armies, below)
- City combat, walls and city ranged attacks
- Barbarians and city-states (include them only if cheap; they are not required)
- Basic AI behavior

### Intellectual property: copy mechanics, never expression

Game mechanics may follow Civ VI. Names, text, art, icons, music, leader presentation, quotes and tooltip wording must be original. Do not use Firaxis's names for unique units, buildings, districts, abilities, great people or eras, and do not use "Civilization," "Sid Meier" or "Eureka" anywhere in the product. When a Civ VI concept needs a name, invent a plain descriptive one and record it in `docs/DECISIONS.md`. Use the spec's civ roster, which was chosen to avoid Civ's picks.

## Spec rules that deliberately differ from Civ VI (do not revert)

- Population multiplies city yields; amenity demand per citizen grows faster than population.
- Civilian goods are pooled empire-wide and made by the Civilian Goods city project (see overrides). Goods value = quantity × quality. Happiness from goods has diminishing returns per citizen.
- Migration follows city attraction; loyalty is only at risk once a city falls to 1 population.
- Tech and civics diffusion only happen through trade routes. Trade routes are abstract agreements, with no trader units.
- Units fight in armies led by generals. Morale is tracked per army and scales combat strength (0 morale = 0 strength).
- No binding deals. War weariness, grievances, government solidarity and restlessness work as the spec describes.
- Governments come in families across three tiers, with the spec's switching rules. Families spread between cities like religions (see overrides).
- Victories: science, culture and religious work as in Civ VI. Domination follows the spec; economic works like tourism (see overrides).
- Naval combat uses sea regions; air strikes are chosen per wing per turn, as the spec describes.

## Tech stack

- **Language:** TypeScript (strict), pnpm workspaces.
- **`packages/engine`:** pure, deterministic rules engine. No DOM, no randomness without the seeded RNG, all state serializable. Every game action is a command applied to state. This makes replays, tests, AI and multiplayer straightforward.
- **`packages/sim`:** headless CLI that runs many AI-vs-AI games and writes metrics to CSV.
- **`apps/client`:** Vite + PixiJS hex renderer with a plain HTML/CSS UI.
- **Tests:** Vitest. Every rule in the spec gets at least one unit test in the engine.
- **Balance data:** every number lives in `data/balance.json` (or typed TS config), never hard-coded. The spec's placeholder values go there first.

If the user asks for another engine (Godot, Unity), keep the same split: a deterministic rules core separate from rendering.

## Milestones

Finish and test each before starting the next. After each, update `docs/DECISIONS.md` and summarize what changed.

1. **Engine skeleton:** hex grid, seeded map generation, cities, yields, turn loop, save and load.
2. **Economy simulation (headless):** population, amenities with superlinear demand, civilian goods, trade routes, goods comparison, diffusion, migration, loyalty. Run 500+ AI games in `packages/sim` with 4–8 civs and report: whether the leader's lead grows or shrinks over time, how often refusing trade pays off, and the leader-versus-laggard split of trade science and gold against diffusion. Share these results before building further; they decide the balance.
3. **Playable single player:** client rendering, city screens, production choices, basic AI, hotseat.
4. **Combat:** armies, generals, morale steps, war weariness, terrain, visibility, flanking, encirclement, conquest.
5. **Politics and religion:** philosophy and ideology stats, government families and tiers, switching, messenger and religious units, influence counters, grievances, solidarity, restlessness.
6. **Victories:** all five, each with a visible progress meter against every rival.
7. **Naval and air:** sea regions, blockades, raiders and privateers, air wings and strikes.
8. **Online multiplayer:** server-authoritative engine, simultaneous turns.

## Working rules

- **Open questions do not block work.** The spec lists them. Pick the simplest reasonable answer, put the number in balance data, log it in `docs/DECISIONS.md` with the reason, and keep going.
- **Complexity guardrail:** every system must be explainable in one tooltip sentence, and the UI must show a decision's effect before the player commits (for example, a trade route preview showing diffusion, gold and goods comparison). If a mechanic needs more, flag it to the user instead of building it.
- **No micromanagement:** prefer empire-level settings and automation over per-unit or per-city chores.
- Keep the engine free of UI concerns and the client free of game rules.
- Commit at the end of each working milestone with a clear message.
