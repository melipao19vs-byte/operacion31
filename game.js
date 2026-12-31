const PLAYER_NAME = 'JUGADOR';
const MAX_LIVES = 3;
const TIME_LIMIT = 40;
const MAX_AMMO = 6;

const MISSIONS = [
  {
    id: 1,
    title: 'MISIÓN 1',
    banner: 'MISIÓN 1 · CAZA DE CORAZONES',
    tip: 'Elimina 2 corazones antes de que acabe el tiempo',
    targets: 2,
    bombs: 1,
    decoys: ['🐶', '🚗', '⭐'],
    size: 66,
    speed: 3.5,
    erratic: false
  },
  {
    id: 2,
    title: 'MISIÓN 2',
    banner: 'MISIÓN 2 · ZONA CALIENTE',
    tip: 'Elimina 2 corazones. Evita 💣 y señuelos.',
    targets: 2,
    bombs: 3,
    decoys: ['🌴', '🕶️', '⭐'],
    size: 58,
    speed: 4.4,
    erratic: true
  },
  {
    id: 3,
    title: 'MISIÓN 3',
    banner: 'MISIÓN 3 · TIRO FINAL',
    tip: '2 corazones rápidos. ¡No falles!',
    targets: 2,
    bombs: 3,
    decoys: ['🐶', '🚗', '🌴'],
    size: 52,
    speed: 5.8,
    erratic: true
  }
];

let missionIndex = 0;
let hitsInMission = 0;
let lives = MAX_LIVES;
let ammo = MAX_AMMO;
let timeLeft = TIME_LIMIT;
let timerInterval = null;
let entities = [];
let rafId = null;
let audioCtx = null;
let aimX = window.innerWidth / 2;
let aimY = window.innerHeight / 2;
let targetAimX = window.innerWidth / 2;
let targetAimY = window.innerHeight / 2;
let gunRecoil = 0;
let lastTapTime = 0;
let locked = false;

const hud = document.getElementById('hud');
const gameRadar = document.getElementById('game-radar');
const missionBadge = document.getElementById('mission-badge');
const missionTip = document.getElementById('mission-tip');
const livesBox = document.getElementById('lives-box');
const timerBox = document.getElementById('timer-box');
const ammoBox = document.getElementById('ammo-box');
const stars = [...document.querySelectorAll('.star')];
const startScreen = document.getElementById('start-screen');
const gameArea = document.getElementById('game-area');
const passedScreen = document.getElementById('passed-screen');
const videoScreen = document.getElementById('video-screen');
const video = document.getElementById('surprise-video');
const bgMusic = document.getElementById('bg-music');
const flashEl = document.getElementById('muzzle-flash');
const reticle = document.getElementById('scope-reticle');
const weaponEl = document.getElementById('fps-weapon');
const barrelFlash = document.getElementById('barrel-flash');

function unlockAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  audioCtx = audioCtx || new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playGunshot() {
  const ctx = unlockAudio();
  if (!ctx) return;

  const bufferSize = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.025));
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1450;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.35, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);

  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start();
}

function playTone(freq, duration, type = 'triangle', delay = 0) {
  const ctx = unlockAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;

  const startAt = ctx.currentTime + delay;
  gain.gain.setValueAtTime(0.12, startAt);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);

  osc.connect(gain).connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration);
}

function playMissionPassed() {
  [523.25, 659.25, 783.99, 1046.5].forEach((note, idx) => {
    playTone(note, 0.25, 'square', idx * 0.11);
  });
}

function setReticle(x, y) {
  targetAimX = Math.max(24, Math.min(window.innerWidth - 24, x));
  targetAimY = Math.max(82, Math.min(window.innerHeight - 36, y));
}

function updateWeaponMotion(time) {
  aimX += (targetAimX - aimX) * 0.34;
  aimY += (targetAimY - aimY) * 0.34;

  reticle.style.left = `${aimX}px`;
  reticle.style.top = `${aimY}px`;

  const w = window.innerWidth || 1;
  const h = window.innerHeight || 1;
  const normX = (aimX - w / 2) / (w / 2);
  const normY = (aimY - h / 2) / (h / 2);

  const moveX = normX * (w * 0.22);
  const moveY = normY * 55 + Math.sin(time * 0.005) * 4;

  const yaw = normX * 18;
  const pitch = -normY * 12;
  const roll = normX * 11;

  gunRecoil *= 0.76;

  if (weaponEl) {
    weaponEl.style.transform = `
      translate3d(calc(-50% + ${moveX}px), ${moveY + gunRecoil * 36}px, 0)
      perspective(800px)
      rotateY(${yaw}deg)
      rotateX(${pitch + gunRecoil * 10}deg)
      rotateZ(${roll - gunRecoil * 4}deg)
      scale(${1 - gunRecoil * 0.08})
    `;
  }
}

