// Builds public/data/places.json for Manc Match.
//
// Places come from Places API (New), except tram and train stops, which come
// from OpenStreetMap because Google files most rail stations under types the
// search does not return.
//
// Nearby Search returns the 20 places closest to a point and no more. When a
// search comes back full, the area is cut into squares that are searched one
// by one, and any square that is still full is quartered again. Text Search
// is not used for counting because it stops short of listing everything.
// Restaurants are kept only when they are highly rated (HIGHLY_RATED_MIN stars
// from HIGHLY_RATED_MIN_REVIEWS reviews, both read from src/lib/categories.ts).
//
// Each place then gets one home category, decided in scripts/classify.mjs.
//
//   GOOGLE_MAPS_API_KEY=... npm run data
//   GOOGLE_MAPS_API_KEY=... node scripts/fetch-places.mjs --area ancoats
//   GOOGLE_MAPS_API_KEY=... node scripts/fetch-places.mjs --area stretford --merge
//   node scripts/fetch-places.mjs --local
//
// --area and --category do not overwrite places.json, unless --merge is
//   given: then the areas downloaded replace their part of the snapshot and
//   everything else in it is kept.
// --local makes no Google calls: it sorts the existing snapshot into
//   categories again and refreshes the stops from OpenStreetMap.
//   Add --keep-stops to leave the stops alone too.
// --max-calls N stops the run before it sends more than N Google requests
//   (default 2500). Responses are cached in scripts/.cache, so a stopped run
//   resumes without paying twice.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { TYPES, candidatesFromSnapshot, cuisineOf, isHighlyRated, rehome } from "./classify.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = process.env.PLACES_CACHE_DIR
  ? resolve(process.env.PLACES_CACHE_DIR)
  : resolve(ROOT, "scripts/.cache");
const OUT = process.env.PLACES_OUT ? resolve(process.env.PLACES_OUT) : resolve(ROOT, "public/data/places.json");
const OVERRIDES = resolve(ROOT, "scripts/place-overrides.json");
const NEARBY = "https://places.googleapis.com/v1/places:searchNearby";
const TEXT = "https://places.googleapis.com/v1/places:searchText";
const OVERPASS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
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

const NEARBY_LIMIT = 20;
/** Squares stop being quartered below this side length, in metres. */
const MIN_SQUARE = 60;
const OSM_CATEGORIES = ["transit"];

const ANCOATS_TARGETS = ["can petit", "bruco"];

const argv = process.argv.slice(2);
const option = (flag) => {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
};
const areaFilter = option("--area")?.split(",").filter(Boolean);
const categoryFilter = option("--category")?.split(",").filter(Boolean);
const localOnly = argv.includes("--local");
const merge = argv.includes("--merge");
const keepStops = argv.includes("--keep-stops");
const maxCalls = Number(option("--max-calls") ?? 2500);

const key = process.env.GOOGLE_MAPS_API_KEY ?? "";
let apiCalls = 0;
let cacheHits = 0;
let stillFull = 0;

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
const roundCoord = (n) => Math.round(n * 1e6) / 1e6;
const METRES_PER_DEGREE = 111_320;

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
  const highlyRatedMinReviews = Number(categoriesSrc.match(/HIGHLY_RATED_MIN_REVIEWS = (\d+)/)[1]);
  const minReviews = Number(categoriesSrc.match(/const MIN_REVIEWS = (\d+)/)[1]);
  const radii = {};
  for (const match of categoriesSrc.matchAll(/id: "([^"]+)"[\s\S]*?radius: (WALK|\d+)/g)) {
    radii[match[1]] = match[2] === "WALK" ? walk : Number(match[2]);
  }
  const areas = [
    ...areasSrc.matchAll(/id:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*lat:\s*([-0-9.]+),\s*lng:\s*([-0-9.]+)/g),
  ].map((match) => ({ id: match[1], name: match[2], lat: Number(match[3]), lng: Number(match[4]) }));
  if (
    areas.length < 20 ||
    !Number.isFinite(highlyRatedMin) ||
    !Number.isFinite(highlyRatedMinReviews) ||
    !Number.isFinite(minReviews)
  ) {
    throw new Error("Could not read categories, radii or areas");
  }
  for (const id of ids) {
    if (!radii[id]) throw new Error(`Missing radius for ${id}`);
    if (!OSM_CATEGORIES.includes(id) && !TYPES[id]) throw new Error(`Missing Google query for ${id}`);
  }
  const googleIds = ids.filter((id) => !OSM_CATEGORIES.includes(id));
  return { ids, googleIds, radii, highlyRatedMin, highlyRatedMinReviews, minReviews, areas };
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

