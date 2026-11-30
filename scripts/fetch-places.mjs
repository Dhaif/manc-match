// Pulls points of interest for each Manc Match area from Places API (New)
// and writes public/data/places.json.
//
// Nearby Search (New) returns at most 20 places. When that fills the whole
// walk radius, a Text Search for the same category in that area fills in the
// rest (up to three pages). Restaurants are kept only at HIGHLY_RATED_MIN,
// which is read from src/lib/categories.ts. Every kept place stores its
// rating and review count.
//
//   GOOGLE_MAPS_API_KEY=... node scripts/fetch-places.mjs --area ancoats
//   GOOGLE_MAPS_API_KEY=... npm run data
//
// --area and --category do not overwrite places.json. A full run checks
// Ancoats for Can Petit and Bruco before the other areas.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = resolve(ROOT, "scripts/.cache");
const OUT = resolve(ROOT, "public/data/places.json");
const NEARBY = "https://places.googleapis.com/v1/places:searchNearby";
const TEXT = "https://places.googleapis.com/v1/places:searchText";
const PLACE_FIELDS = [
  "places.id",
  "places.displayName",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.primaryType",
  "places.types",
  "places.businessStatus",
].join(",");
const NEARBY_MASK = PLACE_FIELDS;
const TEXT_MASK = `${PLACE_FIELDS},nextPageToken`;

const TYPES = {
  bakery: ["bakery", "pastry_shop"],
  coffee: ["cafe", "coffee_shop"],
  restaurant: ["restaurant"],
  pub: ["pub", "bar", "wine_bar", "irish_pub", "brewpub"],
  gym: ["gym", "fitness_center"],
  park: ["park", "city_park"],
  transit: ["light_rail_station", "tram_stop", "train_station"],
  books: ["book_store"],
  grocery: ["supermarket", "grocery_store"],
  deli: ["deli", "market", "farmers_market"],
  culture: ["movie_theater", "performing_arts_theater", "art_gallery", "museum"],
};

const PHRASES = {
  bakery: "bakeries and pastry shops",
  coffee: "cafes and coffee shops",
  restaurant: "restaurants",
  pub: "pubs and bars",
  gym: "gyms",
  park: "parks",
  transit: "tram stops and train stations",
  books: "bookshops",
  grocery: "supermarkets",
  deli: "delis and markets",
  culture: "cinemas, museums and theatres",
};

// Primary types worth counting. Nearby Search matches a type anywhere on a
// place, which pulls in vape shops as bookshops, so the primary type has to
// agree. Restaurants are the exception: Can Petit is filed as a bar.
const PRIMARY = {
  bakery: ["bakery", "pastry_shop", "cake_shop", "donut_shop"],
  coffee: ["cafe", "coffee_shop"],
  pub: ["pub", "bar", "wine_bar", "irish_pub", "brewpub", "cocktail_bar", "beer_garden", "sports_bar", "lounge_bar", "gastropub"],
  gym: ["gym", "fitness_center"],
  park: ["park", "city_park", "national_park", "state_park", "garden"],
  transit: ["light_rail_station", "tram_stop", "train_station", "subway_station"],
  books: ["book_store"],
  grocery: ["supermarket", "grocery_store", "asian_grocery_store"],
  deli: ["deli", "market", "farmers_market"],
  culture: ["movie_theater", "performing_arts_theater", "art_gallery", "museum", "art_museum", "history_museum", "concert_hall", "opera_house"],
};

const ANCOATS_TARGETS = ["can petit", "bruco"];

const argv = process.argv.slice(2);
const option = (flag) => {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
};
const areaFilter = option("--area")?.split(",").filter(Boolean);
const categoryFilter = option("--category")?.split(",").filter(Boolean);

const key = process.env.GOOGLE_MAPS_API_KEY ?? "";
let apiCalls = 0;
let cacheHits = 0;

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
const roundCoord = (n) => Math.round(n * 1e6) / 1e6;

function redact(message) {
  return key ? String(message).split(key).join("[key]") : String(message);
}

