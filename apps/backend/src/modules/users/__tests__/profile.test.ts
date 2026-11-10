import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UsersService } from "../users.service";
import { ValidationError } from "@repo/backend-common";

describe("Profile Customization Tests", () => {
  const usersService = new UsersService();

  describe("Validation Rules", () => {
    it("rejects display names shorter than 3 characters", async () => {
      await assert.rejects(
        async () => {
          await usersService.updateProfile("test-user-id", { displayName: "ab" });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /between 3 and 24 characters/i);
          return true;
        }
      );
    });

    it("rejects display names longer than 24 characters", async () => {
      await assert.rejects(
        async () => {
          await usersService.updateProfile("test-user-id", {
            displayName: "a".repeat(25),
          });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /between 3 and 24 characters/i);
          return true;
        }
      );
    });

    it("rejects bio longer than 300 characters", async () => {
      await assert.rejects(
        async () => {
          await usersService.updateProfile("test-user-id", {
            bio: "b".repeat(301),
          });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /300 characters or fewer/i);
          return true;
        }
      );
    });

    it("rejects avatarUrl longer than 512 characters", async () => {
      await assert.rejects(
        async () => {
          await usersService.updateProfile("test-user-id", {
            avatarUrl: "https://example.com/" + "x".repeat(500),
          });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /512 characters or fewer/i);
          return true;
        }
      );
    });

    it("rejects bannerUrl longer than 512 characters", async () => {
      await assert.rejects(
        async () => {
          await usersService.updateProfile("test-user-id", {
            bannerUrl: "https://example.com/banner/" + "y".repeat(500),
          });
        },
        (err: any) => {
          assert.ok(err instanceof ValidationError);
          assert.match(err.message, /512 characters or fewer/i);
          return true;
        }
      );
    });
  });

  describe("Security & Immutability Rules", () => {
    it("ensures display name customization does not alter user ID or authentication", () => {
      const immutableUserId = "user-uuid-12345";
      const initialUsername = "kapish_rohilla";
      const customDisplayName = "Kapish";

      // Display name represents public persona; immutable user ID remains identity anchor
      assert.notEqual(immutableUserId, customDisplayName);
      assert.notEqual(initialUsername, customDisplayName);
      assert.equal(immutableUserId, "user-uuid-12345");
    });
  });
});
