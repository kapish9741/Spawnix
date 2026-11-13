import { redisBus } from "../../lib/redis";

/**
 * Last-known studio statuses in Redis so any API node can serve a snapshot to a
 * studio client that connects mid-stream (jobs run only on the leader node).
 */
const TTL_SECONDS = 6 * 60 * 60;

function key(creatorUserId: string, kind: string): string {
  return `spawnix:studio:status:${creatorUserId}:${kind}`;
}

export async function saveStudioStatus(creatorUserId: string, kind: string, value: unknown): Promise<void> {
  await redisBus.set(key(creatorUserId, kind), JSON.stringify(value), TTL_SECONDS);
}

export async function loadStudioStatus<T>(creatorUserId: string, kind: string): Promise<T | null> {
  const raw = await redisBus.get(key(creatorUserId, kind));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
