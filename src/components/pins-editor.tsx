"use client";

import { Bike, LoaderCircle, MapPin, MousePointerClick, Plus, Search, X } from "lucide-react";
import { useState } from "react";

import { PERSON_COLORS } from "@/components/person-badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { COMMUTE_MAX, COMMUTE_MIN, DESTINATIONS } from "@/lib/areas";
import { findPlace } from "@/lib/lookup";
import { MAX_PINS, pinKey, presetPin, type Pin, type PinTimes } from "@/lib/scoring";
import { MAX_PIN_LABEL, cleanPinLabel } from "@/lib/url-state";

type Props = {
  pins: Pin[];
  /** The person's place in the pair, for their colour. */
  index: number;
  /** "Where you cycle to", or "Where Hazel cycles to". */
  title: string;
  times: PinTimes;
  /** True while the map is waiting for a tap to place this person's pin. */
  picking: boolean;
  onChange: (pins: Pin[]) => void;
  onPick: (on: boolean) => void;
};

const first = (value: number | readonly number[]) =>
  typeof value === "number" ? value : value[0];

export function PinsEditor({ pins, index, title, times, picking, onChange, onPick }: Props) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const full = pins.length >= MAX_PINS;
  const unused = DESTINATIONS.filter((d) => !pins.some((p) => p.preset === d.id));
  const update = (at: number, patch: Partial<Pin>) =>
    onChange(pins.map((pin, i) => (i === at ? { ...pin, ...patch } : pin)));

  const add = (pin: Pin) => {
    if (pins.some((p) => pinKey(p) === pinKey(pin))) {
      setProblem(`${pin.label} is already on the list.`);
      return;
    }
    onChange([...pins, pin]);
    setAdding(false);
    setQuery("");
    setProblem(null);
  };

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim() || searching) return;
    setSearching(true);
    setProblem(null);
    try {
      const found = await findPlace(query);
      add({ label: cleanPinLabel(found.label) || "Pin", lat: found.lat, lng: found.lng, max: null });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "That search did not work. Try again.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Bike className="size-4 text-muted-foreground" /> {title}
        </span>
        <span className="text-xs text-muted-foreground">
          {pins.length} of {MAX_PINS}
        </span>
      </div>

      {pins.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nowhere yet. Add work, the climbing wall or a friend&apos;s house, and areas will be
          judged on the ride there.
        </p>
      )}

      <ul className="space-y-2">
        {pins.map((pin, i) => {
          const routed = pin.preset || times[pinKey(pin)];
          return (
            <li key={pinKey(pin)} className="space-y-1.5 rounded-lg bg-secondary/60 p-2">
              <div className="flex items-center gap-2">
                <MapPin className="size-4 shrink-0" style={{ color: PERSON_COLORS[index] }} />
                {pin.preset ? (
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{pin.label}</span>
                ) : (
                  <input
                    value={pin.label}
                    maxLength={MAX_PIN_LABEL}
                    aria-label="Name of this place"
                    onChange={(event) => update(i, { label: event.target.value.replace(/[~|]/g, "") })}
                    onBlur={() => update(i, { label: cleanPinLabel(pin.label) || "Pin" })}
                    className="h-7 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                )}
                <span className={pin.max === null ? "text-xs text-muted-foreground" : "text-xs font-semibold"}>
                  {pin.max === null ? "Any time" : `Up to ${pin.max} min`}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(pins.filter((_, at) => at !== i))}
                  aria-label={`Remove ${pin.label}`}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <Slider
                aria-label={`Longest ride to ${pin.label}, in minutes`}
                min={COMMUTE_MIN}
                max={COMMUTE_MAX}
                step={5}
                value={[pin.max ?? COMMUTE_MAX]}
                onValueChange={(v) => {
                  const next = first(v);
                  update(i, { max: next >= COMMUTE_MAX ? null : next });
                }}
              />
              {!routed && (
                <p className="text-xs text-muted-foreground">
                  Working out routes. Times are estimates until they arrive.
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {picking ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-primary/60 bg-primary/5 px-2.5 py-2 text-sm">
          <span className="flex items-center gap-2">
            <MousePointerClick className="size-4 text-primary" /> Tap the map where you go.
          </span>
          <Button variant="ghost" size="xs" onClick={() => onPick(false)}>
            Cancel
          </Button>
        </div>
      ) : adding ? (
        <div className="space-y-2 rounded-lg border border-dashed p-2">
          <form onSubmit={search} className="flex gap-1.5">
            <input
              value={query}
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Postcode or place name"
              aria-label="Postcode or place name"
              className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <Button type="submit" variant="outline" disabled={!query.trim() || searching}>
              {searching ? <LoaderCircle className="animate-spin" /> : <Search />} Find
            </Button>
          </form>
          {problem && (
            <p role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                onPick(true);
              }}
              className="flex items-center gap-1 rounded-full border border-primary/50 bg-background px-2.5 py-1 text-xs font-medium text-primary transition hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <MousePointerClick className="size-3" /> Tap the map
            </button>
            {unused.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => add(presetPin(d.id))}
                className="rounded-full border bg-background px-2.5 py-1 text-xs font-medium transition hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {d.label.split(" (")[0]}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setAdding(false);
              setProblem(null);
            }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        !full && (
          <Button variant="outline" size="sm" className="w-full" onClick={() => setAdding(true)}>
            <Plus /> Add a place
          </Button>
        )
      )}

      <p className="text-xs text-muted-foreground">
        Routed along real streets and cycle paths at an easy pace, from each area&apos;s centre. An
        area is ruled out if any ride is over its limit.
      </p>
    </div>
  );
}
