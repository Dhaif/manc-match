# Manc Match

A playful neighbourhood matchmaker for Manchester. Slide what you care about (bakeries, highly rated restaurants, gyms, green space and more) and 29 areas of Greater Manchester light up on the map and re-rank themselves live.

## What it does

- **Wishlist sliders**: 11 categories, each from "Don't mind" to "Must have". One-tap vibe presets set a starting mix.
- **Describe the area**: type a sentence such as "quiet, good bakeries, 25 minutes from MediaCity, under £1,100" and the sliders, cycle pins, cuisines and rent limit set themselves. The model only fills in the wishlist; the scores are still worked out the same way.
- **Two of us**: a second person gets their own sliders, name, favourite cuisines and places to cycle to. The map then ranks areas by a joint score, and the area card, ranking and shortlist show each person's own match beside it.
- **Live map**: each area glows warmer as its match improves, the top three get a numbered pill, and every matching place appears as a dot when you zoom in. Where pills would overlap, the weaker match shrinks to a dot. The whole-city view re-fits when the window changes size, until you move the map yourself.
- **Your own places**: each person can add up to four places to cycle to (an office, a climbing wall, a parent's house) by postcode, by name or by tapping the map, each with an optional time limit. Times are routed along real streets.
- **Favourite cuisines**: pick up to six, and highly rated restaurants serving them count three times.
- **Deal-breakers**: a rent ceiling for a one-bed or a two-bed, and the cycle limits. When an area is ruled out or scores low, its card says which wish or limit is responsible and what would have to give.
- **Area cards**: match score, per-category counts, places on the doorstep, crime, traffic noise and green space, a planned Saturday that opens as a walking route, a link to live listings, and a link to check ratings on Google Maps.
- **Flat checker**: put in a listing's postcode to score that exact spot and see where it would rank.
- **Swipe the areas**: go through the areas on gut feel, with no scores shown, then see where you both said yes and where your gut disagrees with your sliders.
- **Blind round**: send a link with your wishlist sealed inside. The other person fills in theirs without seeing it, then the reveal shows how far you agree.
- **Visit log**: after a trip, give an area a score out of five and a note. Rents you find yourselves replace the estimates.
- **Shortlist**: favourite up to three areas and compare them side by side.
- **Shareable**: every slider, pin, filter and favourite lives in the URL, so a copied link opens the same view, with both wishlists when there are two.
- **Shared space**: visits, swipes and your own rents can be kept in a small database, so both phones show the same thing. Without one they stay in each browser.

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
| `npm test`      | Tests for the category rules, scoring, links and the shared space |
| `npm run data`  | Re-download the places snapshot (needs a Google key)      |
| `npm run cycle` | Re-route the cycle times (one free request, no key)       |
| `npm run context` | Re-download green space, big roads and crime figures (free, no key) |

## Deploy to Vercel

The app deploys with the defaults. The shared space reads the two variables below. Asking in plain English uses Vercel AI Gateway: on a deployment the project's own token is enough, and locally it needs `AI_GATEWAY_API_KEY` in `.env.local`. The manc-match project is capped at $3 a month of gateway spend. Refreshing the snapshot needs `GOOGLE_MAPS_API_KEY` in the environment of the machine that runs `npm run data`.

- **From Git**: push this repository to GitHub, GitLab or Bitbucket, then import it at [vercel.com/new](https://vercel.com/new).
- **From your machine**: run `npx vercel` in the project folder, then `npx vercel --prod`.

## The shared space

Visit scores, notes, swipes and your own rent figures are kept in each browser until you start a shared space from the Play tab. Starting one needs a Redis database:

1. In the Vercel dashboard, open the project, then **Storage**, and add **Upstash for Redis** on the Free plan, connected to every environment. The free plan allows 500,000 commands a month and needs no payment method.
2. Redeploy, so the new variables reach the app.

The integration sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`; the app also accepts `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Without them on Vercel, the app tells you the shared space is not switched on and keeps everything on the phone. Run locally without them, a copy in memory stands in, which is lost when the server stops.

How it behaves:

- Starting a space uploads what the browser already holds and puts `room=…` in the link. Send the copied link to the other person.
- The id in the link is 128 random bits and is the only key to the space: anyone with the link can read and change it, and nobody else can find it. There are no accounts.
- An open tab checks for changes every 20 seconds while it is on screen, about 700 commands an hour. A space nobody opens for 400 days is deleted.
- Visits and swipes are filed under the first or second person in the link, so both of you should use the link with both wishlists in it.
- The routes are `POST /api/room` to start a space, and `GET` and `POST /api/room/{id}` to read and change one. Each address may start 10 spaces an hour and make 120 requests a minute.

## How the match score works

1. `npm run data` pulls points of interest from Google Places into `public/data/places.json`, and tram and train stops from OpenStreetMap. Every Google place keeps its star rating and review count, and is filed under one category (see below).
2. For each area, the app counts the places within a 10-minute walk (800 m) of its centre. Green space is measured in hectares within 1.2 km, from the outlines of the parks. A highly rated restaurant serving one of your favourite cuisines counts as three.
3. Each count is put on a log scale against the best-served area for that category, giving a 0 to 1 strength. The first few places count for more than the fiftieth.
4. The match is the average of those strengths, weighted by the sliders. "Must have" counts double and rules out any area with none nearby.
5. With two people, each gets their own match and the joint score is three quarters of the lower one plus a quarter of the higher one. An area you both like therefore beats one that thrills one of you and bores the other. A deal-breaker from either person rules an area out, and someone who has not picked anything yet has no say.
6. The flat checker scores a postcode the same way, around the flat instead of an area's centre, and against the same best-served areas, so its score can be compared with theirs.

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
- **Rents** in `src/lib/areas.ts` are hand-estimated ballpark figures for a one-bed flat. A two-bed is that figure times the ratio of two-bed to one-bed rents in the area's council, from the ONS Price Index of Private Rents for October 2026. They are useful for comparing areas, not for budgeting: follow the listings link on the card, and type in what you find to replace the estimate.
- **Cycle times** are routed along real streets and cycle paths by [OSRM](https://project-osrm.org) on OpenStreetMap data. They are the router's times for an unhurried rider, so treat them as a fair comparison between areas and not a promise. Times to the built-in destinations are stored in `src/lib/cycle-times.json`; run `npm run cycle` after adding or moving an area or destination. Times to your own pins and from a flat are asked of the public router run by [FOSSGIS](https://routing.openstreetmap.de) when you add them and kept in the browser. Until they arrive, or if the router cannot be reached, the app uses an estimate from the straight-line distance and says so under the pin.
- **Green space** is the outlines of parks, nature reserves, recreation grounds and named woods from OpenStreetMap, so a large park counts for more than a pocket garden and a park counts from its nearest edge. Golf courses, cemeteries, allotments and grounds named as a school's or a club's are left out. Open ground that nobody has mapped as one of these is missed.
- **Crime** is the crime measure of the English Indices of Deprivation 2025, which ranks every neighbourhood of about 1,500 people in England by recorded crime. An area's figure is the average over the postcodes within a 10-minute walk of its centre, shown as the share of English neighbourhoods with more crime. police.uk publishes no street-level figures for Greater Manchester, which is why the app does not use it. The figures are several years old by the time they are published, and a busy centre scores badly partly because so many people pass through it. Crime is shown for context and is not part of the score.
- **Traffic noise** is a guess from distance, using roads from OpenStreetMap: a motorway within 250 m, a dual carriageway within 120 m or another A-road within 50 m. It knows nothing of traffic levels, barriers or flight paths.
- **Places by name** are found with OpenStreetMap's [Nominatim](https://nominatim.org) search and postcodes with [postcodes.io](https://postcodes.io). Both are asked only when you press search.
- **The flat checker** only knows the places in the snapshot, so a flat near the edge of an area is missing some of what is near it, and one outside every area gets no score. The checker says which applies.
- **Area descriptions** are hand-written, and each area is drawn as a circle around its centre rather than its official boundary.

## Project layout

- `src/lib/areas.ts`: the areas, their taglines, rent estimates, listing links and commute destinations
- `src/lib/categories.ts`: categories, slider levels and presets
- `src/lib/scoring.ts`: counting, scoring, the joint score and ranking
- `src/lib/geo.ts`: green space and big roads near a point
- `src/lib/why.ts`, `day.ts`, `flat.ts`, `play.ts`: what holds an area back, the planned Saturday, the flat checker, and the blind round and swipe summaries
- `src/lib/lookup.ts`, `hooks.ts`: postcode, place and route lookups, and the hooks that cache them
- `src/lib/cycle-times.json`: routed cycle times, written by `scripts/fetch-cycle-times.mjs`
- `src/lib/safety.json`, `public/data/green.json`, `public/data/roads.json`: written by `scripts/fetch-context.mjs`
- `src/lib/ask.ts`, `src/app/api/ask/`: turning a sentence into wishlist settings
- `src/lib/url-state.ts`: reading and writing the shareable URL
- `src/lib/shared.ts`, `shared-store.ts`: visits, swipes and rents, and keeping them in step with the server
- `src/lib/server/`, `src/app/api/room/`: the shared space's Redis store and routes
- `src/components/`: the map, wishlist, ranking, area card, shortlist, flat checker and Play tab
- `scripts/fetch-places.mjs`: the Google Places and OpenStreetMap download
- `scripts/classify.mjs`, `scripts/place-overrides.json`: which category each place belongs to

Built with Next.js, Tailwind, shadcn/ui and MapLibre. Map tiles from [OpenFreeMap](https://openfreemap.org); map data, green space, roads, routes and place search © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Crime figures from the English Indices of Deprivation 2025 and rent ratios from the Office for National Statistics, both under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
