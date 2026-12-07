"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const GameState = Object.freeze({
  MENU: "menu",
  PLAYING: "playing",
  PAUSED: "paused",
  WIN: "win",
  LOSE: "lose"
});

const keys = new Set();

class Input {
  constructor() {
    window.addEventListener("keydown", (event) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyE"].includes(event.code)) {
        event.preventDefault();
      }
      keys.add(event.code);

      if (event.code === "KeyE" && typeof game !== "undefined") {
        game.ePressed = true;
      }

      if (event.code === "KeyP" || event.code === "Escape") {
        game.togglePause();
      }
      if (event.code === "Enter") {
        if (game.state === GameState.MENU || game.state === GameState.WIN || game.state === GameState.LOSE) {
          game.start();
        }
      }
      if (event.code === "KeyR") {
        game.start();
      }

      const weatherPreset = { Digit1: "mild", Digit2: "storm", Digit3: "severe" }[event.code];
      if (weatherPreset && typeof game !== "undefined") {
        game.setWeather(weatherPreset);
      }
    });

    window.addEventListener("keyup", (event) => keys.delete(event.code));
    window.addEventListener("blur", () => keys.clear());
  }
}

class LighthouseGame {
  constructor() {
    this.state = GameState.MENU;
    this.lastTime = 0;
    this.elapsed = 0;
    this.reset();
  }

  reset() {
    this.elapsed = 0;
    this.levelNumber = 1;
    this.levelDuration = 600;
    this.score = 0;
    this.soundEnabled = this.soundEnabled ?? true;

    this.player = {
      x: 150,
      y: 415,
      radius: 15,
      speed: 190,
      maxHealth: 100,
      health: 100,
      invulnerable: 0,
      hitCooldown: 0,
      damageFlash: 0,
      knockbackX: 0,
      knockbackY: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      moving: false,
      walkPhase: 0
    };
    this.lighthouse = { x: 815, y: 355, radius: 42 };
    this.components = {
      generator: {
        name: "Electrical Generator",
        x: 725,
        y: 420,
        radius: 48,
        progress: 0,
        repaired: false,
        active: false
      },
      mechanism: {
        name: "Rotating Light Mechanism",
        x: 815,
        y: 290,
        radius: 58,
        progress: 0,
        repaired: false,
        active: false
      },
      panel: {
        name: "Power & Control Panel",
        x: 900,
        y: 445,
        radius: 48,
        progress: 0,
        repaired: false,
        active: false
      }
    };
    this.activeComponent = null;
    this.tutorial = {
      active: false,
      step: 0,
      moved: false,
      collected: false,
      interacted: false,
      generatorRepaired: false,
      mechanismRepaired: false,
      panelRepaired: false,
      activated: false,
      dismissible: false
    };
    this.operational = false;
    this.beaconActive = false;
    this.beaconCharge = 0;
    this.beaconAngle = 0;
    this.beaconTarget = 0;
    this.beamAlignProgress = 0;
    this.powerState = "normal";
    this.powerStage = 0;
    this.powerResetProgress = 0;
    this.powerInterruptionActive = false;
    this.powerInterruptionTimer = 24;
    this.powerInterruptedOnce = false;
    this.stormSpike = { active: false, warning: false, timer: 12, duration: 0 };
    this.finalStorm = {
      active: false,
      targetAngle: 0,
      alignment: 0,
      chargeRequired: 100,
      victoryTimer: 0,
      surgeTimer: 16,
      surgeWarning: false,
      surgeActive: false,
      surgeDuration: 0
    };
    this.inventory = { metal: 0, electrical: 0, mechanical: 0, energy: 0 };
    this.materialRequirements = {
      generator: { metal: 2, electrical: 3, mechanical: 1, energy: 1 },
      mechanism: { metal: 2, electrical: 1, mechanical: 3, energy: 1 },
      panel: { metal: 2, electrical: 3, mechanical: 1, energy: 2 }
    };
    this.materials = [
      { id: "metal-1", type: "metal", x: 290, y: 390, radius: 12, collected: false, pulse: 0 },
      { id: "electrical-1", type: "electrical", x: 470, y: 330, radius: 12, collected: false, pulse: 1 },
      { id: "mechanical-1", type: "mechanical", x: 680, y: 420, radius: 12, collected: false, pulse: 2 },
      { id: "metal-2", type: "metal", x: 205, y: 355, radius: 12, collected: false, pulse: 2.8 },
      { id: "mechanical-2", type: "mechanical", x: 575, y: 300, radius: 12, collected: false, pulse: 3.5 },
      { id: "electrical-2", type: "electrical", x: 750, y: 330, radius: 12, collected: false, pulse: 4.2 },
      { id: "energy-1", type: "energy", x: 380, y: 450, radius: 12, collected: false, pulse: 5 },
      { id: "energy-2", type: "energy", x: 620, y: 250, radius: 12, collected: false, pulse: 5.7 },
      { id: "metal-3", type: "metal", x: 830, y: 390, radius: 12, collected: false, pulse: 6.2 },
      { id: "electrical-3", type: "electrical", x: 260, y: 275, radius: 12, collected: false, pulse: 6.8 }
    ];
    this.collectionEffects = [];
    this.inventorySaveKey = "lighthouseKeeper.activeLevel.inventory.v1";
    this.loadLevelSave();
    this.elapsed = 0;
    this.weatherPresets = {
      mild: { intensity: 0.35, rainSpeed: 220, wind: 12, lightningChance: 0.025, cloudSpeed: 7, flash: 0 },
      storm: { intensity: 0.75, rainSpeed: 360, wind: 34, lightningChance: 0.07, cloudSpeed: 18, flash: 0 },
      severe: { intensity: 1, rainSpeed: 520, wind: 58, lightningChance: 0.13, cloudSpeed: 28, flash: 0 }
    };
    this.weather = { ...this.weatherPresets.storm };
    this.nextLightning = 2.5;
    this.lightningFlash = 0;
    this.thunderPulse = 0;

    this.foglings = [
      { x: 360, y: 380, radius: 13, vx: 25, originX: 360, range: 65 },
      { x: 660, y: 300, radius: 14, vx: -20, originX: 660, range: 55 },
      { x: 780, y: 430, radius: 12, vx: 18, originX: 780, range: 45 }
    ];

    this.hazards = {
      debris: {
        active: true,
        pieces: [
          { x: 240, y: 300, vx: 95, vy: 18, radius: 9, originY: 300, rotation: 0 },
          { x: 510, y: 200, vx: 115, vy: 24, radius: 10, originY: 200, rotation: 1 },
          { x: 690, y: 360, vx: 82, vy: 15, radius: 8, originY: 360, rotation: 2 }
        ]
      },
      ocean: {
        active: true,
        phase: "warning",
        phaseTimer: 2.2,
        cycleTimer: 0,
        side: "left",
        edgeWidth: 58
      },
      wind: {
        active: true,
        zones: [
          { x: 330, y: 330, width: 150, height: 90, force: 95 },
          { x: 650, y: 390, width: 130, height: 80, force: 115 }
        ]
      },
      lightning: {
        active: true,
        phase: "warning",
        phaseTimer: 2,
        x: 520,
        y: 330,
        radius: 42,
        pulse: 0
      }
    };
  }

  start() {
    const selectedLevel = this.levelNumber || 1;
    try { sessionStorage.removeItem(this.inventorySaveKey || "lighthouseKeeper.activeLevel.inventory.v1"); } catch (_) {}
    this.reset();
    this.levelNumber = selectedLevel;
    const missionSettings = {
      1: { weather: "mild", duration: 600 },
      2: { weather: "storm", duration: 540 },
      3: { weather: "storm", duration: 480 },
      4: { weather: "severe", duration: 420 }
    };
    const settings = missionSettings[selectedLevel] || missionSettings[1];
    this.levelDuration = settings.duration;
    this.setWeather(settings.weather);
    this.saveLevelInventory();
    this.state = GameState.PLAYING;
    this.configureTutorialLevel();
    this.configureStormLevel();
    this.configureBrokenBeaconLevel();
    this.configureFinalStormLevel();
  }

  configureTutorialLevel() {
    if (this.levelNumber !== 1) {
      this.tutorial.active = false;
      return;
    }

    this.tutorial = {
      active: true,
      step: 0,
      moved: false,
      collected: false,
      interacted: false,
      generatorRepaired: false,
      mechanismRepaired: false,
      panelRepaired: false,
      activated: false,
      moveHold: 0
    };

    this.levelDuration = 900;
    this.setWeather("mild");
    this.weather.intensity = 0.18;
    this.weather.rainSpeed = 170;
    this.weather.wind = 6;
    this.weather.lightningChance = 0;
    this.hazards.debris.active = false;
    this.hazards.ocean.active = false;
    this.hazards.wind.active = false;
    this.hazards.lightning.active = false;

    const extraMaterials = [
      ["metal", 350, 390], ["metal", 430, 380], ["metal", 535, 410],
      ["electrical", 330, 330], ["electrical", 520, 300], ["electrical", 620, 340], ["electrical", 785, 300],
      ["mechanical", 405, 445], ["mechanical", 605, 390], ["mechanical", 710, 350],
      ["energy", 470, 420], ["energy", 570, 430], ["energy", 680, 300]
    ];
    for (const [type, x, y] of extraMaterials) {
      this.materials.push({ id: `tutorial-${type}-${x}-${y}`, type, x, y, radius: 12, collected: false, pulse: Math.random() * 6 });
    }
  }