function triggerFeedback(isMiss = false) {
  gunRecoil = isMiss ? 0.55 : 1;

  document.body.classList.remove('shake');
  void document.body.offsetWidth;
  document.body.classList.add('shake');

  if (barrelFlash) {
    barrelFlash.classList.remove('active');
    void barrelFlash.offsetWidth;
    barrelFlash.classList.add('active');
  }

  flashEl.className = isMiss ? 'miss' : 'flash';
  setTimeout(() => { flashEl.className = ''; }, 95);
}

function showFloatingText(text, x, y, isMiss = false) {
  const fx = document.createElement('div');
  fx.className = isMiss ? 'hit-effect miss-text' : 'hit-effect';
  fx.textContent = text;
  fx.style.left = `${x}px`;
  fx.style.top = `${y}px`;
  document.body.appendChild(fx);
  setTimeout(() => fx.remove(), 650);
}

function showBanner(text) {
  const banner = document.createElement('div');
  banner.className = 'level-banner';
  banner.textContent = text;
  document.body.appendChild(banner);
  setTimeout(() => banner.remove(), 1150);
}

function renderLives() {
  const full = '♥'.repeat(Math.max(0, lives));
  const empty = '♡'.repeat(Math.max(0, MAX_LIVES - lives));
  livesBox.textContent = `${full}${empty}`.trim();
}

function updateHud() {
  const m = MISSIONS[missionIndex];
  missionBadge.textContent = `${PLAYER_NAME} · ${m.title} · ${hitsInMission} / ${m.targets}`;
  missionTip.textContent = m.tip;
  if (ammoBox) ammoBox.textContent = `AMMO: ${ammo} / ${MAX_AMMO}`;
  renderLives();
  stars.forEach((s, idx) => {
    s.classList.toggle('active', idx < missionIndex);
  });
}

function startTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timeLeft = TIME_LIMIT;
  timerBox.textContent = `TIEMPO: 00:${timeLeft < 10 ? '0' : ''}${timeLeft}`;

  timerInterval = setInterval(() => {
    timeLeft--;
    if (timeLeft <= 0) {
      clearInterval(timerInterval);
      timerBox.textContent = 'TIEMPO: 00:00';
      const restarted = loseLife('¡TIEMPO AGOTADO!');
      if (!restarted) loadMission(missionIndex, true);
    } else {
      timerBox.textContent = `TIEMPO: 00:${timeLeft < 10 ? '0' : ''}${timeLeft}`;
    }
  }, 1000);
}

function clearEntities() {
  if (rafId) cancelAnimationFrame(rafId);
  entities.forEach((e) => e.el.remove());
  entities = [];
}

function createEntity(kind, icon, m) {
  const el = document.createElement('div');
  el.className = kind === 'bomb' ? 'target bomb' : kind === 'decoy' ? 'target decoy' : 'target';
  el.textContent = icon;
  el.style.width = `${m.size}px`;
  el.style.height = `${m.size}px`;
  el.style.fontSize = `${m.size * 0.42}px`;

  const x = 20 + Math.random() * Math.max(40, window.innerWidth - m.size - 40);
  const y = 112 + Math.random() * Math.max(40, window.innerHeight - m.size - 170);
  const factor = kind === 'decoy' ? 0.85 : kind === 'bomb' ? 0.95 : 1;
  const vx = (Math.random() > 0.5 ? 1 : -1) * m.speed * factor;
  const vy = (Math.random() > 0.5 ? 1 : -1) * m.speed * factor;

  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  gameArea.appendChild(el);

  return { el, x, y, vx, vy, size: m.size, kind, erratic: m.erratic };
}

function startLoop() {
  const step = (time) => {
    updateWeaponMotion(time);
    const minY = 104;
    const maxY = window.innerHeight - 28;

    for (const ent of entities) {
      ent.x += ent.vx;
      ent.y += ent.vy;

      if (ent.x <= 8 || ent.x >= window.innerWidth - ent.size - 8) ent.vx *= -1;
      if (ent.y <= minY || ent.y >= maxY - ent.size) ent.vy *= -1;
      if (ent.erratic && Math.random() < 0.04) ent.vx *= -1;

      ent.el.style.left = `${ent.x}px`;
      ent.el.style.top = `${ent.y}px`;
    }

    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);
}

function loadMission(index, announce = true) {
  clearEntities();
  locked = false;
  missionIndex = index;
  hitsInMission = 0;
  ammo = MAX_AMMO;
  const m = MISSIONS[missionIndex];
  updateHud();
  startTimer();

  const imagenes = ['./imagen1.jpeg', './imagen2.jpeg', './imagen3.jpeg'];
  document.body.style.backgroundImage = `linear-gradient(rgba(18, 4, 40, 0.55), rgba(18, 4, 40, 0.72)), url("${imagenes[index]}")`;

  if (announce) showBanner(m.banner);

  for (let i = 0; i < m.targets; i++) entities.push(createEntity('heart', '❤️', m));
  for (let i = 0; i < m.bombs; i++) entities.push(createEntity('bomb', '💣', m));
  m.decoys.forEach((icon) => entities.push(createEntity('decoy', icon, m)));

  startLoop();
}

