import { MAX_OPS, cleanOp, type Op } from "../shared";
import { StoreError, storeKind, withinLimit } from "./room-store";

const MAX_BODY = 64 * 1024;

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The sentence shown when the database has not been added to the project yet. */
export const NOT_CONFIGURED =
  "The shared space is not switched on yet. It needs a Redis database added to the project on Vercel.";

function caller(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (request.headers.get("x-real-ip") ?? forwarded ?? "unknown").slice(0, 64);
}

/**
 * Runs a handler behind the checks every route shares: the database is there,
 * and this address is within its limit. Returns the error response otherwise.
 */
export async function guarded(
  request: Request,
  limit: { what: string; max: number; seconds: number },
  handler: () => Promise<Response>,
) {
  if (storeKind() === "none") return json({ error: "not-configured", message: NOT_CONFIGURED }, 503);
  try {
    if (!(await withinLimit(limit.what, caller(request), limit.max, limit.seconds))) {
      return json({ error: "too-many", message: "Too many requests. Wait a minute and try again." }, 429);
    }
    return await handler();
  } catch (error) {
    if (error instanceof StoreError) {
      console.error(error.message);
      return json({ error: "store", message: "The shared space is not answering. Try again in a minute." }, 502);
    }
    throw error;
  }
}

/** Reads the changes out of a request, or returns the response that says what is wrong with it. */
export async function readOps(request: Request, required: boolean): Promise<Op[] | Response> {
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: "too-large", message: "That is too much to save at once." }, 413);
  let body: unknown = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "bad-request", message: "The request was not valid JSON." }, 400);
    }
  }
  const raw = (body as { ops?: unknown } | null)?.ops;
  if (raw === undefined && !required) return [];
  if (!Array.isArray(raw) || raw.length > MAX_OPS || (required && raw.length === 0)) {
    return json({ error: "bad-request", message: `Send between 1 and ${MAX_OPS} changes.` }, 400);
  }
  const ops = raw.map(cleanOp);
  if (ops.some((op) => op === null)) {
    return json({ error: "bad-request", message: "One of the changes was not understood." }, 400);
  }
  return ops as Op[];
}
