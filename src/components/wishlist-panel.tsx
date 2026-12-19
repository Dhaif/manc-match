"use client";

import { EyeOff, PoundSterling, RotateCcw, User, Users } from "lucide-react";

import { AskBox } from "@/components/ask-box";
import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
import { PinsEditor } from "@/components/pins-editor";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { RENT_RANGE, type Beds } from "@/lib/areas";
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
import {
  FAVOURITE_COUNTS_AS,
  MAX_CUISINES,
  hasWishes,
  personLabel,
  type Person,
  type PinTimes,
  type Prefs,
} from "@/lib/scoring";
import { MAX_NAME } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Props = {
  prefs: Prefs;
  /** Whose wishlist the sliders show, as an index into `prefs.people`. */
  editing: number;
  /** The name of whoever sealed their wishlist for a blind round, or null outside one. */
  blindWith: string | null;
  /** Cuisines there are enough restaurants of to be worth picking. */
  cuisines: { name: string; count: number }[];
  times: PinTimes;
  /** True while the map is waiting for a tap to place a pin. */
  picking: boolean;
  onPerson: (index: number, patch: Partial<Person>) => void;
  onBudget: (budget: number | null) => void;
  onBeds: (beds: Beds) => void;
  onEditing: (index: number) => void;
  onTogether: (on: boolean) => void;
  onPick: (on: boolean) => void;
  onReveal: () => void;
};

const first = (value: number | readonly number[]) =>
  typeof value === "number" ? value : value[0];

function presetWeights(weights: Partial<Weights>): Weights {
  return { ...emptyWeights(), ...weights };
}

const MODES = [
  { together: false, label: "Just me", icon: User },
  { together: true, label: "Two of us", icon: Users },
];

const BEDS: { beds: Beds; label: string }[] = [
  { beds: 1, label: "One-bed" },
  { beds: 2, label: "Two-bed" },
];

