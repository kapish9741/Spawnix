import { prisma, WatchPartyStatus } from "@repo/db";
import { NotFoundError, ValidationError, AuthenticationError } from "@repo/backend-common";

import {
  WatchPartyDto,
  WatchPartyMemberDto,
  WatchPartyStreamDto,
} from "@repo/common";

export type { WatchPartyDto, WatchPartyMemberDto, WatchPartyStreamDto };

const PARTY_NAME_MIN = 2;
const PARTY_NAME_MAX = 60;
const PARTY_DESC_MAX = 200;
const MAX_PARTY_MEMBERS = 20;

function mapMember(m: any): WatchPartyMemberDto {
  return {
    id: m.id,
    userId: m.userId,
    username: m.user.username,
    displayName: m.user.profile?.displayName || m.user.username,
    avatarUrl: m.user.profile?.avatarUrl,
    level: m.user.profile?.level ?? 1,
    isMuted: m.isMuted,
    joinedAt: m.joinedAt.toISOString(),
  };
}

function mapParty(party: any): WatchPartyDto {
  const activeMembers = (party.members || []).filter((m: any) => !m.leftAt);
  const streamData = party.stream
    ? {
        id: party.stream.id,
        title: party.stream.title,
        description: party.stream.description,
        thumbnailUrl: party.stream.thumbnailUrl,
        streamCategory: party.stream.streamCategory,
        status: party.stream.status,
        totalViews: party.stream.totalViews,
        creatorName:
          party.stream.creatorProfile?.user?.profile?.displayName ||
          party.stream.creatorProfile?.user?.username ||
          "Creator",
        hlsUrl:
          party.stream.masterPlaylistUrl ||
          `http://localhost:8888/live/${encodeURIComponent(party.stream.id)}/index.m3u8`,
        masterPlaylistUrl: party.stream.masterPlaylistUrl ?? null,
        availableQualities: party.stream.availableQualities ?? [],
      }
    : party.streamId
    ? {
        id: party.streamId,
        title: "Live Broadcast",
        description: null,
        thumbnailUrl: null,
        streamCategory: "JUST_CHATTING",
        status: "LIVE",
        totalViews: 0,
        creatorName: "Creator",
        hlsUrl: `http://localhost:8888/live/${encodeURIComponent(party.streamId)}/index.m3u8`,
        masterPlaylistUrl: null,
        availableQualities: [],
      }
    : null;

  return {
    id: party.id,
    name: party.name,
    description: party.description,
    streamId: party.streamId,
    stream: streamData,
    hostId: party.hostId,
    hostUsername: party.host.username,
    hostDisplayName: party.host.profile?.displayName || party.host.username,
    hostAvatarUrl: party.host.profile?.avatarUrl,
    isPublic: party.isPublic,
    inviteCode: party.inviteCode,
    maxMembers: party.maxMembers,
    voiceEnabled: party.voiceEnabled,
    status: party.status,
    memberCount: activeMembers.length,
    members: activeMembers.map(mapMember),
    createdAt: party.createdAt.toISOString(),
  };
}

const partyInclude = {
  host: { include: { profile: true } },
  stream: {
    include: {
      creatorProfile: {
        include: {
          user: { include: { profile: true } },
        },
      },
    },
  },
  members: {
    where: { leftAt: null },
    include: {
      user: { include: { profile: true } },
    },
    orderBy: { joinedAt: "asc" as const },
  },
};

export class WatchPartyService {
  /** Create a new watch party */
  async createParty(
    userId: string,
    data: {
      name: string;
      description?: string;
      streamId?: string;
      isPublic?: boolean;
      maxMembers?: number;
      voiceEnabled?: boolean;
    }
  ): Promise<WatchPartyDto> {
    // Validate name
    const trimmedName = data.name.trim();
    if (trimmedName.length < PARTY_NAME_MIN || trimmedName.length > PARTY_NAME_MAX) {
      throw new ValidationError(`Party name must be between ${PARTY_NAME_MIN} and ${PARTY_NAME_MAX} characters`);
    }
    if (data.description && data.description.length > PARTY_DESC_MAX) {
      throw new ValidationError(`Description must be ${PARTY_DESC_MAX} characters or fewer`);
    }

    const maxMembers = Math.min(data.maxMembers ?? 10, MAX_PARTY_MEMBERS);

    // Check user doesn't already host an active party
    const existing = await prisma.watchParty.findFirst({
      where: { hostId: userId, status: "ACTIVE" },
    });
    if (existing) {
      throw new ValidationError("You already have an active watch party. End it before creating a new one.");
    }

    const party = await prisma.watchParty.create({
      data: {
        name: trimmedName,
        description: data.description,
        streamId: data.streamId,
        hostId: userId,
        isPublic: data.isPublic ?? true,
        maxMembers,
        voiceEnabled: data.voiceEnabled ?? true,
      },
      include: partyInclude,
    });

    // Auto-join the host as the first member
    await prisma.watchPartyMember.create({
      data: { partyId: party.id, userId, isMuted: false },
    });

    // Re-fetch with members
    const full = await prisma.watchParty.findUniqueOrThrow({
      where: { id: party.id },
      include: partyInclude,
    });

    return mapParty(full);
  }

