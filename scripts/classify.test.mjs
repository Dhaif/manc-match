import assert from "node:assert/strict";
import { test } from "node:test";

import { candidatesFromSnapshot, classify, cuisineOf, rehome } from "./classify.mjs";

const config = {
  highlyRatedMin: 4.5,
  highlyRatedMinReviews: 25,
  minReviews: 5,
  googleIds: ["bakery", "coffee", "restaurant", "pub", "gym", "park", "books", "grocery", "deli", "culture"],
};

const place = (fields) => ({
  name: "Somewhere",
  lat: 53.48,
  lng: -2.24,
  rating: 4.7,
  reviews: 300,
  cuisine: "",
  type: "",
  found: [],
  ...fields,
});

/** A place as a fresh download describes it. */
const fresh = (type, types, fields = {}) =>
  place({ type, types, cuisine: cuisineOf(types), found: [], ...fields });

test("a tapas bar Google files as a bar is a restaurant, and only a restaurant", () => {
  const canPetit = fresh("bar", ["bar", "spanish_restaurant", "restaurant"], {
    name: "Can Petit",
    rating: 5,
    reviews: 456,
    found: ["restaurant", "pub"],
  });
  assert.equal(classify(canPetit, config), "restaurant");
});

test("the same holds for a place read back from the old snapshot", () => {
  const canPetit = place({ name: "Can Petit", rating: 5, reviews: 456, cuisine: "Spanish", found: ["restaurant", "pub"] });
  assert.equal(classify(canPetit, config), "restaurant");
});

test("a pub that serves food stays a pub", () => {
  assert.equal(classify(place({ found: ["restaurant", "pub"] }), config), "pub");
  assert.equal(classify(place({ cuisine: "British", found: ["restaurant", "pub"] }), config), "pub");
  assert.equal(
    classify(fresh("pub", ["pub", "bar", "british_restaurant", "restaurant"], { found: ["restaurant", "pub"] }), config),
    "pub",
  );
});

test("a coffee chain is not a highly rated restaurant", () => {
  const chain = fresh("coffee_shop", ["coffee_shop", "cafe", "breakfast_restaurant", "restaurant"], {
    found: ["restaurant", "coffee"],
  });
  assert.equal(classify(chain, config), "coffee");
});

test("a café with a real cuisine counts as a restaurant when it is highly rated", () => {
  const types = ["cafe", "persian_restaurant", "restaurant"];
  assert.equal(classify(fresh("cafe", types, { found: ["restaurant", "coffee"] }), config), "restaurant");
  assert.equal(classify(fresh("cafe", types, { rating: 4.3, found: ["restaurant", "coffee"] }), config), "coffee");
});

test("a cinema, a theatre and a grocer are never restaurants", () => {
  assert.equal(classify(place({ found: ["restaurant", "culture"] }), config), "culture");
  assert.equal(classify(place({ cuisine: "Polish", found: ["restaurant", "grocery"] }), config), "grocery");
});

test("a restaurant needs the rating and the reviews", () => {
  const types = ["italian_restaurant", "restaurant"];
  assert.equal(classify(fresh("italian_restaurant", types, { found: ["restaurant"] }), config), "restaurant");
  assert.equal(classify(fresh("italian_restaurant", types, { rating: 4.4, found: ["restaurant"] }), config), null);
  assert.equal(classify(fresh("italian_restaurant", types, { reviews: 24, found: ["restaurant"] }), config), null);
});

test("a restaurant that also turned up in the bar search is not a pub", () => {
  const types = ["italian_restaurant", "restaurant", "bar"];
  assert.equal(
    classify(fresh("italian_restaurant", types, { rating: 4.2, found: ["restaurant", "pub"] }), config),
    null,
  );
});

test("the primary type has to agree with the category", () => {
  assert.equal(classify(fresh("vape_shop", ["vape_shop", "book_store"], { found: ["books"] }), config), null);
  assert.equal(classify(fresh("book_store", ["book_store"], { found: ["books"] }), config), "books");
});

