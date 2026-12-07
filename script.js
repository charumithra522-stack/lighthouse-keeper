(() => {
  "use strict";

  const STORAGE_KEY = "lighthouseKeeper.levelProgress.v1";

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

  function starsForRun() {
    if (!game) return 1;
    if (game.player.health >= 75 && game.elapsed <= game.levelDuration * 0.7) return 3;
    if (game.player.health >= 40) return 2;
    return 1;
  }

  function completeCurrentLevel() {
    if (!game || game.state !== GameState.WIN || game.__progressRecorded) return;

    const levelId = Math.max(1, Math.min(4, game.levelNumber || 1));
    const stars = starsForRun();
    const remaining = Math.max(0, Math.ceil(game.levelDuration - game.elapsed));
    const score = Math.max(100, Math.round(game.score + (game.player.health * 10) + (remaining * 5)));

    const previousStars = Number(progress.completed[levelId]) || 0;
    progress.completed[levelId] = Math.max(previousStars, stars);
    progress.scores[levelId] = Math.max(Number(progress.scores[levelId]) || 0, score);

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

  function showVictory() {
    if (!game || game.state !== GameState.WIN) return;
    const levelId = Math.max(1, Math.min(4, game.levelNumber || 1));
    if (victoryShownForLevel === levelId) return;
    victoryShownForLevel = levelId;

    completeCurrentLevel();
    const level = LEVELS.find(item => item.id === levelId);
    const stars = Number(progress.completed[levelId]) || 1;

    document.getElementById("victoryTitle").textContent = levelId === 4 ? "Campaign Complete" : "The Light is Restored";
    document.getElementById("victoryStars").textContent = [1, 2, 3].map(index => index <= stars ? "★" : "☆").join("");
    document.getElementById("victorySummary").textContent = `${level.name} complete — your best score is ${Number(progress.scores[levelId] || 0).toLocaleString()} points. ${levelId < 4 ? `Mission ${String(levelId + 1).padStart(2, "0")} is now unlocked.` : "All lighthouse missions are complete."}`;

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

  function setLevelDifficulty(level) {
    game.levelNumber = level.id;
    game.levelDuration = level.duration;
    game.setWeather(level.weather);

    if (level.id === 1 && typeof game.configureTutorialLevel === "function") {
      game.configureTutorialLevel();
    } else if (game.tutorial) {
      game.tutorial.active = false;
    }

    if (level.id === 2 && typeof game.configureStormLevel === "function") game.configureStormLevel();
    if (level.id === 3 && typeof game.configureBrokenBeaconLevel === "function") game.configureBrokenBeaconLevel();
    if (level.id === 4 && typeof game.configureFinalStormLevel === "function") game.configureFinalStormLevel();
  }

  function beginPendingLevel() {
    victoryShownForLevel = null;
    const level = LEVELS.find(item => item.id === pendingLevelId);
    if (!level) return;

    game.__progressRecorded = false;
    game.levelNumber = level.id;
    game.start();
    setLevelDifficulty(level);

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
