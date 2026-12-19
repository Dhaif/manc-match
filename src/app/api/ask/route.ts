import { describePlan, pinFrom, pinFromPreset, readAsk, type AskPin } from "@/lib/ask";
import { findPlace } from "@/lib/lookup";
import { json } from "@/lib/server/room-http";
import { AskError, askModel } from "@/lib/server/ask-model";
import { withinLimit } from "@/lib/server/room-store";
import type { Pin } from "@/lib/scoring";

const MAX_BODY = 4_096;

function caller(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (request.headers.get("x-real-ip") ?? forwarded ?? "unknown").slice(0, 64);
}

/** Looks up the places the model named. A place that cannot be found is left out and named in the reply. */
async function resolvePins(pins: AskPin[]): Promise<{ pins: Pin[]; missed: string[] }> {
  const found: Pin[] = [];
  const missed: string[] = [];
  for (const pin of pins) {
    const preset = pinFromPreset(pin.place, pin.max);
    if (preset) {
      found.push(preset);
      continue;
    }
    try {
      const spot = await findPlace(pin.place);
      const made = pinFrom(spot.label, spot.lat, spot.lng, pin.max);
      if (made) found.push(made);
      else missed.push(pin.place);
    } catch {
      missed.push(pin.place);
    }
  }
  return { pins: found, missed };
}

/** Turns a sentence into wishlist settings. Nothing is saved: the phone applies the answer. */
export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: "too-large", message: "That is too long to read." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "bad-request", message: "The request was not valid JSON." }, 400);
  }
  const ask = readAsk(body);
  if (typeof ask === "string") return json({ error: "bad-request", message: ask }, 400);

  const who = caller(request);
  // A person describing an area a few times is fine. A script is not.
  if (!(await withinLimit("ask", who, 8, 3600)) || !(await withinLimit("ask-day", "all", 80, 86400))) {
    return json({ error: "too-many", message: "That is enough asking for now. The sliders still work." }, 429);
  }

  try {
    const plan = await askModel(ask.text, ask.weights, ask.beds);
    if (!plan.understood || plan.pins === null) {
      return json({ plan: { ...plan, reply: describePlan(plan, null) }, pins: null });
    }
    const resolved = await resolvePins(plan.pins);
    const reply = describePlan(plan, resolved.pins);
    const missed = resolved.missed.length ? ` Could not find ${resolved.missed.join(", ")}.` : "";
    return json({ plan: { ...plan, reply: reply + missed }, pins: resolved.pins });
  } catch (error) {
    if (error instanceof AskError) return json({ error: "ask", message: error.message }, error.status);
    throw error;
  }
}