  configureStormLevel() {
    if (this.levelNumber !== 2) return;

    this.levelDuration = 540;
    this.setWeather("storm");
    this.weather.intensity = 0.82;
    this.weather.rainSpeed = 410;
    this.weather.wind = 42;
    this.weather.cloudSpeed = 22;
    this.weather.lightningChance = 0.09;

    this.hazards.debris.active = true;
    this.hazards.ocean.active = true;
    this.hazards.wind.active = true;
    this.hazards.lightning.active = true;

    this.hazards.debris.pieces.forEach((piece, index) => {
      piece.vx = (piece.vx < 0 ? -1 : 1) * (150 + index * 24);
      piece.vy = 22 + index * 8;
    });

    this.hazards.ocean.phase = "warning";
    this.hazards.ocean.phaseTimer = this.levelNumber === 2 ? 0.75 : 1.0;
    this.hazards.ocean.edgeWidth = 64;

    this.hazards.wind.zones = [
      { x: 300, y: 330, width: 170, height: 92, force: 155 },
      { x: 650, y: 390, width: 150, height: 86, force: 175 },
      { x: 790, y: 300, width: 125, height: 76, force: 145 }
    ];

    this.hazards.lightning.phase = "warning";
    this.hazards.lightning.phaseTimer = 1.8;
    this.hazards.lightning.radius = 38;

    const objective = document.getElementById("hudObjective");
    if (objective) objective.textContent = "COLLECT RESOURCES — REPAIR ALL LIGHTHOUSE SYSTEMS";

    const stormMaterials = [
      ["metal", 250, 390], ["metal", 410, 360], ["metal", 555, 410], ["metal", 825, 390],
      ["electrical", 350, 320], ["electrical", 530, 280], ["electrical", 690, 340],
      ["mechanical", 300, 450], ["mechanical", 580, 380], ["mechanical", 720, 300],
      ["energy", 455, 430], ["energy", 610, 260], ["energy", 760, 430]
    ];

    for (const [type, x, y] of stormMaterials) {
      this.materials.push({ id: `storm-${type}-${x}-${y}`, type, x, y, radius: 12, collected: false, pulse: Math.random() * 6 });
    }
  }

  configureBrokenBeaconLevel() {
    if (this.levelNumber !== 3) return;

    this.levelDuration = 480;
    this.setWeather("storm");
    this.weather.intensity = 1;
    this.weather.rainSpeed = 520;
    this.weather.wind = 68;
    this.weather.cloudSpeed = 30;
    this.weather.lightningChance = 0;

    this.powerState = "normal";
    this.powerStage = 0;
    this.powerResetProgress = 0;
    this.powerInterruptionActive = false;
    this.powerInterruptionTimer = 24;
    this.powerInterruptedOnce = false;
    this.stormSpike = { active: false, warning: false, timer: 18, duration: 0 };

    for (const component of Object.values(this.components)) {
      component.progress = 0;
      component.repaired = false;
      component.active = false;
    }

    this.hazards.debris.active = true;
    this.hazards.debris.pieces = [
      { x: 210, y: 330, vx: 175, vy: 24, radius: 10, originY: 330, rotation: 0 },
      { x: 460, y: 275, vx: -155, vy: 28, radius: 12, originY: 275, rotation: 1 },
      { x: 650, y: 420, vx: 190, vy: 20, radius: 11, originY: 420, rotation: 2 },
      { x: 790, y: 310, vx: -145, vy: 30, radius: 9, originY: 310, rotation: 3 },
      { x: 340, y: 230, vx: 165, vy: 18, radius: 10, originY: 230, rotation: 4 }
    ];

    this.hazards.ocean.active = true;
    this.hazards.ocean.phase = "warning";
    this.hazards.ocean.phaseTimer = 2;
    this.hazards.ocean.warningDuration = 2.2;
    this.hazards.ocean.dangerDuration = 1.35;
    this.hazards.ocean.edgeWidth = 88;

    this.hazards.wind.active = true;
    this.hazards.wind.zones = [
      { x: 270, y: 350, width: 190, height: 105, force: 210 },
      { x: 520, y: 300, width: 170, height: 100, force: 195 },
      { x: 650, y: 420, width: 190, height: 105, force: 225 },
      { x: 820, y: 350, width: 150, height: 90, force: 205 }
    ];

    this.hazards.lightning.active = true;
    this.hazards.lightning.phase = "warning";
    this.hazards.lightning.phaseTimer = 2.4;
    this.hazards.lightning.x = 420;
    this.hazards.lightning.y = 350;
    this.hazards.lightning.radius = 48;
    this.hazards.lightning.points = [
      [420, 350], [720, 330], [300, 430], [610, 260], [850, 420], [540, 390]
    ];
    this.hazards.lightning.pointIndex = 0;

    this.materials = this.materials.filter(item => item.collected).map(item => item);
    const level3Materials = [
      ["metal", 250, 390], ["metal", 410, 360], ["metal", 555, 410], ["metal", 825, 390],
      ["electrical", 350, 320], ["electrical", 530, 280], ["electrical", 690, 340], ["electrical", 860, 330],
      ["mechanical", 300, 450], ["mechanical", 580, 380], ["mechanical", 720, 300], ["mechanical", 780, 440],
      ["energy", 455, 430], ["energy", 610, 260], ["energy", 760, 430], ["energy", 210, 300]
    ];
    for (let index = 0; index < level3Materials.length; index++) {
      const [type, x, y] = level3Materials[index];
      this.materials.push({ id: `broken-${type}-${index}`, type, x, y, radius: 12, collected: false, pulse: index * 0.37 });
    }

    const objective = document.getElementById("hudObjective");
    if (objective) objective.textContent = "RESTORE GENERATOR — RESTORE PANEL — REPAIR MECHANISM";
  }

  configureFinalStormLevel() {
    if (this.levelNumber !== 4) return;

    this.levelDuration = 420;
    this.setWeather("severe");
    this.weather.intensity = 1;
    this.weather.rainSpeed = 610;
    this.weather.wind = 82;
    this.weather.cloudSpeed = 34;
    this.weather.lightningChance = 0.18;

    for (const component of Object.values(this.components)) {
      component.progress = 0;
      component.repaired = false;
      component.active = false;
    }

    this.finalStorm = {
      active: true,
      targetAngle: 0,
      alignment: 0,
      chargeRequired: 100,
      victoryTimer: 0,
      surgeTimer: 14,
      surgeWarning: false,
      surgeActive: false,
      surgeDuration: 0
    };
    this.powerState = "offline";
    this.powerInterruptedOnce = false;
    this.powerInterruptionTimer = 28;

    this.hazards.debris.active = true;
    this.hazards.debris.pieces = [
      { x: 180, y: 340, vx: 210, vy: 28, radius: 11, originY: 340, rotation: 0 },
      { x: 390, y: 260, vx: -195, vy: 32, radius: 12, originY: 260, rotation: 1 },
      { x: 575, y: 420, vx: 230, vy: 22, radius: 11, originY: 420, rotation: 2 },
      { x: 700, y: 300, vx: -210, vy: 34, radius: 13, originY: 300, rotation: 3 },
      { x: 850, y: 400, vx: 185, vy: 26, radius: 10, originY: 400, rotation: 4 },
      { x: 300, y: 220, vx: 200, vy: 20, radius: 9, originY: 220, rotation: 5 }
    ];

    this.hazards.ocean.active = true;
    this.hazards.ocean.phase = "warning";
    this.hazards.ocean.phaseTimer = 1.6;
    this.hazards.ocean.warningDuration = 1.8;
    this.hazards.ocean.dangerDuration = 1.05;
    this.hazards.ocean.edgeWidth = 96;

    this.hazards.wind.active = true;
    this.hazards.wind.zones = [
      { x: 260, y: 350, width: 200, height: 110, force: 240 },
      { x: 520, y: 310, width: 180, height: 110, force: 225 },
      { x: 670, y: 420, width: 210, height: 115, force: 250 },
      { x: 820, y: 330, width: 170, height: 100, force: 235 }
    ];

    this.hazards.lightning.active = true;
    this.hazards.lightning.phase = "warning";
    this.hazards.lightning.phaseTimer = 1.7;
    this.hazards.lightning.radius = 54;
    this.hazards.lightning.points = [[280, 410], [440, 280], [610, 390], [760, 280], [850, 420], [520, 350], [340, 300]];
    this.hazards.lightning.pointIndex = 0;
    [this.hazards.lightning.x, this.hazards.lightning.y] = this.hazards.lightning.points[0];

    this.inventory = { metal: 0, electrical: 0, mechanical: 0, energy: 0 };
    this.materialRequirements = {
      generator: { metal: 2, electrical: 3, mechanical: 1, energy: 1 },
      mechanism: { metal: 2, electrical: 1, mechanical: 3, energy: 1 },
      panel: { metal: 2, electrical: 3, mechanical: 1, energy: 2 }
    };

    // 21 recoverable parts: enough for exact costs, but not an overwhelming pool.
    const finalMaterials = [
      ["metal", 230, 390], ["metal", 390, 355], ["metal", 560, 410], ["metal", 820, 390], ["metal", 710, 260],
      ["electrical", 300, 300], ["electrical", 455, 280], ["electrical", 620, 330], ["electrical", 860, 330], ["electrical", 690, 430], ["electrical", 210, 300], ["electrical", 530, 220],
      ["mechanical", 180, 430], ["mechanical", 350, 430], ["mechanical", 540, 380], ["mechanical", 740, 300], ["mechanical", 810, 440],
      ["energy", 430, 440], ["energy", 590, 260], ["energy", 760, 430], ["energy", 290, 250]
    ];
    this.materials = finalMaterials.map(([type, x, y], index) => ({
      id: `final-${type}-${index}`, type, x, y, radius: 12, collected: false, pulse: index * 0.31
    }));

    const objective = document.getElementById("hudObjective");
    if (objective) objective.textContent = "STAGE 1 — RESTORE THE GENERATOR";
  }

  saveLevelInventory() {
    try {
      sessionStorage.setItem(this.inventorySaveKey, JSON.stringify({
        inventory: this.inventory,
        collected: this.materials.filter(item => item.collected).map(item => item.id)
      }));
    } catch (_) {}
  }

