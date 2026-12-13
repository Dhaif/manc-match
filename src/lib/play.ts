import { AREAS, type Area } from "./areas";
import { CATEGORY_IDS, type CategoryId } from "./categories";
import { rankAreas, type AreaResult, type Extras, type Person, type Prefs, type Scale } from "./scoring";
import { personKey, type Shared, type Swipe } from "./shared";

/** How two wishlists compare, for the end of a blind round. */
export type Reveal = {
  /** 0 to 100: how much of what either of you wants, you both want. */
  agreement: number;
  both: CategoryId[];
  /** What only the first person asked for, then what only the second did. */
  only: [CategoryId[], CategoryId[]];
  /** Each person's best area on their own wishlist, or null when everything is ruled out. */
  favourites: [AreaResult | null, AreaResult | null];
  /** The best areas for the two of you together. */
  joint: AreaResult[];
};

export function reveal(
  people: Person[],
  scale: Scale,
  prefs: Prefs,
  extras: Extras,
  results: AreaResult[],
): Reveal | null {
  if (people.length < 2) return null;
  const [a, b] = people;
  let shared = 0;
  let total = 0;
  for (const id of CATEGORY_IDS) {
    shared += Math.min(a.weights[id], b.weights[id]);
    total += Math.max(a.weights[id], b.weights[id]);
  }
  const alone = (person: Person) =>
    rankAreas(scale, { ...prefs, people: [person] }, extras).find((r) => !r.excluded) ?? null;
  return {
    agreement: total ? Math.round((shared / total) * 100) : 0,
    both: CATEGORY_IDS.filter((id) => a.weights[id] > 0 && b.weights[id] > 0),
    only: [
      CATEGORY_IDS.filter((id) => a.weights[id] > 0 && b.weights[id] === 0),
      CATEGORY_IDS.filter((id) => b.weights[id] > 0 && a.weights[id] === 0),
    ],
    favourites: [alone(a), alone(b)],
    joint: results.filter((r) => !r.excluded).slice(0, 3),
  };
}

// A small fixed scramble, so each person meets the areas in an order that says
// nothing about how they score, and meets them in the same order every time.
function scramble(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** The areas a person has not swiped yet, in their own fixed order. */
export function deck(shared: Shared, person: number): Area[] {
  return AREAS.filter((area) => !shared.swipes[personKey(person, area.id)]).sort(
    (x, y) => scramble(`${person}:${x.id}`) - scramble(`${person}:${y.id}`),
  );
}

export type SwipeSummary = {
  /** Areas you both said yes to. */
  bothYes: Area[];
  /** A yes and a maybe, or two maybes. */
  worthALook: Area[];
  /** One said yes, the other no. */
  split: Area[];
};

export function swipeSummary(shared: Shared): SwipeSummary {
  const summary: SwipeSummary = { bothYes: [], worthALook: [], split: [] };
  for (const area of AREAS) {
    const pair = [0, 1].map((i) => shared.swipes[personKey(i, area.id)]) as (Swipe | undefined)[];
    if (!pair[0] || !pair[1]) continue;
    const key = [...pair].sort().join("");
    if (key === "yy") summary.bothYes.push(area);
    else if (key === "my" || key === "mm") summary.worthALook.push(area);
    else if (key === "ny") summary.split.push(area);
  }
  return summary;
}

export type Surprise = { area: Area; rank: number; kind: "heart" | "head"; excluded: string | null };

/**
 * Where one person's gut and their sliders disagree: areas they said yes to
 * that their own wishlist ranks in the bottom half or rules out ("heart"),
 * and areas they said no to that it puts in the top five ("head").
 */
export function surprises(shared: Shared, person: number, solo: AreaResult[]): Surprise[] {
  const inPlay = solo.filter((r) => !r.excluded).length;
  const out: Surprise[] = [];
  for (const r of solo) {
    const swipe = shared.swipes[personKey(person, r.area.id)];
    if (swipe === "y" && (r.excluded || r.rank > Math.max(5, inPlay / 2))) {
      out.push({ area: r.area, rank: r.rank, kind: "heart", excluded: r.excluded });
    } else if (swipe === "n" && !r.excluded && r.rank <= 5) {
      out.push({ area: r.area, rank: r.rank, kind: "head", excluded: null });
    }
  }
  return out;
}
