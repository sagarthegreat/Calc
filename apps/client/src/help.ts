/**
 * Explanations: one tooltip system for mouse and touch, yield icons for HTML, and the in-game Guide.
 * Text only; every number comes from the engine's balance data or content tables.
 */
import { BUILDINGS, DISTRICTS, FEATURES, HILLS_YIELD, IMPROVEMENTS, RESOURCES, TERRAIN, UNITS, VICTORY_INFO, type GameState, type Yields } from "@epoch/engine";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// ---------------- tooltips ----------------

/** Attribute that gives an element a tooltip (hover on desktop, press and hold on touch). */
export function tip(text: string): string {
  return ` data-tip="${esc(text)}"`;
}

/** A small "?" that explains the thing next to it. Tap or hover. */
export function q(text: string): string {
  return `<span class="q" tabindex="0" role="button" aria-label="Explain"${tip(text)}>?</span>`;
}

let tipEl: HTMLDivElement | null = null;
let tipFor: Element | null = null;
let hoverTimer = 0;
let pressTimer = 0;
let suppressClick = false;
/** Browsers send a synthetic mouse hover after a tap; ignore hovers that soon after a touch. */
let lastTouch = 0;

function showTip(el: Element): void {
  const text = el.getAttribute("data-tip");
  if (!text) return;
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.id = "tip";
    tipEl.setAttribute("role", "tooltip");
    document.body.appendChild(tipEl);
  }
  tipEl.textContent = text;
  tipEl.hidden = false;
  tipFor = el;
  const r = el.getBoundingClientRect();
  const w = Math.min(320, window.innerWidth - 16);
  tipEl.style.maxWidth = `${w}px`;
  const tw = tipEl.offsetWidth;
  const th = tipEl.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2;
  x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
  let y = r.bottom + 8;
  if (y + th > window.innerHeight - 8) y = Math.max(8, r.top - th - 8);
  tipEl.style.left = `${x}px`;
  tipEl.style.top = `${y}px`;
}

export function hideTip(): void {
  if (tipEl) tipEl.hidden = true;
  tipFor = null;
}

/** Native title attributes become our tooltips, so touch screens get them too. */
function adopt(el: Element | null): Element | null {
  const t = el?.closest("[title],[data-tip]") ?? null;
  if (t && t.hasAttribute("title")) {
    const title = t.getAttribute("title")!;
    t.removeAttribute("title");
    if (title && !t.hasAttribute("data-tip")) t.setAttribute("data-tip", title);
  }
  return t && t.hasAttribute("data-tip") ? t : null;
}

export function installTooltips(): void {
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || performance.now() - lastTouch < 1500) return;
    const t = adopt(e.target as Element);
    clearTimeout(hoverTimer);
    if (!t) return hideTip();
    if (t === tipFor) return;
    hoverTimer = window.setTimeout(() => showTip(t), t.classList.contains("q") ? 0 : 300);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.pointerType !== "mouse") return;
    const to = e.relatedTarget as Element | null;
    if (tipFor && to && tipFor.contains(to)) return;
    clearTimeout(hoverTimer);
    hideTip();
  });
  // Touch: press and hold anything with a tooltip; a tap on "?" shows it at once.
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    lastTouch = performance.now();
    const t = adopt(e.target as Element);
    clearTimeout(pressTimer);
    if (!t) return hideTip();
    pressTimer = window.setTimeout(() => {
      showTip(t);
      suppressClick = true;
    }, 450);
  });
  const cancel = () => clearTimeout(pressTimer);
  document.addEventListener("pointerup", cancel);
  document.addEventListener("pointercancel", cancel);
  document.addEventListener(
    "click",
    (e) => {
      if (suppressClick) {
        suppressClick = false;
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      const t = (e.target as Element).closest(".q");
      if (t) {
        e.stopPropagation();
        e.preventDefault();
        if (tipFor === t) hideTip();
        else showTip(t);
        return;
      }
      if (tipFor && !(e.target as Element).closest("#tip")) hideTip();
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") hideTip();
    if ((e.key === "Enter" || e.key === " ") && (e.target as Element).classList?.contains("q")) {
      e.preventDefault();
      showTip(e.target as Element);
    }
  });
  window.addEventListener("scroll", hideTip, true);
}

// ---------------- yield icons ----------------

