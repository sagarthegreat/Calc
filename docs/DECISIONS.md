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

## Milestone 4: combat

Every rule below has a unit test in `packages/engine/test/combat.test.ts`; numbers live in `data/balance.json` under `combat`.

| Topic | Decision |
| --- | --- |
| Armies | A military unit on the map is an army of 1+ units. Without a general an army holds 2 units; with one it holds 4. New units join an army standing in their city when there is room. Armies merge and split on command; one army per tile. |
| Generals | Built in cities (70 production). Cap: 1 + 1 per 3 cities. A general adds +10 to the army's base morale and cuts morale losses by 40%. |
| Strength | Army strength = its best unit's strength + a size bonus (+8 for 2 units, +14 for 3, +18 for 4), then percentage modifiers, then the morale multiplier. Ranged support adds +5% per ranged unit to a melee attack. |
| Morale curve | The spec's table, linear between points: 0 → 0%, 25 → 60%, 50 → 85%, 75 → 100%, 100 → 110%. Base morale comes from the national mood band (spec step 1). |
| Morale changes | Win a fight +5; lose −8; heavy damage (40+ in one fight) −10 more; ambushed −20. Offensive civs (posture ≥ 0.3) get +5 per unit killed and +3 per hit on a city (doubled for Mongolia). Defensive civs (posture ≤ −0.3) fight at +10 morale inside their borders, +10 more on rough terrain, and their morale losses shrink by up to 50% in wars they did not start. Resting in own territory moves morale 10 per turn back toward base. Encircled armies lose 15 per turn and surrender at 0. Ideological war, alliances, grievances and solidarity morale: see milestone 5. |
| Damage | Civ-style exponential: damage = 30 × (attacker / defender)^1.5, ±20% roll. Health is shared by the army; each time it empties, the weakest unit is lost and the rest regroup at +50 health (overflow carries, so a crushing hit can kill several). |
| Terrain | Hills +25% defense, forest and jungle +20% defense; attacking an army that stands on a river −25%; attacking out of marsh −20%; cavalry armies charging onto open flat ground +20%. Mountains stay impassable. Rivers run through tile centers in this map model, so "across a river" means attacking a river tile from a non-river tile. |
| Flanking | Each other army of the attacker next to the target adds +10% (+20% for an all-cavalry army). A flanker standing on a river tile does not count (rivers anchor the flank; mountains and water cannot hold armies anyway). The Pike Drill promotion cancels the cavalry extra. An army hit in melee is pinned: it can fight but not move away until its next turn ends. |
| Zone of control | Entering a tile next to an enemy army or city ends movement. |
| Visibility | Sight 2 (3 from hills or mountains). Forest, jungle and hills block sight beyond them; a viewer on hills sees over all but mountains. Armies in forest or jungle are hidden from enemies until an enemy unit or city is adjacent, or a scout or cavalry army sees them. An army that starts its turn hidden from its target attacks as an ambush: +25% and −20 morale to the target. |
| Promotions | Experience: 4 per fight, +6 per kill; veteran levels at 10/30/60 xp give +5% each and one promotion each: Drilled (+10% attack), Entrenched (+10% defense), Pike Drill (infantry: ignores the cavalry flanking extra). |
| Upgrades | Pay gold (difference in production cost, minimum 10 per unit) inside your borders to move every unit up its line. |
| Upkeep | 1 gold per unit (+1 per 200 production of unit cost), the 2 cheapest units free; +1 per general. |
| Cities | 200 health, +25 per turn when not attacked. Strength = the owner's best melee unit strength, +6 with a garrison, +3 for the capital, +15% on hills, scaled by the owner's base morale. Walls (Stone Walls, Bastions, Earthwork Ramparts) each add 100 wall health that absorbs damage first; non-siege attacks do half damage to walls; walls repair 10 per turn. A walled city automatically strikes the most damaged enemy army within 2 tiles each turn (no micromanagement). A melee army captures a city whose health and walls are both at 0. |
| Conquest | Population lost = 45% − 25% × the city's attraction under the new owner, clamped to 10–75% (Ottomans halve it). The conqueror's national mood drops by 3 for 10 turns. The conqueror keeps or razes the city; original capitals cannot be razed. A civ with no cities and no settlers is eliminated. |
| War weariness | +1 per turn per war, +3 per unit lost, +12 per city lost, −2 per unit killed, −8 per city captured; −4 per turn at peace. Each point costs 0.25 national mood (max −40). Offensive civs: wins count up to double, losses up to 1.5×. Defensive civs: time weariness up to double in wars they declared; losses up to 60% lighter when defending. |
| War and peace | Declaring war ends trade agreements and open borders with the target. Peace can be offered after 8 turns of war, with gold and cities in either direction; on peace, armies inside the other side's borders go home. Nothing binds anyone. |
| AI | Target army size 0.7 units per city (+0.5 × offensive posture, +1.2 at war); unit class mix 50% infantry, 25% ranged, 15% cavalry, 10% siege. Considers war from turn 40 with a 2% × (0.5 + posture) chance per turn, only against a reachable neighbor it outguns 1.6:1 (more for defensive civs). Marches on the nearest enemy city, attacks when the preview favors it, falls back to heal under 35 health or 30 morale, and offers peace once weariness, war length and losses add up. |

