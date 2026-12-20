# 4X game feature spec

Exported Dec 19, 2026 from the living design doc: https://claude.ai/artifact/VRwDRCTftb6Y7YaHAvYPG3

## Vision and design pillars

A full-history 4X for online multiplayer, where population drives every yield and happiness decides where population lives. It targets three problems with Civ 6 multiplayer: a solved meta, runaway snowballing and a reward for isolationism.

1. **Population is the multiplier.** City output scales with population, and population follows happiness.
2. **Growth must be earned.** A city that outgrows its amenities loses people and loyalty, so leaders can’t expand without limit.
3. **No safe isolation.** Migration, messengers and goods comparisons cross borders, and citizens push for war over rivals’ actions.
4. **Trust is soft.** No treaty is enforced, but betraying an ally costs your army morale.
5. **Depth without busywork.** No Civ-style micromanagement and no Victoria 3-style simulation complexity. Every system must be explainable in one sentence and show its effect before the player commits.

## Match format and pacing

A match covers all of history, from the ancient era to the modern era, in as long as it needs; 2–4 hours is only a placeholder target.

- **Session**: online multiplayer; length is not a hard constraint.
- **Pacing**: Civ-like turn and era structure, tuned so a full game fits the session.
- **Map**: hex tiles, with tactical combat on the same map as the empire. Maps are randomly generated each match, as in Civ, including where luxury resources appear.

## Population, amenities and migration

Population multiplies a city’s yields, and amenities decide whether that population stays, grows or leaves.

**Population as multiplier**

- A city’s food, production, science, culture and gold scale with its population.
- Each population point needs amenities, and the need grows faster than population: every extra citizen demands more than the one before. A surplus lets the city grow and attract people; a deficit makes it shrink. No city can grow without limit, because past some size it can no longer keep its people happy.

**Attraction**

- Every city has an attraction score built from amenities per citizen and cultural pull.
- Population flows from low-attraction cities toward high-attraction ones. Migrants raise a city’s amenity demands like any other citizen, so a popular city must keep up by drawing more civilian goods or building local improvements such as parks. Migration is self-limiting: a city that stops keeping up loses its appeal.

**Migration rules**

- Within your own empire, population moves freely between cities.
- Across borders, migration is gated. Trade between players does not, by itself, allow resettlement.
- Migration is weighted by distance. Mobility technology widens the reach, with airplanes as a major jump.
- A rival’s culture adds to its cities’ attraction, pulling your unhappy citizens toward it.

## Loyalty and city collapse

An unhappy city empties out before it can be lost: it shrinks to 1 population, and only then does its loyalty start to flip.

1. A city that lacks amenities loses population over time, down to a floor of 1.
2. At 1 population, the city becomes open to loyalty pressure.
3. Nearby cities exert loyalty pressure equal to their population times their amenities, weakened by distance.
4. When loyalty runs out, the city flips to the empire exerting the most pressure.

Big, happy cities are the strongest source of pressure, so the way to take land without war is to be the best place to live.

## Happiness and economy

Civilian goods sit at the center of both systems: a civ produces them like science, then either keeps them for its own citizens’ happiness or sells them abroad for gold.

**Amenity sources**

- Luxury resources, owned or traded for
- Buildings and districts
- Government and policy cards
- Civilian goods, made at home or imported

**Two levels of happiness**

- **National mood**: one empire-wide value, shaped by government, policies and ideology.
- **City amenities**: each city’s own balance, from local luxuries, buildings and the goods it receives. City amenities drive growth, migration and loyalty, as described above.

**Civilian goods**

- Goods are a yield, produced every turn the way science is. Every city makes goods passively, but a city stops while it builds a district, a building or a unit. Goods are pooled empire-wide, so other cities keep the supply going.
- A civ’s goods get better as it unlocks more techs and techs from later eras. Better goods cost more production to make but give more happiness per unit. Happiness from goods depends on both quantity and quality, with diminishing returns per citizen: the first goods a citizen receives give full happiness, and each extra unit gives less. Higher quality raises the point where returns start to fall, so flooding cities with cheap goods hits a ceiling quickly, while tech, luxuries and local buildings such as parks stay worthwhile. GDP and trade still value goods at quantity × quality, with no diminishing returns. Improved luxury resources also raise goods quality, and a civ that is the only owner of a luxury holds a monopoly and gets a larger quality multiplier from it.
- Goods can be used at home for amenities or traded to other civs for gold.
- Goods are valued relative to everyone else’s. As other civs’ goods get better, your own goods are worth less, both to your citizens and to buyers.

