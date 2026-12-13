export type Council = "Manchester" | "Salford" | "Trafford" | "Stockport" | "Bury";
export type Beds = 1 | 2;

export type Area = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  council: Council;
  /** Rightmove's own number for this place, used to link to live listings. */
  rightmove: number;
  tagline: string;
  /**
   * Ballpark monthly rent for a one-bed flat, in pounds. Hand-estimated,
   * not from a live feed: good for comparing areas, not for budgeting.
   */
  rent: number;
  /** Radius of the highlight drawn on the map, in metres. */
  displayRadius: number;
  /** Which side of the label pins to the centre, to keep close neighbours from stacking. */
  labelAnchor?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
};

const CITY = 480;
const SUBURB = 800;

export const AREAS: Area[] = [
  { id: "northern-quarter", name: "Northern Quarter", lat: 53.4835, lng: -2.2351, council: "Manchester", rightmove: 93811, tagline: "Record shops, street art and a bar behind every unmarked door.", rent: 1250, displayRadius: CITY, labelAnchor: "bottom-right" },
  { id: "ancoats", name: "Ancoats & New Islington", lat: 53.4838, lng: -2.2255, council: "Manchester", rightmove: 78669, tagline: "Old mills, a marina and a queue for whatever just opened.", rent: 1300, displayRadius: CITY, labelAnchor: "bottom-left" },
  { id: "castlefield", name: "Castlefield", lat: 53.4758, lng: -2.2557, council: "Manchester", rightmove: 86758, tagline: "Canals, viaducts and a pint by the water when the sun shows up.", rent: 1300, displayRadius: CITY, labelAnchor: "top-right" },
  { id: "salford-quays", name: "Salford Quays", lat: 53.4727, lng: -2.295, council: "Salford", rightmove: 79205, tagline: "Waterside flats, MediaCity on the doorstep and big skies.", rent: 1150, displayRadius: SUBURB },
  { id: "hulme", name: "Hulme", lat: 53.466, lng: -2.2482, council: "Manchester", rightmove: 13257, tagline: "A short cycle to everywhere, with a community garden to match.", rent: 1000, displayRadius: SUBURB, labelAnchor: "top-left" },
  { id: "old-trafford", name: "Old Trafford", lat: 53.4608, lng: -2.2755, council: "Trafford", rightmove: 18975, tagline: "Terraces between two stadiums and a quick tram into town.", rent: 950, displayRadius: SUBURB },
  { id: "whalley-range", name: "Whalley Range", lat: 53.4494, lng: -2.2575, council: "Manchester", rightmove: 26596, tagline: "Leafy avenues, big Victorian houses and a quieter pace.", rent: 900, displayRadius: SUBURB },
  { id: "chorlton", name: "Chorlton", lat: 53.4425, lng: -2.2772, council: "Manchester", rightmove: 6323, tagline: "Independent everything, with the water park and meadows next door.", rent: 1050, displayRadius: SUBURB },
  { id: "stretford", name: "Stretford", lat: 53.4457, lng: -2.307, council: "Trafford", rightmove: 23588, tagline: "A town centre mid-makeover, on the canal and the tram.", rent: 900, displayRadius: SUBURB },
  { id: "rusholme", name: "Rusholme", lat: 53.4525, lng: -2.2189, council: "Manchester", rightmove: 21304, tagline: "The Curry Mile, late-night dessert and two parks to choose from.", rent: 900, displayRadius: SUBURB },
  { id: "fallowfield", name: "Fallowfield", lat: 53.4448, lng: -2.2215, council: "Manchester", rightmove: 9701, tagline: "Student heartland: lively, cheap eats and never quite asleep.", rent: 900, displayRadius: SUBURB },
  { id: "withington", name: "Withington", lat: 53.4336, lng: -2.2293, council: "Manchester", rightmove: 27207, tagline: "A proper village high street with murals and a lot of community spirit.", rent: 950, displayRadius: SUBURB },
  { id: "west-didsbury", name: "West Didsbury", lat: 53.4272, lng: -2.2421, council: "Manchester", rightmove: 78743, tagline: "Burton Road: small plates, plant shops and brunch as a lifestyle.", rent: 1100, displayRadius: SUBURB },
  { id: "didsbury", name: "Didsbury Village", lat: 53.4168, lng: -2.2321, council: "Manchester", rightmove: 8171, tagline: "Polished and leafy, with gardens and the Mersey a stroll away.", rent: 1100, displayRadius: SUBURB },
  { id: "burnage", name: "Burnage", lat: 53.4296, lng: -2.2059, council: "Manchester", rightmove: 5124, tagline: "Quiet, residential and handily wedged between livelier neighbours.", rent: 850, displayRadius: SUBURB },
  { id: "levenshulme", name: "Levenshulme", lat: 53.4443, lng: -2.1932, council: "Manchester", rightmove: 14958, tagline: "A weekend market, antiques and a neighbourhood on the up.", rent: 850, displayRadius: SUBURB },
  { id: "heaton-moor", name: "Heaton Moor", lat: 53.4225, lng: -2.185, council: "Stockport", rightmove: 72156, tagline: "Wide tree-lined roads and a compact strip of bars and bistros.", rent: 950, displayRadius: SUBURB },
  { id: "stockport", name: "Stockport Old Town", lat: 53.4105, lng: -2.1575, council: "Stockport", rightmove: 1268, tagline: "Cobbled Underbanks, a market hall and a food scene people travel for.", rent: 900, displayRadius: SUBURB },
  { id: "cheadle", name: "Cheadle", lat: 53.3936, lng: -2.2122, council: "Stockport", rightmove: 305, tagline: "A village green, a busy high street and easy access to the countryside.", rent: 950, displayRadius: SUBURB },
  { id: "northenden", name: "Northenden", lat: 53.4062, lng: -2.2589, council: "Manchester", rightmove: 18650, tagline: "Riverside walks along the Mersey and good value for the south side.", rent: 850, displayRadius: SUBURB },
  { id: "sale", name: "Sale", lat: 53.4245, lng: -2.3184, council: "Trafford", rightmove: 1163, tagline: "Canal towpath, the water park and a tram straight into town.", rent: 950, displayRadius: SUBURB },
  { id: "timperley", name: "Timperley", lat: 53.3962, lng: -2.3203, council: "Trafford", rightmove: 24567, tagline: "Calm and suburban, with the canal and the tram both close.", rent: 950, displayRadius: SUBURB },
  { id: "altrincham", name: "Altrincham", lat: 53.3875, lng: -2.349, council: "Trafford", rightmove: 33, tagline: "The market that started the food-hall craze, at the end of the tram line.", rent: 1050, displayRadius: SUBURB },
  { id: "hale", name: "Hale", lat: 53.3783, lng: -2.343, council: "Trafford", rightmove: 11649, tagline: "Smart, village-y and very fond of a long lunch.", rent: 1150, displayRadius: SUBURB },
  { id: "urmston", name: "Urmston", lat: 53.4454, lng: -2.3525, council: "Trafford", rightmove: 25570, tagline: "Down-to-earth town centre with a growing indie streak.", rent: 850, displayRadius: SUBURB },
  { id: "monton", name: "Monton", lat: 53.4915, lng: -2.3514, council: "Salford", rightmove: 66193, tagline: "A village strip of bars and cafés beside the Bridgewater Canal.", rent: 900, displayRadius: SUBURB },
  { id: "worsley", name: "Worsley", lat: 53.4999, lng: -2.3784, council: "Salford", rightmove: 27507, tagline: "Half-timbered houses, canal boats and woodland on the doorstep.", rent: 950, displayRadius: SUBURB },
  { id: "prestwich", name: "Prestwich", lat: 53.5304, lng: -2.286, council: "Bury", rightmove: 20282, tagline: "Heaton Park over the road and a village that punches above its weight.", rent: 950, displayRadius: SUBURB },
  { id: "whitefield", name: "Whitefield", lat: 53.5534, lng: -2.2969, council: "Bury", rightmove: 26735, tagline: "Relaxed north-side suburb with the tram and plenty of green.", rent: 900, displayRadius: SUBURB },
];