### Invented names (milestone 4)

| Concept | Our name |
| --- | --- |
| Infantry line | Warband, Spear Company, Shield Line, Pike Square, Musket Line, Rifle Line, Infantry Corps, Armored Infantry |
| Ranged line | Bow Company, Crossbow Company, Field Guns, Machine Gun Team |
| Cavalry line | Horse Riders, Lancers, Saber Cavalry, Tank Column, Modern Armor |
| Siege line | Stone Thrower, Siege Cannon, Artillery Battery, Rocket Battery |
| Walls | Stone Walls, Bastions, Earthwork Ramparts |
| Promotions | Drilled, Entrenched, Pike Drill |
| Great General | General (with generated first names) |

### Balance findings (sweep in `packages/sim/sweeps/war.json`, 40 games per variant)

The first guess (4% war chance, 1.4:1 power needed, cities at best unit − 5) gave about 6 wars and 12 captured cities per game, one elimination per game and a runaway conqueror (40%+ of all cities) in 20% of games. Halving the war chance, requiring 1.6:1, and making cities as strong as the owner's best unit with a stronger garrison and faster repairs brought that to 2.5 wars, about 5 captured cities, 0.55 eliminations and 5% runaways. Raising weariness (1.5 per turn, 0.35 mood per point) did not reduce conquest in this sample (2.9 wars, 7.3 captured cities per game), so weariness stays at the first guess.

## Milestone 5: politics and religion

Every rule below has a unit test in `packages/engine/test/politics.test.ts`. Numbers live in `data/balance.json` under `politics` and `religion`, plus four AI keys under `ai`.

