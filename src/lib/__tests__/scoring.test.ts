import { beforeAll, describe, expect, it } from "vitest";
import { AREAS, AREA_BY_ID, estimatedRent, listingsUrl } from "../areas";
import { CATEGORY_IDS, DEFAULT_WEIGHTS, emptyWeights } from "../categories";
import { planDay } from "../day";
import { checkFlat } from "../flat";
import {
  buildScale,
  cuisineChoices,
  cycleMinutes,
  jointMatch,
  matchFor,
  pinKey,
  presetPin,
  rankAreas,
  rentKey,
  strengths,
  type Data,
  type Person,
  type Pin,
  type Prefs,
  type Scale,
} from "../scoring";
import { newPerson } from "../url-state";
import { explain } from "../why";
import { loadData } from "./load";

let data: Data;
let scale: Scale;

beforeAll(() => {
  data = loadData();
  scale = buildScale(data);
});

const person = (weights: Partial<Person["weights"]>, extra: Partial<Person> = {}): Person => ({
  ...newPerson({ ...emptyWeights(), ...weights }),
  ...extra,
});
const prefs = (people: Person[], extra: Partial<Prefs> = {}): Prefs => ({
  people,
  budget: null,
  beds: 1,
  ...extra,
});
const byId = (results: ReturnType<typeof rankAreas>, id: string) =>
  results.find((r) => r.area.id === id)!;

describe("the scale", () => {
  it("measures green space in hectares and everything else as a count", () => {
    const chorlton = scale.areas.chorlton;
    expect(chorlton.counts.park).toBeGreaterThan(40);
    expect(chorlton.counts.coffee).toBeGreaterThan(3);
    expect(chorlton.parks[0].name).toBe("Longford Park");
  });

  it("gives the best-served area full marks in each category", () => {
    for (const id of CATEGORY_IDS) {
      const top = Math.max(...AREAS.map((a) => strengths(scale.areas[a.id], scale)[id]));
      expect(top).toBe(1);
    }
  });
});

describe("matching", () => {
  it("is a weighted average of strengths", () => {
    const strength = Object.fromEntries(CATEGORY_IDS.map((id) => [id, 0])) as Record<string, number>;
    strength.coffee = 1;
    strength.pub = 0.5;
    // "Nice to have" weighs 1 and "Important" weighs 2.
    expect(matchFor(strength as never, { ...emptyWeights(), coffee: 1, pub: 2 })).toBe(67);
    expect(matchFor(strength as never, emptyWeights())).toBe(0);
  });

  it("leans the joint score towards whoever is less happy", () => {
    expect(jointMatch([80, 40])).toBe(50);
    expect(jointMatch([70])).toBe(70);
  });

  it("ranks every area once, best first", () => {
    const results = rankAreas(scale, prefs([person({ ...DEFAULT_WEIGHTS })]));
    expect(results).toHaveLength(AREAS.length);
    expect(results.map((r) => r.rank)).toEqual(AREAS.map((_, i) => i + 1));
    for (let i = 1; i < results.length; i++) {
      expect(results[i - 1].match).toBeGreaterThanOrEqual(results[i].match);
    }
  });
});

describe("favourite cuisines", () => {
  it("offers the cuisines the snapshot has a few of", () => {
    const names = cuisineChoices(data.places).map((c) => c.name);
    expect(names).toContain("Italian");
    expect(names).toContain("Indian");
  });

  it("moves an area with more of a favourite up, and leaves others' scores alone", () => {
    const plain = person({ restaurant: 2 });
    const indian = person({ restaurant: 2 }, { cuisines: ["Indian"] });
    const before = rankAreas(scale, prefs([plain]));
    const after = rankAreas(scale, prefs([indian]));
    // Rusholme is the Curry Mile.
    expect(byId(after, "rusholme").match).toBeGreaterThan(byId(before, "rusholme").match);
    expect(Math.max(...after.map((r) => r.match))).toBe(100);
    const pair = rankAreas(scale, prefs([plain, indian]));
    expect(byId(pair, "rusholme").matches[0]).toBe(byId(before, "rusholme").match);
  });
});

