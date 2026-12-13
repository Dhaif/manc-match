"use client";

import { Heart, X } from "lucide-react";

import { areaCalm } from "@/components/area-sections";
import { PersonBadge } from "@/components/person-badge";
import { CATEGORIES, formatAmount, type Weights } from "@/lib/categories";
import { hasWishes, matchColor, personLabel, type AreaResult, type Person } from "@/lib/scoring";
import { personKey, type Shared } from "@/lib/shared";
import { MAX_SHORTLIST } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Props = {
  results: AreaResult[];
  hasCriteria: boolean;
  /** The strongest wish anyone has for each category. */
  weights: Weights;
  people: Person[];
  shared: Shared;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
};

export function ShortlistCompare({
  results,
  hasCriteria,
  weights,
  people,
  shared,
  onSelect,
  onRemove,
}: Props) {
  if (results.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed p-8 text-center">
        <Heart className="mx-auto mb-3 size-6 text-primary" />
        <p className="font-medium">No favourites yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Open an area on the map and add it to your shortlist. Save up to {MAX_SHORTLIST} and
          compare them side by side here.
        </p>
      </div>
    );
  }

  const best = (pick: (r: AreaResult) => number, lowest = false) => {
    const values = results.map(pick);
    return lowest ? Math.min(...values) : Math.max(...values);
  };
  const cols = { gridTemplateColumns: `7.5rem repeat(${results.length}, minmax(0, 1fr))` };
  const rows = [...CATEGORIES].sort((a, b) => weights[b.id] - weights[a.id]);
  const together = people.length > 1;
  const several = results.length > 1;

  return (
    <div className="space-y-1 text-sm">
      <div className="grid items-end gap-2 pb-2" style={cols}>
        <span />
        {results.map((r) => (
          <div key={r.area.id} className="relative rounded-xl border bg-card p-2 text-center">
            <button
              type="button"
              onClick={() => onRemove(r.area.id)}
              aria-label={`Remove ${r.area.name} from shortlist`}
              className="absolute top-1 right-1 rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
            <button type="button" onClick={() => onSelect(r.area.id)} className="w-full">
              <span
                className="mx-auto mb-1 grid size-10 place-items-center rounded-full text-xs font-bold text-white tabular-nums"
                style={{ background: r.excluded || !hasCriteria ? "#a8a29e" : matchColor(r.match) }}
              >
                {hasCriteria ? `${r.match}%` : "?"}
              </span>
              <span className="block text-xs leading-tight font-semibold">{r.area.name}</span>
            </button>
          </div>
        ))}
      </div>

      {together &&
        hasCriteria &&
        people.map(
          (person, i) =>
            hasWishes(person) && (
              <Row
                key={i}
                cols={cols}
                label={
                  <>
                    <PersonBadge person={person} index={i} />
                    <span className="truncate">{personLabel(person, i)}</span>
                  </>
                }
              >
                {results.map((r) => (
                  <Cell
                    key={r.area.id}
                    best={several && r.matches[i] === best((x) => x.matches[i])}
                  >
                    {r.matches[i]}%
                  </Cell>
                ))}
              </Row>
            ),
        )}
      <Row label={results.some((r) => r.rentIsYours) ? "Rent" : "Rent (approx.)"} cols={cols}>
        {results.map((r) => (
          <Cell key={r.area.id} best={several && r.rent === best((x) => x.rent, true)}>
            £{r.rent.toLocaleString("en-GB")}
            {r.rentIsYours && <span title="Your own figure">*</span>}
          </Cell>
        ))}
      </Row>
      {people.flatMap((person, i) =>
        person.pins.map((pin, j) => (
          <Row
            key={`${i}:${j}`}
            cols={cols}
            label={
              <>
                {together && <PersonBadge person={person} index={i} />}
                <span className="truncate" title={`Cycle time to ${pin.label}`}>
                  To {pin.label}
                </span>
              </>
            }
          >
            {results.map((r) => {
              const trip = r.trips[i][j];
              return (
                <Cell
                  key={r.area.id}
                  best={several && trip.mins === best((x) => x.trips[i][j].mins, true)}
                  bad={trip.over}
                >
                  {trip.mins} min
                </Cell>
              );
            })}
          </Row>
        )),
      )}
      {people.map(
        (person, i) =>
          results.some((r) => shared.visits[personKey(i, r.area.id)]?.score) && (
            <Row
              key={`visit:${i}`}
              cols={cols}
              label={
                <>
                  {together && <PersonBadge person={person} index={i} />}
                  <span className="truncate">After visiting</span>
                </>
              }
            >
              {results.map((r) => {
                const score = shared.visits[personKey(i, r.area.id)]?.score ?? 0;
                return (
                  <Cell
                    key={r.area.id}
                    best={
                      several &&
                      score > 0 &&
                      score === best((x) => shared.visits[personKey(i, x.area.id)]?.score ?? 0)
                    }
                  >
                    {score > 0 ? `${score}★` : "–"}
                  </Cell>
                );
              })}
            </Row>
          ),
      )}
      <Row label="Less crime than" cols={cols}>
        {results.map((r) => {
          const calm = areaCalm(r.area.id);
          return (
            <Cell
              key={r.area.id}
              best={several && calm !== null && calm === best((x) => areaCalm(x.area.id) ?? 0)}
            >
              {calm === null ? "–" : `${calm}%`}
            </Cell>
          );
        })}
      </Row>
      {rows.map((cat) => (
        <Row key={cat.id} label={cat.label} cols={cols} muted={weights[cat.id] === 0}>
          {results.map((r) => {
            const count = r.stats.counts[cat.id];
            return (
              <Cell
                key={r.area.id}
                best={several && count > 0 && count === best((x) => x.stats.counts[cat.id])}
              >
                {formatAmount(cat.id, count)}
              </Cell>
            );
          })}
        </Row>
      ))}
      <p className="pt-2 text-xs text-muted-foreground">
        The best value in each row is highlighted. &ldquo;Less crime than&rdquo; is the share of
        neighbourhoods in England with more recorded crime. Tap a name to jump to it on the map.
      </p>
    </div>
  );
}

function Row({
  label,
  cols,
  muted,
  children,
}: {
  label: React.ReactNode;
  cols: React.CSSProperties;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn("grid items-center gap-2 border-t py-1.5", muted && "opacity-55")}
      style={cols}
    >
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function Cell({
  best,
  bad,
  children,
}: {
  best: boolean;
  /** Over one of the limits that rule an area out. */
  bad?: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "rounded-md py-0.5 text-center tabular-nums",
        best && "bg-primary/10 font-semibold text-primary",
        bad && "text-destructive",
      )}
    >
      {children}
    </span>
  );
}
