import { AREAS, DESTINATIONS, estimatedRent, type Area, type Beds } from "./areas";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  CATEGORY_IDS,
  WEIGHT_VALUES,
  type CategoryId,
  type Weights,
} from "./categories";
import cycleTimes from "./cycle-times.json";
import { greenNear, type Geo, type NearPark } from "./geo";

export type Place = {
  lng: number;
  lat: number;
  name: string;
  /** Null when Google has no star rating, which is common for parks and stops. */
  rating: number | null;
  reviews: number;
  cuisine?: string;
  /** Google's own label, such as "wine_bar". Missing on places downloaded before it was kept. */
  type?: string;
};

export type PlacesData = {
  generatedAt: string;
  source: string;
  /** Restaurants at or above this rating, with at least this many reviews, are the only ones stored. */
  highlyRatedMin: number;
  highlyRatedMinReviews: number;
  /** Reviews any other Google place needs before it is stored. */
  minReviews: number;
  categories: Record<CategoryId, Place[]>;
};

/** Everything the scores are worked out from. */
export type Data = { places: PlacesData; geo: Geo };

/** Somewhere a person cycles to: one of the common destinations, or a pin of their own. */
export type Pin = {
  label: string;
  lat: number;
  lng: number;
  /** Longest acceptable ride in minutes, or null for any. */
  max: number | null;
  /** Set when the pin is one of DESTINATIONS, whose times are already routed. */
  preset?: string;
};

export const MAX_PINS = 4;
export const MAX_CUISINES = 6;
/** How many restaurants one of a favourite cuisine counts as. */
export const FAVOURITE_COUNTS_AS = 3;

/** Names a pin in the table of routed times. */
export const pinKey = (pin: Pick<Pin, "lat" | "lng" | "preset">) =>
  pin.preset ?? `${pin.lat.toFixed(5)},${pin.lng.toFixed(5)}`;

/** Minutes by bike from each area to a pin of the person's own, by pin key then area id. */
export type PinTimes = Record<string, Record<string, number>>;

export type Person = {
  /** Shown next to this person's scores. Empty until they type one. */
  name: string;
  weights: Weights;
  pins: Pin[];
  /** Restaurants of these cuisines count for more. */
  cuisines: string[];
};

export type Prefs = {
  /** One person choosing alone, or two choosing together. */
  people: Person[];
  /** Maximum monthly rent, or null for any. A couple shares one rent. */
  budget: number | null;
  beds: Beds;
};

/** What the ranking needs besides the wishlists. */
export type Extras = {
  times: PinTimes;
  /** Rents the couple typed in themselves, by `rentKey`. */
  rents: Record<string, number>;
};

export const NO_EXTRAS: Extras = { times: {}, rents: {} };
export const rentKey = (areaId: string, beds: Beds) => `${areaId}:${beds}`;

/** What is near one point, before anyone's preferences come into it. */
export type Stats = {
  /** Places within a walk, per category. Green space is in hectares. */
  counts: Record<CategoryId, number>;
  byCuisine: Record<string, number>;
  /** Named parks within reach, most reachable ground first. */
  parks: NearPark[];
};

/** The 29 areas' stats, and the best any of them does in each category. */
export type Scale = {
  areas: Record<string, Stats>;
  best: Record<CategoryId, number>;
  /** The best restaurant tally for each set of favourite cuisines, filled in as it is asked for. */
  favourites: Map<string, number>;
};

export type Trip = { pin: Pin; mins: number; over: boolean };

export type Blocker =
  | { kind: "rent"; over: number }
  | { kind: "trip"; person: number; trip: Trip }
  | { kind: "missing"; person: number; category: CategoryId };

