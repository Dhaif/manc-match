import { AREA_BY_ID, COMMUTE_MAX, COMMUTE_MIN, DESTINATIONS, RENT_RANGE, type Beds } from "./areas";
import {
  CATEGORY_IDS,
  DEFAULT_WEIGHTS,
  emptyWeights,
  type CategoryId,
  type Weight,
  type Weights,
} from "./categories";
import { MAX_CUISINES, MAX_PINS, presetPin, type Person, type Pin, type Prefs } from "./scoring";

export type AppState = Prefs & {
  selected: string | null;
  shortlist: string[];
  /** Whose wishlist the sliders are showing, as an index into `people`. */
  editing: number;
  /** The shared space both phones write visits, swipes and rents to. */
  room: string | null;
  /**
   * A blind round in progress: the other person's wishlist, kept out of sight
   * until this person has filled in their own. `people` then holds only the
   * person replying.
   */
  sealed: Person | null;
  /** Set on the link sent back after a blind round, so it opens on the reveal. */
  reveal: boolean;
  /** The postcode of a flat being checked. */
  flat: string | null;
};

export const MAX_SHORTLIST = 3;
export const MAX_NAME = 16;
export const MAX_PIN_LABEL = 24;

const DEFAULT_TO = DESTINATIONS[0].id;
const ROOM_ID = /^[a-z0-9]{16,40}$/;
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;

/** A postcode in capitals with no space, or null when the text is not one. */
export function tidyPostcode(text: string | null) {
  const compact = (text ?? "").toUpperCase().replace(/\s+/g, "");
  return POSTCODE.test(compact) ? compact : null;
}

export const isRoomId = (value: unknown): value is string =>
  typeof value === "string" && ROOM_ID.test(value);

export const newPerson = (weights: Weights = emptyWeights()): Person => ({
  name: "",
  weights,
  pins: [presetPin(DEFAULT_TO)],
  cuisines: [],
});

