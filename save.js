(() => {
  "use strict";

  const VERSION = 2;
  const LEVEL_IDS = [1, 2, 3, 4];
  const KEYS = Object.freeze({
    progress: "lighthouseKeeper.levelProgress.v1",
    progressBackup: "lighthouseKeeper.levelProgress.backup.v1",
    settings: "lighthouseKeeper.settings.v1",
    settingsBackup: "lighthouseKeeper.settings.backup.v1",
    corruptPrefix: "lighthouseKeeper.corrupt."
  });
  const LEGACY_CAMPAIGN_KEY = "lighthouseKeeper.campaignCompleted.v1";

  const status = {
    progressSource: "default",
    settingsSource: "default",
    recoveredProgress: false,
    recoveredSettings: false,
    lastProgressSave: 0,
    lastSettingsSave: 0,
    corruptArchives: []
  };

  const clampVolume = (value, fallback) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.max(0, Math.min(1, number));
  };

  const createDefaultProgress = () => ({
    version: VERSION,
    unlockedLevel: 1,
    completed: {},
    scores: {},
    campaignCompleted: false,
    savedAt: 0
  });

  const createDefaultSettings = () => ({
    version: VERSION,
    sound: true,
    reducedMotion: false,
    hints: true,
    masterVolume: 0.8,
    musicVolume: 0.5,
    sfx: true,
    savedAt: 0
  });

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (_) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  function readEntry(key) {
    const raw = safeGet(key);
    if (raw === null) return { state: "missing", raw: null, value: null };
    try {
      return { state: "ok", raw, value: JSON.parse(raw) };
    } catch (_) {
      return { state: "corrupt", raw, value: null };
    }
  }

  function archiveCorrupt(key, raw) {
    if (!raw) return;
    const suffix = key.replace(/^lighthouseKeeper\./, "").replace(/[^\w.-]/g, "-");
    const archiveKey = `${KEYS.corruptPrefix}${suffix}.${Date.now()}`;
    if (safeSet(archiveKey, raw)) status.corruptArchives.push(archiveKey);
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function sanitizeProgress(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const recognized = ["version", "unlockedLevel", "completed", "scores", "campaignCompleted", "savedAt"];
    if (!recognized.some(key => hasOwn(value, key))) return null;

    const completed = {};
    if (value.completed && typeof value.completed === "object" && !Array.isArray(value.completed)) {
      for (const id of LEVEL_IDS) {
        if (!hasOwn(value.completed, id)) continue;
        const stars = Math.round(Number(value.completed[id]));
        if (Number.isFinite(stars) && stars >= 1) completed[id] = Math.min(3, stars);
      }
    }

    const scores = {};
    if (value.scores && typeof value.scores === "object" && !Array.isArray(value.scores)) {
      for (const id of LEVEL_IDS) {
        if (!hasOwn(value.scores, id)) continue;
        const score = Math.round(Number(value.scores[id]));
        if (Number.isFinite(score) && score >= 0) scores[id] = score;
      }
    }

    let unlockedLevel = Math.round(Number(value.unlockedLevel));
    if (!Number.isFinite(unlockedLevel)) unlockedLevel = 1;
    for (const id of Object.keys(completed)) {
      const levelId = Number(id);
      if (!LEVEL_IDS.includes(levelId)) continue;
      unlockedLevel = Math.max(unlockedLevel, levelId < LEVEL_IDS.length ? levelId + 1 : LEVEL_IDS.length);
    }
    unlockedLevel = Math.max(1, Math.min(LEVEL_IDS.length, unlockedLevel));

    const savedAt = Number(value.savedAt);
    return {
      version: VERSION,
      unlockedLevel,
      completed,
      scores,
      campaignCompleted: value.campaignCompleted === true || Boolean(completed[LEVEL_IDS.length]),
      savedAt: Number.isFinite(savedAt) && savedAt > 0 ? Math.round(savedAt) : 0
    };
  }

  function sanitizeSettings(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const recognized = ["version", "sound", "reducedMotion", "hints", "masterVolume", "musicVolume", "sfx", "savedAt"];
    if (!recognized.some(key => hasOwn(value, key))) return null;

    const savedAt = Number(value.savedAt);
    return {
      version: VERSION,
      sound: value.sound !== false,
      reducedMotion: value.reducedMotion === true,
      hints: value.hints !== false,
      masterVolume: clampVolume(value.masterVolume, 0.8),
      musicVolume: clampVolume(value.musicVolume, 0.5),
      sfx: value.sfx !== false,
      savedAt: Number.isFinite(savedAt) && savedAt > 0 ? Math.round(savedAt) : 0
    };
  }

  function loadProgress() {
    status.recoveredProgress = false;
    const primary = readEntry(KEYS.progress);
    if (primary.state === "ok") {
      const clean = sanitizeProgress(primary.value);
      if (clean) {
        status.progressSource = "primary";
        return clean;
      }
    }
    if (primary.state === "corrupt") archiveCorrupt(KEYS.progress, primary.raw);
    if (primary.state !== "missing") status.recoveredProgress = true;

    const backup = readEntry(KEYS.progressBackup);
    if (backup.state === "ok") {
      const clean = sanitizeProgress(backup.value);
      if (clean) {
        status.progressSource = "backup";
        status.recoveredProgress = true;
        safeSet(KEYS.progress, JSON.stringify(clean));
        return clean;
      }
    }
    if (backup.state === "corrupt") archiveCorrupt(KEYS.progressBackup, backup.raw);
    if (backup.state !== "missing") status.recoveredProgress = true;

    status.progressSource = "default";
    const fresh = createDefaultProgress();
    const serialized = JSON.stringify(fresh);
    safeSet(KEYS.progress, serialized);
    if (safeGet(KEYS.progressBackup) === null) safeSet(KEYS.progressBackup, serialized);
    return fresh;
  }

  function loadSettings() {
    status.recoveredSettings = false;
    const primary = readEntry(KEYS.settings);
    if (primary.state === "ok") {
      const clean = sanitizeSettings(primary.value);
      if (clean) {
        status.settingsSource = "primary";
        return clean;
      }
    }
    if (primary.state === "corrupt") archiveCorrupt(KEYS.settings, primary.raw);
    if (primary.state !== "missing") status.recoveredSettings = true;

    const backup = readEntry(KEYS.settingsBackup);
    if (backup.state === "ok") {
      const clean = sanitizeSettings(backup.value);
      if (clean) {
        status.settingsSource = "backup";
        status.recoveredSettings = true;
        safeSet(KEYS.settings, JSON.stringify(clean));
        return clean;
      }
    }
    if (backup.state === "corrupt") archiveCorrupt(KEYS.settingsBackup, backup.raw);
    if (backup.state !== "missing") status.recoveredSettings = true;

    status.settingsSource = "default";
    const fresh = createDefaultSettings();
    const serialized = JSON.stringify(fresh);
    safeSet(KEYS.settings, serialized);
    if (safeGet(KEYS.settingsBackup) === null) safeSet(KEYS.settingsBackup, serialized);
    return fresh;
  }

  function saveProgress(value) {
    const clean = sanitizeProgress(value);
    if (!clean) return false;
    clean.version = VERSION;
    clean.savedAt = Date.now();

    const previous = readEntry(KEYS.progress);
    if (previous.state === "ok") {
      const previousClean = sanitizeProgress(previous.value);
      if (previousClean) safeSet(KEYS.progressBackup, JSON.stringify(previousClean));
    } else if (previous.state === "corrupt") {
      archiveCorrupt(KEYS.progress, previous.raw);
    }

    const serialized = JSON.stringify(clean);
    if (!safeSet(KEYS.progress, serialized)) return false;
    if (safeGet(KEYS.progressBackup) === null) safeSet(KEYS.progressBackup, serialized);
    status.progressSource = "primary";
    status.lastProgressSave = clean.savedAt;
    return true;
  }

  function saveSettings(value) {
    const clean = sanitizeSettings(value);
    if (!clean) return false;
    clean.version = VERSION;
    clean.savedAt = Date.now();

    const previous = readEntry(KEYS.settings);
    if (previous.state === "ok") {
      const previousClean = sanitizeSettings(previous.value);
      if (previousClean) safeSet(KEYS.settingsBackup, JSON.stringify(previousClean));
    } else if (previous.state === "corrupt") {
      archiveCorrupt(KEYS.settings, previous.raw);
    }

    const serialized = JSON.stringify(clean);
    if (!safeSet(KEYS.settings, serialized)) return false;
    if (safeGet(KEYS.settingsBackup) === null) safeSet(KEYS.settingsBackup, serialized);
    status.settingsSource = "primary";
    status.lastSettingsSave = clean.savedAt;
    return true;
  }

  function resetProgress() {
    const fresh = createDefaultProgress();
    fresh.savedAt = Date.now();
    const serialized = JSON.stringify(fresh);
    safeRemove(KEYS.progress);
    safeRemove(KEYS.progressBackup);
    safeRemove(LEGACY_CAMPAIGN_KEY);
    safeSet(KEYS.progress, serialized);
    safeSet(KEYS.progressBackup, serialized);
    status.progressSource = "primary";
    status.recoveredProgress = false;
    status.lastProgressSave = fresh.savedAt;
    return { ...fresh, completed: {}, scores: {} };
  }

  function getStatus() {
    return {
      version: VERSION,
      keys: { ...KEYS },
      progressSource: status.progressSource,
      settingsSource: status.settingsSource,
      recoveredProgress: status.recoveredProgress,
      recoveredSettings: status.recoveredSettings,
      lastProgressSave: status.lastProgressSave,
      lastSettingsSave: status.lastSettingsSave,
      corruptArchives: [...status.corruptArchives],
      progress: sanitizeProgress(readEntry(KEYS.progress).value),
      settings: sanitizeSettings(readEntry(KEYS.settings).value)
    };
  }

  window.LighthouseSave = Object.freeze({
    VERSION,
    KEYS,
    LEGACY_CAMPAIGN_KEY,
    defaultProgress: createDefaultProgress,
    defaultSettings: createDefaultSettings,
    loadProgress,
    saveProgress,
    loadSettings,
    saveSettings,
    resetProgress,
    sanitizeProgress,
    sanitizeSettings,
    getStatus
  });
})();
