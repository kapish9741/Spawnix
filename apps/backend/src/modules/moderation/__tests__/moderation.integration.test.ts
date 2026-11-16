import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@repo/db";
import { channelRoomId } from "@repo/common";
import { moderationService } from "../moderation.service";
import { testUsers, postgresAvailable } from "../../../__tests__/helpers";

describe("channel moderation (real Postgres)", () => {
  const users = testUsers("modtest");
  let up = false;

  before(async () => {
    up = await postgresAvailable();
  });
  after(async () => {
    if (up) await users.cleanup();
  });

  it("only the owner, appointed moderators and staff can moderate", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const owner = await users.make({ creator: true });
    const mod = await users.make();
    const viewer = await users.make();
    const staff = await users.make({ role: "MODERATOR" });

    await moderationService.addModerator({ id: owner.id, role: "creator" }, mod.username);

    assert.equal(await moderationService.canModerate({ id: owner.id, role: "creator" }, owner.id), true);
    assert.equal(await moderationService.canModerate({ id: mod.id, role: "user" }, owner.id), true);
    assert.equal(await moderationService.canModerate({ id: viewer.id, role: "user" }, owner.id), false);
    assert.equal(await moderationService.canModerate({ id: staff.id, role: "moderator" }, owner.id), true);

    await assert.rejects(moderationService.getState({ id: viewer.id, role: "user" }, owner.username));
  });

  it("lifting a restriction removes it and logs the action", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const owner = await users.make({ creator: true });
    const viewer = await users.make();
    const roomId = channelRoomId(owner.id);
    await prisma.chatRestriction.create({ data: { roomId, userId: viewer.id, type: "BAN", createdById: owner.id } });

    const before = await moderationService.getState({ id: owner.id, role: "creator" }, owner.username);
    assert.equal(before.restrictions.length, 1);

    await moderationService.liftRestriction({ id: owner.id, role: "creator" }, owner.username, viewer.id);
    const after = await moderationService.getState({ id: owner.id, role: "creator" }, owner.username);
    assert.equal(after.restrictions.length, 0);
    assert.equal(after.log[0]?.action, "UNBAN");
  });
});
