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
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
        event.preventDefault();
      }
      keys.add(event.code);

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
    });

    window.addEventListener("keyup", (event) => keys.delete(event.code));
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
    this.player = { x: 150, y: 415, radius: 15, speed: 190, health: 100 };
    this.lighthouse = { x: 815, y: 355, radius: 42 };
    this.beaconAngle = -Math.PI / 2;
    this.beaconCharge = 100;
    this.beaconActive = false;
    this.collected = 0;
    this.shards = [
      { x: 310, y: 390, radius: 12, collected: false, pulse: 0 },
      { x: 470, y: 235, radius: 12, collected: false, pulse: 1.8 },
      { x: 680, y: 420, radius: 12, collected: false, pulse: 3.6 }
    ];
    this.foglings = [
      { x: 390, y: 430, radius: 18, vx: 48, vy: 0, range: 85, originX: 390 },
      { x: 580, y: 260, radius: 18, vx: 0, vy: 42, range: 65, originY: 260 },
      { x: 730, y: 210, radius: 18, vx: -38, vy: 0, range: 70, originX: 730 }
    ];
    this.elapsed = 0;
  }

  start() {
    this.reset();
    this.state = GameState.PLAYING;
  }

  togglePause() {
    if (this.state === GameState.PLAYING) this.state = GameState.PAUSED;
    else if (this.state === GameState.PAUSED) this.state = GameState.PLAYING;
  }

  update(dt) {
    if (this.state !== GameState.PLAYING) return;

    this.elapsed += dt;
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
      p.x += dx * p.speed * dt;
      p.y += dy * p.speed * dt;

      if (Math.abs(dx) > 0.1) this.beaconAngle = dx > 0 ? 0 : Math.PI;
      else this.beaconAngle = dy > 0 ? Math.PI / 2 : -Math.PI / 2;
    }

    p.x = Math.max(25, Math.min(WIDTH - 25, p.x));
    p.y = Math.max(25, Math.min(HEIGHT - 25, p.y));

    this.beaconActive = keys.has("Space") && this.beaconCharge > 0;
    if (this.beaconActive) this.beaconCharge = Math.max(0, this.beaconCharge - 24 * dt);
    else this.beaconCharge = Math.min(100, this.beaconCharge + 15 * dt);

    for (const shard of this.shards) {
      shard.pulse += dt * 2;
      if (!shard.collected && Math.hypot(p.x - shard.x, p.y - shard.y) < p.radius + shard.radius) {
        shard.collected = true;
        this.collected += 1;
        p.health = Math.min(100, p.health + 12);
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

    if (this.collected === this.shards.length && Math.hypot(p.x - this.lighthouse.x, p.y - this.lighthouse.y) < 58) {
      this.state = GameState.WIN;
    }
  }

  render() {
    this.drawWorld();

    if (this.state === GameState.MENU) this.drawPanel("LIGHTHOUSE KEEPER", "Gather the lost star shards. Bring their light home.", "PRESS ENTER TO BEGIN");
    if (this.state === GameState.PAUSED) this.drawPanel("PAUSED", "The sea waits in silence.", "PRESS P OR ESC TO RESUME");
    if (this.state === GameState.WIN) this.drawPanel("THE LIGHT IS RESTORED", `You crossed the island in ${Math.floor(this.elapsed)} seconds.`, "PRESS ENTER TO PLAY AGAIN");
    if (this.state === GameState.LOSE) this.drawPanel("LOST TO THE FOG", "The lighthouse went dark.", "PRESS ENTER TO TRY AGAIN");

    this.drawHud();
  }

  drawWorld() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#071629");
    sky.addColorStop(0.58, "#123a52");
    sky.addColorStop(1, "#06111d");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.fillStyle = "rgba(180, 220, 230, 0.12)";
    ctx.beginPath();
    ctx.arc(790, 95, 45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d6e9df";
    ctx.beginPath();
    ctx.arc(790, 95, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#08253a";
    ctx.beginPath();
    ctx.moveTo(0, 330);
    ctx.bezierCurveTo(140, 290, 270, 355, 420, 320);
    ctx.bezierCurveTo(600, 275, 770, 330, 960, 280);
    ctx.lineTo(960, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#1b4d46";
    ctx.beginPath();
    ctx.ellipse(520, 390, 470, 145, -0.02, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(129, 177, 169, 0.22)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.ellipse(520, 390, 470 - i * 14, 145 - i * 12, -0.02, 0, Math.PI * 2);
      ctx.stroke();
    }

    this.drawLighthouse();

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

    for (const shard of this.shards) {
      if (!shard.collected) this.drawShard(shard);
    }

    for (const fog of this.foglings) this.drawFogling(fog);
    this.drawKeeper();
  }

  drawLighthouse() {
    const x = this.lighthouse.x;
    const y = this.lighthouse.y;

    ctx.fillStyle = "#132b33";
    ctx.beginPath();
    ctx.moveTo(x - 42, y + 70);
    ctx.lineTo(x - 29, y - 38);
    ctx.lineTo(x + 29, y - 38);
    ctx.lineTo(x + 42, y + 70);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#d7d2bd";
    ctx.beginPath();
    ctx.moveTo(x - 30, y + 65);
    ctx.lineTo(x - 23, y - 8);
    ctx.lineTo(x + 23, y - 8);
    ctx.lineTo(x + 30, y + 65);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#8e4e45";
    ctx.fillRect(x - 27, y - 62, 54, 30);
    ctx.fillStyle = "#d8b56a";
    ctx.fillRect(x - 18, y - 55, 36, 15);

    ctx.fillStyle = "#1c3036";
    ctx.beginPath();
    ctx.moveTo(x - 38, y - 63);
    ctx.lineTo(x, y - 92);
    ctx.lineTo(x + 38, y - 63);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#9d3e3a";
    ctx.fillRect(x - 7, y - 78, 14, 20);
  }

  drawShard(shard) {
    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(shard.pulse * 0.25);
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#fff0a2";
    ctx.fillStyle = "#ffe77a";
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(11, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(-11, 0);
    ctx.closePath();
    ctx.fill();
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
    ctx.save();
    ctx.translate(p.x, p.y);

    ctx.fillStyle = "#c49b70";
    ctx.beginPath();
    ctx.arc(0, -8, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#b8c0bd";
    ctx.fillRect(-11, 0, 22, 20);
    ctx.fillStyle = "#263d46";
    ctx.fillRect(-12, 16, 8, 8);
    ctx.fillRect(4, 16, 8, 8);

    ctx.fillStyle = "#d1a66f";
    ctx.beginPath();
    ctx.moveTo(-10, -13);
    ctx.lineTo(10, -13);
    ctx.lineTo(7, -20);
    ctx.lineTo(-7, -20);
    ctx.closePath();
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
    ctx.font = "600 13px Trebuchet MS";
    ctx.fillText("STAR SHARDS", 34, 40);
    ctx.fillStyle = "#ffe77a";
    ctx.font = "700 18px Trebuchet MS";
    ctx.fillText(`${this.collected} / ${this.shards.length}`, 34, 67);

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
