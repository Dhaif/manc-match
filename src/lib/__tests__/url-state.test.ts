import { describe, expect, it } from "vitest";
import { DEFAULT_WEIGHTS, emptyWeights } from "../categories";
import { presetPin, type Person } from "../scoring";
import {
  blindInvite,
  budgetForBeds,
  defaultState,
  newPerson,
  parseState,
  serializeState,
  type AppState,
} from "../url-state";

const roundTrip = (state: AppState) => parseState(serializeState(state));

describe("links", () => {
  it("opens with the default wishlist and a ride to the city centre", () => {
    const state = parseState("");
    expect(state.people).toHaveLength(1);
    expect(state.people[0].weights).toEqual(DEFAULT_WEIGHTS);
    expect(state.people[0].pins).toEqual([presetPin("centre")]);
    expect(state.beds).toBe(1);
    expect(state.room).toBeNull();
  });

  it("still opens links from before there were pins", () => {
    const state = parseState("w=coffee.2-pub.3&to=mediacity&mins=25&n=Dhaif&w2=park.2&to2=airport&n2=Hazel&rent=1100&fav=chorlton,sale&area=sale&ed=2");
    expect(state.people[0].pins).toEqual([presetPin("mediacity", 25)]);
    expect(state.people[1].pins).toEqual([presetPin("airport")]);
    expect(state.people[1].name).toBe("Hazel");
    expect(state.people[0].weights.pub).toBe(3);
    expect(state.budget).toBe(1100);
    expect(state.shortlist).toEqual(["chorlton", "sale"]);
    expect(state.selected).toBe("sale");
    expect(state.editing).toBe(1);
  });

  it("keeps everything through a round trip", () => {
    const state = defaultState();
    state.people[0] = {
      name: "Dhaif",
      weights: { ...emptyWeights(), coffee: 3, park: 1 },
      pins: [presetPin("oxford-road", 20), { label: "Climbing wall", lat: 53.48612, lng: -2.24051, max: null }],
      cuisines: ["Italian", "Middle Eastern"],
    };
    state.people.push({ ...newPerson({ ...emptyWeights(), pub: 2 }), name: "Hazel", pins: [] });
    state.beds = 2;
    state.budget = 1500;
    state.room = "abcdefghij0123456789abcdef";
    state.shortlist = ["chorlton"];
    state.flat = "M219AQ";
    state.editing = 1;
    expect(roundTrip(state)).toEqual(state);
  });

  it("keeps a short link short", () => {
    expect(serializeState(parseState(""))).not.toMatch(/p=|c=|beds|room/);
  });

  it("drops pins outside Greater Manchester and extra pins beyond four", () => {
    const pins = ["London~51.5~-0.12~", "A~53.4~-2.2~", "B~53.41~-2.2~", "C~53.42~-2.2~", "D~53.43~-2.2~", "E~53.44~-2.2~"];
    const state = parseState(`w=coffee.2&p=${encodeURIComponent(pins.join("|"))}`);
    expect(state.people[0].pins.map((p) => p.label)).toEqual(["A", "B", "C", "D"]);
  });

  it("takes the separators out of a pin's label", () => {
    const state = defaultState();
    state.people[0].pins = [{ label: "Mum | Dad ~ home", lat: 53.4, lng: -2.2, max: 30 }];
    expect(roundTrip(state).people[0].pins).toEqual([{ label: "Mum Dad home", lat: 53.4, lng: -2.2, max: 30 }]);
  });

  it("ignores a room id that is not one of ours", () => {
    expect(parseState("room=../../etc").room).toBeNull();
    expect(parseState("room=short").room).toBeNull();
  });

  it("reads a flat's postcode however it was typed, and nothing else", () => {
    expect(parseState("flat=m21%209aq").flat).toBe("M219AQ");
    expect(parseState("flat=hello").flat).toBeNull();
  });

  it("clamps a rent limit to the slider for the size of flat", () => {
    expect(parseState("rent=5000").budget).toBe(1400);
    expect(parseState("rent=5000&beds=2").budget).toBe(1800);
  });
});

describe("blind round", () => {
  const dhaif: Person = {
    name: "Dhaif",
    weights: { ...emptyWeights(), coffee: 3, books: 2 },
    pins: [presetPin("mediacity", 30)],
    cuisines: ["Japanese"],
  };

  it("seals the first wishlist where the second person cannot read it", () => {
    const link = blindInvite(dhaif, "https://example.test/");
    expect(link).not.toMatch(/coffee|Dhaif|mediacity|Japanese/);
    const state = parseState(new URL(link).search);
    expect(state.sealed).toEqual(dhaif);
    expect(state.people).toHaveLength(1);
    expect(state.people[0].weights).toEqual(emptyWeights());
  });

  it("keeps the seal while the second person fills theirs in", () => {
    const state = parseState(new URL(blindInvite(dhaif, "https://example.test/")).search);
    state.people[0].weights.pub = 2;
    state.people[0].name = "Hazel";
    const again = roundTrip(state);
    expect(again.sealed).toEqual(dhaif);
    expect(again.people[0].weights.pub).toBe(2);
  });

  it("ignores a seal that has been mangled", () => {
    expect(parseState("w=coffee.2&blind=%%%").sealed).toBeNull();
    expect(parseState("w=coffee.2&blind=bm90aGluZw").sealed).toBeNull();
  });

  it("only opens on the reveal when there are two wishlists", () => {
    expect(parseState("w=coffee.2&reveal=1").reveal).toBe(false);
    expect(parseState("w=coffee.2&w2=pub.2&reveal=1").reveal).toBe(true);
  });
});

describe("one-bed or two-bed", () => {
  it("moves a rent limit with the size of flat", () => {
    expect(budgetForBeds(1000, 1, 2)).toBe(1250);
    expect(budgetForBeds(1250, 2, 1)).toBe(1000);
    expect(budgetForBeds(null, 1, 2)).toBeNull();
    // Past the top of the slider means "any".
    expect(budgetForBeds(1400, 1, 2)).toBe(1750);
    expect(budgetForBeds(1750, 2, 1)).toBeNull();
  });
});
