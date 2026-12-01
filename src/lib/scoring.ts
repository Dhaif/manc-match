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

export type Prefs = {
  weights: Weights;
  /** Maximum monthly rent, or null for any. */
  budget: number | null;
  commuteTo: string;
  /** Maximum cycle time in minutes, or null for any. */
  commuteMax: number | null;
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
  match: number;
  rank: number;
  commuteMins: number;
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

export function rankAreas(stats: Record<string, AreaStats>, prefs: Prefs): AreaResult[] {
  const active = CATEGORY_IDS.filter((id) => prefs.weights[id] > 0);
  const totalWeight = active.reduce((sum, id) => sum + WEIGHT_VALUES[prefs.weights[id]], 0);

  const results = AREAS.map((area) => {
    const s = stats[area.id];
    const weighted = active.reduce(
      (sum, id) => sum + WEIGHT_VALUES[prefs.weights[id]] * s.strength[id],
      0,
    );
    const match = totalWeight > 0 ? Math.round((weighted / totalWeight) * 100) : 0;
    const commuteMins = cycleMinutes(area, prefs.commuteTo);

    let excluded: string | null = null;
    const missing = active.find((id) => prefs.weights[id] === 3 && s.counts[id] === 0);
    if (prefs.budget !== null && area.rent > prefs.budget) {
      excluded = "Over budget";
    } else if (prefs.commuteMax !== null && commuteMins > prefs.commuteMax) {
      excluded = "Too far to cycle";
    } else if (missing) {
      excluded = `No ${CATEGORY_BY_ID[missing].singular} nearby`;
    }

    return { area, stats: s, match, rank: 0, commuteMins, excluded };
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
