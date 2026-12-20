# Decisions log

Every choice the spec leaves open, every Civ VI default we adopted, and every invented name. Numbers live in `data/balance.json`; this file says why.

## Build and architecture

| Decision | Why |
| --- | --- |
| TypeScript monorepo (pnpm): `packages/engine` (rules), `packages/sim` (headless batch runner), `apps/client` (Vite + PixiJS). | The tech stack in CLAUDE.md. Runs in any browser on PC and Mac; a desktop wrapper (Electron/Tauri) can be added later without touching the engine. |
| Engine commands **mutate state in place**; `cloneState()` gives a copy when needed. | 500+ game simulations need speed (~5 ms per turn with 6 civs). Determinism holds because all randomness goes through the RNG stored in state. |
| The full balance table is copied into each `GameState`. | Saves and replays stay reproducible even after `data/balance.json` changes, and the simulator can run variants side by side. |
| RNG: mulberry32, one 32-bit integer in state. The AI uses its own RNG derived from `(seed, turn, player)`. | Serializable, and AI decisions never perturb the game RNG. |
| Turn model: players issue commands, then `endTurn`; once every human has ended, AI players act and the world turn is processed. | Supports hotseat now and simultaneous online turns later (spec open question "simultaneous or sequential": **simultaneous**, world resolution at round end). |
| Maps do not wrap horizontally by default (`map.wrapX` is supported in the engine but off). | Keeps the first client simple. Turning it on is a balance flag. |
| Rivers are a per-tile flag, not edge-based. | Simpler generation and tooltips; "attacking across a river" in milestone 4 will treat attacking into a river tile from a non-river tile as a crossing. |

## Milestone 1: map, cities, yields

| Topic | Choice | Source |
| --- | --- | --- |
| Map | Pointy-top hexes, odd-r offset layout. Fractal value-noise continents (40% land), latitude-based terrain, hills/mountains by elevation, rivers flow downhill from high ground, small water bodies become lakes. | Civ VI style |
| Terrain yields | Grassland 2F, plains 1F1P, desert 0, tundra 1F, coast 1F1G, ocean 1F, lake 2F1G; hills +1P; forest +1P, jungle +1F, marsh +1F, floodplain +1F, oasis 3F1G, reef 1F1P. | Civ VI |
| Resources | 10 bonus, 5 strategic, 20 luxury types (generic real-world names). Every start gets a luxury within 3 tiles. | Civ VI |
| Starts | Settler, warband and scout. AI settles in place on turn 1. | Civ VI |
| Cities | Work radius 3; citizens auto-work the best tiles (no tile micromanagement). Growth cost `15 + 8(p-1) + (p-1)^1.5`, 2 food per citizen. | Civ VI + spec pillar 5 |
| Population as multiplier | Each citizen works a tile **and** adds 3% to every city yield (`popYieldBonusPerCitizen`). Citizens also give 0.5 science and 0.3 culture each. | Spec |
| Housing | 5 (fresh water) / 3 (coast) / 2; growth halves at housing − 1 and stops at housing. Combined with the spec's amenity rules, not replaced by them. | Civ VI + CLAUDE.md |
| Borders | Culture buys the best adjacent tile; cost `10 + (6 × tiles)^1.3`. | Civ VI |
| Districts | Auto-placed on the best-adjacency tile when completed (no placement chore). Cap: 1 + 1 per 3 population; housing districts ignore the cap. | Civ VI adapted to "no micromanagement" |
| Builders | 3 charges, automated by default (they pick tiles themselves). Improvements are instant, as in Civ VI. | CLAUDE.md "prefer automation" |
| Production switching | Changing the queue keeps stored production. | Simplification |
| Purchases | Gold or faith at 2× production cost; districts cannot be bought. | Civ VI-like |
| Contact | Civs meet when their cities or units come within 14 tiles, or when both know Cartography. | Simplification of Civ VI contact |
| Score (for the turn limit and for metrics) | 2/tech, 1/civic, 1/citizen, 3/city, + domestic goods value / 400. | Placeholder |

## Milestone 2: economy (spec rules and the open questions they needed)

