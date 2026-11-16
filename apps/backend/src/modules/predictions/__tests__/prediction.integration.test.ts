import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma, PredictionOption } from "@repo/db";
import { predictionService } from "../prediction.service";
import { testUsers, postgresAvailable } from "../../../__tests__/helpers";

/** Points can't be created or double-spent through races. Real Postgres; skipped when unreachable. */
describe("predictions: points integrity (real Postgres)", () => {
  const users = testUsers("predtest");
  let up = false;

  before(async () => {
    up = await postgresAvailable();
  });
  after(async () => {
    if (up) await users.cleanup();
  });

  async function setup() {
    const creator = await users.make({ creator: true });
    const stream = await users.liveStream(creator.creatorProfile!.id);
    const prediction = await predictionService.createPrediction(creator.id, stream.id, "Will this test pass?");
    return { creator, prediction };
  }

  it("concurrent stakes can't spend more than the balance", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const viewer = await users.make({ points: 5000 });
    // Two different predictions, staked at the same moment with the full balance.
    const a = await setup();
    const b = await setup();
    const results = await Promise.allSettled([
      predictionService.enterPrediction(viewer.id, a.prediction.id, PredictionOption.YES, 5000),
      predictionService.enterPrediction(viewer.id, b.prediction.id, PredictionOption.YES, 5000),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await users.points(viewer.id), 0);
  });

  it("concurrent resolves settle once", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const { creator, prediction } = await setup();
    const viewer = await users.make({ points: 1000 });
    await predictionService.enterPrediction(viewer.id, prediction.id, PredictionOption.YES, 1000);
    await predictionService.lockPrediction(creator.id, prediction.id);

    const results = await Promise.allSettled([
      predictionService.resolvePrediction(creator.id, prediction.id, PredictionOption.YES),
      predictionService.resolvePrediction(creator.id, prediction.id, PredictionOption.YES),
      predictionService.resolvePrediction(creator.id, prediction.id, PredictionOption.NO),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);

    const wins = await prisma.pointTransaction.count({
      where: { userId: viewer.id, referenceId: prediction.id, type: "PREDICTION_WIN" },
    });
    const won = (await prisma.prediction.findUniqueOrThrow({ where: { id: prediction.id } })).winningOption === "YES";
    assert.equal(wins, won ? 1 : 0);
    assert.equal(await users.points(viewer.id), won ? 2000 : 0);
  });

  it("rejects entries once the prediction is locked", async (t) => {
    if (!up) return t.skip("Postgres not reachable");
    const { creator, prediction } = await setup();
    const viewer = await users.make({ points: 500 });
    await predictionService.lockPrediction(creator.id, prediction.id);
    await assert.rejects(predictionService.enterPrediction(viewer.id, prediction.id, PredictionOption.NO, 100));
    assert.equal(await users.points(viewer.id), 500);
  });
});
