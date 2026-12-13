"use client";

import {
  ChevronDown,
  ExternalLink,
  Footprints,
  Pencil,
  Shuffle,
  Star,
  Trees,
  Volume2,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";

import { PersonBadge } from "@/components/person-badge";
import { Button } from "@/components/ui/button";
import { estimatedRent, listingsUrl, type Area, type Beds } from "@/lib/areas";
import { CATEGORY_BY_ID } from "@/lib/categories";
import { planDay } from "@/lib/day";
import { ROAD_WORDS, loudShare, type NearRoad } from "@/lib/geo";
import safety from "@/lib/safety.json";
import {
  personLabel,
  type AreaResult,
  type Data,
  type Extras,
  type Person,
  type Prefs,
  type Scale,
  type Stats,
} from "@/lib/scoring";
import { MAX_NOTE, RENT_CEILING, RENT_FLOOR, personKey, type Op, type Shared } from "@/lib/shared";
import { explain } from "@/lib/why";
import { cn } from "@/lib/utils";

const pounds = (n: number) => `£${n.toLocaleString("en-GB")}`;

/** A heading that opens and closes what is under it. */
export function Section({
  title,
  hint,
  defaultOpen = false,
  children,
}: {
  title: string;
  /** A few words shown beside the title while the section is closed. */
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-xl border">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium transition hover:bg-secondary/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <span className="shrink-0">{title}</span>
          <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-muted-foreground">
            {!open && hint}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
        </button>
      </h3>
      {open && <div className="space-y-2 px-3 pt-1 pb-3 text-sm">{children}</div>}
    </section>
  );
}

/** What rules an area out or holds it down, and what would have to change. */
export function WhyNot({
  result,
  scale,
  prefs,
  extras,
}: {
  result: AreaResult;
  scale: Scale;
  prefs: Prefs;
  extras: Extras;
}) {
  const why = useMemo(() => explain(result, scale, prefs, extras), [result, scale, prefs, extras]);
  if (!why) return null;
  const ruledOut = why.blockers.length > 0;
  return (
    <Section
      // Re-open for each area: what was read for the last one says nothing about this one.
      key={result.area.id}
      title={ruledOut ? "Why it is ruled out" : "Why not higher?"}
      hint={ruledOut ? `${why.blockers.length} deal-breaker${why.blockers.length > 1 ? "s" : ""}` : undefined}
      defaultOpen={ruledOut}
    >
      <ul className="space-y-1.5">
        {why.blockers.map((line) => (
          <li key={line} className="border-l-2 border-destructive/60 pl-2">
            {line}
          </li>
        ))}
        {why.drags.map((line) => (
          <li key={line} className="border-l-2 border-border pl-2">
            {line}
          </li>
        ))}
        {why.nudge && <li className="border-l-2 border-primary/60 pl-2">{why.nudge}</li>}
      </ul>
    </Section>
  );
}

const SAFETY: Record<string, { calmerThan: number }> = safety.areas;

/** Says where a crime figure sits against the rest of England, in one sentence. */
export function crimeSentence(calmerThan: number) {
  return calmerThan >= 50
    ? `Less recorded crime than ${calmerThan}% of neighbourhoods in England.`
    : `More recorded crime than ${100 - calmerThan}% of neighbourhoods in England.`;
}

export const areaCalm = (areaId: string): number | null => SAFETY[areaId]?.calmerThan ?? null;

export function roadSentence(roads: NearRoad[]) {
  if (!roads.length) return "No motorway or A-road within earshot.";
  return roads
    .slice(0, 3)
    .map((road) => `${road.name ?? `A ${ROAD_WORDS[road.cls]}`} is ${Math.round(road.metres / 10) * 10} m away`)
    .join("; ")
    .concat(".");
}

/** Crime, traffic noise and green space: context that is not part of the score. */
export function AroundHere({ area, stats, data }: { area: Area; stats: Stats; data: Data }) {
  const loud = useMemo(() => loudShare(data.geo, area.lat, area.lng, CATEGORY_BY_ID.bakery.radius), [data, area]);
  const calm = areaCalm(area.id);
  const parks = stats.parks.filter((p) => p.reachable >= 1).slice(0, 4);
  return (
    <Section
      title="Around here"
      hint={[calm !== null && (calm >= 50 ? "less crime than most" : "more crime than most"), `${loud.share}% near big roads`]
        .filter(Boolean)
        .join(" · ")}
    >
      <dl className="space-y-2.5">
        {calm !== null && (
          <div className="grid grid-cols-[1.25rem_1fr] gap-x-2">
            <ShieldCheck className="mt-0.5 size-4 text-muted-foreground" />
            <div>
              <dt className="font-medium">Crime</dt>
              <dd className="text-muted-foreground">
                {crimeSentence(calm)}
                {calm < 25 &&
                  " Centres score high because crime there is counted against the few people who live in them."}
              </dd>
            </div>
          </div>
        )}
        <div className="grid grid-cols-[1.25rem_1fr] gap-x-2">
          <Volume2 className="mt-0.5 size-4 text-muted-foreground" />
          <div>
            <dt className="font-medium">Traffic noise</dt>
            <dd className="text-muted-foreground">
              {loud.share === 0
                ? "No street within a 10-minute walk is in earshot of a motorway or A-road."
                : `About ${loud.share}% of the ground within a 10-minute walk is in earshot of a motorway or A-road${
                    loud.roads.length ? `, mostly the ${loud.roads.join(" and the ")}` : ""
                  }.`}
            </dd>
          </div>
        </div>
        <div className="grid grid-cols-[1.25rem_1fr] gap-x-2">
          <Trees className="mt-0.5 size-4 text-muted-foreground" />
          <div>
            <dt className="font-medium">Green space</dt>
            <dd className="text-muted-foreground">
              {stats.counts.park === 0
                ? "No park or wood within a 15-minute walk."
                : `${stats.counts.park} hectares within a 15-minute walk${
                    parks.length ? `: ${parks.map((p) => `${p.name} (${Math.round(p.reachable)} ha)`).join(", ")}` : ""
                  }.`}
            </dd>
          </div>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        Not part of the score. Crime is the crime measure of the English Indices of Deprivation
        2025; roads and parks are from OpenStreetMap.
      </p>
    </Section>
  );
}

/** The rent line: the estimate or your own figure, a way to change it, and live listings. */
export function RentLine({
  result,
  beds,
  budget,
  onSend,
}: {
  result: AreaResult;
  beds: Beds;
  budget: number | null;
  onSend: (op: Op) => void;
}) {
  const { area, rent, rentIsYours } = result;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const value = Number(draft);
  const valid = Number.isFinite(value) && value >= RENT_FLOOR && value <= RENT_CEILING;
  const size = beds === 2 ? "two-bed" : "one-bed";

  if (editing) {
    return (
      <form
        className="space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onSend({ t: "rent", area: area.id, beds, value: Math.round(value) });
          setEditing(false);
        }}
      >
        <label className="flex items-center gap-2 text-sm">
          <span className="shrink-0 text-muted-foreground">Rent you have seen for a {size}: £</span>
          <input
            value={draft}
            autoFocus
            inputMode="numeric"
            onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, "").slice(0, 4))}
            aria-invalid={draft !== "" && !valid}
            className="h-8 w-20 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
        <div className="flex flex-wrap gap-1.5">
          <Button type="submit" size="sm" disabled={!valid}>
            Save
          </Button>
          {rentIsYours && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onSend({ t: "rent", area: area.id, beds, value: null });
                setEditing(false);
              }}
            >
              Back to the estimate ({pounds(estimatedRent(area, beds))})
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
        {draft !== "" && !valid && (
          <p className="text-xs text-destructive">
            Enter a monthly rent between {pounds(RENT_FLOOR)} and {pounds(RENT_CEILING)}.
          </p>
        )}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span>
        {rentIsYours ? "" : "about "}
        <span className="font-medium">{pounds(rent)}</span>
        <span className="text-muted-foreground">
          {" "}
          /month for a {size}
          {rentIsYours && " · your figure"}
        </span>
      </span>
      <button
        type="button"
        onClick={() => {
          setDraft(String(rent));
          setEditing(true);
        }}
        aria-label={`Change the rent for ${area.name}`}
        className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <Pencil className="size-3.5" />
      </button>
      <a
        href={listingsUrl(area, beds, budget)}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
      >
        Live listings <ExternalLink className="size-3" />
      </a>
    </div>
  );
}

