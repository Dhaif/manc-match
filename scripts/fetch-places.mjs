// Pulls points of interest for Greater Manchester from OpenStreetMap (Overpass API)
// and writes a compact snapshot to public/data/places.json.
//
// Usage: npm run data

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BBOX = "53.34,-2.44,53.57,-2.07";

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const QUERIES = {
  bakery: ['nwr["shop"~"^(bakery|pastry)$"]'],
  coffee: ['nwr["amenity"="cafe"]'],
  restaurant: ['nwr["amenity"="restaurant"]'],
  pub: ['nwr["amenity"~"^(pub|bar)$"]'],
  gym: ['nwr["leisure"="fitness_centre"]', 'nwr["leisure"="sports_centre"]["name"]'],
  park: ['nwr["leisure"~"^(park|nature_reserve)$"]["name"]'],
  transit: ['node["railway"="tram_stop"]', 'node["railway"="station"]'],
  books: ['nwr["shop"="books"]'],
  grocery: ['nwr["shop"="supermarket"]'],
  deli: [
    'nwr["shop"~"^(deli|greengrocer|cheese|farm|butcher|seafood)$"]',
    'nwr["amenity"="marketplace"]',
  ],
  culture: [
    'nwr["amenity"~"^(cinema|theatre|arts_centre)$"]',
    'nwr["tourism"~"^(museum|gallery)$"]',
  ],
};

async function overpass(query) {
  let lastError;
  for (const endpoint of ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "manc-match-data-script/1.0",
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`${endpoint} responded ${res.status}`);
      return await res.json();
    } catch (error) {
      lastError = error;
      console.warn(`  ${endpoint} failed: ${error.message}`);
    }
  }
  throw lastError;
}

const round = (n) => Math.round(n * 1e5) / 1e5;

async function fetchCategory(id, selectors) {
  const body = selectors.map((s) => `${s}(${BBOX});`).join("");
  const data = await overpass(`[out:json][timeout:90];(${body});out center tags;`);
  const seen = new Set();
  const places = [];

  for (const el of data.elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null) continue;
    const tags = el.tags ?? {};
    if (tags.disused === "yes" || tags.abandoned === "yes") continue;
    const name = (tags.name ?? "").trim();

    // Stops, parks and big venues are often mapped as several elements.
    const key = name
      ? `${name.toLowerCase()}|${lat.toFixed(2)}|${lng.toFixed(2)}`
      : `${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const place = [round(lng), round(lat), name];
    if (id === "restaurant") {
      const cuisine = (tags.cuisine ?? "").split(";")[0].trim().replaceAll("_", " ");
      place.push(cuisine);
    }
    places.push(place);
  }
  return places;
}

const categories = {};
for (const [id, selectors] of Object.entries(QUERIES)) {
  process.stdout.write(`${id}... `);
  categories[id] = await fetchCategory(id, selectors);
  console.log(categories[id].length);
}

const out = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/places.json");
await mkdir(dirname(out), { recursive: true });
await writeFile(
  out,
  JSON.stringify({
    generatedAt: new Date().toISOString().slice(0, 10),
    source: "OpenStreetMap contributors (ODbL)",
    categories,
  }),
);
console.log(`Wrote ${out}`);
