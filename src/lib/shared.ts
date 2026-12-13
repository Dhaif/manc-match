import { AREA_BY_ID, type Beds } from "./areas";
import { rentKey } from "./scoring";

/**
 * What the two of you write down as you go: visits, gut reactions and rents
 * you have seen. It lives on one phone until a shared space is started, and
 * in the shared space after that.
 */
export type Visit = {
  /** Stars out of five, or 0 when there is only a note. */
  score: number;
  note: string;
  /** The day it was last changed, as YYYY-MM-DD. */
  at: string;
};

export type Swipe = "y" | "m" | "n";

export type Shared = {
  /** By `personKey`. */
  visits: Record<string, Visit>;
  /** By `personKey`. */
  swipes: Record<string, Swipe>;
  /** By `rentKey`. */
  rents: Record<string, number>;
};

export type Op =
  | { t: "visit"; person: number; area: string; score: number; note: string }
  | { t: "swipe"; person: number; area: string; value: Swipe | null }
  | { t: "rent"; area: string; beds: Beds; value: number | null };

export const MAX_NOTE = 280;
export const RENT_FLOOR = 300;
export const RENT_CEILING = 5000;
/** Enough to upload everything one phone could hold in a single request. */
export const MAX_OPS = 200;

export const emptyShared = (): Shared => ({ visits: {}, swipes: {}, rents: {} });
export const personKey = (person: number, areaId: string) => `${person}:${areaId}`;

const isPerson = (value: unknown): value is number => value === 0 || value === 1;
const isArea = (value: unknown): value is string =>
  typeof value === "string" && Object.hasOwn(AREA_BY_ID, value);

/** Checks a change that arrived from outside, and returns it tidied, or null if it is not one. */
export function cleanOp(raw: unknown): Op | null {
  if (!raw || typeof raw !== "object") return null;
  const op = raw as Record<string, unknown>;
  if (!isArea(op.area)) return null;

  if (op.t === "visit") {
    if (!isPerson(op.person) || typeof op.note !== "string") return null;
    const score = Number(op.score);
    if (!Number.isInteger(score) || score < 0 || score > 5) return null;
    return { t: "visit", person: op.person, area: op.area, score, note: op.note.trim().slice(0, MAX_NOTE) };
  }
  if (op.t === "swipe") {
    if (!isPerson(op.person)) return null;
    if (op.value !== null && op.value !== "y" && op.value !== "m" && op.value !== "n") return null;
    return { t: "swipe", person: op.person, area: op.area, value: op.value };
  }
  if (op.t === "rent") {
    if (op.beds !== 1 && op.beds !== 2) return null;
    if (op.value === null) return { t: "rent", area: op.area, beds: op.beds, value: null };
    const value = Math.round(Number(op.value));
    if (!Number.isFinite(value) || value < RENT_FLOOR || value > RENT_CEILING) return null;
    return { t: "rent", area: op.area, beds: op.beds, value };
  }
  return null;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** The same change applied to a copy, for showing it at once and for the copy kept on the phone. */
export function applyOp(shared: Shared, op: Op, at = today()): Shared {
  if (op.t === "visit") {
    const visits = { ...shared.visits };
    const key = personKey(op.person, op.area);
    // No stars and no note means the visit was taken back.
    if (op.score === 0 && !op.note) delete visits[key];
    else visits[key] = { score: op.score, note: op.note, at };
    return { ...shared, visits };
  }
  if (op.t === "swipe") {
    const swipes = { ...shared.swipes };
    const key = personKey(op.person, op.area);
    if (op.value === null) delete swipes[key];
    else swipes[key] = op.value;
    return { ...shared, swipes };
  }
  const rents = { ...shared.rents };
  const key = rentKey(op.area, op.beds);
  if (op.value === null) delete rents[key];
  else rents[key] = op.value;
  return { ...shared, rents };
}

/** Everything in a copy as a list of changes, for uploading it to a new shared space. */
export function toOps(shared: Shared): Op[] {
  const ops: Op[] = [];
  for (const [key, visit] of Object.entries(shared.visits)) {
    const [person, area] = key.split(":");
    ops.push({ t: "visit", person: Number(person), area, score: visit.score, note: visit.note });
  }
  for (const [key, value] of Object.entries(shared.swipes)) {
    const [person, area] = key.split(":");
    ops.push({ t: "swipe", person: Number(person), area, value });
  }
  for (const [key, value] of Object.entries(shared.rents)) {
    const [area, beds] = key.split(":");
    ops.push({ t: "rent", area, beds: Number(beds) as Beds, value });
  }
  return ops;
}

/** Reads a copy that came from storage or the network, keeping only what is well formed. */
export function cleanShared(raw: unknown): Shared {
  const shared = emptyShared();
  if (!raw || typeof raw !== "object") return shared;
  const source = raw as Partial<Record<keyof Shared, unknown>>;
  const entries = (value: unknown) =>
    value && typeof value === "object" ? Object.entries(value as Record<string, unknown>) : [];

  for (const [key, value] of entries(source.visits)) {
    const [person, area] = key.split(":");
    const visit = value as Partial<Visit> | null;
    const op = cleanOp({ t: "visit", person: Number(person), area, score: visit?.score, note: visit?.note });
    if (op?.t !== "visit" || (op.score === 0 && !op.note)) continue;
    const at = typeof visit?.at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(visit.at) ? visit.at : today();
    shared.visits[key] = { score: op.score, note: op.note, at };
  }
  for (const [key, value] of entries(source.swipes)) {
    const [person, area] = key.split(":");
    const op = cleanOp({ t: "swipe", person: Number(person), area, value });
    if (op?.t === "swipe" && op.value) shared.swipes[key] = op.value;
  }
  for (const [key, value] of entries(source.rents)) {
    const [area, beds] = key.split(":");
    const op = cleanOp({ t: "rent", area, beds: Number(beds), value });
    if (op?.t === "rent" && op.value !== null) shared.rents[key] = op.value;
  }
  return shared;
}
