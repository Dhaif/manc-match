"use client";

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { MapPinOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AREAS, type Area } from "@/lib/areas";
import { CATEGORIES, CATEGORY_BY_ID, type CategoryId } from "@/lib/categories";
import { formatRating, matchColor, type AreaResult, type PlacesData } from "@/lib/scoring";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");

// Area centres, widened by roughly a circle's radius so the outermost areas are not clipped.
const BOUNDS: [[number, number], [number, number]] = [
  [Math.min(...AREAS.map((a) => a.lng)) - 0.016, Math.min(...AREAS.map((a) => a.lat)) - 0.012],
  [Math.max(...AREAS.map((a) => a.lng)) + 0.016, Math.max(...AREAS.map((a) => a.lat)) + 0.01],
];
const FIT = { padding: 44 };
/** Below this zoom, unranked area names are hidden to keep the centre legible. */
const NAME_ZOOM = 11.8;
/** Clear space kept between two score pills, in pixels. */
const PILL_GAP = 3;

type Props = {
  results: AreaResult[];
  hasCriteria: boolean;
  data: PlacesData | null;
  activeCategories: CategoryId[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
};

type FeatureCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: string; coordinates: unknown };
    properties: Record<string, unknown>;
  }[];
};

function circlePolygon(area: Area, steps = 64) {
  const ring: [number, number][] = [];
  const latRadius = area.displayRadius / 111320;
  const lngRadius = latRadius / Math.cos((area.lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    ring.push([area.lng + lngRadius * Math.cos(angle), area.lat + latRadius * Math.sin(angle)]);
  }
  return ring;
}

const RINGS = Object.fromEntries(AREAS.map((a) => [a.id, circlePolygon(a)]));

function areaFeatures(results: AreaResult[], selectedId: string | null, hasCriteria: boolean) {
  return {
    type: "FeatureCollection",
    // Draw the best matches last so they sit on top where circles overlap.
    features: [...results].reverse().map((r) => ({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [RINGS[r.area.id]] },
      properties: {
        id: r.area.id,
        color: r.excluded || !hasCriteria ? "#b8b2a7" : matchColor(r.match),
        opacity: r.excluded ? 0.07 : hasCriteria ? 0.14 + (r.match / 100) * 0.5 : 0.16,
        selected: r.area.id === selectedId,
      },
    })),
  } satisfies FeatureCollection;
}

function placeFeatures(data: PlacesData | null, active: CategoryId[]) {
  const features: FeatureCollection["features"] = [];
  if (data) {
    for (const id of active) {
      const cat = CATEGORY_BY_ID[id];
      for (const place of data.categories[id] ?? []) {
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [place.lng, place.lat] },
          properties: {
            name: place.name,
            kind:
              id === "restaurant"
                ? place.cuisine || "restaurant"
                : place.type?.replaceAll("_", " ") || cat.singular,
            ratingLabel: formatRating(place),
            color: cat.color,
          },
        });
      }
    }
  }
  return { type: "FeatureCollection", features } satisfies FeatureCollection;
}

function markerLabel(r: AreaResult, hasCriteria: boolean, selected: boolean) {
  const podium = hasCriteria && !r.excluded && r.rank <= 3;
  const el = document.createElement("span");
  if (podium) {
    const rank = document.createElement("b");
    rank.textContent = String(r.rank);
    el.append(rank);
  }
  const prominent = podium || selected;
  if (prominent || !hasCriteria) {
    const name = document.createElement("span");
    name.textContent = r.area.name;
    // Zoomed out, only the selected area keeps its name so the centre stays legible.
    if (!selected) name.className = "far-hidden";
    el.append(name);
  }
  if (hasCriteria && !r.excluded) {
    const score = document.createElement("i");
    score.textContent = `${r.match}%`;
    el.append(score);
  }
  return { el, podium };
}