export const AREA_BY_ID = Object.fromEntries(AREAS.map((a) => [a.id, a]));

export type Destination = { id: string; label: string; lat: number; lng: number };

export const DESTINATIONS: Destination[] = [
  { id: "centre", label: "City centre (St Peter's Square)", lat: 53.4781, lng: -2.2441 },
  { id: "oxford-road", label: "Oxford Road & the universities", lat: 53.4668, lng: -2.2339 },
  { id: "mediacity", label: "MediaCityUK", lat: 53.4731, lng: -2.2985 },
  { id: "trafford-park", label: "Trafford Park", lat: 53.4718, lng: -2.3209 },
  { id: "airport", label: "Manchester Airport", lat: 53.365, lng: -2.2725 },
  { id: "stockport", label: "Stockport centre", lat: 53.4079, lng: -2.1602 },
];

/**
 * How much more a two-bed costs than a one-bed in each council area, from the
 * ONS Price Index of Private Rents for October 2026. It is applied to the
 * hand-estimated one-bed rents, so two-bed figures are rougher still.
 */
const TWO_BED_RATIO: Record<Council, number> = {
  Manchester: 1244 / 1010,
  Salford: 1090 / 891,
  Trafford: 1209 / 948,
  Stockport: 1047 / 818,
  Bury: 895 / 690,
};

export function estimatedRent(area: Area, beds: Beds) {
  if (beds === 1) return area.rent;
  return Math.round((area.rent * TWO_BED_RATIO[area.council]) / 25) * 25;
}

/** The ends of the rent slider for each size of flat. */
export const RENT_RANGE: Record<Beds, { min: number; max: number }> = {
  1: { min: 800, max: 1400 },
  2: { min: 1000, max: 1800 },
};

export function listingsUrl(area: Area, beds: Beds, budget: number | null) {
  const params = new URLSearchParams({
    locationIdentifier: `REGION^${area.rightmove}`,
    minBedrooms: String(beds),
    maxBedrooms: String(beds),
  });
  if (budget !== null) params.set("maxPrice", String(budget));
  return `https://www.rightmove.co.uk/property-to-rent/find.html?${params}`;
}

export const COMMUTE_MIN = 10;
export const COMMUTE_MAX = 60;
