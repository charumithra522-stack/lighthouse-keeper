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
    this._boundKeyDown = (event) => {
      const gameplayActive = typeof game !== "undefined" &&
        (game.state === GameState.PLAYING || game.state === GameState.PAUSED);
      if (gameplayActive && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "Space", "KeyE"].includes(event.code)) {
        event.preventDefault();
      }
      keys.add(event.code);

      if (event.code === "KeyE" && typeof game !== "undefined") {
        game.ePressed = true;
      }

      if (!event.repeat && (event.code === "KeyP" || event.code === "Escape")) {
        const overlayBlocking = document.querySelector("#mainMenu.open, #levelSelect.open, #settingsScreen.open, #howToPlay.open, #levelIntro.open, #gameOverScreen.open, #victoryScreen.open");
        if (!overlayBlocking && event.code === "KeyP") game.togglePause();
      }
      if (!event.repeat && event.code === "KeyR") {
        const overlayBlocking = document.querySelector("#mainMenu.open, #levelSelect.open, #settingsScreen.open, #howToPlay.open, #levelIntro.open, #gameOverScreen.open, #victoryScreen.open");
        if (!overlayBlocking && (game.state === GameState.PLAYING || game.state === GameState.PAUSED)) game.start();
      }

      const weatherPreset = { Digit1: "mild", Digit2: "storm", Digit3: "severe" }[event.code];
      if (!event.repeat && weatherPreset && typeof game !== "undefined") {
        game.setWeather(weatherPreset);
      }
    };
    this._boundKeyUp = (event) => keys.delete(event.code);
    this._boundBlur = () => keys.clear();

    window.addEventListener("keydown", this._boundKeyDown, { passive: false });
    window.addEventListener("keyup", this._boundKeyUp);
    window.addEventListener("blur", this._boundBlur);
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
    let writeIndex = 0;
    for (let index = 0; index < particles.length; index += 1) {
      const particle = particles[index];
      particle.life -= dt;
      if (particle.life <= 0) continue;
      particle.vy += (particle.gravity || 0) * dt;
      const drag = Math.max(0, 1 - (particle.drag || 0) * dt);
      particle.vx *= drag;
      particle.vy *= drag;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rotation = (particle.rotation || 0) + (particle.spin || 0) * dt;
      particles[writeIndex++] = particle;
    }
    if (writeIndex < particles.length) particles.length = writeIndex;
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
    const particleLimit = this.reducedMotion ? 160 : 260;
    remaining = Math.min(remaining, Math.max(0, particleLimit - this.particles.length));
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
  }

  cacheHudElements() {
    if (this._hud) return;
    const ids = [
      "hudHealth", "hudLevel", "hudScore", "hudTimer", "hudMetal", "hudElectrical",
      "hudMechanical", "hudEnergy", "hudRepairStatus", "hudHealthBar", "hudRepairBar",
      "hudHealthProgress", "hudRepairProgress", "hudLighthouseStatus", "hudObjective"
    ];
    this._hud = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
    this._hudValues = {};
  }

  setHudText(element, value) {
    if (!element || this._hudValues[element.id] === value) return;
    this._hudValues[element.id] = value;
    element.textContent = value;
  }

  updateHud() {
    this.cacheHudElements();
    const setText = (id, value) => this.setHudText(this._hud[id], value);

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

    const health = Math.max(0, this.player.health);
    if (this._hud.hudHealthBar && this._hudValues.hudHealthBar !== health) {
      this._hudValues.hudHealthBar = health;
      this._hud.hudHealthBar.style.width = `${health}%`;
    }
    if (this._hud.hudRepairBar && this._hudValues.hudRepairBar !== repairPercent) {
      this._hudValues.hudRepairBar = repairPercent;
      this._hud.hudRepairBar.style.width = `${repairPercent}%`;
    }

    const healthProgress = this._hud.hudHealthProgress;
    if (healthProgress) {
      const healthNow = String(Math.round(health));
      if (this._hudValues.hudHealthProgress !== healthNow) {
        this._hudValues.hudHealthProgress = healthNow;
        healthProgress.setAttribute("aria-valuenow", healthNow);
      }
      healthProgress.classList.toggle("warning", health <= 50 && health > 25);
      healthProgress.classList.toggle("critical", health <= 25);
    }

    const repairProgress = this._hud.hudRepairProgress;
    if (repairProgress) {
      const repairNow = String(repairPercent);
      if (this._hudValues.hudRepairProgress !== repairNow) {
        this._hudValues.hudRepairProgress = repairNow;
        repairProgress.setAttribute("aria-valuenow", repairNow);
      }
    }

    const lighthouseStatus = this._hud.hudLighthouseStatus;
    if (lighthouseStatus) {
      let statusText;
      let restored;
      if (this.levelNumber === 3) {
        const powerLabels = {
          offline: "POWER OFFLINE",
          restoring: "RESTORING POWER",
          warning: "POWER INTERRUPTION WARNING",
          interrupted: "TEMPORARY POWER INTERRUPTION",
          online: "POWER ONLINE"
        };
        statusText = this.stormSpike.warning
          ? "STORM INTENSITY WARNING"
          : (this.stormSpike.active ? "SEVERE STORM — EXTRA HAZARDS" : (powerLabels[this.powerState] || "POWER OFFLINE"));
        restored = Boolean(this.operational) || this.powerState === "online";
      } else {
        statusText = this.operational ? "LIGHTHOUSE RESTORED" : "LIGHTHOUSE OFFLINE";
        restored = Boolean(this.operational);
      }
      if (this._hudValues.hudLighthouseStatus !== statusText) {
        this._hudValues.hudLighthouseStatus = statusText;
        lighthouseStatus.textContent = statusText;
      }
      lighthouseStatus.classList.toggle("restored", restored);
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

    for (let index = this.collectionEffects.length - 1; index >= 0; index -= 1) {
      const effect = this.collectionEffects[index];
      effect.timer -= dt;
      if (effect.timer <= 0) this.collectionEffects.splice(index, 1);
    }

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
    } else if ( this.tutorial.step === 6) {
      target = { x: this.lighthouse.x, y: this.lighthouse.y - 20, radius: 70 };
    }

    if (!target) return;

    ctx.save();
    const pulse = 0.72 + Math.sin(this.elapsed * 5) *  0.18;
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
      const result = this.finalResult || (Scoring ? Scoring.evaluateRun(this.levelNumber || 1, this) : null);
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
}

