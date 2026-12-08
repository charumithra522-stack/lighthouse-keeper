"use strict";

/*
 * Lighthouse Keeper — audio engine.
 *
 * All sound is synthesised with the Web Audio API, so the game has no external
 * audio assets to load. Persistent ambience and music nodes are created once
 * and only their gains change, which prevents loops from restarting when the
 * weather, scene or settings change.
 */
(() => {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;

  const WEATHER_PROFILES = {
    mild: { intensity: 0.28, rain: 0.055, wind: 0.05, ocean: 0.2 },
    storm: { intensity: 0.7, rain: 0.15, wind: 0.11, ocean: 0.26 },
    severe: { intensity: 1, rain: 0.24, wind: 0.17, ocean: 0.33 }
  };

  const COLLECTION_TONES = {
    metal: { frequency: 620, type: "triangle", ratio: 1.5 },
    electrical: { frequency: 880, type: "sine", ratio: 1.26 },
    mechanical: { frequency: 430, type: "square", ratio: 1.12 },
    energy: { frequency: 1040, type: "sine", ratio: 1.5 }
  };

  const MUSIC_CHORDS = [
    [146.83, 174.61, 220.0, 293.66],   // D minor
    [116.54, 174.61, 233.08, 293.66],  // B flat major
    [130.81, 174.61, 261.63, 329.63],  // F major
    [110.0, 164.81, 220.0, 261.63]     // A minor
  ];

  class LighthouseAudioEngine {
    constructor() {
      this.ctx = null;
      this.unlocked = false;
      this.scene = "menu";
      this.weather = "mild";
      this.settings = {
        sound: true,
        masterVolume: 0.8,
        musicVolume: 0.5,
        sfx: true
      };

      this.master = null;
      this.musicBus = null;
      this.sfxBus = null;
      this.ambienceBus = null;
      this.noiseBuffer = null;

      this.ambience = null;
      this.music = { timer: null, nextTime: 0, step: 0 };

      this.repair = null;
      this.beacon = null;
      this.lastOutcome = null;
      this.lastFootstep = 0;
      this.lastCollect = 0;
      this.lastThunder = 0;
      this.activeThunder = null;
      this.pendingStrike = null;
      this.counters = {
        footsteps: 0,
        collect: 0,
        repairStart: 0,
        repairComplete: 0,
        beaconStart: 0,
        lighthouse: 0,
        lightning: 0,
        thunder: 0,
        victory: 0,
        gameOver: 0,
        damage: 0,
        surge: 0
      };

      this._installUnlockListeners();
    }

    /* --------------------------------------------------------------------- */
    /* Setup                                                                 */
    /* --------------------------------------------------------------------- */

    _installUnlockListeners() {
      const unlock = () => this.unlock();
      window.addEventListener("pointerdown", unlock, { capture: true });
      window.addEventListener("keydown", unlock, { capture: true });
      window.addEventListener("touchstart", unlock, { capture: true, passive: true });

      document.addEventListener(
        "visibilitychange",
        () => {
          if (!this.ctx) return;
          if (document.hidden) {
            try { this.ctx.suspend(); } catch (_) {}
          } else if (this.unlocked) {
            try { this.ctx.resume(); } catch (_) {}
          }
        },
        { passive: true }
      );
    }

    unlock() {
      const ctx = this.ensureContext();
      if (!ctx) return false;
      this.unlocked = true;
      if (ctx.state === "suspended") {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
      }
      this._startLoops();
      this._applyGains();
      return true;
    }

    ensureContext() {
      if (!AudioContextClass) return null;
      if (this.ctx) return this.ctx;
      try {
        this.ctx = new AudioContextClass();
        this._buildGraph();
        return this.ctx;
      } catch (_) {
        this.ctx = null;
        return null;
      }
    }

    _buildGraph() {
      const ctx = this.ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(this.master);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 1;
      this.sfxBus.connect(this.master);

      this.ambienceBus = ctx.createGain();
      this.ambienceBus.gain.value = 1;
      this.ambienceBus.connect(this.sfxBus);

      this.noiseBuffer = this._createNoiseBuffer(4);
      this._buildAmbience();
      this._buildMusic();
    }

    _createNoiseBuffer(seconds) {
      const ctx = this.ctx;
      const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let index = 0; index < length; index += 1) {
        const white = Math.random() * 2 - 1;
        // A gentle low-pass keeps the noise from sounding harsh.
        last = (last + 0.02 * white) / 1.02;
        data[index] = white * 0.72 + last * 2.4;
      }
      return buffer;
    }

    _noiseSource() {
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      return source;
    }

    _buildAmbience() {
      const ctx = this.ctx;

      // Ocean swells: a low rumble that slowly breathes.
      const oceanSource = this._noiseSource();
      const oceanFilter = ctx.createBiquadFilter();
      oceanFilter.type = "lowpass";
      oceanFilter.frequency.value = 420;
      oceanFilter.Q.value = 0.7;
      const oceanGain = ctx.createGain();
      oceanGain.gain.value = 0;
      oceanSource.connect(oceanFilter);
      oceanFilter.connect(oceanGain);
      oceanGain.connect(this.ambienceBus);

      const oceanLfo = ctx.createOscillator();
      oceanLfo.type = "sine";
      oceanLfo.frequency.value = 0.075;
      const oceanLfoGain = ctx.createGain();
      oceanLfoGain.gain.value = 0.045;
      oceanLfo.connect(oceanLfoGain);
      oceanLfoGain.connect(oceanGain.gain);

      // Rain: bright, filtered noise.
      const rainSource = this._noiseSource();
      const rainHighpass = ctx.createBiquadFilter();
      rainHighpass.type = "highpass";
      rainHighpass.frequency.value = 900;
      const rainLowpass = ctx.createBiquadFilter();
      rainLowpass.type = "lowpass";
      rainLowpass.frequency.value = 7600;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0;
      rainSource.connect(rainHighpass);
      rainHighpass.connect(rainLowpass);
      rainLowpass.connect(rainGain);
      rainGain.connect(this.ambienceBus);

      // Wind: a resonant band of noise with a moving filter.
      const windSource = this._noiseSource();
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.value = 520;
      windFilter.Q.value = 0.9;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.ambienceBus);

      const windLfo = ctx.createOscillator();
      windLfo.type = "sine";
      windLfo.frequency.value = 0.11;
      const windLfoGain = ctx.createGain();
      windLfoGain.gain.value = 180;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windFilter.frequency);

      oceanSource.start();
      rainSource.start();
      windSource.start();
      oceanLfo.start();
      windLfo.start();

      this.ambience = {
        oceanSource,
        oceanGain,
        oceanFilter,
        rainSource,
        rainGain,
        rainHighpass,
        rainLowpass,
        windSource,
        windGain,
        windFilter
      };
    }

    _buildMusic() {
      // A dedicated gain lets the music slider control only the score.
      this.music.gain = this.ctx.createGain();
      this.music.gain.gain.value = 0.55;
      this.music.gain.connect(this.musicBus);
    }

    _startLoops() {
      if (!this.ctx) return;
      this._ensureMusicScheduler();
      this._applyWeatherTargets(true);
      this._applySceneLevels(true);
    }

    _ensureMusicScheduler() {
      if (!this.ctx || this.music.timer) return;
      this.music.nextTime = this.ctx.currentTime + 0.1;
      this.music.timer = setInterval(() => this._scheduleMusic(), 600);
      this._scheduleMusic();
    }

    /* --------------------------------------------------------------------- */
    /* Gain / scene management                                               */
    /* --------------------------------------------------------------------- */

    _ramp(param, value, duration = 0.25) {
      if (!param || !this.ctx) return;
      const now = this.ctx.currentTime;
      try {
        param.cancelScheduledValues(now);
        param.setTargetAtTime(Math.max(0, value), now, Math.max(0.01, duration / 3));
      } catch (_) {}
    }

    _masterLevel() {
      return this.settings.sound === false ? 0 : Math.max(0, Math.min(1, this.settings.masterVolume));
    }

    _applyGains() {
      if (!this.ctx) return;
      this._ramp(this.master.gain, this._masterLevel(), 0.2);
      this._ramp(this.sfxBus.gain, this.settings.sfx === false ? 0 : 1, 0.2);
      this._ramp(this.musicBus.gain, Math.max(0, Math.min(1, this.settings.musicVolume)), 0.3);
      this._applySceneLevels(false);
    }

    _applyWeatherTargets(immediate) {
      if (!this.ctx || !this.ambience) return;
      const profile = WEATHER_PROFILES[this.weather] || WEATHER_PROFILES.mild;
      const duration = immediate ? 0.05 : 0.8;
      this._ramp(this.ambience.oceanGain.gain, profile.ocean, duration);
      this._ramp(this.ambience.rainGain.gain, profile.rain, duration);
      this._ramp(this.ambience.windGain.gain, profile.wind, duration);
      this._ramp(this.ambience.windFilter.frequency, 420 + profile.intensity * 320, duration);
    }

    _sceneAmbienceScale() {
      if (this.scene === "gameplay") return 1;
      if (this.scene === "pause" || this.scene === "settings") return 0.38;
      if (this.scene === "victory" || this.scene === "gameover") return 0.22;
      return 0.5; // main menu: distant ocean
    }

    _sceneMusicScale() {
      if (this.scene === "gameplay") return 0.9;
      if (this.scene === "pause" || this.scene === "settings") return 0.5;
      if (this.scene === "victory") return 0.35;
      if (this.scene === "gameover") return 0.22;
      return 1; // main menu
    }

    _applySceneLevels(immediate) {
      if (!this.ctx || !this.ambience) return;
      const profile = WEATHER_PROFILES[this.weather] || WEATHER_PROFILES.mild;
      const duration = immediate ? 0.05 : 0.45;
      const ambienceScale = this._sceneAmbienceScale();
      this._ramp(this.ambience.oceanGain.gain, profile.ocean * ambienceScale, duration);
      this._ramp(this.ambience.rainGain.gain, profile.rain * ambienceScale, duration);
      this._ramp(this.ambience.windGain.gain, profile.wind * ambienceScale, duration);
      if (this.music.gain) this._ramp(this.music.gain.gain, 0.55 * this._sceneMusicScale(), duration);
    }

    setSettings(next = {}) {
      const previous = { ...this.settings };
      this.settings = {
        sound: next.sound !== false,
        masterVolume: Number.isFinite(Number(next.masterVolume))
          ? Math.max(0, Math.min(1, Number(next.masterVolume)))
          : this.settings.masterVolume,
        musicVolume: Number.isFinite(Number(next.musicVolume))
          ? Math.max(0, Math.min(1, Number(next.musicVolume)))
          : this.settings.musicVolume,
        sfx: next.sfx !== false
      };

      if (this.settings.sound && !previous.sound) {
        // A toggle is a user gesture, so this is a safe moment to resume audio.
        this.unlock();
      }
      if (this.ctx) {
        this._applyGains();
        if (!this.settings.sfx) this._stopGameplayLoops();
      }
    }

    setMasterVolume(value) {
      this.settings.masterVolume = Math.max(0, Math.min(1, Number(value) || 0));
      this._applyGains();
    }

    setMusicVolume(value) {
      this.settings.musicVolume = Math.max(0, Math.min(1, Number(value) || 0));
      this._applyGains();
    }

    setSoundEnabled(enabled) {
      this.settings.sound = Boolean(enabled);
      if (this.settings.sound) this.unlock();
      this._applyGains();
    }

    setSfxEnabled(enabled) {
      this.settings.sfx = Boolean(enabled);
      if (!this.settings.sfx) this._stopGameplayLoops();
      this._applyGains();
    }

    /* --------------------------------------------------------------------- */
    /* Scenes                                                                */
    /* --------------------------------------------------------------------- */

    enterMenu() {
      this.scene = "menu";
      this.lastOutcome = null;
      this._stopGameplayLoops();
      this.setWeather("mild");
      this._applySceneLevels(false);
    }

    startGame(weather = "mild") {
      this.scene = "gameplay";
      this.lastOutcome = null;
      this.setWeather(weather);
      this.unlock();
      this._applySceneLevels(false);
    }

    pause() {
      if (this.scene !== "gameover" && this.scene !== "victory") this.scene = "pause";
      this._stopGameplayLoops();
      this._applySceneLevels(false);
    }

    resume() {
      if (this.scene === "pause" || this.scene === "settings") this.scene = "gameplay";
      this._applySceneLevels(false);
    }

    setPaused(paused) {
      if (paused) this.pause();
      else this.resume();
    }

    setWeather(weather) {
      if (!WEATHER_PROFILES[weather]) return;
      if (this.weather === weather) {
        this._applyWeatherTargets(false);
        return;
      }
      this.weather = weather;
      this._applyWeatherTargets(false);
      this._applySceneLevels(false);
    }

    /* --------------------------------------------------------------------- */
    /* One-shot synthesis helpers                                            */
    /* --------------------------------------------------------------------- */

    _tone({ frequency, endFrequency, type = "sine", gain = 0.1, attack = 0.01, decay = 0.2, when = 0, destination = null }) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const start = ctx.currentTime + Math.max(0, when);
      const oscillator = ctx.createOscillator();
      const envelope = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
      if (endFrequency && endFrequency !== frequency) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + decay);
      }
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + Math.max(0.005, attack));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      oscillator.connect(envelope);
      envelope.connect(destination || this.sfxBus);
      oscillator.start(start);
      oscillator.stop(start + decay + 0.05);
    }

    _noiseHit({ duration = 0.2, gain = 0.14, filter = "lowpass", frequency = 800, q = 0.8, when = 0, destination = null }) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const start = ctx.currentTime + Math.max(0, when);
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      const biquad = ctx.createBiquadFilter();
      biquad.type = filter;
      biquad.frequency.setValueAtTime(frequency, start);
      biquad.Q.value = q;
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0.0001, start);
      envelope.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + Math.min(0.03, duration * 0.15));
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(biquad);
      biquad.connect(envelope);
      envelope.connect(destination || this.sfxBus);
      source.start(start);
      source.stop(start + duration + 0.05);
    }

    _throttle(key, ms) {
      if (!this.ctx) return false;
      const now = this.ctx.currentTime;
      const last = this[key] || 0;
      if (now - last < ms / 1000) return false;
      this[key] = now;
      return true;
    }

    /* --------------------------------------------------------------------- */
    /* Weather sounds                                                        */
    /* --------------------------------------------------------------------- */

    lightning(intensity = 0.8) {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (!this._throttle("lastLightning", 350)) return;
      this.counters.lightning += 1;
      const volume = 0.08 + Math.min(1, Math.max(0, intensity)) * 0.1;
      this._noiseHit({ duration: 0.16, gain: volume, filter: "highpass", frequency: 2200, q: 0.6 });
      this._tone({ frequency: 1800, endFrequency: 640, type: "sawtooth", gain: volume * 0.35, decay: 0.14 });

      // Thunder follows the flash with a short natural delay.
      const delay = 0.18 + Math.random() * 0.5;
      if (this.pendingStrike) clearTimeout(this.pendingStrike);
      this.pendingStrike = setTimeout(() => {
        this.pendingStrike = null;
        this.thunder(intensity);
      }, delay * 1000);
    }

    thunder(intensity = 0.8) {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (!this._throttle("lastThunder", 700)) return;
      this.counters.thunder += 1;

      const ctx = this.ctx;
      const now = ctx.currentTime;
      const strength = 0.5 + Math.min(1, Math.max(0, intensity)) * 0.5;

      // Only one rumble at a time keeps the low end clean.
      if (this.activeThunder) {
        try {
          this.activeThunder.gain.gain.cancelScheduledValues(now);
          this.activeThunder.gain.gain.setTargetAtTime(0.0001, now, 0.08);
          this.activeThunder.source.stop(now + 0.3);
        } catch (_) {}
        this.activeThunder = null;
      }

      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.setValueAtTime(340, now);
      lowpass.frequency.exponentialRampToValueAtTime(90, now + 2.4);
      lowpass.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.3 * strength, now + 0.16);
      gain.gain.exponentialRampToValueAtTime(0.12 * strength, now + 0.9);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.7);
      source.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(this.sfxBus);
      source.start(now);
      source.stop(now + 2.8);

      // A sub-bass oscillator adds weight without muddying the mix.
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(52, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 1.8);
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.exponentialRampToValueAtTime(0.16 * strength, now + 0.2);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.0);
      sub.connect(subGain);
      subGain.connect(this.sfxBus);
      sub.start(now);
      sub.stop(now + 2.1);

      this.activeThunder = { source, gain, sub };
      setTimeout(() => {
        if (this.activeThunder && this.activeThunder.source === source) this.activeThunder = null;
      }, 3000);
    }

    /* --------------------------------------------------------------------- */
    /* Gameplay sounds                                                       */
    /* --------------------------------------------------------------------- */

    footstep() {
      if (this.scene !== "gameplay") return;
      if (this.settings.sfx === false || this.settings.sound === false) return;
      if (!this._throttle("lastFootstep", 240)) return;
      this.counters.footsteps += 1;
      const pitch = 260 + Math.random() * 90;
      this._noiseHit({ duration: 0.11, gain: 0.05, filter: "lowpass", frequency: pitch, q: 0.9 });
      this._tone({ frequency: 74 + Math.random() * 16, endFrequency: 50, type: "sine", gain: 0.035, decay: 0.1 });
    }

    collect(type) {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (!this._throttle("lastCollect", 45)) return;
      this.counters.collect += 1;
      const tone = COLLECTION_TONES[type] || COLLECTION_TONES.metal;
      this._tone({ frequency: tone.frequency, endFrequency: tone.frequency * tone.ratio, type: tone.type, gain: 0.075, decay: 0.2 });
      this._tone({ frequency: tone.frequency * 2, endFrequency: tone.frequency * 2.4, type: "sine", gain: 0.03, decay: 0.14, when: 0.02 });
    }

    repairStart() {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (this.repair) return;
      this.counters.repairStart += 1;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const bandpass = ctx.createBiquadFilter();
      bandpass.type = "bandpass";
      bandpass.frequency.value = 1400;
      bandpass.Q.value = 1.3;
      const tremolo = ctx.createOscillator();
      tremolo.type = "square";
      tremolo.frequency.value = 9;
      const tremoloGain = ctx.createGain();
      tremoloGain.gain.value = 0.02;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.12);
      tremolo.connect(tremoloGain);
      tremoloGain.connect(gain.gain);
      source.connect(bandpass);
      bandpass.connect(gain);
      gain.connect(this.sfxBus);
      source.start(now);
      tremolo.start(now);
      this.repair = { source, tremolo, gain };
    }

    repairStop() {
      if (!this.repair || !this.ctx) return;
      const { source, tremolo, gain } = this.repair;
      const now = this.ctx.currentTime;
      this.repair = null;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.05);
        source.stop(now + 0.18);
        tremolo.stop(now + 0.18);
      } catch (_) {}
    }

    repairComplete() {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      this.counters.repairComplete += 1;
      this.repairStop();
      this._noiseHit({ duration: 0.14, gain: 0.12, filter: "bandpass", frequency: 900, q: 1.1 });
      this._tone({ frequency: 392, endFrequency: 523.25, type: "triangle", gain: 0.07, decay: 0.3, when: 0.03 });
      this._tone({ frequency: 659.25, endFrequency: 783.99, type: "sine", gain: 0.045, decay: 0.32, when: 0.12 });
    }

    beaconStart() {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (this.beacon) return;
      this.counters.beaconStart += 1;
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.35);
      gain.connect(this.sfxBus);

      const hum = ctx.createOscillator();
      hum.type = "sine";
      hum.frequency.setValueAtTime(55, now);
      hum.frequency.exponentialRampToValueAtTime(82, now + 2.2);
      hum.connect(gain);

      const shimmer = ctx.createOscillator();
      shimmer.type = "triangle";
      shimmer.frequency.setValueAtTime(220, now);
      shimmer.frequency.exponentialRampToValueAtTime(330, now + 2.2);
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.value = 0.35;
      shimmer.connect(shimmerGain);
      shimmerGain.connect(gain);

      hum.start(now);
      shimmer.start(now);
      this.beacon = { hum, shimmer, gain };
    }

    beaconStop() {
      if (!this.beacon || !this.ctx) return;
      const { hum, shimmer, gain } = this.beacon;
      const now = this.ctx.currentTime;
      this.beacon = null;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.08);
        hum.stop(now + 0.3);
        shimmer.stop(now + 0.3);
      } catch (_) {}
    }

    lighthouseActivated() {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      this.counters.lighthouse += 1;
      const notes = [261.63, 329.63, 392, 523.25];
      notes.forEach((frequency, index) => {
        this._tone({
          frequency,
          endFrequency: frequency * 1.01,
          type: "triangle",
          gain: 0.07,
          attack: 0.04,
          decay: 0.9,
          when: index * 0.11
        });
      });
      this._tone({ frequency: 130.81, endFrequency: 196, type: "sine", gain: 0.08, attack: 0.05, decay: 1.2 });
    }

    damage() {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (!this._throttle("lastDamage", 400)) return;
      this.counters.damage += 1;
      this._noiseHit({ duration: 0.22, gain: 0.1, filter: "lowpass", frequency: 520, q: 0.8 });
      this._tone({ frequency: 170, endFrequency: 60, type: "sawtooth", gain: 0.07, decay: 0.24 });
    }

    surgeWarning() {
      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      if (!this._throttle("lastSurge", 1500)) return;
      this.counters.surge += 1;
      this._tone({ frequency: 440, endFrequency: 560, type: "square", gain: 0.035, decay: 0.18 });
      this._tone({ frequency: 560, endFrequency: 440, type: "square", gain: 0.03, decay: 0.18, when: 0.22 });
    }

    /* --------------------------------------------------------------------- */
    /* Outcome cues                                                          */
    /* --------------------------------------------------------------------- */

    victory() {
      if (this.lastOutcome === "victory") return;
      this.lastOutcome = "victory";
      this.counters.victory += 1;
      this.scene = "victory";
      this._stopGameplayLoops();
      this._applySceneLevels(false);

      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      const melody = [
        [523.25, 0], [659.25, 0.16], [783.99, 0.32], [1046.5, 0.5],
        [987.77, 0.72], [1046.5, 0.88], [1318.51, 1.08]
      ];
      melody.forEach(([frequency, when]) => {
        this._tone({ frequency, endFrequency: frequency, type: "triangle", gain: 0.09, attack: 0.02, decay: 0.55, when });
      });
      [130.81, 196, 261.63].forEach(frequency => {
        this._tone({ frequency, endFrequency: frequency, type: "sine", gain: 0.06, attack: 0.08, decay: 1.6, when: 0.4 });
      });
    }

    gameOver() {
      if (this.lastOutcome === "gameover") return;
      this.lastOutcome = "gameover";
      this.counters.gameOver += 1;
      this.scene = "gameover";
      this._stopGameplayLoops();
      this._applySceneLevels(false);

      if (!this.ctx || this.settings.sfx === false || this.settings.sound === false) return;
      [392, 349.23, 293.66, 220].forEach((frequency, index) => {
        this._tone({
          frequency,
          endFrequency: frequency * 0.98,
          type: "triangle",
          gain: 0.075,
          attack: 0.03,
          decay: 0.7,
          when: index * 0.28
        });
      });
      this._tone({ frequency: 110, endFrequency: 55, type: "sine", gain: 0.08, attack: 0.1, decay: 1.8, when: 0.5 });
    }

    _stopGameplayLoops() {
      this.repairStop();
      this.beaconStop();
      this._stopStormSounds();
    }

    _stopStormSounds() {
      if (this.pendingStrike) {
        clearTimeout(this.pendingStrike);
        this.pendingStrike = null;
      }
      const thunder = this.activeThunder;
      if (!thunder || !this.ctx) {
        this.activeThunder = null;
        return;
      }
      const now = this.ctx.currentTime;
      try {
        thunder.gain.gain.cancelScheduledValues(now);
        thunder.gain.gain.setTargetAtTime(0.0001, now, 0.05);
      } catch (_) {}
      try { thunder.source.stop(now + 0.2); } catch (_) {}
      try { thunder.sub?.stop?.(now + 0.2); } catch (_) {}
      this.activeThunder = null;
    }

    /* --------------------------------------------------------------------- */
    /* Music                                                                */
    /* --------------------------------------------------------------------- */

    _scheduleMusic() {
      if (!this.ctx || !this.music.gain) return;
      if (this.ctx.state !== "running") return;

      const now = this.ctx.currentTime;
      if (this.music.nextTime < now - 0.5) this.music.nextTime = now + 0.05;

      const horizon = now + 1.8;
      let guard = 0;
      while (this.music.nextTime < horizon && guard < 4) {
        const chord = MUSIC_CHORDS[this.music.step % MUSIC_CHORDS.length];
        this._scheduleChord(chord, this.music.nextTime);
        this.music.step += 1;
        this.music.nextTime += 4.5;
        guard += 1;
      }
    }

    _scheduleChord(frequencies, start) {
      const ctx = this.ctx;
      const duration = 4.7;
      const attack = 1.1;
      const release = 1.3;

      frequencies.forEach((frequency, index) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = index % 2 === 0 ? "sine" : "triangle";
        oscillator.frequency.setValueAtTime(frequency, start);
        oscillator.detune.setValueAtTime((index - 1.5) * 3, start);

        const peak = 0.055 / Math.max(1, index * 0.55 + 0.6);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(peak, start + attack);
        gain.gain.setValueAtTime(peak, start + duration - release);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        oscillator.connect(gain);
        gain.connect(this.music.gain);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.1);
      });

      // Low root note every other chord for a slow pulse.
      if (this.music.step % 2 === 0) {
        this._tone({
          frequency: frequencies[0] / 2,
          endFrequency: frequencies[0] / 2,
          type: "sine",
          gain: 0.05,
          attack: 0.6,
          decay: 3.6,
          when: Math.max(0, start - ctx.currentTime),
          destination: this.music.gain
        });
      }
    }

    /* --------------------------------------------------------------------- */
    /* Introspection (used by automated audio checks)                        */
    /* --------------------------------------------------------------------- */

    getDebugState() {
      return {
        supported: Boolean(AudioContextClass),
        created: Boolean(this.ctx),
        contextState: this.ctx ? this.ctx.state : "none",
        unlocked: this.unlocked,
        scene: this.scene,
        weather: this.weather,
        sound: this.settings.sound,
        sfx: this.settings.sfx,
        masterVolume: this.settings.masterVolume,
        musicVolume: this.settings.musicVolume,
        loops: {
          ocean: Boolean(this.ambience && this.ambience.oceanSource),
          rain: Boolean(this.ambience && this.ambience.rainSource),
          wind: Boolean(this.ambience && this.ambience.windSource),
          music: Boolean(this.music.gain),
          scheduler: Boolean(this.music.timer)
        },
        active: {
          repair: Boolean(this.repair),
          beacon: Boolean(this.beacon),
          thunder: Boolean(this.activeThunder)
        },
        counters: { ...this.counters },
        targets: {
          master: this._masterLevel(),
          music: Math.max(0, Math.min(1, this.settings.musicVolume)),
          sfx: this.settings.sfx === false ? 0 : 1
        },
        levels: {
          master: this.master ? this.master.gain.value : null,
          music: this.musicBus ? this.musicBus.gain.value : null,
          sfx: this.sfxBus ? this.sfxBus.gain.value : null,
          ambience: this.ambienceBus ? this.ambienceBus.gain.value : null
        },
        lastOutcome: this.lastOutcome
      };
    }
  }

  window.LighthouseAudio = new LighthouseAudioEngine();
})();
