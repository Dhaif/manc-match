"use client";

import confetti from "canvas-confetti";
import { EyeOff, Link2, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { AreaCard } from "@/components/area-card";
import { FlatChecker } from "@/components/flat-checker";
import { MapView, type MapPoint } from "@/components/map-view";
import { PERSON_COLORS } from "@/components/person-badge";
import {
  BlindRound,
  RevealPanel,
  SharedSpace,
  SwipeDeck,
  useRevealConfetti,
} from "@/components/play-panel";
import { RankingList } from "@/components/ranking-list";
import { ShortlistCompare } from "@/components/shortlist-compare";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WishlistPanel } from "@/components/wishlist-panel";
import { AREAS, type Beds } from "@/lib/areas";
import { CATEGORY_IDS } from "@/lib/categories";
import { decodeGeo, greenFeatures, type GreenFile, type RoadsFile } from "@/lib/geo";
import { useFlat, usePinTimes, useShared } from "@/lib/hooks";
import {
  MAX_PINS,
  buildScale,
  cuisineChoices,
  personLabel,
  pinKey,
  rankAreas,
  sharedWeights,
  type Data,
  type Extras,
  type Person,
  type PlacesData,
  type Prefs,
} from "@/lib/scoring";
import type { Op } from "@/lib/shared";
import { ShareError, rememberedRoom } from "@/lib/shared-store";
import {
  MAX_SHORTLIST,
  blindInvite,
  budgetForBeds,
  isRoomId,
  newPerson,
  parseState,
  serializeState,
  type AppState,
} from "@/lib/url-state";

type Loaded = { data: Data; green: ReturnType<typeof greenFeatures> };
type Load = { status: "loading" } | { status: "error" } | ({ status: "ready" } & Loaded);

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json() as Promise<T>;
}

function initialState(): AppState {
  const state = parseState(window.location.search);
  // The bare address opens the shared space this browser was last in.
  if (!state.room) {
    const remembered = rememberedRoom();
    if (isRoomId(remembered)) state.room = remembered;
  }
  return state;
}

async function copy(text: string, done: { title: string; description: string }) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done.title, { description: done.description });
  } catch {
    toast("Copy the address bar instead", {
      description: "Your browser blocked clipboard access, but the address holds everything.",
    });
  }
}