describe("pins", () => {
  const office: Pin = { label: "Office", lat: 53.4794, lng: -2.2453, max: 20 };

  it("uses the routed table for common destinations", () => {
    const mins = cycleMinutes(AREA_BY_ID.chorlton, presetPin("centre"), {});
    expect(mins).toBeGreaterThan(15);
    expect(mins).toBeLessThan(35);
  });

  it("estimates a pin of your own until a route arrives, then uses the route", () => {
    const estimate = cycleMinutes(AREA_BY_ID.chorlton, office, {});
    expect(estimate).toBeGreaterThan(15);
    const routed = cycleMinutes(AREA_BY_ID.chorlton, office, { [pinKey(office)]: { chorlton: 99 } });
    expect(routed).toBe(99);
  });

  it("rules an area out when any pin is too far, and says whose", () => {
    const a = person({ coffee: 2 }, { name: "Dhaif", pins: [presetPin("centre"), office] });
    const b = person({ pub: 2 }, { name: "Hazel", pins: [presetPin("airport", 25)] });
    const results = rankAreas(scale, prefs([a, b]));
    const hale = byId(results, "hale");
    expect(hale.trips[0]).toHaveLength(2);
    expect(hale.blockers.some((x) => x.kind === "trip" && x.person === 0)).toBe(true);
    expect(hale.excluded).toBe("Too far to cycle for Dhaif");
    const quarter = byId(results, "northern-quarter");
    expect(quarter.excluded).toBe("Too far to cycle for Hazel");
  });
});

describe("rent", () => {
  it("estimates a two-bed from the one-bed and the council's ratio", () => {
    const chorlton = AREA_BY_ID.chorlton;
    const two = estimatedRent(chorlton, 2);
    expect(two % 25).toBe(0);
    expect(two / chorlton.rent).toBeGreaterThan(1.18);
    expect(two / chorlton.rent).toBeLessThan(1.28);
  });

  it("prefers a figure you typed in over the estimate", () => {
    const one = person({ coffee: 2 });
    const rents = { [rentKey("chorlton", 1)]: 1500 };
    const results = rankAreas(scale, prefs([one], { budget: 1200 }), { times: {}, rents });
    const chorlton = byId(results, "chorlton");
    expect(chorlton.rent).toBe(1500);
    expect(chorlton.rentIsYours).toBe(true);
    expect(chorlton.blockers).toEqual([{ kind: "rent", over: 300 }]);
    // The figure was for a one-bed, so the two-bed estimate is untouched.
    const two = rankAreas(scale, prefs([one], { beds: 2 }), { times: {}, rents });
    expect(byId(two, "chorlton").rentIsYours).toBe(false);
  });

  it("links to listings with the size and limit filled in", () => {
    const url = new URL(listingsUrl(AREA_BY_ID.chorlton, 2, 1400));
    expect(url.hostname).toBe("www.rightmove.co.uk");
    expect(url.searchParams.get("locationIdentifier")).toBe("REGION^6323");
    expect(url.searchParams.get("minBedrooms")).toBe("2");
    expect(url.searchParams.get("maxPrice")).toBe("1400");
    expect(new URL(listingsUrl(AREA_BY_ID.chorlton, 1, null)).searchParams.has("maxPrice")).toBe(false);
  });
});

