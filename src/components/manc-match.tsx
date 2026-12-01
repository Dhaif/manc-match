"use client";

import confetti from "canvas-confetti";
import { Link2, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { AreaCard } from "@/components/area-card";
import { MapView } from "@/components/map-view";
import { RankingList } from "@/components/ranking-list";
import { ShortlistCompare } from "@/components/shortlist-compare";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WishlistPanel } from "@/components/wishlist-panel";
import { AREAS } from "@/lib/areas";
import { CATEGORY_IDS } from "@/lib/categories";
import {
  buildAreaStats,
  rankAreas,
  sharedWeights,
  type Person,
  type PlacesData,
  type Prefs,
} from "@/lib/scoring";
import {
  MAX_SHORTLIST,
  newPerson,
  parseState,
  serializeState,
  type AppState,
} from "@/lib/url-state";

type Load =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: PlacesData };

export default function MancMatch() {
  const [state, setState] = useState<AppState>(() => parseState(window.location.search));
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState("wishlist");
  const surprised = useRef<Set<string>>(new Set());
  /** The second person's wishlist, kept while "Just me" is on in case they come back. */
  const benched = useRef<Person | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/places.json")
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<PlacesData>;
      })
      .then((data) => !cancelled && setLoad({ status: "ready", data }))
      .catch(() => !cancelled && setLoad({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  useEffect(() => {
    const query = serializeState(state);
    window.history.replaceState(null, "", `${window.location.pathname}?${query}`);
  }, [state]);

  const data = load.status === "ready" ? load.data : null;
  const stats = useMemo(() => (data ? buildAreaStats(data) : null), [data]);

  const { people, budget, selected, shortlist, editing } = state;
  const prefs: Prefs = useMemo(() => ({ people, budget }), [people, budget]);
  const results = useMemo(() => (stats ? rankAreas(stats, prefs) : []), [stats, prefs]);
  /** The strongest wish either person has for each category. */
  const weights = useMemo(() => sharedWeights(people), [people]);
  const activeCategories = useMemo(() => CATEGORY_IDS.filter((id) => weights[id] > 0), [weights]);
  const hasCriteria = activeCategories.length > 0;
  const together = people.length > 1;

  const selectedResult = results.find((r) => r.area.id === selected) ?? null;
  const shortlistResults = shortlist
    .map((id) => results.find((r) => r.area.id === id))
    .filter((r) => r !== undefined);
  const podium = hasCriteria ? results.filter((r) => !r.excluded).slice(0, 3) : [];

  const select = useCallback(
    (id: string | null) => setState((s) => ({ ...s, selected: id })),
    [],
  );
  const changePerson = useCallback(
    (index: number, patch: Partial<Person>) =>
      setState((s) => ({
        ...s,
        people: s.people.map((person, i) => (i === index ? { ...person, ...patch } : person)),
      })),
    [],
  );
  const changeBudget = useCallback(
    (next: number | null) => setState((s) => ({ ...s, budget: next })),
    [],
  );
  const changeEditing = useCallback(
    (index: number) => setState((s) => ({ ...s, editing: index })),
    [],
  );

  const setTogether = (on: boolean) => {
    if (on === together) return;
    if (on) {
      // Open the newcomer's sliders straight away, since they are the ones to fill in.
      setState((s) => ({ ...s, people: [s.people[0], benched.current ?? newPerson()], editing: 1 }));
    } else {
      benched.current = people[1];
      setState((s) => ({ ...s, people: [s.people[0]], editing: 0 }));
    }
  };

  const toggleShortlist = (id: string) => {
    if (shortlist.includes(id)) {
      setState((s) => ({ ...s, shortlist: s.shortlist.filter((x) => x !== id) }));
      return;
    }
    if (shortlist.length >= MAX_SHORTLIST) {
      toast(`Your shortlist holds ${MAX_SHORTLIST} areas`, {
        description: "Remove one in the Shortlist tab to make room.",
      });
      return;
    }
    setState((s) => ({ ...s, shortlist: [...s.shortlist, id] }));
    confetti({
      particleCount: 70,
      spread: 75,
      origin: { y: 0.75 },
      colors: ["#e11d48", "#fb923c", "#fcd34d", "#f9a8d4"],
      disableForReducedMotion: true,
    });
  };

  const surpriseMe = () => {
    const pool = results.filter((r) => !r.excluded).slice(0, 10);
    if (pool.length === 0) {
      toast("Nothing to surprise you with", {
        description: "Every area is ruled out. Loosen a deal-breaker first.",
      });
      return;
    }
    let fresh = pool.filter((r) => r.area.id !== selected && !surprised.current.has(r.area.id));
    if (fresh.length === 0) {
      surprised.current.clear();
      fresh = pool.filter((r) => r.area.id !== selected);
    }
    const pick = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    surprised.current.add(pick.area.id);
    select(pick.area.id);
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied", {
        description: "It opens with these exact sliders, filters and favourites.",
      });
    } catch {
      toast("Copy the address bar instead", {
        description: "Your browser blocked clipboard access, but the URL holds everything.",
      });
    }
  };

  const card = (className: string) =>
    selectedResult &&
    data && (
      <AreaCard
        result={selectedResult}
        total={AREAS.length}
        hasCriteria={hasCriteria}
        weights={weights}
        people={people}
        data={data}
        shortlisted={shortlist.includes(selectedResult.area.id)}
        onToggleShortlist={() => toggleShortlist(selectedResult.area.id)}
        onClose={() => select(null)}
        className={className}
      />
    );

  return (
    <div className="flex h-svh flex-col lg:flex-row">
      <aside className="order-2 flex min-h-0 flex-1 flex-col border-t bg-background lg:order-1 lg:w-[26rem] lg:flex-none lg:border-t-0 lg:border-r">
        <header className="space-y-3 px-5 pt-4 pb-3 lg:pt-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-heading text-2xl leading-none font-semibold tracking-tight lg:text-3xl">
                Manc <span className="text-primary italic">Match</span>
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {together
                  ? "Two wishlists, one map. Find where you both fit."
                  : "Slide what you love. Watch Manchester light up."}
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button variant="outline" size="sm" onClick={surpriseMe} disabled={!data}>
                <Sparkles /> Surprise me
              </Button>
              <Button variant="outline" size="icon-sm" onClick={share} aria-label="Copy share link">
                <Link2 />
              </Button>
            </div>
          </div>

          {podium.length > 0 && (
            <ol className="flex flex-wrap gap-1.5" aria-label="Top matches">
              {podium.map((r, i) => (
                <li key={r.area.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => select(r.area.id)}
                    className="flex w-full items-center gap-1.5 rounded-full border bg-card py-1 pr-2.5 pl-1 text-xs transition hover:border-primary/50 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                      {i + 1}
                    </span>
                    <span className="truncate font-medium">{r.area.name}</span>
                    <span className="ml-auto text-muted-foreground tabular-nums">{r.match}%</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8">
          {card("mb-4 max-h-[70svh] lg:hidden")}

          {load.status === "error" ? (
            <div className="rounded-2xl border border-dashed p-8 text-center">
              <p className="font-medium">Couldn&apos;t load Manchester&apos;s places</p>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">
                The bakeries are still there, we just couldn&apos;t fetch the list.
              </p>
              <Button
                onClick={() => {
                  setLoad({ status: "loading" });
                  setAttempt((n) => n + 1);
                }}
              >
                <RefreshCw /> Try again
              </Button>
            </div>
          ) : (
            <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
              <TabsList className="sticky top-0 z-10 w-full">
                <TabsTrigger value="wishlist">Wishlist</TabsTrigger>
                <TabsTrigger value="ranking">Ranking</TabsTrigger>
                <TabsTrigger value="shortlist">
                  Shortlist{shortlist.length > 0 && ` (${shortlist.length})`}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="wishlist" className="pt-3">
                <WishlistPanel
                  prefs={prefs}
                  editing={editing}
                  onPerson={changePerson}
                  onBudget={changeBudget}
                  onEditing={changeEditing}
                  onTogether={setTogether}
                />
              </TabsContent>

              <TabsContent value="ranking" className="pt-3">
                {load.status === "loading" ? (
                  <ul className="space-y-2" aria-label="Loading ranking">
                    {Array.from({ length: 8 }, (_, i) => (
                      <li key={i} className="h-[52px] animate-pulse rounded-xl bg-muted" />
                    ))}
                  </ul>
                ) : (
                  <RankingList
                    results={results}
                    hasCriteria={hasCriteria}
                    people={people}
                    selectedId={selected}
                    shortlist={shortlist}
                    onSelect={select}
                  />
                )}
              </TabsContent>

              <TabsContent value="shortlist" className="pt-3">
                <ShortlistCompare
                  results={shortlistResults}
                  hasCriteria={hasCriteria}
                  weights={weights}
                  people={people}
                  onSelect={select}
                  onRemove={toggleShortlist}
                />
              </TabsContent>
            </Tabs>
          )}

          {data && (
            <p className="mt-8 text-xs text-muted-foreground">
              Place names, ratings and review counts from{" "}
              <a
                className="underline underline-offset-2"
                href="https://www.google.com/maps"
                target="_blank"
                rel="noreferrer"
              >
                Google
              </a>
              ; tram and train stops from{" "}
              <a
                className="underline underline-offset-2"
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap
              </a>
              . Snapshot {data.generatedAt}. Highly rated restaurants have {data.highlyRatedMin}+
              stars from at least {data.highlyRatedMinReviews} reviews.
            </p>
          )}
        </div>
      </aside>

      <main className="relative order-1 h-[40svh] shrink-0 lg:order-2 lg:h-auto lg:flex-1">
        <MapView
          results={results}
          hasCriteria={hasCriteria}
          data={data}
          activeCategories={activeCategories}
          selectedId={selected}
          onSelect={select}
        />
        {card("absolute bottom-6 left-4 z-10 hidden max-h-[calc(100%-6rem)] w-[22rem] lg:flex")}
      </main>
    </div>
  );
}