/** Moves a point east and north by a number of metres. */
function offset(point, east, north) {
  return {
    lat: point.lat + north / METRES_PER_DEGREE,
    lng: point.lng + east / (METRES_PER_DEGREE * Math.cos((point.lat * Math.PI) / 180)),
  };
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
    cuisine: cuisineOf(raw.types),
    type: raw.primaryType ?? "",
    types: raw.types ?? [],
  };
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
    if (apiCalls >= maxCalls) {
      throw new Error(
        `Stopped at the ${maxCalls}-request limit. Responses so far are cached; raise --max-calls to continue.`,
      );
    }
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
    return json;
  }
  throw lastError;
}

async function nearbySearch(centre, radius, types) {
  const json = await placesRequest(NEARBY, NEARBY_MASK, {
    includedTypes: types,
    maxResultCount: NEARBY_LIMIT,
    rankPreference: "DISTANCE",
    languageCode: "en",
    regionCode: "GB",
    locationRestriction: {
      circle: {
        center: { latitude: roundCoord(centre.lat), longitude: roundCoord(centre.lng) },
        radius: Math.ceil(radius),
      },
    },
  });
  return json.places ?? [];
}

/**
 * Every place of the given types in a square. The search circle is drawn
 * round the square, so a response that is not full lists the whole square.
 * A full one means places were cut off, and the square is quartered.
 */
async function nearbyInSquare(area, areaRadius, centre, side, types) {
  const places = await nearbySearch(centre, (side * Math.SQRT2) / 2, types);
  if (places.length < NEARBY_LIMIT) return places;
  if (side / 2 < MIN_SQUARE) {
    stillFull += 1;
    return places;
  }
  const found = [...places];
  for (const east of [-1, 1]) {
    for (const north of [-1, 1]) {
      found.push(
        ...(await nearbyInSquareIfInArea(
          area,
          areaRadius,
          offset(centre, (east * side) / 4, (north * side) / 4),
          side / 2,
          types,
        )),
      );
    }
  }
  return found;
}

async function nearbyInSquareIfInArea(area, areaRadius, centre, side, types) {
  // Skip squares that lie wholly outside the area's circle.
  const east = Math.abs(distance(area.lat, area.lng, area.lat, centre.lng));
  const north = Math.abs(distance(area.lat, area.lng, centre.lat, area.lng));
  const gap = Math.hypot(Math.max(0, east - side / 2), Math.max(0, north - side / 2));
  if (gap > areaRadius) return [];
  return nearbyInSquare(area, areaRadius, centre, side, types);
}

/** Every place of the given types within the area's radius. */
async function nearbyInArea(area, radius, types) {
  const places = await nearbySearch(area, radius, types);
  if (places.length < NEARBY_LIMIT) return places;
  const found = [...places];
  for (const east of [-1, 1]) {
    for (const north of [-1, 1]) {
      found.push(
        ...(await nearbyInSquare(
          area,
          radius,
          offset(area, (east * radius) / 2, (north * radius) / 2),
          radius,
          types,
        )),
      );
    }
  }
  return found;
}

async function textPages(body) {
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

/** Restaurants Google associates with the area by name, which catches places filed as bars. */
async function restaurantsByName(area, radius, config) {
  return textPages({
    textQuery: `restaurants in ${area.name}, Manchester`,
    includedType: "restaurant",
    strictTypeFiltering: false,
    minRating: config.highlyRatedMin,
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
  });
}

/** Every open place in the response that lies within the radius, by Google id. */
function takePlaces(rawPlaces, area, radius) {
  const kept = new Map();
  for (const raw of rawPlaces) {
    const place = toPlace(raw);
    if (!place) continue;
    if (distance(area.lat, area.lng, place.lat, place.lng) > radius + 0.5) continue;
    kept.set(place.id, place);
  }
  return kept;
}

async function collectCategory(area, id, radius, config) {
  const startedCalls = apiCalls;
  const startedHits = cacheHits;
  const raw = await nearbyInArea(area, radius, TYPES[id]);
  if (id === "restaurant") raw.push(...(await restaurantsByName(area, radius, config)));
  return {
    places: takePlaces(raw, area, radius),
    calls: apiCalls - startedCalls,
    hits: cacheHits - startedHits,
  };
}

async function overpass(query) {
  let lastError;
  // The public Overpass servers are often busy, so go round the mirrors a few times.
  for (let round = 0; round < 4; round++) {
    if (round > 0) await sleep(15_000);
    for (const endpoint of OVERPASS) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "manc-match-data-script/1.0",
          },
          body: "data=" + encodeURIComponent(query),
          signal: AbortSignal.timeout(75_000),
        });
        if (!response.ok) throw new Error(`responded ${response.status}`);
        return await response.json();
      } catch (error) {
        lastError = error;
        console.warn(`  ${endpoint} failed: ${error.message}`);
      }
    }
  }
  throw lastError;
}