**Proposed trade model** (to be tested)

- **Price**: when one civ sells goods to another, the price depends on how much better the seller’s goods are than the buyer’s own. A civ with better goods earns more gold per unit.
- **Buyer’s side**: importing better goods raises the buyer’s happiness, but sends gold abroad and makes the buyer’s own goods feel worse by comparison.
- **What citizens compare against**: citizens compare your goods only against goods from the civs you trade with. Trading with a civ that makes better goods brings in its imports but makes your own goods look worse; a civ that trades less is shielded from comparison but earns less gold.
- **Link to migration**: migration depends only on attraction. Goods feed attraction through quantity as well as quality, so a civ with high production can make up for poor goods by making a lot of them.

**Deals between rulers**

- One-off items, such as military units and great works, are traded directly between rulers through negotiation, not through trade routes.
- These deals are freely negotiated, like peace terms.
- They do not count toward GDP or market dominance, and they do not create diffusion; only trade routes do that.

**GDP**

GDP counts only civilian goods, each valued at quantity × quality, whether they are used at home or exported. Military output does not count, so a war economy that shifts production into the military shrinks its GDP. GDP drives the economic victory through market dominance, described under Victory conditions.

## Tech and civics diffusion

A technology gets cheaper to research the more players already know it, so trailing players catch up faster than the leader can pull away.

- The leader pays full price for new techs; followers get a discount for each player who already has them.
- Diffusion needs a trade route between the two empires: a civ only gets the discount from civs it trades with. The size of the discount is still open.

**Civics diffusion**

- Civics get cheaper the same way techs do, for each civ that already has them.
- As with techs, civics diffuse only through trade routes.
- The more extroverted a civ is, the more it benefits from civics diffusion.
- This stacks with the civic discount messengers give when a higher-tier civ reaches a lower-tier one.

**Why a leader still trades**

- A trade route generates science for both partners, scaled by the other partner’s science output.
- The stronger civ gets more raw science and gold from the route; the weaker civ gets diffusion discounts on techs the stronger civ already knows. The gold is not a fixed amount: it comes from the goods market, where prices move with the quality gap and demand, and the market is tuned so trading stays worth it for the leader.
- Both sides gain, so the science leader has a reason to trade instead of turtling, while the laggard still catches up.
- The two rates must be tuned together: too much leader science and trade becomes a snowball; too much diffusion and the leader stops trading.

## Combat, alliances and betrayal

Combat is tactical on the hex map, and alliances are never enforced by the game, but turning on an ally weakens your own army.

- **Combat**: units fight on the main map, where terrain, positioning and unit type matter.
- **Alliances**: any agreement can be broken at any time. There are no binding deals.
- **Betrayal cost**: an army that attacks an ally’s army suffers low morale, which reduces its combat strength.

**What an alliance gives**

- Shared vision of each other’s territory and units
- Open borders for units and messengers
- A morale bonus when fighting a shared enemy
- Better goods prices when trading with each other

**Morale**

Morale links national mood to combat strength in three steps. All values below are proposed placeholders to tune.

*Step 1: national mood sets base morale*

| National mood | Base morale |
| --- | --- |
| Jubilant | 100 |
| Content | 80 |
| Uneasy | 60 |
| Discontent | 40 |
| Unrest | 20 |

*Step 2: each army’s morale moves away from that base*

- Raised by: fighting an ideological war (offensive civs), defending home territory (defensive civs), fighting alongside an ally against a shared enemy, defending a civ in your government family, fighting a rival you hold grievances against, and, for offensive civs, killing enemy units and damaging enemy cities.
- Lowered by: attacking an ally (more if it shares your government family), losing a fight, and taking heavy damage.
- An army’s morale drifts back toward the base each turn it rests in its own territory.

*Step 3: morale sets combat strength*

| Army morale | Combat strength |
| --- | --- |
| 100 | 110% |
| 75 | 100% |
| 50 | 85% |
| 25 | 60% |
| 0 | 0%, the army cannot fight |

Strength scales smoothly between these points. Because war weariness lowers national mood, a long war drags down the base morale of every army at once.

