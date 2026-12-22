(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const hud = document.getElementById("hud");
  const scoreVal = document.getElementById("scoreVal");
  const gearVal = document.getElementById("gearVal");
  const streakVal = document.getElementById("streakVal");
  const livesDots = document.getElementById("livesDots").querySelectorAll(".dot");

  const startOverlay = document.getElementById("startOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const finalScoreEl = document.getElementById("finalScore");
  const bestScoreEl = document.getElementById("bestScore");
  const maxGearEl = document.getElementById("maxGear");

  // Gauge geometry constants (240° sweep from 150° to 390°)
  const START_ANGLE = (150 * Math.PI) / 180;
  const END_ANGLE = (390 * Math.PI) / 180;
  const SWEEP_ANGLE = END_ANGLE - START_ANGLE;
  const MAX_RPM = 9000;
  const REDLINE_RPM = 7800;

  // Game state
  const STATE = {
    MENU: "menu",
    PLAYING: "playing",
    GAME_OVER: "game_over",
  };

  let gameState = STATE.MENU;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let cx = 0;
  let cy = 0;
  let radius = 0;

  let rpm = 0;
  let rpmSpeed = 2400; // RPM per second
  let gear = 1;
  let maxGear = 1;
  let score = 0;
  let bestScore = Number(localStorage.getItem("kinetic_best_score") || 0);
  let streak = 1;
  let lives = 3;

  // Target shift zone in RPM
  let zoneStart = 5800;
  let zoneEnd = 7100;

  // Visual juice
  let particles = [];
  let shockwaves = [];
  let feedbackText = "";
  let feedbackColor = "#2dff8a";
  let feedbackTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let needleGlow = 0;
  let lastTime = 0;

  // Optional Web Audio (initialized safely on user interaction)
  let audioCtx = null;

  function initAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration, type = "sine", volume = 0.08) {
    if (!audioCtx || audioCtx.state !== "running") return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cx = width / 2;
    cy = height * 0.56;
    radius = Math.max(100, Math.min(width * 0.36, height * 0.38, 290));
  }

  function rpmToAngle(value) {
    const clamped = Math.max(0, Math.min(MAX_RPM, value));
    return START_ANGLE + (clamped / MAX_RPM) * SWEEP_ANGLE;
  }

  function spawnZone() {
    const minWidth = 650;
    const maxWidth = 1350;
    const widthRpm = Math.max(minWidth, maxWidth - (gear - 1) * 70);
    const minStart = 3200;
    const maxStart = REDLINE_RPM - widthRpm - 150;
    zoneStart = minStart + Math.random() * Math.max(100, maxStart - minStart);
    zoneEnd = zoneStart + widthRpm;
  }

  function updateHUD() {
    scoreVal.textContent = String(score);
    gearVal.textContent = String(gear);
    streakVal.textContent = `x${streak}`;
    livesDots.forEach((dot, i) => {
      dot.classList.toggle("active", i < lives);
    });
  }

  function triggerShake(magnitude, duration) {
    shakeMag = Math.max(shakeMag, magnitude);
    shakeTime = Math.max(shakeTime, duration);
  }

  function showFeedback(text, color) {
    feedbackText = text;
    feedbackColor = color;
    feedbackTimer = 0.85;
  }

  function spawnParticles(angle, color, count) {
    const px = cx + Math.cos(angle) * (radius * 0.88);
    const py = cy + Math.sin(angle) * (radius * 0.88);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 210;
      particles.push({
        x: px,
        y: py,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 2 + Math.random() * 3.5,
        color,
      });
    }
  }

  function spawnShockwave(color) {
    shockwaves.push({
      r: radius * 0.55,
      maxR: radius * 1.38,
      life: 0.45,
      maxLife: 0.45,
      color,
    });
  }

  function startGame() {
    initAudio();
    gameState = STATE.PLAYING;
    rpm = 900;
    gear = 1;
    maxGear = 1;
    score = 0;
    streak = 1;
    lives = 3;
    rpmSpeed = 2400;
    particles = [];
    shockwaves = [];
    feedbackTimer = 0;
    spawnZone();
    updateHUD();

    startOverlay.classList.add("hidden");
    gameOverOverlay.classList.add("hidden");
    hud.classList.remove("hidden");
    playTone(220, 0.12, "triangle", 0.08);
  }

  function endGame() {
    gameState = STATE.GAME_OVER;
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem("kinetic_best_score", String(bestScore));
    }
    finalScoreEl.textContent = String(score);
    bestScoreEl.textContent = String(bestScore);
    maxGearEl.textContent = String(maxGear);
    hud.classList.add("hidden");
    gameOverOverlay.classList.remove("hidden");
    playTone(110, 0.35, "sawtooth", 0.1);
  }

  function handleShift() {
    if (gameState !== STATE.PLAYING) return;
    initAudio();

    const angle = rpmToAngle(rpm);
    const perfectMargin = (zoneEnd - zoneStart) * 0.28;
    const center = (zoneStart + zoneEnd) / 2;

    if (rpm >= zoneStart && rpm <= zoneEnd) {
      const isPerfect = Math.abs(rpm - center) <= perfectMargin;
      const pts = (isPerfect ? 150 : 100) * streak;
      score += pts;
      streak += 1;
      gear += 1;
      maxGear = Math.max(maxGear, gear);
      rpmSpeed = Math.min(7600, 2400 + (gear - 1) * 320);
      rpm = Math.max(900, rpm * 0.28);
      needleGlow = 1;

      const color = isPerfect ? "#00e5ff" : "#2dff8a";
      showFeedback(isPerfect ? `PERFECT +${pts}` : `SHIFT +${pts}`, color);
      spawnParticles(angle, color, isPerfect ? 26 : 16);
      spawnShockwave(color);
      triggerShake(isPerfect ? 7 : 4, 0.15);
      playTone(isPerfect ? 660 : 520, 0.14, "triangle", 0.09);
      spawnZone();
    } else {
      lives -= 1;
      streak = 1;
      rpm = 900;
      const early = rpm < zoneStart;
      showFeedback(early ? "EARLY SHIFT" : "OVER-REV", "#ff3b5c");
      spawnParticles(angle, "#ff3b5c", 20);
      spawnShockwave("#ff3b5c");
      triggerShake(10, 0.22);
      playTone(150, 0.2, "sawtooth", 0.09);

      if (lives <= 0) {
        updateHUD();
        endGame();
        return;
      }
      spawnZone();
    }

    updateHUD();
  }

  function update(dt) {
    if (gameState === STATE.MENU) {
      // Gentle idle revving on title screen
      const t = performance.now() * 0.001;
      rpm = 1800 + Math.sin(t * 1.4) * 900 + Math.sin(t * 3.1) * 250;
    } else if (gameState === STATE.PLAYING) {
      rpm += rpmSpeed * dt;
      if (rpm >= MAX_RPM) {
        lives -= 1;
        streak = 1;
        rpm = 900;
        showFeedback("REDLINE!", "#ff3b5c");
        spawnParticles(rpmToAngle(MAX_RPM), "#ff3b5c", 28);
        spawnShockwave("#ff3b5c");
        triggerShake(12, 0.28);
        playTone(120, 0.28, "sawtooth", 0.1);
        updateHUD();

        if (lives <= 0) {
          endGame();
          return;
        }
        spawnZone();
      }
    }

    // Update effects
    if (feedbackTimer > 0) feedbackTimer = Math.max(0, feedbackTimer - dt);
    if (needleGlow > 0) needleGlow = Math.max(0, needleGlow - dt * 2.5);
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) {
        shockwaves.splice(i, 1);
        continue;
      }
      const progress = 1 - s.life / s.maxLife;
      s.r = radius * 0.55 + (s.maxR - radius * 0.55) * progress;
    }
  }

  function drawBackground() {
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, Math.max(width, height) * 0.75);
    grad.addColorStop(0, "#101a28");
    grad.addColorStop(0.55, "#080d14");
    grad.addColorStop(1, "#04060a");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle radial grid ring
    ctx.save();
    ctx.strokeStyle = "rgba(0, 229, 255, 0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawGauge() {
    const trackWidth = Math.max(12, radius * 0.085);

    // Outer metallic ring
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + trackWidth * 0.9, START_ANGLE - 0.06, END_ANGLE + 0.06);
    ctx.stroke();

    // Base arc track
    ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
    ctx.lineWidth = trackWidth;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, START_ANGLE, END_ANGLE);
    ctx.stroke();

    // Redline warning arc
    const redStart = rpmToAngle(REDLINE_RPM);
    ctx.strokeStyle = "rgba(255, 59, 92, 0.65)";
    ctx.lineWidth = trackWidth * 0.55;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, redStart, END_ANGLE);
    ctx.stroke();

    // Target shift zone (active during gameplay)
    if (gameState === STATE.PLAYING) {
      const zStart = rpmToAngle(zoneStart);
      const zEnd = rpmToAngle(zoneEnd);
      const inZone = rpm >= zoneStart && rpm <= zoneEnd;

      ctx.save();
      ctx.strokeStyle = inZone ? "#7dffb9" : "#2dff8a";
      ctx.lineWidth = trackWidth * (inZone ? 1.15 : 0.95);
      ctx.shadowColor = "#2dff8a";
      ctx.shadowBlur = inZone ? 28 : 16;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, zStart, zEnd);
      ctx.stroke();
      ctx.restore();
    }

    // Active RPM progress arc
    const currentAngle = rpmToAngle(rpm);
    const hot = rpm >= REDLINE_RPM;
    ctx.save();
    ctx.strokeStyle = hot ? "#ff3b5c" : "#00e5ff";
    ctx.lineWidth = trackWidth * 0.42;
    ctx.lineCap = "round";
    ctx.shadowColor = hot ? "#ff3b5c" : "#00e5ff";
    ctx.shadowBlur = 14 + needleGlow * 16;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - trackWidth * 0.85, START_ANGLE, currentAngle);
    ctx.stroke();
    ctx.restore();

    // Tick marks & numbers (0 to 9)
    const majorTicks = 9;
    const minorPerMajor = 4;
    ctx.font = `700 ${Math.max(12, Math.floor(radius * 0.085))}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= majorTicks; i++) {
      const tickRpm = i * 1000;
      const a = rpmToAngle(tickRpm);
      const isRed = tickRpm >= REDLINE_RPM;
      const inner = radius - trackWidth * 0.55;
      const outer = radius + trackWidth * 0.55;

      ctx.strokeStyle = isRed ? "#ff3b5c" : "rgba(238, 246, 255, 0.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.stroke();

      const labelR = radius * 0.72;
      ctx.fillStyle = isRed ? "#ff5c78" : "rgba(238, 246, 255, 0.85)";
      ctx.fillText(String(i), cx + Math.cos(a) * labelR, cy + Math.sin(a) * labelR);

      if (i < majorTicks) {
        for (let m = 1; m <= minorPerMajor; m++) {
          const ma = rpmToAngle(tickRpm + (m * 1000) / (minorPerMajor + 1));
          ctx.strokeStyle = "rgba(238, 246, 255, 0.25)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ma) * (radius - trackWidth * 0.3), cy + Math.sin(ma) * (radius - trackWidth * 0.3));
          ctx.lineTo(cx + Math.cos(ma) * (radius + trackWidth * 0.3), cy + Math.sin(ma) * (radius + trackWidth * 0.3));
          ctx.stroke();
        }
      }
    }

    // Center digital RPM readout
    ctx.fillStyle = hot ? "#ff5c78" : "#eef6ff";
    ctx.font = `800 ${Math.max(24, Math.floor(radius * 0.2))}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(String(Math.round(rpm)), cx, cy + radius * 0.38);

    ctx.fillStyle = "#7f93ad";
    ctx.font = `600 ${Math.max(10, Math.floor(radius * 0.055))}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText("RPM", cx, cy + radius * 0.54);

    // Needle
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(currentAngle);
    ctx.shadowColor = hot ? "#ff3b5c" : "#00e5ff";
    ctx.shadowBlur = 16;

    ctx.beginPath();
    ctx.moveTo(-radius * 0.14, -4);
    ctx.lineTo(radius * 0.96, 0);
    ctx.lineTo(-radius * 0.14, 4);
    ctx.closePath();
    ctx.fillStyle = hot ? "#ff3b5c" : "#ffffff";
    ctx.fill();
    ctx.restore();

    // Center hub cap
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(14, radius * 0.09), 0, Math.PI * 2);
    ctx.fillStyle = "#101826";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = hot ? "#ff3b5c" : "#00e5ff";
    ctx.stroke();

    ctx.restore();
  }

  function drawEffects() {
    for (const s of shockwaves) {
      const alpha = s.life / s.maxLife;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.6;
      ctx.lineWidth = 4 * alpha + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, s.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of particles) {
      const alpha = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (feedbackTimer > 0 && feedbackText) {
      const alpha = Math.min(1, feedbackTimer * 1.8);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.max(18, Math.floor(radius * 0.11))}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = feedbackColor;
      ctx.shadowColor = feedbackColor;
      ctx.shadowBlur = 14;
      ctx.fillText(feedbackText, cx, cy - radius * 0.34 - (1 - alpha) * 18);
      ctx.restore();
    }
  }

  function render() {
    ctx.save();
    if (shakeTime > 0 && shakeMag > 0) {
      const dx = (Math.random() - 0.5) * 2 * shakeMag;
      const dy = (Math.random() - 0.5) * 2 * shakeMag;
      ctx.translate(dx, dy);
    }
    drawBackground();
    drawEffects();
    drawGauge();
    ctx.restore();
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Event listeners
  window.addEventListener("resize", resize);
  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (gameState === STATE.PLAYING) {
        handleShift();
      } else if (gameState === STATE.MENU || gameState === STATE.GAME_OVER) {
        startGame();
      }
    }
  });

  canvas.addEventListener("pointerdown", () => {
    if (gameState === STATE.PLAYING) {
      handleShift();
    }
  });

  // Initialize cleanly
  resize();
  updateHUD();
  requestAnimationFrame(loop);
})();
