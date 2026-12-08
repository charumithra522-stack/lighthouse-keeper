(function (root, factory) {
  "use strict";

  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.LighthouseScoring = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STAR_THRESHOLDS = Object.freeze({
    three: 0.85,
    two: 0.68
  });

  const OBJECTIVE_LABELS = Object.freeze({
    "collect-resources": "Collect repair resources",
    "repair-generator": "Repair the generator",
    "repair-mechanism": "Repair the light mechanism",
    "repair-panel": "Repair the control panel",
    "activate-beacon": "Activate the beacon",
    "survive-power-interruption": "Survive the power interruption",
    "survive-final-surge": "Survive the final storm surge",
    "align-beacon": "Align the beacon east"
  });

  const LEVEL_CONFIG = Object.freeze({
    1: Object.freeze({
      id: 1,
      name: "First Light",
      duration: 900,
      componentPoints: Object.freeze({ generator: 500, mechanism: 750, panel: 1000 }),
      resourceTarget: 22,
      resourcePoints: 40,
      timePointsPerSecond: 2,
      healthPointsPerPoint: 8,
      objectivePoints: 250,
      completionBonus: 1000,
      objectives: Object.freeze([
        "collect-resources",
        "repair-generator",
        "repair-mechanism",
        "repair-panel",
        "activate-beacon"
      ])
    }),
    2: Object.freeze({
      id: 2,
      name: "Storm Approaches",
      duration: 600,
      componentPoints: Object.freeze({ generator: 600, mechanism: 850, panel: 1100 }),
      resourceTarget: 22,
      resourcePoints: 50,
      timePointsPerSecond: 3,
      healthPointsPerPoint: 10,
      objectivePoints: 350,
      completionBonus: 1500,
      objectives: Object.freeze([
        "collect-resources",
        "repair-generator",
        "repair-mechanism",
        "repair-panel",
        "activate-beacon"
      ])
    }),
    3: Object.freeze({
      id: 3,
      name: "The Broken Beacon",
      duration: 540,
      componentPoints: Object.freeze({ generator: 700, mechanism: 950, panel: 1200 }),
      resourceTarget: 22,
      resourcePoints: 60,
      timePointsPerSecond: 4,
      healthPointsPerPoint: 12,
      objectivePoints: 450,
      completionBonus: 2000,
      objectives: Object.freeze([
        "repair-generator",
        "repair-panel",
        "repair-mechanism",
        "survive-power-interruption",
        "activate-beacon"
      ])
    }),
    4: Object.freeze({
      id: 4,
      name: "The Final Storm",
      duration: 450,
      componentPoints: Object.freeze({ generator: 800, mechanism: 1050, panel: 1300 }),
      resourceTarget: 22,
      resourcePoints: 70,
      timePointsPerSecond: 5,
      healthPointsPerPoint: 15,
      objectivePoints: 600,
      completionBonus: 2500,
      objectives: Object.freeze([
        "repair-generator",
        "repair-panel",
        "repair-mechanism",
        "survive-final-surge",
        "align-beacon"
      ])
    })
  });

  const COMPONENT_KEYS = Object.freeze(["generator", "mechanism", "panel"]);

  function normalizeLevel(levelId) {
    const numeric = Number(levelId);
    if (!Number.isFinite(numeric)) return 1;
    return Math.max(1, Math.min(4, Math.round(numeric)));
  }

  function getLevelConfig(levelId) {
    return LEVEL_CONFIG[normalizeLevel(levelId)];
  }

  function readNumber(value, fallback) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
  }

  function isRepaired(component) {
    if (component === true) return true;
    return Boolean(component && component.repaired === true);
  }

  function countCollectedResources(materials) {
    if (Array.isArray(materials)) {
      return materials.reduce((count, item) => count + (item && item.collected ? 1 : 0), 0);
    }
    if (materials && Number.isFinite(Number(materials.collected))) {
      return Math.max(0, Math.round(Number(materials.collected)));
    }
    return 0;
  }

  function resolveObjectives(config, run, repaired, resourcesCollected) {
    const override = run.objectives;
    let overrideMap = null;

    if (override && typeof override === "object") {
      if (Array.isArray(override)) {
        overrideMap = {};
        for (const entry of override) {
          if (typeof entry === "string") overrideMap[entry] = true;
          else if (entry && typeof entry.id === "string") overrideMap[entry.id] = entry.completed === true;
        }
      } else {
        overrideMap = override;
      }
    }

    const finalStorm = run.finalStorm || {};
    const alignment = Math.max(
      0,
      readNumber(finalStorm.alignment !== undefined ? finalStorm.alignment : run.alignment, 0)
    );

    const derived = {
      "collect-resources": resourcesCollected >= config.resourceTarget,
      "repair-generator": repaired.generator,
      "repair-mechanism": repaired.mechanism,
      "repair-panel": repaired.panel,
      "activate-beacon": Boolean(
        run.beaconActivated !== undefined
          ? run.beaconActivated
          : run.operational !== undefined
            ? run.operational
            : run.beaconActive
      ),
      "survive-power-interruption": Boolean(run.powerInterruptedOnce),
      "survive-final-surge": Boolean(
        finalStorm.survivedSurge !== undefined
          ? finalStorm.survivedSurge
          : run.survivedFinalSurge
      ),
      "align-beacon": alignment >= 100
    };

    return config.objectives.map((id) => ({
      id,
      label: OBJECTIVE_LABELS[id] || id,
      completed: overrideMap && overrideMap[id] !== undefined
        ? overrideMap[id] === true
        : Boolean(derived[id])
    }));
  }

  function calculateStars(performance, completed) {
    if (completed === false) return 0;
    if (performance >= STAR_THRESHOLDS.three) return 3;
    if (performance >= STAR_THRESHOLDS.two) return 2;
    return 1;
  }

  function evaluateRun(levelId, run) {
    const config = getLevelConfig(levelId);
    const source = run || {};
    const player = source.player || {};

    const duration = Math.max(0, readNumber(
      source.duration !== undefined ? source.duration : source.levelDuration,
      config.duration
    ));
    const elapsed = Math.min(duration, Math.max(0, readNumber(source.elapsed, 0)));
    const timeRemaining = Math.max(0, duration - elapsed);

    const maxHealth = Math.max(1, readNumber(
      source.maxHealth !== undefined ? source.maxHealth : player.maxHealth,
      100
    ));
    const health = Math.min(maxHealth, Math.max(0, readNumber(
      source.health !== undefined ? source.health : player.health,
      0
    )));

    const components = source.components || {};
    const repaired = {
      generator: isRepaired(components.generator),
      mechanism: isRepaired(components.mechanism),
      panel: isRepaired(components.panel)
    };
    const componentsRepaired = COMPONENT_KEYS.filter((key) => repaired[key]).length;

    const resourcesCollected = countCollectedResources(
      source.materials !== undefined ? source.materials : source.resources
    );

    const objectives = resolveObjectives(config, source, repaired, resourcesCollected);
    const objectivesCompleted = objectives.filter((objective) => objective.completed).length;
    const completed = source.completed !== false;

    const breakdown = Object.freeze({
      components: COMPONENT_KEYS.reduce(
        (total, key) => total + (repaired[key] ? config.componentPoints[key] : 0),
        0
      ),
      resources: Math.min(resourcesCollected, config.resourceTarget) * config.resourcePoints,
      time: Math.round(timeRemaining * config.timePointsPerSecond),
      health: Math.round(health * config.healthPointsPerPoint),
      objectives: objectivesCompleted * config.objectivePoints,
      completion: completed ? config.completionBonus : 0
    });

    const total = breakdown.components
      + breakdown.resources
      + breakdown.time
      + breakdown.health
      + breakdown.objectives
      + breakdown.completion;

    const maxScore = COMPONENT_KEYS.reduce(
      (sum, key) => sum + config.componentPoints[key],
      0
    )
      + config.resourceTarget * config.resourcePoints
      + duration * config.timePointsPerSecond
      + maxHealth * config.healthPointsPerPoint
      + config.objectives.length * config.objectivePoints
      + config.completionBonus;

    const performance = maxScore > 0 ? Math.max(0, Math.min(1, total / maxScore)) : 0;
    const stars = calculateStars(performance, completed);
    const breakdownWithTotal = Object.freeze({ ...breakdown, total });

    return Object.freeze({
      level: config.id,
      levelName: config.name,
      completed,
      score: total,
      maxScore,
      performance,
      stars,
      breakdown: breakdownWithTotal,
      objectives: Object.freeze(objectives.map((objective) => Object.freeze({ ...objective }))),
      details: Object.freeze({
        duration,
        elapsed,
        timeRemaining,
        health,
        maxHealth,
        componentsRepaired,
        componentsTotal: COMPONENT_KEYS.length,
        resourcesCollected,
        resourcesTarget: config.resourceTarget,
        objectivesCompleted,
        objectivesTotal: config.objectives.length
      })
    });
  }

  function updateBestResult(progress, levelId, result) {
    if (!progress || !result) return null;

    const id = normalizeLevel(levelId !== undefined ? levelId : result.level);
    if (!progress.completed || typeof progress.completed !== "object") progress.completed = {};
    if (!progress.scores || typeof progress.scores !== "object") progress.scores = {};

    const previousStars = Number(progress.completed[id]) || 0;
    const previousScore = Number(progress.scores[id]) || 0;
    const runStars = Math.max(0, Math.min(3, Math.round(Number(result.stars) || 0)));
    const runScore = Math.max(0, Math.round(Number(result.score) || 0));

    const bestStars = Math.max(previousStars, runStars);
    const bestScore = Math.max(previousScore, runScore);

    progress.completed[id] = bestStars;
    progress.scores[id] = bestScore;

    return {
      levelId: id,
      previousStars,
      previousScore,
      bestStars,
      bestScore,
      newBestStars: bestStars > previousStars,
      newBestScore: bestScore > previousScore,
      improved: bestStars > previousStars || bestScore > previousScore
    };
  }

  function createScoreLedger() {
    const awarded = new Set();
    return Object.freeze({
      awardOnce(key) {
        if (!key || awarded.has(key)) return false;
        awarded.add(key);
        return true;
      },
      has(key) {
        return awarded.has(key);
      },
      clear() {
        awarded.clear();
      },
      get size() {
        return awarded.size;
      }
    });
  }

  return Object.freeze({
    LEVEL_CONFIG,
    OBJECTIVE_LABELS,
    STAR_THRESHOLDS,
    getLevelConfig,
    evaluateRun,
    calculateStars,
    updateBestResult,
    createScoreLedger
  });
});
