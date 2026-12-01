"use client";

import { Bike, ExternalLink, Heart, PoundSterling, X } from "lucide-react";
import { useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DESTINATIONS } from "@/lib/areas";
import { CATEGORIES, type Weights } from "@/lib/categories";
import {
  byRating,
  formatPlace,
  matchColor,
  placesNear,
  type AreaResult,
  type PlacesData,
} from "@/lib/scoring";
import { cn } from "@/lib/utils";

type Props = {
  result: AreaResult;
  total: number;
  hasCriteria: boolean;
  weights: Weights;
  commuteTo: string;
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
  commuteTo,
  data,
  shortlisted,
  onToggleShortlist,
  onClose,
  className,
}: Props) {
  const { area, stats, match, rank, excluded, commuteMins } = result;
  const destination = DESTINATIONS.find((d) => d.id === commuteTo) ?? DESTINATIONS[0];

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
            aria-label={hasCriteria ? `${match}% match` : "No criteria set"}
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
          <div className="flex items-center gap-1.5">
            <Bike className="size-3.5 text-muted-foreground" />
            <dt className="sr-only">Cycle time</dt>
            <dd>
              about {commuteMins} min
              <span className="text-muted-foreground"> to {destination.label.split(" (")[0]}</span>
            </dd>
          </div>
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
                    <span className={wanted ? "font-medium" : undefined}>{cat.label}</span>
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
