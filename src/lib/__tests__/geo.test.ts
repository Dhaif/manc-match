import { describe, expect, it } from "vitest";
import { AREA_BY_ID } from "../areas";
import {
  coverage,
  decodeGeo,
  greenFeatures,
  greenNear,
  loudShare,
  roadsInEarshot,
  toLatLng,
  toXY,
  type GreenFile,
  type RoadsFile,
} from "../geo";
import { loadData } from "./load";

const ORIGIN: [number, number] = [-2.6, 53.3];
const SCALE = 1e5;

/** Turns metres from a point into the whole-number steps the data files use. */
function steps(lat: number, lng: number, metres: [number, number][]) {
  const [x, y] = toXY(lat, lng);
  return metres.flatMap(([dx, dy]) => {
    const [pLat, pLng] = toLatLng(x + dx, y + dy);
    return [Math.round((pLng - ORIGIN[0]) * SCALE), Math.round((pLat - ORIGIN[1]) * SCALE)];
  });
}

const square = (half: number): [number, number][] => [
  [-half, -half],
  [half, -half],
  [half, half],
  [-half, half],
  [-half, -half],
];

const HERE = { lat: 53.45, lng: -2.25 };
const noRoads: RoadsFile = { generatedAt: "", source: "", origin: ORIGIN, scale: SCALE, roads: [] };
const greenFile = (parks: GreenFile["parks"]): GreenFile => ({
  generatedAt: "",
  source: "",
  origin: ORIGIN,
  scale: SCALE,
  parks,
});

describe("green space", () => {
  it("measures a 200 m square as about 4 hectares", () => {
    const green = greenFile([{ n: "Square Park", k: "park", ha: 4, r: [steps(HERE.lat, HERE.lng, square(100))] }]);
    const near = greenNear(decodeGeo(green, noRoads), HERE.lat, HERE.lng, 1200);
    expect(near.ha).toBeGreaterThan(3.6);
    expect(near.ha).toBeLessThan(4.4);
    expect(near.parks.map((p) => p.name)).toEqual(["Square Park"]);
  });

  it("counts overlapping outlines once", () => {
    const ring = steps(HERE.lat, HERE.lng, square(100));
    const one = greenNear(decodeGeo(greenFile([{ k: "park", ha: 4, r: [ring] }]), noRoads), HERE.lat, HERE.lng, 1200);
    const two = greenNear(
      decodeGeo(greenFile([{ k: "park", ha: 4, r: [ring] }, { k: "reserve", ha: 4, r: [ring] }]), noRoads),
      HERE.lat,
      HERE.lng,
      1200,
    );
    expect(two.ha).toBe(one.ha);
  });

  it("leaves a hole out of the total and draws it as a hole", () => {
    const green = greenFile([
      {
        k: "park",
        ha: 64,
        h: 1,
        r: [steps(HERE.lat, HERE.lng, square(500)), steps(HERE.lat, HERE.lng, square(300))],
      },
    ]);
    // A 100 ha square with a 36 ha square cut out of the middle.
    const near = greenNear(decodeGeo(green, noRoads), HERE.lat, HERE.lng, 1200);
    expect(near.ha).toBeGreaterThan(60);
    expect(near.ha).toBeLessThan(68);
    const [polygon, ...rest] = greenFeatures(green).features[0].geometry.coordinates;
    expect(rest).toEqual([]);
    expect(polygon).toHaveLength(2);
  });

  it("only counts the part of a park that is within reach", () => {
    const green = greenFile([{ n: "Far Park", k: "park", ha: 100, r: [steps(HERE.lat, HERE.lng + 0.03, square(500))] }]);
    const near = greenNear(decodeGeo(green, noRoads), HERE.lat, HERE.lng, 1200);
    expect(near.ha).toBe(0);
    expect(near.parks).toEqual([]);
  });
});

describe("roads", () => {
  const roads: RoadsFile = {
    ...noRoads,
    roads: [
      { n: "M60", c: 0, l: steps(HERE.lat, HERE.lng, [[-2000, 200], [2000, 200]]) },
      { n: "A56", c: 2, l: steps(HERE.lat, HERE.lng, [[-2000, -100], [2000, -100]]) },
    ],
  };
  const geo = decodeGeo(greenFile([]), roads);

  it("hears a motorway 200 m away but not an A-road 100 m away", () => {
    const heard = roadsInEarshot(geo, HERE.lat, HERE.lng);
    expect(heard.map((r) => r.name)).toEqual(["M60"]);
    expect(heard[0].metres).toBeGreaterThan(190);
    expect(heard[0].metres).toBeLessThan(210);
  });

  it("works out how much of the ground is within earshot", () => {
    const loud = loudShare(geo, HERE.lat, HERE.lng, 800);
    // A 500 m band for the motorway and a 100 m band for the A-road, across a 1,600 m circle.
    expect(loud.share).toBeGreaterThan(30);
    expect(loud.share).toBeLessThan(50);
    expect(loud.roads).toEqual(["M60", "A56"]);
  });
});

describe("coverage", () => {
  it("is complete at an area centre and nothing far from any area", () => {
    const chorlton = AREA_BY_ID.chorlton;
    expect(coverage(chorlton.lat, chorlton.lng, 800)).toBe(100);
    expect(coverage(53.6, -2.5, 800)).toBe(0);
  });
});

describe("the bundled green space", () => {
  const { geo } = loadData();
  const haNear = (id: string) => greenNear(geo, AREA_BY_ID[id].lat, AREA_BY_ID[id].lng, 1200);

  it("finds Platt Fields Park from Fallowfield, all of it within reach", () => {
    const platt = haNear("fallowfield").parks.find((p) => p.name === "Platt Fields Park");
    expect(platt?.ha).toBeGreaterThan(30);
    expect(platt?.reachable).toBeGreaterThan(30);
    expect(platt?.reachable).toBeLessThanOrEqual(platt!.ha);
  });

  it("leaves out school fields and club grounds", () => {
    for (const id of Object.keys(AREA_BY_ID)) {
      for (const park of haNear(id).parks) expect(park.name).not.toMatch(/school|college|sports ground/i);
    }
  });

  it("gives the city centre far less green than the leafy suburbs", () => {
    expect(haNear("northern-quarter").ha).toBeLessThan(haNear("chorlton").ha / 3);
  });

  it("never reports more green than the circle holds", () => {
    const circle = (Math.PI * 1200 * 1200) / 10_000;
    for (const id of Object.keys(AREA_BY_ID)) expect(haNear(id).ha).toBeLessThan(circle);
  });
});