**War weariness**

- Weariness builds every turn a war lasts, and builds faster with losses such as cities captured or units killed.
- Victories reduce it. A war needs a steady run of wins to offset the weariness that time adds, so a quick, decisive war always beats a long one.
- Both sides build weariness, attacker and defender alike, but ideology changes the rates. Offensive civs shed weariness faster when winning but build it faster when losing. Defensive civs grow weary quickly in a war they started but hold their morale well when defending: damage to them, including bombing, still builds weariness and lowers morale, just much more slowly than it would for an offensive civ.
- Weariness lowers national mood, which lowers morale.

**Economic cost of war**

- Trade with the enemy stops, which also changes whose goods your citizens compare against.
- Wartime pulls production away from civilian goods and into the military.

**Conquest**

- A captured city loses population. How much depends on its attraction under its new owner.
- The change of owner itself costs a small amount of happiness, so a happy empire that takes a miserable city absorbs it easily.
- The conqueror can keep or raze the city.

**Peace**

Peace is freely negotiated: players can trade cities, gold, goods or anything else to end a war.

**Pressure to go to war**

No civ is ever forced to fight, but three pressures lower national mood while they go unanswered and turn into a morale bonus once the civ goes to war.

- **Grievances**: rival actions such as messengers converting your citizens, poaching your migrants, embargoing you, or settling or capturing a copy of a luxury you held a monopoly on build public outrage against that rival. Outrage drags on mood until you act; a war against the offender turns it into morale.
- **Government solidarity**: when a civ in the same government family as yours is attacked, at any tier, your citizens expect you to help. How much they care depends on your ideology: extroverted civs care a lot, insular civs very little. Staying out costs mood; joining the war on its side gives morale.
- **Restlessness**: offensive civs slowly lose mood during a long peace, the mirror image of war weariness. Defensive civs do not.

## Victory conditions

Players can win through science, culture, religion or domination, which work largely as in Civ 6, or through a new economic victory.

| Victory | How you win |
| --- | --- |
| Science | As in Civ 6: complete the space race. Tech diffusion keeps trailing civs in the race. |
| Culture | As in Civ 6: tourism-based. Your visiting tourists from every rival outnumber that rival’s domestic tourists. |
| Religious | As in Civ 6: your religion is the majority religion in every civ. |
| Domination | Capture and hold the original capitals of most rival civs, so more rivals have lost their capital than still hold it. |
| Economic | Market dominance: for every rival, your total goods exported into their market exceed their own total domestic consumption (see below) |

**Economic victory: market dominance**

The economic victory borrows the structure of Civ 6’s culture victory, with goods in place of tourism.

- **Attack**: the value (quantity × quality) of goods you export into a rival’s market adds to a running total for that rival, kept for the whole game.
- **Defense**: the value of goods a civ consumes at home adds to its own running total.
- **Win**: you win when your export total beats the domestic total of every rival, one by one. A single strong home market can block you.
- **Multipliers**: alliance trade bonuses, open borders and a shared government family speed up your exports into that civ.
- **Counters short of war**: embargoes, trading less, or making more goods at home. Because value is quantity × quality, a high-production civ can still defend with many cheap goods.
- **Visibility**: every player sees a market-share meter against each rival, so no economic win comes as a surprise.

## Units

Units fight in armies of a few units led by a general, so players move one army instead of many units and read one morale value per army.

| Category | Units | Role |
| --- | --- | --- |
| Infantry | Line infantry through the eras | Front line; holds ground and captures cities. Anti-cavalry is an infantry promotion, not a separate class |
| Ranged | Archers, muskets, artillery | Damage from behind the front line |
| Cavalry | Horsemen through mechanized units | Fast flankers and raiders; raid trade routes and pillage luxury improvements |
| Siege | Catapults, cannons, rockets | Break city defenses; each hit gives offensive civs morale |
| Warships | Galleys through modern navies | Fight at sea and blockade ports, cutting sea trade routes |
| Transports | Embarkation | Carry armies overseas, kept simple |
| Air | Fighters, bombers (late game) | Air control; long-range strikes on cities, production and trade routes |
| Generals | One per army | Lead armies, add morale and slow its loss |
| Engineers | Support | Build roads and forts; repair pillaged improvements |
| Civilians | Settlers, builders | Found cities; improve tiles, especially luxuries |
| Influence | Messengers, religious units | Spread your government family (culture) and religion (faith) in foreign cities |

