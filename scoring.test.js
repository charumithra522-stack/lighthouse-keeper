"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  LEVEL_CONFIG,
  STAR_THRESHOLDS,
  getLevelConfig,
  evaluateRun,
  calculateStars,
  updateBestResult,
  createScoreLedger
} = require("./scoring.js");

const LEVEL_IDS = [1, 2, 3, 4];

function buildMaterials(collectedCount) {
  return Array.from({ length: collectedCount }, (_, index) => ({
    id: `material-${index}`,
    type: "metal",
    collected: true
  }));
}

function makeRun(levelId, overrides = {}) {
  const config = getLevelConfig(levelId);
  const elapsedFraction = overrides.elapsedFraction ?? 0.2;
  const health = overrides.health ?? 100;
  const resourcesCollected = overrides.resourcesCollected ?? config.resourceTarget;
  const repaired = overrides.repaired ?? { generator: true, mechanism: true, panel: true };

  return {
    levelDuration: config.duration,
    elapsed: config.duration * elapsedFraction,
    player: { health, maxHealth: 100 },
    components: {
      generator: { repaired: repaired.generator },
      mechanism: { repaired: repaired.mechanism },
      panel: { repaired: repaired.panel }
    },
    materials: buildMaterials(resourcesCollected),
    objectives: overrides.objectives,
    operational: overrides.operational ?? true,
    powerInterruptedOnce: overrides.powerInterruptedOnce ?? true,
    finalStorm: overrides.finalStorm ?? { alignment: 100, survivedSurge: true },
    completed: overrides.completed ?? true
  };
}

function allObjectivesConfig(levelId) {
  const config = getLevelConfig(levelId);
  return Object.fromEntries(config.objectives.map((id) => [id, true]));
}

function objectiveSubset(levelId, completedCount) {
  const config = getLevelConfig(levelId);
  return Object.fromEntries(config.objectives.map((id, index) => [id, index < completedCount]));
}

function sumBreakdown(breakdown) {
  return breakdown.components
    + breakdown.resources
    + breakdown.time
    + breakdown.health
    + breakdown.objectives
    + breakdown.completion;
}

test("all four levels have scoring configs with matching durations", () => {
  assert.deepEqual(Object.keys(LEVEL_CONFIG).map(Number), LEVEL_IDS);
  assert.equal(LEVEL_CONFIG[1].duration, 900);
  assert.equal(LEVEL_CONFIG[2].duration, 600);
  assert.equal(LEVEL_CONFIG[3].duration, 540);
  assert.equal(LEVEL_CONFIG[4].duration, 450);

  for (const levelId of LEVEL_IDS) {
    const config = getLevelConfig(levelId);
    assert.equal(config.id, levelId);
    assert.ok(config.objectives.length >= 4);
    assert.ok(config.resourceTarget > 0);
    assert.ok(config.completionBonus > 0);
  }
});

