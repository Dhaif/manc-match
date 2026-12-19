import { describe, expect, it } from "vitest";
import { emptyWeights } from "../categories";
import { applyPlan, describePlan, pinFrom, planAsk, presetFor, readAsk, type AskDraft } from "../ask";
import { presetPin } from "../scoring";
import { newPerson } from "../url-state";

const draft = (patch: Partial<AskDraft> = {}): AskDraft => ({
  understood: true,
  reply: "Set.",
  replace: true,
  weights: {
    bakery: null,
    coffee: null,
    restaurant: null,
    pub: null,
    gym: null,
    park: null,
    transit: null,
    books: null,
    grocery: null,
    deli: null,
    culture: null,
  },
  cuisines: null,
  pins: null,
  budget: null,
  beds: null,
  ...patch,
});

const CUISINES = ["Italian", "Japanese", "Thai"];

describe("reading a sentence's answer", () => {
  it("replaces the wishlist when the sentence describes a whole area", () => {
    const current = { ...emptyWeights(), gym: 3 as const };
    const plan = planAsk(
      draft({ weights: { ...draft().weights, bakery: 3, park: 2 } }),
      current,
      CUISINES,
    );
    expect(plan.weights?.bakery).toBe(3);
    expect(plan.weights?.park).toBe(2);
    expect(plan.weights?.gym).toBe(0);
    expect(describePlan(plan, null)).toBe("Set bakeries must have, parks & green important.");
  });

  it("changes only the sliders the sentence mentions", () => {
    const current = { ...emptyWeights(), coffee: 2 as const, gym: 1 as const };
    const plan = planAsk(
      draft({ replace: false, weights: { ...draft().weights, bakery: 3 } }),
      current,
      CUISINES,
    );
    expect(plan.weights).toMatchObject({ bakery: 3, coffee: 2, gym: 1 });
  });

  it("drops a cuisine that is not on the list and a pin with no name", () => {
    const plan = planAsk(
      draft({
        cuisines: ["Japanese", "Martian", "Japanese"],
        pins: [
          { place: "mediacity", maxMinutes: 25 },
          { place: "   ", maxMinutes: 90 },
        ],
        budget: 1110,
        beds: 2,
      }),
      emptyWeights(),
      CUISINES,
    );
    expect(plan.cuisines).toEqual(["Japanese"]);
    expect(plan.pins).toEqual([{ place: "mediacity", max: 25 }]);
    expect(plan.budget).toBe(1100);
    expect(plan.beds).toBe(2);
  });

  it("treats a rent at the top of the range as no limit", () => {
    const plan = planAsk(draft({ beds: 1, budget: 1400 }), emptyWeights(), CUISINES);
    expect(plan.budget).toBeNull();
  });

  it("changes nothing when the sentence is not a wishlist", () => {
    const plan = planAsk(draft({ understood: false, reply: "That is a recipe." }), emptyWeights(), CUISINES);
    expect(plan.understood).toBe(false);
    expect(plan.weights).toBeNull();
    expect(applyPlan(newPerson(), plan, null).weights).toEqual(newPerson().weights);
  });

  it("recognises the built-in destinations by the names people use", () => {
    expect(presetFor("MediaCityUK")?.id).toBe("mediacity");
    expect(presetFor("city centre")?.id).toBe("centre");
    expect(presetFor("M1 7ED")).toBeNull();
  });

  it("refuses a pin outside Greater Manchester", () => {
    expect(pinFrom("Leeds", 53.8, -1.5, null)).toBeNull();
    expect(pinFrom("Climbing", 53.48, -2.24, 30)?.max).toBe(30);
  });

  it("rejects an empty or oversized sentence before it is sent", () => {
    expect(readAsk({ text: "hi" })).toMatch(/little more/);
    expect(readAsk({ text: "x".repeat(300) })).toMatch(/under/);
    expect(readAsk({ text: "  good bakeries  ", weights: { bakery: 3, nope: 2 } })).toEqual({
      text: "good bakeries",
      weights: { ...emptyWeights(), bakery: 3 },
      beds: 1,
    });
  });

  it("keeps the current pins when the plan leaves them alone", () => {
    const person = { ...newPerson(), pins: [presetPin("centre"), presetPin("airport", 40)] };
    const plan = planAsk(draft({ replace: false }), person.weights, CUISINES);
    expect(applyPlan(person, plan, null).pins).toHaveLength(2);
  });
});
