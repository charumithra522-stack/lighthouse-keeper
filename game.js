"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const Scoring = window.LighthouseScoring;
const GameAudio = window.LighthouseAudio || null;

const RESOURCE_COLORS = {
  metal: "#c98255",
  electrical: "#9fb1b4",
  mechanical: "#82cfac",
  energy: "#f2b95c"
};
const WARM_LIGHT = "#ffe9a8";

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
      const gameplayActive = typeof game !== "undefined" &&
        (game.state === GameState.PLAYING || game.state === GameState.PAUSED);
      if (gameplayActive && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyE"].includes(event.code)) {
        event.preventDefault();
      }
      keys.add(event.code);

      if (event.code === "KeyE" && typeof game !== "undefined") {
        game.ePressed = true;
      }

      if (event.code === "KeyP" || event.code === "Escape") {
        const overlayBlocking = document.querySelector("#mainMenu.open, #levelSelect.open, #settingsScreen.open, #howToPlay.open, #levelIntro.open, #gameOverScreen.open, #victoryScreen.open");
        if (!overlayBlocking && event.code === "KeyP") game.togglePause();
      }
      if (event.code === "KeyR") {
        const overlayBlocking = document.querySelector("#mainMenu.open, #levelSelect.open, #settingsScreen.open, #howToPlay.open, #levelIntro.open, #gameOverScreen.open, #victoryScreen.open");
        if (!overlayBlocking && (game.state === GameState.PLAYING || game.state === GameState.PAUSED)) game.start();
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
    this.lastTime = 0;
    this.levelNumber = 1;
    this.levelDuration = 600;
    this.runId = (this.runId || 0) + 1;
    this.__progressRecorded = false;
    this.score = 0;
    this.starRating = 0;
    this.finalResult = null;
    this.finalScoreRecorded = false;
    keys.clear();
    this._repairing = false;
    this._repairKey = null;
    this.rewardLedger = Scoring && typeof Scoring.createScoreLedger === "function"
      ? Scoring.createScoreLedger()
      : null;
    this.soundEnabled = this.soundEnabled ?? true;
    this.reducedMotion = this.reducedMotion ?? false;
    this.footstepTimer = 0;
    this.__beaconSoundOn = false;
    GameAudio?.repairStop?.();
    GameAudio?.beaconStop?.();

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
    this.powerInterruptionTimer = 30;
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
      surgeDuration: 0,
      survivedSurge: false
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

    this.initVisuals();
  }

  initVisuals() {
    this.visualTime = 0;
    this.lighthouseSpin = Math.random() * Math.PI * 2;
    this.rainDrops = Array.from({ length: 250 }, () => this.createRainDrop(Math.random() < 0.6));
    this.activeRainCount = 0;
    this.particles = [];
    this.lightningBolt = null;
    this.lightningFlash = 0;
    this.thunderPulse = 0;
    this.activationFx = { generator: 0, mechanism: 0, panel: 0, lighthouse: 0 };
    this.repairFx = { active: false, key: null, sparkTimer: 0 };
    this.victoryFx = { timer: 0, started: false, emberTimer: 0 };
    this.prevRepaired = { generator: false, mechanism: false, panel: false };
    this.prevOperational = false;
    this.rainSplashTimer = 0;
    this._layers = this._layers || { sky: null, land: null };
    this._repairing = false;
    this._repairKey = null;
  }

  createRainDrop(anywhere) {
    return {
      x: Math.random() * (WIDTH + 260) - 130,
      y: anywhere ? Math.random() * HEIGHT : -20 - Math.random() * 90,
      depth: 0.45 + Math.random() * 0.85,
      speed: 360 + Math.random() * 320,
      length: 8 + Math.random() * 13
    };
  }

  updateVisuals(dt) {
    if (this.state !== GameState.PLAYING) return;
    dt = Math.max(0, Math.min(dt, 0.05));
    if (!Number.isFinite(dt)) return;

    this.visualTime = (this.visualTime || 0) + dt;
    const spinScale = this.reducedMotion ? 0.55 : 1;
    this.lighthouseSpin = (this.lighthouseSpin || 0) + dt * 0.55 * spinScale;

    this.lightningFlash = Math.max(0, (this.lightningFlash || 0) - dt * 2.8);
    this.thunderPulse = Math.max(0, (this.thunderPulse || 0) - dt * 1.4);

    this.updateRain(dt);
    this.updateParticles(dt);
    this.updateLightningFx(dt);
    this.updateRepairFx(dt);
    this.updateActivationFx(dt);

    if (this.components) {
      for (const key of ["generator", "mechanism", "panel"]) {
        const repaired = Boolean(this.components[key]?.repaired);
        if (repaired && !this.prevRepaired[key]) {
          this.activationFx[key] = 1.25;
          this.spawnActivationBurst(key);
        }
        this.prevRepaired[key] = repaired;
      }
    }

    const operational = Boolean(this.operational);
    if (operational && !this.prevOperational) {
      this.activationFx.lighthouse = 1.5;
      this.spawnLighthouseBurst();
    }
    this.prevOperational = operational;

    if (this.state === GameState.WIN) {
      if (!this.victoryFx.started) {
        this.victoryFx.started = true;
        this.victoryFx.timer = this.reducedMotion ? 1.4 : 3.4;
        this.victoryFx.emberTimer = 0;
        this.spawnVictoryBurst();
      }
    } else {
      this.victoryFx.started = false;
      this.victoryFx.timer = Math.max(0, this.victoryFx.timer - dt);
    }
    this.updateVictoryFx(dt);
  }

  updateRain(dt) {
    if (!this.weather || !this.rainDrops) return;
    const intensity = Math.max(0, Math.min(1, this.weather.intensity ?? 0.4));
    const count = Math.min(
      this.rainDrops.length,
      Math.round((30 + intensity * 210) * (this.reducedMotion ? 0.55 : 1))
    );
    this.activeRainCount = count;
    const rainSpeed = this.weather.rainSpeed ?? 300;
    const wind = this.weather.wind ?? 20;
    const fall = 0.45 + intensity * 0.9;

    for (let index = 0; index < count; index += 1) {
      const drop = this.rainDrops[index];
      drop.y += (drop.speed * fall + rainSpeed * 0.3) * dt;
      drop.x -= wind * drop.depth * dt * 1.15;
      if (drop.y > HEIGHT + 24) {
        drop.y = -20 - Math.random() * 70;
        drop.x = Math.random() * (WIDTH + 260) - 130;
      }
      if (drop.x < -140) drop.x = WIDTH + 120;
      else if (drop.x > WIDTH + 140) drop.x = -120;
    }

    this.rainSplashTimer -= dt;
    if (intensity > 0.22 && this.rainSplashTimer <= 0) {
      this.rainSplashTimer = 0.09 - intensity * 0.04;
      const x = 40 + Math.random() * (WIDTH - 80);
      const y = 330 + Math.random() * 150;
      this.spawnParticles(1, {
        kind: "splash",
        x,
        y,
        angle: -Math.PI / 2,
        spread: 0.9,
        speedMin: 12,
        speedMax: 34,
        lifeMin: 0.18,
        lifeMax: 0.32,
        sizeMin: 0.8,
        sizeMax: 1.6,
        colors: ["rgba(198, 226, 230, 0.7)", "rgba(160, 205, 214, 0.6)"],
        gravity: 90
      });
    }
  }

  updateParticles(dt) {
    const particles = this.particles;
    if (!particles) return;
    for (let index = particles.length - 1; index >= 0; index -= 1) {
      const particle = particles[index];
      particle.life -= dt;
      if (particle.life <= 0) {
        particles.splice(index, 1);
        continue;
      }
      particle.vy += (particle.gravity || 0) * dt;
      const drag = Math.max(0, 1 - (particle.drag || 0) * dt);
      particle.vx *= drag;
      particle.vy *= drag;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rotation = (particle.rotation || 0) + (particle.spin || 0) * dt;
    }
    if (particles.length > 340) particles.splice(0, particles.length - 340);
  }

  updateLightningFx(dt) {
    if (!this.lightningBolt) return;
    this.lightningBolt.timer -= dt;
    if (this.lightningBolt.timer <= 0) this.lightningBolt = null;
  }

  updateRepairFx(dt) {
    const repairing = Boolean(this._repairing && this._repairKey && this.state === GameState.PLAYING);
    this.repairFx.active = repairing;
    this.repairFx.key = repairing ? this._repairKey : null;
    if (!repairing) {
      this.repairFx.sparkTimer = 0;
      return;
    }
    const component = this.components[this._repairKey];
    if (!component) return;
    this.repairFx.sparkTimer -= dt;
    if (this.repairFx.sparkTimer <= 0) {
      this.repairFx.sparkTimer = 0.05 + Math.random() * 0.05;
      const color = this._repairKey === "generator"
        ? "#a9e8c0"
        : this._repairKey === "mechanism"
          ? "#ffe08f"
          : "#9fd8e0";
      this.spawnParticles(this.reducedMotion ? 1 : 2, {
        kind: "spark",
        x: component.x + (Math.random() - 0.5) * 26,
        y: component.y + (Math.random() - 0.5) * 22,
        angle: Math.random() * Math.PI * 2,
        spread: 0.5,
        speedMin: 25,
        speedMax: 90,
        lifeMin: 0.18,
        lifeMax: 0.4,
        sizeMin: 1,
        sizeMax: 2.4,
        colors: [color, "#fff3c4"],
        gravity: 120,
        drag: 1.5
      });
    }
  }

  updateActivationFx(dt) {
    for (const key of Object.keys(this.activationFx)) {
      this.activationFx[key] = Math.max(0, this.activationFx[key] - dt);
    }
  }

  updateVictoryFx(dt) {
    const victory = this.victoryFx;
    victory.timer = Math.max(0, victory.timer - dt);
    if (victory.timer <= 0) return;
    victory.emberTimer -= dt;
    if (victory.emberTimer <= 0) {
      victory.emberTimer = this.reducedMotion ? 0.22 : 0.08;
      const x = this.lighthouse.x + (Math.random() - 0.5) * 180;
      this.spawnParticles(this.reducedMotion ? 1 : 2, {
        kind: "ember",
        x,
        y: this.lighthouse.y - 40 - Math.random() * 60,
        angle: -Math.PI / 2,
        spread: 1.3,
        speedMin: 18,
        speedMax: 70,
        lifeMin: 0.8,
        lifeMax: 1.8,
        sizeMin: 1.2,
        sizeMax: 2.8,
        colors: ["#ffe9a8", "#f2c76f", "#fff6d4"],
        gravity: -14,
        drag: 0.4
      });
    }
  }

  spawnParticles(count, options = {}) {
    if (!this.particles) this.particles = [];
    let remaining = count;
    if (this.reducedMotion) remaining = Math.max(1, Math.round(count * 0.55));
    const radius = options.radius || 0;
    const spread = options.spread ?? Math.PI * 2;
    for (let index = 0; index < remaining; index += 1) {
      const angle = options.angle !== undefined
        ? options.angle + (Math.random() - 0.5) * spread
        : Math.random() * Math.PI * 2;
      const speedMin = options.speedMin ?? 20;
      const speedMax = options.speedMax ?? 90;
      const speed = speedMin + Math.random() * Math.max(0, speedMax - speedMin);
      const lifeMin = options.lifeMin ?? 0.4;
      const lifeMax = options.lifeMax ?? 0.9;
      const life = lifeMin + Math.random() * Math.max(0, lifeMax - lifeMin);
      const sizeMin = options.sizeMin ?? 1.2;
      const sizeMax = options.sizeMax ?? 3;
      const colors = options.colors || [options.color || WARM_LIGHT];
      this.particles.push({
        kind: options.kind || "spark",
        x: (options.x || 0) + (Math.random() - 0.5) * radius,
        y: (options.y || 0) + (Math.random() - 0.5) * radius,
        vx: Math.cos(angle) * speed + (options.vx || 0),
        vy: Math.sin(angle) * speed + (options.vy || 0),
        life,
        maxLife: life,
        size: sizeMin + Math.random() * Math.max(0, sizeMax - sizeMin),
        color: colors[Math.floor(Math.random() * colors.length)],
        gravity: options.gravity || 0,
        drag: options.drag || 0,
        spin: options.spin || 0,
        rotation: Math.random() * Math.PI * 2
      });
    }
    if (this.particles.length > 340) this.particles.splice(0, this.particles.length - 340);
  }

  spawnCollectionBurst(item) {
    const color = RESOURCE_COLORS[item.type] || "#dce9e4";
    this.spawnParticles(10, {
      kind: "spark",
      x: item.x,
      y: item.y,
      angle: Math.random() * Math.PI * 2,
      spread: Math.PI * 2,
      speedMin: 30,
      speedMax: 110,
      lifeMin: 0.25,
      lifeMax: 0.6,
      sizeMin: 1,
      sizeMax: 2.6,
      colors: [color, "#fff4cf"],
      gravity: 60,
      drag: 1.8
    });
    this.spawnParticles(4, {
      kind: "dust",
      x: item.x,
      y: item.y,
      speedMin: 8,
      speedMax: 30,
      lifeMin: 0.3,
      lifeMax: 0.55,
      sizeMin: 2,
      sizeMax: 4,
      colors: [color],
      drag: 2
    });
  }

  spawnActivationBurst(key) {
    const component = this.components[key];
    if (!component) return;
    const palettes = {
      generator: ["#83e2a8", "#b8efc1", "#fff3c4"],
      mechanism: ["#ffe08f", "#f2c76f", "#fff6d4"],
      panel: ["#8ed4dc", "#a9e8e8", "#e8fbff"]
    };
    this.spawnParticles(20, {
      kind: "spark",
      x: component.x,
      y: component.y,
      radius: 20,
      speedMin: 40,
      speedMax: 150,
      lifeMin: 0.35,
      lifeMax: 0.9,
      sizeMin: 1.2,
      sizeMax: 3.2,
      colors: palettes[key] || [WARM_LIGHT],
      gravity: 80,
      drag: 1.4
    });
    this.spawnParticles(8, {
      kind: "dust",
      x: component.x,
      y: component.y,
      radius: 18,
      speedMin: 12,
      speedMax: 45,
      lifeMin: 0.5,
      lifeMax: 1,
      sizeMin: 3,
      sizeMax: 7,
      colors: [palettes[key]?.[0] || WARM_LIGHT],
      drag: 1.2
    });
  }

  spawnLighthouseBurst() {
    const x = this.lighthouse.x;
    const y = this.lighthouse.y - 52;
    this.spawnParticles(26, {
      kind: "spark",
      x,
      y,
      radius: 14,
      speedMin: 40,
      speedMax: 160,
      lifeMin: 0.5,
      lifeMax: 1.2,
      sizeMin: 1.4,
      sizeMax: 3.4,
      colors: ["#ffe9a8", "#fff6d4", "#f2c76f"],
      gravity: 40,
      drag: 1
    });
    this.spawnParticles(10, {
      kind: "ember",
      x,
      y,
      speedMin: 20,
      speedMax: 70,
      lifeMin: 0.8,
      lifeMax: 1.8,
      sizeMin: 1.4,
      sizeMax: 3,
      colors: ["#ffe9a8", "#f2c76f"],
      gravity: -18,
      drag: 0.5
    });
  }

  spawnVictoryBurst() {
    const x = this.lighthouse.x;
    const y = this.lighthouse.y - 52;
    this.spawnParticles(42, {
      kind: "spark",
      x,
      y,
      angle: -Math.PI / 2,
      spread: Math.PI * 2,
      speedMin: 60,
      speedMax: 240,
      lifeMin: 0.7,
      lifeMax: 1.8,
      sizeMin: 1.5,
      sizeMax: 4,
      colors: ["#ffe9a8", "#fff6d4", "#f2c76f", "#a9e8e8"],
      gravity: 70,
      drag: 0.9
    });
    this.spawnParticles(18, {
      kind: "ember",
      x,
      y: y + 20,
      angle: -Math.PI / 2,
      spread: Math.PI,
      speedMin: 30,
      speedMax: 110,
      lifeMin: 1.2,
      lifeMax: 2.4,
      sizeMin: 1.4,
      sizeMax: 3.2,
      colors: ["#ffe9a8", "#f2c76f"],
      gravity: -20,
      drag: 0.4
    });
  }

  triggerLightningStrike(targetX, targetY, intensity = 0.8) {
    const power = Math.max(0, Math.min(1, intensity));
    this.lightningFlash = Math.max(this.lightningFlash, 0.6 + power * 0.4);
    this.thunderPulse = Math.max(this.thunderPulse, 0.45 + power * 0.5);

    const startX = Math.max(70, Math.min(WIDTH - 70, targetX + (Math.random() - 0.5) * 130));
    const endY = Math.max(150, Math.min(HEIGHT - 40, targetY));
    const segments = 7;
    const points = [{ x: startX, y: -16 }];
    let x = startX;
    for (let index = 1; index <= segments; index += 1) {
      const t = index / segments;
      const targetShift = (targetX - startX) * t;
      x = startX + targetShift + (Math.random() - 0.5) * (42 - index * 2);
      points.push({
        x: Math.max(30, Math.min(WIDTH - 30, x)),
        y: -16 + (endY + 16) * t
      });
    }

    const branches = [];
    const branchCount = this.reducedMotion ? 1 : 2;
    for (let branch = 0; branch < branchCount; branch += 1) {
      const anchor = points[2 + Math.floor(Math.random() * Math.max(1, points.length - 4))];
      if (!anchor) continue;
      const direction = Math.random() < 0.5 ? -1 : 1;
      const branchPoints = [{ x: anchor.x, y: anchor.y }];
      let bx = anchor.x;
      let by = anchor.y;
      const steps = 2 + Math.floor(Math.random() * 2);
      for (let step = 0; step < steps; step += 1) {
        bx += direction * (12 + Math.random() * 26);
        by += 18 + Math.random() * 24;
        branchPoints.push({ x: Math.max(20, Math.min(WIDTH - 20, bx)), y: Math.min(HEIGHT - 20, by) });
      }
      branches.push(branchPoints);
    }

    this.lightningBolt = {
      points,
      branches,
      timer: 0.32,
      life: 0.32,
      intensity: power,
      impact: { x: targetX, y: endY }
    };

    this.spawnParticles(8, {
      kind: "spark",
      x: targetX,
      y: endY,
      speedMin: 20,
      speedMax: 80,
      lifeMin: 0.2,
      lifeMax: 0.5,
      sizeMin: 1,
      sizeMax: 2.4,
      colors: ["#dcecff", "#fff6d4"],
      gravity: 60,
      drag: 1.5
    });
  }

  getVisualDebugState() {
    return {
      level: this.levelNumber,
      state: this.state,
      visualTime: this.visualTime,
      lighthouseSpin: this.lighthouseSpin,
      rainCount: this.activeRainCount,
      rainTotal: this.rainDrops?.length || 0,
      particleCount: this.particles?.length || 0,
      lightningActive: Boolean(this.lightningBolt),
      lightningFlash: this.lightningFlash,
      activation: { ...this.activationFx },
      repairing: Boolean(this.repairFx?.active),
      repairKey: this.repairFx?.key || null,
      victory: Boolean(this.victoryFx?.timer > 0),
      operational: Boolean(this.operational),
      beaconActive: Boolean(this.beaconActive),
      beamAngle: this.beaconAngle,
      reducedMotion: Boolean(this.reducedMotion),
      canvasSize: { width: WIDTH, height: HEIGHT },
      viewport: { width: canvas.clientWidth, height: canvas.clientHeight }
    };
  }

  start() {
    const selectedLevel = this.levelNumber || 1;
    try { sessionStorage.removeItem(this.inventorySaveKey || "lighthouseKeeper.activeLevel.inventory.v1"); } catch (_) {}
    this.reset();
    this.levelNumber = selectedLevel;
    const missionSettings = {
      1: { weather: "mild", duration: 900 },
      2: { weather: "storm", duration: 600 },
      3: { weather: "storm", duration: 540 },
      4: { weather: "severe", duration: 450 }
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
    GameAudio?.startGame?.(settings.weather);
  }

  configureTutorialLevel() {
    if (this.levelNumber !== 1) {
      this.tutorial.active = false;
      return;
    }

    this.player.maxHealth = 100;
    this.player.health = 100;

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

    this.player.maxHealth = 100;
    this.player.health = 100;
    this.levelDuration = 600;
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
      ["metal", 250, 390], ["metal", 410, 360], ["metal", 555, 410], ["metal", 825, 390], ["metal", 670, 330],
      ["electrical", 350, 320], ["electrical", 530, 280], ["electrical", 690, 340], ["electrical", 760, 360],
      ["mechanical", 300, 450], ["mechanical", 580, 380], ["mechanical", 720, 300], ["mechanical", 870, 400],
      ["energy", 455, 430], ["energy", 610, 260], ["energy", 760, 430], ["energy", 210, 300]
    ];

    for (const [type, x, y] of stormMaterials) {
      this.materials.push({ id: `storm-${type}-${x}-${y}`, type, x, y, radius: 12, collected: false, pulse: Math.random() * 6 });
    }
  }

  configureBrokenBeaconLevel() {
    if (this.levelNumber !== 3) return;

    this.player.maxHealth = 100;
    this.player.health = 100;
    this.levelDuration = 540;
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
    this.powerInterruptionTimer = 30;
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
      ["metal", 250, 390], ["metal", 410, 360], ["metal", 555, 410], ["metal", 825, 390], ["metal", 670, 330], ["metal", 210, 300],
      ["electrical", 350, 320], ["electrical", 530, 280], ["electrical", 690, 340], ["electrical", 860, 330], ["electrical", 760, 360], ["electrical", 470, 430], ["electrical", 300, 250],
      ["mechanical", 300, 450], ["mechanical", 580, 380], ["mechanical", 720, 300], ["mechanical", 780, 440], ["mechanical", 510, 340],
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

    this.player.maxHealth = 100;
    this.player.health = 100;
    this.levelDuration = 450;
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
      surgeDuration: 0,
      survivedSurge: false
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

    // 22 recoverable parts: enough for exact costs, but not an overwhelming pool.
    const finalMaterials = [
      ["metal", 230, 390], ["metal", 390, 355], ["metal", 560, 410], ["metal", 820, 390], ["metal", 710, 260], ["metal", 470, 400],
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
    GameAudio?.collect?.(type);
  }

  collectResource(item) {
    if (item.collected) return false;
    item.collected = true;
    this.inventory[item.type] = (this.inventory[item.type] || 0) + 1;
    this.collectionEffects.push({ x: item.x, y: item.y, type: item.type, timer: 0.75 });
    this.spawnCollectionBurst(item);
    this.playCollectionTone(item.type);
    const config = Scoring && typeof Scoring.getLevelConfig === "function"
      ? Scoring.getLevelConfig(this.levelNumber)
      : null;
    this.awardPointsOnce(`resource:${item.id}`, config ? config.resourcePoints : 0);
    this.saveLevelInventory();
    return true;
  }

  awardPointsOnce(rewardKey, points) {
    if (this.rewardLedger && !this.rewardLedger.awardOnce(rewardKey)) return false;
    this.score += Math.max(0, Math.round(Number(points) || 0));
    return true;
  }

  finalizeRun() {
    if (this.finalScoreRecorded && this.finalResult) return this.finalResult;

    const result = Scoring && typeof Scoring.evaluateRun === "function"
      ? Scoring.evaluateRun(this.levelNumber || 1, this)
      : {
        level: this.levelNumber || 1,
        score: Math.max(0, Math.round(this.score)),
        stars: 1,
        breakdown: {},
        details: {},
        objectives: []
      };

    this.finalResult = result;
    this.starRating = result.stars;
    this.score = result.score;
    this.finalScoreRecorded = true;
    return result;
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

  movePlayer(player, dx, dy) {
    if (!player) return;
    const nextX = Math.max(player.radius, Math.min(WIDTH - player.radius, player.x + dx));
    const nextY = Math.max(player.radius, Math.min(HEIGHT - player.radius, player.y + dy));

    const blockedByCircle = (x, y, centerX, centerY, radius) => {
      const separation = Math.hypot(x - centerX, y - centerY);
      return separation < player.radius + radius;
    };

    if (!blockedByCircle(nextX, player.y, this.lighthouse.x, this.lighthouse.y, this.lighthouse.radius - 8)) {
      player.x = nextX;
    }
    if (!blockedByCircle(player.x, nextY, this.lighthouse.x, this.lighthouse.y, this.lighthouse.radius - 8)) {
      player.y = nextY;
    }

    for (const component of Object.values(this.components)) {
      if (blockedByCircle(player.x, player.y, component.x, component.y, component.radius - 18)) {
        const dxFromCenter = player.x - component.x;
        const dyFromCenter = player.y - component.y;
        const distance = Math.max(1, Math.hypot(dxFromCenter, dyFromCenter));
        player.x = component.x + (dxFromCenter / distance) * (player.radius + component.radius - 18);
        player.y = component.y + (dyFromCenter / distance) * (player.radius + component.radius - 18);
      }
    }
  }

  takeDamage(amount, sourceX = this.player.x, sourceY = this.player.y, knockbackForce = 150) {
    const p = this.player;
    if (p.invulnerable > 0 || this.state !== GameState.PLAYING) return false;

    p.health = Math.max(0, p.health - Math.max(0, Math.round(amount)));
    p.invulnerable = 0.85;
    p.hitCooldown = 0.85;
    p.damageFlash = 0.28;

    const dx = p.x - sourceX;
    const dy = p.y - sourceY;
    const distance = Math.max(1, Math.hypot(dx, dy));
    p.knockbackX = (dx / distance) * knockbackForce;
    p.knockbackY = (dy / distance) * knockbackForce;

    if (p.health <= 0) {
      p.health = 0;
      this.state = GameState.LOSE;
    }
    return true;
  }

  togglePause() {
    if (this.state === GameState.PLAYING) {
      this.pause();
    } else if (this.state === GameState.PAUSED) {
      this.resume();
    }
  }

  pause() {
    if (this.state !== GameState.PLAYING) return;
    this.state = GameState.PAUSED;
    this.lastTime = performance.now();
    keys.clear();
    this._repairing = false;
    this._repairKey = null;
    this.repairFx.active = false;
    this.__beaconSoundOn = false;
    GameAudio?.repairStop?.();
    GameAudio?.beaconStop?.();
    GameAudio?.pause?.();
  }

  resume() {
    if (this.state !== GameState.PAUSED) return;
    this.lastTime = performance.now();
    keys.clear();
    this.state = GameState.PLAYING;
    GameAudio?.resume?.();
  }

  endGame(reason = "health") {
    if (this.state === GameState.LOSE || this.state === GameState.WIN) return;
    if (reason === "timer") {
      this.elapsed = Math.max(this.elapsed, this.levelDuration);
    } else {
      this.player.health = 0;
    }
    this.state = GameState.LOSE;
    keys.clear();
    this._repairing = false;
    this._repairKey = null;
    this.repairFx.active = false;
    this.__beaconSoundOn = false;
    GameAudio?.repairStop?.();
    GameAudio?.beaconStop?.();
    GameAudio?.gameOver?.();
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
    if (this.elapsed >= this.levelDuration) {
      this.endGame("timer");
      return;
    }

    this.updatePlayerProtection(dt);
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

    if (p.moving && Math.hypot(p.vx, p.vy) > 20) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        GameAudio?.footstep?.();
        this.spawnParticles(2, {
          kind: "dust",
          x: p.x + (Math.random() - 0.5) * 10,
          y: p.y + 14,
          angle: Math.PI / 2,
          spread: 1.2,
          speedMin: 6,
          speedMax: 22,
          lifeMin: 0.24,
          lifeMax: 0.42,
          sizeMin: 2,
          sizeMax: 4,
          colors: ["rgba(190, 205, 190, 0.5)", "rgba(150, 180, 175, 0.35)"],
          drag: 2.4
        });
        this.footstepTimer = 0.3 + Math.random() * 0.06;
      }
    } else {
      this.footstepTimer = 0.14;
    }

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

    if (keys.has("Space") &&
        this.components.generator.repaired &&
        this.components.mechanism.repaired &&
        this.components.panel.repaired &&
        level3PowerReady &&
        finalPowerReady) {
      this.beaconCharge = Math.min(100, this.beaconCharge + dt * 28);
    } else {
      this.beaconCharge = Math.max(0, this.beaconCharge - dt * 16);
    }
    if (this.beaconActive && !this.__beaconSoundOn) {
      this.__beaconSoundOn = true;
      GameAudio?.beaconStart?.();
    } else if (!this.beaconActive && this.__beaconSoundOn) {
      this.__beaconSoundOn = false;
      GameAudio?.beaconStop?.();
    }

    for (const material of this.materials) {
      material.pulse += dt * 2;
      if (!material.collected && Math.hypot(p.x - material.x, p.y - material.y) < p.radius + material.radius) {
        this.collectResource(material);
        if (this.tutorial.active) this.tutorial.collected = true;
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
          this.tutorial.activated = true;
          this.finalizeRun();
          if (this.__beaconSoundOn) {
            this.__beaconSoundOn = false;
            GameAudio?.beaconStop?.();
          }
          GameAudio?.lighthouseActivated?.();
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
    let repairing = false;
    let repairingKey = null;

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
            const repairRate = this.levelNumber === 1 ? 34 : this.levelNumber === 2 ? 28 : this.levelNumber === 3 ? 24 : 22;
            repairing = true;
            repairingKey = key;
            component.progress = Math.min(100, component.progress + dt * repairRate);
            if (component.progress >= 100) {
              if (this.consumeResources(this.materialRequirements[key])) {
                component.repaired = true;
                component.active = true;
                repairing = false;
                GameAudio?.repairComplete?.();
                const config = Scoring && typeof Scoring.getLevelConfig === "function"
                  ? Scoring.getLevelConfig(this.levelNumber)
                  : null;
                this.awardPointsOnce(
                  `component:${key}`,
                  config ? config.componentPoints[key] : 0
                );
              } else {
                component.progress = 96;
              }
            }
          }
        }
      }
    }

    if (repairing) GameAudio?.repairStart?.();
    else GameAudio?.repairStop?.();

    this._repairing = repairing;
    this._repairKey = repairing ? repairingKey : null;
    this.ePressed = false;
  }

  setWeather(name) {
    if (!this.weatherPresets[name]) return;
    this.weather = { ...this.weatherPresets[name] };
    GameAudio?.setWeather?.(name);
  }

  updateWeather(dt) {
    this.nextLightning -= dt;

    if (this.nextLightning <= 0) {
      if (Math.random() < this.weather.lightningChance) {
        this.triggerLightningStrike(
          270 + Math.random() * 520,
          250 + Math.random() * 130,
          this.weather.intensity
        );
        GameAudio?.lightning?.(this.weather.intensity);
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
            : 2.2;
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
          this.triggerLightningStrike(hazard.lightning.x, hazard.lightning.y, 1);
          GameAudio?.lightning?.(1);
        } else {
          hazard.lightning.phase = "warning";
          hazard.lightning.phaseTimer = 2.4;
          if (Array.isArray(hazard.lightning.points) && hazard.lightning.points.length) {
            const levelPoints = hazard.lightning.points;
            hazard.lightning.pointIndex = ((hazard.lightning.pointIndex || 0) + 1) % levelPoints.length;
            let [nextX, nextY] = levelPoints[hazard.lightning.pointIndex];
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

  render() {
    this.drawWorld();

    if (this.state === GameState.MENU) this.drawPanel("LIGHTHOUSE KEEPER", "Explore the island, gather repair materials, and restore the lighthouse.", "PRESS ENTER TO BEGIN");
    if (this.state === GameState.PAUSED) this.drawPanel("PAUSED", "The sea waits in silence.", "PRESS P OR ESC TO RESUME");
    if (this.state === GameState.WIN) {
      const remaining = Math.max(0, Math.ceil(this.levelDuration - this.elapsed));
      const result = this.finalResult || (Scoring ? Scoring.evaluateRun(this.levelNumber || 1, this : null);
      const stars = result ? result.stars : this.starRating || 1;
      const levelName = this.levelNumber === 3
        ? "The Broken Beacon"
        : this.levelNumber === 2
          ? "Storm Approaches"
          : this.levelNumber === 1
            ? "First Light"
            : "The Final Storm";
      const starText = stars === 3 ? "★★★" : stars === 2 ? "★★☆" : "★☆☆";
      const scoreText = result ? `  •  ${result.score.toLocaleString()} pts` : "";
      this.drawPanel(
        "THE LIGHT IS RESTORED",
        `${levelName} complete  •  ${starText}  •  ${remaining}s remaining${scoreText}`,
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
    this.ensureSceneLayers();
    ctx.drawImage(this._layers.sky, 0, 0);

    this.drawStormGlow();
    this.drawClouds();
    this.drawMoon();
    this.drawOcean();
    ctx.drawImage(this._layers.land, 0, 0);
    this.drawShore();

    this.drawLighthouse();
    this.drawLighthouseIllumination();
    this.drawComponentStations();

    if (this.beaconActive) {
      ctx.save();
      ctx.translate(this.player.x, this.player.y);
      ctx.rotate(this.beaconAngle);
      const beam = ctx.createLinearGradient(0, 0, 270, 0);
      beam.addColorStop(0, "rgba(255, 235, 168, 0.56)");
      beam.addColorStop(0.7, "rgba(255, 235, 168, 0.2)");
      beam.addColorStop(1, "rgba(255, 235, 168, 0)");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(270, -44);
      ctx.lineTo(270, 44);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }

    for (const material of this.materials) {
      if (!material.collected) this.drawMaterial(material);
    }
    this.drawCollectionEffects();
    this.drawParticles();
    for (const fog of this.foglings) this.drawFogling(fog);
    this.drawKeeper();
    this.drawRain();
    this.drawHazards();
    this.drawVictoryEffects();
  }

  ensureSceneLayers() {
    if (!this._layers) this._layers = { sky: null, land: null };
    const makeLayer = () => {
      const layer = document.createElement("canvas");
      layer.width = WIDTH;
      layer.height = HEIGHT;
      return layer;
    };

    if (!this._layers.sky) {
      const layer = makeLayer();
      const target = layer.getContext("2d");
      const sky = target.createLinearGradient(0, 0, 0, HEIGHT);
      sky.addColorStop(0, "#09182c");
      sky.addColorStop(0.52, "#1b4058");
      sky.addColorStop(0.82, "#4a6671");
      sky.addColorStop(1, "#071722");
      target.fillStyle = sky;
      target.fillRect(0, 0, WIDTH, HEIGHT);
      this.drawDistantIslands(target);
      this._layers.sky = layer;
    }

    if (!this._layers.land) {
      const layer = makeLayer();
      const target = layer.getContext("2d");
      this.drawLandmass(target);
      this.drawEnvironmentalDetails(target);
      this._layers.land = layer;
    }
  }

  drawLandmass(target = ctx) {
    target.fillStyle = "#153c38";
    target.beginPath();
    target.moveTo(0, 350);
    target.bezierCurveTo(125, 290, 265, 350, 410, 313);
    target.bezierCurveTo(590, 270, 770, 333, 960, 286);
    target.lineTo(960, HEIGHT);
    target.lineTo(0, HEIGHT);
    target.closePath();
    target.fill();

    target.fillStyle = "#47705a";
    target.beginPath();
    target.ellipse(520, 390, 470, 145, -0.02, 0, Math.PI * 2);
    target.fill();

    const moss = target.createLinearGradient(50, 260, 920, 500);
    moss.addColorStop(0, "#365a48");
    moss.addColorStop(0.5, "#668168");
    moss.addColorStop(1, "#37584a");
    target.fillStyle = moss;
    target.beginPath();
    target.ellipse(520, 405, 430, 115, -0.02, 0, Math.PI * 2);
    target.fill();

    target.fillStyle = "rgba(214, 225, 196, 0.08)";
    target.beginPath();
    target.ellipse(470, 360, 300, 42, -0.06, 0, Math.PI * 2);
    target.fill();
  }

  drawStormGlow() {
    const intensity = this.weather?.intensity ?? 0.5;
    const glow = ctx.createRadialGradient(560, 150, 20, 560, 150, 285);
    glow.addColorStop(0, `rgba(157, 194, 198, ${0.12 + intensity * 0.07})`);
    glow.addColorStop(0.62, `rgba(120, 170, 185, ${0.04 + intensity * 0.04})`);
    glow.addColorStop(1, "rgba(157, 194, 198, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(255, 0, 610, 360);

    const haze = ctx.createLinearGradient(0, 232, 0, 342);
    haze.addColorStop(0, "rgba(120, 160, 170, 0)");
    haze.addColorStop(0.7, `rgba(150, 190, 195, ${0.04 + intensity * 0.05})`);
    haze.addColorStop(1, "rgba(30, 60, 76, 0)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 232, WIDTH, 110);

    if (this.lightningFlash > 0) {
      ctx.fillStyle = `rgba(190, 215, 240, ${this.lightningFlash * 0.06})`;
      ctx.fillRect(0, 0, WIDTH, 342);
    }
  }

  drawClouds() {
    const intensity = this.weather?.intensity ?? 0.5;
    const time = this.visualTime || 0;
    const shadow = `rgba(7, 19, 32, ${0.5 + intensity * 0.24})`;
    const body = `rgba(17, 36, 55, ${0.62 + intensity * 0.22})`;
    const rim = `rgba(146, 181, 196, ${0.06 + intensity * 0.08 + this.lightningFlash * 0.12})`;

    const clouds = [
      { x: 20, y: 96, size: 180, speed: 8 },
      { x: 300, y: 58, size: 150, speed: 11 },
      { x: 590, y: 106, size: 176, speed: 6.5 },
      { x: 880, y: 50, size: 200, speed: 9.5 },
      { x: 1140, y: 122, size: 166, speed: 7.4 }
    ];

    const traceCloud = (x, y, size) => {
      ctx.beginPath();
      ctx.arc(x, y, size * 0.27, Math.PI, 0);
      ctx.arc(x + size * 0.3, y - size * 0.12, size * 0.38, Math.PI, 0);
      ctx.arc(x + size * 0.64, y - size * 0.02, size * 0.33, Math.PI, 0);
      ctx.arc(x + size * 0.94, y + size * 0.03, size * 0.24, Math.PI, 0);
      ctx.lineTo(x + size * 0.94, y + size * 0.18);
      ctx.lineTo(x, y + size * 0.18);
      ctx.closePath();
    };

    const span = WIDTH + 440;
    const weatherSpeed = (this.weather?.cloudSpeed ?? 12) / 12;
    ctx.save();
    for (const cloud of clouds) {
      const drift = (cloud.x + time * cloud.speed * 4 * weatherSpeed) % span;
      const x = drift - 220;
      ctx.fillStyle = shadow;
      traceCloud(x, cloud.y + 7, cloud.size);
      ctx.fill();
      ctx.fillStyle = body;
      traceCloud(x, cloud.y, cloud.size);
      ctx.fill();
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x + cloud.size * 0.3, cloud.y - cloud.size * 0.12, cloud.size * 0.38, Math.PI * 1.08, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = "rgba(8, 23, 38, 0.32)";
    ctx.fillRect(0, 150, WIDTH, 3);
  }

  drawMoon() {
    ctx.save();
    ctx.globalAlpha = 0.76;
    const halo = ctx.createRadialGradient(795, 96, 18, 795, 96, 92);
    halo.addColorStop(0, "rgba(213, 233, 224, 0.26)");
    halo.addColorStop(1, "rgba(175, 207, 209, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(700, 0, 190, 190);

    ctx.fillStyle = "#d8e7df";
    ctx.shadowColor = "#afcfd1";
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(795, 96, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#b1c7c5";
    ctx.beginPath();
    ctx.arc(805, 88, 7, 0, Math.PI * 2);
    ctx.arc(782, 104, 5, 0, Math.PI * 2);
    ctx.arc(800, 110, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawDistantIslands(target = ctx) {
    target.fillStyle = "#0d2a3c";
    target.beginPath();
    target.moveTo(20, 290);
    target.quadraticCurveTo(85, 228, 150, 290);
    target.quadraticCurveTo(205, 268, 260, 305);
    target.lineTo(260, 350);
    target.lineTo(20, 350);
    target.closePath();
    target.fill();

    target.fillStyle = "#113044";
    target.beginPath();
    target.moveTo(730, 300);
    target.quadraticCurveTo(790, 248, 850, 300);
    target.quadraticCurveTo(910, 278, 950, 315);
    target.lineTo(950, 350);
    target.lineTo(730, 350);
    target.closePath();
    target.fill();

    target.fillStyle = "rgba(7, 20, 31, 0.7)";
    target.fillRect(70, 270, 4, 25);
    target.beginPath();
    target.moveTo(72, 270);
    target.lineTo(93, 282);
    target.lineTo(72, 288);
    target.closePath();
    target.fill();

    target.strokeStyle = "rgba(120, 160, 170, 0.16)";
    target.lineWidth = 1;
    target.beginPath();
    target.moveTo(20, 291);
    target.quadraticCurveTo(85, 232, 150, 291);
    target.moveTo(730, 301);
    target.quadraticCurveTo(790, 252, 850, 301);
    target.stroke();
  }

  drawOcean() {
    const intensity = this.weather?.intensity ?? 0.4;
    const time = this.visualTime || 0;
    const sea = ctx.createLinearGradient(0, 300, 0, HEIGHT);
    sea.addColorStop(0, "#1a5062");
    sea.addColorStop(0.45, "#103d4f");
    sea.addColorStop(1, "#061320");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 318, WIDTH, HEIGHT - 318);

    // Deep swells give the surface volume without adding heavy geometry.
    for (let band = 0; band < 3; band += 1) {
      const baseY = 358 + band * 46;
      const amplitude = 5 + band * 2 + intensity * 4;
      const speed = 0.7 + band * 0.16;
      const swell = ctx.createLinearGradient(0, baseY - 16, 0, baseY + 34);
      swell.addColorStop(0, `rgba(96, 158, 168, ${0.1 - band * 0.02})`);
      swell.addColorStop(1, "rgba(8, 28, 42, 0)");
      ctx.fillStyle = swell;
      ctx.beginPath();
      ctx.moveTo(-30, baseY);
      for (let x = -30; x <= WIDTH + 40; x += 26) {
        const y = baseY
          + Math.sin(x * 0.017 + time * speed + band) * amplitude
          + Math.sin(x * 0.006 - time * speed * 0.6) * amplitude * 0.55;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(WIDTH + 40, HEIGHT);
      ctx.lineTo(-30, HEIGHT);
      ctx.closePath();
      ctx.fill();
    }

    // Moon shimmer.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let index = 0; index < 9; index += 1) {
      const y = 328 + index * 18;
      const wobble = Math.sin(time * 1.25 + index * 0.9) * 12;
      const width = Math.max(8, 52 - index * 4 + Math.sin(time * 1.8 + index) * 8);
      ctx.fillStyle = `rgba(206, 226, 220, ${0.12 - index * 0.009})`;
      ctx.fillRect(795 + wobble - width / 2, y, width, 1.4);
    }
    ctx.restore();

    // Drifting wave crests.
    ctx.lineWidth = 1.7;
    for (let row = 0; row < 9; row += 1) {
      const y = 332 + row * 18;
      const amplitude = 2.4 + intensity * 4 + row * 0.15;
      const alpha = Math.max(0.04, 0.26 - row * 0.02) * (0.7 + intensity * 0.55);
      ctx.strokeStyle = `rgba(158, 202, 206, ${alpha})`;
      ctx.beginPath();
      for (let x = -24; x < WIDTH + 30; x += 28) {
        const wave = Math.sin(
          x * 0.033 + time * (1.1 + row * 0.07 + intensity) + row * 1.3
        ) * amplitude;
        if (x === -24) ctx.moveTo(x, y + wave);
        else ctx.quadraticCurveTo(x - 14, y - amplitude * 0.7 + wave, x, y + wave);
      }
      ctx.stroke();
    }

    // Sparse whitecaps keep the water lively but stay out of the gameplay layer.
    for (let index = 0; index < 6; index += 1) {
      const travel = (time * (11 + index * 2.4) + index * 173) % (WIDTH + 160);
      const x = travel - 80;
      const y = 366 + (index % 4) * 27 + Math.sin(time * 1.4 + index) * 3;
      const width = 14 + (index % 3) * 9;
      ctx.strokeStyle = `rgba(210, 235, 232, ${0.12 + intensity * 0.16})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x - width, y);
      ctx.quadraticCurveTo(x, y - 4, x + width, y);
      ctx.stroke();
    }
  }

  drawShore() {
    const time = this.visualTime || 0;
    const intensity = this.weather?.intensity ?? 0.4;
    ctx.save();
    ctx.strokeStyle = `rgba(188, 216, 207, ${0.38 + intensity * 0.2})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(520, 405, 450, 128, -0.02, 0, Math.PI * 2);
    ctx.stroke();

    for (let ring = 0; ring < 5; ring += 1) {
      const pulse = Math.sin(time * (1.1 + ring * 0.16) - ring * 0.9);
      ctx.strokeStyle = `rgba(91, 177, 178, ${0.2 - ring * 0.026})`;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.ellipse(
        520,
        405,
        452 + ring * 15 + pulse * 5,
        130 + ring * 12 + pulse * 3,
        -0.02,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    ctx.strokeStyle = `rgba(224, 240, 232, ${0.16 + Math.sin(time * 1.6) * 0.05})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(520, 405, 462 + Math.sin(time * 0.9) * 4, 138, -0.02, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawEnvironmentalDetails(target = ctx) {
    const rocks = [[95, 365, 22], [205, 330, 16], [275, 455, 19], [635, 455, 24], [885, 390, 18], [745, 295, 14]];
    for (const [x, y, r] of rocks) {
      target.fillStyle = "rgba(10, 28, 31, 0.35)";
      target.beginPath();
      target.ellipse(x + r * 0.18, y + r * 0.62, r * 0.95, r * 0.32, 0, 0, Math.PI * 2);
      target.fill();

      target.fillStyle = "#23383a";
      target.beginPath();
      target.moveTo(x - r, y + r * 0.5);
      target.lineTo(x - r * 0.55, y - r * 0.65);
      target.lineTo(x + r * 0.45, y - r);
      target.lineTo(x + r, y + r * 0.2);
      target.lineTo(x + r * 0.25, y + r * 0.65);
      target.closePath();
      target.fill();
      target.fillStyle = "rgba(174, 190, 169, 0.32)";
      target.beginPath();
      target.moveTo(x - r * 0.5, y - r * 0.5);
      target.lineTo(x + r * 0.35, y - r * 0.75);
      target.lineTo(x - r * 0.05, y - r * 0.15);
      target.closePath();
      target.fill();
    }

    const grass = [[150, 400], [230, 280], [360, 310], [575, 300], [690, 390], [830, 440]];
    for (const [x, y] of grass) {
      target.strokeStyle = "rgba(120, 145, 106, 0.9)";
      target.lineWidth = 3;
      for (let i = -2; i <= 2; i++) {
        target.beginPath();
        target.moveTo(x, y + 8);
        target.quadraticCurveTo(x + i * 5, y - 8, x + i * 7, y - 17);
        target.stroke();
      }
    }
  }

  drawRain() {
    const intensity = this.weather?.intensity ?? 0.4;
    const count = Math.min(this.activeRainCount || 0, this.rainDrops?.length || 0);
    if (count > 0) {
      const wind = this.weather?.wind ?? 20;
      const alpha = 0.1 + intensity * 0.18;
      const baseLength = 0.7 + intensity * 0.65;

      const drawLayer = (near) => {
        ctx.beginPath();
        for (let index = 0; index < count; index += 1) {
          const drop = this.rainDrops[index];
          if ((drop.depth > 0.85) !== near) continue;
          const length = drop.length * baseLength * (near ? 1.2 : 0.85);
          const slant = wind * 0.0062 * drop.depth * length;
          ctx.moveTo(drop.x, drop.y);
          ctx.lineTo(drop.x - slant, drop.y + length);
        }
        ctx.strokeStyle = `rgba(189, 219, 226, ${near ? alpha + 0.05 : alpha * 0.6})`;
        ctx.lineWidth = near ? 1.15 + intensity * 0.55 : 0.7 + intensity * 0.3;
        ctx.stroke();
      };

      ctx.save();
      ctx.lineCap = "round";
      drawLayer(false);
      drawLayer(true);
      ctx.restore();
    }

    if (this.thunderPulse > 0) {
      ctx.fillStyle = `rgba(120, 155, 174, ${this.thunderPulse * 0.035})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    if (this.lightningFlash > 0) {
      ctx.fillStyle = `rgba(220, 235, 255, ${this.lightningFlash * 0.2})`;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    this.drawLightning();
  }

  drawLightning() {
    const bolt = this.lightningBolt;
    if (!bolt) return;
    const fade = Math.max(0, bolt.timer / bolt.life);
    const flicker = fade * (0.72 + Math.random() * 0.28);

    const trace = (points, width, color, blur = 0) => {
      if (!points || points.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) {
        ctx.lineTo(points[index].x, points[index].y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.shadowColor = blur ? "#dcecff" : "transparent";
      ctx.shadowBlur = blur;
      ctx.stroke();
    };

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = flicker;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const branch of bolt.branches) {
      trace(branch, 1.5, "rgba(196, 224, 255, 0.72)", 5);
    }
    trace(bolt.points, 5, `rgba(180, 216, 255, ${0.22 + bolt.intensity * 0.2})`, 18);
    trace(bolt.points, 2.6, "#eaf4ff", 12);
    trace(bolt.points, 1.1, "#ffffff", 0);

    if (bolt.impact) {
      const radius = 42 + bolt.intensity * 42;
      const glow = ctx.createRadialGradient(bolt.impact.x, bolt.impact.y, 0, bolt.impact.x, bolt.impact.y, radius);
      glow.addColorStop(0, `rgba(226, 241, 255, ${0.3 * fade})`);
      glow.addColorStop(1, "rgba(180, 214, 255, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(bolt.impact.x, bolt.impact.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawParticles() {
    const particles = this.particles;
    if (!particles || particles.length === 0) return;

    const drawPass = (glow) => {
      for (const particle of particles) {
        const isGlow = particle.kind === "spark" || particle.kind === "ember";
        if (isGlow !== glow) continue;
        const ratio = Math.max(0, Math.min(1, particle.life / particle.maxLife));
        ctx.globalAlpha = particle.kind === "dust" ? ratio * 0.42 : ratio;
        ctx.fillStyle = particle.color;
        ctx.strokeStyle = particle.color;

        if (particle.kind === "spark") {
          const speed = Math.hypot(particle.vx, particle.vy) || 1;
          const length = Math.min(9, 2 + speed * 0.035);
          const nx = particle.vx / speed;
          const ny = particle.vy / speed;
          ctx.lineWidth = Math.max(0.6, particle.size * 0.6);
          ctx.beginPath();
          ctx.moveTo(particle.x - nx * length, particle.y - ny * length);
          ctx.lineTo(particle.x, particle.y);
          ctx.stroke();
        } else if (particle.kind === "splash") {
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(particle.x, particle.y);
          ctx.lineTo(particle.x - particle.vx * 0.018, particle.y - Math.abs(particle.vy) * 0.025);
          ctx.stroke();
        } else if (particle.kind === "ember") {
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, Math.max(0.4, particle.size * (0.45 + ratio * 0.7)), 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(particle.x, particle.y, Math.max(0.5, particle.size * (1.4 - ratio * 0.4)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    ctx.save();
    drawPass(false);
    ctx.globalCompositeOperation = "lighter";
    drawPass(true);
    ctx.restore();
  }

  drawLighthouse() {
    const x = this.lighthouse.x;
    const y = this.lighthouse.y;

    ctx.save();

    ctx.fillStyle = "rgba(4, 14, 20, 0.32)";
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 79, 72, 12, 0, 0, Math.PI * 2);
    ctx.fill();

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

    const towerReady =
      this.components.generator.active &&
      this.components.mechanism.active &&
      this.components.panel.active;
    let towerWarmth = towerReady ? 1 : 0.3;
    if (this.levelNumber === 3 && this.powerState === "interrupted") {
      towerWarmth *= 0.3 + Math.abs(Math.sin(this.visualTime * 14)) * 0.7;
    } else if (this.levelNumber === 3 && this.powerState === "warning") {
      towerWarmth *= 0.6 + Math.abs(Math.sin(this.visualTime * 6)) * 0.4;
    }

    ctx.fillStyle = `rgba(255, 208, 119, ${0.14 + towerWarmth * 0.3})`;
    ctx.fillRect(x - 4, y + 46, 8, 12);
    for (const [windowX, windowY] of [[x - 14, y + 33], [x + 14, y + 33], [x - 14, y - 9], [x + 14, y - 9]]) {
      ctx.fillStyle = `rgba(255, 212, 132, ${0.05 + towerWarmth * 0.28})`;
      ctx.fillRect(windowX - 2.5, windowY, 5, 8);
    }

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

    const glass = ctx.createLinearGradient(x - 18, y - 59, x + 18, y - 43);
    glass.addColorStop(0, `rgba(255, 236, 178, ${0.14 + towerWarmth * 0.34})`);
    glass.addColorStop(1, `rgba(214, 210, 160, ${0.08 + towerWarmth * 0.22})`);
    ctx.fillStyle = glass;
    ctx.fillRect(x - 18, y - 59, 36, 16);

    const lampX = x + Math.cos(this.lighthouseSpin * 2) * 9;
    const lampRadius = 3.2 + Math.sin(this.lighthouseSpin * 3) * 0.8;
    ctx.shadowColor = "rgba(255, 224, 145, 0.9)";
    ctx.shadowBlur = towerReady ? 24 : 8;
    ctx.fillStyle = towerReady ? WARM_LIGHT : "#c8bd86";
    ctx.beginPath();
    ctx.arc(lampX, y - 51, lampRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.4 + towerWarmth * 0.45})`;
    ctx.beginPath();
    ctx.arc(lampX, y - 51, lampRadius * 0.45, 0, Math.PI * 2);
    ctx.fill();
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

  drawLighthouseIllumination() {
    const x = this.lighthouse.x;
    const y = this.lighthouse.y - 51;
    const ready =
      this.components.generator.active &&
      this.components.mechanism.active &&
      this.components.panel.active;
    const operational = Boolean(this.operational);
    if (!ready && !operational && this.activationFx.lighthouse <= 0) return;

    let strength = operational ? 1 : ready ? 0.42 : 0;
    if (this.levelNumber === 3 && this.powerState === "interrupted") {
      strength *= 0.3 + Math.abs(Math.sin(this.visualTime * 14)) * 0.7;
    } else if (this.levelNumber === 3 && this.powerState === "warning") {
      strength *= 0.6 + Math.abs(Math.sin(this.visualTime * 6)) * 0.4;
    }
    const activation = this.activationFx.lighthouse || 0;
    strength = Math.min(1.2, strength + activation * 0.55);
    if (strength <= 0.02) return;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    const pool = ctx.createRadialGradient(x, this.lighthouse.y + 48, 4, x, this.lighthouse.y + 48, 130);
    pool.addColorStop(0, `rgba(255, 226, 150, ${0.12 * strength})`);
    pool.addColorStop(1, "rgba(255, 226, 150, 0)");
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.ellipse(x, this.lighthouse.y + 48, 130, 32, 0, 0, Math.PI * 2);
    ctx.fill();

    const halo = ctx.createRadialGradient(x, y, 3, x, y, 78);
    halo.addColorStop(0, `rgba(255, 241, 184, ${0.34 * strength})`);
    halo.addColorStop(0.5, `rgba(255, 225, 145, ${0.14 * strength})`);
    halo.addColorStop(1, "rgba(255, 225, 145, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 78, 0, Math.PI * 2);
    ctx.fill();

    if (operational) {
      for (const offset of [0, Math.PI]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(this.lighthouseSpin + offset);
        const beam = ctx.createLinearGradient(0, 0, 520, 0);
        beam.addColorStop(0, `rgba(255, 238, 170, ${0.26 * strength})`);
        beam.addColorStop(0.6, `rgba(255, 238, 170, ${0.12 * strength})`);
        beam.addColorStop(1, "rgba(255, 238, 170, 0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(520, -72);
        ctx.lineTo(520, 72);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (activation > 0) {
      const progress = 1 - activation / 1.5;
      ctx.strokeStyle = `rgba(255, 235, 170, ${activation * 0.45})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, 24 + progress * 125, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (operational && this.levelNumber === 2) {
      ctx.strokeStyle = "rgba(166, 225, 232, 0.55)";
      ctx.lineWidth = 3;
      for (let ring = 0; ring < 3; ring += 1) {
        const start = this.visualTime * (1.1 + ring * 0.18);
        ctx.beginPath();
        ctx.arc(x, y, 54 + ring * 18 + Math.sin(this.visualTime * 3 + ring) * 5, start, start + 1.1);
        ctx.stroke();
      }
      for (let spark = 0; spark < 10; spark += 1) {
        const angle = spark * Math.PI / 5 + this.visualTime * 1.6;
        const radius = 72 + (spark % 3) * 13;
        ctx.fillStyle = spark % 2 ? "#fff1a3" : "#8ed4dc";
        ctx.beginPath();
        ctx.arc(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  drawComponentStations() {
    const stations = [
      { key: "generator", type: "generator" },
      { key: "mechanism", type: "mechanism" },
      { key: "panel", type: "panel" }
    ];
    const time = this.visualTime || 0;

    for (const station of stations) {
      const component = this.components[station.key];
      const nearby = this.activeComponent === station.key;
      const repairing = this.repairFx.active && this.repairFx.key === station.key;
      const activation = this.activationFx[station.key] || 0;
      const shake = repairing ? Math.sin(time * 38) * 1.1 : 0;

      ctx.save();
      ctx.translate(component.x + shake, component.y + (repairing ? Math.sin(time * 31) * 0.7 : 0));

      ctx.fillStyle = "rgba(4, 14, 20, 0.24)";
      ctx.beginPath();
      ctx.ellipse(0, 27, 32, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      if (activation > 0) {
        const progress = 1 - activation / 1.25;
        ctx.strokeStyle = `rgba(255, 235, 170, ${Math.max(0, activation) * 0.55})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22 + progress * 78, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (component.repaired) {
        const idlePulse = 0.28 + Math.sin(time * 2.4 + station.key.length) * 0.1;
        ctx.strokeStyle = `rgba(180, 234, 196, ${idlePulse})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, component.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = nearby ? "rgba(255, 224, 143, 0.94)" : "rgba(166, 202, 198, 0.34)";
      ctx.lineWidth = nearby ? 3 : 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, component.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (nearby && repairing) {
        ctx.strokeStyle = "rgba(255, 235, 170, 0.7)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, component.radius - 5, time * 4, time * 4 + 1.1);
        ctx.stroke();
      }

      if (station.type === "generator") {
        const body = ctx.createLinearGradient(-24, -18, 24, 18);
        body.addColorStop(0, component.repaired ? "#5c9275" : "#5b4f51");
        body.addColorStop(1, component.repaired ? "#376c55" : "#3c3235");
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.roundRect(-24, -18, 48, 36, 5);
        ctx.fill();

        ctx.fillStyle = component.repaired ? "#76c997" : "#7a6662";
        ctx.beginPath();
        ctx.arc(-8, 0, 8, 0, Math.PI * 2);
        ctx.arc(10, 0, 8, 0, Math.PI * 2);
        ctx.fill();

        const rotorAngle = time * (component.repaired ? (activation > 0 ? 18 : 7) : 0);
        ctx.strokeStyle = component.repaired ? "#204c3b" : "#2a2426";
        ctx.lineWidth = 2;
        for (const rotorX of [-8, 10]) {
          ctx.beginPath();
          for (let spoke = 0; spoke < 3; spoke += 1) {
            const angle = rotorAngle + spoke * Math.PI * 2 / 3;
            ctx.moveTo(rotorX, 0);
            ctx.lineTo(rotorX + Math.cos(angle) * 6, Math.sin(angle) * 6);
          }
          ctx.stroke();
        }

        if (component.repaired || activation > 0) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = `rgba(164, 238, 194, ${0.24 + activation * 0.4})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-14, -15);
          for (let step = 1; step <= 5; step += 1) {
            const t = step / 5;
            ctx.lineTo(-14 + t * 28, -15 + Math.sin(time * 22 + step * 2.4) * 5);
          }
          ctx.stroke();
          ctx.restore();
        }
      } else if (station.type === "mechanism") {
        const gearAngle = time * (component.repaired ? (activation > 0 ? 8 : 2.1) : 0.15);
        ctx.save();
        ctx.rotate(gearAngle);
        ctx.fillStyle = component.repaired ? "#d9c66f" : "#596268";
        ctx.beginPath();
        for (let tooth = 0; tooth < 10; tooth += 1) {
          const angle = tooth * Math.PI / 5;
          const inner = 15;
          const outer = 20;
          ctx.lineTo(Math.cos(angle - 0.12) * inner, Math.sin(angle - 0.12) * inner);
          ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
          ctx.lineTo(Math.cos(angle + 0.12) * inner, Math.sin(angle + 0.12) * inner);
        }
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = component.repaired ? "#8f7f3f" : "#3b4449";
        ctx.beginPath();
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = component.repaired ? "#fff2a6" : "#788288";
        ctx.beginPath();
        ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = component.repaired ? "rgba(255, 242, 166, 0.6)" : "rgba(38, 56, 61, 0.8)";
        ctx.lineWidth = 2;
        for (let spoke = 0; spoke < 3; spoke += 1) {
          const angle = gearAngle + spoke * Math.PI * 2 / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * 8, Math.sin(angle) * 8);
          ctx.lineTo(Math.cos(angle) * 15, Math.sin(angle) * 15);
          ctx.stroke();
        }
      } else {
        const body = ctx.createLinearGradient(-22, -20, 22, 20);
        body.addColorStop(0, component.repaired ? "#4b8a70" : "#565c60");
        body.addColorStop(1, component.repaired ? "#2f6550" : "#3b4043");
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.roundRect(-22, -20, 44, 40, 4);
        ctx.fill();

        ctx.fillStyle = component.repaired ? "#86df9c" : "#777d78";
        ctx.fillRect(-14, -12, 28, 8);
        if (component.repaired) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.strokeStyle = "rgba(168, 246, 194, 0.6)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          for (let point = 0; point < 12; point += 1) {
            const px = -13 + point * 2.3;
            const py = -8 + Math.sin(time * 7 + point * 0.8) * 2.4;
            if (point === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }

        for (let index = 0; index < 5; index += 1) {
          const lightOn = component.repaired
            ? (Math.sin(time * 4 + index * 1.3) > -0.35)
            : index % 2 === 0;
          ctx.fillStyle = component.repaired
            ? (lightOn ? "#b8efc1" : "#4d7a5b")
            : "#b15e54";
          ctx.beginPath();
          ctx.arc(-8 + index * 4.2, 9, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!component.repaired) {
        const progressPulse = repairing ? 0.85 + Math.sin(time * 12) * 0.15 : 0.72;
        ctx.strokeStyle = `rgba(60, 48, 36, ${progressPulse})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, component.radius + 12, 17, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(229, 182, 109, ${progressPulse})`;
        ctx.lineWidth = 4;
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
    const color = RESOURCE_COLORS[material.type] || "#dce9e4";
    const bob = Math.sin(material.pulse) * 2.2;
    const pulse = 0.82 + Math.sin(material.pulse * 1.7) * 0.14;

    ctx.save();
    ctx.fillStyle = "rgba(4, 14, 20, 0.2)";
    ctx.beginPath();
    ctx.ellipse(material.x, material.y + 16, 10, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(material.x, material.y + bob);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, 27);
    halo.addColorStop(0, `${color}99`);
    halo.addColorStop(0.6, `${color}33`);
    halo.addColorStop(1, `${color}00`);
    ctx.fillStyle = halo;
    ctx.globalAlpha = 0.55 * pulse;
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.rotate(Math.sin(material.pulse * 0.5) * 0.14);
    ctx.shadowColor = color;
    ctx.shadowBlur = 10 + pulse * 8;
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
      ctx.fillStyle = "#fff3c4";
      ctx.beginPath();
      ctx.moveTo(1, -7);
      ctx.lineTo(5, -1);
      ctx.lineTo(2, 6);
      ctx.lineTo(-2, 0);
      ctx.closePath();
      ctx.fill();
    } else if (material.type === "mechanical") {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5;
        const radius = i % 2 === 0 ? 14 : 10;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#2f5d4a";
      ctx.beginPath();
      ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (material.type === "electrical") {
      ctx.beginPath();
      ctx.roundRect(-5, -14, 10, 28, 2);
      ctx.fill();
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
      ctx.fillStyle = "rgba(255, 236, 196, 0.5)";
      ctx.beginPath();
      ctx.moveTo(-2, -10);
      ctx.lineTo(6, -3);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(material.x, material.y + bob);
    ctx.rotate(material.pulse * 0.8);
    ctx.strokeStyle = `${color}cc`;
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = pulse;
    const glint = 8;
    ctx.beginPath();
    ctx.moveTo(glint, 0);
    ctx.lineTo(glint + 3, 0);
    ctx.moveTo(-glint, 0);
    ctx.lineTo(-glint - 3, 0);
    ctx.moveTo(0, glint);
    ctx.lineTo(0, glint + 3);
    ctx.moveTo(0, -glint);
    ctx.lineTo(0, -glint - 3);
    ctx.stroke();
    ctx.restore();
  }

  drawCollectionEffects() {
    for (const effect of this.collectionEffects) {
      const color = RESOURCE_COLORS[effect.type] || "#dce9e4";
      const progress = 1 - effect.timer / 0.75;
      const alpha = Math.max(0, Math.min(1, effect.timer / 0.75));

      ctx.save();
      ctx.translate(effect.x, effect.y);
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha * 0.8;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + progress * 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.42;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + progress * 54, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(progress * Math.PI * 1.4);
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = "#fff6d4";
      ctx.lineWidth = 1.4;
      for (let ray = 0; ray < 4; ray += 1) {
        const angle = ray * Math.PI / 2 + this.visualTime * 1.6;
        const radius = 24 + (ray % 3) * 9;
        ctx.beginPath();
        ctx.arc(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();

      ctx.save();
      ctx.translate(effect.x + Math.sin(progress * 4) * 4, effect.y);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.font = "700 13px Trebuchet MS";
      ctx.textAlign = "center";
      ctx.shadowColor = "rgba(4, 14, 20, 0.7)";
      ctx.shadowBlur = 4;
      ctx.fillText("+1", 0, -18 - progress * 26);
      ctx.restore();
    }
  }

  drawFogling(fog) {
    const time = this.visualTime || 0;
    ctx.save();
    ctx.translate(fog.x, fog.y + Math.sin(time * 2.2 + fog.x * 0.02) * 2);
    ctx.globalCompositeOperation = "lighter";

    for (let layer = 0; layer < 3; layer += 1) {
      const radius = fog.radius * (1.35 + layer * 0.3);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, radius);
      glow.addColorStop(0, `rgba(214, 235, 232, ${0.34 - layer * 0.08})`);
      glow.addColorStop(0.5, `rgba(155, 194, 194, ${0.2 - layer * 0.05})`);
      glow.addColorStop(1, "rgba(155, 194, 194, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(205, 235, 230, 0.28)";
    ctx.lineWidth = 1.4;
    for (let wisp = 0; wisp < 3; wisp += 1) {
      const start = time * 1.6 + wisp * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.arc(0, 0, fog.radius * (1.05 + wisp * 0.18), start, start + 1.3);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(228, 245, 242, 0.86)";
    ctx.beginPath();
    ctx.arc(0, 0, fog.radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(80, 118, 120, 0.45)";
    ctx.beginPath();
    ctx.ellipse(-fog.radius * 0.22, -fog.radius * 0.12, 1.7, 2.3, 0, 0, Math.PI * 2);
    ctx.ellipse(fog.radius * 0.22, -fog.radius * 0.12, 1.7, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawKeeper() {
    const p = this.player;
    const time = this.visualTime || 0;
    const moving = p.moving && Math.hypot(p.vx, p.vy) > 20;
    const phase = p.walkPhase || 0;
    const facing = p.facing >= 0 ? 1 : -1;
    const bob = moving ? Math.abs(Math.sin(phase * 2)) * 1.6 : Math.sin(time * 2) * 0.6;
    const stride = moving ? Math.sin(phase) *  4.2 : 0;
    const repairing = Boolean(this.repairFx?.active);

    ctx.save();
    ctx.translate(p.x, p.y + 15);
    ctx.scale(1, 0.36);
    const shadow = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
    shadow.addColorStop(0, "rgba(3, 10, 16, 0.5)");
    shadow.addColorStop(1, "rgba(3, 10, 16, 0)");
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (this.beaconActive) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const aura = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 42);
      aura.addColorStop(0, "rgba(255, 236, 170, 0.22)");
      aura.addColorStop(1, "rgba(255, 236, 170, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(p.x, p.y - bob);
    if (p.damageFlash > 0) {
      ctx.globalAlpha = 0.55 + Math.sin(time * 40) * 0.3;
    }
    ctx.scale(facing, 1);

    ctx.strokeStyle = "#1b2b31";
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-3.5, 6);
    ctx.lineTo(-3.5 + stride, 17);
    ctx.moveTo(3.5, 6);
    ctx.lineTo(3.5 - stride, 17);
    ctx.stroke();
    ctx.fillStyle = "#223338";
    ctx.beginPath();
    ctx.ellipse(-3.5 + stride * 1.1, 18, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.ellipse(3.5 - stride * 1.1, 18, 3.2, 2, 0, 0, Math.PI * 2);
    ctx.fill();


    const coat = ctx.createLinearGradient(-10, -4, 10, 14);
    coat.addColorStop(0, "#3d565b");
    coat.addColorStop(0.55, "#2c4046");
    coat.addColorStop(1, "#1e3036");
    ctx.fillStyle = coat;
    ctx.strokeStyle = "#14242a";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.quadraticCurveTo(-11, 6, -9.5, 13);
    ctx.quadraticCurveTo(-2, 16, 0, 15);
    ctx.quadraticCurveTo(2, 16, 9.5, 13);
    ctx.quadraticCurveTo(11, 6, 8, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(150, 185, 185, 0.26)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.lineTo(-3, 11);
    ctx.stroke();

    const armSwing = moving ? -stride * 0.8 : 0;
    if (repairing) {
      ctx.strokeStyle = "#2b4147";
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(4, -1);
      ctx.lineTo(10, 6);
      ctx.stroke();
      ctx.strokeStyle = "#d8b46a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 6);
      ctx.lineTo(14, 10);
      ctx.stroke();
      ctx.fillStyle = Math.sin(time * 30) > 0 ? "#fff1a3" : "#e5b66d";
      ctx.beginPath();
      ctx.arc(14, 10, 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.beaconActive) {
      ctx.strokeStyle = "#2b4147";
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-5, -1);
      ctx.lineTo(-9, -8);
      ctx.moveTo(5, -1);
      ctx.lineTo(9, -8);
      ctx.stroke();
      ctx.fillStyle = "#e2b78b";
      ctx.beginPath();
      ctx.arc(-9, -9, 2.2, 0, Math.PI * 2);
      ctx.arc(9, -9, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#2b4147";
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-6, -1);
      ctx.lineTo(-7 + armSwing, 9);
      ctx.moveTo(6, -1);
      ctx.lineTo(7 + armSwing, 9);
      ctx.stroke();
      ctx.fillStyle = "#e2b78b";
      ctx.beginPath();
      ctx.arc(-7 + armSwing, 10, 2.2, 0, Math.PI * 2);
      ctx.arc(7 + armSwing, 10, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#d6a35c";
    ctx.beginPath();
    ctx.roundRect(-7, -5, 14, 4, 2);
    ctx.fill();
    const flutter = Math.sin(time * 6 + facing) * 1.6;
    ctx.strokeStyle = "#e0b06a";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-5, -3);
    ctx.quadraticCurveTo(-12, flutter, -13.5, 6 + flutter);
    ctx.stroke();

    ctx.fillStyle = "#e2b78b";
    ctx.beginPath();
    ctx.arc(0, -10, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d9d1bd";
    ctx.beginPath();
    ctx.arc(0, -13, 7.6, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(6.5, -9);
    ctx.lineTo(-6.2, -9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#b9ae97";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, -9.5);
    ctx.lineTo(7.5, -9.5);
    ctx.stroke();
    ctx.fillStyle = "rgba(90, 60, 45, 0.55)";
    ctx.beginPath();
    ctx.arc(4, -10.5, 0.9, 0, Math.PI * 2);
    ctx.fill();

    if (!repairing && !this.beaconActive) {
      ctx.fillStyle = "rgba(255, 220, 140, 0.9)";
      ctx.beginPath();
      ctx.arc(8 + armSwing, 11, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    if (p.invulnerable > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = `rgba(255, 236, 170, ${0.14 + Math.abs(Math.sin(time * 12)) * 0.2})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 2, 18, 22, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawVictoryEffects() {
    const victory = this.victoryFx;
    if (!victory || victory.timer <= 0) return;
    const total = this.reducedMotion ? 1.4 : 3.4;
    const progress = 1 - victory.timer / total;
    const strength = Math.min(1, victory.timer / 1.2);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    const warm = ctx.createRadialGradient(WIDTH / 2, 280, 40, WIDTH / 2, 280, 620);
    warm.addColorStop(0, `rgba(255, 222, 150, ${0.08 * strength})`);
    warm.addColorStop(0.6, `rgba(255, 210, 130, ${0.03 * strength})`);
    warm.addColorStop(1, "rgba(255, 210, 130, 0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const x = this.lighthouse.x;
    const y = this.lighthouse.y - 51;
    for (let ray = 0; ray < 12; ray += 1) {
      const angle = ray * Math.PI / 6 + progress * 0.7;
      const length = 180 + (ray % 3) * 90;
      ctx.strokeStyle = `rgba(255, 233, 168, ${0.05 * strength})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * 26, y + Math.sin(angle) * 26);
      ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    }

    for (let ring = 0; ring < 3; ring += 1) {
      const phase = (progress * 1.6 + ring * 0.33) % 1;
      const radius = 24 + phase * 250;
      ctx.strokeStyle = `rgba(255, 235, 170, ${(1 - phase) * 0.16 * strength})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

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
        GameAudio?.surgeWarning?.();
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
        fs.survivedSurge = true;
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
        GameAudio?.surgeWarning?.();
      }
    }

    if (fs.alignment >= 100) {
      fs.victoryTimer += dt;
      if (fs.victoryTimer >= 1.1) {
        this.operational = true;
        this.beaconActive = true;
        this.beaconAngle = fs.targetAngle;
        this.beaconCharge = 100;
        this.finalizeRun();
        if (this.__beaconSoundOn) {
          this.__beaconSoundOn = false;
          GameAudio?.beaconStop?.();
        }
        GameAudio?.lighthouseActivated?.();
        this.state = GameState.WIN;
        try { localStorage.setItem("lighthouseKeeper.campaignCompleted.v1", "true"); } catch (_) {}
      }
    } else {
      fs.victoryTimer = 0;
    }
  }

  drawBrokenBeaconWarnings() {
    if (this.levelNumber !== 3 && this.levelNumber !== 4) return;

    ctx.save();
    ctx.textAlign = "right";
    ctx.font = "800 10px Trebuchet MS";
    ctx.fillStyle = this.stormSpike?.warning || this.finalStorm?.surgeWarning
      ? "rgba(255, 180, 120, 0.95)"
      : "rgba(205, 225, 220, 0.72)";
    ctx.fillText(
      this.levelNumber === 3
        ? (this.stormSpike?.warning ? "STORM SURGE WARNING" : "BROKEN BEACON")
        : (this.finalStorm?.surgeWarning ? "FINAL SURGE WARNING" : "FINAL STORM"),
      WIDTH - 18,
      32
    );
    ctx.restore();
  }
}

const game = new LighthouseGame();
new Input();

window.addEventListener("DOMContentLoaded", () => {
  const pauseButton = document.getElementById("pauseButton");
  const restartButton = document.getElementById("restartButton");
  if (pauseButton) pauseButton.addEventListener("click", () => game.togglePause());
  if (restartButton) restartButton.addEventListener("click", () => game.start());
});

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - game.lastTime) / 1000 || 0, 0.033);
  game.lastTime = timestamp;
  game.update(dt);
  if (typeof game.updateVisuals === "function") game.updateVisuals(dt);
  if (typeof game.updateHud === "function") game.updateHud();
  if (game.elapsed >= game.levelDuration && game.state === GameState.PLAYING) game.state = GameState.LOSE;
  game.render();
  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
