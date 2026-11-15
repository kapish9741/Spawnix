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