export const YIELD_KEYS = ["food", "production", "gold", "science", "culture", "faith"] as const;
export const YIELD_NAME: Record<string, string> = { food: "Food", production: "Production", gold: "Gold", science: "Science", culture: "Culture", faith: "Faith" };
export const YIELD_TIP: Record<string, string> = {
  food: "Food: citizens eat 2 each; the rest fills the growth box.",
  production: "Production: builds districts, buildings and units, or becomes civilian goods while the city runs the Civilian Goods project.",
  gold: "Gold: pays upkeep, buys items outright and upgrades armies.",
  science: "Science: researches technologies.",
  culture: "Culture: adopts civics and grows influence for messengers.",
  faith: "Faith: founds a religion and buys preachers.",
};

/** The same shapes the map draws, as inline SVG. */
export function yIcon(kind: string, size = 14): string {
  const c: Record<string, string> = { food: "#7ed957", production: "#f08a35", gold: "#f7cf3c", science: "#4fb3ff", culture: "#c77dff", faith: "#f2f2f2" };
  const s = `stroke="#10161c" stroke-width="1"`;
  const shape =
    kind === "food"
      ? `<circle cx="8" cy="8" r="6" fill="${c.food}" ${s}/>`
      : kind === "production"
        ? `<rect x="2" y="2" width="12" height="12" fill="${c.production}" ${s}/>`
        : kind === "gold"
          ? `<circle cx="8" cy="8" r="6" fill="${c.gold}" ${s}/><circle cx="8" cy="8" r="2.7" fill="#b88a12"/>`
          : kind === "science"
            ? `<polygon points="8,0.5 15,8 8,15.5 1,8" fill="${c.science}" ${s}/>`
            : kind === "culture"
              ? `<polygon points="8,0.6 10,5.6 15.3,5.8 11.2,9.1 12.6,14.3 8,11.4 3.4,14.3 4.8,9.1 0.7,5.8 6,5.6" fill="${c.culture}" ${s}/>`
              : `<polygon points="8,1 15,14 1,14" fill="${c.faith}" ${s}/>`;
  return `<svg class="yi" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">${shape}</svg>`;
}

/** "3 [food] 1 [prod]" chips for a set of yields; zero yields are left out. */
export function yieldChips(y: Partial<Yields>, round = true): string {
  const parts = YIELD_KEYS.filter((k) => (y[k] ?? 0) !== 0).map((k) => {
    const v = y[k]!;
    const n = round ? (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10) : v;
    return `<span class="yc"${tip(YIELD_TIP[k])}>${yIcon(k)}<b>${n}</b></span>`;
  });
  return parts.length ? `<span class="ychips">${parts.join("")}</span>` : `<span class="muted">no yield</span>`;
}

/** The legend shown on the yields toggle and in the guide. */
export function yieldLegend(): string {
  return `<div class="legend">${YIELD_KEYS.map((k) => `<span${tip(YIELD_TIP[k])}>${yIcon(k)} ${YIELD_NAME[k]}</span>`).join("")}</div>`;
}

// ---------------- the Guide ----------------

export const GUIDE_SECTIONS: [string, string][] = [
  ["start", "Getting started"],
  ["cities", "Cities and growth"],
  ["people", "Amenities, goods and mood"],
  ["trade", "Trade and diffusion"],
  ["research", "Research and civics"],
  ["war", "Armies and combat"],
  ["politics", "Politics and religion"],
  ["sea", "Seas and air"],
  ["victory", "Winning"],
  ["terrain", "Terrain and resources"],
  ["units", "Units"],
  ["buildings", "Districts and buildings"],
];

