"use client";

import { Bike, PoundSterling, RotateCcw, User, Users } from "lucide-react";

import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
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
import { hasWishes, personLabel, type Person, type Prefs } from "@/lib/scoring";
import { MAX_NAME } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Props = {
  prefs: Prefs;
  /** Whose wishlist the sliders show, as an index into `prefs.people`. */
  editing: number;
  onPerson: (index: number, patch: Partial<Person>) => void;
  onBudget: (budget: number | null) => void;
  onEditing: (index: number) => void;
  onTogether: (on: boolean) => void;
};

const first = (value: number | readonly number[]) =>
  typeof value === "number" ? value : value[0];

const DESTINATION_ITEMS = DESTINATIONS.map((d) => ({ value: d.id, label: d.label }));

function presetWeights(weights: Partial<Weights>): Weights {
  return { ...emptyWeights(), ...weights };
}

const MODES = [
  { together: false, label: "Just me", icon: User },
  { together: true, label: "Two of us", icon: Users },
];

export function WishlistPanel({ prefs, editing, onPerson, onBudget, onEditing, onTogether }: Props) {
  const { people, budget } = prefs;
  const together = people.length > 1;
  const index = Math.min(editing, people.length - 1);
  const person = people[index];
  const other = together ? people[1 - index] : null;
  const { weights, commuteMax, commuteTo } = person;
  const name = personLabel(person, index);

  const activePreset = PRESETS.find((p) => {
    const target = presetWeights(p.weights);
    return CATEGORY_IDS.every((id) => target[id] === weights[id]);
  });
  const anyActive = hasWishes(person);

  const setWeights = (next: Weights) => onPerson(index, { weights: next });
  const setWeight = (id: CategoryId, value: Weight) => setWeights({ ...weights, [id]: value });

  return (
    <div className="space-y-7">
      <section className="space-y-3">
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
              onBudget(next >= RENT_MAX ? null : next);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {together && "One rent for you both. "}
            Rents are rough estimates for comparing areas. Check live listings before you fall in
            love.
          </p>
        </div>

        <div className="space-y-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span id="label-commute" className="flex items-center gap-2 font-medium">
              {together ? (
                <PersonBadge person={person} index={index} />
              ) : (
                <Bike className="size-4 text-muted-foreground" />
              )}
              {together ? `${name}'s cycle time` : "Cycle time"}
            </span>
            <span className={commuteMax === null ? "text-muted-foreground" : "font-semibold"}>
              {commuteMax === null ? "Any" : `Up to ${commuteMax} min`}
            </span>
          </div>
          <Select
            items={DESTINATION_ITEMS}
            value={commuteTo}
            onValueChange={(value) => value && onPerson(index, { commuteTo: String(value) })}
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
              onPerson(index, { commuteMax: next >= COMMUTE_MAX ? null : next });
            }}
          />
          <p className="text-xs text-muted-foreground">
            Routed along real streets and cycle paths at an easy pace, centre to centre.
            {other && ` ${personLabel(other, 1 - index)} sets their own on their wishlist.`}
          </p>
        </div>
      </section>
    </div>
  );
}
