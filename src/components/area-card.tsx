"use client";

import { Bike, ExternalLink, Heart, PoundSterling, X } from "lucide-react";
import { useMemo } from "react";

import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DESTINATIONS } from "@/lib/areas";
import { CATEGORIES, type Weights } from "@/lib/categories";
import {
  byRating,
  formatPlace,
  hasWishes,
  matchColor,
  personLabel,
  placesNear,
  verdict,
  type AreaResult,
  type Person,
  type PlacesData,
} from "@/lib/scoring";
import { cn } from "@/lib/utils";

type Props = {
  result: AreaResult;
  total: number;
  hasCriteria: boolean;
  /** The strongest wish anyone has for each category. */
  weights: Weights;
  people: Person[];
  data: PlacesData;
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
  people,
  data,
  shortlisted,
  onToggleShortlist,
  onClose,
  className,
}: Props) {
  const { area, stats, match, matches, rank, excluded, commuteMins } = result;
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
        names: byRating(placesNear(area, data.categories[cat.id] ?? [], cat.radius))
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
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <div className="flex items-center gap-1.5">
            <PoundSterling className="size-3.5 text-muted-foreground" />
            <dt className="sr-only">Typical one-bed rent</dt>
            <dd>
              about £{area.rent.toLocaleString("en-GB")}
              <span className="text-muted-foreground"> /month</span>
            </dd>
          </div>
          {people.map((person, i) => {
            const destination =
              DESTINATIONS.find((d) => d.id === person.commuteTo) ?? DESTINATIONS[0];
            return (
              <div key={i} className="flex items-center gap-1.5">
                {together ? (
                  <PersonBadge person={person} index={i} />
                ) : (
                  <Bike className="size-3.5 text-muted-foreground" />
                )}
                <dt className="sr-only">
                  {together ? `${personLabel(person, i)}'s cycle time` : "Cycle time"}
                </dt>
                <dd>
                  about {commuteMins[i]} min
                  <span className="text-muted-foreground">
                    {" "}
                    {together && "by bike "}to {destination.label.split(" (")[0]}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border-t px-4 py-3">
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
                      style={{ width: `${stats.strength[cat.id] * 100}%`, background: cat.color }}
                    />
                  </div>
                </div>
                <span className="w-8 text-right font-semibold tabular-nums">{count}</span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-muted-foreground">
          Counts are places within a 10-minute walk of the centre (15 for parks) with at least{" "}
          {data.minReviews} Google reviews. Highly rated restaurants have {data.highlyRatedMin}+
          stars from at least {data.highlyRatedMinReviews} reviews
          {stats.cuisines > 1 ? ` and cover ${stats.cuisines} cuisines` : ""}.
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
