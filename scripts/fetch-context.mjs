// Builds the free background data for Manc Match. None of it calls Google.
//
//   public/data/green.json   parks, nature reserves, recreation grounds and
//                            named woods from OpenStreetMap, as outlines
//   public/data/roads.json   motorways and A-roads from OpenStreetMap
//   src/lib/safety.json      the crime domain of the English Indices of
//                            Deprivation 2025, per neighbourhood and per area
//
//   npm run context
//
// Downloads are kept in scripts/.cache for a day, so a second run is quick.
// Add --fresh to download everything again.

import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = resolve(ROOT, "scripts/.cache");
const GREEN_OUT = resolve(ROOT, "public/data/green.json");
const ROADS_OUT = resolve(ROOT, "public/data/roads.json");
const SAFETY_OUT = resolve(ROOT, "src/lib/safety.json");

const OVERPASS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const IOD_URL =
  "https://assets.publishing.service.gov.uk/media/691ded56d140bbbaa59a2a7d/File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv";
const POSTCODES = "https://api.postcodes.io/postcodes";

/** Shared with src/lib/geo.ts: coordinates are stored as whole steps of 1e-5 degrees from here. */
const ORIGIN = { lng: -2.6, lat: 53.3 };
const SCALE = 1e5;

const WALK = 800;
const PARK_WALK = 1200;
/** A flat can sit anywhere inside an area, so outlines are kept this far beyond the centre. */
const GREEN_REACH = WALK + PARK_WALK + 100;
const ROAD_REACH = WALK + 500;
const MIN_GREEN_HA = 0.1;
const fresh = process.argv.includes("--fresh");

const source = readFileSync(resolve(ROOT, "src/lib/areas.ts"), "utf8");
const areas = [
  ...source
    .split("export const DESTINATIONS")[0]
    .matchAll(/id:\s*"([^"]+)",\s*name:\s*"[^"]+",\s*lat:\s*([-0-9.]+),\s*lng:\s*([-0-9.]+)/g),
].map((m) => ({ id: m[1], lat: Number(m[2]), lng: Number(m[3]) }));
if (areas.length < 20) throw new Error("Could not read the areas from src/lib/areas.ts");

// Flat-earth metres around Manchester. Good to well under a metre per kilometre here.
const LAT0 = 53.45;
const MX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const MY = 110_574;
const toXY = ({ lon, lat }) => [(lon - ORIGIN.lng) * MX, (lat - ORIGIN.lat) * MY];
const areaXY = areas.map((a) => ({ id: a.id, xy: toXY({ lon: a.lng, lat: a.lat }) }));
const encode = ([x, y]) => [Math.round((x / MX) * SCALE), Math.round((y / MY) * SCALE)];

const bbox = () => {
  const pad = 0.03;
  const lats = areas.map((a) => a.lat);
  const lngs = areas.map((a) => a.lng);
  return [Math.min(...lats) - pad, Math.min(...lngs) - pad * 1.7, Math.max(...lats) + pad, Math.max(...lngs) + pad * 1.7]
    .map((n) => n.toFixed(4))
    .join(",");
};

async function cached(name, load) {
  const file = resolve(CACHE, name);
  const day = 24 * 60 * 60 * 1000;
  if (!fresh && existsSync(file) && Date.now() - statSync(file).mtimeMs < day) {
    return readFileSync(file, "utf8");
  }
  const text = await load();
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, text);
  return text;
}

async function overpass(query) {
  let lastError;
  for (let round = 0; round < 3; round++) {
    for (const endpoint of OVERPASS) {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "manc-match-data-script/1.0",
          },
          body: "data=" + encodeURIComponent(query),
          signal: AbortSignal.timeout(180_000),
        });
        if (!response.ok) throw new Error(`responded ${response.status}`);
        const text = await response.text();
        if (!text.includes('"elements"')) throw new Error("sent no data");
        return text;
      } catch (error) {
        lastError = error;
        console.warn(`  ${endpoint} failed: ${error.message}`);
      }
    }
    await new Promise((done) => setTimeout(done, 15_000));
  }
  throw lastError;
}

// ---------- geometry ----------

const ringArea = (ring) => {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(sum) / 2;
};

/** Douglas-Peucker: drops points that sit within `tolerance` metres of the line they are on. */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    const [ax, ay] = points[first];
    const [bx, by] = points[last];
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy);
    let worst = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      // A closed ring starts and ends on one point, so there is no line to measure from yet.
      const distance = length
        ? Math.abs(dy * (points[i][0] - ax) - dx * (points[i][1] - ay)) / length
        : Math.hypot(points[i][0] - ax, points[i][1] - ay);
      if (distance > worst) {
        worst = distance;
        index = i;
      }
    }
    if (worst > tolerance && index > 0) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Joins the ways of a multipolygon end to end into closed rings. */