  /** List active public parties */
  async listPublicParties(limit = 20, cursor?: string): Promise<{ parties: WatchPartyDto[]; nextCursor?: string }> {
    const parties = await prisma.watchParty.findMany({
      where: { isPublic: true, status: "ACTIVE" },
      take: Math.min(limit, 50),
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: "desc" },
      include: partyInclude,
    });

    return {
      parties: parties.map(mapParty),
      nextCursor: parties.length === limit ? parties[parties.length - 1]?.id : undefined,
    };
  }

  /** Get a party by ID */
  async getParty(partyId: string): Promise<WatchPartyDto> {
    const party = await prisma.watchParty.findUnique({
      where: { id: partyId },
      include: partyInclude,
    });
    if (!party) throw new NotFoundError("Watch party not found");
    return mapParty(party);
  }

  /** Get a party by invite code */
  async getPartyByInviteCode(inviteCode: string): Promise<WatchPartyDto> {
    const party = await prisma.watchParty.findUnique({
      where: { inviteCode },
      include: partyInclude,
    });
    if (!party) throw new NotFoundError("Invalid invite code");
    if (party.status !== "ACTIVE") throw new ValidationError("This watch party has ended");
    return mapParty(party);
  }

  /** Join a party */
  async joinParty(partyId: string, userId: string, inviteCode?: string): Promise<WatchPartyDto> {
    const party = await prisma.watchParty.findUnique({
      where: { id: partyId },
      include: { members: { where: { leftAt: null } } },
    });

    if (!party) throw new NotFoundError("Watch party not found");
    if (party.status !== "ACTIVE") throw new ValidationError("This watch party has ended");

    // Check if already a member
    const existingMember = party.members.find((m) => m.userId === userId);
    if (existingMember) {
      // Re-fetch and return
      return this.getParty(partyId);
    }

    // Check private party access
    if (!party.isPublic && party.hostId !== userId) {
      if (!inviteCode || inviteCode.trim().toUpperCase() !== party.inviteCode.toUpperCase()) {
        throw new ValidationError("Private watch party requires a valid invite code");
      }
    }

    if (party.members.length >= party.maxMembers) {
      throw new ValidationError("This watch party is full");
    }

    await prisma.watchPartyMember.create({
      data: { partyId, userId, isMuted: true },
    });

    return this.getParty(partyId);
  }

  /** Leave a party */
  async leaveParty(partyId: string, userId: string): Promise<void> {
    const member = await prisma.watchPartyMember.findUnique({
      where: { partyId_userId: { partyId, userId } },
    });
    if (!member || member.leftAt) return;

    await prisma.watchPartyMember.update({
      where: { id: member.id },
      data: { leftAt: new Date() },
    });

    // If the host left, end the party
    const party = await prisma.watchParty.findUnique({ where: { id: partyId } });
    if (party?.hostId === userId) {
      await prisma.watchParty.update({
        where: { id: partyId },
        data: { status: "ENDED", endedAt: new Date() },
      });
    }
  }

  /** End a party (host only) */
  async endParty(partyId: string, userId: string): Promise<void> {
    const party = await prisma.watchParty.findUnique({ where: { id: partyId } });
    if (!party) throw new NotFoundError("Watch party not found");
    if (party.hostId !== userId) throw new AuthenticationError("Only the host can end a watch party");
    if (party.status !== "ACTIVE") throw new ValidationError("This watch party has already ended");

    await prisma.watchParty.update({
      where: { id: partyId },
      data: {
        status: "ENDED",
        endedAt: new Date(),
      },
    });

    // Mark all members as left
    await prisma.watchPartyMember.updateMany({
      where: { partyId, leftAt: null },
      data: { leftAt: new Date() },
    });
  }

  /** Update voice mute state */
  async updateMuteState(partyId: string, userId: string, isMuted: boolean): Promise<void> {
    const member = await prisma.watchPartyMember.findUnique({
      where: { partyId_userId: { partyId, userId } },
    });
    if (!member || member.leftAt) throw new NotFoundError("Not a member of this watch party");

    await prisma.watchPartyMember.update({
      where: { id: member.id },
      data: { isMuted },
    });
  }

  /** Get parties the user is currently in */
  async getMyParties(userId: string): Promise<WatchPartyDto[]> {
    const memberships = await prisma.watchPartyMember.findMany({
      where: { userId, leftAt: null, party: { status: "ACTIVE" } },
      include: {
        party: { include: partyInclude },
      },
    });
    return memberships.map((m) => mapParty(m.party));
  }

  /** Update stream for a watch party (host only) */
  async updatePartyStream(
    partyId: string,
    hostId: string,
    streamId: string | null
  ): Promise<WatchPartyDto> {
    const party = await prisma.watchParty.findUnique({ where: { id: partyId } });
    if (!party) throw new NotFoundError("Watch party not found");
    if (party.hostId !== hostId) throw new AuthenticationError("Only the host can change the party stream");
    if (party.status !== "ACTIVE") throw new ValidationError("This watch party has ended");

    if (streamId && streamId !== "main") {
      const streamExists = await prisma.stream.findUnique({ where: { id: streamId } });
      if (!streamExists) {
        // Fallback gracefully if streamId is an ad-hoc or stream-key identifier
      }
    }

    const updated = await prisma.watchParty.update({
      where: { id: partyId },
      data: { streamId: streamId || null },
      include: partyInclude,
    });

    return mapParty(updated);
  }
}

export const watchPartyService = new WatchPartyService();
