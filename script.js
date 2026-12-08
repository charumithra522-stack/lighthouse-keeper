(() => {
  "use strict";

  const LEGACY_STORAGE_KEY = "lighthouseKeeper.levelProgress.v1";
  const LEGACY_SETTINGS_KEY = "lighthouseKeeper.settings.v1";
  const Storage = window.LighthouseSave || null;
  const Scoring = window.LighthouseScoring;
  const GameState = window.GameState;

  const LEVELS = [
    { id: 1, name: "First Light", difficulty: "Easy", difficultyBars: 1, weather: "mild", duration: 900, description: "Calm seas. Restore the beacon and learn the island." },
    { id: 2, name: "Storm Approaches", difficulty: "Medium", difficultyBars: 2, weather: "storm", duration: 600, description: "Rising winds test every route across the island." },
    { id: 3, name: "The Broken Beacon", difficulty: "Hard", difficultyBars: 3, weather: "storm", duration: 540, description: "A damaged lighthouse faces hostile fog and debris." },
    { id: 4, name: "The Final Storm", difficulty: "Expert", difficultyBars: 4, weather: "severe", duration: 450, description: "The last storm demands perfect timing and resolve." }
  ];

  const defaultProgress = () => ({ unlockedLevel: 1, completed: {}, scores: {}, campaignCompleted: false });

  const defaultSettings = () => ({
    sound: true,
    reducedMotion: false,
    hints: true,
    masterVolume: 0.8,
    musicVolume: 0.5,
    sfx: true
  });

  function clampVolume(value, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(0, Math.min(1, number));
  }

  function readLegacy(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; }
  }

  function loadProgress() {
    if (Storage && typeof Storage.loadProgress === "function") return Storage.loadProgress();
    const saved = readLegacy(LEGACY_STORAGE_KEY);
    if (!saved || !Number.isFinite(saved.unlockedLevel)) return defaultProgress();
    return {
      unlockedLevel: Math.max(1, Math.min(4, Math.round(saved.unlockedLevel))),
      completed: saved.completed && typeof saved.completed === "object" ? saved.completed : {},
      scores: saved.scores && typeof saved.scores === "object" ? saved.scores : {},
      campaignCompleted: saved.campaignCompleted === true
    };
  }

  let progress = loadProgress();

  function saveProgress() {
    if (Storage && typeof Storage.saveProgress === "function") {
      Storage.saveProgress(progress);
      return;
    }
    try { localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(progress)); } catch (_) {}
  }

  function loadSettings() {
    if (Storage && typeof Storage.loadSettings === "function") return Storage.loadSettings();
    const saved = readLegacy(LEGACY_SETTINGS_KEY);
    if (!saved || typeof saved !== "object") return defaultSettings();
    return {
      sound: saved.sound !== false,
      reducedMotion: saved.reducedMotion === true,
      hints: saved.hints !== false,
      masterVolume: clampVolume(saved.masterVolume, 0.8),
      musicVolume: clampVolume(saved.musicVolume, 0.5),
      sfx: saved.sfx !== false
    };
  }

  let settings = loadSettings();

  function saveSettings() {
    if (Storage && typeof Storage.saveSettings === "function") {
      Storage.saveSettings(settings);
      return;
    }
    try { localStorage.setItem(LEGACY_SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
  }

  function resetSavedProgress() {
    if (Storage && typeof Storage.resetProgress === "function") {
      progress = Storage.resetProgress();
      return progress;
    }
    progress = defaultProgress();
    saveProgress();
    return progress;
  }

  function setToggleState(id, enabled) {
    const button = document.getElementById(id);
    if (!button) return;
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "On" : "Off";
  }

  function setVolumeControl(id, value) {
    const input = document.getElementById(id);
    const output = document.getElementById(`${id}Value`);
    const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
    if (input) input.value = String(percent);
    if (output) output.textContent = `${percent}%`;
  }

  function applySettings() {
    const audio = window.LighthouseAudio;
    if (audio && typeof audio.setSettings === "function") {
      audio.setSettings({
        sound: settings.sound,
        masterVolume: settings.masterVolume,
        musicVolume: settings.musicVolume,
        sfx: settings.sfx
      });
    }
    if (typeof game !== "undefined" && game) {
      game.soundEnabled = settings.sound;
      game.reducedMotion = settings.reducedMotion;
    }

    const shell = document.querySelector(".game-shell");
    shell?.classList.toggle("reduced-motion", settings.reducedMotion);
    shell?.classList.toggle("hide-hints", !settings.hints);

    const soundButton = document.getElementById("soundButton");
    if (soundButton) {
      soundButton.setAttribute("aria-pressed", String(settings.sound));
      soundButton.setAttribute("aria-label", settings.sound ? "Mute sound" : "Unmute sound");
      soundButton.setAttribute("title", settings.sound ? "Mute sound" : "Unmute sound");
      const icon = soundButton.firstChild;
      if (icon && icon.nodeType === 3) icon.nodeValue = settings.sound ? "🔊 " : "🔇 ";
    }

    setToggleState("settingsSoundToggle", settings.sound);
    setToggleState("settingsSfxToggle", settings.sfx);
    setToggleState("settingsMotionToggle", settings.reducedMotion);
    setToggleState("settingsHintsToggle", settings.hints);
    setVolumeControl("settingsMasterVolume", settings.masterVolume);
    setVolumeControl("settingsMusicVolume", settings.musicVolume);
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
  let currentScreen = "mainmenu";
  let levelSelectReturn = "mainmenu";
  let settingsReturn = "mainmenu";
  let lastGameState = GameState.MENU;
  let gameOverShownForRun = null;

  const ALL_SCREENS = [
    "mainMenu",
    "levelSelect",
    "resetConfirm",
    "levelIntro",
    "pauseMenu",
    "gameOverScreen",
    "victoryScreen",
    "settingsScreen",
    "howToPlay"
  ];

  function setScreenOpen(id, open) {
    const element = document.getElementById(id);
    if (!element) return;
    element.classList.toggle("open", open);
    element.setAttribute("aria-hidden", open ? "false" : "true");
  }

  function hideScreens() {
    ALL_SCREENS.forEach(id => setScreenOpen(id, false));
  }

  function showGameplay() {
    currentScreen = "gameplay";
    hideScreens();
    document.querySelector(".game-shell")?.classList.remove("menu-open");
    if (typeof game !== "undefined" && game && game.state === GameState.PLAYING) {
      window.LighthouseAudio?.resume?.();
    }
  }

  function updateMenuSummary() {
    const completedCount = LEVELS.filter(level => (Number(progress.completed[level.id]) || 0) > 0).length;
    const percent = Math.round((completedCount / LEVELS.length) * 100);
    const status = document.getElementById("mainMenuStatus");
    const label = document.getElementById("mainMenuProgressLabel");
    const track = document.getElementById("mainMenuProgressTrack");
    const bar = document.getElementById("mainMenuProgressBar");
    const playHint = document.getElementById("playButtonHint");

    if (status) {
      status.textContent = progress.campaignCompleted
        ? "All four missions complete — the light endures."
        : `${progress.unlockedLevel} of ${LEVELS.length} missions unlocked`;
    }
    if (label) label.textContent = `${percent}%`;
    if (track) {
      track.setAttribute("aria-valuenow", String(percent));
      track.setAttribute("aria-valuetext", `${completedCount} of ${LEVELS.length} missions complete`);
    }
    if (bar) bar.style.width = `${percent}%`;

    if (playHint) {
      if (progress.campaignCompleted) {
        playHint.textContent = "Replay the campaign";
      } else if (progress.unlockedLevel > 1) {
        playHint.textContent = `Continue · Mission ${String(progress.unlockedLevel).padStart(2, "0")}`;
      } else {
        playHint.textContent = "Begin your first mission";
      }
    }
  }

  function nextMissionToPlay() {
    if (progress.campaignCompleted) return 1;
    return Math.max(1, Math.min(4, progress.unlockedLevel || 1));
  }

  function showMainMenu() {
    currentScreen = "mainmenu";
    levelSelectReturn = "mainmenu";
    settingsReturn = "mainmenu";
    hideScreens();
    setScreenOpen("mainMenu", true);
    document.querySelector(".game-shell")?.classList.add("menu-open");
    game.state = GameState.MENU;
    lastGameState = GameState.MENU;
    window.LighthouseAudio?.enterMenu?.();
    updateMenuSummary();
  }

  function pauseRunSummary() {
    const level = LEVELS.find(item => item.id === game.levelNumber) || LEVELS[0];
    const remaining = Math.max(0, Math.ceil((game.levelDuration || 0) - (game.elapsed || 0)));
    const repaired = Object.values(game.components || {}).filter(component => component.repaired).length;
    const summary = document.getElementById("pauseSummary");
    if (summary) {
      summary.textContent = `${level.name} · ${formatTime(remaining)} remaining · ${repaired} of 3 systems restored · ${Math.round(game.score || 0).toLocaleString()} points`;
    }
  }

  function showPause() {
    currentScreen = "pause";
    hideScreens();
    setScreenOpen("pauseMenu", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
    window.LighthouseAudio?.pause?.();
    pauseRunSummary();
  }

  function showGameOver() {
    if (!game || game.state !== GameState.LOSE) return;
    const levelId = Math.max(1, Math.min(4, game.levelNumber || 1));
    const runKey = `${levelId}:${game.runId || 0}`;
    if (gameOverShownForRun === runKey && currentScreen === "gameover") return;
    gameOverShownForRun = runKey;

    const level = LEVELS.find(item => item.id === levelId) || LEVELS[0];
    const remaining = Math.max(0, Math.ceil((game.levelDuration || 0) - (game.elapsed || 0)));
    const outOfTime = (game.elapsed || 0) >= (game.levelDuration || 0);
    const title = document.getElementById("gameOverTitle");
    const summary = document.getElementById("gameOverSummary");
    const score = document.getElementById("gameOverScore");
    const health = document.getElementById("gameOverHealth");
    const time = document.getElementById("gameOverTime");

    if (title) title.textContent = outOfTime ? "The Storm Outlasted You" : "The Light Went Dark";
    if (summary) {
      summary.textContent = outOfTime
        ? `${level.name} ended before the beacon was restored. The mission clock ran out — regroup and try a faster route.`
        : `${level.name} ended when the keeper fell. Watch the storm warnings and keep your health above zero.`;
    }
    if (score) score.textContent = Math.max(0, Math.round(game.score || 0)).toLocaleString();
    if (health) health.textContent = String(Math.max(0, Math.ceil((game.player && game.player.health) || 0)));
    if (time) time.textContent = formatTime(remaining);

    currentScreen = "gameover";
    hideScreens();
    setScreenOpen("gameOverScreen", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
    window.LighthouseAudio?.gameOver?.();
  }

  function openSettings(returnTo = "mainmenu") {
    settingsReturn = returnTo;
    currentScreen = "settings";
    hideScreens();
    setScreenOpen("settingsScreen", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
    window.LighthouseAudio?.pause?.();
    applySettings();
  }

  function closeSettings() {
    setScreenOpen("settingsScreen", false);
    if (settingsReturn === "pause" && game.state === GameState.PAUSED) {
      showPause();
    } else {
      showMainMenu();
    }
  }

  function openHowToPlay() {
    currentScreen = "howto";
    hideScreens();
    setScreenOpen("howToPlay", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
  }

  function closeHowToPlay() {
    setScreenOpen("howToPlay", false);
    showMainMenu();
  }

  function returnToMainMenu() {
    gameOverShownForRun = null;
    victoryShownForLevel = null;
    game.state = GameState.MENU;
    showMainMenu();
  }

  function closeLevelSelect() {
    setScreenOpen("levelSelect", false);
    if (levelSelectReturn === "gameplay") {
      if (typeof game.resume === "function") game.resume();
      lastGameState = GameState.PLAYING;
      showGameplay();
    } else if (levelSelectReturn === "pause") {
      showPause();
    } else if (levelSelectReturn === "gameover") {
      showGameOver();
    } else if (levelSelectReturn === "victory") {
      showVictory();
    } else {
      showMainMenu();
    }
  }

  function setVictoryText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function showVictory() {
    if (!game || game.state !== GameState.WIN) return;
    const levelId = Math.max(1, Math.min(4, game.levelNumber || 1));
    const runKey = `${levelId}:${game.runId || 0}`;
    if (victoryShownForLevel === runKey && currentScreen === "victory") return;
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

    currentScreen = "victory";
    hideScreens();
    setScreenOpen("victoryScreen", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
    window.LighthouseAudio?.victory?.();
  }

  function openResetConfirm() {
    setScreenOpen("resetConfirm", true);
    document.getElementById("resetCancelButton")?.focus();
  }

  function closeResetConfirm() {
    setScreenOpen("resetConfirm", false);
    document.getElementById("resetProgress")?.focus();
  }

  function confirmResetProgress() {
    resetSavedProgress();
    renderLevelCards();
    updateMenuSummary();
    setScreenOpen("resetConfirm", false);
    document.getElementById("resetProgress")?.focus();
  }

  function openLevelSelect(returnTo = "mainmenu") {
    levelSelectReturn = returnTo;
    if (returnTo === "gameplay" && game.state === GameState.PLAYING) {
      if (typeof game.pause === "function") game.pause();
      lastGameState = GameState.PAUSED;
    }
    currentScreen = "levels";
    hideScreens();
    renderLevelCards();
    setScreenOpen("levelSelect", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
    window.LighthouseAudio?.pause?.();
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

    currentScreen = "intro";
    hideScreens();
    setScreenOpen("levelIntro", true);
    document.querySelector(".game-shell")?.classList.remove("menu-open");
  }

  function startLevel(levelId) {
    const level = LEVELS.find(item => item.id === levelId);
    if (!level || levelId > progress.unlockedLevel) return;

    pendingLevelId = levelId;
    showLevelIntro(levelId);
  }

  function beginPendingLevel() {
    victoryShownForLevel = null;
    gameOverShownForRun = null;
    const level = LEVELS.find(item => item.id === pendingLevelId);
    if (!level) return;

    game.__progressRecorded = false;
    game.levelNumber = level.id;
    game.start();

    showGameplay();
    updateHudLabels();
  }

  window.LevelSelection = Object.freeze({
    LEVELS,
    open: openLevelSelect,
    start: startLevel,
    getProgress: () => JSON.parse(JSON.stringify(progress)),
    getSettings: () => JSON.parse(JSON.stringify(settings)),
    getSaveStatus: () => (Storage && typeof Storage.getStatus === "function" ? Storage.getStatus() : null),
    reset: () => {
      resetSavedProgress();
      renderLevelCards();
      updateMenuSummary();
      return JSON.parse(JSON.stringify(progress));
    }
  });

  function requestExit() {
    const note = document.getElementById("mainMenuExitNote");
    try { window.close(); } catch (_) {}
    window.setTimeout(() => {
      if (!window.closed && note) {
        note.textContent = "Close requested — use your browser's tab controls if it stays open.";
      }
    }, 200);
  }

  document.addEventListener("DOMContentLoaded", () => {
    applySettings();
    renderLevelCards();
    showMainMenu();

    const closeButton = document.getElementById("levelSelectClose");
    const resetButton = document.getElementById("resetProgress");
    const missionsButton = document.getElementById("missionsButton");

    document.querySelectorAll("[data-menu-action]").forEach(button => {
      button.addEventListener("click", () => {
        const action = button.dataset.menuAction;
        if (action === "play") {
          startLevel(nextMissionToPlay());
        } else if (action === "levels") {
          openLevelSelect("mainmenu");
        } else if (action === "howto") {
          openHowToPlay();
        } else if (action === "settings") {
          openSettings("mainmenu");
        } else if (action === "exit") {
          requestExit();
        }
      });
    });

    document.getElementById("beginLevel")?.addEventListener("click", beginPendingLevel);

    document.getElementById("resumeButton")?.addEventListener("click", () => {
      if (typeof game.resume === "function") game.resume();
      lastGameState = GameState.PLAYING;
      showGameplay();
    });

    document.getElementById("pauseRestartButton")?.addEventListener("click", () => {
      pendingLevelId = game.levelNumber || pendingLevelId;
      beginPendingLevel();
    });

    document.getElementById("pauseSettingsButton")?.addEventListener("click", () => openSettings("pause"));
    document.getElementById("pauseMainMenuButton")?.addEventListener("click", returnToMainMenu);

    document.getElementById("replayLevelButton")?.addEventListener("click", () => {
      pendingLevelId = game.levelNumber || pendingLevelId;
      beginPendingLevel();
    });

    document.getElementById("nextLevelButton")?.addEventListener("click", () => {
      const nextId = Math.min(4, (game.levelNumber || 1) + 1);
      if (nextId <= progress.unlockedLevel) {
        showLevelIntro(nextId);
      } else {
        openLevelSelect("victory");
      }
    });

    document.getElementById("victoryMissionsButton")?.addEventListener("click", () => openLevelSelect("victory"));

    document.getElementById("gameOverRetryButton")?.addEventListener("click", () => {
      pendingLevelId = game.levelNumber || pendingLevelId;
      beginPendingLevel();
    });
    document.getElementById("gameOverMissionsButton")?.addEventListener("click", () => openLevelSelect("gameover"));
    document.getElementById("gameOverMainMenuButton")?.addEventListener("click", returnToMainMenu);

    document.getElementById("settingsSoundToggle")?.addEventListener("click", () => {
      settings.sound = !settings.sound;
      saveSettings();
      applySettings();
    });
    document.getElementById("settingsSfxToggle")?.addEventListener("click", () => {
      settings.sfx = !settings.sfx;
      saveSettings();
      applySettings();
    });
    document.getElementById("settingsMotionToggle")?.addEventListener("click", () => {
      settings.reducedMotion = !settings.reducedMotion;
      saveSettings();
      applySettings();
    });
    document.getElementById("settingsHintsToggle")?.addEventListener("click", () => {
      settings.hints = !settings.hints;
      saveSettings();
      applySettings();
    });
    document.getElementById("settingsMasterVolume")?.addEventListener("input", event => {
      settings.masterVolume = clampVolume(Number(event.target.value) / 100, 0.8);
      saveSettings();
      applySettings();
    });
    document.getElementById("settingsMusicVolume")?.addEventListener("input", event => {
      settings.musicVolume = clampVolume(Number(event.target.value) / 100, 0.5);
      saveSettings();
      applySettings();
    });
    document.getElementById("settingsBackButton")?.addEventListener("click", closeSettings);
    document.getElementById("settingsMainMenuButton")?.addEventListener("click", returnToMainMenu);

    document.getElementById("howToBackButton")?.addEventListener("click", closeHowToPlay);

    document.getElementById("soundButton")?.addEventListener("click", () => {
      settings.sound = !settings.sound;
      saveSettings();
      applySettings();
    });

    if (closeButton) closeButton.addEventListener("click", closeLevelSelect);

    if (resetButton) resetButton.addEventListener("click", () => {
      progress = defaultProgress();
      saveProgress();
      renderLevelCards();
      updateMenuSummary();
    });

    if (missionsButton) missionsButton.addEventListener("click", () => {
      openLevelSelect(game.state === GameState.PAUSED ? "pause" : "gameplay");
    });

    let uiSyncFrame = 0;
    let lastUiSync = 0;
    const syncUi = (timestamp) => {
      if (timestamp - lastUiSync >= 100) {
        lastUiSync = timestamp;
        const state = game.state;
        if (state === GameState.WIN) {
          if (currentScreen === "gameplay" || currentScreen === "pause" || currentScreen === "victory") showVictory();
        } else if (state === GameState.LOSE) {
          if (currentScreen === "gameplay" || currentScreen === "pause" || currentScreen === "gameover") showGameOver();
        } else if (state === GameState.PAUSED) {
          if (currentScreen === "gameplay") showPause();
        } else if (state === GameState.PLAYING) {
          if (currentScreen === "pause" || currentScreen === "gameover" || currentScreen === "victory") showGameplay();
        }
        lastGameState = state;
        updateHudLabels();
      }
      uiSyncFrame = requestAnimationFrame(syncUi);
    };
    uiSyncFrame = requestAnimationFrame(syncUi);

    window.addEventListener("keydown", event => {
      if (event.code !== "Escape") return;
      if (currentScreen === "settings") {
        event.preventDefault();
        closeSettings();
      } else if (currentScreen === "howto") {
        event.preventDefault();
        closeHowToPlay();
      } else if (currentScreen === "levels") {
        event.preventDefault();
        closeLevelSelect();
      } else if (currentScreen === "pause") {
        event.preventDefault();
        if (typeof game.resume === "function") game.resume();
        lastGameState = GameState.PLAYING;
        showGameplay();
      } else if (currentScreen === "intro") {
        event.preventDefault();
        returnToMainMenu();
      } else if (currentScreen === "gameplay") {
        event.preventDefault();
        game.togglePause();
      }
    });
  });
})();
