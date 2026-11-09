import { prisma } from "@repo/db";
import { channelRoomId } from "@repo/common";

// A stream's owner never changes, so this mapping is safe to cache for the process lifetime (bounded).
const streamRoomCache = new Map<string, string>();
const MAX_CACHE = 5_000;

/** Realtime room for the channel that owns a stream, or null if the stream doesn't exist. */
export async function channelRoomForStream(streamId: string): Promise<string | null> {
  const cached = streamRoomCache.get(streamId);
  if (cached) return cached;

  const stream = await prisma.stream.findUnique({
    where: { id: streamId },
    select: { creatorProfile: { select: { userId: true } } },
  });
  if (!stream) return null;

  const roomId = channelRoomId(stream.creatorProfile.userId);
  if (streamRoomCache.size >= MAX_CACHE) streamRoomCache.clear();
  streamRoomCache.set(streamId, roomId);
  return roomId;
}
