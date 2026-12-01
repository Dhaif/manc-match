"use client";

import { Bike, PoundSterling, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { COMMUTE_MAX, COMMUTE_MIN, DESTINATIONS, RENT_MAX, RENT_MIN } from "@/lib/areas";
import {
  CATEGORIES,
  CATEGORY_IDS,
  HIGHLY_RATED_MIN,
  HIGHLY_RATED_MIN_REVIEWS,
  PRESETS,
  WEIGHT_LABELS,
  emptyWeights,
  type CategoryId,
  type Weight,
  type Weights,
} from "@/lib/categories";
import type { Prefs } from "@/lib/scoring";
import { cn } from "@/lib/utils";

type Props = {
  prefs: Prefs;
  onChange: (patch: Partial<Prefs>) => void;
};

const first = (value: number | readonly number[]) =>
  typeof value === "number" ? value : value[0];

const DESTINATION_ITEMS = DESTINATIONS.map((d) => ({ value: d.id, label: d.label }));

function presetWeights(weights: Partial<Weights>): Weights {
  return { ...emptyWeights(), ...weights };
}

export function WishlistPanel({ prefs, onChange }: Props) {
  const { weights, budget, commuteMax, commuteTo } = prefs;
  const activePreset = PRESETS.find((p) => {
    const target = presetWeights(p.weights);
    return CATEGORY_IDS.every((id) => target[id] === weights[id]);
  });
  const anyActive = CATEGORY_IDS.some((id) => weights[id] > 0);

  const setWeight = (id: CategoryId, value: Weight) =>
    onChange({ weights: { ...weights, [id]: value } });

  return (
    <div className="space-y-7">
      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Start with a vibe
        </h2>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.blurb}
              aria-pressed={activePreset?.id === preset.id}
              onClick={() => onChange({ weights: presetWeights(preset.weights) })}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm font-medium transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                activePreset?.id === preset.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:border-primary/50",
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="min-h-5 text-sm text-muted-foreground">
          {activePreset ? activePreset.blurb : "Or build your own mix below."}
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            What matters to you
          </h2>
          <Button
            variant="ghost"
            size="xs"
            disabled={!anyActive}
            onClick={() => onChange({ weights: emptyWeights() })}
          >
            <RotateCcw /> Clear
          </Button>
        </div>

        <ul className="space-y-1">
          {CATEGORIES.map((cat) => {
            const value = weights[cat.id];
            const Icon = cat.icon;
            return (
              <li
                key={cat.id}
                className={cn(
                  "grid grid-cols-[2.25rem_1fr] items-center gap-x-3 rounded-xl px-2 py-2 transition-colors",
                  value > 0 && "bg-secondary/70",
                )}
              >
                <span
                  className="grid size-9 place-items-center rounded-full text-white transition"
                  style={{
                    background: cat.color,
                    opacity: value > 0 ? 1 : 0.35,
                    transform: `scale(${0.85 + value * 0.07})`,
                  }}
                >
                  <Icon className="size-4" />
                </span>
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span id={`label-${cat.id}`} className="text-sm font-medium">
                      {cat.label}
                    </span>
                    <span
                      className={cn(
                        "text-xs",
                        value === 3
                          ? "font-semibold text-primary"
                          : value > 0
                            ? "text-foreground"
                            : "text-muted-foreground",
                      )}
                    >
                      {WEIGHT_LABELS[value]}
                    </span>
                  </div>
                  <Slider
                    aria-labelledby={`label-${cat.id}`}
                    min={0}
                    max={3}
                    step={1}
                    value={[value]}
                    onValueChange={(v) => setWeight(cat.id, first(v) as Weight)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          &ldquo;Must have&rdquo; counts double and rules out areas with none nearby. Highly rated
          restaurants have {HIGHLY_RATED_MIN}+ stars from at least {HIGHLY_RATED_MIN_REVIEWS} reviews.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Deal-breakers
        </h2>

        <div className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span id="label-rent" className="flex items-center gap-2 font-medium">
              <PoundSterling className="size-4 text-muted-foreground" /> Rent for a one-bed
            </span>
            <span className={budget === null ? "text-muted-foreground" : "font-semibold"}>
              {budget === null ? "Any" : `Up to £${budget.toLocaleString("en-GB")}`}
            </span>
          </div>
          <Slider
            aria-labelledby="label-rent"
            min={RENT_MIN}
            max={RENT_MAX}
            step={50}
            value={[budget ?? RENT_MAX]}
            onValueChange={(v) => {
              const next = first(v);
              onChange({ budget: next >= RENT_MAX ? null : next });
            }}
          />
          <p className="text-xs text-muted-foreground">
            Rents are rough estimates for comparing areas. Check live listings before you fall in
            love.
          </p>
        </div>

        <div className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span id="label-commute" className="flex items-center gap-2 font-medium">
              <Bike className="size-4 text-muted-foreground" /> Cycle time
            </span>
            <span className={commuteMax === null ? "text-muted-foreground" : "font-semibold"}>
              {commuteMax === null ? "Any" : `Up to ${commuteMax} min`}
            </span>
          </div>
          <Select
            items={DESTINATION_ITEMS}
            value={commuteTo}
            onValueChange={(value) => value && onChange({ commuteTo: String(value) })}
          >
            <SelectTrigger className="w-full" aria-label="Where you travel to most">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DESTINATION_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Slider
            aria-labelledby="label-commute"
            min={COMMUTE_MIN}
            max={COMMUTE_MAX}
            step={5}
            value={[commuteMax ?? COMMUTE_MAX]}
            onValueChange={(v) => {
              const next = first(v);
              onChange({ commuteMax: next >= COMMUTE_MAX ? null : next });
            }}
          />
          <p className="text-xs text-muted-foreground">
            Routed along real streets and cycle paths at an easy pace, centre to centre.
          </p>
        </div>
      </section>
    </div>
  );
}
