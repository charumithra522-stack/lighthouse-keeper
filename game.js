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

  // Runtime compatibility methods referenced by the UI and game loop.
  start() {
    const selected = this.levelNumber || 1;
    this.reset();
    this.levelNumber = Math.max(1, Math.min(4, selected));
    const levels = { 1:[900,"mild",true], 2:[600,"storm",false], 3:[540,"storm",false], 4:[450,"severe",false] };
    const config = levels[this.levelNumber];
    this.levelDuration = config[0];
    this.setWeather(config[1]);
    this.tutorial.active = config[2];
    this.inventory = { metal:0, electrical:0, mechanical:0, energy:0 };
    try { localStorage.removeItem(this.inventorySaveKey); } catch (_) {}
    this.state = GameState.PLAYING;
    this.lastTime = performance.now();
    keys.clear();
  }
  pause() { if (this.state === GameState.PLAYING) this.state = GameState.PAUSED; }
  resume() { if (this.state === GameState.PAUSED) { this.state = GameState.PLAYING; this.lastTime = performance.now(); keys.clear(); } }
  togglePause() { if (this.state === GameState.PLAYING) this.pause(); else if (this.state === GameState.PAUSED) this.resume(); }

  setWeather(name) { if (this.weatherPresets[name]) { this.weather = { ...this.weatherPresets[name] }; GameAudio?.setWeather?.(name); } }

  loadLevelSave() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.inventorySaveKey));
      if (saved) for (const type of ["metal","electrical","mechanical","energy"]) {
        const value = Number(saved[type]);
        if (Number.isFinite(value) && value >= 0) this.inventory[type] = value;
      }
    } catch (_) {}
  }

  saveLevelSave() { try { localStorage.setItem(this.inventorySaveKey, JSON.stringify(this.inventory)); } catch (_) {} }

  collectResource(material) {
    if (!material || material.collected) return;
    material.collected = true;
    if (Object.prototype.hasOwnProperty.call(this.inventory, material.type)) this.inventory[material.type] += 1;
    this.saveLevelSave();
    this.awardPointsOnce(`resource:${material.id}`, 40);
    this.collectionEffects.push({ x:material.x, y:material.y, timer:0.75, type:material.type });
    GameAudio?.collect?.(material.type);
  }

  consumeResources(requirements) {
    for (const type of ["metal","electrical","mechanical","energy"]) if ((this.inventory[type] || 0) < (requirements[type] || 0)) return false;
    for (const type of ["metal","electrical","mechanical","energy"]) this.inventory[type] -= requirements[type] || 0;
    this.saveLevelSave();
    return true;
  }

  awardPointsOnce(key, points) {
    if (!this.rewardLedger || typeof this.rewardLedger.award !== "function") { this.score += Math.max(0, Math.round(points)); return; }
    if (this.rewardLedger.award(key, points) !== false) this.score += Math.max(0, Math.round(points));
  }

  movePlayer(player, dx, dy) {
    const nx = player.x + dx;
    const ny = player.y + dy;
    if (nx > 58 && nx < WIDTH - 58 && ny > 205 && ny < HEIGHT - 32) { player.x = nx; player.y = ny; }
    else { player.vx *= 0.25; player.vy *= 0.25; }
  }

  updatePlayerProtection(dt) {
    this.player.invulnerable = Math.max(0, (this.player.invulnerable || 0) - dt);
    this.player.hitCooldown = Math.max(0, (this.player.hitCooldown || 0) - dt);
    this.player.damageFlash = Math.max(0, (this.player.damageFlash || 0) - dt);
  }

  takeDamage(amount, sourceX, sourceY, knockback) {
    if (this.player.invulnerable > 0 || this.state !== GameState.PLAYING) return;
    this.player.health = Math.max(0, this.player.health - (Math.max(0, Number(amount) || 0)));
    this.player.invulnerable = 0.55;
    this.player.damageFlash = 0.3;
    const dx = this.player.x - sourceX;
    const dy = this.player.y - sourceY;
    const distance = Math.hypot(dx, dy) || 1;
    this.player.vx = dx / distance * (knockback || 180);
    this.player.vy = dy / distance * (knockback || 180);
    GameAudio?.damage?.();
  }

  finalizeRun() {
    if (this.finalScoreRecorded) return;
    this.finalScoreRecorded = true;
    if (Scoring && typeof Scoring.evaluateRun === "function") {
      this.finalResult = Scoring.evaluateRun(this.levelNumber, this);
      this.starRating = this.finalResult.stars;
    }
  }

  endGame() { if (this.state === GameState.PLAYING) this.state = GameState.LOSE; }

  updateBrokenBeaconSystems(dt) {
    if (this.levelNumber !== 3) return;
    if (!this.powerInterruptedOnce) {
      this.powerInterruptionTimer -= dt;
      if (this.powerInterruptionTimer <= 8 && this.powerInterruptionTimer > 5) this.powerState = "warning";
      if (this.powerInterruptionTimer <= 5) this.powerState = "interrupted";
    }
    if (this.powerState === "interrupted") {
      this.powerResetProgress += dt * 10;
      if (this.powerResetProgress >= 100) { this.powerResetProgress = 0; this.powerState = "online"; this.powerInterruptedOnce = true; }
    }
  }

  updateFinalStormSystems(dt) {
    if (this.levelNumber !== 4) return;
    const finalStorm = this.finalStorm;
    finalStorm.surgeTimer -= dt;
    if (finalStorm.surgeTimer <= 5 && finalStorm.surgeTimer > 0) finalStorm.surgeWarning = true;
    if (finalStorm.surgeTimer <= 0 && !finalStorm.surgeActive) { finalStorm.surgeActive = true; finalStorm.surgeWarning = false; finalStorm.surgeDuration = 5; GameAudio?.surge?.(); }
    if (finalStorm.surgeActive) {
      finalStorm.surgeDuration -= dt;
      if (finalStorm.surgeDuration <= 0) { finalStorm.surgeActive = false; finalStorm.survivedSurge = true; finalStorm.surgeTimer = 22; }
    }
  }

  triggerLightningStrike(x, y, intensity) { this.lightningBolt = { x, y, timer:0.12 + intensity * 0.08 }; this.lightningFlash = 0.65; this.thunderPulse = 1; }

  drawMaterial(material) {
    const colors = { metal:"#c98255", electrical:"#9fb1b4", mechanical:"#82cfac", energy:"#f2b95c" };
    ctx.save(); ctx.fillStyle = colors[material.type] || "#fff"; ctx.beginPath(); ctx.arc(material.x, material.y, material.radius, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle="#fff"; ctx.stroke(); ctx.restore();
  }
  drawCollectionEffects() { ctx.save(); for (const effect of this.collectionEffects) { ctx.globalAlpha=Math.max(0,effect.timer/.75);ctx.fillStyle="#ffe9a8";ctx.beginPath();ctx.arc(effect.x,effect.y-(.75-effect.timer)*30,4,0,Math.PI*2);ctx.fill(); } ctx.restore(); }
  drawFogling(fog) { ctx.save();ctx.fillStyle="rgba(178,205,203,.58)";ctx.beginPath();ctx.arc(fog.x,fog.y,fog.radius,0,Math.PI*2);ctx.fill();ctx.restore(); }
  drawKeeper() { const p=this.player;ctx.save();ctx.translate(p.x,p.y);ctx.fillStyle=p.damageFlash>0?"#f4b09a":"#d8e5dc";ctx.beginPath();ctx.arc(0,0,p.radius,0,Math.PI*2);ctx.fill();ctx.restore(); }
  drawVictoryEffects() {}
}

const game = new LighthouseGame();
window.GameState = GameState;
window.game = game;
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