for (const levelId of LEVEL_IDS) {
  test(`level ${levelId}: calculates a final score from every scoring factor`, () => {
    const excellent = evaluateRun(levelId, makeRun(levelId));
    const average = evaluateRun(levelId, makeRun(levelId, { elapsedFraction: 0.6, health: 40 }));
    const poor = evaluateRun(levelId, makeRun(levelId, {
      elapsedFraction: 0.95,
      health: 10,
      resourcesCollected: Math.floor(getLevelConfig(levelId).resourceTarget / 2),
      objectives: objectiveSubset(levelId, 2)
    }));

    for (const result of [excellent, average, poor]) {
      assert.ok(Number.isFinite(result.score));
      assert.ok(result.score > 0);
      assert.ok(result.score <= result.maxScore);
      assert.ok(result.performance >= 0 && result.performance <= 1);
      assert.ok(result.stars >= 1 && result.stars <= 3);
      assert.equal(result.breakdown.total, result.score);
      assert.equal(sumBreakdown(result.breakdown), result.score);
      assert.equal(result.objectives.length, getLevelConfig(levelId).objectives.length);
      assert.equal(result.details.componentsTotal, 3);
    }

    assert.ok(excellent.score > average.score, "excellent score should beat average");
    assert.ok(average.score > poor.score, "average score should beat poor");
    assert.ok(excellent.performance > average.performance);
    assert.ok(average.performance > poor.performance);
  });

  test(`level ${levelId}: awards three two and one star for excellent average and poor runs`, () => {
    const excellent = evaluateRun(levelId, makeRun(levelId));
    const average = evaluateRun(levelId, makeRun(levelId, { elapsedFraction: 0.6, health: 40 }));
    const poor = evaluateRun(levelId, makeRun(levelId, {
      elapsedFraction: 0.95,
      health: 10,
      resourcesCollected: Math.floor(getLevelConfig(levelId).resourceTarget / 2),
      objectives: objectiveSubset(levelId, 2)
    }));

    assert.equal(excellent.stars, 3);
    assert.equal(average.stars, 2);
    assert.equal(poor.stars, 1);
  });

  test(`level ${levelId}: each factor independently changes the final score`, () => {
    const baseline = evaluateRun(levelId, makeRun(levelId, { objectives: allObjectivesConfig(levelId) }));
    const config = getLevelConfig(levelId);

    const fewerComponents = evaluateRun(levelId, makeRun(levelId, {
      objectives: allObjectivesConfig(levelId),
      repaired: { generator: false, mechanism: true, panel: true }
    }));
    assert.equal(
      baseline.score - fewerComponents.score,
      config.componentPoints.generator,
      "missing generator should remove exactly its component points"
    );

    const noResources = evaluateRun(levelId, makeRun(levelId, {
      objectives: allObjectivesConfig(levelId),
      resourcesCollected: 0
    }));
    assert.equal(
      baseline.score - noResources.score,
      config.resourceTarget * config.resourcePoints,
      "collected resources should add points up to the level target"
    );

    const noTime = evaluateRun(levelId, makeRun(levelId, {
      objectives: allObjectivesConfig(levelId),
      elapsedFraction: 1
    }));
    assert.equal(
      baseline.score - noTime.score,
      Math.round(config.duration * 0.8 * config.timePointsPerSecond),
      "remaining time should add points"
    );

    const noHealth = evaluateRun(levelId, makeRun(levelId, {
      objectives: allObjectivesConfig(levelId),
      health: 0
    }));
    assert.equal(
      baseline.score - noHealth.score,
      100 * config.healthPointsPerPoint,
      "remaining health should add points"
    );

    const noObjectives = evaluateRun(levelId, makeRun(levelId, {
      objectives: objectiveSubset(levelId, 0)
    }));
    assert.equal(
      baseline.score - noObjectives.score,
      config.objectives.length * config.objectivePoints,
      "completed objectives should add points"
    );
  });

  test(`level ${levelId}: does not mutate the run state while scoring`, () => {
    const run = makeRun(levelId, { objectives: allObjectivesConfig(levelId) });
    const snapshot = JSON.parse(JSON.stringify(run));
    evaluateRun(levelId, run);
    assert.deepEqual(run, snapshot);
  });
}

test("star thresholds map performance to one two or three stars", () => {
  assert.equal(calculateStars(STAR_THRESHOLDS.three, true), 3);
  assert.equal(calculateStars(STAR_THRESHOLDS.three - 0.0001, true), 2);
  assert.equal(calculateStars(STAR_THRESHOLDS.two, true), 2);
  assert.equal(calculateStars(STAR_THRESHOLDS.two - 0.0001, true), 1);
  assert.equal(calculateStars(1, false), 0);
});

test("game-shaped run state produces the same result for all four levels", () => {
  for (const levelId of LEVEL_IDS) {
    const flatRun = makeRun(levelId);
    const gameShapedRun = {
      levelNumber: levelId,
      levelDuration: flatRun.levelDuration,
      elapsed: flatRun.elapsed,
      player: flatRun.player,
      components: flatRun.components,
      materials: flatRun.materials,
      operational: flatRun.operational,
      powerInterruptedOnce: flatRun.powerInterruptedOnce,
      finalStorm: flatRun.finalStorm
    };

    assert.deepEqual(
      evaluateRun(levelId, gameShapedRun),
      evaluateRun(levelId, flatRun),
      `level ${levelId} should accept the in-game run shape`
    );
  }
});

test("an unfinished run receives no star rating", () => {
  const result = evaluateRun(1, makeRun(1, { completed: false }));
  assert.equal(result.stars, 0);
  assert.equal(result.breakdown.completion, 0);
});

