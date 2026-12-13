"use client";

import confetti from "canvas-confetti";
import {
  Check,
  CloudOff,
  EyeOff,
  Heart,
  Link2,
  LoaderCircle,
  Meh,
  RotateCcw,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { areaCalm } from "@/components/area-sections";
import { PERSON_COLORS, PersonBadge } from "@/components/person-badge";
import { Button } from "@/components/ui/button";
import { AREAS, estimatedRent, type Area } from "@/lib/areas";
import { CATEGORY_BY_ID, type CategoryId } from "@/lib/categories";
import { deck, reveal, surprises, swipeSummary } from "@/lib/play";
import {
  byRating,
  hasWishes,
  personLabel,
  placesNear,
  rankAreas,
  rentKey,
  type AreaResult,
  type Data,
  type Extras,
  type Person,
  type Prefs,
  type Scale,
} from "@/lib/scoring";
import { personKey, type Op, type Shared, type Swipe } from "@/lib/shared";
import type { ShareStatus } from "@/lib/shared-store";
import { cn } from "@/lib/utils";

const labels = (ids: CategoryId[]) => ids.map((id) => CATEGORY_BY_ID[id].label.toLowerCase()).join(", ");

// ---------- shared space ----------

const STATUS: Record<ShareStatus, string> = {
  local: "",
  loading: "Fetching the latest…",
  synced: "Up to date on both phones.",
  saving: "Saving…",
  offline: "Offline. Changes are kept here and sent when you are back.",
  missing: "This shared space no longer exists. Start a new one to carry on.",
};

export function SharedSpace({
  room,
  status,
  starting,
  onStart,
  onCopy,
  onLeave,
}: {
  room: string | null;
  status: ShareStatus;
  starting: boolean;
  onStart: () => void;
  onCopy: () => void;
  onLeave: () => void;
}) {
  return (
    <section className="space-y-2 rounded-xl border bg-card p-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Users className="size-4 text-primary" /> Shared space
        {room && status === "saving" && <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" />}
        {room && status === "synced" && <Check className="size-3.5 text-emerald-600" />}
        {room && (status === "offline" || status === "missing") && (
          <CloudOff className="size-3.5 text-amber-600" />
        )}
      </h2>
      {room ? (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Visit scores, notes, swipes and the rents you type in are shared between everyone who
            has the link. {STATUS[status]}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={onCopy}>
              <Link2 /> Copy the link
            </Button>
            <Button size="sm" variant="outline" onClick={onLeave}>
              Leave
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Anyone with the link can read and change what is in it, so only send it to each other.
            Leaving keeps a copy on this phone.
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Visit scores, notes, swipes and rents are saved on this phone only. Start a shared
            space and send the link, and you both see the same ones.
          </p>
          <Button size="sm" onClick={onStart} disabled={starting}>
            {starting ? <LoaderCircle className="animate-spin" /> : <Users />} Start a shared space
          </Button>
        </>
      )}
    </section>
  );
}

// ---------- blind round ----------

export function BlindRound({
  people,
  editing,
  onInvite,
}: {
  people: Person[];
  editing: number;
  onInvite: (index: number) => void;
}) {
  const index = Math.min(editing, people.length - 1);
  const person = people[index];
  const ready = hasWishes(person);
  return (
    <section className="space-y-2 rounded-xl border bg-card p-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <EyeOff className="size-4 text-primary" /> Blind round
      </h2>
      <p className="text-sm text-muted-foreground">
        Send a link with {people.length > 1 ? `${personLabel(person, index)}'s` : "your"} wishlist
        sealed inside. They fill in theirs without seeing it, tap Reveal, and you find out how
        well you agree and where you both fit.
      </p>
      <Button size="sm" onClick={() => onInvite(index)} disabled={!ready}>
        <Link2 /> Copy the blind link
      </Button>
      {!ready && (
        <p className="text-xs text-muted-foreground">
          Pick at least one thing on the Wishlist tab first.
        </p>
      )}
    </section>
  );
}

export function RevealPanel({
  prefs,
  scale,
  extras,
  results,
  onSelect,
  onCopy,
  onDone,
}: {
  prefs: Prefs;
  scale: Scale;
  extras: Extras;
  results: AreaResult[];
  onSelect: (id: string) => void;
  onCopy: () => void;
  onDone: () => void;
}) {
  const { people } = prefs;
  const found = useMemo(() => reveal(people, scale, prefs, extras, results), [people, scale, prefs, extras, results]);
  if (!found) return null;
  const names = people.map(personLabel);
  const sameFavourite =
    found.favourites[0] && found.favourites[0].area.id === found.favourites[1]?.area.id;

  return (
    <section className="space-y-3 rounded-2xl border border-primary/40 bg-primary/5 p-4">
      <header>
        <p className="text-xs font-semibold tracking-wide text-primary uppercase">The reveal</p>
        <h2 className="font-heading text-2xl leading-tight font-semibold">
          {names[0]} and {names[1]} agree on {found.agreement}%
        </h2>
      </header>

      <dl className="space-y-1.5 text-sm">
        <div>
          <dt className="inline font-medium">You both want: </dt>
          <dd className="inline text-muted-foreground">{labels(found.both) || "nothing in common yet"}.</dd>
        </div>
        {found.only.map(
          (ids, i) =>
            ids.length > 0 && (
              <div key={i}>
                <dt className="inline font-medium">
                  <PersonBadge person={people[i]} index={i} className="mr-1 align-[-2px]" />
                  Only {names[i]}:{" "}
                </dt>
                <dd className="inline text-muted-foreground">{labels(ids)}.</dd>
              </div>
            ),
        )}
      </dl>

      <div className="grid grid-cols-2 gap-2">
        {found.favourites.map((favourite, i) => (
          <button
            key={i}
            type="button"
            disabled={!favourite}
            onClick={() => favourite && onSelect(favourite.area.id)}
            className="rounded-xl border bg-card p-2.5 text-left transition hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <PersonBadge person={people[i]} index={i} />
              <span className="truncate">{names[i]} alone</span>
            </span>
            <span className="mt-0.5 block truncate text-sm font-semibold">
              {favourite ? favourite.area.name : "Nothing fits"}
            </span>
          </button>
        ))}
      </div>
      {sameFavourite && (
        <p className="text-sm font-medium">You would each pick the same place on your own.</p>
      )}

      <div className="space-y-1.5">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Best for you both
        </h3>
        {found.joint.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nothing survives both sets of deal-breakers. Open an area to see what rules it out.
          </p>
        )}
        <ol className="space-y-1.5">
          {found.joint.map((r, i) => (
            <li key={r.area.id}>
              <button
                type="button"
                onClick={() => onSelect(r.area.id)}
                className="flex w-full items-center gap-2.5 rounded-xl border bg-card px-2.5 py-2 text-left text-sm transition hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{r.area.name}</span>
                {r.matches.map((match, who) => (
                  <span key={who} className="flex items-center gap-1 text-xs tabular-nums" style={{ color: PERSON_COLORS[who] }}>
                    <PersonBadge person={people[who]} index={who} /> {match}%
                  </span>
                ))}
                <span className="w-10 text-right font-semibold tabular-nums">{r.match}%</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={onCopy}>
          <Link2 /> Send the result back
        </Button>
        <Button size="sm" variant="outline" onClick={onDone}>
          Done
        </Button>
      </div>
    </section>
  );
}

// ---------- swipe deck ----------

const CHOICES: { value: Swipe; label: string; className: string; icon: typeof Heart }[] = [
  { value: "n", label: "No", className: "border-stone-300 text-stone-600 hover:bg-stone-100", icon: X },
  { value: "m", label: "Maybe", className: "border-amber-300 text-amber-700 hover:bg-amber-50", icon: Meh },
  { value: "y", label: "Yes", className: "border-primary/60 text-primary hover:bg-primary/5", icon: Heart },
];
const SWIPE_AT = 90;

function DeckCard({
  area,
  data,
  rent,
  green,
  onSwipe,
}: {
  area: Area;
  data: Data;
  rent: number;
  green: number;
  onSwipe: (value: Swipe) => void;
}) {
  /** Where the drag began and how far it has gone, or null when the card is at rest. */
  const [drag, setDrag] = useState<{ from: number; dx: number } | null>(null);
  const dx = drag?.dx ?? 0;
  const tastes = useMemo(
    () =>
      (["coffee", "restaurant", "pub"] as CategoryId[])
        .map((id) => {
          const cat = CATEGORY_BY_ID[id];
          const best = byRating(placesNear(area, data.places.categories[id] ?? [], cat.radius))[0];
          return best ? { cat, name: best.name } : null;
        })
        .filter((taste) => taste !== null),
    [area, data],
  );
  const calm = areaCalm(area.id);
  const leaning = dx > SWIPE_AT / 2 ? "y" : dx < -SWIPE_AT / 2 ? "n" : null;

  return (
    <div
      className="relative touch-pan-y rounded-2xl border bg-card p-4 shadow-lg select-none"
      style={{
        transform: `translateX(${dx}px) rotate(${dx / 24}deg)`,
        transition: drag ? undefined : "transform 0.25s ease",
      }}
      onPointerDown={(event) => {
        setDrag({ from: event.clientX, dx: 0 });
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (drag) setDrag({ from: drag.from, dx: event.clientX - drag.from });
      }}
      onPointerUp={() => {
        if (dx > SWIPE_AT) onSwipe("y");
        else if (dx < -SWIPE_AT) onSwipe("n");
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {leaning && (
        <span
          className={cn(
            "absolute top-3 rounded-md border-2 px-2 py-0.5 text-sm font-bold uppercase",
            leaning === "y" ? "left-3 -rotate-12 border-primary text-primary" : "right-3 rotate-12 border-stone-500 text-stone-600",
          )}
        >
          {leaning === "y" ? "Yes" : "No"}
        </span>
      )}
      <h3 className="font-heading text-2xl leading-tight font-semibold">{area.name}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{area.tagline}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {tastes.map(({ cat, name }) => (
          <li key={cat.id} className="flex items-center gap-2">
            <cat.icon className="size-4 shrink-0" style={{ color: cat.color }} />
            <span className="truncate">{name}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        About £{rent.toLocaleString("en-GB")} a month · {green} ha of green
        {calm !== null && ` · ${calm >= 50 ? "less" : "more"} crime than most`}
      </p>
    </div>
  );
}

export function SwipeDeck({
  prefs,
  scale,
  extras,
  data,
  shared,
  editing,
  onSend,
  onSelect,
}: {
  prefs: Prefs;
  scale: Scale;
  extras: Extras;
  data: Data;
  shared: Shared;
  editing: number;
  onSend: (op: Op) => void;
  onSelect: (id: string) => void;
}) {
  const { people, beds } = prefs;
  const [chosen, setChosen] = useState(editing);
  const [last, setLast] = useState<string | null>(null);
  const who = Math.min(chosen, people.length - 1);
  const person = people[who];
  const remaining = useMemo(() => deck(shared, who), [shared, who]);
  const current = remaining[0];
  const done = AREAS.length - remaining.length;

  const solo = useMemo(
    () => (hasWishes(person) ? rankAreas(scale, { ...prefs, people: [person] }, extras) : []),
    [scale, prefs, person, extras],
  );
  const gut = useMemo(() => surprises(shared, who, solo), [shared, who, solo]);
  const summary = useMemo(() => swipeSummary(shared), [shared]);
  const mine = (value: Swipe) =>
    AREAS.filter((area) => shared.swipes[personKey(who, area.id)] === value);

  const swipe = (value: Swipe) => {
    if (!current) return;
    onSend({ t: "swipe", person: who, area: current.id, value });
    setLast(current.id);
  };

  const chips = (areas: Area[]) => (
    <span className="flex flex-wrap gap-1.5">
      {areas.map((area) => (
        <button
          key={area.id}
          type="button"
          onClick={() => onSelect(area.id)}
          className="rounded-full border bg-card px-2.5 py-0.5 text-xs font-medium transition hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {area.name}
        </button>
      ))}
    </span>
  );

  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Heart className="size-4 text-primary" /> Swipe the areas
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {done} of {AREAS.length}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        Go on gut feel: no scores shown. Drag a card right for yes and left for no, or use the
        buttons.
      </p>

      {people.length > 1 && (
        <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1" role="group" aria-label="Who is swiping">
          {people.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === who}
              onClick={() => {
                setChosen(i);
                setLast(null);
              }}
              className={cn(
                "flex min-w-0 items-center justify-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                i === who ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <PersonBadge person={p} index={i} />
              <span className="truncate">{personLabel(p, i)}</span>
            </button>
          ))}
        </div>
      )}

      {current ? (
        <>
          <div className="overflow-hidden px-1 py-2">
            <DeckCard
              key={`${who}:${current.id}`}
              area={current}
              data={data}
              rent={extras.rents[rentKey(current.id, beds)] ?? estimatedRent(current, beds)}
              green={scale.areas[current.id].counts.park}
              onSwipe={swipe}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {CHOICES.map((choice) => (
              <button
                key={choice.value}
                type="button"
                onClick={() => swipe(choice.value)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-full border bg-card py-2 text-sm font-semibold transition focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  choice.className,
                )}
              >
                <choice.icon className="size-4" /> {choice.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm">
          {people.length > 1
            ? `${personLabel(person, who)} has been through all ${AREAS.length}.`
            : `You have been through all ${AREAS.length}.`}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {last && shared.swipes[personKey(who, last)] && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              onSend({ t: "swipe", person: who, area: last, value: null });
              setLast(null);
            }}
          >
            <Undo2 /> Undo
          </Button>
        )}
        {done > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              for (const area of AREAS) {
                if (shared.swipes[personKey(who, area.id)]) {
                  onSend({ t: "swipe", person: who, area: area.id, value: null });
                }
              }
              setLast(null);
            }}
          >
            <RotateCcw /> Start again
          </Button>
        )}
      </div>

      {done > 0 && (
        <dl className="space-y-2.5 rounded-xl border bg-card p-3 text-sm">
          {people.length > 1 ? (
            <>
              <div className="space-y-1">
                <dt className="font-medium">You both said yes</dt>
                <dd>
                  {summary.bothYes.length ? (
                    chips(summary.bothYes)
                  ) : (
                    <span className="text-muted-foreground">
                      None yet. It needs you both to have swiped the same area.
                    </span>
                  )}
                </dd>
              </div>
              {summary.worthALook.length > 0 && (
                <div className="space-y-1">
                  <dt className="font-medium">Worth a look: a yes and a maybe, or two maybes</dt>
                  <dd>{chips(summary.worthALook)}</dd>
                </div>
              )}
              {summary.split.length > 0 && (
                <div className="space-y-1">
                  <dt className="font-medium">One yes, one no</dt>
                  <dd>{chips(summary.split)}</dd>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="space-y-1">
                <dt className="font-medium">You said yes</dt>
                <dd>{mine("y").length ? chips(mine("y")) : <span className="text-muted-foreground">None yet.</span>}</dd>
              </div>
              {mine("m").length > 0 && (
                <div className="space-y-1">
                  <dt className="font-medium">Maybe</dt>
                  <dd>{chips(mine("m"))}</dd>
                </div>
              )}
            </>
          )}
          {gut.length > 0 && (
            <div className="space-y-1">
              <dt className="font-medium">
                Gut against sliders{people.length > 1 && `, for ${personLabel(person, who)}`}
              </dt>
              <dd>
                <ul className="space-y-1 text-muted-foreground">
                  {gut.map((item) => (
                    <li key={item.area.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(item.area.id)}
                        className="font-medium text-foreground underline-offset-2 hover:underline"
                      >
                        {item.area.name}
                      </button>
                      {item.kind === "head"
                        ? `: a no from the gut, but #${item.rank} on the wishlist.`
                        : item.excluded
                          ? `: a yes from the gut, but the wishlist rules it out (${item.excluded.toLowerCase()}).`
                          : `: a yes from the gut, but only #${item.rank} on the wishlist.`}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

/** Confetti for the moment two wishlists are revealed. */
export function useRevealConfetti(on: boolean) {
  const fired = useRef(false);
  useEffect(() => {
    if (!on || fired.current) return;
    fired.current = true;
    confetti({
      particleCount: 140,
      spread: 100,
      origin: { y: 0.6 },
      colors: ["#e11d48", "#0f766e", "#fcd34d", "#f9a8d4"],
      disableForReducedMotion: true,
    });
  }, [on]);
}
