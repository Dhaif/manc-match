import {
  BookOpen,
  Coffee,
  Croissant,
  Dumbbell,
  ShoppingBasket,
  Store,
  Theater,
  TrainFront,
  Trees,
  UtensilsCrossed,
  Wine,
  type LucideIcon,
} from "lucide-react";

export const CATEGORY_IDS = [
  "bakery",
  "coffee",
  "restaurant",
  "pub",
  "gym",
  "park",
  "transit",
  "books",
  "grocery",
  "deli",
  "culture",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export type Category = {
  id: CategoryId;
  label: string;
  singular: string;
  plural: string;
  color: string;
  icon: LucideIcon;
  /** How far from the area centre a place still counts, in metres. */
  radius: number;
  /** Set when the category is measured in something other than a count of places. */
  unit?: string;
};

const WALK = 800;

/** Star rating a restaurant needs before it counts. Shared with scripts/fetch-places.mjs. */
export const HIGHLY_RATED_MIN = 4.5;
/** Reviews a restaurant needs before its rating is trusted. Shared with scripts/fetch-places.mjs. */
export const HIGHLY_RATED_MIN_REVIEWS = 25;
/**
 * Reviews any other Google place needs before it counts, which keeps out
 * listings nobody has visited. Shared with scripts/fetch-places.mjs.
 */
export const MIN_REVIEWS = 5;

export const CATEGORIES: Category[] = [
  { id: "bakery", label: "Bakeries", singular: "bakery", plural: "bakeries", color: "#d97706", icon: Croissant, radius: WALK },
  { id: "coffee", label: "Coffee spots", singular: "café", plural: "cafés", color: "#92400e", icon: Coffee, radius: WALK },
  { id: "restaurant", label: "Highly rated restaurants", singular: "highly rated restaurant", plural: "highly rated restaurants", color: "#e11d48", icon: UtensilsCrossed, radius: WALK },
  { id: "pub", label: "Pubs & bars", singular: "pub or bar", plural: "pubs & bars", color: "#7c3aed", icon: Wine, radius: WALK },
  { id: "gym", label: "Gyms & fitness", singular: "gym", plural: "gyms", color: "#0891b2", icon: Dumbbell, radius: WALK },
  { id: "park", label: "Parks & green", singular: "park", plural: "parks", color: "#16a34a", icon: Trees, radius: 1200, unit: "ha" },
  { id: "transit", label: "Tram & train", singular: "stop", plural: "tram & train stops", color: "#ca8a04", icon: TrainFront, radius: WALK },
  { id: "books", label: "Bookshops", singular: "bookshop", plural: "bookshops", color: "#be185d", icon: BookOpen, radius: WALK },
  { id: "grocery", label: "Supermarkets", singular: "supermarket", plural: "supermarkets", color: "#2563eb", icon: ShoppingBasket, radius: WALK },
  { id: "deli", label: "Delis & markets", singular: "deli or market", plural: "delis & markets", color: "#65a30d", icon: Store, radius: WALK },
  { id: "culture", label: "Cinema & culture", singular: "venue", plural: "culture venues", color: "#4f46e5", icon: Theater, radius: WALK },
];

export const CATEGORY_BY_ID = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, Category>;

/** "12" for most categories, "38 ha" for green space. */
export function formatAmount(id: CategoryId, amount: number) {
  const unit = CATEGORY_BY_ID[id].unit;
  return unit ? `${amount} ${unit}` : String(amount);
}

export type Weight = 0 | 1 | 2 | 3;

export const WEIGHT_LABELS: Record<Weight, string> = {
  0: "Don't mind",
  1: "Nice to have",
  2: "Important",
  3: "Must have",
};

/** How much each slider step counts in the match score. */
export const WEIGHT_VALUES: Record<Weight, number> = { 0: 0, 1: 1, 2: 2, 3: 4 };

export type Weights = Record<CategoryId, Weight>;

export const emptyWeights = (): Weights =>
  Object.fromEntries(CATEGORY_IDS.map((id) => [id, 0])) as Weights;

export type Preset = {
  id: string;
  label: string;
  blurb: string;
  weights: Partial<Weights>;
};

export const PRESETS: Preset[] = [
  {
    id: "brunch",
    label: "Sunday bruncher",
    blurb: "Pastries, flat whites and somewhere to walk it off",
    weights: { bakery: 3, coffee: 3, restaurant: 2, park: 1, deli: 1 },
  },
  {
    id: "gym",
    label: "6am gym-goer",
    blurb: "Lift, shop, tram, repeat",
    weights: { gym: 3, grocery: 2, transit: 2, coffee: 1 },
  },
  {
    id: "cosy",
    label: "Cosy & green",
    blurb: "Parks, books and a good loaf",
    weights: { park: 3, books: 2, bakery: 2, coffee: 2, deli: 1 },
  },
  {
    id: "night",
    label: "Night owl",
    blurb: "Dinner, drinks, a late film",
    weights: { restaurant: 3, pub: 3, culture: 2, transit: 1 },
  },
  {
    id: "foodie",
    label: "Serious foodie",
    blurb: "Eat out, then cook from the deli",
    weights: { restaurant: 3, deli: 3, bakery: 2, coffee: 1 },
  },
];

export const DEFAULT_WEIGHTS: Weights = {
  ...emptyWeights(),
  bakery: 2,
  coffee: 2,
  restaurant: 2,
  park: 1,
};
