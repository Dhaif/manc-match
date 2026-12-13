import { describe, expect, it } from "vitest";
import { createRoom, readRoom, storeKind, withinLimit, writeRoom } from "../server/room-store";
import { applyOp, cleanOp, cleanShared, emptyShared, toOps, type Op } from "../shared";

describe("changes", () => {
  it("accepts a visit, a swipe and a rent", () => {
    expect(cleanOp({ t: "visit", person: 1, area: "chorlton", score: 4, note: "  Lovely  " })).toEqual({
      t: "visit",
      person: 1,
      area: "chorlton",
      score: 4,
      note: "Lovely",
    });
    expect(cleanOp({ t: "swipe", person: 0, area: "sale", value: "m" })).toBeTruthy();
    expect(cleanOp({ t: "rent", area: "sale", beds: 2, value: "1250.4" })).toEqual({
      t: "rent",
      area: "sale",
      beds: 2,
      value: 1250,
    });
  });

  it("turns away anything malformed", () => {
    const bad: unknown[] = [
      null,
      "visit",
      { t: "visit", person: 2, area: "chorlton", score: 4, note: "" },
      { t: "visit", person: 0, area: "atlantis", score: 4, note: "" },
      { t: "visit", person: 0, area: "__proto__", score: 4, note: "" },
      { t: "visit", person: 0, area: "chorlton", score: 6, note: "" },
      { t: "visit", person: 0, area: "chorlton", score: 2.5, note: "" },
      { t: "visit", person: 0, area: "chorlton", score: 3, note: 7 },
      { t: "swipe", person: 0, area: "chorlton", value: "maybe" },
      { t: "rent", area: "chorlton", beds: 3, value: 1000 },
      { t: "rent", area: "chorlton", beds: 1, value: 20 },
      { t: "rent", area: "chorlton", beds: 1, value: 99999 },
      { t: "delete-everything", area: "chorlton" },
    ];
    for (const op of bad) expect(cleanOp(op)).toBeNull();
  });

  it("cuts a long note to length", () => {
    const op = cleanOp({ t: "visit", person: 0, area: "chorlton", score: 0, note: "x".repeat(1000) });
    expect(op?.t === "visit" && op.note.length).toBe(280);
  });

  it("applies and takes back changes without touching the original", () => {
    const start = emptyShared();
    const visited = applyOp(start, { t: "visit", person: 0, area: "chorlton", score: 5, note: "Yes" }, "2026-12-13");
    expect(start.visits).toEqual({});
    expect(visited.visits).toEqual({ "0:chorlton": { score: 5, note: "Yes", at: "2026-12-13" } });
    expect(applyOp(visited, { t: "visit", person: 0, area: "chorlton", score: 0, note: "" }).visits).toEqual({});
    const rented = applyOp(visited, { t: "rent", area: "sale", beds: 2, value: 1300 });
    expect(rented.rents).toEqual({ "sale:2": 1300 });
    expect(applyOp(rented, { t: "rent", area: "sale", beds: 2, value: null }).rents).toEqual({});
  });

  it("turns a copy into changes and back", () => {
    const ops: Op[] = [
      { t: "visit", person: 1, area: "west-didsbury", score: 3, note: "Busy road" },
      { t: "swipe", person: 0, area: "west-didsbury", value: "y" },
      { t: "rent", area: "heaton-moor", beds: 1, value: 975 },
    ];
    const shared = ops.reduce((s, op) => applyOp(s, op, "2026-12-13"), emptyShared());
    expect(toOps(shared)).toEqual(ops);
  });

  it("keeps only the well-formed parts of a stored copy", () => {
    const shared = cleanShared({
      visits: {
        "0:chorlton": { score: 4, note: "Good", at: "2026-11-01" },
        "0:nowhere": { score: 4, note: "", at: "2026-11-01" },
        "9:chorlton": { score: 4, note: "", at: "2026-11-01" },
        "1:sale": "not a visit",
      },
      swipes: { "0:sale": "y", "1:sale": "x" },
      rents: { "sale:1": 1100, "sale:7": 1100, "hale:1": "cheap" },
    });
    expect(shared).toEqual({
      visits: { "0:chorlton": { score: 4, note: "Good", at: "2026-11-01" } },
      swipes: { "0:sale": "y" },
      rents: { "sale:1": 1100 },
    });
    expect(cleanShared("nonsense")).toEqual(emptyShared());
  });
});

describe("the store, off Vercel", () => {
  it("uses the copy in memory when no database is set", () => {
    expect(storeKind()).toBe("memory");
  });

  it("creates a space with an unguessable id, then reads and writes it", async () => {
    const first = await createRoom([{ t: "swipe", person: 0, area: "chorlton", value: "y" }]);
    const second = await createRoom([]);
    expect(first.id).toMatch(/^[0-9a-f]{32}$/);
    expect(second.id).not.toBe(first.id);
    expect(first.shared.swipes).toEqual({ "0:chorlton": "y" });

    const after = await writeRoom(first.id, [
      { t: "visit", person: 1, area: "chorlton", score: 4, note: "Nice bakery" },
      { t: "swipe", person: 0, area: "chorlton", value: null },
      { t: "rent", area: "chorlton", beds: 1, value: 1150 },
    ]);
    expect(after?.swipes).toEqual({});
    expect(after?.visits["1:chorlton"]).toMatchObject({ score: 4, note: "Nice bakery" });
    expect(await readRoom(first.id)).toEqual(after);
    expect((await readRoom(second.id))?.rents).toEqual({});
  });

  it("has nothing for a space that was never created", async () => {
    expect(await readRoom("0".repeat(32))).toBeNull();
    expect(await writeRoom("0".repeat(32), [{ t: "swipe", person: 0, area: "sale", value: "y" }])).toBeNull();
  });

  it("stops counting past the limit", async () => {
    const who = `test-${Math.random()}`;
    expect(await withinLimit("t", who, 2, 3600)).toBe(true);
    expect(await withinLimit("t", who, 2, 3600)).toBe(true);
    expect(await withinLimit("t", who, 2, 3600)).toBe(false);
    expect(await withinLimit("t", `${who}-other`, 2, 3600)).toBe(true);
  });
});
