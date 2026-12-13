import { AREAS } from "./areas";

/**
 * Green space and big roads from OpenStreetMap, written by
 * scripts/fetch-context.mjs. Coordinates are whole steps of 1/scale degrees
 * from `origin`, which keeps the files small.
 */
export type GreenFile = {
  generatedAt: string;
  source: string;
  origin: [number, number];
  scale: number;
  /** `r` holds the outer rings first; the last `h` of them are holes. */
  parks: { n?: string; k: string; ha: number; h?: number; r: number[][] }[];
};

export type RoadsFile = {
  generatedAt: string;
  source: string;
  origin: [number, number];
  scale: number;
  roads: { n?: string; c: 0 | 1 | 2; l: number[] }[];
};

type Box = [number, number, number, number];

export type Park = {
  name: string | null;
  kind: string;
  /** Size of the whole park, in hectares. */
  ha: number;
  /** Outlines in metres, each a flat list of x, y pairs. Holes are rings too. */
  rings: Float64Array[];
  box: Box;
};

export type Road = {
  name: string | null;
  /** 0 motorway, 1 trunk road, 2 other A-road. */
  cls: 0 | 1 | 2;
  line: Float64Array;
  box: Box;
};

export type Geo = { parks: Park[]; roads: Road[] };

/** How far a road of each class carries, in metres. A rough guide, not a noise survey. */
export const EARSHOT = [250, 120, 50] as const;
export const ROAD_WORDS = ["motorway", "dual carriageway", "A-road"] as const;

// Flat-earth metres around Manchester: out by well under a metre per kilometre here.
const LAT0 = 53.45;
const MX = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const MY = 110_574;
const ORIGIN = { lng: -2.6, lat: 53.3 };

export const toXY = (lat: number, lng: number): [number, number] => [
  (lng - ORIGIN.lng) * MX,
  (lat - ORIGIN.lat) * MY,
];
export const toLatLng = (x: number, y: number): [number, number] => [
  ORIGIN.lat + y / MY,
  ORIGIN.lng + x / MX,
];

function decode(steps: number[], file: { origin: [number, number]; scale: number }) {
  const out = new Float64Array(steps.length);
  for (let i = 0; i < steps.length; i += 2) {
    const lng = file.origin[0] + steps[i] / file.scale;
    const lat = file.origin[1] + steps[i + 1] / file.scale;
    out[i] = (lng - ORIGIN.lng) * MX;
    out[i + 1] = (lat - ORIGIN.lat) * MY;
  }
  return out;
}

function boxOf(lines: Float64Array[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const line of lines) {
    for (let i = 0; i < line.length; i += 2) {
      x0 = Math.min(x0, line[i]);
      x1 = Math.max(x1, line[i]);
      y0 = Math.min(y0, line[i + 1]);
      y1 = Math.max(y1, line[i + 1]);
    }
  }
  return [x0, y0, x1, y1];
}

export function decodeGeo(green: GreenFile, roads: RoadsFile): Geo {
  return {
    parks: green.parks.map((park) => {
      const rings = park.r.map((ring) => decode(ring, green));
      return { name: park.n ?? null, kind: park.k, ha: park.ha, rings, box: boxOf(rings) };
    }),
    roads: roads.roads.map((road) => {
      const line = decode(road.l, roads);
      return { name: road.n ?? null, cls: road.c, line, box: boxOf([line]) };
    }),
  };
}

const boxNear = (box: Box, x: number, y: number, reach: number) =>
  x >= box[0] - reach && x <= box[2] + reach && y >= box[1] - reach && y <= box[3] + reach;

/** Even-odd rule across every ring, so a hole inside a park is not counted as park. */
function inside(rings: Float64Array[], x: number, y: number) {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const yi = ring[i + 1];
      const yj = ring[j + 1];
      if (yi > y !== yj > y && x < ((ring[j] - ring[i]) * (y - yi)) / (yj - yi) + ring[i]) {
        hit = !hit;
      }
    }
  }
  return hit;
}

/** Calls `visit` for every point of a square grid that falls inside the circle. */
function eachGridPoint(
  x: number,
  y: number,
  radius: number,
  step: number,
  visit: (px: number, py: number) => void,
) {
  const reach = Math.floor(radius / step) * step;
  for (let dx = -reach; dx <= reach; dx += step) {
    for (let dy = -reach; dy <= reach; dy += step) {
      if (dx * dx + dy * dy <= radius * radius) visit(x + dx, y + dy);
    }
  }
}

export type NearPark = {
  name: string;
  /** Size of the whole park. */
  ha: number;
  /** How much of it is within reach. */
  reachable: number;
  /** The closest bit of it, as somewhere to walk to. */
  lat: number;
  lng: number;
};

export type GreenNear = {
  /** Hectares of green space within reach, each patch of ground counted once. */
  ha: number;
  /** Named parks within reach, most reachable ground first. */
  parks: NearPark[];
};

const GREEN_STEP = 40;

/**
 * Green space within `radius` metres, measured by laying a 40 m grid over the
 * circle and counting the points that land in a park. Overlapping outlines,
 * such as a nature reserve inside a country park, are therefore counted once.
 */