**Trade and influence**

- Trade routes are agreements between civs, not trader units. An enemy army or warship sitting on the route between two civs raids it.
- Messengers (bought with culture) and religious units (bought with faith) travel to foreign cities to spread government families and religion.

## Combat rules

Combat rewards positioning, terrain and big decisions about where to commit, without per-unit busywork.

**Terrain**

Each terrain type has one or two clear effects, shown in its tooltip.

| Terrain | Effect |
| --- | --- |
| Hills and mountains | Large defense bonus and wider vision; mountains are impassable until later eras |
| Forest and jungle | Defense bonus, slow movement, hides armies |
| Rivers | Heavy penalty for attacking across them |
| Open plains | Cavalry charge bonus |
| Marsh | Slows everyone; weakens attacks out of it |

Defensive civs fighting on rough terrain inside their own borders get a morale bonus.

**Visibility**

- Armies see a short range; hills extend it, forests and jungle block line of sight.
- An army in forest or jungle is hidden until an enemy is adjacent or scouts it.
- Attacking from concealment is an ambush: a first-strike bonus and a large morale hit to the ambushed army.
- Cavalry and fighters scout; allies share vision.

**Flanking**

- An army in combat is pinned. Each extra army attacking it gets a flanking bonus; cavalry gets the largest.
- A mountain, river or coast beside an army anchors that flank, so it cannot be flanked from that side.
- An army surrounded on every side by enemies or impassable terrain is encircled: it cannot recover morale, loses morale every turn, and surrenders at 0.
- Infantry with the anti-cavalry promotion ignores the cavalry flank bonus.
- There is no unit facing; flanking comes only from where armies stand.

**Naval**

- Oceans are split into sea regions. Fleets, which are armies with their own morale, fight for control of a region.
- Controlling a region protects your sea trade routes through it and lets you blockade enemy ports there. A blockaded port loses goods exports, amenities and loyalty.
- Ship roles: battle fleets fight for control, raiders (privateers, later submarines) hit trade routes, escorts protect them.
- Privateers can raid a rival’s trade routes without a declared war, costing no war weariness but building grievances in the victim.
- Armies cannot land in a sea region the enemy controls.

**Air**

- Air wings are based in a city, airbase or carrier and have a range.
- Each turn, each wing can strike one target in range: an army (damage and morale loss), a city (damage; offensive civs gain morale), a luxury improvement or a trade route (hurts the enemy’s goods).
- Enemy fighters in range intercept automatically; escorted bombers take fewer losses.
- Fighters escort, intercept and scout, revealing hidden armies in range.
- Defensive civs that are bombed still build weariness and lose morale, but much more slowly than offensive civs.

## Play styles

The systems support at least seven play styles, shaped by ideology stats, how much a civ trades and which victory it chases. Most games will blend two, such as a merchant who turns conqueror to seize a luxury monopoly.

| Style | Stance and victory | How it plays | Weakness |
| --- | --- | --- | --- |
| Merchant empire | Extroverted; economic | Trade routes everywhere, high-quality goods, fights over luxury monopolies | Every route exposes citizens to better foreign goods and influence |
| Hermit kingdom | Insular, defensive | Few routes, many cheap goods, resists influence, very hard to break at home | Little diffusion, gold or civics discount; must out-produce everyone |
| Conqueror | Offensive; domination | Short, sharp wars for capitals and monopolies, with grievance and ideological-war morale | Losses spike war weariness; a stalled war collapses mood |
| Cultural evangelist | Extroverted; culture | Wins on tourism while converting neighbors to its government family | Relies on culture alone; stalls against closed borders and counter-influence |
| Science trader | Science | Trades widely for science and gold, accepts that knowledge leaks, wins the space race | Every route helps rivals catch up |
| Magnet state | Any victory | Spends on amenities, parks and goods to attract migrants and flip rival cities through loyalty pressure | Amenity demands grow faster than population |
| Bloc leader | Any victory | Builds an alliance within one government family for shared morale and mutual defense | Allies can betray it, and their wars pull it in |

## Civilizations

Civs are lightly asymmetric, in the Civ style: each has a unique unit, a unique building and one special ability. Every civ uses the same core systems, so the population and loyalty rules stay readable in multiplayer.