export type AreaResult = {
  area: Area;
  stats: Stats;
  /** 0–1 per category against the best-served area, before anyone's favourite cuisines. */
  strength: Record<CategoryId, number>;
  /** What the map and the ranking go by: one person's match, or the joint score for two. */
  match: number;
  /** Each person's own match, in the order of `Prefs.people`. */
  matches: number[];
  rank: number;
  /** Each person's cycle time to each of their pins. */
  trips: Trip[][];
  rent: number;
  /** True when the rent is a figure the couple typed in, not the estimate. */
  rentIsYours: boolean;
  /** Every deal-breaker the area fails. */
  blockers: Blocker[];
  /** The first of them in words, or null when the area is in the running. */
  excluded: string | null;
};

const EARTH_RADIUS = 6371000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function distanceMetres(lat1: number, lng1: number, lat2: number, lng2: number) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(a));
}

const ROUTED: Record<string, Record<string, number>> = cycleTimes.minutes;

/** Straight-line distance stretched for real roads, at an easy 15 km/h. Used until a route arrives. */
export function estimateMinutes(lat1: number, lng1: number, lat2: number, lng2: number) {
  const km = distanceMetres(lat1, lng1, lat2, lng2) / 1000;
  return Math.max(3, Math.round(((km * 1.4) / 15) * 60));
}

/** Minutes by bike along real streets where a route is known, and an estimate where it is not. */
export function cycleMinutes(area: Area, pin: Pin, times: PinTimes) {
  const routed = pin.preset ? ROUTED[area.id]?.[pin.preset] : times[pinKey(pin)]?.[area.id];
  return routed ?? estimateMinutes(area.lat, area.lng, pin.lat, pin.lng);
}

export function presetPin(id: string, max: number | null = null): Pin {
  const dest = DESTINATIONS.find((d) => d.id === id) ?? DESTINATIONS[0];
  return { label: dest.label.split(" (")[0], lat: dest.lat, lng: dest.lng, max, preset: dest.id };
}

export function placesNear(
  point: { lat: number; lng: number },
  places: Place[],
  radius: number,
) {
  return places.filter(
    (place) => distanceMetres(point.lat, point.lng, place.lat, place.lng) <= radius,
  );
}

export function formatRating(place: Place) {
  if (place.rating == null) return "";
  const stars = place.rating.toFixed(1);
  if (place.reviews <= 0) return stars;
  const word = place.reviews === 1 ? "review" : "reviews";
  return `${stars} · ${place.reviews.toLocaleString("en-GB")} ${word}`;
}

export function formatPlace(place: Place) {
  const rating = formatRating(place);
  return rating ? `${place.name} · ${rating}` : place.name;
}

/**
 * A rating pulled towards 4.0 until enough reviews back it up, so a 4.8 from
 * 500 people ranks above a 5.0 from one.
 */
function trustedRating(place: Place) {
  if (place.rating == null) return 0;
  const prior = 30;
  return (place.rating * place.reviews + 4 * prior) / (place.reviews + prior);
}

/** Best-loved places first, so a short list is the ones people mean. */
export function byRating(places: Place[]) {
  return [...places].sort(
    (a, b) =>
      trustedRating(b) - trustedRating(a) ||
      b.reviews - a.reviews ||
      a.name.localeCompare(b.name, "en-GB"),
  );
}

/** Counts what is within a walk of one point. */
export function statsAt(point: { lat: number; lng: number }, data: Data): Stats {
  const counts = {} as Record<CategoryId, number>;
  const byCuisine: Record<string, number> = {};
  for (const cat of CATEGORIES) {
    if (cat.id === "park") continue;
    const near = placesNear(point, data.places.categories[cat.id] ?? [], cat.radius);
    counts[cat.id] = near.length;
    if (cat.id === "restaurant") {
      for (const place of near) {
        if (place.cuisine) byCuisine[place.cuisine] = (byCuisine[place.cuisine] ?? 0) + 1;
      }
    }
  }
  // Green space is measured as ground you can walk on, not as a count of pins.
  const green = greenNear(data.geo, point.lat, point.lng, CATEGORY_BY_ID.park.radius);
  counts.park = Math.round(green.ha);
  return { counts, byCuisine, parks: green.parks };
}

