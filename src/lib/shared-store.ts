import {
  MAX_OPS,
  applyOp,
  cleanShared,
  emptyShared,
  toOps,
  type Op,
  type Shared,
} from "./shared";

/**
 * Keeps the visits, swipes and rents for the browser. With no shared space
 * they live in this browser's storage. With one, every change is shown at
 * once, sent to the server, and the server's copy is fetched again every so
 * often so the other phone's changes turn up.
 */

export type ShareStatus =
  /** No shared space: everything stays on this phone. */
  | "local"
  | "loading"
  | "synced"
  | "saving"
  /** The last request failed. Changes are kept and sent again. */
  | "offline"
  /** The space in the link does not exist, or has expired. */
  | "missing";

export type ShareSnapshot = { room: string | null; shared: Shared; status: ShareStatus };

export class ShareError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

const LOCAL_KEY = "manc-match:shared";
const ROOM_KEY = "manc-match:room";
const cacheKey = (room: string) => `manc-match:room:${room}`;

function read(key: string): Shared {
  try {
    return cleanShared(JSON.parse(window.localStorage.getItem(key) ?? "null"));
  } catch {
    return emptyShared();
  }
}

function write(key: string, shared: Shared | null) {
  try {
    if (shared) window.localStorage.setItem(key, JSON.stringify(shared));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage can be full or switched off. The page still works until it is closed.
  }
}

/** The shared space this browser was last in, so the bare address opens it again. */
export function rememberedRoom(): string | null {
  try {
    return window.localStorage.getItem(ROOM_KEY);
  } catch {
    return null;
  }
}

function remember(room: string | null) {
  try {
    if (room) window.localStorage.setItem(ROOM_KEY, room);
    else window.localStorage.removeItem(ROOM_KEY);
  } catch {
    // As above.
  }
}

const isEmpty = (shared: Shared) =>
  !Object.keys(shared.visits).length &&
  !Object.keys(shared.swipes).length &&
  !Object.keys(shared.rents).length;

async function failure(response: Response) {
  let body: { error?: string; message?: string } = {};
  try {
    body = await response.json();
  } catch {
    // Not JSON: fall through to the general message.
  }
  return new ShareError(
    body.message ?? "The shared space is not answering. Try again in a minute.",
    body.error ?? String(response.status),
  );
}

export class SharedStore {
  private snapshot: ShareSnapshot = { room: null, shared: emptyShared(), status: "local" };
  private listeners = new Set<() => void>();
  private queue: Op[] = [];
  private flushing = false;
  private opened = false;
  /** Goes up with every change made here, so a slow fetch cannot overwrite a newer one. */
  private edits = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private set(patch: Partial<ShareSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    if (patch.shared) {
      write(this.snapshot.room ? cacheKey(this.snapshot.room) : LOCAL_KEY, patch.shared);
    }
    for (const listener of this.listeners) listener();
  }

  /** Switches to a shared space, or back to this phone alone with `null`. */
  open(room: string | null) {
    if (this.opened && room === this.snapshot.room) return;
    this.opened = true;
    this.queue = [];
    this.edits++;
    this.snapshot = {
      room,
      shared: read(room ? cacheKey(room) : LOCAL_KEY),
      status: room ? "loading" : "local",
    };
    for (const listener of this.listeners) listener();
    if (room) {
      remember(room);
      void this.pull();
    }
  }

  /** Makes a change: shown straight away, then saved. */
  send(op: Op) {
    this.edits++;
    this.set({ shared: applyOp(this.snapshot.shared, op) });
    if (!this.snapshot.room) return;
    this.queue.push(op);
    void this.flush();
  }

  /** Fetches the server's copy, or sends anything still waiting to go. */
  async pull() {
    const { room } = this.snapshot;
    if (!room || this.flushing) return;
    if (this.queue.length) return this.flush();
    const edits = this.edits;
    try {
      const response = await fetch(`/api/room/${room}`, { cache: "no-store" });
      if (this.snapshot.room !== room || this.edits !== edits) return;
      if (response.status === 404) {
        this.set({ status: "missing" });
        return;
      }
      if (!response.ok) throw await failure(response);
      const shared = cleanShared((await response.json()).shared);
      if (this.snapshot.room !== room || this.edits !== edits) return;
      this.set({ shared, status: "synced" });
      this.adopt(shared);
    } catch {
      if (this.snapshot.room === room) this.set({ status: "offline" });
    }
  }

  /**
   * On joining a space, anything this phone had written down on its own is
   * added to it, unless the space already has an entry for the same thing.
   */
  private adopt(theirs: Shared) {
    const mine = read(LOCAL_KEY);
    if (isEmpty(mine)) return;
    write(LOCAL_KEY, null);
    const fresh = toOps({
      visits: Object.fromEntries(Object.entries(mine.visits).filter(([k]) => !(k in theirs.visits))),
      swipes: Object.fromEntries(Object.entries(mine.swipes).filter(([k]) => !(k in theirs.swipes))),
      rents: Object.fromEntries(Object.entries(mine.rents).filter(([k]) => !(k in theirs.rents))),
    });
    for (const op of fresh) this.send(op);
  }

  private async flush() {
    const { room } = this.snapshot;
    if (!room || this.flushing || !this.queue.length) return;
    this.flushing = true;
    this.set({ status: "saving" });
    const batch = this.queue.slice(0, MAX_OPS);
    let again = false;
    try {
      const response = await fetch(`/api/room/${room}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ops: batch }),
      });
      if (this.snapshot.room !== room) return;
      if (response.status === 404) {
        this.queue = [];
        this.set({ status: "missing" });
        return;
      }
      if (!response.ok) throw await failure(response);
      let shared = cleanShared((await response.json()).shared);
      if (this.snapshot.room !== room) return;
      this.queue = this.queue.slice(batch.length);
      // Anything changed while the request was on its way goes back on top.
      for (const op of this.queue) shared = applyOp(shared, op);
      this.set({ shared, status: this.queue.length ? "saving" : "synced" });
      again = this.queue.length > 0;
    } catch {
      if (this.snapshot.room === room) this.set({ status: "offline" });
    } finally {
      this.flushing = false;
    }
    if (again) void this.flush();
  }

  /** Starts a shared space holding what this phone has, and returns its id. */
  async start(): Promise<string> {
    let response: Response;
    try {
      response = await fetch("/api/room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ops: toOps(this.snapshot.shared) }),
      });
    } catch {
      throw new ShareError("Could not reach the server. Check your connection and try again.", "network");
    }
    if (!response.ok) throw await failure(response);
    const { id, shared } = (await response.json()) as { id: string; shared: unknown };
    write(cacheKey(id), cleanShared(shared));
    // It is all in the space now, so the copy kept for this phone alone can go.
    write(LOCAL_KEY, null);
    return id;
  }

  /** Before leaving a space: keeps a copy of it on this phone, and forgets the space. */
  keepCopy() {
    write(LOCAL_KEY, this.snapshot.shared);
    remember(null);
  }
}
