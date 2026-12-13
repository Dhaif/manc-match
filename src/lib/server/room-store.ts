import { randomBytes } from "node:crypto";
import { rentKey } from "../scoring";
import { cleanShared, personKey, today, type Op, type Shared } from "../shared";

/**
 * Where shared spaces are kept. On Vercel that is an Upstash Redis database,
 * reached over its REST API with the two environment variables the Vercel
 * integration sets. Each space is one Redis hash:
 *
 *   room:{id}   v:{person}:{area} -> {"score":4,"note":"...","at":"2026-12-13"}
 *               s:{person}:{area} -> y | m | n
 *               r:{area}:{beds}   -> 1150
 *               meta              -> the day it was created
 *
 * Without the variables, a copy in memory stands in so the app can be run and
 * tested on one machine. That copy is lost on restart and is never used on
 * Vercel, where each request may land on a different server.
 */

const URL_ENV = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const TOKEN_ENV = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

/** A space nobody opens for this long is deleted. Every read or write resets the clock. */
const KEEP_SECONDS = 400 * 24 * 60 * 60;
/** Reading resets the clock at most this often, to save commands. */
const TOUCH_BELOW_SECONDS = KEEP_SECONDS - 7 * 24 * 60 * 60;

export type StoreKind = "redis" | "memory" | "none";

export const storeKind = (): StoreKind =>
  URL_ENV && TOKEN_ENV ? "redis" : process.env.VERCEL ? "none" : "memory";

export class StoreError extends Error {}

type Command = (string | number)[];

async function redis(commands: Command[]): Promise<unknown[]> {
  let response: Response;
  try {
    response = await fetch(`${URL_ENV}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN_ENV}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      cache: "no-store",
    });
  } catch {
    throw new StoreError("The database could not be reached.");
  }
  if (!response.ok) throw new StoreError(`The database answered ${response.status}.`);
  const results = (await response.json()) as { result?: unknown; error?: string }[];
  const failed = results.find((r) => r.error);
  if (failed) throw new StoreError(`The database refused a command: ${failed.error}`);
  return results.map((r) => r.result);
}

// ---------- the stand-in used off Vercel ----------

type Memory = { hashes: Map<string, Map<string, string>>; counters: Map<string, { n: number; until: number }> };
const globalStore = globalThis as typeof globalThis & { __mancMatchRooms?: Memory };
const memory = (): Memory =>
  (globalStore.__mancMatchRooms ??= { hashes: new Map(), counters: new Map() });

// ---------- shared by both ----------

const roomKey = (id: string) => `room:${id}`;

function fromFields(fields: Record<string, string>): Shared {
  const raw = { visits: {}, swipes: {}, rents: {} } as {
    visits: Record<string, unknown>;
    swipes: Record<string, unknown>;
    rents: Record<string, unknown>;
  };
  for (const [field, value] of Object.entries(fields)) {
    const rest = field.slice(2);
    if (field.startsWith("v:")) {
      try {
        raw.visits[rest] = JSON.parse(value);
      } catch {
        // A value that is not JSON is left out, not passed on.
      }
    } else if (field.startsWith("s:")) raw.swipes[rest] = value;
    else if (field.startsWith("r:")) raw.rents[rest] = Number(value);
  }
  return cleanShared(raw);
}

/** Each change as the field it touches and its new value, or null to remove the field. */
function toWrites(ops: Op[]): [string, string | null][] {
  const at = today();
  return ops.map((op) => {
    if (op.t === "visit") {
      const gone = op.score === 0 && !op.note;
      return [
        `v:${personKey(op.person, op.area)}`,
        gone ? null : JSON.stringify({ score: op.score, note: op.note, at }),
      ];
    }
    if (op.t === "swipe") return [`s:${personKey(op.person, op.area)}`, op.value];
    return [`r:${rentKey(op.area, op.beds)}`, op.value === null ? null : String(op.value)];
  });
}

const pairsToRecord = (flat: unknown): Record<string, string> => {
  // Upstash returns a hash as [field, value, field, value, ...].
  if (!Array.isArray(flat)) return (flat as Record<string, string>) ?? {};
  const out: Record<string, string> = {};
  for (let i = 0; i + 1 < flat.length; i += 2) out[String(flat[i])] = String(flat[i + 1]);
  return out;
};

/**
 * Counts a request against a limit and says whether it is within it. Limits
 * are per address and per window, so one phone cannot use up the free plan.
 */
export async function withinLimit(what: string, who: string, limit: number, windowSeconds: number) {
  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  const key = `limit:${what}:${who}:${window}`;
  if (storeKind() === "redis") {
    const [count] = await redis([
      ["INCR", key],
      ["EXPIRE", key, windowSeconds * 2],
    ]);
    return Number(count) <= limit;
  }
  const { counters } = memory();
  const now = Date.now();
  for (const [name, counter] of counters) if (counter.until < now) counters.delete(name);
  const counter = counters.get(key) ?? { n: 0, until: now + windowSeconds * 2000 };
  counter.n++;
  counters.set(key, counter);
  return counter.n <= limit;
}

/** Starts a space, optionally filled with what one phone already holds, and returns its id. */
export async function createRoom(ops: Op[]): Promise<{ id: string; shared: Shared }> {
  // 128 random bits: the id is the only key to the space, so it must not be guessable.
  const id = randomBytes(16).toString("hex");
  const fields: Record<string, string> = { meta: today() };
  for (const [field, value] of toWrites(ops)) {
    if (value === null) delete fields[field];
    else fields[field] = value;
  }
  if (storeKind() === "redis") {
    await redis([
      ["HSET", roomKey(id), ...Object.entries(fields).flat()],
      ["EXPIRE", roomKey(id), KEEP_SECONDS],
    ]);
  } else {
    memory().hashes.set(roomKey(id), new Map(Object.entries(fields)));
  }
  return { id, shared: fromFields(fields) };
}

/** Everything in a space, or null when there is no such space. */
export async function readRoom(id: string): Promise<Shared | null> {
  if (storeKind() === "redis") {
    const [fields, ttl] = await redis([
      ["HGETALL", roomKey(id)],
      ["TTL", roomKey(id)],
    ]);
    const record = pairsToRecord(fields);
    if (!record.meta) return null;
    if (Number(ttl) < TOUCH_BELOW_SECONDS) await redis([["EXPIRE", roomKey(id), KEEP_SECONDS]]);
    return fromFields(record);
  }
  const hash = memory().hashes.get(roomKey(id));
  return hash ? fromFields(Object.fromEntries(hash)) : null;
}

/** Applies changes to a space and returns what it now holds, or null when there is no such space. */
export async function writeRoom(id: string, ops: Op[]): Promise<Shared | null> {
  const writes = toWrites(ops);
  if (storeKind() === "redis") {
    // Only spaces this server created can be written to, so stray ids do not pile up.
    const [exists] = await redis([["HEXISTS", roomKey(id), "meta"]]);
    if (!Number(exists)) return null;
    const commands: Command[] = writes.map(([field, value]) =>
      value === null ? ["HDEL", roomKey(id), field] : ["HSET", roomKey(id), field, value],
    );
    const results = await redis([
      ...commands,
      ["EXPIRE", roomKey(id), KEEP_SECONDS],
      ["HGETALL", roomKey(id)],
    ]);
    return fromFields(pairsToRecord(results[results.length - 1]));
  }
  const hash = memory().hashes.get(roomKey(id));
  if (!hash) return null;
  for (const [field, value] of writes) {
    if (value === null) hash.delete(field);
    else hash.set(field, value);
  }
  return fromFields(Object.fromEntries(hash));
}
