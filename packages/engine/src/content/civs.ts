export interface CivDef {
  id: string;
  name: string;
  leans: string;
  ability: { key: string; name: string; text: string };
  uniqueUnit: string;
  uniqueBuilding: string;
  color: number;
  /** Ideology lean: outlook (insular to extroverted) and posture (defensive to offensive). */
  ideology: { outlook: number; posture: number };
  cities: string[];
}

const C = (c: CivDef) => c;

/** The spec's base roster. Abilities that belong to later milestones are listed but only take effect once those systems exist. */
export const CIVS: CivDef[] = [
  C({ id: "phoenicia", name: "Phoenicia", leans: "Merchant empire", ability: { key: "seaLanes", name: "Sea Lanes", text: "+1 trade capacity if the capital is coastal." }, uniqueUnit: "Gaulos", uniqueBuilding: "Purple Dye Works", color: 0x8e44ad, ideology: { outlook: 0.7, posture: -0.2 }, cities: ["Tyre", "Sidon", "Byblos", "Arwad", "Berytus", "Kition", "Utica", "Gades", "Motya", "Leptis"] }),
  C({ id: "venice", name: "Venice", leans: "Merchant empire", ability: { key: "monopolyDouble", name: "Lion of St. Mark", text: "Double quality multiplier from luxury monopolies." }, uniqueUnit: "Stradiot", uniqueBuilding: "Fondaco", color: 0xc0392b, ideology: { outlook: 0.6, posture: 0.0 }, cities: ["Venice", "Padua", "Treviso", "Zara", "Candia", "Corfu", "Verona", "Vicenza", "Ragusa", "Negroponte"] }),
  C({ id: "mali", name: "Mali", leans: "Merchant empire", ability: { key: "goodsGold", name: "Salt and Gold", text: "+25% gold from goods sales." }, uniqueUnit: "Farari Lancer", uniqueBuilding: "Salt Market", color: 0xd4a017, ideology: { outlook: 0.5, posture: -0.1 }, cities: ["Niani", "Timbuktu", "Djenné", "Gao", "Walata", "Kangaba", "Taghaza", "Koumbi", "Mopti", "Kirina"] }),
  C({ id: "vijayanagara", name: "Vijayanagara", leans: "Merchant empire, magnet state", ability: { key: "capitalDemand", name: "City of Victory", text: "The capital's amenity demand grows more slowly." }, uniqueUnit: "Nayaka Horse", uniqueBuilding: "Temple Bazaar", color: 0xe67e22, ideology: { outlook: 0.4, posture: 0.1 }, cities: ["Hampi", "Penukonda", "Chandragiri", "Udayagiri", "Gooty", "Adoni", "Barkur", "Mangalore", "Raichur", "Tirupati"] }),
  C({ id: "japan", name: "Japan", leans: "Hermit kingdom", ability: { key: "sakoku", name: "Sakoku", text: "Strong resistance to foreign influence; goods quality rises faster with techs." }, uniqueUnit: "Ashigaru Arquebusier", uniqueBuilding: "Machiya Workshop", color: 0xecf0f1, ideology: { outlook: -0.7, posture: -0.3 }, cities: ["Heian", "Nara", "Kamakura", "Edo", "Osaka", "Nagasaki", "Sendai", "Kanazawa", "Hakata", "Himeji"] }),
  C({ id: "inca", name: "Inca", leans: "Hermit kingdom", ability: { key: "mountainRealm", name: "Mountain Realm", text: "Hill and mountain cities hold their loyalty." }, uniqueUnit: "Slinger Company", uniqueBuilding: "Qullqa Storehouse", color: 0x27ae60, ideology: { outlook: -0.5, posture: -0.4 }, cities: ["Cusco", "Quito", "Vilcabamba", "Huánuco", "Cajamarca", "Tumbes", "Pachacamac", "Ollantaytambo", "Machu Picchu", "Hatun Xauxa"] }),
  C({ id: "mongolia", name: "Mongolia", leans: "Conqueror", ability: { key: "tumen", name: "Tumen", text: "Double morale from kills and city damage." }, uniqueUnit: "Heavy Lancer", uniqueBuilding: "Yam Relay Station", color: 0x2c3e50, ideology: { outlook: -0.3, posture: 0.8 }, cities: ["Karakorum", "Khanbaliq", "Sarai", "Avarga", "Ordu-Baliq", "Kharkhorin", "Tsetserleg", "Uliastai", "Khovd", "Erdene"] }),
  C({ id: "ottomans", name: "Ottomans", leans: "Conqueror", ability: { key: "millet", name: "Millet System", text: "Captured cities lose much less population." }, uniqueUnit: "Akıncı Raider", uniqueBuilding: "Külliye", color: 0x16a085, ideology: { outlook: 0.1, posture: 0.6 }, cities: ["Bursa", "Edirne", "Söğüt", "Konya", "Smyrna", "Trebizond", "Sinop", "Ankara", "Manisa", "Amasya"] }),
  C({ id: "greece", name: "Greece", leans: "Cultural evangelist", ability: { key: "agora", name: "Agora", text: "Stronger government influence." }, uniqueUnit: "Peltast", uniqueBuilding: "Odeon", color: 0x3498db, ideology: { outlook: 0.8, posture: 0.1 }, cities: ["Athens", "Corinth", "Thebes", "Argos", "Delphi", "Miletus", "Rhodes", "Syracuse", "Ephesus", "Olympia"] }),
  C({ id: "persia", name: "Persia", leans: "Cultural evangelist", ability: { key: "kingOfKings", name: "King of Kings", text: "Foreign religions and governments cause no unrest." }, uniqueUnit: "Savaran Cavalry", uniqueBuilding: "Fire Temple", color: 0xf1c40f, ideology: { outlook: 0.5, posture: 0.3 }, cities: ["Pasargadae", "Persepolis", "Susa", "Ecbatana", "Ctesiphon", "Rhagae", "Merv", "Istakhr", "Gundeshapur", "Bishapur"] }),
  C({ id: "tibet", name: "Tibet", leans: "Religious", ability: { key: "lamas", name: "Lamas and Kings", text: "Cities following your religion resist foreign government influence." }, uniqueUnit: "Lamellar Cavalry", uniqueBuilding: "Gompa", color: 0x922b21, ideology: { outlook: -0.2, posture: -0.2 }, cities: ["Lhasa", "Shigatse", "Gyantse", "Tsetang", "Chamdo", "Nyingchi", "Ngari", "Sakya", "Yarlung", "Purang"] }),
  C({ id: "korea", name: "Korea", leans: "Science trader", ability: { key: "silkScholars", name: "Silk and Scholars", text: "+25% science from trade routes; partners get +5% diffusion from you." }, uniqueUnit: "Panokseon", uniqueBuilding: "Hyanggyo", color: 0x5dade2, ideology: { outlook: 0.3, posture: -0.4 }, cities: ["Hanseong", "Gaegyeong", "Gyeongju", "Pyongyang", "Jeonju", "Busan", "Gwangju", "Daegu", "Suwon", "Andong"] }),
  C({ id: "rome", name: "Rome", leans: "Magnet state", ability: { key: "allRoads", name: "All Roads", text: "Roads extend migration range (+3 tiles)." }, uniqueUnit: "Auxilia", uniqueBuilding: "Insula", color: 0xa93226, ideology: { outlook: 0.3, posture: 0.4 }, cities: ["Rome", "Ostia", "Capua", "Ravenna", "Mediolanum", "Neapolis", "Aquileia", "Brundisium", "Tarentum", "Arretium"] }),
  C({ id: "usa", name: "United States", leans: "Bloc leader", ability: { key: "arsenal", name: "Arsenal of Democracy", text: "Double morale when fighting beside an ally." }, uniqueUnit: "Continental Regular", uniqueBuilding: "Land-Grant College", color: 0x1f3a93, ideology: { outlook: 0.6, posture: -0.1 }, cities: ["Philadelphia", "Boston", "New York", "Baltimore", "Charleston", "Richmond", "Albany", "Providence", "Hartford", "Savannah"] }),
];

export const CIV_BY_ID: Record<string, CivDef> = Object.fromEntries(CIVS.map((c) => [c.id, c]));

export function hasAbility(civId: string, key: string): boolean {
  return CIV_BY_ID[civId]?.ability.key === key;
}
