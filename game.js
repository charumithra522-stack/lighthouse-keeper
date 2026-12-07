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
    this.player = {
      x: 150,
      y: 415,
      radius: 15,
      speed: 190,
      health: 100,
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
    this.ePressed = false;
    this.beaconAngle = -Math.PI / 2;
    this.beaconTarget = 0;
    this.beaconCharge = 100;
    this.beaconActive = false;
    this.beamAlignProgress = 0;
    this.operational = false;
    this.inventory = { copper: 0, gear: 0, fuse: 0 };
    this.materialRequirements = { copper: 3, gear: 2, fuse: 2 };
    this.materials = [
      { type: "copper", x: 290, y: 390, radius: 12, collected: false, pulse: 0 },
      { type: "gear", x: 470, y: 330, radius: 12, collected: false, pulse: 1 },
      { type: "fuse", x: 680, y: 420, radius: 12, collected: false, pulse: 2 },
      { type: "copper", x: 205, y: 355, radius: 12, collected: false, pulse: 2.8 },
      { type: "gear", x: 575, y: 300, radius: 12, collected: false, pulse: 3.5 },
      { type: "fuse", x: 750, y: 330, radius: 12, collected: false, pulse: 4.2 },
      { type: "copper", x: 380, y: 450, radius: 12, collected: false, pulse: 5 }
    ];
    this.foglings = [
      { x: 390, y: 430, radius: 18, vx: 48, vy: 0, range: 85, originX: 390 },
      { x: 580, y: 260, radius: 18, vx: 0, vy: 42, range: 65, originY: 260 },
      { x: 730, y: 210, radius: 18, vx: -38, vy: 0, range: 70, originX: 730 }
    ];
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
  }

  start() {
    this.reset();
    this.state = GameState.PLAYING;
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

    this.beaconActive =
      keys.has("Space") &&
      this.beaconCharge > 0 &&
      this.components.generator.repaired &&
      this.components.mechanism.repaired &&
      this.components.panel.repaired;

    for (const material of this.materials) {
      material.pulse += dt * 2;
      if (!material.collected && Math.hypot(p.x - material.x, p.y - material.y) < p.radius + material.radius) {
        material.collected = true;
        this.inventory[material.type] += 1;
        p.health = Math.min(100, p.health + 4);
      }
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
        p.health -= 24 * dt;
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
      const angleDifference = Math.atan2(
        Math.sin(this.beaconAngle - this.beaconTarget),
        Math.cos(this.beaconAngle - this.beaconTarget)
      );

      if (Math.abs(angleDifference) < 0.28) {
        this.beamAlignProgress = Math.min(100, this.beamAlignProgress + dt * 18);
      } else {
        this.beamAlignProgress = Math.max(0, this.beamAlignProgress - dt * 8);
      }

      if (this.beamAlignProgress >= 100) {
        this.operational = true;
        this.state = GameState.WIN;
      }
    }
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
          const prerequisites =
            (key === "generator") ||
            (key === "mechanism" && this.components.generator.repaired) ||
            (key === "panel" &&
              this.components.generator.repaired &&
              this.components.mechanism.repaired);

          const materialReady =
            this.inventory.copper >= this.materialRequirements.copper &&
            this.inventory.gear >= this.materialRequirements.gear &&
            this.inventory.fuse >= this.materialRequirements.fuse;

          if (prerequisites && materialReady) {
            component.progress = Math.min(100, component.progress + dt * 28);
            if (component.progress >= 100) {
              component.repaired = true;
              component.active = true;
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
  }

  render() {
    this.drawWorld();

    if (this.state === GameState.MENU) this.drawPanel("LIGHTHOUSE KEEPER", "Explore the island, gather repair materials, and restore the lighthouse.", "PRESS ENTER TO BEGIN");
    if (this.state === GameState.PAUSED) this.drawPanel("PAUSED", "The sea waits in silence.", "PRESS P OR ESC TO RESUME");
    if (this.state === GameState.WIN) this.drawPanel("THE LIGHT IS RESTORED", `You crossed the island in ${Math.floor(this.elapsed)} seconds.`, "PRESS ENTER TO PLAY AGAIN");
    if (this.state === GameState.LOSE) this.drawPanel("LOST TO THE FOG", "The lighthouse went dark.", "PRESS ENTER TO TRY AGAIN");

    this.drawHud();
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

    for (const fog of this.foglings) this.drawFogling(fog);
    this.drawKeeper();
    this.drawRain();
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
    ctx.strokeRect(x - 18, y - 59, 36, 16);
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

  drawMaterial(material) {
    ctx.save();
    ctx.translate(material.x, material.y);
    ctx.rotate(material.pulse * 0.15);

    const color = material.type === "copper" ? "#c98255" : material.type === "gear" ? "#9fb1b4" : "#82cfac";
    ctx.shadowBlur = 14;
    ctx.shadowColor = color;
    ctx.fillStyle = color;

    if (material.type === "gear") {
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
      ctx.fillStyle = "#26383d";
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (material.type === "fuse") {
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
  }

  drawFogling(fog) {
    ctx.save();
    ctx.translate(fog.x, fog.y);
    ctx.shadowBlur = 18;
    ctx.shadowColor = "rgba(118, 151, 170, 0.8)";
    ctx.fillStyle = "rgba(128, 160, 174, 0.82)";
    ctx.beginPath();
    ctx.arc(0, 0, fog.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0c1b27";
    ctx.beginPath();
    ctx.arc(-6, -3, 2.5, 0, Math.PI * 2);
    ctx.arc(6, -3, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawKeeper() {
    const p = this.player;
    const walk = p.moving ? Math.sin(p.walkPhase) : Math.sin(p.walkPhase) * 0.12;
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * -2 : Math.sin(this.elapsed * 2.2) * 0.8;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);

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
    ctx.fillRect(-2, 1, 4, 16);

    ctx.fillStyle = "#c49b70";
    ctx.beginPath();
    ctx.arc(-14 - walk * 2, 7, 4, 0, Math.PI * 2);
    ctx.arc(14 + walk * 2, 7, 4, 0, Math.PI * 2);
    ctx.fill();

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
    ctx.fillRect(-12, -17, 24, 4);

    ctx.fillStyle = "#17242b";
    ctx.beginPath();
    ctx.arc(4, -9, 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f2d27b";
    ctx.beginPath();
    ctx.arc(-10, 4, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawHud() {
    ctx.save();
    ctx.fillStyle = "rgba(5, 16, 27, 0.72)";
    ctx.fillRect(18, 18, 255, 66);
    ctx.strokeStyle = "rgba(202, 226, 223, 0.18)";
    ctx.strokeRect(18.5, 18.5, 255, 66);

    ctx.fillStyle = "#dce9e4";
    ctx.font = "700 12px Trebuchet MS";
    ctx.fillText("REPAIR MATERIALS", 34, 38);

    const materials = [
      ["copper", "COPPER", "#c98255"],
      ["gear", "GEARS", "#9fb1b4"],
      ["fuse", "FUSES", "#82cfac"]
    ];

    materials.forEach(([key, label, color], index) => {
      const x = 34 + index * 78;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, 58, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#dce9e4";
      ctx.font = "700 10px Trebuchet MS";
      ctx.fillText(`${label} ${this.inventory[key]}/${this.materialRequirements[key]}`, x + 9, 62);
    });

    ctx.fillStyle = "#dce9e4";
    ctx.font = "600 13px Trebuchet MS";
    ctx.fillText("KEEPER", 155, 40);
    ctx.fillStyle = "#89c59c";
    ctx.fillRect(155, 53, 92 * (this.player.health / 100), 10);
    ctx.strokeStyle = "rgba(220, 233, 228, 0.5)";
    ctx.strokeRect(154.5, 52.5, 93, 11);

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
      ctx.font = "600 11px Trebuchet MS";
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

      if (component.repaired) instruction = `${component.name.toUpperCase()} — RESTORED`;
      else if (this.activeComponent === "mechanism" && !this.components.generator.repaired) {
        instruction = "REPAIR THE ELECTRICAL GENERATOR FIRST";
      } else if (this.activeComponent === "panel" && (!this.components.generator.repaired || !this.components.mechanism.repaired)) {
        instruction = "RESTORE GENERATOR AND ROTATING MECHANISM FIRST";
      }

      ctx.fillStyle = "rgba(5, 16, 27, 0.92)";
      ctx.fillRect(WIDTH / 2 - 210, HEIGHT - 66, 420, 48);
      ctx.strokeStyle = "rgba(255, 224, 143, 0.42)";
      ctx.strokeRect(WIDTH / 2 - 209.5, HEIGHT - 65.5, 420, 48);
      ctx.fillStyle = "#ffe0a0";
      ctx.font = "700 14px Trebuchet MS";
      ctx.textAlign = "center";
      ctx.fillText(instruction, WIDTH / 2, HEIGHT - 37);
      ctx.textAlign = "left";
    }

    const materialsReady =
      this.inventory.copper >= this.materialRequirements.copper &&
      this.inventory.gear >= this.materialRequirements.gear &&
      this.inventory.fuse >= this.materialRequirements.fuse;

    let objective = "EXPLORE — COLLECT REPAIR MATERIALS";
    if (!materialsReady) objective = "EXPLORE — COLLECT COPPER, GEARS & FUSES";
    else if (!this.components.generator.repaired) objective = "REPAIR THE ELECTRICAL GENERATOR";
    else if (!this.components.mechanism.repaired) objective = "REPAIR THE ROTATING MECHANISM";
    else if (!this.components.panel.repaired) objective = "REPAIR THE CONTROL PANEL";
    else objective = "HOLD SPACE — ALIGN THE BEAM";

    ctx.fillStyle = "rgba(5, 16, 27, 0.82)";
    ctx.fillRect(WIDTH / 2 - 180, 18, 360, 46);
    ctx.strokeStyle = "rgba(202, 226, 223, 0.18)";
    ctx.strokeRect(WIDTH / 2 - 179.5, 18.5, 360, 46);
    ctx.fillStyle = "#ffe0a0";
    ctx.font = "700 13px Trebuchet MS";
    ctx.textAlign = "center";
    ctx.fillText(objective, WIDTH / 2, 38);

    if (this.components.generator.repaired && this.components.mechanism.repaired && this.components.panel.repaired) {
      ctx.fillStyle = "rgba(220, 233, 228, 0.18)";
      ctx.fillRect(WIDTH / 2 - 105, 48, 210, 7);
      ctx.fillStyle = this.beamAlignProgress > 70 ? "#83cfa1" : "#ffe77a";
      ctx.fillRect(WIDTH / 2 - 105, 48, 210 * this.beamAlignProgress / 100, 7);
    }
    ctx.textAlign = "left";

    if (this.activeComponent) {
      const component = this.components[this.activeComponent];
      let instruction = `HOLD E — REPAIR ${component.name.toUpperCase()}`;

      if (component.repaired) instruction = `${component.name.toUpperCase()} — RESTORED`;
      else if (this.activeComponent === "mechanism" && !this.components.generator.repaired) {
        instruction = "REPAIR THE ELECTRICAL GENERATOR FIRST";
      } else if (this.activeComponent === "panel" && (!this.components.generator.repaired || !this.components.mechanism.repaired)) {
        instruction = "RESTORE GENERATOR AND ROTATING MECHANISM FIRST";
      }

      ctx.fillStyle = "rgba(5, 16, 27, 0.92)";
      ctx.fillRect(WIDTH / 2 - 210, HEIGHT - 66, 420, 48);
      ctx.strokeStyle = "rgba(255, 224, 143, 0.42)";
      ctx.strokeRect(WIDTH / 2 - 209.5, HEIGHT - 65.5, 420, 48);
      ctx.fillStyle = "#ffe0a0";
      ctx.font = "700 14px Trebuchet MS";
      ctx.textAlign = "center";
      ctx.fillText(instruction, WIDTH / 2, HEIGHT - 37);
      ctx.textAlign = "left";
    }

    ctx.restore();
  }

  drawPanel(title, subtitle, prompt) {
    ctx.save();
    ctx.fillStyle = "rgba(3, 11, 18, 0.78)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.textAlign = "center";
    ctx.fillStyle = "#e7eee8";
    ctx.font = "700 52px Georgia";
    ctx.fillText(title, WIDTH / 2, 235);

    ctx.fillStyle = "#adc1c2";
    ctx.font = "20px Trebuchet MS";
    ctx.fillText(subtitle, WIDTH / 2, 278);

    ctx.fillStyle = "#ffe77a";
    ctx.font = "700 16px Trebuchet MS";
    ctx.fillText(prompt, WIDTH / 2, 338);

    ctx.fillStyle = "rgba(220, 233, 228, 0.55)";
    ctx.font = "14px Trebuchet MS";
    ctx.fillText("MOVE — WASD / ARROWS     BEACON — HOLD SPACE     PAUSE — P / ESC", WIDTH / 2, 378);
    ctx.restore();
  }
}

const game = new LighthouseGame();
new Input();

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - game.lastTime) / 1000 || 0, 0.033);
  game.lastTime = timestamp;
  game.update(dt);
  game.render();
  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
