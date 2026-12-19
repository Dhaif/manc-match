import { generateText, Output } from "ai";

import { askPrompt, askSchema, planAsk, type AskPlan } from "../ask";
import type { Weights } from "../categories";
import { cuisineChoices, type PlacesData } from "../scoring";
import places from "../../../public/data/places.json";

/** Free-tier model: a sentence costs a small fraction of a penny. */
export const ASK_MODEL = "google/gemini-2.5-flash-lite";

const CUISINES = cuisineChoices(places as PlacesData).map((c) => c.name);

export class AskError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function gatewayReady() {
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL);
}

/**
 * Asks the model to turn a sentence into a wishlist. The answer is checked
 * again here, so only settings the app already understands come back.
 */
export async function askModel(text: string, weights: Weights, beds: 1 | 2): Promise<AskPlan> {
  if (!gatewayReady()) {
    throw new AskError(
      "Asking in plain English needs the AI Gateway. On Vercel that is switched on for the project; locally it needs a key.",
      503,
    );
  }
  try {
    const { output } = await generateText({
      model: ASK_MODEL,
      output: Output.object({ schema: askSchema }),
      system: askPrompt(CUISINES),
      prompt: `Current sliders: ${JSON.stringify(weights)}\nSentence: ${text}`,
      maxOutputTokens: 500,
      temperature: 0.2,
    });
    if (!output) throw new AskError("The answer came back empty. Try again.", 502);
    return planAsk(output, weights, CUISINES, beds);
  } catch (error) {
    if (error instanceof AskError) throw error;
    const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
    const message = error instanceof Error ? error.message : "";
    if (status === 402 || /budget|insufficient|quota/i.test(message)) {
      throw new AskError("This month's allowance for asking is used up. The sliders still work.", 402);
    }
    if (status === 429) throw new AskError("The model is busy. Wait a moment and try again.", 429);
    if (status === 401 || status === 403 || /customer_verification|authentication/i.test(message)) {
      throw new AskError("Asking in plain English is not switched on for this project yet.", 503);
    }
    console.error("ask failed", message.slice(0, 200));
    throw new AskError("Could not read that just now. Try again in a moment.", 502);
  }
}
