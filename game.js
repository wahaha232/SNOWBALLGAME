(() => {
  "use strict";

  // ============ DOM References ============
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("score");
  const bestScoreEl = document.getElementById("best-score");
  const levelEl = document.getElementById("level");
  const messageEl = document.getElementById("message");
  const startScreen = document.getElementById("start-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const gameOverScreen = document.getElementById("game-over");
  const finalScoreEl = document.getElementById("final-score");
  const finalBestEl = document.getElementById("final-best");
  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const pauseRestartBtn = document.getElementById("pause-restart-btn");
  const muteBtn = document.getElementById("mute-btn");

  const BEST_SCORE_KEY = "snowcraft_best_score";
  const MUTE_KEY = "snowcraft_muted";

  function tr(key) {
    return window.SNOWCRAFT_I18N ? window.SNOWCRAFT_I18N.t(key) : key;
  }

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  // Respect user's reduced-motion preference for decorative snowfall
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let prefersReducedMotion = reducedMotionQuery.matches;
  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", (e) => {
      prefersReducedMotion = e.matches;
    });
  }

  // ============ Canvas & Resize ============
  let W = 800;
  let H = 600;
  let scale = 1;

  let players = [];
  let enemies = [];
  let snowballs = [];
  let snowForts = [];

  const ambientSnow = Array.from({ length: 48 }, (_, i) => ({
    fx: ((i * 73) % 100) / 100,
    fy: ((i * 41) % 100) / 100,
    r: 1.2 + (i % 3) * 0.7,
    speed: 0.015 + (i % 5) * 0.006,
    drift: (i % 2 === 0 ? 1 : -1) * (0.005 + (i % 3) * 0.003)
  }));

  function resize() {
    const prevW = W;
    const prevH = H;
    const maxW = Math.min(window.innerWidth - 48, 800);
    const maxH = Math.min(window.innerHeight * 0.62, 600);
    const ratio = 4 / 3;

    if (maxW / maxH > ratio) {
      H = Math.max(240, maxH);
      W = H * ratio;
    } else {
      W = Math.max(300, maxW);
      H = W / ratio;
    }

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    scale = W / 800;

    if (prevW && prevH && (prevW !== W || prevH !== H)) {
      const sx = W / prevW;
      const sy = H / prevH;
      [...players, ...enemies].forEach((c) => {
        c.x *= sx;
        c.y *= sy;
        c.targetX *= sx;
        c.lastFootX *= sx;
        c.lastFootY *= sy;
        c.footTrail.forEach((f) => {
          f.x *= sx;
          f.y *= sy;
        });
      });
      snowballs.forEach((sb) => {
        sb.x *= sx;
        sb.y *= sy;
        sb.trail.forEach((pt) => {
          pt.x *= sx;
          pt.y *= sy;
        });
      });
    }
  }
  window.addEventListener("resize", resize);
  resize();

  // ============ Audio (Web Audio API + AudioBuffer decoding) ============
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;
  let masterGain = null;
  let isMuted = readStorage(MUTE_KEY) === "1";

  const SOUND_FILES = {
    throw: "assets/audio/throw.mp3",
    hit: "assets/audio/hit.mp3",
    splat: "assets/audio/splat.mp3",
    win: "assets/audio/win.mp3",
    lose: "assets/audio/lose.mp3"
  };

  const audioBuffers = {};
  let buffersLoading = false;

  function ensureAudio() {
    if (!AudioCtx) return;
    if (!audioCtx) {
      audioCtx = new AudioCtx();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = isMuted ? 0 : 0.65;
      masterGain.connect(audioCtx.destination);
      loadAudioBuffers();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function loadAudioBuffers() {
    if (buffersLoading || !audioCtx) return;
    buffersLoading = true;
    Object.entries(SOUND_FILES).forEach(([key, url]) => {
      fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject()))
        .then((data) => audioCtx.decodeAudioData(data))
        .then((buffer) => {
          audioBuffers[key] = buffer;
        })
        .catch(() => {
          // Fallback to synth tone if file is missing or decode fails
        });
    });
  }

  function playTone(freq, duration, type = "sine", vol = 0.16, slideTo = null) {
    if (!audioCtx || !masterGain || isMuted) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.linearRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playBufferOrFallback(key, fallback) {
    if (isMuted) return;
    ensureAudio();
    if (audioCtx && masterGain && audioBuffers[key]) {
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffers[key];
      src.connect(masterGain);
      src.start();
      return;
    }
    fallback();
  }

  function playThrow() {
    playBufferOrFallback("throw", () => playTone(200, 0.12, "triangle", 0.14, 95));
  }
  function playHit() {
    playBufferOrFallback("hit", () => {
      playTone(130, 0.14, "square", 0.11);
      setTimeout(() => playTone(85, 0.18, "sawtooth", 0.08), 40);
    });
  }
  function playSplat() {
    playBufferOrFallback("splat", () => playTone(68, 0.2, "sawtooth", 0.1, 32));
  }
  function playWin() {
    playBufferOrFallback("win", () => {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.2, "sine", 0.13), i * 110);
      });
    });
  }
  function playLose() {
    playBufferOrFallback("lose", () => {
      [392, 330, 262, 196].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.24, "triangle", 0.13), i * 140);
      });
    });
  }

  function updateMuteUI() {
    if (!muteBtn) return;
    muteBtn.setAttribute("aria-pressed", String(isMuted));
    muteBtn.setAttribute("aria-label", isMuted ? tr("unmuteAria") : tr("muteAria"));
    const icon = muteBtn.querySelector(".btn-icon");
    const label = muteBtn.querySelector(".btn-label");
    if (icon) icon.textContent = isMuted ? "🔇" : "🔊";
    if (label) label.textContent = isMuted ? tr("soundOff") : tr("soundOn");
    if (masterGain && audioCtx) {
      masterGain.gain.setValueAtTime(isMuted ? 0 : 0.65, audioCtx.currentTime);
    }
  }

  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      isMuted = !isMuted;
      writeStorage(MUTE_KEY, isMuted ? "1" : "0");
      if (!isMuted) ensureAudio();
      updateMuteUI();
    });
  }

  // ============ Game State ============
  const STATE = {
    MENU: 0,
    PLAYING: 1,
    PAUSED: 2,
    LEVEL_CLEAR: 3,
    GAME_OVER: 4
  };

  let gameState = STATE.MENU;
  let score = 0;
  let bestScore = Math.max(0, parseInt(readStorage(BEST_SCORE_KEY) || "0", 10) || 0);
  let level = 1;
  let particles = [];
  let selectedPlayer = null;
  let activePointerId = null;
  let chargeStart = 0;
  const MAX_CHARGE_MS = 1200;
  const pointer = { x: 0, y: 0, down: false };
  let lastTime = 0;
  let messageTimer = 0;
  let levelClearTimer = null;

  if (bestScoreEl) bestScoreEl.textContent = String(bestScore);

  function updatePauseUI() {
    if (!pauseBtn) return;
    const canPause = gameState === STATE.PLAYING || gameState === STATE.PAUSED;
    pauseBtn.disabled = !canPause;
    const isPaused = gameState === STATE.PAUSED;
    pauseBtn.setAttribute("aria-label", isPaused ? tr("resumeAria") : tr("pauseAria"));
    const icon = pauseBtn.querySelector(".btn-icon");
    const label = pauseBtn.querySelector(".btn-label");
    if (icon) icon.textContent = isPaused ? "▶" : "⏸";
    if (label) label.textContent = isPaused ? tr("resumeBtn") : tr("pauseBtn");
  }

  function togglePause(forcePause = null) {
    if (gameState !== STATE.PLAYING && gameState !== STATE.PAUSED) return;
    const shouldPause = forcePause !== null ? forcePause : gameState === STATE.PLAYING;
    if (shouldPause && gameState === STATE.PLAYING) {
      gameState = STATE.PAUSED;
      cancelDrag();
      pauseScreen.classList.remove("hidden");
      if (resumeBtn) resumeBtn.focus();
    } else if (!shouldPause && gameState === STATE.PAUSED) {
      gameState = STATE.PLAYING;
      pauseScreen.classList.add("hidden");
      lastTime = performance.now();
    }
    updatePauseUI();
  }

  if (pauseBtn) pauseBtn.addEventListener("click", () => togglePause());
  if (resumeBtn) resumeBtn.addEventListener("click", () => togglePause(false));
  if (pauseRestartBtn) pauseRestartBtn.addEventListener("click", () => startGame());

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && gameState === STATE.PLAYING) {
      togglePause(true);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "p" || e.key === "P" || e.key === "Escape") {
      if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) {
        e.preventDefault();
        togglePause();
      }
    }
  });

  // ============ Character ============
  class Character {
    constructor(x, y, isPlayer) {
      this.x = x;
      this.y = y;
      this.isPlayer = isPlayer;
      this.hp = isPlayer ? 2 : 3;
      this.maxHp = this.hp;
      this.alive = true;
      this.hitFlash = 0;
      this.koTimer = 0;
      this.vx = 0;
      this.vy = 0;
      this.cooldown = 0;
      this.targetX = x;
      this.aiTimer = 0.4 + Math.random() * 0.8;
      this.footTrail = [];
      this.lastFootX = x;
      this.lastFootY = y;
    }

    get radius() {
      return 19 * scale;
    }
    get coatColor() {
      return this.isPlayer ? "#d93829" : "#1e9e5a";
    }
    get coatShadow() {
      return this.isPlayer ? "#a82419" : "#147542";
    }
    get hatColor() {
      return this.isPlayer ? "#ef4444" : "#22c55e";
    }
    get scarfColor() {
      return this.isPlayer ? "#fde047" : "#bae6fd";
    }

    takeHit() {
      if (!this.alive) return;
      this.hp--;
      this.hitFlash = 0.32;
      playHit();
      if (this.hp <= 0) {
        this.alive = false;
        this.koTimer = 1.2;
        if (selectedPlayer === this) cancelDrag();
        score += this.isPlayer ? 0 : 100 + level * 20;
        updateScore();
        for (let i = 0; i < 14; i++) {
          particles.push({
            x: this.x,
            y: this.y,
            vx: (Math.random() - 0.5) * 6,
            vy: (Math.random() - 0.5) * 6 - 2.2,
            life: 0.55 + Math.random() * 0.4,
            size: 2.5 + Math.random() * 2.5,
            color: i % 2 === 0 ? "#ffffff" : this.hatColor
          });
        }
      }
    }

    update(dt) {
      if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
      if (!this.alive) {
        this.koTimer = Math.max(0, this.koTimer - dt);
        return;
      }
      if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);

      // Frame-rate independent damping and integration (calibrated to 60fps baseline)
      const step = dt * 60;
      const damp = Math.pow(0.85, step);
      this.vx *= damp;
      this.vy *= damp;
      this.x += this.vx * step;
      this.y += this.vy * step;

      const margin = this.radius + 8;
      this.x = Math.max(margin, Math.min(W - margin, this.x));
      if (this.isPlayer) {
        this.y = Math.max(H * 0.46, Math.min(H - margin - 6, this.y));
      } else {
        this.y = Math.max(H * 0.16, Math.min(H * 0.36, this.y));
      }

      const movedDist = Math.hypot(this.x - this.lastFootX, this.y - this.lastFootY);
      if (movedDist > this.radius * 0.75) {
        this.footTrail.push({ x: this.x, y: this.y, life: 1 });
        if (this.footTrail.length > 6) this.footTrail.shift();
        this.lastFootX = this.x;
        this.lastFootY = this.y;
      }
      this.footTrail.forEach((f) => {
        f.life -= dt * 0.45;
      });
      this.footTrail = this.footTrail.filter((f) => f.life > 0);
    }

    draw(context) {
      if (!this.alive && this.koTimer <= 0) return;
      const r = this.radius;

      // Ground footprints
      this.footTrail.forEach((f) => {
        context.beginPath();
        context.ellipse(f.x, f.y + r * 0.9, r * 0.16, r * 0.09, 0, 0, Math.PI * 2);
        context.fillStyle = `rgba(100, 128, 160, ${0.32 * f.life})`;
        context.fill();
      });

      context.save();
      context.translate(this.x, this.y);

      // Active selection & charge ring
      if (selectedPlayer === this) {
        const ringY = r * 0.9;
        context.save();
        context.beginPath();
        context.ellipse(0, ringY, r * 1.38, r * 0.52, 0, 0, Math.PI * 2);
        context.strokeStyle = "rgba(245, 158, 11, 0.85)";
        context.lineWidth = 2.5;
        context.setLineDash([6, 4]);
        context.stroke();
        context.setLineDash([]);

        if (pointer.down) {
          const p = Math.min(1, (performance.now() - chargeStart) / MAX_CHARGE_MS);
          context.beginPath();
          context.ellipse(0, ringY, r * 1.38, r * 0.52, 0, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
          context.strokeStyle = p > 0.75 ? "#ef4444" : "#f59e0b";
          context.lineWidth = 4;
          context.stroke();
        }
        context.restore();
      }

      if (!this.alive) {
        // Knocked out snow splat
        const squash = 1 - Math.max(0, Math.min(1, this.koTimer / 1.2));
        const flat = 0.24 + 0.76 * (1 - squash);
        context.globalAlpha = Math.max(0, Math.min(1, this.koTimer / 0.35));
        context.beginPath();
        context.ellipse(0, r * 0.65, r * (1.0 + squash * 0.3), r * 0.55 * flat, 0, 0, Math.PI * 2);
        context.fillStyle = this.coatColor;
        context.fill();
        context.beginPath();
        context.ellipse(0, r * 0.55, r * 0.45, r * 0.3 * flat, 0, 0, Math.PI * 2);
        context.fillStyle = "#ffffff";
        context.fill();
        context.strokeStyle = "#1e293b";
        context.lineWidth = 1.6;
        const s = r * 0.12;
        [[-0.16, 0], [0.16, 0]].forEach(([ox, oy]) => {
          const cy = r * 0.55 + oy * flat;
          context.beginPath();
          context.moveTo(ox * r - s, cy - s * flat);
          context.lineTo(ox * r + s, cy + s * flat);
          context.moveTo(ox * r + s, cy - s * flat);
          context.lineTo(ox * r - s, cy + s * flat);
          context.stroke();
        });
        context.restore();
        return;
      }

      const flash = this.hitFlash > 0;

      // Ground shadow
      context.beginPath();
      context.ellipse(0, r * 0.98, r * 0.68, r * 0.22, 0, 0, Math.PI * 2);
      context.fillStyle = "rgba(15, 37, 68, 0.18)";
      context.fill();

      // Winter boots
      [-0.28, 0.28].forEach((ox) => {
        context.beginPath();
        context.ellipse(ox * r, r * 0.72, r * 0.18, r * 0.22, 0, 0, Math.PI * 2);
        context.fillStyle = "#1e293b";
        context.fill();
        context.beginPath();
        context.ellipse(ox * r, r * 0.9, r * 0.23, r * 0.14, 0, 0, Math.PI * 2);
        context.fillStyle = flash ? "#ffffff" : "#f8fafc";
        context.fill();
        context.strokeStyle = "rgba(15, 37, 68, 0.25)";
        context.lineWidth = 1;
        context.stroke();
      });

      // Parka body with subtle bottom shading
      context.beginPath();
      context.ellipse(0, r * 0.12, r * 0.74, r * 0.72, 0, 0, Math.PI * 2);
      context.fillStyle = flash ? "#ffffff" : this.coatColor;
      context.fill();
      context.strokeStyle = "rgba(15, 37, 68, 0.2)";
      context.lineWidth = 1.2;
      context.stroke();

      // Scarf
      context.beginPath();
      context.roundRect(-r * 0.56, -r * 0.28, r * 1.12, r * 0.24, r * 0.12);
      context.fillStyle = flash ? "#ffffff" : this.scarfColor;
      context.fill();

      // Mittens
      context.fillStyle = flash ? "#ffffff" : "#2563eb";
      context.strokeStyle = "rgba(15, 37, 68, 0.22)";
      context.lineWidth = 1;
      [-0.78, 0.78].forEach((ox) => {
        context.beginPath();
        context.arc(ox * r, r * 0.18, r * 0.22, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      });

      // Head / Face
      context.beginPath();
      context.arc(0, -r * 0.48, r * 0.46, 0, Math.PI * 2);
      context.fillStyle = flash ? "#ffffff" : "#ffe0bd";
      context.fill();
      context.strokeStyle = "rgba(15, 37, 68, 0.18)";
      context.lineWidth = 1;
      context.stroke();

      // Knit Beanie + Pom-Pom
      context.beginPath();
      context.arc(0, -r * 0.54, r * 0.48, Math.PI, 0);
      context.closePath();
      context.fillStyle = flash ? "#ffffff" : this.hatColor;
      context.fill();

      context.beginPath();
      context.roundRect(-r * 0.5, -r * 0.62, r * 1.0, r * 0.18, r * 0.08);
      context.fillStyle = flash ? "#ffffff" : this.coatShadow;
      context.fill();

      context.beginPath();
      context.arc(0, -r * 1.06, r * 0.16, 0, Math.PI * 2);
      context.fillStyle = "#ffffff";
      context.fill();
      context.strokeStyle = "rgba(15, 37, 68, 0.16)";
      context.lineWidth = 1;
      context.stroke();

      // Eyes & rosy cheeks
      if (!flash) {
        context.fillStyle = "#0f172a";
        context.beginPath();
        context.arc(-r * 0.16, -r * 0.44, r * 0.075, 0, Math.PI * 2);
        context.arc(r * 0.16, -r * 0.44, r * 0.075, 0, Math.PI * 2);
        context.fill();

        context.fillStyle = "rgba(244, 63, 94, 0.35)";
        context.beginPath();
        context.arc(-r * 0.26, -r * 0.35, r * 0.07, 0, Math.PI * 2);
        context.arc(r * 0.26, -r * 0.35, r * 0.07, 0, Math.PI * 2);
        context.fill();
      }

      // HP pips above damaged character
      if (this.hp < this.maxHp) {
        const pipGap = r * 0.34;
        const startX = -((this.maxHp - 1) * pipGap) / 2;
        for (let i = 0; i < this.maxHp; i++) {
          context.beginPath();
          context.arc(startX + i * pipGap, -r * 1.38, 3.6 * scale, 0, Math.PI * 2);
          context.fillStyle = i < this.hp ? "#f59e0b" : "rgba(15, 37, 68, 0.22)";
          context.fill();
          context.strokeStyle = "#ffffff";
          context.lineWidth = 1;
          context.stroke();
        }
      }

      context.restore();
    }
  }

  // ============ Snowball ============
  class Snowball {
    constructor(x, y, vx, vy, fromPlayer) {
      this.x = x;
      this.y = y;
      this.vx = vx;
      this.vy = vy;
      this.fromPlayer = fromPlayer;
      this.alive = true;
      this.trail = [];
    }

    get radius() {
      return 7.5 * scale;
    }

    update(dt) {
      if (!this.alive) return;
      this.trail.push({ x: this.x, y: this.y });
      if (this.trail.length > 7) this.trail.shift();

      this.vy += 380 * dt * scale;
      this.x += this.vx * dt;
      this.y += this.vy * dt;

      if (this.x < -24 || this.x > W + 24 || this.y > H + 30 || this.y < -80) {
        this.alive = false;
        playSplat();
      }
    }

    draw(context) {
      if (!this.alive) return;
      this.trail.forEach((pt, i) => {
        const ratio = (i + 1) / (this.trail.length + 1);
        context.beginPath();
        context.arc(pt.x, pt.y, this.radius * (0.28 + ratio * 0.55), 0, Math.PI * 2);
        context.fillStyle = `rgba(255, 255, 255, ${0.14 + ratio * 0.35})`;
        context.fill();
      });

      context.beginPath();
      context.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      context.fillStyle = "#ffffff";
      context.fill();
      context.strokeStyle = this.fromPlayer ? "rgba(217, 56, 41, 0.45)" : "rgba(30, 158, 90, 0.45)";
      context.lineWidth = 1.4;
      context.stroke();
    }
  }

  // ============ Level Setup & Score ============
  function setupLevel() {
    players = [];
    enemies = [];
    snowballs = [];
    particles = [];
    cancelDrag();

    const playerCount = 3;
    const spacing = W / (playerCount + 1);
    for (let i = 0; i < playerCount; i++) {
      players.push(new Character(spacing * (i + 1), H - 72 * scale, true));
    }

    const enemyCount = Math.min(3 + (level - 1) * 2, 16);
    const eSpacing = W / (enemyCount + 1);
    for (let i = 0; i < enemyCount; i++) {
      const ex = eSpacing * (i + 1) + (Math.random() - 0.5) * 18 * scale;
      const ey = H * 0.2 + Math.random() * H * 0.1;
      enemies.push(new Character(ex, ey, false));
    }

    snowForts = [];
    const fortCount = 2 + Math.min(2, Math.floor(level / 2));
    for (let i = 0; i < fortCount; i++) {
      snowForts.push({
        fx: 0.14 + (i / Math.max(1, fortCount - 1)) * 0.72 + (Math.random() - 0.5) * 0.08,
        fy: 0.36 + (i % 2) * 0.16,
        size: 0.85 + Math.random() * 0.45
      });
    }

    levelEl.textContent = `${tr("level")}${level}${tr("levelSuffix")}`;
    showMessage(`${tr("level")}${level}${tr("levelSuffix")}`, 1.2);
  }

  function updateScore() {
    scoreEl.textContent = String(score);
    if (score > bestScore) {
      bestScore = score;
      writeStorage(BEST_SCORE_KEY, String(bestScore));
      if (bestScoreEl) bestScoreEl.textContent = String(bestScore);
    }
  }

  function showMessage(text, duration = 1.4) {
    messageEl.textContent = text;
    messageEl.classList.remove("hidden");
    messageTimer = duration;
  }

  // ============ AI ============
  function updateAI(dt) {
    const alivePlayers = players.filter((p) => p.alive);
    if (alivePlayers.length === 0) return;

    enemies.forEach((e) => {
      if (!e.alive || e.cooldown > 0) return;

      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiTimer = 0.55 + Math.random() * 1.1;

        if (Math.random() < 0.45) {
          e.targetX = 48 * scale + Math.random() * (W - 96 * scale);
        }

        if (Math.random() < 0.55) {
          const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
          const dx = target.x - e.x;
          const dy = target.y - e.y;
          const dist = Math.hypot(dx, dy) || 1;
          const g = 380 * scale;
          const refSpeed = (155 + level * 22 + Math.random() * 38) * scale;
          const t = Math.max(0.35, Math.min(1.4, dist / refSpeed));
          const vx = dx / t;
          const vy = (dy - 0.5 * g * t * t) / t;
          const inaccuracy = Math.max(6, 36 - level * 2) * scale;
          snowballs.push(
            new Snowball(
              e.x,
              e.y + 6 * scale,
              vx + (Math.random() - 0.5) * inaccuracy,
              vy + (Math.random() - 0.5) * inaccuracy * 0.5,
              false
            )
          );
          e.cooldown = Math.max(0.35, 1.1 + Math.random() * 0.6 - level * 0.03);
          playThrow();
        }
      }

      const dx = e.targetX - e.x;
      if (Math.abs(dx) > 8 * scale) {
        e.vx += Math.sign(dx) * 1.8 * scale * dt * 60;
      }
    });
  }

  // ============ Collision ============
  function checkCollisions() {
    snowballs.forEach((sb) => {
      if (!sb.alive) return;
      const targets = sb.fromPlayer ? enemies : players;
      for (const c of targets) {
        if (!c.alive) continue;
        const dx = sb.x - c.x;
        const dy = sb.y - c.y;
        const hitR = sb.radius + c.radius * 0.92;
        if (dx * dx + dy * dy < hitR * hitR) {
          sb.alive = false;
          c.takeHit();
          for (let i = 0; i < 8; i++) {
            particles.push({
              x: sb.x,
              y: sb.y,
              vx: (Math.random() - 0.5) * 4.5,
              vy: (Math.random() - 0.5) * 4.5 - 1,
              life: 0.35 + Math.random() * 0.15,
              size: 2.2 + Math.random() * 2,
              color: "#ffffff"
            });
          }
          break;
        }
      }
    });
  }

  // ============ Unified Pointer Input ============
  function getPointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  function computeThrowAngle(player) {
    const dx = pointer.x - player.x;
    const dy = pointer.y - player.y;
    const dist = Math.hypot(dx, dy);
    // When charging in place (cursor on top of the character), throw straight up
    if (dist < 14 * scale) {
      return -Math.PI / 2;
    }
    let angle = Math.atan2(dy, dx);
    // Keep throws generally aimed toward the upper arena so stationary releases never misfire down
    if (angle > -0.18 && angle < Math.PI / 2) angle = -0.18;
    if (angle >= Math.PI / 2 || angle < -Math.PI + 0.18) {
      if (angle > 0) angle = -Math.PI + 0.18;
    }
    return angle;
  }

  function cancelDrag() {
    if (activePointerId !== null && typeof canvas.releasePointerCapture === "function") {
      try {
        canvas.releasePointerCapture(activePointerId);
      } catch {
        // Ignore if capture was already released
      }
    }
    activePointerId = null;
    pointer.down = false;
    selectedPlayer = null;
  }

  function onPointerDown(e) {
    if (gameState !== STATE.PLAYING) return;
    if (activePointerId !== null) return;
    e.preventDefault();
    ensureAudio();

    const pos = getPointerPos(e);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.down = true;
    activePointerId = e.pointerId;
    if (typeof canvas.setPointerCapture === "function") {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
    }

    let closest = null;
    let minD = 54 * scale;
    players.forEach((p) => {
      if (!p.alive || p.cooldown > 0) return;
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < minD) {
        minD = d;
        closest = p;
      }
    });

    if (closest) {
      selectedPlayer = closest;
      chargeStart = performance.now();
    }
  }

  function onPointerMove(e) {
    if (gameState !== STATE.PLAYING) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const pos = getPointerPos(e);
    pointer.x = pos.x;
    pointer.y = pos.y;
  }

  function onPointerUp(e) {
    if (gameState !== STATE.PLAYING) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    e.preventDefault();

    if (selectedPlayer && pointer.down && selectedPlayer.alive && selectedPlayer.cooldown <= 0) {
      const holdTime = Math.min(MAX_CHARGE_MS, performance.now() - chargeStart) / 1000;
      const power = 240 + holdTime * 390;
      const angle = computeThrowAngle(selectedPlayer);
      const speed = power * scale;
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed - 75 * scale;
      snowballs.push(new Snowball(selectedPlayer.x, selectedPlayer.y - 10 * scale, vx, vy, true));
      playThrow();
      selectedPlayer.cooldown = 0.28;
    }
    cancelDrag();
  }

  function onPointerCancel(e) {
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    cancelDrag();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);

  // ============ Game Loop ============
  function update(dt) {
    if (gameState !== STATE.PLAYING) return;

    if (messageTimer > 0) {
      messageTimer -= dt;
      if (messageTimer <= 0) messageEl.classList.add("hidden");
    }

    // Smooth, frame-rate independent follow for the dragged character
    if (selectedPlayer && pointer.down && selectedPlayer.alive) {
      const follow = 1 - Math.pow(0.001, dt);
      const targetX = Math.max(selectedPlayer.radius + 8, Math.min(W - selectedPlayer.radius - 8, pointer.x));
      const targetY = Math.max(H * 0.46, Math.min(H - selectedPlayer.radius - 12, pointer.y));
      selectedPlayer.x += (targetX - selectedPlayer.x) * follow;
      selectedPlayer.y += (targetY - selectedPlayer.y) * follow;
    }

    if (!prefersReducedMotion) {
      ambientSnow.forEach((flake) => {
        flake.fy = (flake.fy + flake.speed * dt) % 1;
        flake.fx = (flake.fx + flake.drift * dt + 1) % 1;
      });
    }

    players.forEach((p) => p.update(dt));
    enemies.forEach((e) => e.update(dt));
    snowballs.forEach((sb) => sb.update(dt));
    snowballs = snowballs.filter((sb) => sb.alive);

    const step = dt * 60;
    particles.forEach((p) => {
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += 0.15 * step;
      p.life -= dt;
    });
    particles = particles.filter((p) => p.life > 0);

    updateAI(dt);
    checkCollisions();

    const aliveEnemies = enemies.filter((e) => e.alive).length;
    const alivePlayers = players.filter((p) => p.alive).length;

    if (aliveEnemies === 0) {
      gameState = STATE.LEVEL_CLEAR;
      cancelDrag();
      playWin();
      score += 500 + level * 100;
      updateScore();
      showMessage(tr("stageClear"), 1.5);
      levelClearTimer = setTimeout(() => {
        levelClearTimer = null;
        if (gameState !== STATE.LEVEL_CLEAR) return;
        level++;
        setupLevel();
        gameState = STATE.PLAYING;
        updatePauseUI();
      }, 1600);
    } else if (alivePlayers === 0) {
      gameState = STATE.GAME_OVER;
      cancelDrag();
      playLose();
      const prevBest = bestScore;
      updateScore();
      finalScoreEl.textContent = `${tr("scoreLabel")}${score}`;
      finalBestEl.textContent =
        score > 0 && score >= prevBest && score === bestScore
          ? tr("newBestLabel")
          : `${tr("bestRecordLabel")}${bestScore}`;
      gameOverScreen.classList.remove("hidden");
      updatePauseUI();
      if (restartBtn) restartBtn.focus();
    }
  }

  // ============ Background & Alpine Art ============
  function drawPineTree(x, y, s) {
    ctx.fillStyle = "#5c4033";
    ctx.fillRect(x - s * 0.12, y - s * 0.25, s * 0.24, s * 0.3);

    const tiers = [
      { dy: -s * 0.2, w: s * 0.72, h: s * 0.55 },
      { dy: -s * 0.55, w: s * 0.58, h: s * 0.5 },
      { dy: -s * 0.85, w: s * 0.42, h: s * 0.45 }
    ];
    tiers.forEach((tier) => {
      ctx.beginPath();
      ctx.moveTo(x, y + tier.dy - tier.h);
      ctx.lineTo(x - tier.w, y + tier.dy);
      ctx.lineTo(x + tier.w, y + tier.dy);
      ctx.closePath();
      ctx.fillStyle = "#1b5e4a";
      ctx.fill();

      // Snow cap on pine tier
      ctx.beginPath();
      ctx.moveTo(x, y + tier.dy - tier.h);
      ctx.lineTo(x - tier.w * 0.45, y + tier.dy - tier.h * 0.48);
      ctx.lineTo(x + tier.w * 0.45, y + tier.dy - tier.h * 0.48);
      ctx.closePath();
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.fill();
    });
  }

  function drawBackground() {
    // Distant alpine mountains
    ctx.beginPath();
    ctx.moveTo(0, H * 0.18);
    ctx.lineTo(W * 0.14, H * 0.06);
    ctx.lineTo(W * 0.28, H * 0.16);
    ctx.lineTo(W * 0.45, H * 0.04);
    ctx.lineTo(W * 0.63, H * 0.15);
    ctx.lineTo(W * 0.81, H * 0.05);
    ctx.lineTo(W, H * 0.17);
    ctx.lineTo(W, H * 0.22);
    ctx.lineTo(0, H * 0.22);
    ctx.closePath();
    ctx.fillStyle = "rgba(125, 174, 218, 0.42)";
    ctx.fill();

    // Horizon snowbank
    ctx.beginPath();
    ctx.moveTo(0, H * 0.16);
    ctx.quadraticCurveTo(W * 0.5, H * 0.12, W, H * 0.16);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    const snowGrd = ctx.createLinearGradient(0, H * 0.14, 0, H);
    snowGrd.addColorStop(0, "#e3f2fd");
    snowGrd.addColorStop(0.55, "#f2f8ff");
    snowGrd.addColorStop(1, "#dbeafe");
    ctx.fillStyle = snowGrd;
    ctx.fill();

    // Decorative pine trees along the top border
    const treePositions = [0.06, 0.15, 0.86, 0.94];
    treePositions.forEach((fx, idx) => {
      drawPineTree(W * fx, H * 0.165, (20 + (idx % 2) * 6) * scale);
    });

    // Subtle territory divider line (red team movement boundary)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(W * 0.06, H * 0.45);
    ctx.lineTo(W * 0.94, H * 0.45);
    ctx.strokeStyle = "rgba(59, 130, 246, 0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.stroke();
    ctx.restore();

    // Decorative snow forts
    snowForts.forEach((f) => {
      const x = f.fx * W;
      const y = f.fy * H;
      const s = f.size * 26 * scale;
      ctx.beginPath();
      ctx.ellipse(x, y + s * 0.28, s * 1.05, s * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(30, 64, 115, 0.08)";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x, y, s, s * 0.58, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#eef6fc";
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x - s * 0.16, y - s * 0.14, s * 0.55, s * 0.32, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "rgba(147, 197, 253, 0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, s, s * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Ambient falling snow
    ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
    ambientSnow.forEach((flake) => {
      ctx.beginPath();
      ctx.arc(flake.fx * W, flake.fy * H, flake.r * scale, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function drawAimIndicator() {
    if (!selectedPlayer || !pointer.down || !selectedPlayer.alive) return;
    const p = Math.min(1, (performance.now() - chargeStart) / MAX_CHARGE_MS);
    const angle = computeThrowAngle(selectedPlayer);
    const len = (42 + p * 66) * scale;
    const tx = selectedPlayer.x + Math.cos(angle) * len;
    const ty = selectedPlayer.y + Math.sin(angle) * len;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(selectedPlayer.x, selectedPlayer.y - 8 * scale);
    ctx.lineTo(tx, ty);
    ctx.strokeStyle = p > 0.75 ? "rgba(239, 68, 68, 0.78)" : "rgba(245, 158, 11, 0.75)";
    ctx.lineWidth = 3 * scale;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Arrowhead
    const head = 9 * scale;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - head * Math.cos(angle - 0.5), ty - head * Math.sin(angle - 0.5));
    ctx.lineTo(tx - head * Math.cos(angle + 0.5), ty - head * Math.sin(angle + 0.5));
    ctx.closePath();
    ctx.fillStyle = p > 0.75 ? "#ef4444" : "#f59e0b";
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();

    const allChars = [...enemies, ...players].filter((c) => c.alive || c.koTimer > 0);
    allChars.sort((a, b) => a.y - b.y);
    allChars.forEach((c) => c.draw(ctx));

    drawAimIndicator();
    snowballs.forEach((sb) => sb.draw(ctx));

    particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
      ctx.beginPath();
      ctx.arc(p.x, p.y, (p.size || 3) * scale, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function loop(ts) {
    const dt = lastTime ? Math.min(0.05, (ts - lastTime) / 1000) : 0.016;
    lastTime = ts;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // ============ Start / Restart ============
  function startGame() {
    if (levelClearTimer) {
      clearTimeout(levelClearTimer);
      levelClearTimer = null;
    }
    ensureAudio();
    score = 0;
    level = 1;
    updateScore();
    startScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    gameOverScreen.classList.add("hidden");
    setupLevel();
    gameState = STATE.PLAYING;
    lastTime = performance.now();
    updatePauseUI();
  }

  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);

  window.SNOWCRAFT_ON_LANG_CHANGE = () => {
    updateMuteUI();
    updatePauseUI();
    if (gameState === STATE.PLAYING || gameState === STATE.PAUSED || gameState === STATE.LEVEL_CLEAR) {
      levelEl.textContent = `${tr("level")}${level}${tr("levelSuffix")}`;
    }
    if (gameState === STATE.GAME_OVER) {
      finalScoreEl.textContent = `${tr("scoreLabel")}${score}`;
      finalBestEl.textContent = `${tr("bestRecordLabel")}${bestScore}`;
    }
  };

  // Initialize UI & start loop
  updateMuteUI();
  updatePauseUI();
  requestAnimationFrame(loop);
})();