const game = new LighthouseGame();
new Input();

window.addEventListener("DOMContentLoaded", () => {
  const pauseButton = document.getElementById("pauseButton");
  const restartButton = document.getElementById("restartButton");
  if (pauseButton) pauseButton.addEventListener("click", () => game.togglePause());
  if (restartButton) restartButton.addEventListener("click", () => game.start());
});

let _lastHudUpdate = 0;
let _lastRenderTime = 0;

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - game.lastTime) / 1000 || 0, 0.033);
  game.lastTime = timestamp;

  if (document.hidden) {
    requestAnimationFrame(gameLoop);
    return;
  }

  game.update(dt);
  if (typeof game.updateVisuals === "function") game.updateVisuals(dt);

  if (timestamp - _lastHudUpdate >= 100) {
    _lastHudUpdate = timestamp;
    if (typeof game.updateHud === "function") game.updateHud();
  }

  if (game.elapsed >= game.levelDuration && game.state === GameState.PLAYING) game.state = GameState.LOSE;

  const renderInterval = game.state === GameState.PLAYING ? 16 : 33;
  if (timestamp - _lastRenderTime >= renderInterval) {
    _lastRenderTime = timestamp;
    game.render();
  }
  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);

const MAX_DEVICE_PIXEL_RATIO = 2;

function resizeCanvasForDisplay() {
  const dpr = Math.max(1, Math.min(MAX_DEVICE_PIXEL_RATIO, window.devicePixelRatio || 1));
  const targetWidth = Math.round(WIDTH * dpr);
  const targetHeight = Math.round(HEIGHT * dpr);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
}

resizeCanvasForDisplay();
window.addEventListener("resize", resizeCanvasForDisplay, { passive: true });