/** Counts what is near each area. Depends only on the data, not on preferences. */
export function buildScale(data: Data): Scale {
  const areas: Record<string, Stats> = {};
  for (const area of AREAS) areas[area.id] = statsAt(area, data);
  const best = {} as Record<CategoryId, number>;
  for (const id of CATEGORY_IDS) {
    best[id] = Math.max(1, ...AREAS.map((a) => areas[a.id].counts[id]));
  }
  return { areas, best, favourites: new Map() };
}

/**
 * Log scale: the tenth bakery matters less than the first, and the city
 * centre's sheer density does not flatten every suburb to zero.
 */
const strengthOf = (amount: number, best: number) =>
  Math.min(1, Math.log1p(amount) / Math.log1p(Math.max(1, best)));

/** Restaurants near a point, with each one of a favourite cuisine counted several times. */
function restaurantTally(stats: Stats, cuisines: string[]) {
  const favourites = cuisines.reduce((sum, c) => sum + (stats.byCuisine[c] ?? 0), 0);
  return stats.counts.restaurant + (FAVOURITE_COUNTS_AS - 1) * favourites;
}

function bestRestaurantTally(scale: Scale, cuisines: string[]) {
  const key = [...cuisines].sort().join("|");
  let best = scale.favourites.get(key);
  if (best === undefined) {
    best = Math.max(1, ...Object.values(scale.areas).map((s) => restaurantTally(s, cuisines)));
    scale.favourites.set(key, best);
  }
  return best;
}

/** 0–1 per category: how a point compares with the best-served area, for one person's tastes. */
export function strengths(stats: Stats, scale: Scale, cuisines: string[] = []) {
  const out = {} as Record<CategoryId, number>;
  for (const id of CATEGORY_IDS) out[id] = strengthOf(stats.counts[id], scale.best[id]);
  if (cuisines.length) {
    out.restaurant = strengthOf(restaurantTally(stats, cuisines), bestRestaurantTally(scale, cuisines));
  }
  return out;
}

export const hasWishes = (person: Person) => CATEGORY_IDS.some((id) => person.weights[id] > 0);

/** The name to show for a person: their own, or "Person A" and "Person B". */
export const personLabel = (person: Person, index: number) =>
  person.name.trim() || `Person ${"AB"[index] ?? index + 1}`;

/** The strongest wish anyone has for each category. */
export function sharedWeights(people: Person[]): Weights {
  return Object.fromEntries(
    CATEGORY_IDS.map((id) => [id, Math.max(0, ...people.map((p) => p.weights[id]))]),
  ) as Weights;
}

/** How well a set of strengths fits one wishlist, from 0 to 100. */
export function matchFor(strength: Record<CategoryId, number>, weights: Weights) {
  const active = CATEGORY_IDS.filter((id) => weights[id] > 0);
  const total = active.reduce((sum, id) => sum + WEIGHT_VALUES[weights[id]], 0);
  if (total === 0) return 0;
  const weighted = active.reduce((sum, id) => sum + WEIGHT_VALUES[weights[id]] * strength[id], 0);
  return Math.round((weighted / total) * 100);
}

/**
 * One score for two people. It leans three to one towards whoever is less
 * happy, so an area you both like beats one that thrills only one of you.
 */
export function jointMatch(matches: number[]) {
  if (matches.length === 0) return 0;
  if (matches.length === 1) return matches[0];
  return Math.round(0.75 * Math.min(...matches) + 0.25 * Math.max(...matches));
}

/** Each person's match for one point, and the joint score. Someone with no wishes has no say. */
export function scorePoint(stats: Stats, scale: Scale, people: Person[]) {
  const matches = people.map((person) =>
    matchFor(strengths(stats, scale, person.cuisines), person.weights),
  );
  return { matches, match: jointMatch(matches.filter((_, i) => hasWishes(people[i]))) };
}

