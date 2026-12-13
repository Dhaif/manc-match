import type { Area } from "./areas";
import { CATEGORY_BY_ID, type CategoryId } from "./categories";
import {
  byRating,
  distanceMetres,
  formatRating,
  placesNear,
  type Data,
  type Person,
  type Place,
  type Stats,
} from "./scoring";

export type Stop = {
  time: string;
  /** What the stop is for, such as "Coffee". */
  what: string;
  name: string;
  /** Rating, cuisine or size: whatever says why this one was picked. */
  detail: string;
  lat: number;
  lng: number;
};

export type DayPlan = {
  stops: Stop[];
  /** Walking directions through every stop, in Google Maps. */
  mapsUrl: string;
  /** Total distance walked between stops, in kilometres. */
  km: number;
};

type Slot = {
  time: string;
  what: string;
  /** The first category with anything nearby is used. */
  from: CategoryId[];
};

const SLOTS: Slot[] = [
  { time: "10:00", what: "Coffee", from: ["coffee", "bakery"] },
  { time: "11:00", what: "Walk", from: ["park"] },
  { time: "13:00", what: "Lunch", from: ["restaurant"] },
  { time: "15:00", what: "Browse", from: ["books", "culture", "deli", "bakery"] },
  { time: "17:30", what: "Drink", from: ["pub"] },
];

/** How many of the best places each stop rotates through when the plan is shuffled. */
const VARIETY = 4;

const point = (stop: { lat: number; lng: number }) => `${stop.lat.toFixed(5)},${stop.lng.toFixed(5)}`;

/**
 * A Saturday in one area, built from its best-rated places. `shuffle` picks a
 * different combination each time it goes up, and comes back round eventually.
 */
export function planDay(
  area: Area,
  stats: Stats,
  data: Data,
  people: Person[],
  shuffle = 0,
): DayPlan | null {
  const favourites = new Set(people.flatMap((p) => p.cuisines));
  const used = new Set<string>();
  const stops: Stop[] = [];

  SLOTS.forEach((slot, index) => {
    if (slot.from[0] === "park") {
      // The park with the most ground in reach, or the next one down on a shuffle.
      const parks = stats.parks.filter((p) => p.reachable >= 1);
      const park = parks[shuffle % Math.max(1, Math.min(parks.length, 2))];
      if (park) {
        stops.push({
          time: slot.time,
          what: slot.what,
          name: park.name,
          detail: `${Math.round(park.ha)} ha`,
          lat: park.lat,
          lng: park.lng,
        });
      }
      return;
    }

    for (const category of slot.from) {
      const cat = CATEGORY_BY_ID[category];
      let pool = byRating(placesNear(area, data.places.categories[category] ?? [], cat.radius)).filter(
        (place) => !used.has(place.name),
      );
      if (!pool.length) continue;
      // Lunch goes to a favourite cuisine when the area has one.
      if (category === "restaurant") {
        const liked = pool.filter((place) => place.cuisine && favourites.has(place.cuisine));
        if (liked.length) pool = liked;
      }
      // Each stop turns at its own pace, so a shuffle changes more than one of them.
      const choices = pool.slice(0, VARIETY);
      const place: Place = choices[(shuffle * (index + 1)) % choices.length];
      used.add(place.name);
      stops.push({
        time: slot.time,
        what: slot.what,
        name: place.name,
        detail: [category === "restaurant" ? place.cuisine : null, formatRating(place)]
          .filter(Boolean)
          .join(" · "),
        lat: place.lat,
        lng: place.lng,
      });
      return;
    }
  });

  if (stops.length < 2) return null;

  let metres = 0;
  for (let i = 1; i < stops.length; i++) {
    metres += distanceMetres(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  }
  const params = new URLSearchParams({
    api: "1",
    origin: point(stops[0]),
    destination: point(stops[stops.length - 1]),
    travelmode: "walking",
  });
  const between = stops.slice(1, -1);
  if (between.length) params.set("waypoints", between.map(point).join("|"));

  return {
    stops,
    mapsUrl: `https://www.google.com/maps/dir/?${params}`,
    // Streets wander, so the walk is a good third longer than the straight lines.
    km: Math.round((metres * 1.3) / 100) / 10,
  };
}
