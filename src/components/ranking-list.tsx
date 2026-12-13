"use client";

import { Heart, Star } from "lucide-react";

import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
import { AREAS } from "@/lib/areas";
import { hasWishes, matchColor, personLabel, type AreaResult, type Person } from "@/lib/scoring";
import { personKey, type Shared } from "@/lib/shared";
import { cn } from "@/lib/utils";

const ROW = 60;

type Props = {
  results: AreaResult[];
  hasCriteria: boolean;
  people: Person[];
  selectedId: string | null;
  shortlist: string[];
  shared: Shared;
  onSelect: (id: string) => void;
};

export function RankingList({
  results,
  hasCriteria,
  people,
  selectedId,
  shortlist,
  shared,
  onSelect,
}: Props) {
  /** The average of the scores given after a visit, or null when nobody has scored it. */
  const visitScore = (areaId: string) => {
    const scores = people
      .map((_, i) => shared.visits[personKey(i, areaId)]?.score ?? 0)
      .filter((score) => score > 0);
    return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  };
  const byId = Object.fromEntries(results.map((r) => [r.area.id, r]));
  const inPlay = results.filter((r) => !r.excluded).length;
  // One bar each, but only once both people have said what they want.
  const split = people.length > 1 && people.every(hasWishes);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {!hasCriteria
          ? "Pick at least one thing you care about and the ranking will sort itself."
          : inPlay === 0
            ? "Nothing survives those deal-breakers. Open an area to see what rules it out."
            : `${inPlay} of ${results.length} areas still in the running.`}
      </p>
      {split && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {people.map((person, i) => (
            <span key={i} className="flex items-center gap-1.5">
              <PersonBadge person={person} index={i} />
              {personLabel(person, i)}
            </span>
          ))}
          <span>Ranked by the joint score, shown on the right.</span>
        </p>
      )}

      {/* Rows keep a stable DOM order and slide to their rank, so re-sorting animates. */}
      <ol className="relative" style={{ height: results.length * ROW }}>
        {AREAS.map((area) => {
          const r = byId[area.id];
          const selected = selectedId === area.id;
          const visited = visitScore(area.id);
          return (
            <li
              key={area.id}
              className="absolute inset-x-0 transition-transform duration-500 ease-out"
              style={{ transform: `translateY(${(r.rank - 1) * ROW}px)`, height: ROW }}
            >
              <button
                type="button"
                onClick={() => onSelect(area.id)}
                aria-current={selected}
                className={cn(
                  "flex h-[52px] w-full items-center gap-3 rounded-xl border px-3 text-left transition hover:border-primary/40 hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  selected ? "border-foreground bg-card shadow-sm" : "border-transparent",
                  r.excluded && "opacity-50",
                )}
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums",
                    hasCriteria && !r.excluded && r.rank <= 3
                      ? "text-white"
                      : "bg-muted text-muted-foreground",
                  )}
                  style={
                    hasCriteria && !r.excluded && r.rank <= 3
                      ? { background: matchColor(r.match) }
                      : undefined
                  }
                >
                  {r.excluded ? "–" : r.rank}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                    {area.name}
                    {shortlist.includes(area.id) && (
                      <Heart className="size-3 shrink-0 fill-primary text-primary" />
                    )}
                    {visited !== null && (
                      <span
                        className="flex shrink-0 items-center gap-0.5 text-xs font-normal text-muted-foreground tabular-nums"
                        title="Your score after visiting"
                      >
                        <Star className="size-3 fill-amber-400 text-amber-500" />
                        {Number.isInteger(visited) ? visited : visited.toFixed(1)}
                        <span className="sr-only"> out of 5 after visiting</span>
                      </span>
                    )}
                  </span>
                  {r.excluded ? (
                    <span className="text-xs text-muted-foreground">{r.excluded}</span>
                  ) : split ? (
                    <span className="mt-1 block space-y-0.5">
                      {people.map((person, i) => (
                        <span key={i} className="block h-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(3, r.matches[i])}%`,
                              background: PERSON_COLORS[i],
                            }}
                          />
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${hasCriteria ? Math.max(3, r.match) : 0}%`,
                          background: matchColor(r.match),
                        }}
                      />
                    </span>
                  )}
                </span>
                {hasCriteria && !r.excluded && (
                  <span className="w-10 text-right text-sm font-semibold tabular-nums">
                    {r.match}%
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