test("a square with no primary type can still be a park", () => {
  assert.equal(classify(fresh("", ["park", "point_of_interest"], { found: ["park"] }), config), "park");
});

test("listings nobody has reviewed are left out", () => {
  assert.equal(classify(place({ rating: null, reviews: 0, found: ["bakery"] }), config), null);
  assert.equal(classify(place({ rating: 5, reviews: 4, found: ["bakery"] }), config), null);
  assert.equal(classify(place({ rating: 5, reviews: 5, found: ["bakery"] }), config), "bakery");
});

test("newsagents are not bookshops and allotments are not parks", () => {
  assert.equal(classify(place({ name: "City News", found: ["books"] }), config), null);
  assert.equal(classify(place({ name: "Newslink", found: ["books"] }), config), null);
  assert.equal(classify(place({ name: "Humphrey Park Allotment", found: ["park"] }), config), null);
  assert.equal(classify(place({ name: "Wimmy Foods Parking", found: ["grocery"] }), config), null);
});

test("hand corrections move a place or drop it", () => {
  const overrides = { volta: "restaurant", printworks: "culture", "absolutely sports": null };
  assert.equal(classify(place({ name: "Volta", found: ["restaurant", "pub"] }), config, overrides), "restaurant");
  assert.equal(classify(place({ name: "Volta", rating: 4.2, found: ["restaurant", "pub"] }), config, overrides), null);
  assert.equal(classify(place({ name: "Printworks", found: ["pub", "gym", "culture"] }), config, overrides), "culture");
  assert.equal(classify(place({ name: "Absolutely Sports", found: ["deli"] }), config, overrides), null);
});

test("every place ends up in one category, and the same listing entered twice counts once", () => {
  const snapshot = {
    restaurant: [
      { name: "Can Petit", lat: 53.4845, lng: -2.2262, rating: 5, reviews: 456, cuisine: "Spanish" },
      { name: "Port Street Beer House", lat: 53.482, lng: -2.232, rating: 4.6, reviews: 2897 },
    ],
    pub: [
      { name: "Can Petit", lat: 53.4845, lng: -2.2262, rating: 5, reviews: 456 },
      { name: "Port Street Beer House", lat: 53.482, lng: -2.232, rating: 4.6, reviews: 2897 },
      { name: "Made of Stone Bar", lat: 53.485027, lng: -2.239763, rating: 4.3, reviews: 403 },
      { name: "Made Of Stone Bar", lat: 53.48502, lng: -2.239887, rating: 3.6, reviews: 10 },
    ],
  };
  const sorted = rehome(candidatesFromSnapshot(snapshot, config.googleIds), config);
  assert.deepEqual(sorted.restaurant.map((p) => p.name), ["Can Petit"]);
  assert.deepEqual(sorted.pub.map((p) => `${p.name} ${p.reviews}`), [
    "Port Street Beer House 2897",
    "Made of Stone Bar 403",
  ]);
});

test("sorting the result again changes nothing", () => {
  const snapshot = {
    restaurant: [{ name: "Can Petit", lat: 53.4845, lng: -2.2262, rating: 5, reviews: 456, cuisine: "Spanish" }],
    pub: [
      { name: "Can Petit", lat: 53.4845, lng: -2.2262, rating: 5, reviews: 456 },
      { name: "Britons Protection", lat: 53.4747, lng: -2.2467, rating: 4.5, reviews: 2628 },
    ],
    coffee: [{ name: "Starbucks Coffee", lat: 53.48, lng: -2.24, rating: 4.5, reviews: 778, type: "coffee_shop", cuisine: "Breakfast" }],
  };
  const names = (sorted) =>
    Object.fromEntries(Object.entries(sorted).map(([id, places]) => [id, places.map((p) => p.name)]));
  const once = rehome(candidatesFromSnapshot(snapshot, config.googleIds), config);
  const twice = rehome(candidatesFromSnapshot(once, config.googleIds), config);
  assert.deepEqual(names(twice), names(once));
  assert.deepEqual(names(once).restaurant, ["Can Petit"]);
  assert.deepEqual(names(once).coffee, ["Starbucks Coffee"]);
});
