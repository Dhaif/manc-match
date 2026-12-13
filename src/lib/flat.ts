import { AREAS, type Area } from "./areas";
import { CATEGORY_BY_ID, type CategoryId } from "./categories";
import { coverage, roadsInEarshot, type NearRoad } from "./geo";
import safety from "./safety.json";
import {
  distanceMetres,
  estimateMinutes,
  pinKey,
  scorePoint,
  statsAt,
  strengths,
  type AreaResult,
  type Data,
  type Person,
  type Scale,
  type Stats,
  type Trip,
} from "./scoring";

/** A flat someone is thinking of viewing. */
export type FlatSpot = {
  postcode: string;
  lat: number;
  lng: number;
  /** The neighbourhood code the crime figure is looked up by. */
  lsoa: string | null;
};

export type FlatReport = {
  spot: FlatSpot;
  stats: Stats;
  strength: Record<CategoryId, number>;
  matches: number[];
  match: number;
  /** Where the flat would sit among the areas still in the running. */
  wouldRank: number;
  outOf: number;
  nearest: { area: Area; metres: number };
  /** Share of the streets within a 10-minute walk that the places snapshot covers, 0 to 100. */
  coverage: number;
  stop: { name: string; metres: number; walkMins: number } | null;
  roads: NearRoad[];
  /** Share of English neighbourhoods with more crime, or null when it is not known. */
  calmerThan: number | null;
  trips: Trip[][];
};

const WALK = CATEGORY_BY_ID.bakery.radius;
const LSOA: Record<string, number> = safety.lsoa;

/** Streets wander: a walk is about a third longer than the straight line, at 80 m a minute. */
export const walkMinutes = (metres: number) => Math.max(1, Math.round((metres * 1.3) / 80));

/**
 * Scores one exact spot the way the areas are scored. `times` holds routed
 * cycle minutes from the flat to each pin, by pin key; pins without one get an
 * estimate.
 */
export function checkFlat(
  spot: FlatSpot,
  data: Data,
  scale: Scale,
  people: Person[],
  results: AreaResult[],
  times: Record<string, number> = {},
): FlatReport {
  const stats = statsAt(spot, data);
  const { matches, match } = scorePoint(stats, scale, people);

  const inPlay = results.filter((r) => !r.excluded);
  const nearest = AREAS.map((area) => ({
    area,
    metres: distanceMetres(spot.lat, spot.lng, area.lat, area.lng),
  })).sort((a, b) => a.metres - b.metres)[0];

  const stops = (data.places.categories.transit ?? [])
    .map((place) => ({
      name: place.name,
      metres: distanceMetres(spot.lat, spot.lng, place.lat, place.lng),
    }))
    .sort((a, b) => a.metres - b.metres);
  const stop = stops[0] && stops[0].metres <= 2000 ? stops[0] : null;

  return {
    spot,
    stats,
    strength: strengths(stats, scale),
    matches,
    match,
    wouldRank: inPlay.filter((r) => r.match > match).length + 1,
    outOf: inPlay.length + 1,
    nearest,
    coverage: coverage(spot.lat, spot.lng, WALK),
    stop: stop && { ...stop, metres: Math.round(stop.metres), walkMins: walkMinutes(stop.metres) },
    roads: roadsInEarshot(data.geo, spot.lat, spot.lng),
    calmerThan: spot.lsoa ? (LSOA[spot.lsoa] ?? null) : null,
    trips: people.map((person) =>
      person.pins.map((pin) => {
        const mins = times[pinKey(pin)] ?? estimateMinutes(spot.lat, spot.lng, pin.lat, pin.lng);
        return { pin, mins, over: pin.max !== null && mins > pin.max };
      }),
    ),
  };
}
