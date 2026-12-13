"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import type { FlatSpot } from "./flat";
import { findPostcode, routeFromAreas, routeFromPoint } from "./lookup";
import { pinKey, type Pin, type PinTimes } from "./scoring";
import { SharedStore } from "./shared-store";

/** How often the shared space is fetched again while the page is in view. */
const POLL_MS = 20_000;

/** The visits, swipes and rents, kept in step with the shared space when there is one. */
export function useShared(room: string | null) {
  const store = useMemo(() => new SharedStore(), []);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useEffect(() => {
    store.open(room);
    if (!room) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void store.pull();
    };
    const timer = window.setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [store, room]);

  return { ...snapshot, store };
}

const TIMES_KEY = "manc-match:pin-times";
/** Routes are kept for this many pins, newest last. */
const KEEP_PINS = 24;
/** How many times a pin's routes are asked for before the estimate is left to stand. */
const ROUTE_TRIES = 3;
const ROUTE_RETRY_MS = 15_000;

function storedTimes(): PinTimes {
  try {
    const raw = JSON.parse(window.localStorage.getItem(TIMES_KEY) ?? "{}");
    return raw && typeof raw === "object" ? (raw as PinTimes) : {};
  } catch {
    return {};
  }
}

/**
 * Routed cycle times from every area to each pin of the person's own. They
 * are fetched once per pin and kept in the browser. Until a route arrives, or
 * if the router cannot be reached, the scores fall back to an estimate.
 */
export function usePinTimes(pins: Pin[]) {
  const [times, setTimes] = useState<PinTimes>(storedTimes);
  /** How many times each pin has been asked for. */
  const asked = useRef(new Map<string, number>());
  const waiting = useRef(new Set<string>());
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    for (const pin of pins) {
      if (pin.preset) continue;
      const key = pinKey(pin);
      const tries = asked.current.get(key) ?? 0;
      if (times[key] || waiting.current.has(key) || tries >= ROUTE_TRIES) continue;
      asked.current.set(key, tries + 1);
      waiting.current.add(key);
      routeFromAreas(pin)
        .then((minutes) => {
          waiting.current.delete(key);
          setTimes((known) => {
            const entries = [...Object.entries(known).filter(([k]) => k !== key), [key, minutes] as const];
            const next = Object.fromEntries(entries.slice(-KEEP_PINS));
            try {
              window.localStorage.setItem(TIMES_KEY, JSON.stringify(next));
            } catch {
              // Without storage the route is fetched again next visit.
            }
            return next;
          });
        })
        .catch(() => {
          // The estimate stays in place, and the router is tried again shortly.
          window.setTimeout(() => {
            waiting.current.delete(key);
            setRetry((n) => n + 1);
          }, ROUTE_RETRY_MS);
        });
    }
  }, [pins, times, retry]);

  return times;
}

export type FlatLookup = {
  /** True from the moment a postcode is set until it is found or fails. */
  loading: boolean;
  spot: FlatSpot | null;
  /** A sentence to show when the postcode could not be found. */
  error: string | null;
  /** Routed minutes by bike from the flat to each pin, by pin key. */
  times: Record<string, number>;
};

/** Finds a flat's postcode, then the ride from it to every pin. */
export function useFlat(postcode: string | null, pins: Pin[]): FlatLookup {
  const [found, setFound] = useState<{ postcode: string; spot?: FlatSpot; error?: string } | null>(null);
  const [routes, setRoutes] = useState<{ from: string; times: Record<string, number> }>({ from: "", times: {} });

  useEffect(() => {
    if (!postcode) return;
    const controller = new AbortController();
    findPostcode(postcode, controller.signal).then(
      (spot) => setFound({ postcode, spot }),
      (error: Error) => {
        if (!controller.signal.aborted) setFound({ postcode, error: error.message });
      },
    );
    return () => controller.abort();
  }, [postcode]);

  const current = found && found.postcode === postcode ? found : null;
  const spot = current?.spot ?? null;
  const known = spot && routes.from === spot.postcode ? routes.times : null;

  useEffect(() => {
    if (!spot) return;
    const missing = pins.filter((pin, i) => !known?.[pinKey(pin)] && pins.findIndex((p) => pinKey(p) === pinKey(pin)) === i);
    if (!missing.length) return;
    const controller = new AbortController();
    routeFromPoint(spot, missing, controller.signal)
      .then((minutes) => {
        const fresh: Record<string, number> = {};
        missing.forEach((pin, i) => {
          // A pin the router cannot reach is marked so it is not asked for again.
          fresh[pinKey(pin)] = minutes[i] ?? -1;
        });
        setRoutes((old) => ({
          from: spot.postcode,
          times: { ...(old.from === spot.postcode ? old.times : {}), ...fresh },
        }));
      })
      .catch(() => {
        // Estimates stay in place.
      });
    return () => controller.abort();
  }, [spot, pins, known]);

  const times = useMemo(
    () => Object.fromEntries(Object.entries(known ?? {}).filter(([, mins]) => mins > 0)),
    [known],
  );

  return {
    loading: postcode !== null && !current,
    spot,
    error: current?.error ?? null,
    times,
  };
}
