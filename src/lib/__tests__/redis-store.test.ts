import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * A stand-in for Upstash's REST API: it takes a pipeline of commands as JSON
 * and answers each with {result}. Only the commands the store sends are here.
 */
const hashes = new Map<string, Map<string, string>>();
const counters = new Map<string, number>();
const ttl = new Map<string, number>();
const seen: { auth: string | undefined; commands: (string | number)[][] }[] = [];

function run([name, key, ...args]: (string | number)[]): unknown {
  const k = String(key);
  const hash = hashes.get(k);
  switch (name) {
    case "HSET": {
      const target = hash ?? new Map<string, string>();
      hashes.set(k, target);
      for (let i = 0; i + 1 < args.length; i += 2) target.set(String(args[i]), String(args[i + 1]));
      return args.length / 2;
    }
    case "HDEL":
      return hash?.delete(String(args[0])) ? 1 : 0;
    case "HEXISTS":
      return hash?.has(String(args[0])) ? 1 : 0;
    case "HGETALL":
      return hash ? [...hash.entries()].flat() : [];
    case "EXPIRE":
      ttl.set(k, Number(args[0]));
      return 1;
    case "TTL":
      return ttl.get(k) ?? -2;
    case "INCR":
      counters.set(k, (counters.get(k) ?? 0) + 1);
      return counters.get(k);
    default:
      throw new Error(`Unexpected command ${name}`);
  }
}

let server: Server;
let store: typeof import("../server/room-store");

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      if (request.url !== "/pipeline" || request.headers.authorization !== "Bearer secret-token") {
        response.writeHead(401).end("{}");
        return;
      }
      const commands = JSON.parse(body);
      seen.push({ auth: request.headers.authorization, commands });
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(commands.map((c: (string | number)[]) => ({ result: run(c) }))));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  vi.stubEnv("KV_REST_API_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("KV_REST_API_TOKEN", "secret-token");
  vi.resetModules();
  store = await import("../server/room-store");
});

afterAll(() => {
  vi.unstubAllEnvs();
  server.close();
});

describe("the store, on Redis", () => {
  it("uses the database once its variables are set", () => {
    expect(store.storeKind()).toBe("redis");
  });

  it("keeps a space in one hash that expires if nobody comes back", async () => {
    const { id } = await store.createRoom([{ t: "rent", area: "sale", beds: 2, value: 1300 }]);
    const hash = hashes.get(`room:${id}`)!;
    expect(hash.get("r:sale:2")).toBe("1300");
    expect(hash.get("meta")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(ttl.get(`room:${id}`)).toBe(400 * 24 * 60 * 60);
  });

  it("writes, removes and reads back", async () => {
    const { id } = await store.createRoom([{ t: "swipe", person: 1, area: "hale", value: "n" }]);
    const after = await store.writeRoom(id, [
      { t: "visit", person: 0, area: "hale", score: 2, note: "Too far out" },
      { t: "swipe", person: 1, area: "hale", value: null },
    ]);
    expect(after).toMatchObject({ swipes: {}, visits: { "0:hale": { score: 2, note: "Too far out" } } });
    expect(await store.readRoom(id)).toEqual(after);
    expect(hashes.get(`room:${id}`)!.has("s:1:hale")).toBe(false);
  });

  it("will not write to a space it did not create", async () => {
    const id = "f".repeat(32);
    expect(await store.writeRoom(id, [{ t: "swipe", person: 0, area: "sale", value: "y" }])).toBeNull();
    expect(await store.readRoom(id)).toBeNull();
    expect(hashes.has(`room:${id}`)).toBe(false);
  });

  it("reads a space in one round trip", async () => {
    const { id } = await store.createRoom([]);
    const before = seen.length;
    await store.readRoom(id);
    expect(seen.length - before).toBe(1);
  });

  it("counts requests per address in the database", async () => {
    expect(await store.withinLimit("read", "1.2.3.4", 1, 60)).toBe(true);
    expect(await store.withinLimit("read", "1.2.3.4", 1, 60)).toBe(false);
  });

  it("reports a database that cannot be reached", async () => {
    vi.stubEnv("KV_REST_API_URL", "http://127.0.0.1:9");
    vi.resetModules();
    const broken = await import("../server/room-store");
    await expect(broken.readRoom("a".repeat(32))).rejects.toBeInstanceOf(broken.StoreError);
  });
});
