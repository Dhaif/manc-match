# Manc Match

A playful neighbourhood matchmaker for Manchester. Slide what you care about (bakeries, highly rated restaurants, gyms, green space and more) and 29 areas of Greater Manchester light up on the map and re-rank themselves live.

## What it does

- **Wishlist sliders**: 11 categories, each from "Don't mind" to "Must have". One-tap vibe presets set a starting mix.
- **Two of us**: a second person gets their own sliders, name, cycle destination and cycle limit. The map then ranks areas by a joint score, and the area card, ranking and shortlist show each person's own match beside it.
- **Live map**: each area glows warmer as its match improves, the top three get a numbered pill, and every matching place appears as a dot when you zoom in. Where pills would overlap, the weaker match shrinks to a dot. The whole-city view re-fits when the window changes size, until you move the map yourself.
- **Deal-breakers**: a rent ceiling and a maximum cycle time to wherever you travel most.
- **Area cards**: match score, per-category counts, places on the doorstep and a link to check ratings on Google Maps.
- **Shortlist**: favourite up to three areas and compare them side by side.
- **Shareable**: every slider, filter and favourite lives in the URL, so a copied link opens the same view, with both wishlists when there are two.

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
| `npm test`      | Tests for the rules that sort places into categories      |
| `npm run data`  | Re-download the places snapshot (needs a Google key)      |
| `npm run cycle` | Re-route the cycle times (one free request, no key)       |

## Deploy to Vercel

The running app has no environment variables, so it deploys with the defaults. Refreshing the snapshot needs `GOOGLE_MAPS_API_KEY` in the environment of the machine that runs `npm run data`.

- **From Git**: push this repository to GitHub, GitLab or Bitbucket, then import it at [vercel.com/new](https://vercel.com/new).
- **From your machine**: run `npx vercel` in the project folder, then `npx vercel --prod`.

## How the match score works

1. `npm run data` pulls points of interest from Google Places into `public/data/places.json`, and tram and train stops from OpenStreetMap. Every Google place keeps its star rating and review count, and is filed under one category (see below).
2. For each area, the app counts the places within a 10-minute walk (800 m) of its centre, or 1.2 km for parks.
3. Each count is put on a log scale against the best-served area for that category, giving a 0 to 1 strength. The first few places count for more than the fiftieth.
4. The match is the average of those strengths, weighted by the sliders. "Must have" counts double and rules out any area with none nearby.
5. With two people, each gets their own match and the joint score is three quarters of the lower one plus a quarter of the higher one. An area you both like therefore beats one that thrills one of you and bores the other. A deal-breaker from either person rules an area out, and someone who has not picked anything yet has no say.

## How places are sorted into categories

Each place counts once. The rules are in `scripts/classify.mjs`, with tests beside them:

- Google's main type for a place decides its category, so a wine bar that serves food is a pub and a café that serves brunch is a coffee spot.
- A bar, café, bakery or deli counts as a restaurant instead only when it is highly rated (4.5 stars or more from at least 25 reviews) and Google gives it a specific cuisine, such as Spanish or Japanese. Can Petit is a restaurant; a pub with a kitchen stays a pub.
- Places with fewer than 5 reviews are left out. They are mostly listings for things that are not really there: a personal trainer's home address, a bench in a park.
- `scripts/place-overrides.json` moves or removes the few places the rules get wrong. Add to it when you spot one.

The rules use only what the snapshot stores, so `node scripts/fetch-places.mjs --local` applies a rule change to the existing snapshot without calling Google.

## What the data can and can't tell you

- **Places** come from Google Places. Names, ratings and review counts are kept on every place. Google's terms limit how long that content may be stored, so refresh the snapshot with `npm run data` when it gets stale.
- **Tram and train stops** come from OpenStreetMap, because Google's search leaves out most rail stations.
- **Highly rated restaurants** have 4.5 stars or more from at least 25 reviews. Anything below that is left out of the count, the map and the area card.
- **Only the 29 areas are downloaded.** Places outside every area's walk radius are not in the snapshot, so the map shows no dots between areas.
- **A full download costs money.** Google returns 20 places per search, so busy areas take many searches: the last full run sent about 1,650 requests. Responses are cached in `scripts/.cache`, `--max-calls` caps a run, and `node scripts/fetch-places.mjs --local` re-sorts the snapshot and refreshes the stops without calling Google (add `--keep-stops` to leave the stops alone). To download one area again, use `--area stretford --merge`: it replaces that area's part of the snapshot and keeps the rest. Stretford took 13 requests; busier areas take more.
- **The snapshot date** shown in the app is the date of the last full download. `--local` and `--merge` leave it unchanged.
- **Rents** in `src/lib/areas.ts` are hand-estimated ballpark figures for a one-bed flat. They are useful for comparing areas, not for budgeting.
- **Cycle times** are routed along real streets and cycle paths by [OSRM](https://project-osrm.org) on OpenStreetMap data, from each area's centre to each destination's, and stored in `src/lib/cycle-times.json`. They are the router's times for an unhurried rider, so treat them as a fair comparison between areas and not a promise. Run `npm run cycle` after adding or moving an area or destination.
- **Parks** are counted as pins, so one huge park counts the same as a pocket garden, and a park whose pin sits outside the walk radius is missed even when its edge is nearby.
- **Area descriptions** are hand-written, and each area is drawn as a circle around its centre rather than its official boundary.

## Project layout

- `src/lib/areas.ts`: the areas, their taglines, rent estimates and commute destinations
- `src/lib/categories.ts`: categories, slider levels and presets
- `src/lib/scoring.ts`: counting, scoring, the joint score and ranking
- `src/lib/cycle-times.json`: routed cycle times, written by `scripts/fetch-cycle-times.mjs`
- `src/lib/url-state.ts`: reading and writing the shareable URL
- `src/components/`: the map, wishlist, ranking, area card and shortlist
- `scripts/fetch-places.mjs`: the Google Places and OpenStreetMap download
- `scripts/classify.mjs`, `scripts/place-overrides.json`: which category each place belongs to

Built with Next.js, Tailwind, shadcn/ui and MapLibre. Map tiles from [OpenFreeMap](https://openfreemap.org); map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors.