export function guidePanel(state: GameState, section: string): string {
  const b = state.balance;
  const nav = `<div class="guide-nav">${GUIDE_SECTIONS.map(([id, name]) => `<button class="${id === section ? "on" : ""}" data-action="guide:${id}">${esc(name)}</button>`).join("")}</div>`;
  let body = "";
  switch (section) {
    case "start":
      body = `<h3>Getting started</h3>
        <ol class="rules">
          <li><b>Found your capital.</b> Select the settler (St) and press Found city. Gold stars on the map mark the best nearby sites; red tiles can't hold a city.</li>
          <li><b>Pick research and a civic</b> from the two buttons on the bar. Open the tree to aim for something further away: the game walks the path for you.</li>
          <li><b>Choose what the city builds.</b> When the queue runs out, the city falls back to the Civilian Goods project, which keeps your people happy and builds your market presence abroad.</li>
          <li><b>Explore</b> with the scout to meet other civs, then sign trade agreements in Trade.</li>
          <li><b>End the turn</b> (Shift+Enter). Anything marked with a gold outline needs a decision.</li>
        </ol>
        <p>Hover anything (or press and hold on a touch screen) to see what it does. A <span class="q">?</span> explains the number next to it.</p>
        <h3>Yield icons</h3>${yieldLegend()}
        <p class="explain">Turn on Yields on the bar to see every tile's yields on the map. They always show while a settler is selected.</p>`;
      break;
    case "cities":
      body = `<h3>Founding cities</h3>
        <ul class="rules">
          <li>City centers must be at least <b>${b.city.minCityDistance}</b> tiles apart (${b.city.minCityDistance - 1} tiles between), on land that you or nobody owns, and not on a mountain.</li>
          <li>Housing caps population: <b>${b.city.housingFreshWater}</b> next to a river or lake, <b>${b.city.housingCoastal}</b> on the coast, <b>${b.city.housingNone}</b> otherwise. Buildings and districts add more.</li>
          <li>A city works tiles up to ${b.city.workRadius} tiles away and claims more as its borders grow.</li>
          <li>A settler costs ${b.city.settlerPopCost} population and needs a city of 2 or more.</li>
        </ul>
        <h3>Growth</h3>
        <ul class="rules">
          <li>Each citizen eats ${b.city.foodPerCitizen} food. The surplus fills the growth box.</li>
          <li>Growth halves one below the housing cap and stops at it.</li>
          <li>Each citizen adds ${Math.round(b.city.popYieldBonusPerCitizen * 100)}% to every yield in the city, so big cities produce more per head.</li>
        </ul>`;
      break;
    case "people":
      body = `<h3>Amenities</h3>
        <p>Every citizen wants amenities, and demand grows faster than population: a city twice as big wants more than twice as much. Supply comes from luxuries (each type supplies ${b.amenity.luxuryCitiesPerType} cities), buildings, districts, national mood and civilian goods.</p>
        <ul class="rules"><li>A surplus speeds growth (up to +${Math.round(b.amenity.maxGrowthBonus * 100)}%) and attracts migrants.</li><li>A deficit stops growth and slowly empties the city down to 1.</li></ul>
        <h3>Civilian goods</h3>
        <p>Civilian Goods is a city-center project that never finishes: while a city runs it, all its production becomes goods for the whole empire. Every queue ends with it, so a city makes goods whenever it has nothing else to build. Goods value = quantity × quality; quality rises with techs, eras and luxuries. Each extra good per citizen adds less happiness than the one before. Set how much you export in Economy: exports through trade agreements earn gold, the rest stays home as amenities.</p>
        <p>Goods also work like tourism: every turn your goods value adds presence in every civ you have met, boosted by trade agreements, open borders, alliances and the share of their citizens who lean to your government. Beat every rival's home market (which grows with its production) to win the economic victory.</p>
        <h3>National mood</h3>
        <p>Mood is the average happiness of your empire. It sets your armies' base morale (Jubilant ${b.mood.bands[0].baseMorale} down to Unrest ${b.mood.bands[b.mood.bands.length - 1].baseMorale}) and adds or takes amenities in every city. War weariness and debt lower it.</p>
        <h3>Migration and loyalty</h3>
        <p>People move from less attractive cities to more attractive ones nearby (amenities, culture, goods). Loyalty is only at risk once a city falls to 1 population: then a neighbor pressing hard enough can take it over.</p>`;
      break;
    case "trade":
      body = `<h3>Trade agreements</h3>
        <p>An agreement is a standing deal with another civ: no trader units. Both sides get science scaled by the other's output, goods flow both ways, and citizens start comparing your goods with theirs.</p>
        <ul class="rules">
          <li><b>Capacity:</b> each agreement uses one slot on both sides. You start with ${b.trade.baseCapacity}, gain 1 per ${b.trade.citiesPerExtraCapacity} cities, and more from some techs, civics and buildings (see Trade).</li>
          <li><b>Diffusion:</b> research is ${Math.round(b.trade.techDiffusionPerPartner * 100)}% cheaper for each partner who already knows it (up to ${Math.round(b.trade.techDiffusionMax * 100)}%). Techs and civics only spread through trade.</li>
          <li>Declining an offer, or ending an agreement, gives the other side a grievance against you.</li>
          <li>War ends trade between the two sides.</li>
        </ul>`;
      break;
    case "research":
      body = `<h3>Research and civics</h3>
        <p>Science researches technologies; culture adopts civics. Both trees are laid out by era: open them from the bar. Click anything you can research now to start it, or anything further away to set it as a goal: the game picks each next step on the way.</p>
        <p>Trade partners who already know a tech make it cheaper (diffusion). Every civic you adopt lets you change policy cards once for free.</p>`;
      break;
    case "war":
      body = `<h3>Armies</h3>
        <p>Military units fight in armies of up to ${b.combat.armyCapNoGeneral} units, or ${b.combat.armyCapGeneral} with a general. Merge units on the same or a neighboring tile. An army attacks with its best unit, plus a size bonus (${b.combat.armySizeBonus.slice(2).map((x, k) => `+${x} at ${k + 2}`).join(", ")}).</p>
        <h3>Combat strength</h3>
        <p>Strength = base × (1 + modifiers) × morale. Damage depends on the ratio of the two strengths: equal strength deals about ${b.combat.damageBase} damage each way (±${Math.round(b.combat.damageRandom * 100)}%).</p>
        <table class="lines"><tbody>
          <tr><td>Hills</td><td>+${Math.round(b.combat.hillsDefense * 100)}% defense</td></tr>
          <tr><td>Forest or jungle</td><td>+${Math.round(b.combat.forestDefense * 100)}% defense, and hides armies</td></tr>
          <tr><td>Fortified (one turn still)</td><td>+${Math.round(b.combat.fortifyDefense * 100)}% defense</td></tr>
          <tr><td>Attacking across a river</td><td>−${Math.round(b.combat.riverAttackPenalty * 100)}%</td></tr>
          <tr><td>Attacking out of marsh</td><td>−${Math.round(b.combat.marshAttackPenalty * 100)}%</td></tr>
          <tr><td>Flanking (each other army next to the target)</td><td>+${Math.round(b.combat.flankBonus * 100)}% (cavalry +${Math.round(b.combat.cavalryFlankBonus * 100)}%)</td></tr>
          <tr><td>Cavalry charge on open ground</td><td>+${Math.round(b.combat.cavalryChargeBonus * 100)}%</td></tr>
          <tr><td>Ambush from hiding</td><td>+${Math.round(b.combat.ambushBonus * 100)}%</td></tr>
          <tr><td>Wounded</td><td>up to −${Math.round(b.combat.hpStrengthLoss * 100)}% at low health</td></tr>
          <tr><td>Veteran levels</td><td>+${Math.round(b.combat.veteranBonus * 100)}% each</td></tr>
        </tbody></table>
        <h3>Morale</h3>
        <p>Morale scales strength: ${b.combat.moraleCurve.map(([m, x]) => `${m} → ×${x}`).join(", ")}. At 0 an army cannot fight. It falls when you lose fights or are encircled, rises when you win, and drifts back to your national mood's base while resting at home. A general adds ${b.combat.generalMorale} and cuts losses.</p>
        <h3>War weariness</h3>
        <p>Every turn at war, and every loss, adds weariness, which lowers national mood (and so morale). Peace lets it fade. No deal is binding: either side can break a peace later, at a cost in grievances.</p>`;
      break;
    case "politics":
      body = `<h3>Government</h3><p>Governments come in families (each with three tiers). Moving up a tier within your family is instant; switching family takes a transition during which production, science and culture pause. Policy cards fill your government's slots.</p>
        <h3>Governments spread like religions</h3><p>Every city spreads its owner's government family to itself and to cities within ${b.politics.leaningRange} tiles, including foreign ones. Happy cities and the capital spread it hardest; a Chiefdom spreads nothing. Each city's citizens split between families, and the city leans to a family once more than half favor it.</p>
        <h3>Loyalty</h3><p>A city leaning to a foreign government has ${b.politics.mismatchAmenity} amenities and loses loyalty every turn. Cities above 1 population never drop below ${b.politics.loyaltyFloorAbovePop1}; at 1 population the civ whose government it favors can win it over.</p>
        <h3>Economic victory</h3><p>Citizens abroad who lean to your government make your civilian goods count more there (up to +${Math.round(b.victory.economic.leaningBonus * 100)}% when all of them do). Spreading your government is how you crack a rival's market.</p>
        <h3>Messengers and preachers</h3><p>Messengers (bought with influence from culture) and preachers (bought with faith) are units. Send one to a city, at home or abroad, and it travels there by itself, then spreads once per turn: a messenger converts ${Math.round(b.politics.messengerSpread * 100)}% of the citizens to your government family, a preacher converts them to your religion. The owner can expel them, and foreign spreads cause grievances.</p>
        <h3>Temperament</h3><p>Each civ has a fixed temperament on two axes. Extroverted civs' messengers reach further; insular civs resist foreign governments, religions and loyalty pressure.</p>
        <h3>Grievances</h3><p>Grievances build when someone wrongs you (war, embargo, declined trade, messengers) and fade over time; they lower mood until you fight that civ, when they become morale. Allies under attack may call you to their side.</p>`;
      break;
    case "sea":
      body = `<h3>War at sea and in the air</h3>
        <ul class="rules">
          <li>Seas are split into named regions (press Seas on the bar). Warships 1.5× stronger than anyone else's in a region control it.</li>
          <li>An enemy at war that controls every region next to a port blockades it: no goods exports, fewer amenities, falling loyalty.</li>
          <li>Land armies embark after Shipwright (ocean after Cartography) but defend weakly at sea, and cannot land from a region an enemy controls.</li>
          <li>Enemy armies or warships on a trade route's path cut it. Escorts stop raiders; control stops battle fleets. Privateers raid without war but leave a grievance.</li>
          <li>Air wings sit in a city (2 slots) or on a carrier and act once a turn: a strike in range, or standing ready to intercept.</li>
        </ul>`;
      break;
    case "victory":
      body = `<h3>Ways to win</h3><ul class="rules">${Object.values(VICTORY_INFO)
        .map((v) => `<li><b>${esc(v.name)}</b>: ${esc(v.tip)}</li>`)
        .join("")}</ul><p class="explain">The Victory panel shows each rival's progress on every track.</p>`;
      break;
    case "terrain": {
      const ty = (y: Partial<Yields>) => yieldChips(y);
      body = `<h3>Terrain</h3><table class="lines"><tbody>${Object.values(TERRAIN)
        .map((t) => `<tr><td><b>${esc(t.name)}</b></td><td>${ty(t.yields)}</td><td class="muted">${esc(t.tooltip)}</td></tr>`)
        .join("")}
        <tr><td><b>Hills</b></td><td>${ty(HILLS_YIELD)} extra</td><td class="muted">+${Math.round(b.combat.hillsDefense * 100)}% defense; costs 2 moves.</td></tr>
        <tr><td><b>Mountains</b></td><td><span class="muted">none</span></td><td class="muted">Impassable; can't hold a city. Boosts nearby academies.</td></tr>
        </tbody></table>
        <h3>Features</h3><table class="lines"><tbody>${Object.values(FEATURES)
          .map((f) => `<tr><td><b>${esc(f.name)}</b></td><td>${ty(f.yields)}</td><td class="muted">${esc(f.tooltip)}</td></tr>`)
          .join("")}</tbody></table>
        <h3>Resources</h3><p class="explain">Bonus resources add yields. Luxuries also supply amenities to ${b.amenity.luxuryCitiesPerType} cities once improved. Strategic resources appear once you know the tech that reveals them.</p>
        <table class="lines"><tbody>${Object.values(RESOURCES)
          .sort((a, c) => a.cls.localeCompare(c.cls) || a.name.localeCompare(c.name))
          .map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.cls)}</td><td>${ty(r.yields)}</td><td class="muted">${esc(IMPROVEMENTS[r.improvement]?.name ?? r.improvement)}</td></tr>`)
          .join("")}</tbody></table>`;
      break;
    }
    case "units":
      body = `<h3>Units</h3><table class="lines"><tbody>${Object.values(UNITS)
        .map(
          (u) =>
            `<tr><td><b>${esc(u.name)}</b></td><td>${u.strength !== undefined ? `⚔ ${u.strength}` : ""}${u.ranged ? ` · ➶ ${u.ranged}` : ""}</td><td class="muted">${esc(u.tooltip)}</td></tr>`,
        )
        .join("")}</tbody></table>`;
      break;
    case "buildings":
      body = `<h3>Districts</h3><table class="lines"><tbody>${Object.values(DISTRICTS)
        .map((d) => `<tr><td><b>${esc(d.name)}</b></td><td class="muted">${esc(d.tooltip)}</td></tr>`)
        .join("")}</tbody></table>
        <h3>Buildings and wonders</h3><table class="lines"><tbody>${Object.values(BUILDINGS)
          .map((x) => `<tr><td><b>${esc(x.name)}</b>${x.wonder ? ' <span class="tag">wonder</span>' : ""}</td><td class="muted">${esc(x.tooltip)}</td></tr>`)
          .join("")}</tbody></table>`;
      break;
  }
  return `<h2>Guide</h2>${nav}${body}`;
}