**Base game roster (draft)**

Fourteen civs cover every play style. Unique units and buildings are deliberately different from those in the Civ series; have an IP lawyer review names and presentation before release.

| Civ | Leans toward | Ability | Unique unit | Unique building |
| --- | --- | --- | --- | --- |
| Phoenicia | Merchant empire | Sea Lanes: one extra trade route by sea | Gaulos | Purple Dye Works: makes a luxury only Phoenicia has |
| Venice | Merchant empire | Lion of St. Mark: double quality multiplier from luxury monopolies | Stradiot | Fondaco |
| Mali | Merchant empire | Salt and Gold: extra gold from goods sales | Farari Lancer | Salt Market |
| Vijayanagara | Merchant empire, magnet state | City of Victory: the capital’s amenity demand grows more slowly | Nayaka Horse: cheaper when horses are traded for | Temple Bazaar: amenities and goods quality |
| Japan | Hermit kingdom | Sakoku: strong resistance to foreign influence; goods quality rises faster with techs | Ashigaru Arquebusier | Machiya Workshop |
| Inca | Hermit kingdom | Mountain Realm: hill and mountain cities hold their loyalty | Slinger Company | Qullqa Storehouse: amenities |
| Mongolia | Conqueror | Tumen: double morale from kills and city damage | Heavy Lancer | Yam Relay Station |
| Ottomans | Conqueror | Millet System: captured cities lose much less population | Akıncı Raider | Külliye |
| Greece | Cultural evangelist | Agora: stronger government influence | Peltast | Odeon |
| Persia | Cultural evangelist | King of Kings: foreign religions and governments cause no unrest | Savaran Cavalry | Fire Temple |
| Tibet | Religious | Lamas and Kings: cities following your religion resist foreign government influence | Lamellar Cavalry: holds morale in religious wars | Gompa: faith and amenities, bonus in high terrain |
| Korea | Science trader | Silk and Scholars: extra science from trade routes and extra diffusion to partners | Panokseon | Hyanggyo |
| Rome | Magnet state | All Roads: roads extend migration range | Auxilia | Insula: raises a city’s amenity ceiling |
| United States | Bloc leader | Arsenal of Democracy: double morale from government solidarity and shared enemies | Continental Regular | Land-Grant College |

## Politics and ideology

Every civ has three political layers: a philosophy, a religion and a government. Philosophy and religion together decide how outward-looking and how aggressive a civ is. Ideology also crosses borders: citizens can come to prefer a foreign government.

| Layer | What it is | How it is chosen | Can it change? |
| --- | --- | --- | --- |
| Philosophy | The overarching worldview; sets the civ’s ideology stats | Every civ must found its own early in the game; no two civs share one | Never replaced; gains new tenets over time, which move the stats less than the founding ones |
| Religion | A belief system that also carries the ideology stats | Founded and spread as in Civ 6, using religious units bought with faith | Spreads between civs; philosophy never spreads |
| Government | A specific system with policy card slots, such as monarchy or republic | Unlocked through civics | Can be switched; see Government changes below |

**Ideology stats**

A civ’s philosophy and religion each push two stats, and the combination sets the civ’s stance.

- **Outlook, insular to extroverted.** Extroverted civs have stronger cultural pull, their messengers reach further, and they attract migrants, but foreign ideas reach them more easily too. Insular civs resist conversion and loyalty pressure and lose fewer emigrants, but they have little pull abroad.
- **Posture, defensive to offensive.** Offensive civs can declare ideological wars on civs with a different government family or religion, and their armies get a morale bonus in those wars. Defensive civs get a morale bonus defending their own land or joining the defense of a civ in the same government family, like a nation crossing an ocean to defend a fellow democracy.
- A philosophy and religion that pull the same way reinforce each other; ones that clash cause unrest.

**Ideology and morale**

Ideology feeds the morale system from combat. Fighting for your ideology raises morale. Attacking an ally lowers it, and attacking an ally in the same government family should lower it even more.

**Citizens’ government preference**

- Citizens in each city prefer a type of government, shaped by the civ’s philosophy, its religion, its amenities and foreign messengers.
- A city whose citizens prefer your current government gains loyalty; a city that prefers a different one loses loyalty.

**Government families**

Governments are grouped into families that run across all tiers. Civs in the same family count as like-minded whatever their tier, so a classical republic and a democracy can ally and feel the same pressure to defend each other.