describe("why not here", () => {
  it("lists every deal-breaker with what would have to give", () => {
    const one = person({ coffee: 2 }, { pins: [presetPin("centre", 15)] });
    const wishes = prefs([one], { budget: 900 });
    const hale = byId(rankAreas(scale, wishes), "hale");
    const why = explain(hale, scale, wishes, { times: {}, rents: {} })!;
    expect(why.blockers).toHaveLength(2);
    expect(why.blockers[0]).toMatch(/^Rent is about £[\d,]+, £[\d,]+ over your limit\./);
    expect(why.blockers[0]).toMatch(/still be ruled out: too far to cycle/);
    expect(why.blockers[1]).toMatch(/City centre is about \d+ min away by bike and your limit is 15\./);
  });

  it("says where the area would rank once its only deal-breaker is lifted", () => {
    const one = person({ coffee: 2 });
    const wishes = prefs([one], { budget: 1000 });
    const results = rankAreas(scale, wishes);
    const blocked = results.find((r) => r.blockers.length === 1 && r.blockers[0].kind === "rent")!;
    const why = explain(blocked, scale, wishes, { times: {}, rents: {} })!;
    expect(why.blockers[0]).toMatch(/With a limit of £[\d,]+ it would rank #\d+\.$/);
  });

  it("names what drags the score down and the slider that would help", () => {
    const wishes = prefs([person({ ...DEFAULT_WEIGHTS })]);
    const results = rankAreas(scale, wishes);
    const middling = results[10];
    const why = explain(middling, scale, wishes, { times: {}, rents: {} })!;
    expect(why.blockers).toEqual([]);
    expect(why.drags[0]).toMatch(/hold it back most: .+ here, against .+ in the best-served area\./);
    if (why.nudge) expect(why.nudge).toMatch(/would move from #11 to #\d+\.$/);
    // The top area has nothing to explain away.
    expect(explain(results[0], scale, wishes, { times: {}, rents: {} })?.nudge ?? null).toBeNull();
  });

  it("has nothing to say before anyone has a wishlist", () => {
    const wishes = prefs([person({})]);
    expect(explain(rankAreas(scale, wishes)[0], scale, wishes, { times: {}, rents: {} })).toBeNull();
  });
});

describe("a Saturday here", () => {
  it("plans stops in time order with a walking link through all of them", () => {
    const chorlton = AREA_BY_ID.chorlton;
    const plan = planDay(chorlton, scale.areas.chorlton, data, [person({})])!;
    expect(plan.stops.map((s) => s.what)).toEqual(["Coffee", "Walk", "Lunch", "Browse", "Drink"]);
    expect(new Set(plan.stops.map((s) => s.name)).size).toBe(plan.stops.length);
    const url = new URL(plan.mapsUrl);
    expect(url.searchParams.get("travelmode")).toBe("walking");
    expect(url.searchParams.get("waypoints")!.split("|")).toHaveLength(3);
    expect(plan.km).toBeGreaterThan(0.5);
    expect(plan.km).toBeLessThan(12);
  });

  it("books lunch at a favourite cuisine when there is one nearby", () => {
    const chorlton = AREA_BY_ID.chorlton;
    const cuisine = Object.keys(scale.areas.chorlton.byCuisine)[0];
    const plan = planDay(chorlton, scale.areas.chorlton, data, [person({}, { cuisines: [cuisine] })])!;
    expect(plan.stops.find((s) => s.what === "Lunch")!.detail).toContain(cuisine);
  });

  it("changes when shuffled", () => {
    const chorlton = AREA_BY_ID.chorlton;
    const names = (shuffle: number) =>
      planDay(chorlton, scale.areas.chorlton, data, [person({})], shuffle)!.stops.map((s) => s.name).join();
    expect(names(1)).not.toBe(names(0));
  });
});

describe("flat checker", () => {
  it("scores a flat at an area centre the same as the area", () => {
    const wishes = prefs([person({ ...DEFAULT_WEIGHTS })]);
    const results = rankAreas(scale, wishes);
    const chorlton = AREA_BY_ID.chorlton;
    const report = checkFlat(
      { postcode: "M21 9AQ", lat: chorlton.lat, lng: chorlton.lng, lsoa: null },
      data,
      scale,
      wishes.people,
      results,
    );
    expect(report.match).toBe(byId(results, "chorlton").match);
    expect(report.nearest.area.id).toBe("chorlton");
    expect(report.coverage).toBe(100);
    expect(report.calmerThan).toBeNull();
    expect(report.stop?.walkMins).toBeGreaterThan(0);
    expect(report.trips[0][0].mins).toBeGreaterThan(10);
  });

  it("warns when the flat is away from the streets the snapshot covers", () => {
    const wishes = prefs([person({ ...DEFAULT_WEIGHTS })]);
    const report = checkFlat(
      { postcode: "BL9 0AA", lat: 53.5933, lng: -2.2966, lsoa: "E01004942" },
      data,
      scale,
      wishes.people,
      rankAreas(scale, wishes),
      { centre: 48 },
    );
    expect(report.coverage).toBeLessThan(20);
    expect(report.calmerThan).toBe(11);
    expect(report.trips[0][0].mins).toBe(48);
  });
});