function loseLife(reasonText) {
  lives -= 1;
  renderLives();
  playTone(150, 0.35, 'sawtooth');
  triggerFeedback(true);
  showFloatingText(reasonText, targetAimX, targetAimY - 24, true);

  if (lives <= 0) {
    locked = true;
    clearInterval(timerInterval);
    clearEntities();
    lives = MAX_LIVES;
    showBanner('SIN VIDAS · REINICIANDO');
    setTimeout(() => loadMission(0, true), 900);
    return true;
  }
  return false;
}

function shootAt(x, y) {
  if (locked || !gameArea.classList.contains('active')) return;
  setReticle(x, y);
  aimX = targetAimX;
  aimY = targetAimY;
  playGunshot();

  ammo = Math.max(0, ammo - 1);
  if (ammo === 0) {
    if (ammoBox) ammoBox.textContent = 'RECARGANDO...';
    setTimeout(() => {
      ammo = MAX_AMMO;
      updateHud();
    }, 550);
  } else {
    updateHud();
  }

  let hitIndex = -1;
  let bestDist = Infinity;

  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    const cx = ent.x + ent.size / 2;
    const cy = ent.y + ent.size / 2;
    const dist = Math.hypot(aimX - cx, aimY - cy);
    if (dist <= ent.size * 0.7 && dist < bestDist) {
      bestDist = dist;
      hitIndex = i;
    }
  }

  if (hitIndex === -1) {
    triggerFeedback(true);
    showFloatingText('¡FALLASTE!', aimX, aimY - 24, true);
    return;
  }

  const ent = entities[hitIndex];

  if (ent.kind === 'bomb') {
    ent.el.remove();
    entities.splice(hitIndex, 1);
    const restarted = loseLife('¡BOMBA! -1 VIDA');
    if (!restarted) {
      locked = true;
      setTimeout(() => loadMission(missionIndex, false), 550);
    }
    return;
  }

  if (ent.kind === 'decoy') {
    triggerFeedback(true);
    playTone(230, 0.16, 'square');
    showFloatingText('SEÑUELO', aimX, aimY - 24, true);
    return;
  }

  triggerFeedback(false);
  ent.el.remove();
  entities.splice(hitIndex, 1);
  hitsInMission += 1;
  if (navigator.vibrate) navigator.vibrate(40);
  showFloatingText(missionIndex === 2 ? 'HEADSHOT!' : '+RESPECT', aimX, aimY - 24);
  updateHud();

  const m = MISSIONS[missionIndex];
  if (hitsInMission >= m.targets) {
    locked = true;
    stars[missionIndex]?.classList.add('active');

    if (missionIndex + 1 < MISSIONS.length) {
      setTimeout(() => loadMission(missionIndex + 1, true), 650);
    } else {
      clearInterval(timerInterval);
      clearEntities();
      bgMusic?.pause();
      setTimeout(() => {
        gameArea.classList.remove('active');
        if (gameRadar) gameRadar.hidden = true;
        hud.hidden = true;
        passedScreen.classList.add('active');
        playMissionPassed();
      }, 550);
    }
  }
}

gameArea.addEventListener('pointermove', (e) => {
  setReticle(e.clientX, e.clientY);
});

gameArea.addEventListener('pointerdown', (e) => {
  setReticle(e.clientX, e.clientY);
  if (e.pointerType === 'mouse') {
    shootAt(e.clientX, e.clientY);
    return;
  }
  const now = Date.now();
  if (now - lastTapTime <= 320) {
    shootAt(e.clientX, e.clientY);
    lastTapTime = 0;
  } else {
    lastTapTime = now;
  }
});

document.getElementById('btn-start').addEventListener('click', () => {
  unlockAudio();
  lives = MAX_LIVES;
  document.body.classList.remove('allow-scroll');
  startScreen.classList.remove('active');
  passedScreen.classList.remove('active');
  videoScreen.classList.remove('active');
  hud.hidden = false;
  if (gameRadar) gameRadar.hidden = false;
  gameArea.classList.add('active');
  targetAimX = window.innerWidth / 2;
  targetAimY = window.innerHeight / 2;
  aimX = targetAimX;
  aimY = targetAimY;
  bgMusic?.play().catch(() => {});
  loadMission(0, true);
});

document.getElementById('btn-video').addEventListener('click', () => {
  passedScreen.classList.remove('active');
  videoScreen.classList.add('active');
  document.body.classList.add('allow-scroll');
  bgMusic?.pause();
  video.play().catch(() => {});
});