/** A few words on how an area suits two people, once both have a wishlist. */
export function verdict(matches: number[], people: Person[]): string | null {
  if (people.length < 2 || !people.every(hasWishes)) return null;
  const [a, b] = matches;
  if (Math.abs(a - b) >= 15) {
    const happier = a > b ? 0 : 1;
    return `Better for ${personLabel(people[happier], happier)}`;
  }
  return Math.min(a, b) >= 60 ? "Works for you both" : "Evenly matched";
}

export function describeBlocker(blocker: Blocker, people: Person[]) {
  const whose = (index: number) =>
    people.length > 1 ? ` for ${personLabel(people[index], index)}` : "";
  if (blocker.kind === "rent") return "Over budget";
  if (blocker.kind === "trip") return `Too far to cycle${whose(blocker.person)}`;
  return `No ${CATEGORY_BY_ID[blocker.category].singular} nearby${whose(blocker.person)}`;
}

export function rankAreas(scale: Scale, prefs: Prefs, extras: Extras = NO_EXTRAS): AreaResult[] {
  const { people, budget, beds } = prefs;

  const results = AREAS.map((area) => {
    const stats = scale.areas[area.id];
    const { matches, match } = scorePoint(stats, scale, people);
    const trips = people.map((person) =>
      person.pins.map((pin) => {
        const mins = cycleMinutes(area, pin, extras.times);
        return { pin, mins, over: pin.max !== null && mins > pin.max };
      }),
    );
    const yours = extras.rents[rentKey(area.id, beds)];
    const rent = yours ?? estimatedRent(area, beds);

    const blockers: Blocker[] = [];
    if (budget !== null && rent > budget) blockers.push({ kind: "rent", over: rent - budget });
    trips.forEach((list, person) => {
      for (const trip of list) if (trip.over) blockers.push({ kind: "trip", person, trip });
    });
    people.forEach((person, index) => {
      for (const id of CATEGORY_IDS) {
        if (person.weights[id] === 3 && stats.counts[id] === 0) {
          blockers.push({ kind: "missing", person: index, category: id });
        }
      }
    });

    return {
      area,
      stats,
      strength: strengths(stats, scale),
      match,
      matches,
      rank: 0,
      trips,
      rent,
      rentIsYours: yours !== undefined,
      blockers,
      excluded: blockers.length ? describeBlocker(blockers[0], people) : null,
    };
  });

  results.sort(
    (a, b) =>
      Number(Boolean(a.excluded)) - Number(Boolean(b.excluded)) ||
      b.match - a.match ||
      a.area.name.localeCompare(b.area.name),
  );
  results.forEach((r, i) => (r.rank = i + 1));
  return results;
}

/** Cuisines worth offering as favourites: the ones with a few highly rated restaurants. */
export function cuisineChoices(places: PlacesData, atLeast = 4) {
  const counts = new Map<string, number>();
  for (const place of places.categories.restaurant ?? []) {
    if (place.cuisine) counts.set(place.cuisine, (counts.get(place.cuisine) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= atLeast)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, count }));
}

/** Cream to amber to raspberry as the match improves. */
export function matchColor(match: number) {
  const stops: [number, [number, number, number]][] = [
    [0, [214, 208, 196]],
    [40, [252, 211, 77]],
    [70, [251, 146, 60]],
    [100, [225, 29, 72]],
  ];
  const clamped = Math.max(0, Math.min(100, match));
  for (let i = 1; i < stops.length; i++) {
    const [hi, hiColor] = stops[i];
    const [lo, loColor] = stops[i - 1];
    if (clamped <= hi) {
      const t = (clamped - lo) / (hi - lo);
      const mix = loColor.map((c, k) => Math.round(c + (hiColor[k] - c) * t));
      return `rgb(${mix.join(",")})`;
    }
  }
  return "rgb(225,29,72)";
}