export function WishlistPanel({
  prefs,
  editing,
  blindWith,
  cuisines,
  times,
  picking,
  onPerson,
  onBudget,
  onBeds,
  onEditing,
  onTogether,
  onPick,
  onReveal,
}: Props) {
  const { people, budget, beds } = prefs;
  const range = RENT_RANGE[beds];
  const together = people.length > 1;
  const index = Math.min(editing, people.length - 1);
  const person = people[index];
  const other = together ? people[1 - index] : null;
  const { weights } = person;
  const name = personLabel(person, index);

  const activePreset = PRESETS.find((p) => {
    const target = presetWeights(p.weights);
    return CATEGORY_IDS.every((id) => target[id] === weights[id]);
  });
  const anyActive = hasWishes(person);

  const setWeights = (next: Weights) => onPerson(index, { weights: next });
  const setWeight = (id: CategoryId, value: Weight) => setWeights({ ...weights, [id]: value });
  const toggleCuisine = (cuisine: string) =>
    onPerson(index, {
      cuisines: person.cuisines.includes(cuisine)
        ? person.cuisines.filter((c) => c !== cuisine)
        : [...person.cuisines, cuisine].slice(0, MAX_CUISINES),
    });

  return (
    <div className="space-y-7">
      <AskBox
        person={person}
        beds={beds}
        onPerson={(patch) => onPerson(index, patch)}
        onBudget={onBudget}
        onBeds={onBeds}
      />
      <section className="space-y-3">
        {blindWith !== null ? (
          <div className="space-y-2.5 rounded-xl border border-primary/40 bg-primary/5 p-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <EyeOff className="size-4 text-primary" /> Blind round with {blindWith}
            </p>
            <p className="text-sm text-muted-foreground">
              {blindWith} has filled in a wishlist and sealed it. Fill in yours without seeing
              theirs. The map follows you alone until you reveal.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <span className="shrink-0 text-muted-foreground">Your name</span>
              <input
                value={person.name}
                maxLength={MAX_NAME}
                placeholder="So the scores can be told apart"
                onChange={(event) => onPerson(index, { name: event.target.value })}
                className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </label>
            <Button className="w-full" disabled={!anyActive} onClick={onReveal}>
              Reveal both wishlists
            </Button>
            {!anyActive && (
              <p className="text-xs text-muted-foreground">
                Pick at least one thing you care about first.
              </p>
            )}
          </div>
        ) : (
          <div
            className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1"
            role="group"
            aria-label="Who is choosing"
          >
            {MODES.map((mode) => {
              const Icon = mode.icon;
              const active = mode.together === together;
              return (
                <button
                  key={mode.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTogether(mode.together)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    active ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" /> {mode.label}
                </button>
              );
            })}
          </div>
        )}

        {together && (
          <div className="space-y-2.5 rounded-xl border bg-card p-3">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Whose wishlist to edit">
              {people.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  aria-pressed={i === index}
                  onClick={() => onEditing(i)}
                  className={cn(
                    "flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    i === index
                      ? "bg-secondary font-semibold"
                      : "text-muted-foreground hover:bg-secondary/60",
                  )}
                  style={i === index ? { borderColor: PERSON_COLORS[i] } : undefined}
                >
                  <PersonBadge person={p} index={i} className="size-5 text-[10px]" />
                  <span className="min-w-0 flex-1 truncate">{personLabel(p, i)}</span>
                  <span className="shrink-0 text-xs font-normal text-muted-foreground">
                    {hasWishes(p)
                      ? `${CATEGORY_IDS.filter((id) => p.weights[id] > 0).length} picked`
                      : "Empty"}
                  </span>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <span className="shrink-0 text-muted-foreground">Name</span>
              <input
                value={person.name}
                maxLength={MAX_NAME}
                placeholder={name}
                onChange={(event) => onPerson(index, { name: event.target.value })}
                className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {other && !hasWishes(other)
                ? `${personLabel(other, 1 - index)} has not picked anything yet, so the map follows ${name} alone.`
                : !anyActive
                  ? `Pick what matters to ${name} and the map will weigh you both.`
                  : "The map shows a joint score that leans towards whoever is less happy, so somewhere you both like comes out on top."}
            </p>
          </div>
        )}
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {together ? `Start ${name} with a vibe` : "Start with a vibe"}
        </h2>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.blurb}
              aria-pressed={activePreset?.id === preset.id}
              onClick={() => setWeights(presetWeights(preset.weights))}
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
            {together ? `What matters to ${name}` : "What matters to you"}
          </h2>
          <Button
            variant="ghost"
            size="xs"
            disabled={!anyActive}
            onClick={() => setWeights(emptyWeights())}
          >
            <RotateCcw /> Clear
          </Button>
        </div>

        <ul className="space-y-1">
          {CATEGORIES.map((cat) => {
            const value = weights[cat.id];
            const theirs = other?.weights[cat.id] ?? 0;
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
                  {other && theirs > 0 && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <PersonBadge person={other} index={1 - index} />
                      {personLabel(other, 1 - index)}: {WEIGHT_LABELS[theirs as Weight].toLowerCase()}
                    </p>
                  )}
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

      {cuisines.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {together ? `${name}'s favourite food` : "Favourite food"}
            </h2>
            <span className="text-xs text-muted-foreground">
              {person.cuisines.length ? `${person.cuisines.length} of ${MAX_CUISINES}` : "Optional"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cuisines.map((cuisine) => {
              const picked = person.cuisines.includes(cuisine.name);
              return (
                <button
                  key={cuisine.name}
                  type="button"
                  aria-pressed={picked}
                  disabled={!picked && person.cuisines.length >= MAX_CUISINES}
                  onClick={() => toggleCuisine(cuisine.name)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-40",
                    picked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:border-primary/50",
                  )}
                >
                  {cuisine.name}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {weights.restaurant > 0
              ? `A restaurant of a favourite kind counts as ${FAVOURITE_COUNTS_AS} when areas are scored.`
              : `Turn on "Highly rated restaurants" above and a restaurant of a favourite kind will count as ${FAVOURITE_COUNTS_AS}.`}{" "}
            Lunch on a planned Saturday goes to one too.
          </p>
        </section>
      )}

      <section className="space-y-4">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Deal-breakers
        </h2>

        <div className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span id="label-rent" className="flex items-center gap-2 font-medium">
              <PoundSterling className="size-4 text-muted-foreground" /> Rent
            </span>
            <span className={budget === null ? "text-muted-foreground" : "font-semibold"}>
              {budget === null ? "Any" : `Up to £${budget.toLocaleString("en-GB")}`}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1" role="group" aria-label="Size of flat">
            {BEDS.map((option) => (
              <button
                key={option.beds}
                type="button"
                aria-pressed={option.beds === beds}
                onClick={() => onBeds(option.beds)}
                className={cn(
                  "rounded-full px-3 py-1 text-sm font-medium transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  option.beds === beds ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Slider
            aria-labelledby="label-rent"
            min={range.min}
            max={range.max}
            step={50}
            value={[budget ?? range.max]}
            onValueChange={(v) => {
              const next = first(v);
              onBudget(next >= range.max ? null : next);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {together && "One rent for you both. "}
            {beds === 2
              ? "Two-bed rents are the one-bed estimates scaled by each council's official figures."
              : "Rents are rough estimates for comparing areas."}{" "}
            Open an area to see live listings or put in a figure you have seen.
          </p>
        </div>

        <PinsEditor
          pins={person.pins}
          index={index}
          title={together ? `Where ${name} cycles to` : "Where you cycle to"}
          times={times}
          picking={picking}
          onChange={(pins) => onPerson(index, { pins })}
          onPick={onPick}
        />
        {other && (
          <p className="text-xs text-muted-foreground">
            {personLabel(other, 1 - index)} keeps their own list of places on their wishlist.
          </p>
        )}
      </section>
    </div>
  );
}