/** Tram stops and rail stations from OpenStreetMap, one entry per named stop. */
async function fetchStops(areas, radius) {
  const reach = radius + 2000;
  const south = Math.min(...areas.map((a) => offset(a, 0, -reach).lat));
  const north = Math.max(...areas.map((a) => offset(a, 0, reach).lat));
  const west = Math.min(...areas.map((a) => offset(a, -reach, 0).lng));
  const east = Math.max(...areas.map((a) => offset(a, reach, 0).lng));
  const box = [south, west, north, east].map((n) => n.toFixed(4)).join(",");
  const data = await overpass(
    `[out:json][timeout:60];(node["railway"="tram_stop"](${box});node["railway"~"^(station|halt)$"](${box}););out;`,
  );

  const stops = [];
  for (const el of data.elements) {
    const tags = el.tags ?? {};
    const name = (tags.name ?? "").trim();
    if (!name || el.lat == null || el.lon == null) continue;
    if (tags.disused === "yes" || tags.abandoned === "yes") continue;
    // Heritage and miniature railways are not a way to get to work.
    if (tags.usage === "tourism" || tags.station === "miniature" || tags.tourism) continue;
    // A stop is mapped once per platform, and interchanges once per operator.
    const twin = stops.find(
      (stop) =>
        stop.name.toLowerCase() === name.toLowerCase() &&
        distance(stop.lat, stop.lng, el.lat, el.lon) < 400,
    );
    if (twin) continue;
    stops.push({ lng: roundCoord(el.lon), lat: roundCoord(el.lat), name, rating: null, reviews: 0 });
  }
  return stops;
}

function serialize(place) {
  const out = {
    lng: roundCoord(place.lng),
    lat: roundCoord(place.lat),
    name: place.name,
    rating: place.rating,
    reviews: place.reviews,
  };
  if (place.cuisine) out.cuisine = place.cuisine;
  // Google's own label, kept so the categories can be re-sorted without a new download.
  if (place.type) out.type = place.type;
  return out;
}

const byName = (a, b) => a.name.localeCompare(b.name, "en-GB") || a.lng - b.lng || a.lat - b.lat;

async function writeSnapshot(config, categories, generatedAt) {
  await mkdir(dirname(OUT), { recursive: true });
  const tmp = `${OUT}.tmp`;
  await writeFile(
    tmp,
    JSON.stringify({
      generatedAt,
      source: SOURCE,
      highlyRatedMin: config.highlyRatedMin,
      highlyRatedMinReviews: config.highlyRatedMinReviews,
      minReviews: config.minReviews,
      categories,
    }),
  );
  await rename(tmp, OUT);
}

