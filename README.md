# Manc Match

A playful neighbourhood matchmaker for Manchester. Slide what you care about (bakeries, highly rated restaurants, gyms, green space and more) and 29 areas of Greater Manchester light up on the map and re-rank themselves live.

## What it does

- **Wishlist sliders**: 11 categories, each from "Don't mind" to "Must have". One-tap vibe presets set a starting mix.
- **Live map**: each area glows warmer as its match improves, the top three get a numbered pill, and every matching place appears as a dot when you zoom in.
- **Deal-breakers**: a rent ceiling and a maximum cycle time to wherever you travel most.
- **Area cards**: match score, per-category counts, places on the doorstep and a link to check ratings on Google Maps.
- **Shortlist**: favourite up to three areas and compare them side by side.
- **Shareable**: every slider, filter and favourite lives in the URL, so a copied link opens the same view.

## Run it locally

```bash
npm install
npm run dev
```

Then open [http://localhost:4317](http://localhost:4317).

Other scripts:

| Command         | What it does                                              |
| --------------- | --------------------------------------------------------- |
| `npm run build` | Production build                                          |
| `npm run lint`  | ESLint                                                    |
| `npm run data`  | Re-download the places snapshot (needs a Google key)      |

## Deploy to Vercel

The running app has no environment variables, so it deploys with the defaults. Refreshing the snapshot needs `GOOGLE_MAPS_API_KEY` in the environment of the machine that runs `npm run data`.

- **From Git**: push this repository to GitHub, GitLab or Bitbucket, then import it at [vercel.com/new](https://vercel.com/new).
- **From your machine**: run `npx vercel` in the project folder, then `npx vercel --prod`.

## How the match score works

1. `npm run data` pulls points of interest from Google Places into `public/data/places.json`, and tram and train stops from OpenStreetMap. Every Google place keeps its star rating and review count. Restaurants are stored only when they have 4.5 stars or more from at least 25 reviews, which is what the restaurant slider counts.
2. For each area, the app counts the places within a 10-minute walk (800 m) of its centre, or 1.2 km for parks.
3. Each count is put on a log scale against the best-served area for that category, giving a 0 to 1 strength. The first few places count for more than the fiftieth.
4. The match is the average of those strengths, weighted by the sliders. "Must have" counts double and rules out any area with none nearby.

## What the data can and can't tell you

- **Places** come from Google Places. Names, ratings and review counts are kept on every place. Google's terms limit how long that content may be stored, so refresh the snapshot with `npm run data` when it gets stale.
- **Tram and train stops** come from OpenStreetMap, because Google's search leaves out most rail stations.
- **Highly rated restaurants** have 4.5 stars or more from at least 25 reviews. Anything below that is left out of the count, the map and the area card.
- **Only the 29 areas are downloaded.** Places outside every area's walk radius are not in the snapshot, so the map shows no dots between areas.
- **A full download costs money.** Google returns 20 places per search, so busy areas take many searches: the last full run sent about 1,650 requests. Responses are cached in `scripts/.cache`, `--max-calls` caps a run, and `node scripts/fetch-places.mjs --local` refreshes the stops and re-applies the restaurant filter without calling Google.
- **Rents** in `src/lib/areas.ts` are hand-estimated ballpark figures for a one-bed flat. They are useful for comparing areas, not for budgeting.
- **Cycle times** are estimated from straight-line distance at an easy pace.
- **Area descriptions** are hand-written, and each area is drawn as a circle around its centre rather than its official boundary.

## Project layout

- `src/lib/areas.ts`: the areas, their taglines, rent estimates and commute destinations
- `src/lib/categories.ts`: categories, slider levels and presets
- `src/lib/scoring.ts`: counting, scoring and ranking
- `src/lib/url-state.ts`: reading and writing the shareable URL
- `src/components/`: the map, wishlist, ranking, area card and shortlist
- `scripts/fetch-places.mjs`: the Google Places and OpenStreetMap download

Built with Next.js, Tailwind, shadcn/ui and MapLibre. Map tiles from [OpenFreeMap](https://openfreemap.org); map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
