import { beforeAll, describe, expect, it } from "vitest";
import { AREAS } from "../areas";
import { emptyWeights } from "../categories";
import { deck, reveal, surprises, swipeSummary } from "../play";
import { NO_EXTRAS, buildScale, rankAreas, type Person, type Prefs, type Scale } from "../scoring";
import { applyOp, emptyShared, type Op, type Shared } from "../shared";
import { newPerson } from "../url-state";
import { loadData } from "./load";

let scale: Scale;
beforeAll(() => {
  scale = buildScale(loadData());
});

const person = (weights: Partial<Person["weights"]>): Person => newPerson({ ...emptyWeights(), ...weights });
const swipes = (ops: [number, string, "y" | "m" | "n"][]): Shared =>
  ops.reduce(
    (shared, [who, area, value]) => applyOp(shared, { t: "swipe", person: who, area, value } satisfies Op),
    emptyShared(),
  );

describe("the reveal", () => {
  it("measures how much of what you want you both want", () => {
    const people = [person({ coffee: 3, pub: 1, park: 2 }), person({ coffee: 3, gym: 2, park: 1 })];
    const prefs: Prefs = { people, budget: null, beds: 1 };
    const found = reveal(people, scale, prefs, NO_EXTRAS, rankAreas(scale, prefs))!;
    // Shared: coffee 3 + park 1. Wanted by either: coffee 3 + pub 1 + park 2 + gym 2.
    expect(found.agreement).toBe(50);
    expect(found.both).toEqual(["coffee", "park"]);
    expect(found.only).toEqual([["pub"], ["gym"]]);
    expect(found.joint).toHaveLength(3);
    expect(found.favourites[0]?.rank).toBe(1);
  });

  it("gives identical wishlists full marks and needs two people", () => {
    const one = person({ coffee: 2 });
    const prefs: Prefs = { people: [one, one], budget: null, beds: 1 };
    expect(reveal([one, one], scale, prefs, NO_EXTRAS, rankAreas(scale, prefs))!.agreement).toBe(100);
    expect(reveal([one], scale, prefs, NO_EXTRAS, [])).toBeNull();
  });
});

describe("swiping", () => {
  it("deals each person every area once, in an order of their own", () => {
    const mine = deck(emptyShared(), 0).map((a) => a.id);
    const theirs = deck(emptyShared(), 1).map((a) => a.id);
    expect(mine).toHaveLength(AREAS.length);
    expect(new Set(mine).size).toBe(AREAS.length);
    expect(mine).not.toEqual(theirs);
    expect(mine).not.toEqual(AREAS.map((a) => a.id));
    expect(deck(emptyShared(), 0).map((a) => a.id)).toEqual(mine);
  });

  it("takes an area out of the deck once it is swiped", () => {
    const shared = swipes([[0, "chorlton", "y"]]);
    expect(deck(shared, 0).map((a) => a.id)).not.toContain("chorlton");
    expect(deck(shared, 1).map((a) => a.id)).toContain("chorlton");
  });

  it("sorts the areas you have both swiped", () => {
    const summary = swipeSummary(
      swipes([
        [0, "chorlton", "y"],
        [1, "chorlton", "y"],
        [0, "sale", "y"],
        [1, "sale", "m"],
        [0, "hale", "m"],
        [1, "hale", "m"],
        [0, "hulme", "n"],
        [1, "hulme", "y"],
        [0, "monton", "n"],
        [1, "monton", "n"],
        [0, "worsley", "y"],
      ]),
    );
    expect(summary.bothYes.map((a) => a.id)).toEqual(["chorlton"]);
    expect(summary.worthALook.map((a) => a.id).sort()).toEqual(["hale", "sale"]);
    expect(summary.split.map((a) => a.id)).toEqual(["hulme"]);
  });

  it("points out where gut and sliders disagree", () => {
    const solo = rankAreas(scale, { people: [person({ coffee: 3 })], budget: null, beds: 1 });
    const top = solo[0].area.id;
    const bottom = solo[solo.length - 1].area.id;
    const found = surprises(swipes([[0, top, "n"], [0, bottom, "y"], [0, solo[1].area.id, "y"]]), 0, solo);
    expect(found).toEqual([
      { area: solo[0].area, rank: 1, kind: "head", excluded: null },
      { area: solo[solo.length - 1].area, rank: solo.length, kind: "heart", excluded: solo[solo.length - 1].excluded },
    ]);
  });
});