export function greenNear(geo: Geo, lat: number, lng: number, radius: number): GreenNear {
  const [x, y] = toXY(lat, lng);
  const near = geo.parks.filter((park) => boxNear(park.box, x, y, radius));
  const cell = (GREEN_STEP * GREEN_STEP) / 10_000;
  const hits = new Array<number>(near.length).fill(0);
  const closest = new Array<[number, number, number] | null>(near.length).fill(null);
  let green = 0;

  eachGridPoint(x, y, radius, GREEN_STEP, (px, py) => {
    let any = false;
    for (let i = 0; i < near.length; i++) {
      const park = near[i];
      if (!boxNear(park.box, px, py, 0) || !inside(park.rings, px, py)) continue;
      any = true;
      hits[i]++;
      const distance = (px - x) ** 2 + (py - y) ** 2;
      if (!closest[i] || distance < closest[i]![2]) closest[i] = [px, py, distance];
    }
    if (any) green++;
  });

  const byName = new Map<string, NearPark>();
  near.forEach((park, i) => {
    const spot = closest[i];
    if (!park.name || !spot) return;
    const [parkLat, parkLng] = toLatLng(spot[0], spot[1]);
    const entry = {
      name: park.name,
      ha: park.ha,
      // The grid can overshoot a small park by a cell or two.
      reachable: Math.min(park.ha, hits[i] * cell),
      lat: parkLat,
      lng: parkLng,
    };
    // A park drawn in several pieces shows up once, as its largest piece.
    const known = byName.get(park.name);
    if (!known || entry.reachable > known.reachable) byName.set(park.name, entry);
  });

  return {
    ha: green * cell,
    parks: [...byName.values()].sort((a, b) => b.reachable - a.reachable || b.ha - a.ha),
  };
}

function distanceToLine(line: Float64Array, x: number, y: number) {
  let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = line[i];
    const ay = line[i + 1];
    const dx = line[i + 2] - ax;
    const dy = line[i + 3] - ay;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length));
    const distance = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
    if (distance < best) best = distance;
  }
  return Math.sqrt(best);
}

export type NearRoad = { name: string | null; cls: 0 | 1 | 2; metres: number };

/** The big roads within earshot of a point, nearest first. One entry per road name. */
export function roadsInEarshot(geo: Geo, lat: number, lng: number): NearRoad[] {
  const [x, y] = toXY(lat, lng);
  const found = new Map<string, NearRoad>();
  for (const road of geo.roads) {
    const reach = EARSHOT[road.cls];
    if (!boxNear(road.box, x, y, reach)) continue;
    const metres = distanceToLine(road.line, x, y);
    if (metres > reach) continue;
    const key = road.name ?? `unnamed-${road.cls}`;
    const known = found.get(key);
    if (!known || metres < known.metres) found.set(key, { name: road.name, cls: road.cls, metres });
  }
  return [...found.values()].sort((a, b) => a.metres - b.metres);
}

export type Loud = {
  /** Share of the ground within `radius` that is within earshot of a big road, 0 to 100. */
  share: number;
  /** The roads behind most of it, loudest first. */
  roads: string[];
};

/** How much of the ground around a point is within earshot of a motorway or A-road. */
export function loudShare(geo: Geo, lat: number, lng: number, radius: number): Loud {
  const [x, y] = toXY(lat, lng);
  const near = geo.roads.filter((road) => boxNear(road.box, x, y, radius + EARSHOT[road.cls]));
  const blame = new Map<string, number>();
  let points = 0;
  let loud = 0;

  eachGridPoint(x, y, radius, 80, (px, py) => {
    points++;
    let culprit: string | null | undefined;
    for (const road of near) {
      const reach = EARSHOT[road.cls];
      if (!boxNear(road.box, px, py, reach)) continue;
      if (distanceToLine(road.line, px, py) <= reach) {
        culprit = road.name;
        break;
      }
    }
    if (culprit === undefined) return;
    loud++;
    if (culprit) blame.set(culprit, (blame.get(culprit) ?? 0) + 1);
  });

  return {
    share: points ? Math.round((loud / points) * 100) : 0,
    roads: [...blame.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([name]) => name),
  };
}

/**
 * Share of the ground within `radius` of a point that the places snapshot
 * covers, 0 to 100. Places are only downloaded within a walk of each area
 * centre, so a flat near the edge of an area has streets we know nothing about.
 */
export function coverage(lat: number, lng: number, radius: number): number {
  const [x, y] = toXY(lat, lng);
  const centres = AREAS.map((area) => toXY(area.lat, area.lng));
  let points = 0;
  let known = 0;
  eachGridPoint(x, y, radius, 100, (px, py) => {
    points++;
    if (centres.some(([cx, cy]) => (px - cx) ** 2 + (py - cy) ** 2 <= radius * radius)) known++;
  });
  return points ? Math.round((known / points) * 100) : 0;
}

/** Park outlines as GeoJSON, for drawing on the map. */
export function greenFeatures(green: GreenFile) {
  const ring = (steps: number[]) => {
    const points: [number, number][] = [];
    for (let i = 0; i < steps.length; i += 2) {
      points.push([green.origin[0] + steps[i] / green.scale, green.origin[1] + steps[i + 1] / green.scale]);
    }
    return points;
  };
  return {
    type: "FeatureCollection" as const,
    features: green.parks.map((park) => {
      const rings = park.r.map(ring);
      const outers = rings.slice(0, rings.length - (park.h ?? 0));
      const holes = rings.slice(outers.length);
      return {
        type: "Feature" as const,
        // With several outer rings there is no telling which one a hole belongs
        // to, so those few are drawn filled in.
        geometry: {
          type: "MultiPolygon" as const,
          coordinates: outers.length === 1 ? [[outers[0], ...holes]] : outers.map((r) => [r]),
        },
        properties: { name: park.n ?? "" },
      };
    }),
  };
}