export default function MancMatch() {
  const [state, setState] = useState<AppState>(initialState);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState(() => (state.reveal ? "play" : state.flat ? "flat" : "wishlist"));
  /** Whose pin the next tap on the map places, or null. */
  const [picking, setPicking] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const surprised = useRef<Set<string>>(new Set());
  /** The second person's wishlist, kept while "Just me" is on in case they come back. */
  const benched = useRef<Person | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchJson<PlacesData>("/data/places.json"),
      fetchJson<GreenFile>("/data/green.json"),
      fetchJson<RoadsFile>("/data/roads.json"),
    ])
      .then(([places, green, roads]) => {
        if (cancelled) return;
        setLoad({
          status: "ready",
          data: { places, geo: decodeGeo(green, roads) },
          green: greenFeatures(green),
        });
      })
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
  const scale = useMemo(() => (data ? buildScale(data) : null), [data]);
  const cuisines = useMemo(() => (data ? cuisineChoices(data.places) : []), [data]);

  const { people, budget, beds, selected, shortlist, editing, room, sealed, flat } = state;
  const prefs: Prefs = useMemo(() => ({ people, budget, beds }), [people, budget, beds]);

  const share = useShared(room);
  const { shared, store } = share;
  const synced = room !== null && share.status !== "missing";
  const send = useCallback((op: Op) => store.send(op), [store]);

  const pins = useMemo(() => people.flatMap((person) => person.pins), [people]);
  const routedPins = useMemo(() => [...pins, ...(sealed?.pins ?? [])], [pins, sealed]);
  const times = usePinTimes(routedPins);
  const extras: Extras = useMemo(() => ({ times, rents: shared.rents }), [times, shared.rents]);
  const flatLookup = useFlat(flat, pins);

  const results = useMemo(
    () => (scale ? rankAreas(scale, prefs, extras) : []),
    [scale, prefs, extras],
  );
  /** The strongest wish either person has for each category. */
  const weights = useMemo(() => sharedWeights(people), [people]);
  const activeCategories = useMemo(() => CATEGORY_IDS.filter((id) => weights[id] > 0), [weights]);
  const hasCriteria = activeCategories.length > 0;
  const together = people.length > 1;
  useRevealConfetti(state.reveal && together && scale !== null);

  const mapPins: MapPoint[] = useMemo(
    () =>
      people.flatMap((person, i) =>
        person.pins.map((pin) => ({
          key: `${i}:${pinKey(pin)}`,
          label: pin.label,
          lat: pin.lat,
          lng: pin.lng,
          color: PERSON_COLORS[i],
        })),
      ),
    [people],
  );
  const flatSpot = flatLookup.spot;
  const mapFlat: MapPoint | null = useMemo(
    () =>
      flatSpot
        ? { key: flatSpot.postcode, label: flatSpot.postcode, lat: flatSpot.lat, lng: flatSpot.lng, color: "#1c1917" }
        : null,
    [flatSpot],
  );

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
  const changeBeds = useCallback(
    (next: Beds) =>
      setState((s) => ({ ...s, beds: next, budget: budgetForBeds(s.budget, s.beds, next) })),
    [],
  );
  const changeEditing = useCallback(
    (index: number) => setState((s) => ({ ...s, editing: index })),
    [],
  );
  const changeFlat = useCallback(
    (postcode: string | null) => setState((s) => ({ ...s, flat: postcode })),
    [],
  );

  const setTogether = (on: boolean) => {
    if (on === together) return;
    setPicking(null);
    if (on) {
      // Open the newcomer's sliders straight away, since they are the ones to fill in.
      setState((s) => ({ ...s, people: [s.people[0], benched.current ?? newPerson()], editing: 1 }));
    } else {
      benched.current = people[1];
      setState((s) => ({ ...s, people: [s.people[0]], editing: 0, reveal: false }));
    }
  };

  const dropPin = useCallback(
    (lat: number, lng: number) => {
      const index = picking;
      setPicking(null);
      if (index === null) return;
      setState((s) => {
        const person = s.people[index];
        if (!person || person.pins.length >= MAX_PINS) return s;
        const taken = new Set(person.pins.map((pin) => pin.label));
        let n = 1;
        while (taken.has(`Pin ${n}`)) n++;
        const pin = { label: `Pin ${n}`, lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)), max: null };
        return {
          ...s,
          people: s.people.map((p, i) => (i === index ? { ...p, pins: [...p.pins, pin] } : p)),
        };
      });
      toast.success("Pin dropped", { description: "Give it a name on the Wishlist tab." });
    },
    [picking],
  );
  const cancelPick = useCallback(() => setPicking(null), []);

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

  const copyLink = () =>
    copy(window.location.href, {
      title: "Link copied",
      description: room
        ? "It opens with these sliders and favourites, and joins your shared space."
        : "It opens with these exact sliders, filters and favourites.",
    });

  const startRoom = async () => {
    setStarting(true);
    try {
      const id = await store.start();
      setState((s) => ({ ...s, room: id }));
      toast.success("Shared space started", {
        description: "Copy the link and send it, and you will both see the same notes.",
      });
    } catch (error) {
      toast.error("Could not start a shared space", {
        description:
          error instanceof ShareError ? error.message : "Something went wrong. Try again in a minute.",
      });
    } finally {
      setStarting(false);
    }
  };

  const leaveRoom = () => {
    store.keepCopy();
    setState((s) => ({ ...s, room: null }));
    toast("You have left the shared space", {
      description: "A copy of everything in it stays on this phone.",
    });
  };

  const inviteBlind = (index: number) =>
    copy(blindInvite(people[index], `${window.location.origin}${window.location.pathname}`, room), {
      title: "Blind link copied",
      description: "Send it over. Your wishlist is sealed inside until they tap Reveal.",
    });

  const revealBlind = () => {
    // Whoever sent the link goes first, and the person who replied second.
    setState((s) =>
      s.sealed
        ? { ...s, people: [s.sealed, s.people[0]], sealed: null, reveal: true, editing: 1 }
        : s,
    );
    setTab("play");
  };

  const card = (className: string) =>
    selectedResult &&
    data &&
    scale && (
      <AreaCard
        result={selectedResult}
        total={AREAS.length}
        hasCriteria={hasCriteria}
        weights={weights}
        prefs={prefs}
        data={data}
        scale={scale}
        extras={extras}
        shared={shared}
        synced={synced}
        onSend={send}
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
                {sealed ? (
                  <span className="flex items-center gap-1.5">
                    <EyeOff className="size-3.5" /> Blind round with {personLabel(sealed, 0)}.
                  </span>
                ) : together ? (
                  "Two wishlists, one map. Find where you both fit."
                ) : (
                  "Slide what you love. Watch Manchester light up."
                )}
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button variant="outline" size="sm" onClick={surpriseMe} disabled={!data}>
                <Sparkles /> Surprise me
              </Button>
              <Button variant="outline" size="icon-sm" onClick={copyLink} aria-label="Copy share link">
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
          {card("mb-4 lg:hidden")}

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
                <TabsTrigger value="flat">Flat</TabsTrigger>
                <TabsTrigger value="play">Play</TabsTrigger>
              </TabsList>

              <TabsContent value="wishlist" className="pt-3">
                <WishlistPanel
                  prefs={prefs}
                  editing={editing}
                  blindWith={sealed ? personLabel(sealed, 0) : null}
                  cuisines={cuisines}
                  times={times}
                  picking={picking !== null}
                  onPerson={changePerson}
                  onBudget={changeBudget}
                  onBeds={changeBeds}
                  onEditing={changeEditing}
                  onTogether={setTogether}
                  onPick={(on) => setPicking(on ? Math.min(editing, people.length - 1) : null)}
                  onReveal={revealBlind}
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
                    shared={shared}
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
                  shared={shared}
                  onSelect={select}
                  onRemove={toggleShortlist}
                />
              </TabsContent>

              <TabsContent value="flat" className="pt-3">
                <FlatChecker
                  postcode={flat}
                  lookup={flatLookup}
                  data={data}
                  scale={scale}
                  people={people}
                  weights={weights}
                  results={results}
                  hasCriteria={hasCriteria}
                  onPostcode={changeFlat}
                  onSelectArea={select}
                />
              </TabsContent>

              <TabsContent value="play" className="space-y-5 pt-3">
                {state.reveal && together && scale && (
                  <RevealPanel
                    prefs={prefs}
                    scale={scale}
                    extras={extras}
                    results={results}
                    onSelect={select}
                    onCopy={() =>
                      copy(window.location.href, {
                        title: "Result link copied",
                        description: "It opens on this reveal, with both wishlists side by side.",
                      })
                    }
                    onDone={() => setState((s) => ({ ...s, reveal: false }))}
                  />
                )}
                {sealed ? (
                  <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                    You are in a blind round with {personLabel(sealed, 0)}. Fill in the Wishlist
                    tab, then tap Reveal there. Swiping and the shared space open up afterwards.
                  </p>
                ) : (
                  <>
                    {data && scale ? (
                      <SwipeDeck
                        prefs={prefs}
                        scale={scale}
                        extras={extras}
                        data={data}
                        shared={shared}
                        editing={editing}
                        onSend={send}
                        onSelect={select}
                      />
                    ) : (
                      <div className="h-48 animate-pulse rounded-2xl bg-muted" aria-label="Loading the areas" />
                    )}
                    <BlindRound people={people} editing={editing} onInvite={inviteBlind} />
                    <SharedSpace
                      room={room}
                      status={share.status}
                      starting={starting}
                      onStart={startRoom}
                      onCopy={copyLink}
                      onLeave={leaveRoom}
                    />
                  </>
                )}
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
              ; tram and train stops, parks and main roads from{" "}
              <a
                className="underline underline-offset-2"
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap
              </a>
              ; crime from the English Indices of Deprivation 2025 and two-bed rents from the ONS,
              both under the Open Government Licence. Snapshot {data.places.generatedAt}. Highly
              rated restaurants have {data.places.highlyRatedMin}+ stars from at least{" "}
              {data.places.highlyRatedMinReviews} reviews.
            </p>
          )}
        </div>
      </aside>

      <main className="relative order-1 h-[40svh] shrink-0 lg:order-2 lg:h-auto lg:flex-1">
        <MapView
          results={results}
          hasCriteria={hasCriteria}
          data={data?.places ?? null}
          green={load.status === "ready" ? load.green : null}
          activeCategories={activeCategories}
          selectedId={selected}
          pins={mapPins}
          flat={mapFlat}
          picking={picking !== null}
          onSelect={select}
          onPick={dropPin}
          onCancelPick={cancelPick}
        />
        {card("absolute bottom-6 left-4 z-10 hidden max-h-[calc(100%-6rem)] w-[22rem] lg:flex")}
      </main>
    </div>
  );
}
