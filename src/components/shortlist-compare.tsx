"use client";

import { Heart, X } from "lucide-react";

import { PersonBadge } from "@/components/person-badge";
import { DESTINATIONS } from "@/lib/areas";
import { CATEGORIES, type Weights } from "@/lib/categories";
import { hasWishes, matchColor, personLabel, type AreaResult, type Person } from "@/lib/scoring";
import { MAX_SHORTLIST } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Props = {
  results: AreaResult[];
  hasCriteria: boolean;
  /** The strongest wish anyone has for each category. */
  weights: Weights;
  people: Person[];
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
};

export function ShortlistCompare({
  results,
  hasCriteria,
  weights,
  people,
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
      <Row label="Rent (approx.)" cols={cols}>
        {results.map((r) => (
          <Cell key={r.area.id} best={several && r.area.rent === best((x) => x.area.rent, true)}>
            £{r.area.rent.toLocaleString("en-GB")}
          </Cell>
        ))}
      </Row>
      {people.map((person, i) => {
        const destination = DESTINATIONS.find((d) => d.id === person.commuteTo) ?? DESTINATIONS[0];
        return (
          <Row
            key={i}
            cols={cols}
            label={
              <>
                {together && <PersonBadge person={person} index={i} />}
                <span className="truncate" title={`Cycle time to ${destination.label}`}>
                  {together ? "Cycle" : "Cycle time"}
                </span>
              </>
            }
          >
            {results.map((r) => (
              <Cell
                key={r.area.id}
                best={several && r.commuteMins[i] === best((x) => x.commuteMins[i], true)}
              >
                {r.commuteMins[i]} min
              </Cell>
            ))}
          </Row>
        );
      })}
      {rows.map((cat) => (
        <Row key={cat.id} label={cat.label} cols={cols} muted={weights[cat.id] === 0}>
          {results.map((r) => {
            const count = r.stats.counts[cat.id];
            return (
              <Cell
                key={r.area.id}
                best={several && count > 0 && count === best((x) => x.stats.counts[cat.id])}
              >
                {count}
              </Cell>
            );
          })}
        </Row>
      ))}
      <p className="pt-2 text-xs text-muted-foreground">
        The best value in each row is highlighted. Tap a name to jump to it on the map.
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

function Cell({ best, children }: { best: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "rounded-md py-0.5 text-center tabular-nums",
        best && "bg-primary/10 font-semibold text-primary",
      )}
    >
      {children}
    </span>
  );
}
