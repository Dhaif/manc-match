import { COMMUTE_MAX, RENT_RANGE } from "./areas";
import { CATEGORY_BY_ID, CATEGORY_IDS, WEIGHT_LABELS, WEIGHT_VALUES, formatAmount, type Weight } from "./categories";
import {
  describeBlocker,
  hasWishes,
  personLabel,
  rankAreas,
  strengths,
  type AreaResult,
  type Blocker,
  type Extras,
  type Person,
  type Prefs,
  type Scale,
} from "./scoring";

export type Why = {
  /** Each deal-breaker the area fails, with what would have to give. */
  blockers: string[];
  /** What weighs the score down most for each person. */
  drags: string[];
  /** The one slider change that would lift the area furthest up the ranking. */
  nudge: string | null;
};

const pounds = (n: number) => `£${n.toLocaleString("en-GB")}`;

const withPerson = (prefs: Prefs, index: number, change: (person: Person) => Person): Prefs => ({
  ...prefs,
  people: prefs.people.map((person, i) => (i === index ? change(person) : person)),
});

/** Where the area would land if the wishlist were `prefs`, or null if still ruled out. */
function rankWith(areaId: string, scale: Scale, prefs: Prefs, extras: Extras) {
  const result = rankAreas(scale, prefs, extras).find((r) => r.area.id === areaId);
  return result && !result.excluded ? result.rank : null;
}

function explainBlocker(
  blocker: Blocker,
  result: AreaResult,
  scale: Scale,
  prefs: Prefs,
  extras: Extras,
) {
  const { people } = prefs;
  const two = people.length > 1;
  let said: string;
  let relaxed: Prefs;
  let change: string;

  if (blocker.kind === "rent") {
    const range = RENT_RANGE[prefs.beds];
    const needed = Math.ceil(result.rent / 50) * 50;
    relaxed = { ...prefs, budget: needed >= range.max ? null : needed };
    said = `Rent is about ${pounds(result.rent)}, ${pounds(blocker.over)} over your limit.`;
    change = `With a limit of ${pounds(needed)}`;
  } else if (blocker.kind === "trip") {
    const { pin, mins } = blocker.trip;
    const needed = Math.ceil(mins / 5) * 5;
    const who = two ? `${personLabel(people[blocker.person], blocker.person)}'s` : "your";
    relaxed = withPerson(prefs, blocker.person, (person) => ({
      ...person,
      pins: person.pins.map((p) =>
        p === pin ? { ...p, max: needed >= COMMUTE_MAX ? null : needed } : p,
      ),
    }));
    said = `${pin.label} is about ${mins} min away by bike and ${who} limit is ${pin.max}.`;
    change = `With a limit of ${needed} min`;
  } else {
    const cat = CATEGORY_BY_ID[blocker.category];
    const who = two ? `${personLabel(people[blocker.person], blocker.person)}` : "you";
    relaxed = withPerson(prefs, blocker.person, (person) => ({
      ...person,
      weights: { ...person.weights, [blocker.category]: 2 },
    }));
    said = `There is no ${cat.singular} within a walk, and ${who} marked ${cat.plural} as a must-have.`;
    change = `With ${cat.plural} as "${WEIGHT_LABELS[2]}" instead`;
  }

  const rank = rankWith(result.area.id, scale, relaxed, extras);
  if (rank !== null) return `${said} ${change} it would rank #${rank}.`;
  const others = result.blockers.filter((b) => b !== blocker);
  return others.length
    ? `${said} ${change} it would still be ruled out: ${describeBlocker(others[0], people).toLowerCase()}.`
    : said;
}

/** What holds an area back, and what would have to change for it to do better. */
export function explain(
  result: AreaResult,
  scale: Scale,
  prefs: Prefs,
  extras: Extras,
): Why | null {
  const { people } = prefs;
  if (!people.some(hasWishes)) return null;
  const two = people.length > 1;

  const blockers = result.blockers.map((b) => explainBlocker(b, result, scale, prefs, extras));

  const drags: string[] = [];
  people.forEach((person, index) => {
    if (!hasWishes(person)) return;
    const strength = strengths(result.stats, scale, person.cuisines);
    const worst = CATEGORY_IDS.filter((id) => person.weights[id] > 0)
      .map((id) => ({ id, lost: WEIGHT_VALUES[person.weights[id]] * (1 - strength[id]) }))
      .sort((a, b) => b.lost - a.lost)[0];
    if (!worst || 1 - strength[worst.id] < 0.15) return;
    const cat = CATEGORY_BY_ID[worst.id];
    const here = formatAmount(worst.id, result.stats.counts[worst.id]);
    const best = formatAmount(worst.id, scale.best[worst.id]);
    const whom = two ? `For ${personLabel(person, index)}, ` : "";
    const lead = `${whom}${cat.plural} hold it back most`;
    drags.push(
      `${lead.charAt(0).toUpperCase()}${lead.slice(1)}: ${here} here, against ${best} in the best-served area.`,
    );
  });

  let nudge: string | null = null;
  if (!result.excluded && result.rank > 1) {
    let bestRank = result.rank;
    people.forEach((person, index) => {
      for (const id of CATEGORY_IDS) {
        const level = person.weights[id];
        if (level === 0) continue;
        const lower = (level - 1) as Weight;
        const relaxed = withPerson(prefs, index, (p) => ({
          ...p,
          weights: { ...p.weights, [id]: lower },
        }));
        // Lowering someone's only wish would leave them with no say, which is not a compromise.
        if (!hasWishes(relaxed.people[index])) continue;
        const rank = rankWith(result.area.id, scale, relaxed, extras);
        if (rank !== null && rank < bestRank) {
          bestRank = rank;
          const whose = two ? `${personLabel(person, index)}'s` : "your";
          nudge =
            `If ${whose} ${CATEGORY_BY_ID[id].plural} went from "${WEIGHT_LABELS[level]}" to ` +
            `"${WEIGHT_LABELS[lower]}", ${result.area.name} would move from #${result.rank} to #${rank}.`;
        }
      }
    });
  }

  if (!blockers.length && !drags.length && !nudge) return null;
  return { blockers, drags, nudge };
}