function targetReport(area, places, config) {
  const lines = [];
  let ok = true;
  for (const needle of ANCOATS_TARGETS) {
    const hit = [...places.values()].find(
      (place) => place.name.toLowerCase().includes(needle) && isHighlyRated(place, config),
    );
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

/** Hand corrections: names moved to another category, and names left out. */
function loadOverrides() {
  const { move = {}, drop = [] } = JSON.parse(readFileSync(OVERRIDES, "utf8"));
  const overrides = {};
  for (const [name, category] of Object.entries(move)) overrides[name.toLowerCase()] = category;
  for (const name of drop) overrides[name.toLowerCase()] = null;
  return overrides;
}

/** Sorts candidates into their home categories, ready to write. */
function sortIntoCategories(candidates) {
  const homes = rehome(candidates, config, overrides);
  return Object.fromEntries(
    config.googleIds.map((id) => [id, homes[id].map(serialize).sort(byName)]),
  );
}

const today = () => new Date().toISOString().slice(0, 10);
const readSnapshot = async () => JSON.parse(await readFile(OUT, "utf8"));
const reaches = (area, place, id) =>
  distance(area.lat, area.lng, place.lat, place.lng) <= radii[id] + 0.5;

const SOURCE = "Google Places (New); tram and train stops from OpenStreetMap contributors (ODbL)";
const config = loadConfig();
const { ids, radii, areas } = config;
const overrides = loadOverrides();

if (localOnly) {
  const existing = await readSnapshot();
  const categories = sortIntoCategories(candidatesFromSnapshot(existing.categories, config.googleIds));
  for (const id of config.googleIds) {
    console.log(`${id}: ${existing.categories[id].length} → ${categories[id].length}`);
  }
  for (const id of OSM_CATEGORIES) {
    if (keepStops) {
      categories[id] = existing.categories[id];
    } else {
      categories[id] = (await fetchStops(areas, radii[id])).sort(byName);
      console.log(`${id}: ${categories[id].length} from OpenStreetMap`);
    }
  }
  // The date stays put: it says how old the Google data is.
  await writeSnapshot(config, Object.fromEntries(ids.map((id) => [id, categories[id]])), existing.generatedAt);
  console.log(`Wrote ${OUT} without calling Google.`);
  process.exit(0);
}

if (!key) {
  console.error("GOOGLE_MAPS_API_KEY is not set");
  process.exit(1);
}
if (merge && !areaFilter) {
  console.error("--merge needs --area, so it knows which part of the snapshot to replace.");
  process.exit(1);
}

const selectedAreas = areas.filter((area) => !areaFilter || areaFilter.includes(area.id));
if (selectedAreas.length === 0) throw new Error(`No area matched ${areaFilter}`);
selectedAreas.sort((a, b) => Number(b.id === "ancoats") - Number(a.id === "ancoats"));
const googleIds = config.googleIds.filter((id) => !categoryFilter || categoryFilter.includes(id));
if (googleIds.includes("restaurant")) {
  googleIds.splice(googleIds.indexOf("restaurant"), 1);
  googleIds.unshift("restaurant");
}

/** Every place downloaded, by Google id, with the categories whose search returned it. */
const downloaded = new Map();
const partial = Boolean(areaFilter || categoryFilter);

for (const area of selectedAreas) {
  const areaCalls = apiCalls;
  console.log(`\n${area.name}`);
  for (const id of googleIds) {
    const result = await collectCategory(area, id, radii[id], config);
    for (const [placeId, place] of result.places) {
      const seen = downloaded.get(placeId) ?? { ...place, found: [] };
      if (!seen.found.includes(id)) seen.found.push(id);
      downloaded.set(placeId, seen);
    }
    console.log(
      `  ${id}: ${result.places.size} found (${result.calls} new requests, ${result.hits} cached)`,
    );
    if (area.id === "ancoats" && id === "restaurant") {
      const report = targetReport(area, result.places, config);
      for (const line of report.lines) console.log(`  ${line}`);
      if (!report.ok) {
        console.error("Ancoats is missing Can Petit or Bruco. Not downloading anything else.");
        process.exit(1);
      }
    }
  }
  console.log(`  ${apiCalls - areaCalls} new requests, ${apiCalls} so far`);
}

console.log(`\nGoogle requests sent: ${apiCalls}. Served from cache: ${cacheHits}.`);
if (stillFull > 0) {
  console.log(`${stillFull} of the smallest squares were still full, so the very densest spots may be undercounted.`);
}

if (partial && !merge) {
  const homes = sortIntoCategories([...downloaded.values()]);
  for (const id of googleIds) console.log(`${id}: ${homes[id].length} counted`);
  console.log("Partial download. places.json was left unchanged. Add --merge to write it in.");
  process.exit(0);
}

let candidates = [...downloaded.values()];
let generatedAt = today();
const categories = {};

if (merge) {
  const existing = await readSnapshot();
  const kept = [];
  for (const place of candidatesFromSnapshot(existing.categories, config.googleIds)) {
    place.found = place.found.filter(
      (id) =>
        // The download now speaks for these areas, and nothing outside every area is kept.
        !(googleIds.includes(id) && selectedAreas.some((area) => reaches(area, place, id))) &&
        areas.some((area) => reaches(area, place, id)),
    );
    if (place.found.length > 0) kept.push(place);
  }
  candidates = [...kept, ...candidates];
  generatedAt = existing.generatedAt;
  for (const id of OSM_CATEGORIES) categories[id] = existing.categories[id];
} else {
  for (const id of OSM_CATEGORIES) {
    categories[id] = (await fetchStops(areas, radii[id])).sort(byName);
    console.log(`${id}: ${categories[id].length} from OpenStreetMap`);
  }
}

Object.assign(categories, sortIntoCategories(candidates));
await writeSnapshot(config, Object.fromEntries(ids.map((id) => [id, categories[id]])), generatedAt);
console.log(`Wrote ${OUT}.`);