function stitch(ways) {
  const rings = [];
  const open = ways.map((way) => [...way]);
  const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
  while (open.length) {
    let ring = open.pop();
    let grew = true;
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const way = open[i];
        const end = ring[ring.length - 1];
        if (same(way[0], end)) ring = ring.concat(way.slice(1));
        else if (same(way[way.length - 1], end)) ring = ring.concat([...way].reverse().slice(1));
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
}

const nearAnyArea = (points, reach) =>
  areaXY.some(({ xy }) => points.some(([x, y]) => Math.hypot(x - xy[0], y - xy[1]) <= reach));

/** A ring can pass an area without any corner being close, so test its box as well. */
const boxNearAnyArea = (points, reach) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return areaXY.some(({ xy }) => {
    const dx = Math.max(x0 - xy[0], 0, xy[0] - x1);
    const dy = Math.max(y0 - xy[1], 0, xy[1] - y1);
    return Math.hypot(dx, dy) <= reach;
  });
};

// ---------- green space ----------

const GREEN_KIND = (tags) => {
  if (tags.leisure === "park") return "park";
  if (tags.leisure === "nature_reserve") return "reserve";
  if (tags.leisure === "common" || tags.landuse === "village_green") return "green";
  if (tags.leisure === "recreation_ground" || tags.landuse === "recreation_ground") return "rec";
  if (tags.natural === "wood" || tags.landuse === "forest") return "wood";
  return null;
};

const NOT_PUBLIC =
  /\b(school|college|academy|university|sports? grounds?|(cricket|football|rugby|golf|tennis|bowling|sports) club)\b/i;

async function buildGreen() {
  const box = bbox();
  const text = await cached("osm-green.json", () =>
    overpass(`[out:json][timeout:150];
(
  way["leisure"~"^(park|nature_reserve|common|recreation_ground)$"](${box});
  relation["leisure"~"^(park|nature_reserve|common|recreation_ground)$"](${box});
  way["landuse"~"^(recreation_ground|village_green|forest)$"](${box});
  relation["landuse"~"^(recreation_ground|village_green|forest)$"](${box});
  way["natural"="wood"](${box});
  relation["natural"="wood"](${box});
);
out geom;`),
  );
  const elements = JSON.parse(text).elements;
  const parks = [];
  for (const element of elements) {
    const tags = element.tags ?? {};
    const kind = GREEN_KIND(tags);
    if (!kind) continue;
    if (tags.access === "private" || tags.access === "no") continue;
    // A wood with no name is as likely a railway embankment as somewhere to walk.
    if (kind === "wood" && !tags.name) continue;
    // School fields and club grounds are green on the map but not somewhere to walk.
    if (NOT_PUBLIC.test(tags.name ?? "")) continue;

    // Outer rings first, then the holes cut out of them.
    let rings;
    let holes = 0;
    if (element.type === "way") {
      rings = element.geometry ? [element.geometry] : [];
    } else {
      const members = (element.members ?? []).filter((m) => m.type === "way" && m.geometry);
      const outer = stitch(members.filter((m) => m.role !== "inner").map((m) => m.geometry));
      const inner = stitch(members.filter((m) => m.role === "inner").map((m) => m.geometry));
      rings = [...outer, ...inner];
      holes = inner.length;
    }
    const metres = rings.map((ring) => ring.map(toXY));
    if (!metres.length || holes === metres.length) continue;
    const outer = metres.flat();
    if (!boxNearAnyArea(outer, GREEN_REACH)) continue;

    // Holes are few and small next to the whole, so the largest ring stands in for the size.
    const ha = Math.max(...metres.map(ringArea)) / 10_000;
    if (ha < MIN_GREEN_HA) continue;
    parks.push({
      ...(tags.name ? { n: tags.name } : {}),
      k: kind,
      ha: Number(ha.toFixed(1)),
      ...(holes ? { h: holes } : {}),
      r: metres.map((ring) => simplify(ring, ha > 20 ? 10 : 5).flatMap(encode)),
    });
  }
  parks.sort((a, b) => b.ha - a.ha);
  await write(GREEN_OUT, {
    generatedAt: new Date().toISOString().slice(0, 10),
    source: "OpenStreetMap contributors (ODbL)",
    origin: [ORIGIN.lng, ORIGIN.lat],
    scale: SCALE,
    parks,
  });
  const named = parks.filter((p) => p.n).slice(0, 6).map((p) => `${p.n} ${p.ha} ha`);
  console.log(`Green: ${parks.length} outlines. Largest: ${named.join(", ")}`);
}

// ---------- roads ----------

const ROAD_CLASS = { motorway: 0, motorway_link: 0, trunk: 1, trunk_link: 1, primary: 2 };

async function buildRoads() {
  const text = await cached("osm-roads.json", () =>
    overpass(`[out:json][timeout:150];
way["highway"~"^(motorway|trunk|primary|motorway_link|trunk_link)$"](${bbox()});
out geom;`),
  );
  const roads = [];
  for (const way of JSON.parse(text).elements) {
    const tags = way.tags ?? {};
    const cls = ROAD_CLASS[tags.highway];
    if (cls === undefined || !way.geometry) continue;
    if (tags.tunnel === "yes") continue;
    const line = way.geometry.map(toXY);
    if (!nearAnyArea(line, ROAD_REACH)) continue;
    const name = (tags.ref ?? "").split(";")[0].trim() || tags.name;
    roads.push({ ...(name ? { n: name } : {}), c: cls, l: simplify(line, 4).flatMap(encode) });
  }
  await write(ROADS_OUT, {
    generatedAt: new Date().toISOString().slice(0, 10),
    source: "OpenStreetMap contributors (ODbL)",
    origin: [ORIGIN.lng, ORIGIN.lat],
    scale: SCALE,
    roads,
  });
  console.log(`Roads: ${roads.length} stretches of motorway and A-road.`);
}

