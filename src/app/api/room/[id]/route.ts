import { guarded, json, readOps } from "@/lib/server/room-http";
import { readRoom, writeRoom } from "@/lib/server/room-store";
import { isRoomId } from "@/lib/url-state";

type Context = { params: Promise<{ id: string }> };

const missing = () =>
  json({ error: "not-found", message: "That shared space does not exist, or has expired." }, 404);

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isRoomId(id)) return missing();
  return guarded(request, { what: "read", max: 120, seconds: 60 }, async () => {
    const shared = await readRoom(id);
    return shared ? json({ shared }) : missing();
  });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isRoomId(id)) return missing();
  return guarded(request, { what: "write", max: 120, seconds: 60 }, async () => {
    const ops = await readOps(request, true);
    if (ops instanceof Response) return ops;
    const shared = await writeRoom(id, ops);
    return shared ? json({ shared }) : missing();
  });
}