  loadLevelSave() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(this.inventorySaveKey));
      if (!saved) return;
      for (const key of Object.keys(this.inventory)) {
        if (Number.isFinite(saved.inventory?.[key])) this.inventory[key] = saved.inventory[key];
      }
      const collected = new Set(saved.collected || []);
      for (const item of this.materials) item.collected = collected.has(item.id);
    } catch (_) {}
  }

  playCollectionTone(type) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!this.audioContext) this.audioContext = new AudioContextClass();
      const context = this.audioContext;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const frequencies = { metal: 620, electrical: 880, mechanical: 480, energy: 1040 };
      oscillator.type = type === "mechanical" ? "square" : "sine";
      const frequency = frequencies[type] || 700;
      oscillator.frequency.setValueAtTime(frequency, context.currentTime);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.25, context.currentTime + 0.12);
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.09, context.currentTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.16);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.18);
    } catch (_) {}
  }

  collectResource(item) {
    if (item.collected) return false;
    item.collected = true;
    this.inventory[item.type] = (this.inventory[item.type] || 0) + 1;
    this.collectionEffects.push({ x: item.x, y: item.y, type: item.type, timer: 0.75 });
    this.playCollectionTone(item.type);
    this.saveLevelInventory();
    return true;
  }

  hasResources(cost) {
    return Object.entries(cost).every(([type, amount]) => (this.inventory[type] || 0) >= amount);
  }

  consumeResources(cost) {
    if (!this.hasResources(cost)) return false;
    for (const [type, amount] of Object.entries(cost)) this.inventory[type] -= amount;
    this.saveLevelInventory();
    return true;
  }

  togglePause() {
    if (this.state === GameState.PLAYING) this.state = GameState.PAUSED;
    else if (this.state === GameState.PAUSED) this.state = GameState.PLAYING;
  }

  isOnIsland(x, y, radius = 15) {
    const islandX = (x - 520) / 440;
    const islandY = (y - 405) / 125;
    return islandX * islandX + islandY * islandY <= 1;
  }

  collidesWithEnvironment(x, y, radius) {
    const rocks = [[95, 365, 22], [205, 330, 16], [275, 455, 19], [635, 455, 24], [885, 390, 18], [745, 295, 14]];

    for (const [rx, ry, rr] of rocks) {
      if (Math.hypot(x - rx, y - ry) < radius + rr * 0.72) return true;
    }

    if (Math.hypot(x - this.lighthouse.x, y - this.lighthouse.y) < radius + 48) return true;
    return false;
  }

  movePlayer(player, dx, dy) {
    const nextX = player.x + dx;
    if (
      this.isOnIsland(nextX, player.y, player.radius) &&
      !this.collidesWithEnvironment(nextX, player.y, player.radius)
    ) {
      player.x = nextX;
    } else {
      player.vx = 0;
    }

    const nextY = player.y + dy;
    if (
      this.isOnIsland(player.x, nextY, player.radius) &&
      !this.collidesWithEnvironment(player.x, nextY, player.radius)
    ) {
      player.y = nextY;
    } else {
      player.vy = 0;
    }

    player.x = Math.max(player.radius + 18, Math.min(WIDTH - player.radius - 18, player.x));
    player.y = Math.max(player.radius + 18, Math.min(HEIGHT - player.radius - 18, player.y));
  }

  takeDamage(amount, sourceX, sourceY, knockback = 210) {
    const p = this.player;
    if (p.invulnerable > 0 || this.state !== GameState.PLAYING) return false;

    p.health = Math.max(0, p.health - amount);
    p.invulnerable = 1.35;
    p.hitCooldown = 1.35;
    p.damageFlash = 0.38;

    const dx = p.x - sourceX;
    const dy = p.y - sourceY;
    const distance = Math.hypot(dx, dy) || 1;
    p.knockbackX = dx / distance * knockback;
    p.knockbackY = dy / distance * knockback;

    p.vx = p.knockbackX;
    p.vy = p.knockbackY;

    if (p.health <= 0) {
      p.health = 0;
      this.state = GameState.LOSE;
    }
    return true;

  }

  updatePlayerProtection(dt) {
    const p = this.player;
    p.invulnerable = Math.max(0, p.invulnerable - dt);
    p.hitCooldown = Math.max(0, p.hitCooldown - dt);
    p.damageFlash = Math.max(0, p.damageFlash - dt);

    if (p.knockbackX !== 0 || p.knockbackY !== 0) {
      const response = 1 - Math.exp(-8 * dt);
      p.knockbackX += (0 - p.knockbackX) * response;
      p.knockbackY += (0 - p.knockbackY) * response;
      this.movePlayer(p, p.knockbackX * dt, p.knockbackY * dt);
      if (Math.abs(p.knockbackX) < 1) p.knockbackX = 0;
      if (Math.abs(p.knockbackY) < 1) p.knockbackY = 0;
    }
  }

  update(dt) {
    if (this.state !== GameState.PLAYING) return;

    this.elapsed += dt;
    this.updateWeather(dt);
    const p = this.player;

    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;

      const response = 1 - Math.exp(-12 * dt);
      p.vx += (dx * p.speed - p.vx) * response;
      p.vy += (dy * p.speed - p.vy) * response;
      p.moving = true;

      if (this.tutorial.active) {
        this.tutorial.moveHold = Math.min(5, this.tutorial.moveHold + dt);
        if (this.tutorial.step === 0) this.tutorial.moved = true;
      }

      if (Math.abs(dx) > 0.1) p.facing = dx > 0 ? 1 : -1;
      if (Math.abs(dx) > 0.1) this.beaconAngle = dx > 0 ? 0 : Math.PI;
      else this.beaconAngle = dy > 0 ? Math.PI / 2 : -Math.PI / 2;

      p.walkPhase += dt * 10;
    } else {
      const response = 1 - Math.exp(-10 * dt);
      p.vx += (0 - p.vx) * response;
      p.vy += (0 - p.vy) * response;
      p.moving = Math.hypot(p.vx, p.vy) > 4;
      p.walkPhase += dt * 2;
    }

    this.movePlayer(p, p.vx * dt, p.vy * dt);

    p.x = Math.max(25, Math.min(WIDTH - 25, p.x));
    p.y = Math.max(25, Math.min(HEIGHT - 25, p.y));

    this.updateComponents(dt);
    this.updateBrokenBeaconSystems(dt);

    if (this.levelNumber === 4) this.updateFinalStormSystems(dt);

    const level3PowerReady = this.levelNumber !== 3 || this.powerInterruptedOnce;
    const finalPowerReady = this.levelNumber !== 4 || this.finalStorm.powerReady;

    this.beaconActive =
      keys.has("Space") &&
      this.beaconCharge >= 12 &&
      this.components.generator.repaired &&
      this.components.mechanism.repaired &&
      this.components.panel.repaired &&
      level3PowerReady &&
      finalPowerReady;

    for (const material of this.materials) {
      material.pulse += dt * 2;
      if (!material.collected && Math.hypot(p.x - material.x, p.y - material.y) < p.radius + material.radius) {
        this.collectResource(material);
        if this.tutorial.active) this.tutorial.collected = true;
        p.health = Math.min(p.maxHealth, p.health + 2);
      }
    }

    for (const effect of this.collectionEffects) effect.timer -= dt;
    this.collectionEffects = this.collectionEffects.filter(effect => effect.timer > 0);

    for (const fog of this.foglings) {
      if (fog.originX !== undefined) {
        fog.x += fog.vx * dt;
        if (Math.abs(fog.x - fog.originX) > fog.range) {
          fog.vx *= -1;
          fog.x += fog.vx * dt;
        }
      }
      if (fog.originY !== undefined) {
        fog.y += fog.vy * dt;
        if (Math.abs(fog.y - fog.originY) > fog.range) {
          fog.vy *= -1;
          fog.y += fog.vy * dt;
        }
      }

      let distance = Math.hypot(p.x - fog.x, p.y - fog.y);
      let beaconHits = false;

      if (this.beaconActive) {
        const toFogX = fog.x - p.x;
        const toFogY = fog.y - p.y;
        const fogDistance = Math.hypot(toFogX, toFogY);
        const beamAngle = Math.atan2(toFogY, toFogX);
        let angleDiff = Math.atan2(Math.sin(beamAngle - this.beaconAngle), Math.cos(beamAngle - this.beaconAngle));
        beaconHits = fogDistance < 260 && Math.abs(angleDiff) < 0.38;
      }

      if (beaconHits) {
        fog.x += (fog.x - p.x) * 0.018;
        fog.y += (fog.y - p.y) * 0.018;
      } else if (distance < p.radius + fog.radius) {
        this.takeDamage(10, fog.x, fog.y, 180);
      }
    }

    if (p.health <= 0) {
      p.health = 0;
      this.state = GameState.LOSE;
    }

    const lighthouseRepaired =
      this.components.generator.repaired &&
      this.components.mechanism.repaired &&
      this.components.panel.repaired;

    if (lighthouseRepaired && this.beaconActive) {
      if (this.levelNumber === 4) {
        // Level 4 victory is controlled by updateFinalStormSystems alignment.
      } else {
        this.beamAlignProgress = Math.min(100, this.beamAlignProgress + dt * 18);

        if (this.beamAlignProgress >= 100) {
          this.operational = true;
          this.score += Math.round(1500 + this.player.health * 5 + (this.levelDuration - this.elapsed) * 2);
          this.tutorial.activated = true;
          this.state = GameState.WIN;
        }
      }
    } else if (this.beamAlignProgress > 0 && !lighthouseRepaired) {
      this.beamAlignProgress = Math.max(0, this.beamAlignProgress - dt * 8);
    }

    this.updateTutorial(dt);
  }

  updateTutorial(dt) {
    if (!this.tutorial.active) return;

    const tutorial = this.tutorial;
    const inventoryCount = Object.values(this.inventory).reduce((sum, value) => sum + value, 0);

    if (tutorial.step === 0 && tutorial.moveHold >= 1.2) tutorial.step = 1;
    if (tutorial.step === 1 && (tutorial.collected || inventoryCount >= 4)) {
      tutorial.step = 2;
    }
    if (tutorial.step === 2 && this.activeComponent === "generator" && tutorial.interacted) tutorial.step = 3;
    if (tutorial.step === 3 && this.components.generator.repaired) tutorial.step = 4;
    if (tutorial.step === 4 && this.components.mechanism.repaired) tutorial.step = 5;
    if (tutorial.step === 5 && this.components.panel.repaired) tutorial.step = 6;
    if (tutorial.step === 6 && this.operational) tutorial.step = 7;

    const objective = document.getElementById("hudObjective");
    if (objective) {
      const objectives = [
        "USE WASD OR ARROW KEYS TO EXPLORE",
        "COLLECT REPAIR RESOURCES",
        "APPROACH THE GENERATOR AND HOLD E",
        "REPAIR THE ELECTRICAL GENERATOR",
        "REPAIR THE ROTATING LIGHT MECHANISM",
        "REPAIR THE CONTROL PANEL",
        "HOLD SPACE TO ACTIVATE THE LIGHTHOUSE",
        "LIGHTHOUSE RESTORED"
      ];
      objective.textContent = objectives[tutorial.step] || "LIGHTHOUSE RESTORED";
    }
  }

  drawTutorialOverlay() {
    if (!this.tutorial.active) return;

    const steps = [
      ["01", "MOVE", "Use WASD or the Arrow Keys"],
      ["02", "COLLECT", "Walk over glowing resources"],
      ["03", "INTERACT", "Stand near the Generator and hold E"],
      ["04", "REPAIR", "Hold E until the Generator reaches 100%"],
      ["05", "MECHANISM", "Repair the rotating light mechanism"],
      ["06", "CONTROL PANEL", "Restore the final control panel"],
      ["07", "ACTIVATE", "Hold SPACE to align and restore the beacon"]
    ];
    const index = Math.min(this.tutorial.step, steps.length - 1);
    if (this.tutorial.step >= 7) return;

    ctx.save();
    ctx.fillStyle = "rgba(5, 16, 27, 0.94)";
    ctx.strokeStyle = "rgba(255, 220, 150, 0.48)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 94, 300, 74, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f2c76f";
    ctx.font = "800 11px Trebuchet MS";
    ctx.fillText(`TUTORIAL ${steps[index][0]} / 07`, 34, 116);
    ctx.fillStyle = "#edf5f2";
    ctx.font = "800 16px Trebuchet MS";
    ctx.fillText(steps[index][1], 34, 138);
    ctx.fillStyle = "#b6c7c4";
    ctx.font = "600 10px Trebuchet MS";
    ctx.fillText(steps[index][2], 34, 154);
    ctx.restore();
  }

  drawTutorialMarkers() {
    if (!this.tutorial.active) return;

    let target = null;
    if (this.tutorial.step === 1) {
      const resource = this.materials.find(item => !item.collected);
      if (resource) target = { x: resource.x, y: resource.y, radius: 28 };
    } else if (this.tutorial.step === 2 || this.tutorial.step === 3) {
      target = { x: this.components.generator.x, y: this.components.generator.y, radius: 62 };
    } else if (this.tutorial.step === 4) {
      target = { x: this.components.mechanism.x, y: this.components.mechanism.y, radius: 62 };
    } else if (this.tutorial.step === 5) {
      target = { x: this.components.panel.x, y: this.components.panel.y, radius: 62 };
    } else if (this.tutorial.step === 6) {
      target = { x: this.lighthouse.x, y: this.lighthouse.y - 20, radius: 70 };
    }

    if (!target) return;

    ctx.save();
    const pulse = 0.72 + Math.sin(this.elapsed * 5) * 0.18;
    ctx.strokeStyle = `rgba(255, 222, 150, ${pulse})`;
    ctx.fillStyle = `rgba(255, 222, 150, ${0.08 * pulse})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.arc(target.x, target.y, target.radius + Math.sin(this.elapsed * 4) * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#f7d99a";
    ctx.beginPath();
    ctx.moveTo(target.x, target.y - target.radius - 18);
    ctx.lineTo(target.x - 8, target.y - target.radius - 32);
    ctx.lineTo(target.x + 8, target.y - target.radius - 32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  updateComponents(dt) {
    this.activeComponent = null;

    for (const [key, component] of Object.entries(this.components)) {
      const distance = Math.hypot(
        this.player.x - component.x,
        this.player.y - component.y
      );

      if (distance <= component.radius) {
        this.activeComponent = key;
        const isInteracting = keys.has("KeyE");

        if (!component.repaired && isInteracting) {
          if (this.tutorial.active) this.tutorial.interacted = true;
          const prerequisites =
            this.levelNumber === 3 || this.levelNumber === 4
            ? ((key === "generator") ||
              (key === "panel" && this.components.generator.repaired) ||
              (key === "mechanism" && this.components.generator.repaired && this.components.panel.repaired))
            : ((key === "generator") ||
              (key === "mechanism" && this.components.generator.repaired) ||
              (key === "panel" && this.components.generator.repaired && this.components.mechanism.repaired));

          const materialReady =
            this.inventory.metal >= this.materialRequirements[key].metal &&
            this.inventory.electrical >= this.materialRequirements[key].electrical &&
            this.inventory.mechanical >= this.materialRequirements[key].mechanical &&
            this.inventory.energy >= this.materialRequirements[key].energy;

          if (prerequisites && materialReady) {
            component.progress = Math.min(100, component.progress + dt * 28);
            if (component.progress >= 100) {
              if (this.consumeResources(this.materialRequirements[key])) {
                component.repaired = true;
                component.active = true;
                this.score += key === "generator" ? 500 : key === "mechanism" ? 750 : 1000;
              } else {
                component.progress = 96;
              }
            }
          }
        }
      }
    }

    this.ePressed = false;
  }

  setWeather(name) {
    if (!this.weatherPresets[name]) return;
    this.weather = { ...this.weatherPresets[name] };
  }

  updateWeather(dt) {
    this.nextLightning -= dt;
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    this.thunderPulse = Math.max(0, this.thunderPulse - dt * 1.4);

    if (this.nextLightning <= 0) {
      if (Math.random() < this.weather.lightningChance) {
        this.lightningFlash = 0.8 + this.weather.intensity * 0.2;
        this.thunderPulse = 0.5 + this.weather.intensity * 0.5;
      }
      this.nextLightning = 1.8 + Math.random() * (5.5 - this.weather.intensity * 2.5);
    }

    this.updateHazards(dt);
  }

  updateHazards(dt) {
    const hazard = this.hazards;

    if (hazard.debris.active) {
      for (const piece of hazard.debris.pieces) {
        piece.x += piece.vx * dt;
        piece.y += piece.vy * dt + Math.sin(this.elapsed * 2.2 + piece.rotation) * 12 * dt;

        if (piece.x < -60 || piece.x > WIDTH + 60) {
          piece.x = piece.vx > 0 ? -40 : WIDTH + 40;
          piece.y = 280 + (piece.rotation * 31) % 170;
        }

        if (Math.hypot(this.player.x - piece.x, this.player.y - piece.y) < this.player.radius + piece.radius) {
          this.takeDamage(12, piece.x, piece.y, 230);
        }
      }
    }

    if (hazard.ocean.active) {
      hazard.ocean.phaseTimer -= dt;
      if (hazard.ocean.phaseTimer <= 0) {
        if (hazard.ocean.phase === "warning") {
          hazard.ocean.phase = "danger";
          hazard.ocean.phaseTimer = this.levelNumber === 3
            ? (hazard.ocean.dangerDuration || 1.35)
            : (this.levelNumber === 2 ? 0.75 : 1.0);
        } else {
          hazard.ocean.phase = "warning";
          hazard.ocean.phaseTimer = this.levelNumber === 3
            ? (hazard.ocean.warningDuration || 2.2)
            : (this.levelNumber === 2 ? 2.2 : 3.0);
          hazard.ocean.side = hazard.ocean.side === "left" ? "right" : "left";
        }
      }

      if (hazard.ocean.phase === "danger") {
        const onLeftEdge = this.player.x < hazard.ocean.edgeWidth;
        const onRightEdge = this.player.x > WIDTH - hazard.ocean.edgeWidth;
        if ((hazard.ocean.side === "left" && onLeftEdge) ||
            (hazard.ocean.side === "right" && onRightEdge)) {
          this.takeDamage(18, this.player.x, this.player.y < 405 ? 320 : 500, 170);
        }
      }

      // The outer edge is intentionally a narrow, telegraphed strike zone.
      // Avoiding the marked edge removes all wave damage.
    }

    if (hazard.wind.active) {
      for (const zone of hazard.wind.zones) {
        if (Math.abs(this.player.x - zone.x) < zone.width / 2 &&
            Math.abs(this.player.y - zone.y) < zone.height / 2) {
          const side = this.player.x < zone.x ? -1 : 1;
          const vertical = this.player.y < zone.y ? -1 : 1;
          this.player.vx += side * zone.force * dt;
          this.player.vy += vertical * zone.force * dt;
        }
      }
    }

    if (hazard.lightning.active) {
      hazard.lightning.phaseTimer -= dt;
      if (hazard.lightning.phaseTimer <= 0) {
        if (hazard.lightning.phase === "warning") {
          hazard.lightning.phase = "danger";
          hazard.lightning.phaseTimer = 0.55;
          hazard.lightning.pulse = 1;
        } else {
          hazard.lightning.phase = "warning";
          hazard.lightning.phaseTimer = 2.4;
          if (this.levelNumber === 3 && Array.isArray(hazard.lightning.points)) {
            hazard.lightning.pointIndex = (hazard.lightning.pointIndex + 1) % hazard.lightning.points.length;
            [hazard.lightning.x, hazard.lightning.y] = hazard.lightning.points[hazard.lightning.pointIndex];
          } else {
            let nextX = 220 + Math.random() * 520;
            let nextY = 290 + Math.random() * 150;
            if (Math.hypot(nextX - this.player.x, nextY - this.player.y) < 115) {
              nextX = nextX > this.player.x ? nextX + 130 : nextX - 130;
              nextY = nextY > this.player.y ? nextY + 90 : nextY - 90;
            }
            nextX = Math.max(170, Math.min(WIDTH - 170, nextX));
            nextY = Math.max(260, Math.min(470, nextY));
            hazard.lightning.x = nextX;
            hazard.lightning.y = nextY;
          }
        }
      }

      if (hazard.lightning.phase === "danger" &&
          Math.hypot(this.player.x - hazard.lightning.x, this.player.y - hazard.lightning.y) < hazard.lightning.radius) {
        this.takeDamage(20, hazard.lightning.x, hazard.lightning.y, 260);
      }
      hazard.lightning.pulse = Math.max(0, hazard.lightning.pulse - dt);
    }
  }

  triggerWave(x, y) {
    const wave = ctx.createLinearGradient(x, y, x, y + 60);
    wave.addColorStop(0, "rgba(255, 255, 255, 0.1)");
    wave.addColorStop(0.5, "rgba(255, 255, 255, 0.3)");
    wave.addColorStop(1, "rgba(255, 255, 255, 0.1)");
    ctx.fillStyle = wave;
    ctx.fillRect(x - 50, y, 100, 60);
  }

  triggerLightningStrike(x, y, radius) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  render() {
    this.drawWorld();

    if (this.state === GameState.MENU) this.drawPanel("LIGHTHOUSE KEEPER", "Explore the island, gather repair materials, and restore the lighthouse.", "PRESS ENTER TO BEGIN");
    if (this.state === GameState.PAUSED) this.drawPanel("PAUSED", "The sea waits in silence.", "PRESS P OR ESC TO RESUME");
    if (this.state === GameState.WIN) {
      const remaining = Math.max(0, Math.ceil(this.levelDuration - this.elapsed));
      const stars = this.player.health >= 75 && this.elapsed <= this.levelDuration * 0.7 ? 3 : this.player.health >= 40 ? 2 : 1;
      const levelName = this.levelNumber === 3
        ? "The Broken Beacon"
        : this.levelNumber === 2
          ? "Storm Approaches"
          : this.levelNumber === 1
            ? "First Light"
            : "The Final Storm";
      this.drawPanel(
        "THE LIGHT IS RESTORED",
        `${levelName} complete  •  ${stars === 3 ? "★★★" : stars === 2 ? "★★☆" : "★☆☆"}  •  ${remaining}s remaining`,
        "PRESS ENTER TO PLAY AGAIN"
      );
    }
    if (this.state === GameState.LOSE) this.drawPanel("LOST TO THE FOG", "The lighthouse went dark.", "PRESS ENTER TO TRY AGAIN");

    this.drawTutorialMarkers();
    this.drawBrokenBeaconWarnings();
  }

  drawPanel(title, subtitle, prompt) {
    const panelWidth = 520;
    const panelHeight = 150;
    const x = (WIDTH - panelWidth) / 2;
    const y = (HEIGHT - panelHeight) / 2;

    ctx.save();
    ctx.fillStyle = "rgba(4, 13, 24, 0.88)";
    ctx.strokeStyle = "rgba(205, 226, 223, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, panelWidth, panelHeight, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#edf5f2";
    ctx.font = "800 26px Trebuchet MS";
    ctx.textAlign = "center";
    ctx.fillText(title, WIDTH / 2, y + 48);

    ctx.fillStyle = "#aec1bf";
    ctx.font = "600 12px Trebuchet MS";
    ctx.fillText(subtitle, WIDTH / 2, y + 78);

    ctx.fillStyle = "#f2c76f";
    ctx.font = "800 11px Trebuchet MS";
    ctx.fillText(prompt, WIDTH / 2, y + 116);
    ctx.restore();
  }

  drawWorld() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#09182c");
    sky.addColorStop(0.52, "#1b4058");
    sky.addColorStop(0.82, "#4a6671");
    sky.addColorStop(1, "#071722");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    this.drawStormGlow();
    this.drawClouds();
    this.drawMoon();
    this.drawDistantIslands();
    this.drawOcean();

    ctx.fillStyle = "#153c38";
    ctx.beginPath();
    ctx.moveTo(0, 350);
    ctx.bezierCurveTo(125, 290, 265, 350, 410, 313);
    ctx.bezierCurveTo(590, 270, 770, 333, 960, 286);
    ctx.lineTo(960, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#47705a";
    ctx.beginPath();
    ctx.ellipse(520, 390, 470, 145, -0.02, 0, Math.PI * 2);
    ctx.fill();

    const moss = ctx.createLinearGradient(50, 260, 920, 500);
    moss.addColorStop(0, "#365a48");
    moss.addColorStop(0.5, "#668168");
    moss.addColorStop(1, "#37584a");
    ctx.fillStyle = moss;
    ctx.beginPath();
    ctx.ellipse(520, 405, 430, 115, -0.02, 0, Math.PI * 2);
    ctx.fill();

    this.drawShore();
    this.drawEnvironmentalDetails();
    this.drawLighthouse();
    this.drawComponentStations();

    if (this.beaconActive) {
      ctx.save();
      ctx.translate(this.player.x, this.player.y);
      ctx.rotate(this.beaconAngle);
      const beam = ctx.createLinearGradient(0, 0, 260, 0);
      beam.addColorStop(0, "rgba(255, 235, 168, 0.58)");
      beam.addColorStop(1, "rgba(255, 235, 168, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(260, -42);
      ctx.lineTo(260, 42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const material of this.materials) {
      if (!material.collected) this.drawMaterial(material);
    }
    this.drawCollectionEffects();

    for (const fog of this.foglings) this.drawFogling(fog);
    this.drawKeeper();
    this.drawRain();
    this.drawHazards();

    if (this.operational) {
      ctx.save();
      ctx.translate(this.lighthouse.x, this.lighthouse.y - 52);
      ctx.rotate(this.beaconAngle + Math.sin(this.elapsed * 0.8) * 0.12);

      const lighthouseBeam = ctx.createLinearGradient(0, 0, 420, 0);
      lighthouseBeam.addColorStop(0, "rgba(255, 238, 170, 0.82)");
      lighthouseBeam.addColorStop(0.7, "rgba(255, 238, 170, 0.28)");
      lighthouseBeam.addColorStop(1, "rgba(255, 238, 170, 0)");
      ctx.fillStyle = lighthouseBeam;
      ctx.shadowColor = "#fff2ad";
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(420, -70);
      ctx.lineTo(420, 70);
      ctx.closePath();
      ctx.fill();

      if (this.levelNumber === 2) {
        ctx.strokeStyle = "rgba(166, 225, 232, 0.75)";
        ctx.lineWidth = 4;
        for (let ring = 0; ring < 3; ring++) {
          ctx.beginPath();
          ctx.arc(0, 0, 58 + ring * 18 + Math.sin(this.elapsed * 3 + ring) * 5, this.elapsed * (1.1 + ring * 0.18), this.elapsed * (1.1 + ring * 0.18) + 1.15);
          ctx.stroke();
        }
        for (let spark = 0; spark < 12; spark++) {
          const angle = spark * Math.PI / 6 + this.elapsed * 1.8;
          const radius = 78 + (spark % 3) * 14;
          ctx.fillStyle = spark % 2 ? "#fff1a3" : "#8ed4dc";
          ctx.beginPath();
          ctx.arc(Math.cos(angle) * radius, Math.sin(angle) * radius, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
  }

  drawStormGlow() {
    const glow = ctx.createRadialGradient(560, 170, 20, 560, 170, 260);
    glow.addColorStop(0, "rgba(157, 194, 198, 0.16)");
    glow.addColorStop(1, "rgba(157, 194, 198, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(300, 0, 520, 340);
  }

  drawClouds() {
    const drift = (this.elapsed * this.weather.cloudSpeed) % 180;
    ctx.fillStyle = `rgba(18, 38, 57, ${0.72 + this.weather.intensity * 0.2})`;
    const clouds = [[-90 + drift, 85, 120], [135 + drift * 0.35, 55, 150], [420 - drift * 0.25, 92, 135], [720 - drift * 0.18, 48, 170]];
    for (const [x, y, size] of clouds) {
      ctx.beginPath();
      ctx.arc(x, y, size * 0.28, Math.PI, 0);
      ctx.arc(x + size * 0.32, y - size * 0.11, size * 0.38, Math.PI, 0);
      ctx.arc(x + size * 0.68, y, size * 0.32, Math.PI, 0);
      ctx.lineTo(x + size * 0.68, y + size * 0.18);
      ctx.lineTo(x, y + size * 0.18);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "rgba(8, 23, 38, 0.34)";
    ctx.fillRect(0, 125, WIDTH, 4);
  }

  drawMoon() {
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = "#d8e7df";
    ctx.shadowColor = "#afcfd1";
    ctx.shadowBlur = 26;
    ctx.beginPath();
    ctx.arc(795, 96, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#b1c7c5";
    ctx.beginPath();
    ctx.arc(805, 88, 7, 0, Math.PI * 2);
    ctx.arc(782, 104, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawDistantIslands() {
    ctx.fillStyle = "#0d2a3c";
    ctx.beginPath();
    ctx.moveTo(20, 290);
    ctx.quadraticCurveTo(85, 228, 150, 290);
    ctx.quadraticCurveTo(205, 268, 260, 305);
    ctx.lineTo(260, 350);
    ctx.lineTo(20, 350);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#113044";
    ctx.beginPath();
    ctx.moveTo(730, 300);
    ctx.quadraticCurveTo(790, 248, 850, 300);
    ctx.quadraticCurveTo(910, 278, 950, 315);
    ctx.lineTo(950, 350);
    ctx.lineTo(730, 350);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(7, 20, 31, 0.7)";
    ctx.fillRect(70, 270, 4, 25);
    ctx.beginPath();
    ctx.moveTo(72, 270);
    ctx.lineTo(93, 282);
    ctx.lineTo(72, 288);
    ctx.closePath();
    ctx.fill();
  }

  drawOcean() {
    const sea = ctx.createLinearGradient(0, 300, 0, HEIGHT);
    sea.addColorStop(0, "#164a5c");
    sea.addColorStop(1, "#071522");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 320, WIDTH, HEIGHT - 320);

    ctx.lineWidth = 2;
    for (let row = 0; row < 8; row++) {
      const y = 338 + row * 21;
      ctx.strokeStyle = `rgba(154, 198, 202, ${0.3 - row * 0.025})`;
      ctx.beginPath();
      for (let x = -20; x < WIDTH + 30; x += 30) {
        const wave = Math.sin(
          x * 0.035 +
          this.elapsed * (1.2 + row * 0.08 + this.weather.intensity) +
          row
        ) * (3 + this.weather.intensity * 4);
        ctx.moveTo(x, y + wave);
        ctx.quadraticCurveTo(x + 12, y - 4 + wave, x + 24, y + wave);
      }
      ctx.stroke();
    }
  }

  drawShore() {
    ctx.strokeStyle = "rgba(188, 216, 207, 0.58)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(520, 405, 450, 128, -0.02, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(91, 177, 178, 0.24)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(520, 405, 456 + i * 15, 134 + i * 12, -0.02, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawEnvironmentalDetails() {
    const rocks = [[95, 365, 22], [205, 330, 16], [275, 455, 19], [635, 455, 24], [885, 390, 18], [745, 295, 14]];
    for (const [x, y, r] of rocks) {
      ctx.fillStyle = "#23383a";
      ctx.beginPath();
      ctx.moveTo(x - r, y + r * 0.5);
      ctx.lineTo(x - r * 0.55, y - r * 0.65);
      ctx.lineTo(x + r * 0.45, y - r);
      ctx.lineTo(x + r, y + r * 0.2);
      ctx.lineTo(x + r * 0.25, y + r * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(174, 190, 169, 0.32)";
      ctx.beginPath();
      ctx.moveTo(x - r * 0.5, y - r * 0.5);
      ctx.lineTo(x + r * 0.35, y - r * 0.75);
      ctx.lineTo(x - r * 0.05, y - r * 0.15);
      ctx.closePath();
      ctx.fill();
    }

    const grass = [[150, 400], [230, 280], [360, 310], [575, 300], [690, 390], [830, 440]];
    for (const [x, y] of grass) {
      ctx.strokeStyle = "#78916a";
      ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(x, y + 8);
        ctx.quadraticCurveTo(x + i * 5, y - 8, x + i * 7, y - 17);
        ctx.stroke();
      }
    }
  }

  drawRain() {
    ctx.save();
    const spacing = 28 - this.weather.intensity * 9;
    const rainOffset = (this.elapsed * this.weather.rainSpeed) % spacing;
    const windOffset = this.weather.wind * 0.55;

    ctx.strokeStyle = `rgba(190, 220, 225, ${0.12 + this.weather.intensity * 0.16})`;
    ctx.lineWidth = 0.8 + this.weather.intensity * 0.7;

    for (let x = -140; x < WIDTH + 140; x += spacing) {
      for (let y = -60; y < HEIGHT + 60; y += spacing * 1.35) {
        const rowOffset = (Math.floor(x / spacing) % 3) * spacing * 0.35;
        const startX = x + rowOffset + rainOffset * 0.08;
        const startY = y + rainOffset;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(startX - windOffset, startY + 10 + this.weather.intensity * 9);
        ctx.stroke();
      }
    }

    if (this.thunderPulse > 0) {
      ctx.fillStyle = `rgba(120, 155, 174, ${this.thunderPulse * 0.035})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    if (this.lightningFlash > 0) {
      ctx.fillStyle = `rgba(220, 235, 255, ${this.lightningFlash * 0.22})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      this.drawLightning();
    }

    ctx.restore();
  }

  drawLightning() {
    const startX = 690 + Math.sin(this.elapsed * 7) * 90;
    ctx.save();
    ctx.strokeStyle = "rgba(235, 245, 255, 0.92)";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#dcecff";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX - 28, 62);
    ctx.lineTo(startX + 8, 118);
    ctx.lineTo(startX - 18, 175);
    ctx.lineTo(startX + 20, 230);
    ctx.stroke();
    ctx.restore();
  }

  drawLighthouse() {
    const x = this.lighthouse.x;
    const y = this.lighthouse.y;

    ctx.save();

    ctx.fillStyle = "#26383a";
    ctx.beginPath();
    ctx.moveTo(x - 53, y + 76);
    ctx.lineTo(x - 43, y + 55);
    ctx.lineTo(x + 43, y + 55);
    ctx.lineTo(x + 53, y + 76);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#13272b";
    ctx.beginPath();
    ctx.moveTo(x - 43, y + 72);
    ctx.lineTo(x - 29, y - 34);
    ctx.lineTo(x + 29, y - 34);
    ctx.lineTo(x + 43, y + 72);
    ctx.closePath();
    ctx.fill();

    const tower = ctx.createLinearGradient(x - 30, 0, x + 30, 0);
    tower.addColorStop(0, "#bfc3b3");
    tower.addColorStop(0.35, "#eee9d1");
    tower.addColorStop(0.7, "#d8d2ba");
    tower.addColorStop(1, "#999f96");
    ctx.fillStyle = tower;
    ctx.beginPath();
    ctx.moveTo(x - 31, y + 68);
    ctx.lineTo(x - 22, y - 26);
    ctx.lineTo(x + 22, y - 26);
    ctx.lineTo(x + 31, y + 68);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#a34f43";
    ctx.fillRect(x - 24, y + 14, 48, 20);
    ctx.fillStyle = "#c86a56";
    ctx.fillRect(x - 23, y + 15, 46, 5);

    ctx.fillStyle = "#172f35";
    ctx.beginPath();
    ctx.roundRect(x - 8, y + 41, 16, 27, 8);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 208, 119, 0.18)";
    ctx.fillRect(x - 4, y + 46, 8, 12);

    ctx.fillStyle = "#5d7976";
    ctx.beginPath();
    ctx.arc(x, y - 6, 7, Math.PI, 0);
    ctx.lineTo(x + 7, y + 8);
    ctx.lineTo(x - 7, y + 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#1a3035";
    ctx.fillRect(x - 34, y - 38, 68, 9);
    ctx.fillStyle = "#d2cfbb";
    ctx.fillRect(x - 31, y - 42, 62, 5);

    ctx.fillStyle = "#21373a";
    ctx.fillRect(x - 24, y - 66, 48, 28);
    ctx.fillStyle = "#7a3e38";
    ctx.fillRect(x - 27, y - 69, 54, 7);

    ctx.shadowColor = "rgba(255, 218, 138, 0.9)";
    const lighthouseRestored =
      this.components.generator.active &&
      this.components.mechanism.active &&
      this.components.panel.active;
    ctx.shadowBlur = lighthouseRestored ? 24 : 8;
    ctx.fillStyle = lighthouseRestored ? "#fff3aa" : "#b9ae78";
    ctx.fillRect(x - 18, y - 59, 36, 16);
    ctx.shadowBlur = 0;

   
    ctx.strokeStyle = "#20383b";
    ctx.lineWidth = 3;
    ctx.strokeRect(x - 18, y - 59,  36, 16);
    ctx.beginPath();
    ctx.moveTo(x, y - 59);
    ctx.lineTo(x, y - 43);
    ctx.moveTo(x - 18, y - 51);
    ctx.lineTo(x + 18, y - 51);
    ctx.stroke();

    ctx.fillStyle = "#17282d";
    ctx.beginPath();
    ctx.moveTo(x - 38, y - 68);
    ctx.lineTo(x, y - 98);
    ctx.lineTo(x + 38, y - 68);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#8e4039";
    ctx.fillRect(x - 7, y - 91, 14, 24);

    ctx.fillStyle = "#c65d4c";
    ctx.beginPath();
    ctx.moveTo(x - 10, y - 91);
    ctx.lineTo(x, y - 112);
    ctx.lineTo(x + 10, y - 91);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#d8cfaf";
    ctx.fillRect(x - 48, y + 70, 96, 8);
    ctx.restore();
  }

  drawComponentStations() {
    const stations = [
      { key: "generator", type: "generator" },
      { key: "mechanism", type: "mechanism" },
      { key: "panel", type: "panel" }
    ];

    for (const station of stations) {
      const component = this.components[station.key];
      const nearby = this.activeComponent === station.key;

      ctx.save();
      ctx.translate(component.x, component.y);

      ctx.strokeStyle = nearby ? "rgba(255, 224, 143, 0.92)" : "rgba(166, 202, 198, 0.38)";
      ctx.lineWidth = nearby ? 3 : 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, component.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (station.type === "generator") {
        ctx.fillStyle = component.repaired ? "#4d8067" : "#51484a";
        ctx.beginPath();
        ctx.roundRect(-24, -18, 48, 36, 5);
        ctx.fill();
        ctx.fillStyle = component.repaired ? "#76c997" : "#7a6662";
        ctx.beginPath();
        ctx.arc(-8, 0, 8, 0, Math.PI * 2);
        ctx.arc(10, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1a2c31";
        ctx.beginPath();
        ctx.arc(-8, 0, 3, 0, Math.PI * 2);
        ctx.arc(10, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (station.type === "mechanism") {
        ctx.fillStyle = component.repaired ? "#d9c66f" : "#596268";
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = component.repaired ? "#fff2a6" : "#26383d";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 10, this.elapsed * (component.repaired ? 4 : 0), this.elapsed * (component.repaired ? 4 : 0) + 1.6);
        ctx.stroke();
      } else {
        ctx.fillStyle = component.repaired ? "#3e735f" : "#4c5156";
        ctx.fillRect(-22, -20, 44, 40);
        ctx.fillStyle = component.repaired ? "#86df9c" : "#7a7e7a";
        ctx.fillRect(-14, -12, 28, 8);
        for (let i = -10; i <= 10; i += 10) {
          ctx.fillStyle = component.repaired ? "#b8efc1" : "#b15e54";
          ctx.beginPath();
          ctx.arc(i, 8, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!component.repaired) {
        ctx.strokeStyle = "#e5b66d";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, component.radius + 12, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * component.progress / 100);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  drawHazards() {
    const h = this.hazards;

    ctx.save();

    // Flying debris
    for (const piece of h.debris.pieces) {
      ctx.save();
      ctx.translate(piece.x, piece.y);
      ctx.rotate(piece.rotation + this.elapsed * 3);
      ctx.fillStyle = "#b48d67";
      ctx.strokeStyle = "#e2c7a1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-piece.radius, -piece.radius * 0.5);
      ctx.lineTo(piece.radius * 0.7, -piece.radius);
      ctx.lineTo(piece.radius, piece.radius * 0.6);
      ctx.lineTo(-piece.radius * 0.4, piece.radius);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
           }

    // Wind zone warnings
    for (const zone of h.wind.zones) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = "rgba(205, 236, 238, 0.75)";
      ctx.fillStyle = "rgba(151, 201,207, 0.09)";
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(zone.x, zone.y, zone.width / 2, zone.height / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      for (let i = -2; i <= 2; i++) {
        const y = zone.y + i * 16;
        ctx.beginPath();
        ctx.moveTo(zone.x - 48, y);
        ctx.quadraticCurveTo(zone.x -  20, y -  8, zone.x + 32, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Ocean edge wave warning
    ctx.save();
    const oceanWidth = h.ocean.edgeWidth;
    const leftDanger = h.ocean.phase === "danger" && h.ocean.side === "left";
    const rightDanger = h.ocean.phase === "danger" && h.ocean.side === "right";
    ctx.fillStyle = leftDanger ? "rgba(238, 169, 91, 0.38)" : "rgba(119, 190, 198, 0.10)";
    ctx.fillRect(0, 320, oceanWidth, HEIGHT - 320);
    ctx.fillStyle = rightDanger ? "rgba(238, 169, 91, 0.38)" : "rgba(119, 190, 198, 0.10)";
    ctx.fillRect(WIDTH - oceanWidth, 320, oceanWidth, HEIGHT - 320);
    ctx.strokeStyle = leftDanger || rightDanger ? "#ffbc66" : "rgba(185, 224, 224, 0.45)";
    ctx.lineWidth = leftDanger || rightDanger ? 5 : 2;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(leftDanger ? oceanWidth : oceanWidth, 320);
    ctx.lineTo(leftDanger ? oceanWidth : oceanWidth, HEIGHT);
    ctx.moveTo(rightDanger ? WIDTH - oceanWidth : WIDTH - oceanWidth, 320);
    ctx.lineTo(rightDanger ? WIDTH - oceanWidth : WIDTH - oceanWidth, HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Lightning warning then danger circle
    const lightning = h.lightning;
    ctx.save();
    ctx.translate(lightning.x, lightning.y);
    ctx.strokeStyle = lightning.phase === "danger" ? "#fff1a3" : "#e9a95f";
    ctx.fillStyle = lightning.phase === "danger"
      ? `rgba(255, 238, 143, ${0.12 + lightning.pulse * 0.22})`
      : "rgba(233, 169, 95, 0.10)";
    ctx.lineWidth = lightning.phase === "danger" ? 5 : 3;
    ctx.setLineDash(lightning.phase === "warning" ? [8, 6] : []);
    ctx.beginPath();
    ctx.arc(0, 0, lightning.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = lightning.phase === "danger" ? "#fff4bd" : "#f1b66f";
    ctx.font = "700 18px Trebuchet MS";
    ctx.textAlign = "center";
    ctx.fillText("!", 0, 7);
    ctx.restore();

    ctx.restore();
  }

  drawKeeper() {
    const p = this.player;
    const walk = p.moving ? Math.sin(p.walkPhase) : Math.sin(p.walkPhase) * 0.12;
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * -2 : Math.sin(this.elapsed * 2.2) * 0.8;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);

    if (p.invulnerable > 0 && Math.floor(p.invulnerable * 12) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    if (p.damageFlash > 0) {
      ctx.shadowColor = "#ff6f61";
      ctx.shadowBlur = 20;
    }

    ctx.fillStyle = "rgba(4, 12, 18, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 25, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, bob);

    ctx.fillStyle = "#263d46";
    ctx.beginPath();
    ctx.roundRect(-11 + walk * 3, 14, 9, 12, 4);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(3 - walk * 3, 14, 9, 12, 4);
    ctx.fill();

    ctx.fillStyle = "#161f27";
    ctx.fillRect(-12 + walk * 3, 23, 11, 5);
    ctx.fillRect(2 - walk * 3, 23, 11, 5);

    ctx.fillStyle = "#b9c6c0";
    ctx.beginPath();
    ctx.moveTo(-12, -1);
    ctx.quadraticCurveTo(-15, 8, -11, 17);
    ctx.lineTo(11, 17);
    ctx.quadraticCurveTo(15, 8, 12, -1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#809b96";

    ctx.fillStyle = "#e0bd93";
    ctx.beginPath();
    ctx.arc(0, -10, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#d8bc8a";
    ctx.beginPath();
    ctx.moveTo(-11, -15);
    ctx.quadraticCurveTo(-7, -25, 7, -23);
    ctx.quadraticCurveTo(12, -20, 11, -14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#9b6f45";
    ctx.beginPath();
    ctx.moveTo(-12, -12);
    ctx.lineTo(-9, -21);
    ctx.lineTo(9, -21);
    ctx.lineTo(12, -12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#d4a86d";
       ctx.beginPath();
    ctx.moveTo(-10, -21);
    ctx.quadraticCurveTo(0, -28, 10, -21);
    ctx.lineTo(13, -17);
    ctx.lineTo(-13, -17);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#263d46";
    ctx.fillRect(-12, -17, 24, 8);

    ctx.restore();

    ctx.save();
    ctx.fillStyle = "rgba(5, 16, 27, 0.72)";
    ctx.fillRect(WIDTH - 205, 18, 187, 66);
    ctx.strokeStyle = "rgba(202, 226, 223, 0.18)";
    ctx.strokeRect(WIDTH - 204.5, 18.5, 187, 66);
    ctx.fillStyle = "#dce9e4";
    ctx.font = "600 13px Trebuchet MS";
    ctx.fillText("BEACON", WIDTH - 188, 40);
    ctx.fillStyle = "#ffe77a";
    ctx.fillRect(WIDTH - 188, 53, 150 * (this.beaconCharge / 100), 10);
    ctx.strokeStyle = "rgba(220, 233, 228, 0.5)";
    ctx.strokeRect(WIDTH - 188.5, 52.5, 151, 11);

    ctx.fillStyle = "rgba(5, 16, 27, 0.82)";
    ctx.fillRect(WIDTH - 273, HEIGHT - 125, 255, 107);
    ctx.strokeStyle = "rgba(202, 226, 223, 0.18)";
    ctx.strokeRect(WIDTH - 272.5, HEIGHT - 124.5, 255, 107);

    ctx.fillStyle = "#dce9e4";
    ctx.font = "700 12px Trebuchet MS";
    ctx.fillText("LIGHTHOUSE SYSTEMS", WIDTH - 257, HEIGHT - 104);

    const componentEntries = [["generator", "GENERATOR"], ["mechanism", "MECHANISM"], ["panel", "CONTROL PANEL"]];

    componentEntries.forEach(([key, label], index) => {
      const component = this.components[key];
      const y = HEIGHT - 84 + index * 20;
      ctx.fillStyle = component.repaired ? "#83cfa1" : "#d27a70";
      ctx.beginPath();
      ctx.arc(WIDTH - 257, y - 4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#dce9e4";
      ctx.font = "600  11px Trebuchet MS";
      ctx.fillText(label, WIDTH - 246, y);

      ctx.fillStyle = "rgba(220, 233, 228, 0.18)";
      ctx.fillRect(WIDTH - 137, y - 10, 100, 7);
      ctx.fillStyle = component.repaired ? "#83cfa1" : "#e5b66d";
      ctx.fillRect(WIDTH - 137, y - 10, 100 * component.progress / 100, 7);

      ctx.fillStyle = component.repaired ? "#83cfa1" : "#d27a70";
      ctx.font = "700 9px Trebuchet MS";
      ctx.textAlign = "right";
      ctx.fillText(component.repaired ? "RESTORED" : `${Math.floor(component.progress)}%`, WIDTH - 31, y);
      ctx.textAlign = "left";
    });

    if (this.activeComponent) {
      const component = this.components[this.activeComponent];
      let instruction = `HOLD E — REPAIR ${component.name.toUpperCase()}`;
      ctx.fillStyle = "#dce9e4";
      ctx.font = "600 10px Trebuchet MS";
      ctx.fillText(instruction, WIDTH - 257, HEIGHT - 70);
    }

    ctx.restore();

    ctx.save();

    if (this.player.damageFlash > 0) {
      ctx.fillStyle = `rgba(235, 80, 70, ${this.player.damageFlash * 0.42})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    ctx.restore();
  }

  updateHud() {
    const setText = (id, value) => {
      const element = document.getElementById(id);
      if (element) element.textContent = value;
    };

    setText("hudHealth", String(Math.max(0, Math.ceil(this.player.health))));
    setText("hudLevel", String(this.levelNumber || 1).padStart(2, "0"));
    setText("hudScore", String(Math.max(0, Math.round(this.score))).padStart(4, "0"));

    const remaining = Math.max(0, Math.ceil(this.levelDuration - this.elapsed));
    setText("hudTimer", `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`);

    setText("hudMetal", String(this.inventory.metal || 0));
    setText("hudElectrical", String(this.inventory.electrical || 0));
    setText("hudMechanical", String(this.inventory.mechanical || 0));
    setText("hudEnergy", String(this.inventory.energy || 0));

    const repairedCount = ["generator", "mechanism", "panel"].filter(key => this.components[key].repaired).length;
    const repairPercent = Math.round(repairedCount * 100 / 3);
    setText("hudRepairStatus", `${repairPercent}% COMPLETE`);

    const healthBar = document.getElementById("hudHealthBar");
    if (healthBar) healthBar.style.width = `${Math.max(0, this.player.health)}%`;
    const repairBar = document.getElementById("hudRepairBar");
    if (repairBar) repairBar.style.width = `${repairPercent}%`;

    const lighthouseStatus = document.getElementById("hudLighthouseStatus");
    if (lighthouseStatus) {
      if (this.levelNumber === 3) {
        const powerLabels = {
          offline: "POWER OFFLINE",
          restoring: "RESTORING POWER",
          warning: "POWER INTERRUPTION WARNING",
          interrupted: "TEMPORARY POWER INTERRUPTION",
          online: "POWER ONLINE"
        };
        lighthouseStatus.textContent = this.stormSpike.warning
          ? "STORM INTENSITY WARNING"
          : (this.stormSpike.active ? "SEVERE STORM — EXTRA HAZARDS" : (powerLabels[this.powerState] || "POWER OFFLINE"));
        lighthouseStatus.classList.toggle("restored", Boolean(this.operational) || this.powerState === "online");
      } else {
        lighthouseStatus.textContent = this.operational ? "LIGHTHOUSE RESTORED" : "LIGHTHOUSE OFFLINE";
        lighthouseStatus.classList.toggle("restored", Boolean(this.operational));
      }
    }
  }

  drawMaterial(material) {
    const colors = {
      metal: "#c98255",
      electrical: "#9fb1b4",
      mechanical: "#82cfac",
      energy: "#f2b95c"
    };
    const color = colors[material.type] || "#dce9e4";

    ctx.save();
    ctx.translate(material.x, material.y);
    ctx.rotate(material.pulse * 0.12);
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;

    if (material.type === "energy") {
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(10, -3);
      ctx.lineTo(5, 14);
      ctx.lineTo(-9, 10);
      ctx.lineTo(-11, -5);
      ctx.closePath();
      ctx.fill();
    } else if (material.type === "mechanical") {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        const radius = i % 2 === 0 ? 14 : 10;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    } else if (material.type === "electrical") {
      ctx.fillRect(-5, -14, 10, 28);
      ctx.fillStyle = "#d7e5a3";
      ctx.fillRect(-8, -10, 16, 4);
      ctx.fillRect(-8, 6, 16, 4);
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(12, -4);
      ctx.lineTo(8, 13);
      ctx.lineTo(-9, 12);
      ctx.lineTo(-13, -5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    for (const effect of this.collectionEffects) {
      if (effect.type !== material.type) continue;
      const progress = 1 - effect.timer / 0.75;
      ctx.save();
      ctx.globalAlpha = Math.max(0, effect.timer / 0.75);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, 12 + progress * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawCollectionEffects() {
    const colors = { metal: "#c98255", electrical: "#9fb1b4", mechanical: "#82cfac", energy: "#f2b95c" };
    for ( const effect of this.collectionEffects) {
      const progress = 1 - effect.timer / 0.75;
      ctx.save();
      ctx.translate(effect.x, effect.y);
      ctx.globalAlpha = Math.max(0, effect.timer / 0.75);
      ctx.fillStyle = colors[effect.type] || "#dce9e4";
      ctx.font = "700 12px Trebuchet MS";
      ctx.textAlign = "center";
      ctx.fillText("+1", 0, -18 - progress * 24);
      ctx.restore();
    }
  }

  drawFogling(fog) {
    ctx.save();
    ctx.translate(fog.x, fog.y);
    ctx.globalAlpha = 0.82;
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, fog.radius * 1.8);
    glow.addColorStop(0, "rgba(214, 235, 232, 0.95)");
    glow.addColorStop(0.55, "rgba(155, 194, 194, 0.58)");
    glow.addColorStop(1, "rgba(155, 194, 194, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, fog.radius * 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  updateBrokenBeaconSystems(dt) {
    if (this.levelNumber !== 3) return;

    const gen = this.components.generator.repaired;
    const panel = this.components.panel.repaired;
    const mech = this.components.mechanism.repaired;

    if (!gen) {
      this.powerState = "offline";
      this.powerStage = 0;
    } else if (!panel) {
      this.powerState = "restoring";
      this.powerStage = 1;
    } else if (!mech) {
      this.powerState = "restoring";
      this.powerStage = 2;
    } else {
      if (!this.powerInterruptedOnce) {
        this.powerInterruptionTimer -= dt;
        if (this.powerInterruptionTimer <= 12 && this.powerInterruptionTimer > 8) {
          this.powerState = "warning";
        } else if (this.powerInterruptionTimer <= 8 && this.powerInterruptionTimer > 0) {
          this.powerState = "interrupted";
          this.beaconCharge = 0;
          this.powerResetProgress = 0;
        } else if (this.powerInterruptionTimer <= 0) {
          this.powerInterruptedOnce = true;
          this.powerState = "normal";
          this.powerStage = 3;
          this.powerResetProgress = 100;
        }
      } else {
        this.powerState = "normal";
        this.powerStage = 3;
      }
    }

    if (this.stormSpike.warning) {
      this.stormSpike.timer -= dt;
      if (this.stormSpike.timer <= 0) {
        this.stormSpike.warning = false;
        this.stormSpike.active = true;
        this.stormSpike.duration = 7;
        this.stormSpike.timer = 7;
        this.weather.intensity = 1;
        this.weather.rainSpeed = 600;
        this.weather.wind = 82;
      }
    } else if (this.stormSpike.active) {
      this.stormSpike.duration -= dt;
      if (this.stormSpike.duration <= 0) {
        this.stormSpike.active = false;
        this.stormSpike.warning = false;
        this.stormSpike.timer = 20;
        this.weather.intensity = 0.92;
        this.weather.rainSpeed = 520;
        this.weather.wind = 68;
      }
    } else {
      this.stormSpike.timer -= dt;
      if (this.stormSpike.timer <= 0) {
        this.stormSpike.warning = true;
        this.stormSpike.timer = 5;
      }
    }

    const objective = document.getElementById("hudObjective");
    if (objective) {
      if (!gen) objective.textContent = "STAGE 1 — RESTORE THE ELECTRICAL GENERATOR";
      else if (!panel) objective.textContent = "STAGE 2 — RESTORE THE POWER CONTROL PANEL";
      else if (!mech) objective.textContent = "STAGE 3 — REPAIR THE ROTATING MECHANISM";
      else if (this.powerState === "warning") objective.textContent = "WARNING — POWER INTERRUPTION INCOMING";
      else if (this.powerState === "interrupted") objective.textContent = "POWER DOWN — STAND BY FOR AUTOMATIC RESET";
      else if (this.powerState === "normal") objective.textContent = "POWER RESTORED — ACTIVATE AND ALIGN THE BEACON";
    }
  }

  updateFinalStormSystems(dt) {
    if (!this.finalStorm.active) return;

    const fs = this.finalStorm;
    const allRepaired = this.components.generator.repaired && this.components.panel.repaired && this.components.mechanism.repaired;

    if (allRepaired) {
      fs.powerReady = true;
      this.powerState = "online";
      fs.targetAngle = 0;

      if (this.beaconActive) {
        const angleDifference = Math.atan2(Math.sin(this.beaconAngle - fs.targetAngle), Math.cos(this.beaconAngle - fs.targetAngle));
        if (Math.abs(angleDifference) < 0.22) {
          fs.alignment = Math.min(100, fs.alignment + dt * 24);
        } else {
          fs.alignment = Math.max(0, fs.alignment - dt * 10);
        }
      } else {
        fs.alignment = Math.max(0, fs.alignment - dt * 4);
      }

      const objective = document.getElementById("hudObjective");
      if (objective) objective.textContent = `ALIGN THE BEACON EAST — ${Math.round(fs.alignment)}%`;
    } else {
      fs.powerReady = false;
      fs.alignment = 0;
      if (!this.components.generator.repaired) this.powerState = "offline";
      else if (!this.components.panel.repaired) this.powerState = "restoring";
      else if (!this.components.mechanism.repaired) this.powerState = "restoring";

      const objective = document.getElementById("hudObjective");
      if (objective) {
        if (!this.components.generator.repaired) objective.textContent = "STAGE 1 — RESTORE THE ELECTRICAL GENERATOR";
        else if (!this.components.panel.repaired) objective.textContent = "STAGE 2 — RESTORE THE POWER CONTROL PANEL";
        else objective.textContent = "STAGE 3 — REPAIR THE ROTATING MECHANISM";
      }
    }

    if (fs.surgeWarning) {
      fs.surgeTimer -= dt;
      if (fs.surgeTimer <= 0) {
        fs.surgeWarning = false;
        fs.surgeActive = true;
        fs.surgeDuration = 5.5;
        fs.surgeTimer = 5.5;
        this.weather.intensity = 1;
        this.weather.rainSpeed = 680;
        this.weather.wind = 96;
        this.hazards.ocean.dangerDuration = 1.35;
      }
    } else if (fs.surgeActive) {
      fs.surgeDuration -= dt;
      if (fs.surgeDuration <= 0) {
        fs.surgeActive = false;
        fs.surgeTimer = 18;
        this.weather.intensity = 1;
        this.weather.rainSpeed = 610;
        this.weather.wind = 82;
        this.hazards.ocean.dangerDuration = 1.05;
      }
    } else {
      fs.surgeTimer -= dt;
      if (fs.surgeTimer <= 0) {
        fs.surgeWarning = true;
        fs.surgeTimer = 4;
      }
    }

    if (fs.alignment >= 100) {
      fs.victoryTimer += dt;
      if (fs.victoryTimer >= 1.1) {
        this.operational = true;
        this.beaconActive = true;
        this.beaconAngle = fs.targetAngle;
        this.beaconCharge = 100;
        this.score += Math.round(3000 + this.player.health * 12 + (this.levelDuration - this.elapsed) * 4);
        this.state = GameState.WIN;
        try { localStorage.setItem("lighthouseKeeper.campaignCompleted.v1", "true"); } catch (_) {}
      }
    } else {
      fs.victoryTimer = 0;
    }
  }
}

const game = new LighthouseGame();
new Input();

window.addEventListener("DOMContentLoaded", () => {
  const pauseButton = document.getElementById("pauseButton");
  const restartButton = document.getElementById("restartButton");
  const soundButton = document.getElementById("soundButton");
  if (pauseButton) pauseButton.addEventListener("click", () => game.togglePause());
  if (restartButton) restartButton.addEventListener("click", () => game.start());
  if (soundButton) soundButton.addEventListener("click", () => {
    game.soundEnabled = !game.soundEnabled;
    soundButton.setAttribute("aria-pressed", String(game.soundEnabled));
  });
});

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - game.lastTime) / 1000 || 0, 0.033);
  game.lastTime = timestamp;
  game.update(dt);
  if (typeof game.updateHud === "function") game.updateHud();
  if (game.elapsed >= game.levelDuration && game.state === GameState.PLAYING) game.state = GameState.LOSE;
  game.render();
  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