function loadConfig() {
  const categoriesSrc = readFileSync(resolve(ROOT, "src/lib/categories.ts"), "utf8");
  const areasSrc = readFileSync(resolve(ROOT, "src/lib/areas.ts"), "utf8");
  const ids = [...categoriesSrc.match(/CATEGORY_IDS = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map(
    (match) => match[1],
  );
  const walk = Number(categoriesSrc.match(/const WALK = (\d+)/)[1]);
  const highlyRatedMin = Number(categoriesSrc.match(/HIGHLY_RATED_MIN = ([0-9.]+)/)[1]);
  const radii = {};
  for (const match of categoriesSrc.matchAll(/id: "([^"]+)"[\s\S]*?radius: (WALK|\d+)/g)) {
    radii[match[1]] = match[2] === "WALK" ? walk : Number(match[2]);
  }
  const areas = [
    ...areasSrc.matchAll(/id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*lat:\s*([-0-9.]+),\s*lng:\s*([-0-9.]+)/g),
  ].map((match) => ({ id: match[1], name: match[2], lat: Number(match[3]), lng: Number(match[4]) }));
  if (ids.length !== Object.keys(TYPES).length || areas.length < 20 || !Number.isFinite(highlyRatedMin)) {
    throw new Error("Could not read categories, radii or areas");
  }
  for (const id of ids) {
    if (!TYPES[id] || !PHRASES[id] || !radii[id]) throw new Error(`Missing Google query for ${id}`);
  }
  return { ids, radii, highlyRatedMin, areas };
}

function distance(lat1, lng1, lat2, lng2) {
  const p = Math.PI / 180;
  const dLat = (lat2 - lat1) * p;
  const dLng = (lng2 - lng1) * p;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

function cuisineOf(raw) {
  const specific = (raw.types ?? []).find((type) => type.endsWith("_restaurant") && type !== "restaurant");
  if (!specific) return "";
  return specific
    .replace(/_restaurant$/, "")
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function toPlace(raw) {
  const name = raw.displayName?.text?.trim() ?? "";
  const lat = raw.location?.latitude;
  const lng = raw.location?.longitude;
  if (!name || lat == null || lng == null) return null;
  if (raw.businessStatus === "CLOSED_PERMANENTLY") return null;
  return {
    id: raw.id || `${name}|${lat.toFixed(5)}|${lng.toFixed(5)}`,
    lat,
    lng,
    name,
    rating: typeof raw.rating === "number" ? Math.round(raw.rating * 10) / 10 : null,
    reviews: raw.userRatingCount ?? 0,
    cuisine: cuisineOf(raw),
    primaryType: raw.primaryType ?? "",
    types: raw.types ?? [],
  };
}

function keepPlace(place, id, highlyRatedMin) {
  if (id === "restaurant") return place.rating >= highlyRatedMin;
  if (PRIMARY[id].includes(place.primaryType)) return true;
  // A square can be a park with no primary type.
  if (!place.primaryType) {
    return place.types.some((type) => PRIMARY[id].includes(type) || TYPES[id].includes(type));
  }
  return false;
}

async function placesRequest(endpoint, mask, body) {
  const payload = JSON.stringify(body);
  const hash = createHash("sha256").update(endpoint + mask + payload).digest("hex");
  const file = resolve(CACHE, `${hash}.json`);
  try {
    const cached = JSON.parse(await readFile(file, "utf8"));
    cacheHits += 1;
    return cached;
  } catch {
    // Not downloaded yet.
  }

  let lastError;
  for (let attempt = 0; attempt < 5; attempt++) {
    apiCalls += 1;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": mask,
      },
      body: payload,
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 429 || response.status >= 500) {
      lastError = new Error(`Places API responded ${response.status}`);
      await sleep(600 * 2 ** attempt);
      continue;
    }
    const json = await response.json();
    if (!response.ok) {
      throw new Error(redact(json.error?.message || `Places API responded ${response.status}`));
    }
    await mkdir(CACHE, { recursive: true });
    await writeFile(file, JSON.stringify(json));
    const radiusM = body.locationRestriction?.circle?.radius ?? body.locationBias?.circle?.radius;
    const label = body.includedTypes?.[0] ?? body.includedType ?? body.textQuery ?? "places";
    console.log(`  call ${apiCalls} ${label} ${radiusM ?? "?"}m → ${(json.places ?? []).length}`);
    return json;
  }
  throw lastError;
}

async function nearbySearch(area, radius, types) {
  const json = await placesRequest(NEARBY, NEARBY_MASK, {
    includedTypes: types,
    maxResultCount: 20,
    rankPreference: "DISTANCE",
    languageCode: "en",
    regionCode: "GB",
    locationRestriction: {
      circle: {
        center: { latitude: area.lat, longitude: area.lng },
        radius: Math.round(radius),
      },
    },
  });
  return json.places ?? [];
}

async function textSearch(area, id, radius, highlyRatedMin) {
  const body = {
    textQuery: `${PHRASES[id]} in ${area.name}, Manchester`,
    pageSize: 20,
    rankPreference: "RELEVANCE",
    regionCode: "GB",
    languageCode: "en",
    locationBias: {
      circle: {
        center: { latitude: area.lat, longitude: area.lng },
        radius: Math.round(radius),
      },
    },
  };
  if (id === "restaurant") {
    body.includedType = "restaurant";
    body.strictTypeFiltering = false;
    body.minRating = highlyRatedMin;
  }
  const found = [];
  let pageToken;
  for (let page = 0; page < 3; page++) {
    const json = await placesRequest(TEXT, TEXT_MASK, pageToken ? { ...body, pageToken } : body);
    found.push(...(json.places ?? []));
    pageToken = json.nextPageToken;
    if (!pageToken) break;
  }
  return found;
}

function takePlaces(rawPlaces, area, radius, id, highlyRatedMin) {
  const kept = [];
  for (const raw of rawPlaces) {
    const place = toPlace(raw);
    if (!place) continue;
    if (distance(area.lat, area.lng, place.lat, place.lng) > radius + 0.5) continue;
    if (!keepPlace(place, id, highlyRatedMin)) continue;
    kept.push(place);
  }
  return kept;
}

async function collectCategory(area, id, radius, highlyRatedMin) {
  const startedCalls = apiCalls;
  const startedHits = cacheHits;
  const places = new Map();
  const nearby = await nearbySearch(area, radius, TYPES[id]);
  for (const place of takePlaces(nearby, area, radius, id, highlyRatedMin)) {
    places.set(place.id, place);
  }
  // Twenty results means places further out were cut off. Text Search is how
  // those get included without tiling the neighbourhood into dozens of calls.
  if (nearby.length >= 20) {
    const text = await textSearch(area, id, radius, highlyRatedMin);
    for (const place of takePlaces(text, area, radius, id, highlyRatedMin)) {
      places.set(place.id, place);
    }
  }
  return {
    places,
    calls: apiCalls - startedCalls,
    hits: cacheHits - startedHits,
  };
}

function serialize(place, categoryId) {
  const out = {
    lng: roundCoord(place.lng),
    lat: roundCoord(place.lat),
    name: place.name,
    rating: place.rating,
    reviews: place.reviews,
  };
  if (categoryId === "restaurant" && place.cuisine) out.cuisine = place.cuisine;
  return out;
}

function targetReport(area, places) {
  const lines = [];
  let ok = true;
  for (const needle of ANCOATS_TARGETS) {
    const hit = [...places.values()].find((place) => place.name.toLowerCase().includes(needle));
    if (!hit) {
      ok = false;
      lines.push(`MISSING ${needle}`);
      continue;
    }
    const metres = Math.round(distance(area.lat, area.lng, hit.lat, hit.lng));
    lines.push(`FOUND ${hit.name} · ${hit.rating} · ${hit.reviews} reviews · ${metres}m`);
  }
  return { ok, lines };
}

const { ids, radii, highlyRatedMin, areas } = loadConfig();
if (!key) {
  console.error("GOOGLE_MAPS_API_KEY is not set");
  process.exit(1);
}

const selectedAreas = areas.filter((area) => !areaFilter || areaFilter.includes(area.id));
if (selectedAreas.length === 0) throw new Error(`No area matched ${areaFilter}`);
selectedAreas.sort((a, b) => Number(b.id === "ancoats") - Number(a.id === "ancoats"));
const selectedIds = ids.filter((id) => !categoryFilter || categoryFilter.includes(id));
if (selectedIds.includes("restaurant")) {
  selectedIds.splice(selectedIds.indexOf("restaurant"), 1);
  selectedIds.unshift("restaurant");
}

const buckets = Object.fromEntries(ids.map((id) => [id, new Map()]));
const partial = Boolean(areaFilter || categoryFilter);
let ancoatsRequests = null;

for (const area of selectedAreas) {
  const areaCalls = apiCalls;
  const areaHits = cacheHits;
  console.log(`\n${area.name}`);
  for (const id of selectedIds) {
    const result = await collectCategory(area, id, radii[id], highlyRatedMin);
    for (const [placeId, place] of result.places) buckets[id].set(placeId, place);
    console.log(
      `  ${id}: ${result.calls + result.hits} requests (${result.calls} new, ${result.hits} cached), ${result.places.size} places`,
    );
    if (area.id === "ancoats" && id === "restaurant") {
      const report = targetReport(area, result.places);
      for (const line of report.lines) console.log(`  ${line}`);
      if (!report.ok) {
        console.error("Ancoats is missing Can Petit or Bruco. Not downloading anything else.");
        process.exit(1);
      }
    }
  }
  const requests = apiCalls - areaCalls + (cacheHits - areaHits);
  console.log(`${area.name}: ${requests} API calls`);
  if (area.id === "ancoats") {
    ancoatsRequests = requests;
    const restaurants = [...buckets.restaurant.values()]
      .map((place) => serialize(place, "restaurant"))
      .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
    await mkdir(CACHE, { recursive: true });
    await writeFile(
      resolve(CACHE, "ancoats-report.json"),
      JSON.stringify(
        {
          apiCalls: requests,
          networkCalls: apiCalls - areaCalls,
          cacheHits: cacheHits - areaHits,
          highlyRatedMin,
          restaurants: restaurants.map((place) => ({
            name: place.name,
            rating: place.rating,
            reviews: place.reviews,
          })),
        },
        null,
        2,
      ),
    );
  }
}

if (partial) {
  console.log(`\nPartial download. Ancoats API calls: ${ancoatsRequests ?? "n/a"}. places.json was left unchanged.`);
  process.exit(0);
}

const categories = {};
for (const id of ids) {
  categories[id] = [...buckets[id].values()]
    .map((place) => serialize(place, id))
    .sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.lng - b.lng || a.lat - b.lat);
}
await mkdir(dirname(OUT), { recursive: true });
const tmp = `${OUT}.tmp`;
await writeFile(
  tmp,
  JSON.stringify({
    generatedAt: new Date().toISOString().slice(0, 10),
    source: "Google Places (New)",
    highlyRatedMin,
    categories,
  }),
);
await rename(tmp, OUT);
console.log(`\nWrote ${OUT}. Ancoats API calls: ${ancoatsRequests}. This run sent ${apiCalls} new requests.`);