export function MapView({ results, hasCriteria, data, activeCategories, selectedId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Record<string, HTMLButtonElement>>({});
  const onSelectRef = useRef(onSelect);
  /** True while the whole-city view is showing and nobody has moved it. */
  const overviewRef = useRef(true);
  const declutterRef = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URL,
      bounds: BOUNDS,
      fitBoundsOptions: FIT,
      minZoom: 9,
      maxZoom: 17,
      // A flat, north-up map: a stray two-finger twist on a phone should not turn the city round.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: { compact: true },
    });
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;

    // Pills that would overlap a better match shrink to a dot. The best match
    // claims its space first, so the podium always stays readable.
    let pending = 0;
    const declutter = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const markers = Object.values(markersRef.current)
          .filter((el) => el.dataset.excluded !== "true" || el.dataset.selected === "true")
          .sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex));
        // Measure every pill at full size before deciding which ones give way.
        for (const el of markers) el.dataset.compact = "false";
        const boxes = markers.map((el) => (el.firstElementChild ?? el).getBoundingClientRect());
        const placed: DOMRect[] = [];
        markers.forEach((el, i) => {
          const box = boxes[i];
          const blocked = placed.some(
            (other) =>
              box.left < other.right + PILL_GAP &&
              box.right > other.left - PILL_GAP &&
              box.top < other.bottom + PILL_GAP &&
              box.bottom > other.top - PILL_GAP,
          );
          if (blocked && el.dataset.selected !== "true") el.dataset.compact = "true";
          else placed.push(box);
        });
      });
    };
    declutterRef.current = declutter;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    let loaded = false;
    map.on("error", () => {
      if (!loaded) setFailed(true);
    });

    map.on("load", () => {
      loaded = true;
      const empty = { type: "FeatureCollection", features: [] } as never;
      map.addSource("areas", { type: "geojson", data: empty });
      map.addSource("places", { type: "geojson", data: empty });

      map.addLayer({
        id: "areas-fill",
        type: "fill",
        source: "areas",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": ["get", "opacity"],
        },
      });
      map.addLayer({
        id: "areas-line",
        type: "line",
        source: "areas",
        paint: {
          "line-color": ["case", ["get", "selected"], "#1c1917", ["get", "color"]],
          "line-width": ["case", ["get", "selected"], 3, 1.5],
          "line-opacity": ["case", ["get", "selected"], 1, 0.7],
        },
      });
      map.addLayer({
        id: "places-dots",
        type: "circle",
        source: "places",
        minzoom: 11.3,
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.3, 1.6, 14, 5, 17, 8],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11.3, 0, 14, 1.2],
          "circle-opacity": 0.9,
        },
      });

      for (const area of AREAS) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "area-marker";
        el.addEventListener("click", (event) => {
          event.stopPropagation();
          onSelectRef.current(area.id);
        });
        markersRef.current[area.id] = el;
        new maplibregl.Marker({ element: el, anchor: area.labelAnchor ?? "center" })
          .setLngLat([area.lng, area.lat])
          .addTo(map);
      }

      map.on("click", (event) => {
        const dots = map.queryRenderedFeatures(event.point, { layers: ["places-dots"] });
        if (dots.length) {
          const { name, kind, ratingLabel } = dots[0].properties as {
            name: string;
            kind: string;
            ratingLabel?: string;
          };
          const node = document.createElement("div");
          const title = document.createElement("strong");
          title.textContent = name || "Unnamed spot";
          const sub = document.createElement("span");
          sub.textContent = kind;
          node.append(title, sub);
          if (ratingLabel) {
            const rating = document.createElement("em");
            rating.textContent = ratingLabel;
            node.append(rating);
          }
          new maplibregl.Popup({ closeButton: false, offset: 10, className: "place-popup" })
            .setLngLat(event.lngLat)
            .setDOMContent(node)
            .addTo(map);
          return;
        }
        const hits = map.queryRenderedFeatures(event.point, { layers: ["areas-fill"] });
        onSelectRef.current(hits.length ? String(hits[0].properties.id) : null);
      });
      for (const layer of ["places-dots", "areas-fill"]) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }

      const markFar = () => {
        map.getContainer().dataset.far = String(map.getZoom() < NAME_ZOOM);
        declutter();
      };
      map.on("zoom", markFar);
      markFar();
      map.on("movestart", (event) => {
        // Only a person moving the map leaves the whole-city view; the map's own fits do not.
        if ("originalEvent" in event && event.originalEvent) overviewRef.current = false;
      });

      setReady(true);
    });

    const resize = new ResizeObserver(() => {
      map.resize();
      if (overviewRef.current) map.fitBounds(BOUNDS, { ...FIT, duration: 0 });
      declutter();
    });
    resize.observe(containerRef.current);

    return () => {
      cancelAnimationFrame(pending);
      resize.disconnect();
      markersRef.current = {};
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("areas") as GeoJSONSource).setData(
      areaFeatures(results, selectedId, hasCriteria) as never,
    );
    for (const r of results) {
      const el = markersRef.current[r.area.id];
      if (!el) continue;
      const selected = r.area.id === selectedId;
      const { el: label, podium } = markerLabel(r, hasCriteria, selected);
      el.replaceChildren(label);
      el.dataset.podium = String(podium);
      el.dataset.selected = String(selected);
      el.dataset.excluded = String(Boolean(r.excluded));
      el.dataset.bare = String(!hasCriteria && !selected);
      el.style.setProperty("--match", r.excluded || !hasCriteria ? "#a8a29e" : matchColor(r.match));
      el.style.zIndex = String(selected ? 400 : podium ? 300 - r.rank : 200 - r.rank);
      el.setAttribute(
        "aria-label",
        r.excluded
          ? `${r.area.name}: ${r.excluded.toLowerCase()}`
          : `${r.area.name}: ${r.match}% match`,
      );
      el.title = r.area.name;
    }
    declutterRef.current();
  }, [ready, results, selectedId, hasCriteria]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("places") as GeoJSONSource).setData(
      placeFeatures(data, activeCategories) as never,
    );
  }, [ready, data, activeCategories]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const area = AREAS.find((a) => a.id === selectedId);
    if (area) {
      overviewRef.current = false;
      const target = map.getContainer().clientHeight < 420 ? 12.7 : 13.4;
      map.flyTo({ center: [area.lng, area.lat], zoom: Math.max(map.getZoom(), target), duration: 1100 });
    }
  }, [ready, selectedId]);

  return (
    <div className="relative isolate size-full bg-[#f3efe8]">
      {/* MapLibre forces position: relative on its container, so the sizing lives on a wrapper. */}
      <div className="absolute inset-0">
        <div ref={containerRef} className="size-full" />
      </div>

      {!ready && !failed && (
        <div className="absolute inset-0 grid place-items-center bg-[#f3efe8]">
          <p className="animate-pulse text-sm text-muted-foreground">Unrolling the map…</p>
        </div>
      )}

      {failed && (
        <div className="absolute inset-0 grid place-items-center bg-[#f3efe8] p-6 text-center">
          <div className="max-w-xs space-y-2">
            <MapPinOff className="mx-auto size-6 text-muted-foreground" />
            <p className="font-medium">The map tiles didn&apos;t load</p>
            <p className="text-sm text-muted-foreground">
              The ranking still works. Check your connection and refresh to bring the map back.
            </p>
          </div>
        </div>
      )}

      {ready && (
        <>
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              overviewRef.current = true;
              mapRef.current?.fitBounds(BOUNDS, { ...FIT, duration: 900 });
            }}
            className="absolute top-3 left-3 rounded-full border bg-background/95 px-3 py-1.5 text-xs font-medium shadow-sm backdrop-blur transition hover:bg-background"
          >
            Whole city
          </button>

          {activeCategories.length > 0 && (
            <ul className="pointer-events-none absolute top-12 left-3 hidden max-w-44 flex-wrap gap-x-3 gap-y-1 rounded-xl border bg-background/90 px-3 py-2 text-[11px] shadow-sm backdrop-blur sm:flex">
              {CATEGORIES.filter((c) => activeCategories.includes(c.id)).map((c) => (
                <li key={c.id} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: c.color }} />
                  {c.label}
                </li>
              ))}
              <li className="w-full text-muted-foreground">Zoom in to see each spot</li>
            </ul>
          )}
        </>
      )}
    </div>
  );
}
