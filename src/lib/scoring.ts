import { AREAS, DESTINATIONS, type Area } from "./areas";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  CATEGORY_IDS,
  WEIGHT_VALUES,
  type CategoryId,
  type Weights,
} from "./categories";
import cycleTimes from "./cycle-times.json";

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

export type Person = {
  /** Shown next to this person's scores. Empty until they type one. */
  name: string;
  weights: Weights;
  commuteTo: string;
  /** Maximum cycle time in minutes, or null for any. */
  commuteMax: number | null;
};

export type Prefs = {
  /** One person choosing alone, or two choosing together. */
  people: Person[];
  /** Maximum monthly rent, or null for any. A couple shares one rent. */
  budget: number | null;
};

export type AreaStats = {
  counts: Record<CategoryId, number>;
  /** 0–1, how this area compares with the best-served areas for a category. */
  strength: Record<CategoryId, number>;
  cuisines: number;
};

export type AreaResult = {
  area: Area;
  stats: AreaStats;
  /** What the map and the ranking go by: one person's match, or the joint score for two. */
  match: number;
  /** Each person's own match, in the order of `Prefs.people`. */
  matches: number[];
  rank: number;
  /** Each person's cycle time to where they travel most. */
  commuteMins: number[];
  /** Why the area is ruled out, if it is. */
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

/**
 * Minutes by bike along real streets, from scripts/fetch-cycle-times.mjs. An
 * area or destination added since that last ran falls back to straight-line
 * distance stretched for real roads, at an easy 15 km/h.
 */
export function cycleMinutes(area: Area, destinationId: string) {
  const dest = DESTINATIONS.find((d) => d.id === destinationId) ?? DESTINATIONS[0];
  const routed = ROUTED[area.id]?.[dest.id];
  if (routed !== undefined) return routed;
  const km = distanceMetres(area.lat, area.lng, dest.lat, dest.lng) / 1000;
  return Math.max(3, Math.round(((km * 1.4) / 15) * 60));
}

export function placesNear(area: Area, places: Place[], radius: number) {
  return places.filter((place) => distanceMetres(area.lat, area.lng, place.lat, place.lng) <= radius);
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

/** Counts what is near each area. Depends only on the data, not on preferences. */
export function buildAreaStats(data: PlacesData): Record<string, AreaStats> {
  const counts: Record<string, Record<CategoryId, number>> = {};
  const cuisines: Record<string, number> = {};

  for (const area of AREAS) {
    const row = {} as Record<CategoryId, number>;
    for (const cat of CATEGORIES) {
      const near = placesNear(area, data.categories[cat.id] ?? [], cat.radius);
      row[cat.id] = near.length;
      if (cat.id === "restaurant") {
        cuisines[area.id] = new Set(near.map((p) => p.cuisine).filter(Boolean)).size;
      }
    }
    counts[area.id] = row;
  }

  const best = {} as Record<CategoryId, number>;
  for (const id of CATEGORY_IDS) {
    best[id] = Math.max(1, ...AREAS.map((a) => counts[a.id][id]));
  }

  // Log scale: the tenth bakery matters less than the first, and the city
  // centre's sheer density does not flatten every suburb to zero.
  const stats: Record<string, AreaStats> = {};
  for (const area of AREAS) {
    const strength = {} as Record<CategoryId, number>;
    for (const id of CATEGORY_IDS) {
      strength[id] = Math.log1p(counts[area.id][id]) / Math.log1p(best[id]);
    }
    stats[area.id] = { counts: counts[area.id], strength, cuisines: cuisines[area.id] ?? 0 };
  }
  return stats;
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

/** How well an area fits one wishlist, from 0 to 100. */
function matchFor(stats: AreaStats, weights: Weights) {
  const active = CATEGORY_IDS.filter((id) => weights[id] > 0);
  const total = active.reduce((sum, id) => sum + WEIGHT_VALUES[weights[id]], 0);
  if (total === 0) return 0;
  const weighted = active.reduce((sum, id) => sum + WEIGHT_VALUES[weights[id]] * stats.strength[id], 0);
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

export function rankAreas(stats: Record<string, AreaStats>, prefs: Prefs): AreaResult[] {
  const { people, budget } = prefs;
  const together = people.length > 1;
  const whose = (index: number) => (together ? ` for ${personLabel(people[index], index)}` : "");

  const results = AREAS.map((area) => {
    const s = stats[area.id];
    const matches = people.map((person) => matchFor(s, person.weights));
    // Someone who has not picked anything yet has no say in the joint score.
    const match = jointMatch(matches.filter((_, i) => hasWishes(people[i])));
    const commuteMins = people.map((person) => cycleMinutes(area, person.commuteTo));

    let excluded: string | null = null;
    const tooFar = people.findIndex(
      (person, i) => person.commuteMax !== null && commuteMins[i] > person.commuteMax,
    );
    let missing: CategoryId | undefined;
    const missingFor = people.findIndex((person) => {
      missing = CATEGORY_IDS.find((id) => person.weights[id] === 3 && s.counts[id] === 0);
      return missing !== undefined;
    });
    if (budget !== null && area.rent > budget) {
      excluded = "Over budget";
    } else if (tooFar >= 0) {
      excluded = `Too far to cycle${whose(tooFar)}`;
    } else if (missing) {
      excluded = `No ${CATEGORY_BY_ID[missing].singular} nearby${whose(missingFor)}`;
    }

    return { area, stats: s, match, matches, rank: 0, commuteMins, excluded };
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
