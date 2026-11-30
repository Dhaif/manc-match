import { AREAS, DESTINATIONS, type Area } from "./areas";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  CATEGORY_IDS,
  WEIGHT_VALUES,
  type CategoryId,
  type Weights,
} from "./categories";

/** [lng, lat, name, cuisine?] */
export type Place = [number, number, string, string?];

export type PlacesData = {
  generatedAt: string;
  source: string;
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

/** Straight-line distance stretched for real roads, at an easy 16 km/h. */
export function cycleMinutes(area: Area, destinationId: string) {
  const dest = DESTINATIONS.find((d) => d.id === destinationId) ?? DESTINATIONS[0];
  const km = distanceMetres(area.lat, area.lng, dest.lat, dest.lng) / 1000;
  return Math.max(3, Math.round(((km * 1.3) / 16) * 60));
}

export function placesNear(area: Area, places: Place[], radius: number) {
  return places.filter(([lng, lat]) => distanceMetres(area.lat, area.lng, lat, lng) <= radius);
}

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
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
        cuisines[area.id] = new Set(near.map((p) => p[3]).filter(Boolean)).size;
      }
    }
    counts[area.id] = row;
  }

  // The 85th-percentile area sets the bar for "plenty", so the city centre
  // does not flatten every suburb to zero.
  const reference = {} as Record<CategoryId, number>;
  for (const id of CATEGORY_IDS) {
    reference[id] = Math.max(1, percentile(AREAS.map((a) => counts[a.id][id]), 0.85));
  }

  const stats: Record<string, AreaStats> = {};
  for (const area of AREAS) {
    const strength = {} as Record<CategoryId, number>;
    for (const id of CATEGORY_IDS) {
      strength[id] = Math.min(1, Math.sqrt(counts[area.id][id] / reference[id]));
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