// ---------- safety ----------

function parseCsvLine(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else cell += char;
  }
  cells.push(cell);
  return cells;
}

async function buildSafety() {
  const csv = await cached("iod2025-file7.csv", async () => {
    const response = await fetch(IOD_URL, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`gov.uk responded ${response.status}`);
    return response.text();
  });
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const header = parseCsvLine(lines[0]);
  const rankColumn = header.findIndex((h) => h.startsWith("Crime Rank"));
  if (rankColumn < 0) throw new Error("The deprivation file has no crime rank column");
  const total = lines.length - 1;
  /** Share of neighbourhoods in England with more crime than this one, 0 to 100. */
  const calmer = new Map();
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    calmer.set(cells[0], Math.round(((Number(cells[rankColumn]) - 1) / (total - 1)) * 100));
  }

  // Which neighbourhoods make up each area: sample the postcodes within a 10-minute walk.
  const step = 250;
  const queries = [];
  for (const area of areas) {
    const reach = Math.floor(WALK / step) * step;
    for (let dx = -reach; dx <= reach; dx += step) {
      for (let dy = -reach; dy <= reach; dy += step) {
        if (Math.hypot(dx, dy) > WALK) continue;
        queries.push({
          area: area.id,
          centre: dx === 0 && dy === 0,
          longitude: Number((area.lng + dx / MX).toFixed(6)),
          latitude: Number((area.lat + dy / MY).toFixed(6)),
          radius: 180,
          limit: 100,
        });
      }
    }
  }
  const answers = JSON.parse(
    await cached("postcodes-near-areas.json", async () => {
      const all = [];
      for (let i = 0; i < queries.length; i += 100) {
        const response = await fetch(POSTCODES, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            geolocations: queries.slice(i, i + 100).map(({ longitude, latitude, radius, limit }) => ({
              longitude,
              latitude,
              radius,
              limit,
            })),
          }),
          signal: AbortSignal.timeout(60_000),
        });
        if (!response.ok) throw new Error(`postcodes.io responded ${response.status}`);
        const body = await response.json();
        all.push(...body.result.map((r) => (r.result ?? []).map((p) => [p.postcode, p.codes.lsoa21 ?? p.codes.lsoa, p.admin_district])));
      }
      return JSON.stringify(all);
    }),
  );
  if (answers.length !== queries.length) throw new Error("Postcode cache does not match the areas. Run with --fresh.");

  const result = {};
  const lsoa = {};
  for (const area of areas) {
    const postcodes = new Map();
    const councils = new Map();
    queries.forEach((query, i) => {
      if (query.area !== area.id) return;
      for (const [postcode, code, council] of answers[i]) {
        postcodes.set(postcode, code);
        if (query.centre) councils.set(council, (councils.get(council) ?? 0) + 1);
      }
    });
    const scores = [...postcodes.values()].map((code) => calmer.get(code)).filter((n) => n !== undefined);
    for (const code of postcodes.values()) if (calmer.has(code)) lsoa[code] = calmer.get(code);
    if (!scores.length) throw new Error(`No postcodes found near ${area.id}`);
    result[area.id] = {
      calmerThan: Math.round(scores.reduce((sum, n) => sum + n, 0) / scores.length),
      council: [...councils.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    };
  }
  await write(SAFETY_OUT, {
    generatedAt: new Date().toISOString().slice(0, 10),
    source:
      "English Indices of Deprivation 2025, crime domain (MHCLG, Open Government Licence v3.0); postcodes from postcodes.io",
    areas: result,
    lsoa: Object.fromEntries(Object.entries(lsoa).sort(([a], [b]) => a.localeCompare(b))),
  });
  const ranked = Object.entries(result).sort((a, b) => b[1].calmerThan - a[1].calmerThan);
  console.log(`Safety: ${Object.keys(lsoa).length} neighbourhoods across ${areas.length} areas.`);
  console.log(`  Least crime: ${ranked.slice(0, 4).map(([id, v]) => `${id} ${v.calmerThan}`).join(", ")}`);
  console.log(`  Most crime:  ${ranked.slice(-4).map(([id, v]) => `${id} ${v.calmerThan}`).join(", ")}`);
  console.log(`  Councils: ${[...new Set(Object.values(result).map((v) => v.council))].join(", ")}`);
}

async function write(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const text = JSON.stringify(data);
  await writeFile(file, text + "\n");
  console.log(`  wrote ${file.replace(ROOT + "/", "")} (${Math.round(text.length / 1024)} KB)`);
}

await buildGreen();
await buildRoads();
await buildSafety();
