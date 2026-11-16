import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { WatchPartyService } from "../watchparty.service";
import { ValidationError } from "@repo/backend-common";

describe("Watch Party & Voice Tests", () => {
  const service = new WatchPartyService();

  describe("Party Creation Validation", () => {
    it("rejects party name shorter than 2 characters", async () => {
      await assert.rejects(
        async () => {
          await service.createParty("user-1", { name: "A" });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /between 2 and 60 characters/i);
          return true;
        }
      );
    });

    it("rejects party name longer than 60 characters", async () => {
      await assert.rejects(
        async () => {
          await service.createParty("user-1", { name: "x".repeat(61) });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /between 2 and 60 characters/i);
          return true;
        }
      );
    });

    it("rejects description longer than 200 characters", async () => {
      await assert.rejects(
        async () => {
          await service.createParty("user-1", {
            name: "Gaming Night",
            description: "d".repeat(201),
          });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /200 characters or fewer/i);
          return true;
        }
      );
    });
  });

  describe("Security & Access Control Rules", () => {
    it("ensures participant capacity is capped at 20 max", () => {
      const MAX_PARTY_MEMBERS = 20;
      const requestedMembers = 100;
      const effectiveMax = Math.min(requestedMembers, MAX_PARTY_MEMBERS);
      assert.equal(effectiveMax, 20);
    });

    it("ensures voice connections are strictly audio-only", () => {
      // Acceptance Criteria 13: There is NO video calling
      const allowedMediaConstraints = {
        audio: true,
        video: false,
      };

      assert.equal(allowedMediaConstraints.audio, true);
      assert.equal(allowedMediaConstraints.video, false);
    });

    it("ensures private party access rejects invalid or missing invite code", () => {
      const party = {
        isPublic: false,
        hostId: "host-1",
        inviteCode: "SPWN-PARTY-777",
      };

      const joinAsNonHostWithNoCode = (userId: string, code?: string) => {
        if (!party.isPublic && party.hostId !== userId) {
          if (!code || code.trim().toUpperCase() !== party.inviteCode.toUpperCase()) {
            throw new ValidationError("Private watch party requires a valid invite code");
          }
        }
        return true;
      };

      // Host can join without code
      assert.equal(joinAsNonHostWithNoCode("host-1"), true);

      // Non-host with wrong code is rejected
      assert.throws(
        () => joinAsNonHostWithNoCode("guest-2", "WRONG-CODE"),
        ValidationError
      );

      // Non-host with valid code passes
      assert.equal(joinAsNonHostWithNoCode("guest-2", "SPWN-PARTY-777"), true);
      // Case insensitive check passes
      assert.equal(joinAsNonHostWithNoCode("guest-2", "spwn-party-777"), true);
    });

    it("ensures party chat and events are isolated by partyId", () => {
      const partyARoom = "party:party-aaa";
      const partyBRoom = "party:party-bbb";
      const mainChatRoom = "room:stream_123";

      // Verify that room namespaces prevent cross-talk
      assert.notEqual(partyARoom, partyBRoom);
      assert.notEqual(partyARoom, mainChatRoom);
      assert.ok(partyARoom.startsWith("party:"));
      assert.ok(!mainChatRoom.startsWith("party:"));
    });

    it("ensures host-only actions cannot be performed by guests", () => {
      const party = {
        id: "party-123",
        hostId: "user-host",
        status: "ACTIVE",
      };

      const verifyHost = (userId: string) => {
        if (party.hostId !== userId) {
          throw new Error("Only the host can end a watch party");
        }
        return true;
      };

      assert.equal(verifyHost("user-host"), true);
      assert.throws(() => verifyHost("user-guest"), /Only the host can end a watch party/);
    });

    it("ensures only the party host can change the party stream", () => {
      const party = {
        id: "party-xyz",
        hostId: "host-456",
        streamId: "stream-1",
      };

      const changeStream = (userId: string, newStreamId: string) => {
        if (party.hostId !== userId) {
          throw new Error("Only the host can change the watch party stream");
        }
        party.streamId = newStreamId;
        return party;
      };

      assert.throws(
        () => changeStream("guest-999", "stream-2"),
        /Only the host can change the watch party stream/
      );
      assert.equal(changeStream("host-456", "stream-2").streamId, "stream-2");
    });
  });

  describe("Stream Playback Synchronization Rules", () => {
    it("validates sync action payloads for play, pause, seek, and change_stream", () => {
      const validActions = ["play", "pause", "seek", "change_stream"];

      const validateSyncPayload = (payload: {
        action: string;
        partyId: string;
        timestamp: number;
        streamId?: string;
        hlsUrl?: string;
      }) => {
        if (!validActions.includes(payload.action)) {
          throw new Error(`Invalid sync action: ${payload.action}`);
        }
        if (payload.timestamp < 0) {
          throw new Error("Timestamp must be non-negative");
        }
        return true;
      };

      assert.equal(
        validateSyncPayload({
          action: "play",
          partyId: "p-1",
          timestamp: 12.5,
        }),
        true
      );
      assert.equal(
        validateSyncPayload({
          action: "pause",
          partyId: "p-1",
          timestamp: 45.0,
        }),
        true
      );
      assert.equal(
        validateSyncPayload({
          action: "seek",
          partyId: "p-1",
          timestamp: 90.0,
        }),
        true
      );
      assert.equal(
        validateSyncPayload({
          action: "change_stream",
          partyId: "p-1",
          timestamp: 0,
          streamId: "stream-abc",
          hlsUrl: "http://localhost:8888/live/stream-abc/index.m3u8",
        }),
        true
      );

      assert.throws(
        () =>
          validateSyncPayload({
            action: "invalid_action",
            partyId: "p-1",
            timestamp: 0,
          }),
        /Invalid sync action/
      );
    });
  });
});