export const defaultState = (): AppState => ({
  people: [newPerson({ ...DEFAULT_WEIGHTS })],
  budget: null,
  beds: 1,
  selected: null,
  shortlist: [],
  editing: 0,
  room: null,
  sealed: null,
  reveal: false,
  flat: null,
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

/** A pin's label with the characters the link uses as separators taken out. */
export const cleanPinLabel = (label: string) =>
  label.replace(/[~|]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_PIN_LABEL);

const parseMax = (value: string | undefined) => {
  const mins = Number(value);
  return value && Number.isFinite(mins) ? clamp(Math.round(mins), COMMUTE_MIN, COMMUTE_MAX) : null;
};

/**
 * Pins are separated by `|`. A common destination is `@id~max`; a pin of the
 * person's own is `label~lat~lng~max`. `max` is left empty for "any".
 */
function parsePins(value: string): Pin[] {
  const pins: Pin[] = [];
  for (const part of value.split("|")) {
    if (!part) continue;
    const fields = part.split("~");
    if (fields[0].startsWith("@")) {
      const id = fields[0].slice(1);
      if (DESTINATIONS.some((d) => d.id === id)) pins.push(presetPin(id, parseMax(fields[1])));
      continue;
    }
    const lat = Number(fields[1]);
    const lng = Number(fields[2]);
    const label = cleanPinLabel(fields[0]);
    // Anything far outside Greater Manchester is a mangled link, not a commute.
    if (!label || !(lat > 53 && lat < 54) || !(lng > -3 && lng < -1.5)) continue;
    pins.push({ label, lat, lng, max: parseMax(fields[3]) });
  }
  return pins.slice(0, MAX_PINS);
}

const serializePins = (pins: Pin[]) =>
  pins
    .map((pin) =>
      pin.preset
        ? `@${pin.preset}${pin.max === null ? "" : `~${pin.max}`}`
        : `${cleanPinLabel(pin.label)}~${pin.lat.toFixed(5)}~${pin.lng.toFixed(5)}~${pin.max ?? ""}`,
    )
    .join("|");

const isDefaultPins = (pins: Pin[]) =>
  pins.length === 1 && pins[0].preset === DEFAULT_TO && pins[0].max === null;

/**
 * The first person's settings live under `w`, `n`, `p` and `c`. The second
 * person's use the same keys with a `2` on the end, and `w2` being present is
 * what makes it a pair. Links from before there were pins carry one
 * destination as `to` and `mins`, which still open.
 */
function parsePerson(params: URLSearchParams, suffix: string, person: Person): Person {
  const weights = params.get(`w${suffix}`);
  if (weights !== null) person.weights = parseWeights(weights);

  const pins = params.get(`p${suffix}`);
  if (pins !== null) {
    person.pins = parsePins(pins);
  } else {
    const to = params.get(`to${suffix}`);
    const known = to && DESTINATIONS.some((d) => d.id === to) ? to : DEFAULT_TO;
    person.pins = [presetPin(known, parseMax(params.get(`mins${suffix}`) ?? undefined))];
  }

  person.cuisines = (params.get(`c${suffix}`) ?? "")
    .split(".")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, MAX_CUISINES);
  person.name = (params.get(`n${suffix}`) ?? "").trim().slice(0, MAX_NAME);
  return person;
}

function serializePerson(params: URLSearchParams, suffix: string, person: Person) {
  params.set(`w${suffix}`, serializeWeights(person.weights));
  if (!isDefaultPins(person.pins)) params.set(`p${suffix}`, serializePins(person.pins));
  if (person.cuisines.length) params.set(`c${suffix}`, person.cuisines.join("."));
  if (person.name.trim()) params.set(`n${suffix}`, person.name.trim());
}

// A sealed wishlist rides in the link as base64, so it is not readable at a glance.
// It is there to stop peeking, not to keep a secret.
function seal(person: Person) {
  const params = new URLSearchParams();
  serializePerson(params, "", person);
  const bytes = new TextEncoder().encode(params.toString());
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function unseal(value: string): Person | null {
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    const text = new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
    const params = new URLSearchParams(text);
    return params.has("w") ? parsePerson(params, "", newPerson()) : null;
  } catch {
    return null;
  }
}

export function parseState(search: string): AppState {
  const params = new URLSearchParams(search);
  const state = defaultState();

  parsePerson(params, "", state.people[0]);
  const sealed = params.get("blind");
  state.sealed = sealed ? unseal(sealed) : null;
  if (!state.sealed) {
    if (params.has("w2")) state.people.push(parsePerson(params, "2", newPerson()));
    if (params.get("ed") === "2" && state.people.length > 1) state.editing = 1;
    state.reveal = params.get("reveal") === "1" && state.people.length > 1;
  }

  state.beds = params.get("beds") === "2" ? 2 : 1;
  const rent = Number(params.get("rent"));
  if (params.has("rent") && Number.isFinite(rent)) {
    state.budget = clamp(rent, RENT_RANGE[state.beds].min, RENT_RANGE[state.beds].max);
  }

  const area = params.get("area");
  if (area && AREA_BY_ID[area]) state.selected = area;

  state.shortlist = (params.get("fav") ?? "")
    .split(",")
    .filter((id) => AREA_BY_ID[id])
    .slice(0, MAX_SHORTLIST);

  const room = params.get("room");
  if (isRoomId(room)) state.room = room;
  state.flat = tidyPostcode(params.get("flat"));

  return state;
}

export function serializeState(state: AppState): string {
  const params = new URLSearchParams();
  serializePerson(params, "", state.people[0]);
  if (state.sealed) {
    params.set("blind", seal(state.sealed));
  } else if (state.people.length > 1) {
    serializePerson(params, "2", state.people[1]);
    if (state.editing === 1) params.set("ed", "2");
    if (state.reveal) params.set("reveal", "1");
  }
  if (state.beds === 2) params.set("beds", "2");
  if (state.budget !== null) params.set("rent", String(state.budget));
  if (state.shortlist.length) params.set("fav", state.shortlist.join(","));
  if (state.selected) params.set("area", state.selected);
  if (state.flat) params.set("flat", state.flat);
  if (state.room) params.set("room", state.room);
  return params.toString();
}

/** The link that starts a blind round: this person's wishlist, sealed, and nothing else. */
export function blindInvite(person: Person, base: string, room: string | null = null) {
  const params = new URLSearchParams();
  params.set("w", "");
  params.set("blind", seal(person));
  // The reply lands in the same shared space, when there is one.
  if (room) params.set("room", room);
  return `${base}?${params}`;
}

/** Switching between one-bed and two-bed keeps a rent limit in roughly the same place. */
export function budgetForBeds(budget: number | null, from: Beds, to: Beds) {
  if (budget === null || from === to) return budget;
  const scaled = to === 2 ? budget * 1.25 : budget / 1.25;
  const range = RENT_RANGE[to];
  const rounded = clamp(Math.round(scaled / 50) * 50, range.min, range.max);
  return rounded >= range.max ? null : rounded;
}