function VisitRow({
  person,
  index,
  areaId,
  score,
  note,
  showName,
  onSend,
}: {
  person: Person;
  index: number;
  areaId: string;
  score: number;
  note: string;
  showName: boolean;
  onSend: (op: Op) => void;
}) {
  const [draft, setDraft] = useState(note);
  const name = personLabel(person, index);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {showName && (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 text-sm font-medium">
            <PersonBadge person={person} index={index} />
            <span className="truncate">{name}</span>
          </span>
        )}
        <div className="flex" role="group" aria-label={showName ? `${name}'s score` : "Your score"}>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              aria-pressed={score >= star}
              aria-label={`${star} star${star > 1 ? "s" : ""}`}
              // Tapping the score it already has takes the score away.
              onClick={() =>
                onSend({ t: "visit", person: index, area: areaId, score: score === star ? 0 : star, note: draft.trim() })
              }
              className="rounded p-0.5 transition hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Star className={cn("size-5", score >= star ? "fill-amber-400 text-amber-500" : "text-muted-foreground/50")} />
            </button>
          ))}
        </div>
      </div>
      <textarea
        value={draft}
        rows={2}
        maxLength={MAX_NOTE}
        placeholder={showName ? `What ${name} thought` : "What you thought"}
        aria-label={showName ? `${name}'s note` : "Your note"}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft.trim() !== note) {
            onSend({ t: "visit", person: index, area: areaId, score, note: draft.trim() });
          }
        }}
        className="w-full resize-none rounded-md border bg-background px-2 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
  );
}

