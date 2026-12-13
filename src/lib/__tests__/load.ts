import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { decodeGeo, type GreenFile, type RoadsFile } from "../geo";
import type { Data, PlacesData } from "../scoring";

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(process.cwd(), "public/data", name), "utf8"));

/** The snapshot the app ships with, so the tests check the numbers people see. */
export function loadData(): Data & { green: GreenFile } {
  const green = read<GreenFile>("green.json");
  return {
    places: read<PlacesData>("places.json"),
    geo: decodeGeo(green, read<RoadsFile>("roads.json")),
    green,
  };
}
