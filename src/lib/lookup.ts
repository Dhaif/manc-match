import { AREAS } from "./areas";
import type { FlatSpot } from "./flat";
import { tidyPostcode } from "./url-state";

/** A place found by searching for a postcode or a name. */
export type Found = { label: string; lat: number; lng: number };

/** The box searches are kept to: Greater Manchester and a little around it. */
const BOX = { west: -2.55, north: 53.62, east: -2.0, south: 53.3 };

export const looksLikePostcode = (text: string) => tidyPostcode(text) !== null;

const inBox = (lat: number, lng: number) =>
  lat >= BOX.south && lat <= BOX.north && lng >= BOX.west && lng <= BOX.east;

/** Looks a postcode up with postcodes.io. Throws a sentence fit to show when it cannot. */
export async function findPostcode(text: string, signal?: AbortSignal): Promise<FlatSpot> {
  const postcode = tidyPostcode(text);
  if (!postcode) throw new Error("That does not look like a postcode. Try one like M21 9AQ.");
  let response: Response;
  try {
    response = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, {
      signal,
    });
  } catch {
    throw new Error("Could not reach the postcode lookup. Check your connection and try again.");
  }
  if (response.status === 404) throw new Error("That postcode was not found. Check it and try again.");
  if (!response.ok) throw new Error("The postcode lookup is not answering. Try again in a minute.");
  const { result } = await response.json();
  if (typeof result?.latitude !== "number") {
    throw new Error("That postcode has no location on record.");
  }
  if (!inBox(result.latitude, result.longitude)) {
    throw new Error("That postcode is outside Greater Manchester.");
  }
  return {
    postcode: result.postcode,
    lat: result.latitude,
    lng: result.longitude,
    lsoa: result.codes?.lsoa21 ?? result.codes?.lsoa ?? null,
  };
}

/** Finds a postcode, or a place by name through OpenStreetMap's search. */
export async function findPlace(text: string, signal?: AbortSignal): Promise<Found> {
  const query = text.trim();
  if (looksLikePostcode(query)) {
    const spot = await findPostcode(query, signal);
    return { label: spot.postcode, lat: spot.lat, lng: spot.lng };
  }
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    countrycodes: "gb",
    viewbox: `${BOX.west},${BOX.north},${BOX.east},${BOX.south}`,
    bounded: "1",
    limit: "1",
  });
  let response: Response;
  try {
    response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      signal,
      // Nominatim asks callers to identify themselves. A browser ignores this header and sends its own.
      headers: { "User-Agent": "MancMatch/1.0 (https://manc-match.vercel.app)" },
    });
  } catch {
    throw new Error("Could not reach the place search. Check your connection and try again.");
  }
  if (!response.ok) throw new Error("The place search is not answering. Try again in a minute.");
  const [hit] = await response.json();
  if (!hit) throw new Error(`Nothing called "${query}" was found in Greater Manchester.`);
  return {
    label: String(hit.name || hit.display_name).split(",")[0],
    lat: Number(hit.lat),
    lng: Number(hit.lon),
  };
}

const ROUTER = "https://routing.openstreetmap.de/routed-bike/table/v1/bike";
const coord = (p: { lat: number; lng: number }) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;
const toMinutes = (seconds: number | null) =>
  seconds === null ? null : Math.max(1, Math.round(seconds / 60));

// The router is a free public service that turns away requests arriving too
// close together, so they go one at a time with a pause between, and a refusal
// is tried again a little later.
const SPACING_MS = 1100;
const RETRY_MS = [1500, 4000];
let lastRequest: Promise<unknown> = Promise.resolve();
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function ask(path: string, signal?: AbortSignal): Promise<(number | null)[][]> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${ROUTER}/${path}`, { signal });
    if (response.ok) {
      const body = await response.json();
      if (body.code !== "Ok" || !Array.isArray(body.durations)) throw new Error("Router had no answer");
      return body.durations;
    }
    const busy = response.status === 429 || response.status >= 500;
    if (!busy || attempt >= RETRY_MS.length) throw new Error(`Router answered ${response.status}`);
    await pause(RETRY_MS[attempt]);
  }
}

function table(path: string, signal?: AbortSignal): Promise<(number | null)[][]> {
  const turn = lastRequest.then(() => ask(path, signal));
  lastRequest = turn.then(
    () => pause(SPACING_MS),
    () => pause(SPACING_MS),
  );
  return turn;
}

/** Minutes by bike along real streets from every area to one point, by area id. */
export async function routeFromAreas(
  to: { lat: number; lng: number },
  signal?: AbortSignal,
): Promise<Record<string, number>> {
  const coords = [...AREAS.map(coord), coord(to)].join(";");
  const sources = AREAS.map((_, i) => i).join(";");
  const rows = await table(
    `${coords}?sources=${sources}&destinations=${AREAS.length}&annotations=duration`,
    signal,
  );
  const out: Record<string, number> = {};
  AREAS.forEach((area, i) => {
    const mins = toMinutes(rows[i]?.[0] ?? null);
    if (mins !== null) out[area.id] = mins;
  });
  return out;
}

/** Minutes by bike from one point to each of several others, in the order given. */
export async function routeFromPoint(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }[],
  signal?: AbortSignal,
): Promise<(number | null)[]> {
  if (!to.length) return [];
  const coords = [coord(from), ...to.map(coord)].join(";");
  const destinations = to.map((_, i) => i + 1).join(";");
  const rows = await table(
    `${coords}?sources=0&destinations=${destinations}&annotations=duration`,
    signal,
  );
  return to.map((_, i) => toMinutes(rows[0]?.[i] ?? null));
}