| Spec rule / open question | Choice |
| --- | --- |
| Amenity demand grows faster than population | `demand = 0.35 × (pop^1.4 − 1)`. A city at 5 needs 3, at 10 needs 8.4, at 20 needs 23. |
| Amenity sources | Luxuries (each improved type serves up to 4 cities, neediest first), buildings and districts, the palace, national mood, civilian goods. |
| **How do national mood and city amenities combine?** | Mood sets a flat amenity modifier in every city: Jubilant +2, Content +1, Uneasy 0, Discontent −1, Unrest −2. City amenities do not feed back into mood (no loop). |
| National mood | `62 + government bonus`; −10 while the treasury is negative. War weariness, grievances, solidarity and restlessness join in milestones 4–5. |
| Surplus and deficit | Surplus: +8% growth per amenity, up to +30%. Deficit: no growth, and the deficit accumulates; every 8 points the city loses 1 citizen, never below 1. |
| **Civilian goods: "a city stops while it builds"** | A city with an empty queue turns its production into goods. Goods are a per-turn flow (like science), pooled empire-wide. |
| Better goods cost more production | Goods per production = `1 / quality^0.5`, so value (quantity × quality) still rises with quality. |
| Goods quality | `(1 + 0.03 × techs + 0.2 × era) × (1 + 0.05 × (luxuries + 1 × monopolies))`. A monopoly counts double (multiplier 2); Venice's counts quadruple. Japan gets 1.5× the per-tech gain. |
| **How steep are diminishing returns, and how much does quality raise the ceiling?** | Happiness per citizen `h = r × k × ln(1 + g/k)`, where `g` = goods per citizen, `r` = consumed quality / reference quality, knee `k = 0.8 × r`. The slope is `r` at first (full value) and falls off past the knee; better goods raise both the value and the knee. Amenities from goods = 0.9 × h × population. |
| **What citizens compare against** | Reference quality = own quality + 0.6 × (best trade partner's quality − own), upward only. A civ with no partners compares only with itself. |
| **Does the proposed trade model work?** (price set by the quality gap) | Each civ offers `exportShare` of its pool (an empire setting, default 30%), split evenly across partners. Price per unit = `0.5 × quality × clamp(q_seller / q_buyer, 0.25, 3)`. Buyers absorb up to 0.6 goods per citizen; the rest stays home. The buyer pays 50% of the seller's revenue (capped by its treasury); the other half is new money from trade. |
| GDP | Goods produced × quality, home or exported. |
| **Market dominance tallies** | Exports add `quantity × quality` to a per-rival total; each civ's **own** goods consumed at home add to its defence total (imports do not defend). The victory check comes in milestone 6. |
| Trade routes | Abstract agreements: one per pair of civs, both must accept, either may cancel at any time. Capacity = 1 + 1 per 4 cities + Currency, Banking, Political Economy, Foreign Exchange, Exploration, Globalization + 1 per Market Quarter or Harbor. |
| Trade route science ("scaled by the other partner's output", but "the stronger civ gets more") | `0.05 × own^0.75 × partner^0.25` per agreement. Rises with the partner's science; the stronger partner gets more in absolute terms. Self-weight 0.75 is a balance knob. |
| **How big are tech and civic diffusion discounts?** | 8% per trade partner that already knows it, capped at 25%. Civics: same × (1 + 0.5 × outlook). Leaders pay full price. Chosen from the milestone 2 sweep (see `results/m2-economy`). |
| Migration attraction | `1.0 × amenity balance per citizen + 0.4 × cultural pull + 0.5 × goods amenities per citizen`. Cultural pull = the civ's culture per citizen relative to the world average (capped at ±1) × (1 + 0.5 × outlook). An absolute culture term made big civs snowball in early tests. |
| Migration mechanics | Each city with ≥2 population builds emigration points toward its best destination (attraction gap above 0.15, weighted by distance); at 12 points one citizen moves. |
| **Cross-border migration gate** | Mutual open borders, not at war. Trade alone does not allow it (spec). |
| **Migration range by mobility tech** | 6 tiles; The Wheel 8; Railways 14; Flight 40. Rome +3. |
| **Do migrants carry anything?** | No (simplest). |
| Loyalty | Only 1-population cities lose loyalty. Pressure = population × max(0.25, 1 + amenity balance) × (1 − distance / 10), within 9 tiles. Change per turn = 12 × (own − strongest foreign) / (own + strongest foreign). Insular civs resist up to 30%; Inca hill cities resist 60% more. At 0 the city flips to the strongest foreign pressure. |
| Governments | The spec's families and tiers. Chiefdom (tier 0) at start. Tier 1 of every family unlocks with Statecraft; each family's tier 2 and tier 3 have their own civic. Moving up a tier is instant; a sideways switch takes 2/3/4 turns (by target tier) with production, science and culture paused. |
| Policy cards (deferred) | Placeholder: each government grants a small flat bonus and mood. |

## Invented names (Civ concepts that needed a name)

| Concept | Our name |
| --- | --- |
| Eras | Dawn Age, Iron Age, Age of Keeps, Age of Sail, Age of Steam, Age of Engines, Atomic Age, Network Age |
| Starting government | Chiefdom |
| Campus | Academy Quarter (Scriptorium, College, Laboratory) |
| Holy Site | Shrine Grounds (Chapel, Great Temple) |
| Theater Square | Arts Quarter (Playhouse, Gallery, Broadcast Tower) |
| Commercial Hub | Market Quarter (Bazaar, Counting House, Exchange) |
| Harbor | Harbor (Beacon, Dockyard, Port Authority) |
| Industrial Zone | Workshop Quarter (Forge, Mill Works, Power Station) |
| Entertainment Complex | Pleasure Gardens (Arena, Menagerie, Stadium) |
| Aqueduct | Waterworks (Sewers) |
| Neighborhood | Residential Quarter |
| Palace | Seat of Government |
| Monument | Standing Stone |
| Warrior | Warband (upgrades to Spear Company) |
| Inspiration/boost mechanic | not used |
| Techs and civics | Own list in `content/research.ts` (for example Star Lore, Gearworks, Scholasticism, Political Economy, Statecraft, Guild Charters, Divine Mandate, Total State) |

## Milestone 2 findings that changed balance

- **Absolute cultural pull snowballed.** With pull proportional to total culture, the largest civ drew migrants until its cities ran −10 amenities. Fixed by making pull relative to the world's culture per citizen.
- **Trade science and diffusion were too strong at the first guess** (0.12 route rate; 15% per partner capped at 45%). Trade science was about 50% of a civ's own science and diffusion saved laggards 120% of theirs, so tech gaps vanished and the tree finished by turn 250. The sweep in `results/m2-economy/summary.md` picked 0.05 and 8% / 25%.

## Milestone 3: playable single player

| Topic | Decision |
| --- | --- |
| Client build | Vite with `vite-plugin-singlefile`: `pnpm build` writes one self-contained `apps/client/dist/index.html` that runs from disk (double-click on PC or Mac) or any static host. No install step for players. |
| Rendering | PixiJS v8 with vector-drawn hexes and glyphs (no image assets). Pointy-top hexes; pan by drag, zoom by wheel, pinch or the on-screen buttons. |
| Rivers | Map generation now stores `riverFlow` (the downstream tile) per tile, so the renderer draws continuous rivers that merge instead of guessing edges. Rivers stop when they join an existing river. |
| Fog of war | Each player keeps an `explored` list in state (serializable). Units reveal by sight range (2, +1 on hills); cities reveal radius 3. Unexplored tiles are hidden; explored but unseen tiles are dimmed and hide foreign units. |
| Moving units | Tap a tile to preview the path and turn count, tap it again (or press Move) to confirm. Long paths continue automatically on later turns. |
| No micromanagement | Builders and scouts can be set to automate; a "Units" button cycles units that still have moves; humans' automated units run during the world turn. A city with an empty queue makes civilian goods, shown as an explicit production choice with its output. |
| Previews before commit | Production options show turns to finish and gold price; research shows the diffusion discount; trade proposals show science, gold, diffusion and the goods comparison; the export slider shows its effect on gold and home amenities. |
| Hotseat | Several human seats in one game. The world turn runs when every human has ended their turn; a handoff screen hides the map between seats. |
| Saves | Autosave to browser storage each turn, plus export to clipboard and import from a file or pasted text (downloads are not assumed to work in every host). |
| Mobile | Same build works on phones: compact HUD with scrolling button rows and a bottom-sheet panel. PC and Mac are the main targets. |
