// Decides which single category each place belongs to.
//
// A search for one category returns places that really belong to another:
// Google lists a tapas restaurant as a bar, a coffee chain as a restaurant,
// and a builders' merchant as a market. Every place gets one home here, so
// nothing is counted twice and the restaurant slider only counts places
// people go to for a meal.
//
// The rules need only what the snapshot stores, so `--local` can re-run them
// on places.json without calling Google.

/** Google types each category is searched by. Stops come from OpenStreetMap. */
export const TYPES = {
  bakery: ["bakery", "pastry_shop"],
  coffee: ["cafe", "coffee_shop"],
  restaurant: ["restaurant"],
  pub: ["pub", "bar", "wine_bar", "irish_pub", "brewpub"],
  gym: ["gym", "fitness_center"],
  park: ["park", "city_park"],
  books: ["book_store"],
  grocery: ["supermarket", "grocery_store"],
  deli: ["deli", "market", "farmers_market"],
  culture: ["movie_theater", "performing_arts_theater", "art_gallery", "museum"],
};

/**
 * Primary types that put a place in a category. A search matches a type
 * anywhere on a place, which pulls in vape shops as bookshops, so the primary
 * type has to agree.
 */
export const PRIMARY = {
  bakery: ["bakery", "pastry_shop", "cake_shop", "donut_shop"],
  coffee: ["cafe", "coffee_shop"],
  pub: ["pub", "bar", "wine_bar", "irish_pub", "brewpub", "cocktail_bar", "beer_garden", "sports_bar", "lounge_bar", "gastropub"],
  gym: ["gym", "fitness_center"],
  park: ["park", "city_park", "national_park", "state_park", "garden"],
  books: ["book_store"],
  grocery: ["supermarket", "grocery_store", "asian_grocery_store"],
  deli: ["deli", "market", "farmers_market"],
  culture: ["movie_theater", "performing_arts_theater", "art_gallery", "museum", "art_museum", "history_museum", "concert_hall", "opera_house"],
};

/** When a place with no primary type matches several categories, the first of these wins. */
const ORDER = ["culture", "park", "gym", "books", "grocery", "deli", "bakery", "coffee", "pub"];

/** Categories where a highly rated place with a real cuisine is somewhere you go to eat. */
const FOOD_LED = new Set(["pub", "coffee", "bakery", "deli"]);

/**
 * Cuisine labels Google also puts on bars and cafés that serve food. They do
 * not make a place a restaurant: an Irish pub is tagged European, a darts bar
 * is tagged Brunch.
 */
const WEAK_CUISINES = new Set([
  "American",
  "Bar And Grill",
  "Barbecue",
  "Breakfast",
  "British",
  "Brunch",
  "Dessert",
  "European",
  "Family",
  "Fast Food",
  "Hamburger",
  "Vegan",
  "Vegetarian",
]);

const NOT_A_PLACE = /\bparking\b|car park/i;
/** Names that match a category's search but are not what the slider means. */
const NOT_THIS = {
  park: /allotment|memorial|monument|\bbench\b|graveyard|cemetery|friends of/i,
  books: /\bnews\b|newsagent|newsstand|convenience/i,
};

/** Listings this close with the same name are one place entered twice. */
const SAME_PLACE_METRES = 60;

export function cuisineOf(types) {
  const specific = (types ?? []).find((type) => type.endsWith("_restaurant") && type !== "restaurant");
  if (!specific) return "";
  return specific
    .replace(/_restaurant$/, "")
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function isHighlyRated(place, config) {
  return place.rating >= config.highlyRatedMin && place.reviews >= config.highlyRatedMinReviews;
}

const nameKey = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function metres(a, b) {
  const p = Math.PI / 180;
  const dLat = (b.lat - a.lat) * p;
  const dLng = (b.lng - a.lng) * p;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** The non-restaurant category Google's own labels point to, if any. */
function familyOf(place) {
  if (place.type) {
    const byPrimary = ORDER.find((id) => PRIMARY[id].includes(place.type));
    if (byPrimary) return byPrimary;
    // A fresh download knows the primary type is something else entirely.
    if (place.types) return null;
  }
  const found = ORDER.filter((id) => place.found.includes(id));
  // A square can be a park with no primary type, so fall back to the full list.
  if (place.types) {
    return found.find((id) => place.types.some((type) => PRIMARY[id].includes(type) || TYPES[id].includes(type))) ?? null;
  }
  // Places already in the snapshot were admitted on their primary type.
  return found[0] ?? null;
}

/**
 * The one category a place counts towards, or null to leave it out.
 *
 * `place.found` lists the categories whose search returned it. `place.types`
 * is present on a fresh download and absent on a place read back from the
 * snapshot.
 */
export function classify(place, config, overrides = {}) {
  if (NOT_A_PLACE.test(place.name)) return null;

  const override = overrides[place.name.toLowerCase()];
  if (override === null) return null;

  const couldBeRestaurant =
    place.found.includes("restaurant") || Boolean(place.types?.includes("restaurant")) || Boolean(place.cuisine);
  const highlyRated = isHighlyRated(place, config);

  let home = override;
  if (home === undefined) {
    const family = familyOf(place);
    const foodLed = !family || (FOOD_LED.has(family) && place.cuisine && !WEAK_CUISINES.has(place.cuisine));
    home = couldBeRestaurant && highlyRated && foodLed ? "restaurant" : family;
  }

  if (!home) return null;
  if (home === "restaurant") return highlyRated ? home : null;
  // Listings nobody has reviewed are mostly home businesses and data-entry leftovers.
  if (place.reviews < config.minReviews) return null;
  if (NOT_THIS[home]?.test(place.name)) return null;
  return home;
}

/** Sorts every candidate into its home category and drops double entries. */
export function rehome(candidates, config, overrides = {}) {
  const categories = Object.fromEntries(config.googleIds.map((id) => [id, []]));
  for (const place of candidates) {
    const home = classify(place, config, overrides);
    if (home && categories[home]) categories[home].push(place);
  }
  for (const id of config.googleIds) {
    const kept = [];
    // Best-reviewed first, so the listing people actually use is the one that stays.
    for (const place of [...categories[id]].sort((a, b) => b.reviews - a.reviews)) {
      const twin = kept.find(
        (other) => nameKey(other.name) === nameKey(place.name) && metres(other, place) < SAME_PLACE_METRES,
      );
      if (!twin) kept.push(place);
    }
    categories[id] = kept;
  }
  return categories;
}

/**
 * Turns snapshot categories back into candidates. A place listed under
 * several categories becomes one candidate that remembers all of them.
 */
export function candidatesFromSnapshot(categories, googleIds) {
  const byKey = new Map();
  for (const id of googleIds) {
    for (const place of categories[id] ?? []) {
      const key = `${place.name}|${place.lat}|${place.lng}`;
      const seen = byKey.get(key);
      if (seen) {
        if (!seen.found.includes(id)) seen.found.push(id);
        seen.cuisine ||= place.cuisine ?? "";
        seen.type ||= place.type ?? "";
      } else {
        byKey.set(key, { ...place, cuisine: place.cuisine ?? "", type: place.type ?? "", found: [id] });
      }
    }
  }
  return [...byKey.values()];
}
