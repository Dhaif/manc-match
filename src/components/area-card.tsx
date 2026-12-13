"use client";

import { Bike, ExternalLink, Heart, X } from "lucide-react";
import { useMemo } from "react";

import { AroundHere, RentLine, SaturdayPlan, VisitLog, WhyNot } from "@/components/area-sections";
import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CATEGORIES, formatAmount, type Weights } from "@/lib/categories";
import {
  byRating,
  formatPlace,
  hasWishes,
  matchColor,
  personLabel,
  placesNear,
  verdict,
  type AreaResult,
  type Data,
  type Extras,
  type Prefs,
  type Scale,
} from "@/lib/scoring";
import type { Op, Shared } from "@/lib/shared";
import { cn } from "@/lib/utils";

type Props = {
  result: AreaResult;
  total: number;
  hasCriteria: boolean;
  /** The strongest wish anyone has for each category. */
  weights: Weights;
  prefs: Prefs;
  data: Data;
  scale: Scale;
  extras: Extras;
  shared: Shared;
  /** True when a shared space is on. */
  synced: boolean;
  onSend: (op: Op) => void;
  shortlisted: boolean;
  onToggleShortlist: () => void;
  onClose: () => void;
  className?: string;
};

export function AreaCard({
  result,
  total,
  hasCriteria,
  weights,
  prefs,
  data,
  scale,
  extras,
  shared,
  synced,
  onSend,
  shortlisted,
  onToggleShortlist,
  onClose,
  className,
}: Props) {
  const { area, stats, strength, match, matches, rank, excluded, trips } = result;
  const { people, beds, budget } = prefs;
  const cuisineCount = Object.keys(stats.byCuisine).length;
  const together = people.length > 1;
  const summary = verdict(matches, people);

  // Wanted categories first, strongest wish at the top.
  const rows = useMemo(
    () => [...CATEGORIES].sort((a, b) => weights[b.id] - weights[a.id]),
    [weights],
  );

  const picks = useMemo(() => {
    const wanted = rows.filter((c) => weights[c.id] > 0).slice(0, 3);
    return wanted
      .map((cat) => ({
        cat,
        names: byRating(placesNear(area, data.places.categories[cat.id] ?? [], cat.radius))
          .slice(0, 4)
          .map((place) => formatPlace(place)),
      }))
      .filter((p) => p.names.length > 0);
  }, [rows, weights, area, data]);

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `highly rated restaurants in ${area.name}, Manchester`,
  )}`;

  return (
    <article
      className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xl", className)}
    >
      <header className="relative space-y-2 p-4 pb-3">
        <div className="flex items-start gap-3">
          <div
            className="grid size-14 shrink-0 place-items-center rounded-2xl text-lg font-bold text-white tabular-nums"
            style={{ background: excluded || !hasCriteria ? "#a8a29e" : matchColor(match) }}
            aria-label={
              !hasCriteria ? "No criteria set" : together ? `${match}% joint match` : `${match}% match`
            }
          >
            {hasCriteria ? `${match}%` : "?"}
          </div>
          <div className="min-w-0 flex-1 pr-7">
            <h2 className="font-heading text-xl leading-tight font-semibold">{area.name}</h2>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {excluded ? (
                <Badge variant="destructive">{excluded}</Badge>
              ) : hasCriteria ? (
                <Badge variant="secondary">
                  #{rank} of {total}
                </Badge>
              ) : null}
              {summary && <Badge variant="outline">{summary}</Badge>}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close area details"
            className="absolute top-3 right-3"
          >
            <X />
          </Button>
        </div>
        {together && hasCriteria && (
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
                      className="block h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${hasWishes(person) ? matches[i] : 0}%`,
                        background: PERSON_COLORS[i],
                      }}
                    />
                  </span>
                  <span className="w-9 text-right text-sm font-semibold tabular-nums">
                    {hasWishes(person) ? `${matches[i]}%` : "–"}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className="text-sm text-muted-foreground">{area.tagline}</p>
        <RentLine key={`${area.id}:${beds}`} result={result} beds={beds} budget={budget} onSend={onSend} />
        {trips.some((list) => list.length > 0) && (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label="Cycle times">
            {trips.flatMap((list, i) =>
              list.map((trip) => (
                <li
                  key={`${i}:${trip.pin.label}:${trip.pin.lat}`}
                  className={cn("flex items-center gap-1.5", trip.over && "text-destructive")}
                >
                  {together ? (
                    <PersonBadge person={people[i]} index={i} />
                  ) : (
                    <Bike className="size-3.5 text-muted-foreground" />
                  )}
                  <span>
                    <span className="sr-only">
                      {together ? `${personLabel(people[i], i)} by bike: ` : "By bike: "}
                    </span>
                    {trip.mins} min
                    <span className={trip.over ? undefined : "text-muted-foreground"}>
                      {" "}
                      to {trip.pin.label}
                      {trip.over && ` (limit ${trip.pin.max})`}
                    </span>
                  </span>
                </li>
              )),
            )}
          </ul>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border-t px-4 py-3">
        {hasCriteria && <WhyNot result={result} scale={scale} prefs={prefs} extras={extras} />}
        <ul className="space-y-2">
          {rows.map((cat) => {
            const Icon = cat.icon;
            const wanted = weights[cat.id] > 0;
            const count = stats.counts[cat.id];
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
                  <div className="flex justify-between gap-2">
                    <span className={cn("flex items-center gap-1.5", wanted && "font-medium")}>
                      {cat.label}
                      {together &&
                        people.map(
                          (person, i) =>
                            person.weights[cat.id] > 0 && (
                              <PersonBadge key={i} person={person} index={i} className="size-3.5 text-[8px]" />
                            ),
                        )}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${strength[cat.id] * 100}%`, background: cat.color }}
                    />
                  </div>
                </div>
                <span className="min-w-8 text-right font-semibold tabular-nums">
                  {formatAmount(cat.id, count)}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Counts are places within a 10-minute walk of the centre with at least{" "}
          {data.places.minReviews} Google reviews. Green space is hectares of park and woodland
          within a 15-minute walk. Highly rated restaurants have {data.places.highlyRatedMin}+ stars
          from at least {data.places.highlyRatedMinReviews} reviews
          {cuisineCount > 1 ? ` and cover ${cuisineCount} cuisines` : ""}.
        </p>

        {picks.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              On the doorstep
            </h3>
            {picks.map(({ cat, names }) => (
              <p key={cat.id} className="text-sm">
                <span className="font-medium" style={{ color: cat.color }}>
                  {cat.label}:
                </span>{" "}
                {names.join(", ")}
              </p>
            ))}
          </div>
        )}

        <div className="space-y-2">
          <AroundHere area={area} stats={stats} data={data} />
          <SaturdayPlan area={area} stats={stats} data={data} people={people} />
          <VisitLog
            area={area}
            people={people}
            shared={shared}
            synced={synced}
            onSend={onSend}
          />
        </div>
      </div>

      <footer className="flex gap-2 border-t p-3">
        <Button
          className="flex-1"
          variant={shortlisted ? "secondary" : "default"}
          onClick={onToggleShortlist}
        >
          <Heart className={shortlisted ? "fill-primary text-primary" : undefined} />
          {shortlisted ? "On your shortlist" : "Add to shortlist"}
        </Button>
        <Button
          variant="outline"
          nativeButton={false}
          render={<a href={mapsUrl} target="_blank" rel="noreferrer" />}
        >
          Ratings <ExternalLink />
        </Button>
      </footer>
    </article>
  );
}
