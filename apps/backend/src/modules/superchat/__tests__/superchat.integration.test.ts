import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@repo/db";
import { channelRoomId } from "@repo/common";
import { superChatService } from "../superchat.service";
import { testUsers, postgresAvailable } from "../../../__tests__/helpers";

describe("super chats: paid in points (real Postgres)", () => {
  const users = testUsers("sctest");
  let up = false;

  before(async () => {
    up = await postgresAvailable();
  });
  after(async () => {
    if (up) await users.cleanup();
  });

  it("charges the sender and records the transaction", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const creator = await users.make({ creator: true });
    const viewer = await users.make({ points: 1000 });
    const sc = await superChatService.sendSuperChat(viewer.id, channelRoomId(creator.id), 300, "hello!");
    assert.equal(sc.remainingPoints, 700);
    assert.equal(sc.currency, "PTS");
    assert.equal(await users.points(viewer.id), 700);
    const tx = await prisma.pointTransaction.findFirstOrThrow({ where: { userId: viewer.id, type: "SUPER_CHAT" } });
    assert.equal(tx.amount, -300);
    assert.equal(tx.balanceAfter, 700);
  });

  it("rejects when the balance is too low, without charging", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const creator = await users.make({ creator: true });
    const viewer = await users.make({ points: 100 });
    await assert.rejects(superChatService.sendSuperChat(viewer.id, channelRoomId(creator.id), 500, "too much"));
    assert.equal(await users.points(viewer.id), 100);
  });

  it("concurrent sends can't overspend", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const creator = await users.make({ creator: true });
    const viewer = await users.make({ points: 1000 });
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => superChatService.sendSuperChat(viewer.id, channelRoomId(creator.id), 400, "spam"))
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 2);
    assert.equal(await users.points(viewer.id), 200);
  });

  it("can't super chat your own channel", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const creator = await users.make({ creator: true });
    await assert.rejects(superChatService.sendSuperChat(creator.id, channelRoomId(creator.id), 100, "self"));
  });
});
