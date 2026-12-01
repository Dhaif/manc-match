// Works out how long it takes to cycle from each area to each destination and
// writes src/lib/cycle-times.json.
//
// Routes follow real streets and paths in OpenStreetMap, using the bike
// profile of the public OSRM server run by FOSSGIS. One request covers every
// area and destination, and it is free, so run it again whenever an area or a
// destination in src/lib/areas.ts moves:
//
//   npm run cycle

import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "src/lib/cycle-times.json");
const ROUTER = "https://routing.openstreetmap.de/routed-bike/table/v1/bike";

const source = readFileSync(resolve(ROOT, "src/lib/areas.ts"), "utf8");
const [areasSrc, destinationsSrc] = source.split("export const DESTINATIONS");
const points = (text, pattern) =>
  [...text.matchAll(pattern)].map((match) => ({ id: match[1], lat: Number(match[2]), lng: Number(match[3]) }));
const areas = points(areasSrc, /id:\s*"([^"]+)",\s*name:\s*"[^"]+",\s*lat:\s*([-0-9.]+),\s*lng:\s*([-0-9.]+)/g);
const destinations = points(destinationsSrc, /id:\s*"([^"]+)",\s*label:\s*"[^"]+",\s*lat:\s*([-0-9.]+),\s*lng:\s*([-0-9.]+)/g);
if (areas.length < 20 || destinations.length < 2) throw new Error("Could not read areas or destinations");

const all = [...areas, ...destinations];
const index = (list, from) => list.map((_, i) => from + i).join(";");
const url =
  `${ROUTER}/${all.map((point) => `${point.lng},${point.lat}`).join(";")}` +
  `?sources=${index(areas, 0)}&destinations=${index(destinations, areas.length)}&annotations=duration,distance`;

const response = await fetch(url, {
  headers: { "User-Agent": "manc-match-data-script/1.0" },
  signal: AbortSignal.timeout(60_000),
});
if (!response.ok) throw new Error(`The bike router responded ${response.status}`);
const table = await response.json();
if (table.code !== "Ok") throw new Error(`The bike router answered ${table.code}`);

const minutes = {};
areas.forEach((area, row) => {
  minutes[area.id] = {};
  destinations.forEach((destination, column) => {
    const seconds = table.durations[row][column];
    if (seconds == null) throw new Error(`No route from ${area.id} to ${destination.id}`);
    minutes[area.id][destination.id] = Math.max(1, Math.round(seconds / 60));
  });
});

await writeFile(
  OUT,
  `${JSON.stringify(
    {
      generatedAt: new Date().toISOString().slice(0, 10),
      source: "OSRM bike routing on OpenStreetMap data, hosted by FOSSGIS",
      minutes,
    },
    null,
    2,
  )}\n`,
);
console.log(`Wrote ${OUT}: ${areas.length} areas to ${destinations.length} destinations.`);
