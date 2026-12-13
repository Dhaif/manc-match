import { guarded, json, readOps } from "@/lib/server/room-http";
import { createRoom } from "@/lib/server/room-store";

/** Starts a shared space, filled with whatever the phone that asked already holds. */
export async function POST(request: Request) {
  return guarded(request, { what: "create", max: 10, seconds: 3600 }, async () => {
    const ops = await readOps(request, false);
    if (ops instanceof Response) return ops;
    return json(await createRoom(ops), 201);
  });
}
