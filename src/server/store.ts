import "server-only";
import type { RoomMode } from "@/lib/validation";

export interface RoomRecord {
  roomId: string;
  mode: RoomMode;
  hostKeyHash: Buffer;
  inviteHash: Buffer;
  createdAt: number;
  expiresAt: number;
}

/**
 * Ephemeral room store. The prototype keeps state in process memory, which is
 * correct only because the LAN server is a single process. Production swaps
 * this for a TTL-keyed shared store (see ARCHITECTURE.md §2) behind the same
 * interface.
 */
export interface EphemeralStore {
  put(room: RoomRecord): void;
  get(roomId: string): RoomRecord | undefined;
  delete(roomId: string): void;
  markEnded(roomId: string): void;
  isEnded(roomId: string): boolean;
}

const ENDED_TOMBSTONE_MS = 24 * 60 * 60 * 1000;

export class MemoryStore implements EphemeralStore {
  private rooms = new Map<string, RoomRecord>();
  private ended = new Map<string, number>();

  constructor(private now: () => number = Date.now) {}

  put(room: RoomRecord) {
    this.rooms.set(room.roomId, room);
  }

  get(roomId: string) {
    const room = this.rooms.get(roomId);
    if (room && room.expiresAt <= this.now()) {
      this.delete(roomId);
      this.markEnded(roomId);
      return undefined;
    }
    return room;
  }

  delete(roomId: string) {
    this.rooms.delete(roomId);
  }

  markEnded(roomId: string) {
    this.ended.set(roomId, this.now() + ENDED_TOMBSTONE_MS);
  }

  isEnded(roomId: string) {
    const until = this.ended.get(roomId);
    if (until === undefined) return false;
    if (until <= this.now()) {
      this.ended.delete(roomId);
      return false;
    }
    return true;
  }

  /** Drops expired rooms and tombstones. */
  sweep() {
    const t = this.now();
    for (const [id, r] of this.rooms) if (r.expiresAt <= t) {
      this.rooms.delete(id);
      this.markEnded(id);
    }
    for (const [id, until] of this.ended) if (until <= t) this.ended.delete(id);
  }

  get size() {
    return this.rooms.size;
  }
}

// One instance per server process, surviving Next.js module reloads in dev.
const g = globalThis as typeof globalThis & { __howdyStore?: MemoryStore };
export function store(): MemoryStore {
  if (!g.__howdyStore) {
    g.__howdyStore = new MemoryStore();
    setInterval(() => g.__howdyStore?.sweep(), 60_000).unref();
  }
  return g.__howdyStore;
}
