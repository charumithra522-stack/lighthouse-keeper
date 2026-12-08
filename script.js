(() => {
  "use strict";

  const STORAGE_KEY = "lighthouseKeeper.levelProgress.v1";
  const Scoring = window.LighthouseScoring;

  const LEVELS = [
    { id: 1, name: "First Light", difficulty: "Easy", difficultyBars: 1, weather: "mild", duration: 900, description: "Calm seas. Restore the beacon and learn the island." },
    { id: 2, name: "Storm Approaches", difficulty: "Medium", difficultyBars: 2, weather: "storm", duration: 600, description: "Rising winds test every route across the island." },
    { id: 3, name: "The Broken Beacon", difficulty: "Hard", difficultyBars: 3, weather: "storm", duration: 540, description: "A damaged lighthouse faces hostile fog and debris." },
    { id: 4, name: "The Final Storm", difficulty: "Expert", difficultyBars: 4, weather: "severe", duration: 450, description: "The last storm demands perfect timing and resolve." }
  ];

  const defaultProgress = () => ({ unlockedLevel: 1, completed: {}, scores: {}, campaignCompleted: false });

  function loadProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!saved || !Number.isFinite(saved.unlockedLevel)) return defaultProgress();
      return {
        unlockedLevel: Math.max(1, Math.min(4, saved.unlockedLevel)),
        completed: saved.completed && typeof saved.completed === "object" ? saved.completed : {},
        scores: saved.scores && typeof saved.scores === "object" ? saved.scores : {},
        campaignCompleted: saved.campaignCompleted === true
      };
    } catch (_) {
      return defaultProgress();
    }
  }

  let progress = loadProgress();

  function saveProgress() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (_) {}
  }

  function getRunResult(levelId) {
    if (game && game.finalResult) return game.finalResult;
    if (game && Scoring && typeof Scoring.evaluateRun === "function") {
      return Scoring.evaluateRun(levelId, game);
    }
    return {
      level: levelId,
      score: Math.max(0, Math.round(game?.score || 0)),
      stars: 1,
      breakdown: { components: 0, resources: 0, time: 0, health: 0, objectives: 0, completion: 0, total: Math.max(0, Math.round(game?.score || 0)) },
      details: { componentsRepaired: 0, componentsTotal: 3, resourcesCollected: 0, resourcesTarget: 0, timeRemaining: 0, health: 0, maxHealth: 100, objectivesCompleted: 0, objectivesTotal: 0 },
      objectives: []
    };
  }

  function completeCurrentLevel() {
    if (!game || game.state !== GameState.WIN || game.__progressRecorded) return null;

    const levelId = Math.max(1, Math.min(4, game.levelNumber || 1));
    const result = getRunResult(levelId);
    const best = Scoring && typeof Scoring.updateBestResult === "function"
      ? Scoring.updateBestResult(progress, levelId, result)
      : null;

    if (levelId < LEVELS.length) {
      progress.unlockedLevel = Math.max(progress.unlockedLevel, levelId + 1);
    } else {
      progress.campaignCompleted = true;
      progress.unlockedLevel = 4;
      try { localStorage.setItem("lighthouseKeeper.campaignCompleted.v1", "true"); } catch (_) {}
    }

    game.__progressRecorded = true;
    saveProgress();
    renderLevelCards();
    return { levelId, result, best };
  }

  function starsMarkup(count) {
    return [1, 2, 3].map(star => `<span aria-hidden="true">${star <= count ? "★" : "☆"}</span>`).join("");
  }

  function renderLevelCards() {
    const grid = document.getElementById("levelGrid");
    if (!grid) return;

    grid.innerHTML = LEVELS.map(level => {
      const unlocked = level.id <= progress.unlockedLevel;
      const completedStars = Number(progress.completed[level.id]) || 0;
      const score = Number(progress.scores[level.id]) || 0;
      const bars = [1, 2, 3, 4].map(index => `<i class="${index <= level.difficultyBars ? "active" : ""}"></i>`).join("");

      return `
        <article class="level-card ${unlocked ? "unlocked" : "locked"} ${completedStars ? "completed" : ""}" role="listitem">
          <span class="lock-status">${unlocked ? (completedStars ? "COMPLETED" : "UNLOCKED") : "LOCKED"}</span>
          <div class="level-preview"><span class="level-number">MISSION ${String(level.id).padStart(2, "0")}</span></div>
          <div class="level-card-body">
            <h2>${level.name}</h2>
            <p class="level-description">${level.description}</p>
            <div class="difficulty"><span>Difficulty</span><span class="difficulty-bars" aria-label="${level.difficulty} difficulty">${bars}</span></div>
            <div class="level-result">
              <span class="stars" aria-label="${completedStars} out of 3 stars">${starsMarkup(completedStars)}</span>
              <span class="level-score">${unlocked && score ? `BEST ${score.toLocaleString()} pts` : (unlocked ? "READY" : "Complete prior mission")}</span>
            </div>
            <button class="level-card-button" type="button" data-level="${level.id}" ${unlocked ? "" : "disabled"}>
              ${completedStars ? "Replay Mission" : (unlocked ? "Start Mission" : "Locked")}
            </button>
          </div>
        </article>`;
    }).join("");

    grid.querySelectorAll("[data-level]").forEach(button => {
      button.addEventListener("click", () => startLevel(Number(button.dataset.level)));
    });

    const summary = document.getElementById("progressSummary");
    if (summary) summary.textContent = `${progress.unlockedLevel} of ${LEVELS.length} missions unlocked`;
  }

  let victoryShownForLevel = null;

  function setVictoryText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function showVictory() {
    if (!game || game.state !== GameState.WIN) return;
    const levelId = Math.max(1, Math.min(4, game.levelNumber || 1));
    const runKey = `${levelId}:${game.runId || 0}`;
    if (victoryShownForLevel === runKey) return;
    victoryShownForLevel = runKey;

    const outcome = completeCurrentLevel();
    const result = outcome?.result || getRunResult(levelId);
    const level = LEVELS.find(item => item.id === levelId);
    const previousStars = Number(progress.completed[levelId]) || 0;
    const previousScore = Number(progress.scores[levelId]) || 0;
    const best = outcome?.best || {
      bestStars: previousStars,
      bestScore: previousScore,
      newBestStars: result.stars > previousStars,
      newBestScore: result.score > previousScore
    };
    const bestStars = best.bestStars ?? previousStars;
    const bestScore = best.bestScore ?? previousScore;
    const starText = [1, 2, 3].map(index => index <= result.stars ? "★" : "☆").join("");

    document.getElementById("victoryTitle").textContent = levelId === 4 ? "Campaign Complete" : "The Light is Restored";

    const starsElement = document.getElementById("victoryStars");
    if (starsElement) {
      starsElement.textContent = starText;
      starsElement.setAttribute("aria-label", `${result.stars} out of 3 stars`);
    }

    document.getElementById("victorySummary").textContent = `${level.name} complete — ${result.stars} of 3 stars. Best on this mission: ${bestStars} star${bestStars === 1 ? "" : "s"}, ${bestScore.toLocaleString()} points. ${levelId < 4 ? `Mission ${String(levelId + 1).padStart(2, "0")} is now unlocked.` : "All lighthouse missions are complete."}`;

    const details = result.details || {};
    const breakdown = result.breakdown || {};
    setVictoryText("victoryComponentsScore", Number(breakdown.components || 0).toLocaleString());
    setVictoryText("victoryComponentsDetail", `${details.componentsRepaired ?? 0}/${details.componentsTotal ?? 3}`);
    setVictoryText("victoryResourcesScore", Number(breakdown.resources || 0).toLocaleString());
    setVictoryText("victoryResourcesDetail", `${details.resourcesCollected ?? 0}/${details.resourcesTarget ?? 0}`);
    setVictoryText("victoryTimeScore", Number(breakdown.time || 0).toLocaleString());
    setVictoryText("victoryTimeDetail", formatTime(Math.max(0, Math.ceil(details.timeRemaining || 0))));
    setVictoryText("victoryHealthScore", Number(breakdown.health || 0).toLocaleString());
    setVictoryText("victoryHealthDetail", `${Math.ceil(details.health || 0)}/${details.maxHealth ?? 100}`);
    setVictoryText("victoryObjectivesScore", Number(breakdown.objectives || 0).toLocaleString());
    setVictoryText("victoryObjectivesDetail", `${details.objectivesCompleted ?? 0}/${details.objectivesTotal ?? 0}`);
    setVictoryText("victoryCompletionScore", Number(breakdown.completion || 0).toLocaleString());
    setVictoryText("victoryFinalScore", Number(result.score || 0).toLocaleString());
    setVictoryText("victoryBestScore", Number(bestScore || 0).toLocaleString());

    const newBest = document.getElementById("victoryNewBest");
    if (newBest) {
      const isNewBest = Boolean(best.newBestScore || best.newBestStars);
      newBest.hidden = !isNewBest;
      newBest.textContent = best.newBestStars && best.newBestScore
        ? "NEW BEST SCORE & RATING"
        : best.newBestStars
          ? "NEW BEST RATING"
          : "NEW BEST SCORE";
    }

    const bestNote = document.getElementById("victoryBestNote");
    if (bestNote) {
      bestNote.textContent = best.newBestScore || best.newBestStars
        ? "This run set a new personal best for the mission."
        : "Best score and rating from an earlier run were preserved.";
    }

    const nextButton = document.getElementById("nextLevelButton");
    if (levelId < 4) {
      nextButton.hidden = false;
      nextButton.textContent = `Next: Mission ${String(levelId + 1).padStart(2, "0")}`;
    } else {
      nextButton.hidden = true;
    }

    const victory = document.getElementById("victoryScreen");
    victory?.classList.add("open");
    victory?.setAttribute("aria-hidden", "false");
  }

  function openLevelSelect() {
    renderLevelCards();
    const levelSelect = document.getElementById("levelSelect");
    if (levelSelect) levelSelect.classList.add("open");
  }

  function updateHudLabels() {
    const hudLevel = document.getElementById("hudLevel");
    const hudTimer = document.getElementById("hudTimer");
    const hudScore = document.getElementById("hudScore");
    if (hudLevel) hudLevel.textContent = String(game.levelNumber || 1).padStart(2, "0");
    if (hudTimer) {
      const remaining = Math.max(0, Math.ceil((game.levelDuration || 600) - (game.elapsed || 0)));
      hudTimer.textContent = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
    }
    if (hudScore) hudScore.textContent = String(Math.round(game.score || 0)).padStart(4, "0");
  }

  let pendingLevelId = 1;

  function missionObjectives(levelId) {
    return {
      1: "Collect repair resources, restore all three lighthouse systems, then hold SPACE to activate the beacon.",
      2: "Navigate moderate storm hazards and repair the generator, mechanism, and control panel.",
      3: "Restore the generator, control panel, and mechanism in sequence. Survive temporary power loss.",
      4: "Restore the systems in sequence, survive simultaneous storm hazards, and align the beacon east."
    }[levelId];
  }

  function formatTime(seconds) {
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function showLevelIntro(levelId) {
    const level = LEVELS.find(item => item.id === levelId);
    if (!level || levelId > progress.unlockedLevel) return;

    pendingLevelId = levelId;
    document.getElementById("introEyebrow").textContent = `MISSION ${String(level.id).padStart(2, "0")}`;
    document.getElementById("introTitle").textContent = level.name;
    document.getElementById("introDescription").textContent = level.description;
    document.getElementById("introObjectives").textContent = missionObjectives(level.id);
    document.getElementById("introDifficulty").textContent = `Difficulty: ${level.difficulty}`;
    document.getElementById("introTimer").textContent = `Time: ${formatTime(level.duration)}`;

    const levelSelect = document.getElementById("levelSelect");
    if (levelSelect) levelSelect.classList.remove("open");

    const victory = document.getElementById("victoryScreen");
    victory?.classList.remove("open");
    victory?.setAttribute("aria-hidden", "true");

    const intro = document.getElementById("levelIntro");
    intro?.classList.add("open");
    intro?.setAttribute("aria-hidden", "false");
  }

  function startLevel(levelId) {
    const level = LEVELS.find(item => item.id === levelId);
    if (!level || levelId > progress.unlockedLevel) return;

    pendingLevelId = levelId;
    showLevelIntro(levelId);
  }

  function beginPendingLevel() {
    victoryShownForLevel = null;
    const level = LEVELS.find(item => item.id === pendingLevelId);
    if (!level) return;

    game.__progressRecorded = false;
    game.levelNumber = level.id;
    game.start();

    const intro = document.getElementById("levelIntro");
    intro?.classList.remove("open");
    intro?.setAttribute("aria-hidden", "true");
    const victory = document.getElementById("victoryScreen");
    victory?.classList.remove("open");
    victory?.setAttribute("aria-hidden", "true");

    updateHudLabels();
  }

  window.LevelSelection = Object.freeze({
    LEVELS,
    open: openLevelSelect,
    start: startLevel,
    getProgress: () => JSON.parse(JSON.stringify(progress)),
    reset: () => {
      progress = defaultProgress();
      saveProgress();
      renderLevelCards();
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    const closeButton = document.getElementById("levelSelectClose");
    const resetButton = document.getElementById("resetProgress");
    const missionsButton = document.getElementById("missionsButton");
    document.getElementById("beginLevel")?.addEventListener("click", beginPendingLevel);
    document.getElementById("replayLevelButton")?.addEventListener("click", () => {
      pendingLevelId = game.levelNumber || pendingLevelId;
      beginPendingLevel();
    });
    document.getElementById("nextLevelButton")?.addEventListener("click", () => {
      const nextId = Math.min(4, (game.levelNumber || 1) + 1);
      if (nextId <= progress.unlockedLevel) {
        pendingLevelId = nextId;
        showLevelIntro(nextId);
      }
    });
    document.getElementById("victoryMissionsButton")?.addEventListener("click", () => {
      document.getElementById("victoryScreen")?.classList.remove("open");
      document.getElementById("victoryScreen")?.setAttribute("aria-hidden", "true");
      openLevelSelect();
    });

    if (closeButton) closeButton.addEventListener("click", () => {
      document.getElementById("levelSelect")?.classList.remove("open");
      if (game.state === GameState.MENU) game.state = GameState.MENU;
    });

    if (resetButton) resetButton.addEventListener("click", () => {
      progress = defaultProgress();
      saveProgress();
      renderLevelCards();
    });

    if (missionsButton) missionsButton.addEventListener("click", openLevelSelect);

    openLevelSelect();
    setInterval(() => {
      if (game.state === GameState.WIN) showVictory();
      updateHudLabels();
    }, 100);
  });
})();
