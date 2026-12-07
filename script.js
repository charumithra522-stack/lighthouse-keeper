(() => {
  "use strict";

  const STORAGE_KEY = "lighthouseKeeper.levelProgress.v1";

  const LEVELS = [
    { id: 1, name: "First Light", difficulty: "Easy", difficultyBars: 1, weather: "mild", duration: 600, description: "Calm seas. Restore the beacon and learn the island." },
    { id: 2, name: "Storm Approaches", difficulty: "Medium", difficultyBars: 2, weather: "storm", duration: 540, description: "Rising winds test every route across the island." },
    { id: 3, name: "The Broken Beacon", difficulty: "Hard", difficultyBars: 3, weather: "storm", duration: 480, description: "A damaged lighthouse faces hostile fog and debris." },
    { id: 4, name: "The Final Storm", difficulty: "Expert", difficultyBars: 4, weather: "severe", duration: 420, description: "The last storm demands perfect timing and resolve." }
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

  function setLevelDifficulty(level) {
    game.levelNumber = level.id;
    game.levelDuration = level.duration;
    game.setWeather(level.weather);

    if (typeof game.configureTutorialLevel === "function" && level.id === 1) {
      game.configureTutorialLevel();
    } else if (game.tutorial) {
      game.tutorial.active = false;
    }

    if (typeof game.configureStormLevel === "function" && level.id === 2) {
      game.configureStormLevel();
    }

    if (typeof game.configureBrokenBeaconLevel === "function" && level.id === 3) {
      game.configureBrokenBeaconLevel();
    }

    if (typeof game.configureFinalStormLevel === "function" && level.id === 4) {
      game.configureFinalStormLevel();
    }

    const difficultyScale = level.id;
    game.foglings.forEach((fog, index) => {
      fog.vx = (fog.vx || 20) * (1 + (difficultyScale - 1) * 0.12);
      fog.radius = 12 + index * 0.5 + (difficultyScale - 1);
    });

    for (const piece of game.hazards.debris.pieces) {
      piece.vx *= 1 + (difficultyScale - 1) * 0.12;
    }
  }

  function startLevel(levelId) {
    const level = LEVELS.find(item => item.id === levelId);
    if (!level || levelId > progress.unlockedLevel) return;

    game.__progressRecorded = false;
    game.start();
    setLevelDifficulty(level);

    const levelSelect = document.getElementById("levelSelect");
    if (levelSelect) levelSelect.classList.remove("open");

    updateHudLabels();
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
      if (game.state === GameState.WIN) completeCurrentLevel();
      updateHudLabels();
    }, 100);
  });
})();
