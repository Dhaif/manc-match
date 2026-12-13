"use client";

import { Bike, Footprints, Home, LoaderCircle, Search, ShieldCheck, TrainFront, Trees, TriangleAlert, Volume2, X } from "lucide-react";
import { useMemo, useState } from "react";

import { crimeSentence, roadSentence } from "@/components/area-sections";
import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
import { Button } from "@/components/ui/button";
import { CATEGORIES, formatAmount, type Weights } from "@/lib/categories";
import { checkFlat } from "@/lib/flat";
import type { FlatLookup } from "@/lib/hooks";
import {
  hasWishes,
  matchColor,
  personLabel,
  type AreaResult,
  type Data,
  type Person,
  type Scale,
} from "@/lib/scoring";
import { tidyPostcode } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Props = {
  /** The postcode being checked, without its space, or null. */
  postcode: string | null;
  lookup: FlatLookup;
  data: Data | null;
  scale: Scale | null;
  people: Person[];
  /** The strongest wish anyone has for each category. */
  weights: Weights;
  results: AreaResult[];
  hasCriteria: boolean;
  onPostcode: (postcode: string | null) => void;
  onSelectArea: (id: string) => void;
};

export function FlatChecker({
  postcode,
  lookup,
  data,
  scale,
  people,
  weights,
  results,
  hasCriteria,
  onPostcode,
  onSelectArea,
}: Props) {
  const [draft, setDraft] = useState(postcode ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const { spot, times } = lookup;
  const together = people.length > 1;

  const report = useMemo(
    () => (spot && data && scale ? checkFlat(spot, data, scale, people, results, times) : null),
    [spot, data, scale, people, results, times],
  );
  /** Too little is known about the streets round a far-off flat to put a number on it. */
  const scored = hasCriteria && report !== null && report.coverage >= 35;
  const tooFar = report?.trips.flat().some((trip) => trip.over) ?? false;
  const rows = useMemo(() => [...CATEGORIES].sort((a, b) => weights[b.id] - weights[a.id]), [weights]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const tidy = tidyPostcode(draft);
    if (!tidy) {
      setProblem("That does not look like a full postcode. Try one like M21 9AQ.");
      return;
    }
    setProblem(null);
    onPostcode(tidy);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Found a listing? Put in its postcode to score that exact spot: what is within a walk of
          the front door, the ride to your places, and how close the big roads are.
        </p>
        <form onSubmit={submit} className="flex gap-1.5">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value.toUpperCase().slice(0, 8))}
            placeholder="M21 9AQ"
            aria-label="Postcode of the flat"
            autoCapitalize="characters"
            autoComplete="postal-code"
            className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <Button type="submit" size="lg" disabled={!draft.trim() || lookup.loading}>
            {lookup.loading ? <LoaderCircle className="animate-spin" /> : <Search />} Check
          </Button>
        </form>
        {(problem ?? lookup.error) && (
          <p role="alert" className="text-sm text-destructive">
            {problem ?? lookup.error}
          </p>
        )}
      </div>

      {lookup.loading && (
        <div className="h-40 animate-pulse rounded-2xl bg-muted" aria-label="Looking up the postcode" />
      )}

      {report && (
        <article className="space-y-4 rounded-2xl border bg-card p-4">
          <header className="space-y-3">
            <div className="flex items-start gap-3">
              <div
                className="grid size-14 shrink-0 place-items-center rounded-2xl text-lg font-bold text-white tabular-nums"
                style={{ background: scored ? matchColor(report.match) : "#a8a29e" }}
                aria-label={scored ? `${report.match}% match` : "No score"}
              >
                {scored ? `${report.match}%` : "?"}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="flex items-center gap-1.5 font-heading text-xl leading-tight font-semibold">
                  <Home className="size-4 text-muted-foreground" /> {report.spot.postcode}
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {report.nearest.metres < 100
                    ? `At the centre of ${report.nearest.area.name}`
                    : `${(Math.round(report.nearest.metres / 100) / 10).toLocaleString("en-GB")} km from the centre of ${report.nearest.area.name}`}
                  {scored &&
                    (tooFar ? (
                      <span className="text-destructive"> · ruled out by a cycle limit</span>
                    ) : (
                      <>
                        {" "}
                        · would rank{" "}
                        <span className="font-medium text-foreground">
                          #{report.wouldRank} of {report.outOf}
                        </span>
                      </>
                    ))}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Clear this flat"
                onClick={() => {
                  setDraft("");
                  onPostcode(null);
                }}
              >
                <X />
              </Button>
            </div>

            {together && scored && (
              <dl className="grid grid-cols-2 gap-2">
                {people.map((person, i) => (
                  <div key={i} className="rounded-lg bg-secondary/70 px-2.5 py-1.5">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <PersonBadge person={person} index={i} />
                      <span className="truncate">{personLabel(person, i)}</span>
                    </dt>
                    <dd className="mt-1 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-background">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${hasWishes(person) ? report.matches[i] : 0}%`,
                            background: PERSON_COLORS[i],
                          }}
                        />
                      </span>
                      <span className="w-9 text-right text-sm font-semibold tabular-nums">
                        {hasWishes(person) ? `${report.matches[i]}%` : "–"}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {report.coverage < 90 && (
              <p className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-950">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <span>
                  {report.coverage < 35
                    ? "This flat is outside the areas Manc Match holds, so there is no score, and the counts, green space and roads below miss most of what is near it. The cycle times still hold."
                    : `The places list covers about ${report.coverage}% of the streets within a walk of this flat, so the counts and the score are a minimum. The real figures may be higher.`}
                </span>
              </p>
            )}
          </header>

          <ul className="space-y-1.5 text-sm">
            {report.trips.flatMap((list, i) =>
              list.map((trip) => (
                <li
                  key={`${i}:${trip.pin.label}:${trip.pin.lat}`}
                  className={cn("flex items-center gap-2", trip.over && "text-destructive")}
                >
                  {together ? (
                    <PersonBadge person={people[i]} index={i} />
                  ) : (
                    <Bike className="size-4 text-muted-foreground" />
                  )}
                  <span>
                    <span className="font-medium">{trip.mins} min</span> by bike to {trip.pin.label}
                    {trip.over && ` (limit ${trip.pin.max})`}
                  </span>
                </li>
              )),
            )}
            <li className="flex items-center gap-2">
              <TrainFront className="size-4 text-muted-foreground" />
              {report.stop ? (
                <span>
                  <span className="font-medium">{report.stop.walkMins} min</span> on foot to the
                  nearest tram or train stop, {report.stop.name}
                </span>
              ) : (
                <span>No tram or train stop within 2 km.</span>
              )}
            </li>
          </ul>

          <ul className="space-y-2">
            {rows.map((cat) => {
              const Icon = cat.icon;
              const wanted = weights[cat.id] > 0;
              return (
                <li
                  key={cat.id}
                  className={cn(
                    "grid grid-cols-[1.25rem_1fr_auto] items-center gap-x-2.5 text-sm",
                    !wanted && "opacity-55",
                  )}
                >
                  <Icon className="size-4" style={{ color: cat.color }} />
                  <div>
                    <span className={wanted ? "font-medium" : undefined}>{cat.label}</span>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${report.strength[cat.id] * 100}%`, background: cat.color }}
                      />
                    </div>
                  </div>
                  <span className="min-w-8 text-right font-semibold tabular-nums">
                    {formatAmount(cat.id, report.stats.counts[cat.id])}
                  </span>
                </li>
              );
            })}
          </ul>

          <dl className="space-y-2.5 border-t pt-3 text-sm">
            <div className="grid grid-cols-[1.25rem_1fr] gap-x-2">
              <Volume2 className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <dt className="font-medium">Big roads</dt>
                <dd className="text-muted-foreground">{roadSentence(report.roads)}</dd>
              </div>
            </div>
            <div className="grid grid-cols-[1.25rem_1fr] gap-x-2">
              <Trees className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <dt className="font-medium">Green space</dt>
                <dd className="text-muted-foreground">
                  {report.stats.counts.park === 0
                    ? "No park or wood within a 15-minute walk."
                    : `${report.stats.counts.park} hectares within a 15-minute walk${
                        report.stats.parks.length
                          ? `: ${report.stats.parks
                              .filter((p) => p.reachable >= 0.5)
                              .slice(0, 3)
                              .map((p) => p.name)
                              .join(", ")}`
                          : ""
                      }.`}
                </dd>
              </div>
            </div>
            <div className="grid grid-cols-[1.25rem_1fr] gap-x-2">
              <ShieldCheck className="mt-0.5 size-4 text-muted-foreground" />
              <div>
                <dt className="font-medium">Crime</dt>
                <dd className="text-muted-foreground">
                  {report.calmerThan === null
                    ? "No figure for this neighbourhood: it is outside the ones Manc Match holds."
                    : `${crimeSentence(report.calmerThan)} That is for the few streets around the postcode.`}
                </dd>
              </div>
            </div>
          </dl>

          <div className="flex flex-wrap gap-1.5">
            <Button variant="outline" size="sm" onClick={() => onSelectArea(report.nearest.area.id)}>
              <Footprints /> Open {report.nearest.area.name}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Counts are within a 10-minute walk of the postcode, scored against the best-served of
            the 29 areas. A postcode covers a handful of doors, so this is accurate to the street,
            not the building.
          </p>
        </article>
      )}
    </div>
  );
}
