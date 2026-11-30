// Pulls points of interest for Greater Manchester from OpenStreetMap (Overpass API)
// and writes a compact snapshot to public/data/places.json.
//
// Usage: npm run data

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BBOX = "53.34,-2.44,53.57,-2.07";

const ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const QUERIES = {
  bakery: ['nwr["shop"~"^(bakery|pastry)$"]'],
  coffee: ['nwr["amenity"="cafe"]'],
  restaurant: ['nwr["amenity"="restaurant"]'],
  pub: ['nwr["amenity"~"^(pub|bar)$"]'],
  gym: [
    'nwr["leisure"="fitness_centre"]',
    'nwr["leisure"="sports_centre"]["name"]',
  ],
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

const COARSE_DEDUPE = new Set(["transit", "park"]);

async function overpass(query) {
  let lastError;
  // The public Overpass servers are often busy, so go round the mirrors a few times.
  for (let round = 0; round < 4; round++) {
    if (round > 0) await new Promise((r) => setTimeout(r, 15_000));
    for (const endpoint of ENDPOINTS) {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "manc-match-data-script/1.0",
          },
          body: "data=" + encodeURIComponent(query),
          signal: AbortSignal.timeout(75_000),
        });
        if (!res.ok) throw new Error(`${endpoint} responded ${res.status}`);
        return await res.json();
      } catch (error) {
        lastError = error;
        console.warn(`  ${endpoint} failed: ${error.message}`);
      }
    }
  }
  throw lastError;
}

const round = (n) => Math.round(n * 1e5) / 1e5;

async function fetchCategory(id, selectors) {
  const body = selectors.map((s) => `${s}(${BBOX});`).join("");
  const data = await overpass(
    `[out:json][timeout:90];(${body});out center tags;`,
  );
  const seen = new Set();
  const places = [];

  for (const el of data.elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null) continue;
    const tags = el.tags ?? {};
    if (tags.disused === "yes" || tags.abandoned === "yes") continue;
    const name = (tags.name ?? "").trim();

    // Stops and parks are mapped as several elements spread over a wide area, so they
    // merge by name within about a kilometre. Everything else only merges when the
    // same name sits within about 100 m, which keeps separate branches of a chain.
    const cell = COARSE_DEDUPE.has(id) ? 2 : 3;
    const key = name
      ? `${name.toLowerCase()}|${lat.toFixed(cell)}|${lng.toFixed(cell)}`
      : `${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const place = [round(lng), round(lat), name];
    if (id === "restaurant") {
      const cuisine = (tags.cuisine ?? "")
        .split(";")[0]
        .trim()
        .replaceAll("_", " ");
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

const out = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../public/data/places.json",
);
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
