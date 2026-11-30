import { AREA_BY_ID, COMMUTE_MAX, COMMUTE_MIN, DESTINATIONS, RENT_MAX, RENT_MIN } from "./areas";
import {
  CATEGORY_IDS,
  DEFAULT_WEIGHTS,
  emptyWeights,
  type CategoryId,
  type Weight,
} from "./categories";
import type { Prefs } from "./scoring";

export type AppState = Prefs & {
  selected: string | null;
  shortlist: string[];
};

export const MAX_SHORTLIST = 3;

export const defaultState = (): AppState => ({
  weights: { ...DEFAULT_WEIGHTS },
  budget: null,
  commuteTo: DESTINATIONS[0].id,
  commuteMax: null,
  selected: null,
  shortlist: [],
});

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function parseState(search: string): AppState {
  const params = new URLSearchParams(search);
  const state = defaultState();

  const w = params.get("w");
  if (w !== null) {
    state.weights = emptyWeights();
    for (const pair of w.split("-")) {
      const [id, value] = pair.split(".");
      const level = Number(value);
      if ((CATEGORY_IDS as readonly string[]).includes(id) && [1, 2, 3].includes(level)) {
        state.weights[id as CategoryId] = level as Weight;
      }
    }
  }

  const rent = Number(params.get("rent"));
  if (params.has("rent") && Number.isFinite(rent)) {
    state.budget = clamp(rent, RENT_MIN, RENT_MAX);
  }

  const to = params.get("to");
  if (to && DESTINATIONS.some((d) => d.id === to)) state.commuteTo = to;

  const mins = Number(params.get("mins"));
  if (params.has("mins") && Number.isFinite(mins)) {
    state.commuteMax = clamp(mins, COMMUTE_MIN, COMMUTE_MAX);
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
  params.set(
    "w",
    CATEGORY_IDS.filter((id) => state.weights[id] > 0)
      .map((id) => `${id}.${state.weights[id]}`)
      .join("-"),
  );
  if (state.budget !== null) params.set("rent", String(state.budget));
  if (state.commuteMax !== null) {
    params.set("mins", String(state.commuteMax));
    params.set("to", state.commuteTo);
  }
  if (state.shortlist.length) params.set("fav", state.shortlist.join(","));
  if (state.selected) params.set("area", state.selected);
  return params.toString();
}
