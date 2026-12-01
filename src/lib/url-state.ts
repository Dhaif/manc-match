import { AREA_BY_ID, COMMUTE_MAX, COMMUTE_MIN, DESTINATIONS, RENT_MAX, RENT_MIN } from "./areas";
import {
  CATEGORY_IDS,
  DEFAULT_WEIGHTS,
  emptyWeights,
  type CategoryId,
  type Weight,
  type Weights,
} from "./categories";
import type { Person, Prefs } from "./scoring";

export type AppState = Prefs & {
  selected: string | null;
  shortlist: string[];
  /** Whose wishlist the sliders are showing, as an index into `people`. */
  editing: number;
};

export const MAX_SHORTLIST = 3;
export const MAX_NAME = 16;

const DEFAULT_TO = DESTINATIONS[0].id;

export const newPerson = (weights: Weights = emptyWeights()): Person => ({
  name: "",
  weights,
  commuteTo: DEFAULT_TO,
  commuteMax: null,
});

export const defaultState = (): AppState => ({
  people: [newPerson({ ...DEFAULT_WEIGHTS })],
  budget: null,
  selected: null,
  shortlist: [],
  editing: 0,
});

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function parseWeights(value: string): Weights {
  const weights = emptyWeights();
  for (const pair of value.split("-")) {
    const [id, level] = pair.split(".");
    if ((CATEGORY_IDS as readonly string[]).includes(id) && [1, 2, 3].includes(Number(level))) {
      weights[id as CategoryId] = Number(level) as Weight;
    }
  }
  return weights;
}

const serializeWeights = (weights: Weights) =>
  CATEGORY_IDS.filter((id) => weights[id] > 0)
    .map((id) => `${id}.${weights[id]}`)
    .join("-");

/**
 * The first person's settings live under `w`, `to`, `mins` and `n`, as they
 * did before there could be two. The second person's use the same keys with a
 * `2` on the end, and `w2` being present is what makes it a pair.
 */
function parsePerson(params: URLSearchParams, suffix: string, person: Person): Person {
  const weights = params.get(`w${suffix}`);
  if (weights !== null) person.weights = parseWeights(weights);

  const to = params.get(`to${suffix}`);
  if (to && DESTINATIONS.some((d) => d.id === to)) person.commuteTo = to;

  const mins = Number(params.get(`mins${suffix}`));
  if (params.has(`mins${suffix}`) && Number.isFinite(mins)) {
    person.commuteMax = clamp(mins, COMMUTE_MIN, COMMUTE_MAX);
  }

  person.name = (params.get(`n${suffix}`) ?? "").trim().slice(0, MAX_NAME);
  return person;
}

function serializePerson(params: URLSearchParams, suffix: string, person: Person) {
  params.set(`w${suffix}`, serializeWeights(person.weights));
  if (person.commuteMax !== null) params.set(`mins${suffix}`, String(person.commuteMax));
  if (person.commuteMax !== null || person.commuteTo !== DEFAULT_TO) {
    params.set(`to${suffix}`, person.commuteTo);
  }
  if (person.name.trim()) params.set(`n${suffix}`, person.name.trim());
}

export function parseState(search: string): AppState {
  const params = new URLSearchParams(search);
  const state = defaultState();

  parsePerson(params, "", state.people[0]);
  if (params.has("w2")) state.people.push(parsePerson(params, "2", newPerson()));
  if (params.get("ed") === "2" && state.people.length > 1) state.editing = 1;

  const rent = Number(params.get("rent"));
  if (params.has("rent") && Number.isFinite(rent)) {
    state.budget = clamp(rent, RENT_MIN, RENT_MAX);
  }

  const area = params.get("area");
  if (area && AREA_BY_ID[area]) state.selected = area;

  state.shortlist = (params.get("fav") ?? "")
    .split(",")
    .filter((id) => AREA_BY_ID[id])
    .slice(0, MAX_SHORTLIST);

  return state;
}

export function serializeState(state: AppState): string {
  const params = new URLSearchParams();
  serializePerson(params, "", state.people[0]);
  if (state.people.length > 1) {
    serializePerson(params, "2", state.people[1]);
    if (state.editing === 1) params.set("ed", "2");
  }
  if (state.budget !== null) params.set("rent", String(state.budget));
  if (state.shortlist.length) params.set("fav", state.shortlist.join(","));
  if (state.selected) params.set("area", state.selected);
  return params.toString();
}