| Family | Tier 1 | Tier 2 | Tier 3 |
| --- | --- | --- | --- |
| Republican | Classical republic | Merchant republic | Democracy |
| Autocratic | Despotism | Monarchy | Dictatorship |
| Collectivist | Tribal council | Commune | Communism |
| Theocratic | Priest-kingdom | Theocracy | Religious state |

The families and names above are placeholders.

**Government changes**

Moving up to a newly unlocked tier of government is easy; switching sideways within a tier costs turns.

- **New tier**: when a civ unlocks a higher tier, it can switch to a government in that tier with no pause.
- **Same tier**: switching to another government in the same tier triggers a transition lasting several turns. Higher-tier governments take more turns to switch. Placeholder values at standard speed: 2 turns for tier 1, 3 for tier 2 and 4 for tier 3, scaled by game speed.
- **During a transition**: military units can still move and fight, and gold or faith purchases still work. Everything else pauses, including production and science.

**Policy cards**

How a policy card affects loyalty depends on the civ’s philosophy. For example, a censorship card might raise loyalty in an insular civ and cause unrest in an extroverted one. The full policy card design is deferred.

**Messengers**

- Messengers are units, bought with culture, that travel to other civs’ cities. Each messenger carries your government family and shifts citizens toward it. Citizens then prefer the highest-tier government of that family their own civ has unlocked. Messengers spread government only; philosophy stays with the civ that founded it.
- When messengers from a higher-tier civ reach a lower-tier civ, they make the civics that unlock that family’s higher tiers cheaper for the target. The tier gap adds no extra mood or loyalty pressure.
- Extroverted civs’ messengers have longer range, and insular civs’ cities resist them.
- A rival whose citizens come to prefer your government loses loyalty in those cities, which can lead to the loyalty flips described above.

**Countering messengers**

- Expel foreign messengers inside your borders.
- Slot policy cards that block conversion.
- Send counter-messengers to restore your citizens’ preference.
- Close your borders; foreign messengers can only enter with open borders.

**Ideology stances (outlook × posture)**

| | Insular | Extroverted |
| --- | --- | --- |
| **Offensive** | Conqueror: fights for land and security, closed to foreign ideas | Crusader: spreads its ideology through ideological wars and messengers |
| **Defensive** | Hermit: walls out conversion and loyalty pressure | Missionary: spreads its ideology peacefully, defends like-minded allies |

The four stance names are working labels; a civ’s exact position comes from its philosophy and religion together.

## Open questions

- [ ] What opens the gate for cross-border migration: open borders, proximity, a treaty or something else?
- [ ] How far can population migrate at each mobility tech level (roads, rail, sea, flight)?
- [ ] How big are the tech and civics diffusion discounts?
- [ ] Should migrants carry anything with them, such as tech progress, culture or religion?
- [ ] How long does the morale penalty for attacking an ally last, and does it scale with how long you were allied?
- [ ] What is the economic victory threshold?
- [ ] Turns: simultaneous or sequential, and how many turns per era?
- [ ] Which philosophies and religions exist, and where does each sit on outlook and posture?
- [ ] How steep are the diminishing returns on goods per citizen, and how much does quality raise the ceiling?
- [ ] What split of trade route science and gold (leader) against diffusion (laggard) keeps both sides willing to trade without letting the leader pull away?
- [ ] Policy cards: card types and slots per government tier (deferred)
- [ ] Are the proposed mood bands, morale modifiers and combat-strength curve right?
- [ ] How big is the quality multiplier for a luxury monopoly?
- [ ] Which government families exist, and which governments sit in each tier?
- [ ] Which rival actions create grievances, how fast does outrage build, and does it fade if the rival stops?
- [ ] How fast does war weariness build per turn and per loss, and how much does each win remove?
- [ ] Does razing a city carry a penalty, such as lower mood or morale?
- [ ] Does the proposed goods trade model work: price set by the quality gap, with imports lowering the value of the buyer’s own goods?
- [ ] How big are the market dominance multipliers?
- [ ] How do national mood and city amenities combine?
- [ ] Are the placeholder transition lengths (2, 3 and 4 turns by tier) right, and how do they scale with game speed?
- [ ] Can a civ switch down to a lower-tier government, and what does that cost?