/** Stars and a note from each of you, for once you have been to see the place. */
export function VisitLog({
  area,
  people,
  shared,
  synced,
  onSend,
}: {
  area: Area;
  people: Person[];
  shared: Shared;
  /** True when a shared space is on, so both phones see the same notes. */
  synced: boolean;
  onSend: (op: Op) => void;
}) {
  const visits = people.map((_, i) => shared.visits[personKey(i, area.id)]);
  const scores = visits.filter((v) => v && v.score > 0).map((v) => v!.score);
  const noted = visits.filter(Boolean).length;
  return (
    <Section
      title="Been to see it?"
      hint={
        scores.length
          ? `${scores.map((s) => `${s}★`).join(" and ")}`
          : noted
            ? "Note saved"
            : "Score it and leave a note"
      }
    >
      <div className="space-y-3">
        {people.map((person, i) => {
          const visit = visits[i];
          return (
            <VisitRow
              // A note that changed on the other phone replaces what is on screen.
              key={`${area.id}:${i}:${visit?.note ?? ""}`}
              person={person}
              index={i}
              areaId={area.id}
              score={visit?.score ?? 0}
              note={visit?.note ?? ""}
              showName={people.length > 1}
              onSend={onSend}
            />
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {synced
          ? "Saved to your shared space, so you both see it."
          : "Saved on this phone only. Start a shared space in the Play tab to see each other's."}
      </p>
    </Section>
  );
}

/** A day out in the area, built from its best-rated places. */
export function SaturdayPlan({
  area,
  stats,
  data,
  people,
}: {
  area: Area;
  stats: Stats;
  data: Data;
  people: Person[];
}) {
  const [shuffle, setShuffle] = useState(0);
  const plan = useMemo(() => planDay(area, stats, data, people, shuffle), [area, stats, data, people, shuffle]);
  if (!plan) return null;
  return (
    <Section title="Test-drive a Saturday" hint={plan.stops.map((s) => s.what.toLowerCase()).join(", ")}>
      <ol className="space-y-1.5">
        {plan.stops.map((stop) => (
          <li key={stop.what} className="grid grid-cols-[2.75rem_1fr] gap-x-2">
            <span className="text-xs leading-5 text-muted-foreground tabular-nums">{stop.time}</span>
            <span>
              <span className="text-muted-foreground">{stop.what}: </span>
              <span className="font-medium">{stop.name}</span>
              {stop.detail && <span className="text-muted-foreground"> · {stop.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-1.5 pt-1">
        <Button
          size="sm"
          nativeButton={false}
          render={<a href={plan.mapsUrl} target="_blank" rel="noreferrer" />}
        >
          <Footprints /> Walking route
        </Button>
        <Button size="sm" variant="outline" onClick={() => setShuffle((n) => n + 1)}>
          <Shuffle /> Shuffle
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        About {plan.km.toLocaleString("en-GB")} km on foot. Opening hours are not checked, so look
        before you set off.
      </p>
    </Section>
  );
}