test("objective completion is derived from level-specific state", () => {
  const level3WithoutPowerLoss = evaluateRun(3, makeRun(3, { powerInterruptedOnce: false }));
  assert.equal(
    level3WithoutPowerLoss.objectives.find((objective) => objective.id === "survive-power-interruption").completed,
    false
  );

  const level4WithoutSurge = evaluateRun(4, makeRun(4, { finalStorm: { alignment: 100, survivedSurge: false } }));
  assert.equal(
    level4WithoutSurge.objectives.find((objective) => objective.id === "survive-final-surge").completed,
    false
  );

  const level4WithoutAlignment = evaluateRun(4, makeRun(4, { finalStorm: { alignment: 40, survivedSurge: true } }));
  assert.equal(
    level4WithoutAlignment.objectives.find((objective) => objective.id === "align-beacon").completed,
    false
  );

  const level1WithoutResources = evaluateRun(1, makeRun(1, { resourcesCollected: 5 }));
  assert.equal(
    level1WithoutResources.objectives.find((objective) => objective.id === "collect-resources").completed,
    false
  );
});

test("best score and highest star rating are kept per level", () => {
  for (const levelId of LEVEL_IDS) {
    const progress = { unlockedLevel: 1, completed: {}, scores: {}, campaignCompleted: false };
    const excellent = evaluateRun(levelId, makeRun(levelId));
    const poor = evaluateRun(levelId, makeRun(levelId, {
      elapsedFraction: 0.95,
      health: 10,
      resourcesCollected: 0,
      objectives: objectiveSubset(levelId, 1)
    }));

    const first = updateBestResult(progress, levelId, excellent);
    assert.equal(first.newBestScore, true);
    assert.equal(first.newBestStars, true);
    assert.equal(progress.scores[levelId], excellent.score);
    assert.equal(progress.completed[levelId], excellent.stars);

    const lower = updateBestResult(progress, levelId, poor);
    assert.equal(lower.newBestScore, false);
    assert.equal(lower.newBestStars, false);
    assert.equal(lower.improved, false);
    assert.equal(progress.scores[levelId], excellent.score);
    assert.equal(progress.completed[levelId], excellent.stars);

    const duplicate = updateBestResult(progress, levelId, excellent);
    assert.equal(duplicate.newBestScore, false);
    assert.equal(duplicate.newBestStars, false);
    assert.equal(progress.scores[levelId], excellent.score);
    assert.equal(progress.completed[levelId], excellent.stars);

    const higher = evaluateRun(levelId, makeRun(levelId, {
      elapsedFraction: 0,
      objectives: allObjectivesConfig(levelId)
    }));
    assert.ok(higher.score >= excellent.score);
    const improved = updateBestResult(progress, levelId, higher);
    assert.equal(improved.newBestScore, higher.score > excellent.score);
    assert.equal(progress.scores[levelId], Math.max(excellent.score, higher.score));
  }
});

test("new best rating can improve without lowering an existing best score", () => {
  const progress = { unlockedLevel: 1, completed: {}, scores: {}, campaignCompleted: false };
  const excellent = evaluateRun(2, makeRun(2));
  const lowScoreHighStars = {
    ...excellent,
    score: 1,
    stars: 3
  };

  updateBestResult(progress, 2, { ...excellent, score: 10000, stars: 1 });
  const update = updateBestResult(progress, 2, lowScoreHighStars);

  assert.equal(progress.scores[2], 10000);
  assert.equal(progress.completed[2], 3);
  assert.equal(update.newBestStars, true);
  assert.equal(update.newBestScore, false);
  assert.equal(update.bestScore, 10000);
  assert.equal(update.bestStars, 3);
});

test("reward ledger prevents duplicate score rewards for repeated interactions", () => {
  const ledger = createScoreLedger();

  assert.equal(ledger.awardOnce("resource:metal-1"), true);
  assert.equal(ledger.awardOnce("resource:metal-1"), false);
  assert.equal(ledger.awardOnce("component:generator"), true);
  assert.equal(ledger.awardOnce("component:generator"), false);
  assert.equal(ledger.awardOnce("resource:metal-2"), true);

  assert.equal(ledger.size, 3);
  assert.equal(ledger.has("resource:metal-1"), true);
  assert.equal(ledger.has("resource:metal-3"), false);

  ledger.clear();
  assert.equal(ledger.size, 0);
  assert.equal(ledger.awardOnce("resource:metal-1"), true);
});
