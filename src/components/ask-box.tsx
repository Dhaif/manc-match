"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { MAX_ASK, applyPlan, type AskPlan } from "@/lib/ask";
import type { Beds } from "@/lib/areas";
import type { Person, Pin } from "@/lib/scoring";

const EXAMPLES = [
  "Quiet, good bakeries, 25 minutes from MediaCity, under £1,100",
  "Night owl: dinner, drinks, a late film",
  "Two-bed under £1,400, near a park, Japanese food",
];

type Answer = { plan: AskPlan; pins: Pin[] | null };

export function AskBox({
  person,
  onPerson,
  onBudget,
  onBeds,
  beds,
}: {
  person: Person;
  beds: Beds;
  onPerson: (patch: Partial<Person>) => void;
  onBudget: (budget: number | null) => void;
  onBeds: (beds: Beds) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<string | null>(null);

  const send = async (sentence: string) => {
    const trimmed = sentence.replace(/\s+/g, " ").trim();
    if (trimmed.length < 3 || busy) return;
    setBusy(true);
    setReply(null);
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed, weights: person.weights, beds }),
      });
      const body = (await response.json()) as Answer & { message?: string };
      if (!response.ok) {
        toast(body.message ?? "Could not read that just now.");
        return;
      }
      setReply(body.plan.reply);
      if (!body.plan.understood) return;
      const next = applyPlan(person, body.plan, body.pins);
      onPerson({ weights: next.weights, cuisines: next.cuisines, pins: next.pins });
      // Beds first: changing the size moves the rent slider's range.
      if (body.plan.beds) onBeds(body.plan.beds);
      if (body.plan.budget !== undefined) onBudget(body.plan.budget);
    } catch {
      toast("Could not reach the ask box. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-2 rounded-xl border bg-card p-3">
      <label className="flex items-center gap-2 text-sm font-semibold" htmlFor="ask">
        <Sparkles className="size-4 text-primary" /> Describe the area
      </label>
      <p className="text-sm text-muted-foreground">
        Say it in a sentence. The sliders, the places you cycle to and the rent limit set themselves.
      </p>
      <textarea
        id="ask"
        value={text}
        maxLength={MAX_ASK}
        rows={2}
        placeholder="Somewhere quiet with good bakeries, 25 minutes from MediaCity, under £1,100"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void send(text);
          }
        }}
        className="w-full resize-none rounded-md border bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            className="rounded-full border px-2 py-0.5 text-left text-xs text-muted-foreground hover:bg-muted"
            onClick={() => {
              setText(example);
              void send(example);
            }}
          >
            {example}
          </button>
        ))}
      </div>
      <Button className="w-full" disabled={busy || text.trim().length < 3} onClick={() => void send(text)}>
        {busy ? "Reading that…" : "Set my wishlist"}
      </Button>
      {reply && <p className="text-sm">{reply}</p>}
    </section>
  );
}