| Topic | Decision |
| --- | --- |
| Ideology | Outlook and posture = the civ's starting lean (from the roster, ±0.15 jitter) × 0.5 + the philosophy's push + the push of the religion most of its citizens follow, clamped to −1..+1. Before a philosophy is founded the full lean applies. Recomputed every turn. |
| Philosophy | Founded after a civ's 2nd civic, chosen from 16 (one per civ, never shared, never spreads). The founding push is up to ±0.45 per axis. One tenet is added each time the civ reaches a new civic era (7 at most); each tenet moves the stats 0.12 in one of 8 directions. A human who does not choose within one turn gets the AI's pick (closest to the civ's lean), so it never blocks a turn. |
| Harmony | Per axis, if both the philosophy and the religion push at least 0.15: same sign +2 mood, opposite sign −4 mood (the balance file's existing ±4/8 split across the two axes). |
| Stances | Conqueror (offensive, insular), Crusader (offensive, extroverted), Hermit (defensive, insular), Missionary (defensive, extroverted), by the signs of posture and outlook. Labels only. |
| Religion | Civ-style. Needs the Rites civic and 120 faith; at most 1 + 1 per two players religions per game, from 8 templates, each with an outlook/posture push and the government family its followers lean toward. The founder picks one follower belief (city yields or an amenity) and one founder belief (yields per follower city anywhere, or stronger preachers). The capital becomes the holy city at 100%. A city follows a religion held by more than half its citizens. |
| Religious pressure | Each following city presses on cities within 8 tiles (falling off with distance; holy cities ×2; a city presses on itself ×1.5). Each turn a city moves up to 10% of its citizens toward the pressure mix (8% of total pressure, divided by the square root of its population). Insular owners convert up to 50% slower, extroverted ones up to 30% faster; Border Watch and Censorship slow it further. |
| Preachers | Bought with faith (60 + 25 per era) in a city that follows a religion; they carry that religion. 3 moves, 3 uses, one per turn. Unlike messengers they enter foreign land without open borders (Civ rule). Each use converts 35% of the city's citizens (Zeal: +40%), less in resistant cities. Converting a foreign city gives its owner 3 grievance. |
| Influence | Culture also yields influence at 50% (civic progress is untouched, so pacing does not change). Influence buys messengers (40 + 20 per era). |
| Government preference | Each city keeps an influence counter per government family, decaying 5% per turn. Every turn: the owner's current family +3 × happiness factor (1 + 0.25 per amenity of surplus, clamped 0.25–2), the philosophy's family +1.5, the city's religion's family +1.5. Citizens prefer the highest counter. When a civ changes family, its cities move all their Chiefdom support, or half their old-family support, to the new family, so a normal upgrade does not cause unrest. |
| Messengers | 3 moves, 3 uses, one per turn, auto-travel to a chosen city and spread there on arrival. Each use adds 25 influence for the sender's government family (Envoy Corps +50%, Open Forum +25%, Greece's Agora +50%), reduced in foreign cities by insular outlook (up to −60%), Border Watch (−50%), Censorship (−25%) and, for Tibet, cities following Tibet's religion (−50%). Messengers need open borders (or an alliance) and range: 10 tiles from the sender's nearest city, +8 at full extroversion. They work in your own cities too, as counter-messengers. A messenger use in a foreign city gives its owner 3 grievance and records the sender's government tier: civics that unlock that tier or a lower one in that family become 25% cheaper (stacking with diffusion up to 60%). Foreign messengers and preachers can be expelled inside your borders. |
| Loyalty | A city whose citizens prefer the owner's family recovers loyalty (+10 per turn); one that prefers another family loses 2 per turn and has −1 amenity. Cities above 1 population never drop below 25 loyalty, so only 1-population cities can flip (spec rule). At 1 population, pressure from civs whose family the citizens prefer counts 50% more. Persia's King of Kings removes the unrest from foreign religions and governments. |
| Foreign religion | A city whose majority religion is not the owner's founded religion and not its national majority religion has −1 amenity. |
| Grievances | Rival actions build outrage points: messenger use in your city 3, conversion of your city 3, each migrant who leaves for their city 1, cancelling a trade agreement with you (embargo) 6, declining your trade proposal 2, breaking a luxury monopoly you held 8, declaring war on you while allied 8. Outrage fades 3% + 0.1 per turn. Mood: −0.15 per point against civs you are not at war with (max −12). At war with the offender it stops costing mood and gives +0.5 morale per point against them (max +15). |
| Solidarity | When a civ of your government family (any tier, not Chiefdom) is attacked by a civ you are not fighting or allied with, you lose 6 mood per such war (max −12) × care, where care = 0.1 + 0.9 × ((outlook + 1) / 2)^1.5 (extroverted ≈ 1, insular ≈ 0.1). Joining the war against the attacker removes it and gives +10 × care morale against that attacker (×2 for the United States). |
| Restlessness | Civs with offensive posture lose 0.1 × posture mood per turn of peace after 30 turns of peace (max −10). Defensive civs never do. |
| Ideological wars | A war declared by a civ with posture ≥ 0.3 on a civ with a different government family, or a different majority religion, is ideological: the aggressor's armies get +10 morale in it. |
| Alliances | Proposed and accepted like trade, broken at any time. Allies get shared vision, open borders for units and messengers, the existing +10% goods price, and +8 morale against an enemy they are both fighting (×2 for the United States). Declaring war on an ally ends the alliance, gives the victim 8 grievance, and gives the betrayer −20 morale against that civ (−30 if they share a government family) for 10 turns + 1 per 5 turns allied (max 20). This answers the open question on betrayal duration. |
| Policy cards | Civ-style placeholder. Slots by tier (military/economic/diplomatic/wildcard): Chiefdom 1/1/0/0, tier 1 1/1/1/0, tier 2 1/2/1/1, tier 3 2/2/1/2; each family adds one: republican economic, autocratic military, collectivist wildcard, theocratic diplomatic. 16 cards unlocked by civics. Changing cards is free after a new civic or government, otherwise 30 + 25 gold per era. Censorship and Open Forum change loyalty by ±3 × outlook per turn in opposite directions (spec example). Government changes drop cards that no longer fit. |
| AI | Founds its philosophy and tenets at once toward its civ's lean; founds a religion whenever it can (religion closest to its lean); refreshes cards when free or every 30 turns; keeps 1–4 messengers and 1 + 1 per 4 cities preachers busy (own cities first, foreign ones weighted by outlook); expels foreign messengers if insular or of another family; proposes alliances every 10 turns to same-family civs or co-belligerents; answers solidarity and ally calls with a small chance scaled by care. War chance rises with grievances and restlessness (up to +60%) and favors targets it holds grievances against; it never attacks an ally. |

### Invented names (milestone 5)

| Concept | Our name |
| --- | --- |
| Philosophies | Way of the Open Road, Creed of the Ledger, Assembly of Many Voices, Frontier Spirit, Iron Mandate, Code of the Blade, Stone Garden, Sun Throne Teaching, Ancestral Hearth, Common Granary, The Great March, School of Still Water, Sacred Order, Teaching of the Lantern, Quiet Temple, Eternal Flame |
| Tenets | Hospitality, Tradition, Valor, Restraint, Mission, Sanctuary, Bulwark, Dominion |
| Religions | Way of Light, River Mothers, Sky Father Rite, Silent Path, Fire Covenant, Star Readers, Old Spirits, Golden Scale |
| Beliefs | Communal Feasts, Pilgrim Inns, Scriptoria, Daily Devotion, Temple Masons, Tithes, Pilgrimage, World Church, Zeal |
| Missionary | Preacher |
| Envoy / diplomat unit | Messenger (spec name) |
| Policy cards | Drill Grounds, Levy Rolls, Veteran Corps, Mass Levy, Land Surveys, Market Days, Scholars' Stipends, Public Patronage, Temple Dues, Guild Quotas, Mass Markets, Envoy Corps, Border Watch, Censorship, Open Forum, Propaganda Office |
| Diplomatic favor / envoy points | Influence |

### Balance findings (milestone 5)

The first pass more than doubled warfare compared with milestone 4 (5.7 wars, 8.8 captured cities and 0.95 eliminations per game, runaway conquerors in 15% of 40 games), because grievances and restlessness tripled the AI's war chance and the AI answered solidarity calls a quarter of the time. Capping the political war pressure at +60% and the solidarity join chance at 6% × care brought it back to 3.7 wars, 4.5 captured cities and 0.5 eliminations per game (40 games). The full 500-game run came out higher, at 4.6 wars, 7.2 captured cities and 0.65 eliminations per game, with runaway conquerors in 10% of games (milestone 4: 3.2, 5.6, 0.54 and 7%). Grievances build slowly and matter most in long games. This is left as is because the domination victory in milestone 6 ends most runaway games, and it is checked again in the milestone 6 run. Details are in `docs/M5-RESULTS.md`.

## Milestone 6: victories

Every rule below has a unit test in `packages/engine/test/victory.test.ts`. Numbers live in `data/balance.json` under `victory` (rules) and `ai.victory` (AI play). The engine code is in `packages/engine/src/victory.ts` and `ai-victory.ts`.

| Topic | Decision |
| --- | --- |
| Ending the game | At the end of every world turn each living civ's five meters are checked. The first to meet any enabled victory wins. If two civs win on the same turn, the higher score wins. If nobody has won when the turn limit passes, the highest score wins. Victories can be switched off per game (`settings.victories`), and the sim's `--victories off` keeps the economy experiments comparable with milestone 2. |
| Turn limit | Raised from 300 to 360. The spec says a match lasts "as long as it needs". At 300 turns almost no game reached a victory, because the late eras are slow (the leader finishes the tech tree around turn 320). |
| Science | As in Civ: build a Launch Complex (needs Rocketry; does not count toward the district limit), then six projects in order: Orbital Satellite (Rocketry; reveals the whole map), Crewed Moon Landing (Satellites), three colony ship parts (Robotics, Fusion, Nanomaterials, in any order and any Launch Complex city), then the launch. The ship arrives 10 turns later and the civ wins. Projects are announced to everyone. Projects and wonders cannot be bought with gold. Diffusion through trade keeps trailing civs in the race, as the spec asks. |
| Culture | As in Civ: a civ's domestic tourists = its lifetime culture ÷ 100. Your visiting tourists in a rival = tourism you have sent there ÷ 110. You win when your visitors outnumber the domestic tourists of every living rival you have met. Tourism comes from wonders (+4 each, some more), arts buildings (Playhouse 1, Gallery 2, Broadcast Tower 3) and, after Flight, 50% of a city's culture. It goes to every met rival in full (it is not split), +25% each for open borders from them, a trade agreement, or their following your religion. |
| Religious | As in Civ: your founded religion must be the majority religion in more than half the cities of every living civ, your own included. |
| Domination | Spec: hold more than half of your rivals' original capitals (counting eliminated rivals) while you hold your own (Civ's rule, since the spec is silent on your own capital). Original capitals can never be razed. |
| Economic | Spec: per rival, your export value into its market (quantity × quality, kept all game) against its domestic consumption total. Exports count ×(1 + 50% alliance + 25% open borders from them + 25% shared government family). **Threshold (open question):** 75% of the rival's domestic total, and never less than 8 × the current turn. At the spec's literal 100% nobody won economically in 100+ test games. Exports are split across every partner, while a rival's home market is its whole output, so any civ that keeps its goods at home blocked the win. The floor stops tiny early markets from handing out a win. |
| Wonders | 12 world wonders, one per world (Civ's rule). Only one city per civ may build a given wonder at a time. If a rival finishes first, the production carries over to the next item. Effects are plain yields, amenities, housing, trade capacity and tourism, so each fits in one tooltip. Captured wonders go to the conqueror; a razed city's wonder is lost for good. |
| Meters | Every civ sees every civ's meters (0–100%), and for itself one line per rival or step, with the multipliers that apply. The spec's "no economic win comes as a surprise" rule is applied to all five victories. Rivals past 70% are listed as warnings and badge the Victory button. Each victory shows its counter in one sentence. |
| Great people | Not built (Civ uses them mainly as a culture source). Wonders and the late culture share stand in for them. |
| AI | Every 10 turns each AI picks a focus from its meters and ideology: science (tech lead), culture (wonders, extroverted), religious (founded a religion), economic (extroverted) or domination (offensive posture). The focus raises the matching yield weights, its export share (economic), war chance (domination) and preacher count and range (religious). Every AI builds a Launch Complex in its best production city after Rocketry and favors space techs a little (much more with a science focus). It builds wonders only where they take 22 turns or less. Against a rival past the warning line it raises that rival's war-target score, expels its preachers (religious), and with a 20% chance per turn embargoes it once its exports pass 90% of the target (economic). It also refuses new trade offers from that rival. AIs whose trade offer was refused wait 10 turns before asking again: every refusal is a grievance, and asking every turn had doubled the number of wars. |

**Balance findings (500 games, `docs/M6-RESULTS.md`).** All five victories happen in AI play: economic 31%, score at the limit 24%, science 20%, culture 19%, religious 5%, domination 1%. 76% of games end before the turn limit. Domination is rare even though 14% of games have a runaway conqueror. No number changes for now: the naval and air milestone opens overseas capitals, so domination and the economic share are checked again after milestone 7. The trade-refusal measure is only comparable with milestones 2–5 when victories are off, because the two arms of a pair now end at different turns.

## Milestone 7: naval and air

Every rule below has a unit test in `packages/engine/test/naval.test.ts`. Numbers live in `data/balance.json` under `naval`, `air` and `ai.naval`. The engine code is in `packages/engine/src/seas.ts` (regions), `naval.ts` (control, blockades, route paths, raids), `air.ts` (wings and strikes) and `ai-naval.ts`.

| Topic | Decision |
| --- | --- |
| Sea regions | Each body of water is cut into regions of about 36 tiles at map generation (seeded flood fill from spread-out seeds). Every region gets a unique invented name (lakes are named as lakes). Regions are drawn on the map with the Seas toggle. |
| Ships | Ships are armies (same army size, morale, generals and promotions as land armies) that move only on water. Coast tiles need nothing, ocean tiles need Cartography (Civ rule). Ships ignore borders at sea, cannot enter cities, and heal 20 per turn next to an own port, 10 in own waters, 0 elsewhere. No encirclement and no fortify at sea. Ships are built in coastal cities and launch onto the nearest free water tile, joining an own fleet there if it has room. |
| Ship roles | Spec roles. Battle fleets (War Galley → Line Ship → Steam Ironclad → Dreadnought → Missile Cruiser) fight for control and, like other ranged armies, shoot up to 2 tiles, including onto the coast. Raiders (Privateer; Patrol Submarine → Hunter Submarine) count for nothing in control and cut routes. Escorts (Escort Sloop → Destroyer Escort) count 60% in control and stop raiders. The Fleet Carrier counts 60% and carries 2 air wings. |
| Embarkation | After Shipwright, land armies can cross water. Embarking and landing each end the army's move; at sea it covers 3 tiles a turn. Embarked armies defend at strength 10 and cannot attack. Pathfinding only embarks when the target is on another landmass, so armies never take a sea shortcut along their own coast (it looked like a bug in play and cost the AI time). |
| Landing | Spec: an army cannot land from a sea region controlled by a civ it is at war with. |
| Sea control | Per region, each civ's power = Σ strength × role weight × health. A civ controls the region when its power is at least 1.5× the next civ's. Recomputed at the start of every world turn. |
| Blockade | A city is blockaded when a civ at war with its owner controls every sea region its port touches. While blockaded: its goods leave the exportable pool (spec "loses goods exports"), −2 amenities, −4 loyalty per turn. Inland cities cannot be blockaded. |
| Trade route paths | Routes stay abstract agreements (spec), but each one has a path so it can be raided. Same landmass: a band of tiles 1 wide along the straight line between the two capitals. Different landmasses: the shortest chain of sea regions between port regions of the two civs. Otherwise the route is unreachable and cannot be raided. The trade panel shows the path. |
| Raids | A route is raided for a turn if any of these hold: an army at war with one party stands on its land band; a battle fleet at war with a party is in one of its regions that the parties do not control; an at-war raider is in one of its regions with no escort of a party there; a privateer is in one of its regions with no escort and no alliance. A raided route is closed that turn: no goods, no gold, no science and no diffusion. Raiders split 6 + 50% of the route's gold flow. |
| Privateers | Spec: raid without war, cost no weariness, and give the victim 3 grievance per raid. Raids at war add 1 weariness to the victim. Privateers do not upgrade into submarines; they are a separate pre-industrial tool. |
| Air wings | Based in a city (2 slots each) or on a carrier (2 per carrier in the fleet). **No airbases**: the spec lists them, but cities and carriers cover every use in play, and an extra improvement would add an engineer chore. Each wing acts once a turn: strike, rebase (up to twice its range), or stand ready (and then intercept). Wings heal 15 per turn they do not act, are lost with their base city or carrier, and do not upgrade (Civ lets air units upgrade; here a wing is cheap enough to rebuild, and upgrading would need an extra base rule). |
| Strikes | Spec targets. Army: ranged damage plus 10 morale loss; bombers need the target in sight (fighters provide sight in their range). City: wall and city damage; armies of an offensive civ within 3 tiles gain 3 morale. Luxury improvement: pillaged. Trade route: cut until the end of the turn (counts as raided). The preview shows damage, morale and the expected interception before the strike. |
| Interception | Spec: the strongest ready enemy fighter in range meets every strike, dealing 35 × (strength ratio)^exponent damage; an own fighter in range escorts and halves that loss. The interceptor takes half as much back. Intercepting uses the fighter's action for the turn. |
| Defensive civs bombed | Spec: civs with defensive posture take morale loss and war weariness from strikes at 35% of the normal rate. |
| Fighter scouting | Spec: fighters see every tile in their range and reveal hidden armies there. |
| AI | Builds 0.25 ships per coastal city in peace and 0.6 at war (role mix 60% fleet, 25% escort, 15% raider, at most 3 escorts), plus 3 ships before an overseas war. It will only start a war overseas with at least 80% of the target's fleet power, and scores overseas targets lower (×0.6). It sends privateers against civs it holds 15+ grievance against when its posture is offensive (≥ 0.3), at most 2. It builds 0.35 wings per city in peace and 0.6 at war (half fighters, 70% for defensive civs), strikes the best target whose expected loss is under 60% of the wing, values route cuts and luxury pillage, rebases wings toward the front and pulls damaged fleets home under 40 HP. Automated human wings use the same strike choice. |

**Balance findings (500 games, `docs/M7-RESULTS.md`).** Raids make the leader's lead grow in fewer games (69%, down from 82%). AI navies are thin (about 5 ships worldwide at the peak), so few sea regions are ever controlled; that is left for human play to set the pace. The economic victory was still the most common (34%), so as planned in milestone 6 the export floor was swept on the same 100 seeds (`packages/sim/sweeps/econ.json`): 8 per turn gave economic 36%, score 22%, science 18%, culture 22%; **10 per turn** gave 28 / 24 / 22 / 24%; 12 per turn gave 26 / 26 / 22 / 22% but sent more games to the turn limit (74% decided early, against 76% at 10). `victory.economic.minExportPerTurn` is now 10. At that value refusing trade pays off in exactly half the pairs, the neutral point.

### Invented names (milestone 7)

| Concept | Our name |
| --- | --- |
| Galley / frigate / ironclad / battleship / missile cruiser line | War Galley, Line Ship, Steam Ironclad, Dreadnought, Missile Cruiser |
| Raider units | Privateer (spec name), Patrol Submarine, Hunter Submarine |
| Escort units | Escort Sloop, Destroyer Escort |
| Aircraft carrier | Fleet Carrier |
| Fighter / jet fighter / bomber / jet bomber | Fighter Wing, Jet Fighter Wing, Bomber Wing, Jet Bomber Wing |
| Sea regions | Generated two-word names (for example "Amber Reach", "Salt Straits") |

## Milestone 8: online multiplayer

Tests: `packages/server/test/room.test.ts` (the room with a fake clock and fake clients), `packages/server/test/server.test.ts` (real WebSockets, HTTP and a restart) and `packages/engine/test/online.test.ts` (the engine rules online play needs).

| Topic | Decision |
| --- | --- |
| Authority | The server runs the engine for each room and is the only judge of a command. It puts every accepted command in one order and broadcasts it as an op with the resulting state hash. Clients apply the same ops with the same deterministic engine, so a turn costs a few hundred bytes, not a 600 KB state. A client whose hash differs, or that missed an op, asks for the full state (about 40 KB compressed). |
| Hidden information | Every client holds the full state, as in lockstep games (Civ works the same way). Hiding it would mean a second, filtered state per player and server-side previews for every panel. Fog of war is enforced in the interface, not against a modified client. Logged as a known limit for play among strangers. |
| Simultaneous turns | Milestone 8 in CLAUDE.md asks for them: everyone acts at once, and commands apply in the order the server receives them. The round ends when every human has ended their turn; then the AI civs move and the world turn runs, exactly as in single player. A player may take back an ended turn while others are still playing (Civ rule). Commands from a player who has ended their turn are refused until they take it back, so nothing slips in after "done". |
| Who sends a command | The server sets each command's player to the sender's seat, whatever the message says, so nobody can act for another civ. |
| Turn timer | Optional per game: none, 1, 2, 4 or 8 minutes (2 by default). When it runs out, every waiting player's turn ends. It restarts each round, and after a server restart. Clients get the time left, not a clock time, so clock differences do not matter. |
| Dropped players | A player who disconnects keeps their seat and can rejoin with the seat token their browser stored, at any time, also after a server restart. A browser keeps that token per address, so after the start, joining with the game code and the seat's name also takes back a seat that is not connected (names are unique within a game). That covers a new tunnel address, another browser or another device; it trusts the players, which suits games among friends. Once every connected player has ended their turn, a disconnected player's turn ends after 30 seconds, so one dropped connection cannot stall the game. If nobody is connected, the game pauses. |
| Leaving | **Leave the game** hands the civ to the AI for good. If that player was the last one the round waited for, it ends. |
| Lobby | The host picks the map, civ count, human seats, victories and timer; the server gives a five-letter code (no 0/O or 1/I). Players pick a civ (unique) or random. Seats nobody took become AI when the host starts. Joining after the start is only by rejoining a seat. |
| AI answers to trade offers | Moved from the client into the engine (`submit`): an AI civ answers a human's proposal at once with the same rule it uses against other AIs (willingness, capacity, market threat), seeded by turn and pair. Before this the client applied a simpler rule of its own, which was a game rule in the client. |
| Chat | Plain text, 300 characters, last 50 lines kept per room and shown to players who join later. No deals are binding (spec), so chat is all the diplomacy tool players need. |
| Persistence and replays | After every round and every seat change the server writes the room (settings, seat tokens, start options, op log, state) to `saves/CODE.json`, through a temporary file. Replaying the op log on the start options rebuilds the identical state (tested by hash), so every online game is also a replay. |
| Transport | One port: HTTP serves the built client at `/`, and WebSocket upgrades on the same port carry the game, with permessage-deflate. Messages from clients are capped at 64 KB. |
| Not built | Accounts, matchmaking, spectators, and a dynamic timer (Civ's timer that scales with empire size). A fixed timer is enough for a prototype and fits one tooltip sentence. |
| Hosting | A Render Blueprint (`render.yaml`) deploys the server as one web service. The server is bundled into one JavaScript file with esbuild, so production runs plain `node` with no TypeScript tooling. Settings come from environment variables. An optional host password guards hosting only: joining needs just the game code. The server keeps at most 100 games and deletes games nobody has touched for 30 days (lobbies that never started: 1 day). Each connection may send 30 messages a second; sockets are pinged every 30 seconds so proxies keep them open and dead ones are closed. Every move marks its game for saving, written at most every 2 seconds and on shutdown, so a redeploy in the middle of a turn loses nothing. |


## After milestone 8: first playtest fixes

A playtest found six problems: nothing was explained, there was no visible tech or civic tree, combat showed morale and health but no strength numbers, settlers gave no idea what a site was worth, a refused city site gave no reason, and the trade panel showed buttons that could not work.

| Topic | Decision |
| --- | --- |
| Tooltips | One tooltip system for the whole interface: hover on a desktop, press and hold on a touch screen. Every existing `title` becomes one, so touch players see them too. A small **?** next to a number explains it on tap. Browsers send a fake mouse hover after a tap; hovers within 1.5 s of a touch are ignored so taps don't pop stray tooltips. |
| Guide | A **Guide** panel on the bar explains every system in a few lines, using the live numbers from balance data, plus reference tables built from the content files (terrain, features, resources, units, districts, buildings). Nothing in it is typed twice: change a number in `balance.json` and the guide follows. |
| Yield icons | Each yield has its own shape as well as its own color (food circle, production square, gold coin, science diamond, culture star, faith triangle), so they read for colorblind players too. The map draws up to four per yield on each tile; the **Yields** button toggles them, and they always show while a settler is selected. The same icons appear in the bar, the city screen and tile details. |
| Settling | The engine now says why a site is refused (`foundCityProblem`): water, mountain, someone else's land, or too close to a named city with the distance. The settler card shows it in words instead of a greyed button, and previews the site: starting housing and why (fresh water, coast, neither), the yields of the first ring, and resources within two tiles. Moving a settler previews the destination too. A settling lens marks tiles that can't hold a city in red and stars the three best sites within 6 tiles, using the AI's own site score with resources the player can't see left out. |
| Combat numbers | Army cards show attack, ranged and defense strength. The attack preview shows each side's strength as a big number with every modifier as points that add up to it (morale last), a verdict from the expected damage (decisive, major or minor victory, stalemate, minor, major or decisive defeat; thresholds 6 and 20 damage), and health bars before and after. Foreign armies and cities show their strength too. |
| Research goals | Both trees are drawn by era with prerequisite lines. Clicking something available researches it now; clicking something further away sets it as a goal (`setResearchGoal`), and each finished step picks the next one on the cheapest-column-first path. Picking research off that path drops the goal. AI civs do not use goals, so AI behavior is unchanged. |
| Trade capacity | A proposal now needs a free slot on both sides (before, only the proposer's was checked, so an AI could offer a deal the human could never accept). The panel replaces dead buttons with the reason, and shows where slots come from and what would add more (`tradeCapacitySources`). |


## Politics like religion, goods like tourism (user-directed spec change)

The user asked for simpler politics that works like religion and acts through loyalty and the economic victory, and for civilian goods to be a city-center project that acts like tourism. These replace parts of the spec (goods as a yield made by idle cities and paused while building; unique philosophies; solidarity; restlessness; ideological wars). The overrides are recorded in `CLAUDE.md`.

| Topic | Decision |
| --- | --- |
| Citizens' leanings | Each city keeps a share of citizens per government family (`city.leanings`, summing to at most 1), exactly as it keeps shares per religion. A city "leans" to a family when more than half its citizens favor it (`politics.majorityShare` 0.5). The old influence counters are gone. |
| Spread | Every city whose owner has a government family presses that family on itself (×`selfLeaning` 1.5) and on every city within `leaningRange` 8 tiles, foreign ones included, weaker with distance. Pressure is scaled by happiness (as before) and ×`capitalLeaning` 2 from the capital. Citizens shift toward the pressure mix each turn, at most `maxLeaningShift` 0.1, slower in big cities (÷√pop), the same formula as religious pressure. A Chiefdom spreads nothing. Insular owners, censorship cards and Tibet's ability resist foreign families. |
| Messengers | Still units bought with influence (from culture), with 3 charges and auto-travel (CLAUDE.md override). Each spread converts `messengerSpread` 25% of a city's citizens to the sender's family, like a preacher. They now also work in your own cities, to win back citizens who lean foreign. |
| Loyalty | Unchanged in shape: a city leaning to a foreign family loses loyalty each turn and has `mismatchAmenity` −2 amenities (was −1, to make it felt). Cities above 1 population stop at 25 loyalty; at 1 population they can flip, and foreign pressure counts 50% more from the civ whose family they lean to. |
| Economic victory link | Citizens in a rival who lean to your family raise your goods presence there by up to `leaningBonus` +100% (share × bonus). This replaces the flat "same government family" bonus. |
| Removed | Philosophies and tenets, ideology drift (temperament is now the civ's fixed lean), harmony between philosophy and religion, solidarity calls and mood, restlessness, ideological wars, and the religion's push on government. Grievances, alliances, policy cards and governments stay. Allies under attack can still call the AI to war. |
| Goods project | **Civilian Goods** is a city-center project that never finishes. While it is at the front of the queue, all the city's production becomes goods (same formula as before). Every queue ends with it, so a city goes back to goods when its other items are done; new and captured cities start on it. It cannot be bought. In the city screen it sits above the build list, marked "city center", with its output. |
| Goods presence | Works like tourism. Every world turn, each civ's goods value (quantity × quality) adds presence in every living rival it has met, × (1 + trade agreement 0.5 + alliance 0.5 + open borders 0.25 + leaning share × 1.0). The goods still go into the market as before: kept goods are amenities, exported goods earn gold. |
| Home market | A rival's home market grows by its production × `homeProductionWeight` 3 every turn (whatever it builds), like tourism's domestic tourists growing with lifetime culture. You win when your presence in every living rival beats its home market × `threshold` 1.0 and the floor of 20 × turn. A first version compared presence against rivals' own goods only; the AI that went all-in on goods then won every game by turn 150, because most civs make few goods. |
| Balance check | 40 AI games, 4–8 civs (`results/politics-goods/`): science 35%, culture 35%, religious 15%, economic 15% (mean turn 286), runner-up economic progress 0.79. About 2% of cities lean to a foreign family at any time; most civs pick the same family (republican 60%), and a family you share is not foreign. Partial leanings abroad are common (40%+ in neighbors), which is what the economic bonus uses. |
| Old saves | Save version 6. Version 5 saves load: influence counters become shares, philosophy fields are dropped, empty queues get the goods project. |
| Score | The score's economy term now reads the home market, so its divisor went from 400 to 1200 to keep the same scale. |
