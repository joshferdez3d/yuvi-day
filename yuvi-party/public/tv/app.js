// ─── TV Display App ─────────────────────────────────────

// ─── User Interaction Tracker ───
// Browsers block autoplay with sound until the user interacts with the page.
let userHasInteracted = false;
let pendingVideoPath = null;
let pendingVideoFreeze = false;

document.addEventListener('click', () => { userHasInteracted = true; }, { once: false });
document.addEventListener('keydown', () => { userHasInteracted = true; }, { once: false });

// ─── Fullscreen ───
function goFullscreen() {
  userHasInteracted = true;
  const el = document.documentElement;
  const rfs = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
  if (rfs) rfs.call(el);

  // If a video was queued while waiting for interaction, play it now
  if (pendingVideoPath) {
    const vp = pendingVideoPath;
    const freeze = pendingVideoFreeze;
    pendingVideoPath = null;
    pendingVideoFreeze = false;
    playFullscreenVideo(vp, freeze);
  }
}

// ─── Background Music ───
const BGM_TRACKS = ['/tv/YuviDay.mp3', '/tv/YuviDay2.mp3'];
let bgmAudio = null;
let bgmIndex = 0;
let bgmStarted = false;

function startBgm() {
  if (bgmStarted) return;
  bgmStarted = true;
  playNextBgmTrack();
}

function playNextBgmTrack() {
  bgmAudio = new Audio(BGM_TRACKS[bgmIndex]);
  bgmAudio.volume = 0.4;
  bgmAudio.addEventListener('ended', () => {
    bgmIndex = (bgmIndex + 1) % BGM_TRACKS.length;
    playNextBgmTrack();
  });
  bgmAudio.addEventListener('error', () => {
    // If track fails to load (e.g. file missing), skip to next
    bgmIndex = (bgmIndex + 1) % BGM_TRACKS.length;
    setTimeout(playNextBgmTrack, 1000);
  });
  bgmAudio.play().catch(() => {
    // Autoplay blocked — wait for user interaction
    bgmStarted = false;
  });
}

function pauseBgm() {
  if (bgmAudio && !bgmAudio.paused) bgmAudio.pause();
}

function resumeBgm() {
  if (!bgmStarted || !bgmAudio) return;
  // If the track ended while paused, start next track
  if (bgmAudio.ended) {
    bgmIndex = (bgmIndex + 1) % BGM_TRACKS.length;
    playNextBgmTrack();
  } else {
    bgmAudio.play().catch(() => {});
  }
}

// Browsers block autoplay until user interacts — start on first click/tap
document.addEventListener('click', () => startBgm(), { once: true });
document.addEventListener('touchstart', () => startBgm(), { once: true });

const socket = io();

const ANIMAL_EMOJIS = {
  penguin: '🐧', koala: '🐨', monkey: '🐵', hippo: '🦛', gorilla: '🦍',
  giraffe: '🦒', tiger: '🐯', leopard: '🐆', lion: '🦁', elephant: '🐘',
  fox: '🦊', croc: '🐊', deer: '🦌', raccoon: '🦝'
};

// Animal icon filenames (mapped to match actual files in /assets/animal-icons/)
const ANIMAL_ICONS = {
  penguin: 'penguinFace.png', koala: 'koalaFace.png', monkey: 'monkeyFace.png',
  hippo: 'hippoFace.png', gorilla: 'gorillaFace.png', giraffe: 'giraffeFace.png',
  tiger: 'tigerFace.png', leopard: 'leopardFace.png', lion: 'lionFace.png',
  elephant: 'elephantFace.png', fox: 'foxFace.png', croc: 'CrocFace.png',
  deer: 'deerFace.png', raccoon: 'raccoonFace.png'
};

function getAnimalIconUrl(animal) {
  const file = ANIMAL_ICONS[animal];
  return file ? `/assets/animal-icons/${file}` : null;
}

function renderTeamAnimals(players) {
  const redContainer = document.getElementById('red-team-animals');
  const blueContainer = document.getElementById('blue-team-animals');

  const redPlayers = players.filter(p => p.team === 'red');
  const bluePlayers = players.filter(p => p.team === 'blue');

  redContainer.innerHTML = redPlayers.map(p => {
    const url = getAnimalIconUrl(p.animal);
    return url ? `<img class="team-animal-icon" src="${url}" alt="${p.animal}" title="${p.name}">` : '';
  }).join('');

  blueContainer.innerHTML = bluePlayers.map(p => {
    const url = getAnimalIconUrl(p.animal);
    return url ? `<img class="team-animal-icon" src="${url}" alt="${p.animal}" title="${p.name}">` : '';
  }).join('');
}

let wrAnimalsData = null;
let wrState = null;
let wrEventBannerTimeout = null;

// Game node positions on the map (x, y in SVG viewBox coordinates 1920x880)
const GAME_NODES = [
  { id: 'game-1', x: 360, y: 600, name: 'Find the\nDucks', icon: '🦆' },
  { id: 'game-2', x: 710, y: 230, name: 'Thirsty\nCrow', icon: '🐦' },
  { id: 'game-3', x: 960, y: 550, name: 'Ostrich\nRace', icon: '🥚' },
  { id: 'game-4', x: 1340, y: 710, name: 'Hungry\nCroc', icon: '🐊' },
  { id: 'game-5', x: 1630, y: 300, name: 'Wild\nRun', icon: '🏇' },
  { id: 'game-6', x: 1300, y: 400, name: 'Pinata', icon: '🪅' },
];

// Character images near each node (multiple images per node supported)
const CHARACTER_DATA = [
  // game-1: Find the Ducks — two ducks side by side
  {
    images: [
      { src: '/tv/duck1.png', w: 130, h: 146, offsetX: -65, offsetY: -120 },
      { src: '/tv/duck2.png', w: 130, h: 146, offsetX: 65, offsetY: -115 },
    ]
  },
  // game-2: Thirsty Crow
  {
    images: [
      { src: '/tv/crow.png', w: 130, h: 130, offsetX: 0, offsetY: -120 },
    ]
  },
  // game-3: Ostrich Race — red and blue ostriches side by side
  {
    images: [
      { src: '/tv/ostrichRed.png', w: 110, h: 148, offsetX: -60, offsetY: -125 },
      { src: '/tv/ostrichBlue.png', w: 110, h: 148, offsetX: 60, offsetY: -125 },
    ]
  },
  // game-4: Hungry Croc
  {
    images: [
      { src: '/tv/croc.png', w: 145, h: 80, offsetX: 0, offsetY: -90 },
    ]
  },
  // game-5: Wild Run
  {
    images: [
      { src: '/tv/wildrun.png', w: 100, h: 105, offsetX: 0, offsetY: -110 },
    ]
  },
  // game-6: Pinata
  {
    images: [
      { src: '/tv/pinata.png', w: 115, h: 115, offsetX: 0, offsetY: -115 },
    ]
  },
];

// Stump image dimensions (in SVG units)
const STUMP_W = 150;
const STUMP_H = 95;

// Paths connecting nodes (serpentine route)
const NODE_PATHS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5]
];

let gameState = null;
let tokenElements = {};
let animationFrameId = null;

// ─── Initialize ─────────────────────────────────────────
function init() {
  drawGameNodes();
  drawCharacters();
}

// ─── Draw Game Nodes (Stumps) ───────────────────────────
function drawGameNodes() {
  const nodesGroup = document.getElementById('game-nodes');
  nodesGroup.innerHTML = '';

  GAME_NODES.forEach((node, idx) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('id', `node-${node.id}`);
    g.setAttribute('class', 'stump-node');
    g.setAttribute('transform', `translate(${node.x}, ${node.y})`);

    // Shadow ellipse under stump
    const shadow = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
    shadow.setAttribute('cx', '0');
    shadow.setAttribute('cy', '18');
    shadow.setAttribute('rx', String(STUMP_W * 0.38));
    shadow.setAttribute('ry', '14');
    shadow.setAttribute('fill', 'rgba(0,0,0,0.35)');
    shadow.setAttribute('class', 'stump-shadow');
    g.appendChild(shadow);

    // Glow ring (visible when active) — ellipse to match stump perspective
    const glow = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
    glow.setAttribute('cx', '0');
    glow.setAttribute('cy', '-5');
    glow.setAttribute('rx', String(STUMP_W * 0.45));
    glow.setAttribute('ry', '38');
    glow.setAttribute('fill', 'none');
    glow.setAttribute('stroke', '#ffd700');
    glow.setAttribute('stroke-width', '4');
    glow.setAttribute('class', 'glow-ring');
    g.appendChild(glow);

    // Stump image
    const stump = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    stump.setAttribute('href', '/tv/stump.png');
    stump.setAttribute('x', String(-STUMP_W / 2));
    stump.setAttribute('y', String(-STUMP_H / 2 - 5));
    stump.setAttribute('width', String(STUMP_W));
    stump.setAttribute('height', String(STUMP_H));
    stump.setAttribute('class', 'stump-img');
    stump.setAttribute('filter', 'url(#shadow-soft)');
    g.appendChild(stump);

    // Name label (below stump, on a wooden sign style)
    const nameLines = node.name.split('\n');

    // Name background pill
    const bgW = 130;
    const bgH = nameLines.length * 20 + 12;
    const nameBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    nameBg.setAttribute('x', String(-bgW / 2));
    nameBg.setAttribute('y', String(48));
    nameBg.setAttribute('width', String(bgW));
    nameBg.setAttribute('height', String(bgH));
    nameBg.setAttribute('rx', '10');
    nameBg.setAttribute('fill', 'rgba(40,25,10,0.8)');
    nameBg.setAttribute('stroke', 'rgba(139,90,43,0.6)');
    nameBg.setAttribute('stroke-width', '1.5');
    nameBg.setAttribute('class', 'node-name-bg');
    g.appendChild(nameBg);

    nameLines.forEach((line, i) => {
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.setAttribute('y', String(66 + i * 20));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('fill', '#e8d5b0');
      text.setAttribute('font-size', '15');
      text.setAttribute('font-weight', '700');
      text.setAttribute('font-family', 'Segoe UI, system-ui, sans-serif');
      text.setAttribute('class', 'node-name-text');
      text.textContent = line;
      g.appendChild(text);
    });

    nodesGroup.appendChild(g);
  });
}

// ─── Draw Character Images Near Nodes ────────────────────
function drawCharacters() {
  const charsGroup = document.getElementById('map-characters');
  charsGroup.innerHTML = '';

  GAME_NODES.forEach((node, idx) => {
    const charData = CHARACTER_DATA[idx];
    if (!charData || !charData.images) return;

    charData.images.forEach((img, imgIdx) => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'map-character');
      g.setAttribute('id', `char-${node.id}-${imgIdx}`);

      const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      image.setAttribute('href', img.src);
      image.setAttribute('x', String(node.x + img.offsetX - img.w / 2));
      image.setAttribute('y', String(node.y + img.offsetY - img.h / 2));
      image.setAttribute('width', String(img.w));
      image.setAttribute('height', String(img.h));
      image.setAttribute('filter', 'url(#shadow-soft)');
      g.appendChild(image);

      charsGroup.appendChild(g);
    });
  });
}

// ─── Update Game Node Visual ────────────────────────────
function updateNodeVisual(gameId, status, winnerTeam) {
  const g = document.getElementById(`node-${gameId}`);
  if (!g) return;

  const glowRing = g.querySelector('.glow-ring');
  const stumpImg = g.querySelector('.stump-img');
  const nameBg = g.querySelector('.node-name-bg');

  // Remove all state classes and old completion flag
  g.classList.remove('active', 'completed', 'locked');
  const oldFlag = g.querySelector('.completion-flag');
  if (oldFlag) oldFlag.remove();

  if (status === 'active') {
    g.classList.add('active');
    // Gold glow ring
    if (glowRing) {
      glowRing.setAttribute('stroke', '#ffd700');
      glowRing.setAttribute('stroke-width', '4');
      glowRing.style.opacity = '1';
    }
    // Apply gold glow filter to stump
    if (stumpImg) stumpImg.setAttribute('filter', 'url(#glow-gold)');
    // Brighten name background
    if (nameBg) {
      nameBg.setAttribute('fill', 'rgba(80,50,10,0.9)');
      nameBg.setAttribute('stroke', 'rgba(255,215,0,0.7)');
      nameBg.setAttribute('stroke-width', '2');
    }
  } else if (status === 'completed' && winnerTeam) {
    g.classList.add('completed');
    const filterName = winnerTeam === 'red' ? 'url(#glow-red)' : 'url(#glow-blue)';
    const color = winnerTeam === 'red' ? '#ff4444' : '#4488ff';
    const bgColor = winnerTeam === 'red' ? 'rgba(180,30,30,0.9)' : 'rgba(30,60,180,0.9)';
    // Team color glow
    if (glowRing) {
      glowRing.setAttribute('stroke', color);
      glowRing.setAttribute('stroke-width', '3');
      glowRing.style.opacity = '0.7';
    }
    if (stumpImg) stumpImg.setAttribute('filter', filterName);
    // Color the name card with the winning team's color
    if (nameBg) {
      nameBg.setAttribute('fill', bgColor);
      nameBg.setAttribute('stroke', color);
      nameBg.setAttribute('stroke-width', '2');
    }
  } else {
    // Locked/default
    g.classList.add('locked');
    if (glowRing) {
      glowRing.setAttribute('stroke', 'transparent');
      glowRing.style.opacity = '0';
    }
    if (stumpImg) stumpImg.setAttribute('filter', 'url(#shadow-soft)');
    if (nameBg) {
      nameBg.setAttribute('fill', 'rgba(40,25,10,0.8)');
      nameBg.setAttribute('stroke', 'rgba(139,90,43,0.6)');
      nameBg.setAttribute('stroke-width', '1.5');
    }
    // Remove completion flag if present
    const flag = g.querySelector('.completion-flag');
    if (flag) flag.remove();
  }
}

// ─── Team Tokens ────────────────────────────────────────
// Two tokens (red & blue) placed on the active game node.
// The leading team's token is larger; tied → same size.
const BASE_TOKEN_R = 56;   // base circle radius
const MAX_TOKEN_R = 78;    // max radius when far ahead
let _lastActiveGameId = null; // remember last active node so tokens don't reset

function renderTokens(players, activeGameId) {
  const tokensGroup = document.getElementById('player-tokens');
  const scores = gameState ? gameState.scores : { red: 0, blue: 0 };
  const teamNames = gameState ? gameState.teamNames : { red: 'Red Team', blue: 'Blue Team' };

  // Track the last active game so tokens stay put after completion
  if (activeGameId) _lastActiveGameId = activeGameId;
  const nodeId = activeGameId || _lastActiveGameId;

  // Find target node position
  let targetNode = GAME_NODES[0];
  if (nodeId) {
    targetNode = GAME_NODES.find(n => n.id === nodeId) || GAME_NODES[0];
  }

  // Compute radii — leading team grows, trailing shrinks slightly
  const diff = scores.red - scores.blue;
  const scaleFactor = Math.min(Math.abs(diff) * 1.5, MAX_TOKEN_R - BASE_TOKEN_R);
  const redR = BASE_TOKEN_R + (diff > 0 ? scaleFactor : diff < 0 ? -scaleFactor * 0.3 : 0);
  const blueR = BASE_TOKEN_R + (diff < 0 ? scaleFactor : diff > 0 ? -scaleFactor * 0.3 : 0);

  const teams = [
    { id: 'team-red', img: '/tv/redToken.png', label: teamNames.red, score: scores.red, r: Math.max(20, redR), offsetX: -35, offsetY: -50 },
    { id: 'team-blue', img: '/tv/blueToken.png', label: teamNames.blue, score: scores.blue, r: Math.max(20, blueR), offsetX: 35, offsetY: -50 },
  ];

  teams.forEach(team => {
    const tx = targetNode.x + team.offsetX;
    const ty = targetNode.y + team.offsetY;
    let tokenG = tokensGroup.querySelector(`#token-${team.id}`);
    const isNew = !tokenG;
    const size = team.r * 2;

    if (isNew) {
      tokenG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      tokenG.setAttribute('id', `token-${team.id}`);

      // Token image
      const img = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      img.setAttribute('class', 'token-img');
      img.setAttribute('href', team.img);
      img.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      tokenG.appendChild(img);

      tokensGroup.appendChild(tokenG);

      // Appear animation
      tokenG.setAttribute('transform', `translate(${tx}, ${ty}) scale(0)`);
      requestAnimationFrame(() => {
        tokenG.setAttribute('transform', `translate(${tx}, ${ty}) scale(1)`);
      });
    }

    // Update sizes and content (works for both new and existing)
    const img = tokenG.querySelector('.token-img');
    img.setAttribute('x', String(-size / 2));
    img.setAttribute('y', String(-size / 2));
    img.setAttribute('width', String(size));
    img.setAttribute('height', String(size));

    // Animate to position
    animateTokenTo(tokenG, tx, ty);
  });

  // Clean up any old per-player tokens from before
  tokensGroup.querySelectorAll('[id^="token-"]:not(#token-team-red):not(#token-team-blue)').forEach(el => el.remove());
}

function animateTokenTo(tokenG, targetX, targetY) {
  const currentTransform = tokenG.getAttribute('transform') || '';
  const match = currentTransform.match(/translate\(([\d.e+-]+),?\s*([\d.e+-]+)\)/);
  let currentX = targetX, currentY = targetY;
  if (match) {
    currentX = parseFloat(match[1]);
    currentY = parseFloat(match[2]);
  }

  const dx = targetX - currentX;
  const dy = targetY - currentY;

  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
    tokenG.setAttribute('transform', `translate(${targetX}, ${targetY})`);
    return;
  }

  const duration = 800;
  const startTime = performance.now();

  function step(time) {
    const elapsed = time - startTime;
    const progress = Math.min(elapsed / duration, 1);
    // Ease out cubic
    const ease = 1 - Math.pow(1 - progress, 3);
    const x = currentX + dx * ease;
    const y = currentY + dy * ease;
    tokenG.setAttribute('transform', `translate(${x}, ${y})`);
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  }
  requestAnimationFrame(step);
}

// ─── Score Updates ──────────────────────────────────────
function updateScores(scores) {
  const redEl = document.getElementById('red-coins');
  const blueEl = document.getElementById('blue-coins');

  const oldRed = parseInt(redEl.textContent);
  const oldBlue = parseInt(blueEl.textContent);

  redEl.textContent = scores.red;
  blueEl.textContent = scores.blue;

  if (scores.red !== oldRed) {
    redEl.classList.remove('score-flash');
    void redEl.offsetWidth;
    redEl.classList.add('score-flash');
  }
  if (scores.blue !== oldBlue) {
    blueEl.classList.remove('score-flash');
    void blueEl.offsetWidth;
    blueEl.classList.add('score-flash');
  }
}

// ─── Team Names ─────────────────────────────────────────
function updateTeamNames(teamNames) {
  const redLabel = document.getElementById('red-team-label');
  const blueLabel = document.getElementById('blue-team-label');
  if (redLabel) redLabel.textContent = teamNames.red.toUpperCase();
  if (blueLabel) blueLabel.textContent = teamNames.blue.toUpperCase();
}

// ─── Duck Counter ───────────────────────────────────────
function updateDucks(counts) {
  document.getElementById('duck-red').textContent = counts.red;
  document.getElementById('duck-blue').textContent = counts.blue;
}

// ─── Video Playback ─────────────────────────────────────
// ─── Game Intro Videos ──────────────────────────────────
const GAME_INTRO_VIDEOS = {
  'game-1': '/assets/videos/preset/DuckIntro.mp4',
  'game-2': '/assets/videos/preset/CrowIntro.mp4',
  'game-3': '/assets/videos/preset/OstrichIntro.mp4',
  'game-4': '/assets/videos/preset/HungryCroc.mp4',
  'game-6': '/assets/videos/preset/Pinata1.mp4',
};

function playVideo(videoPath) {
  const isAvatarVideo = videoPath.includes('/avatars/') && videoPath.endsWith('.webm');

  if (isAvatarVideo) {
    playAvatarVideo(videoPath);
  } else {
    playFullscreenVideo(videoPath);
  }
}

function playFullscreenVideo(videoPath, freezeOnEnd = false) {
  // If user hasn't interacted yet, queue the video and show a prompt
  if (!userHasInteracted) {
    pendingVideoPath = videoPath;
    pendingVideoFreeze = freezeOnEnd;
    console.log('Video queued — waiting for user interaction (click fullscreen button)');
    return;
  }

  const overlay = document.getElementById('video-overlay');
  const player = document.getElementById('video-player');

  player.querySelector('source').src = videoPath;
  player.load();
  overlay.classList.remove('hidden');

  pauseBgm();
  player.play().catch(err => {
    console.warn('Video play failed, retrying muted:', err);
    // Fallback: play muted, then unmute after a moment
    player.muted = true;
    player.play().then(() => {
      setTimeout(() => { player.muted = false; }, 100);
    }).catch(err2 => console.error('Video play failed even muted:', err2));
  });

  player.onended = () => {
    if (freezeOnEnd) {
      // Keep the last frame visible — GM will close it via socket
      player.pause();
    } else {
      stopVideo();
    }
  };
}

function playAvatarVideo(videoPath) {
  const overlay = document.getElementById('avatar-video-overlay');
  const player = document.getElementById('avatar-video-player');
  let loopsLeft = 1; // play twice total

  pauseBgm();
  player.src = videoPath;
  player.load();
  overlay.classList.remove('hidden');

  player.play().catch(err => console.error('Avatar video play failed:', err));

  player.onended = () => {
    if (loopsLeft > 0) {
      loopsLeft--;
      player.currentTime = 0;
      player.play().catch(() => stopAvatarVideo());
    } else {
      stopAvatarVideo();
    }
  };
}

function stopVideo() {
  // Stop fullscreen video
  const overlay = document.getElementById('video-overlay');
  const player = document.getElementById('video-player');
  player.pause();
  player.currentTime = 0;
  overlay.classList.add('hidden');

  // Also stop avatar video if playing
  stopAvatarVideo();
  resumeBgm();
}

function stopAvatarVideo() {
  const overlay = document.getElementById('avatar-video-overlay');
  const player = document.getElementById('avatar-video-player');
  player.pause();
  player.currentTime = 0;
  overlay.classList.add('hidden');
  resumeBgm();
}

// ─── Confetti ───────────────────────────────────────────
function showConfetti(teamColor) {
  const canvas = document.getElementById('confetti-canvas');
  canvas.classList.remove('hidden');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const ctx = canvas.getContext('2d');

  const colors = teamColor === 'red'
    ? ['#ff4444', '#ff6b6b', '#ff8888', '#ffd700', '#ff2222']
    : ['#4488ff', '#6bb3ff', '#88ccff', '#ffd700', '#2266ff'];

  const particles = [];
  for (let i = 0; i < 150; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: -10 - Math.random() * 200,
      vx: (Math.random() - 0.5) * 6,
      vy: Math.random() * 4 + 2,
      size: Math.random() * 8 + 3,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 10,
    });
  }

  let frame = 0;
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      p.rotation += p.rotationSpeed;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    });

    frame++;
    if (frame < 180) {
      requestAnimationFrame(animate);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.add('hidden');
    }
  }
  animate();
}


// ─── Socket Events ──────────────────────────────────────
let _tvInitialized = false;

socket.on('state:sync', (state) => {
  gameState = state;
  updateScores(state.scores);
  updateDucks(state.duckCounts);
  if (state.teamNames) updateTeamNames(state.teamNames);

  // Update all game nodes
  state.games.forEach(game => {
    updateNodeVisual(game.id, game.status, game.winnerTeam);
  });

  // Render player tokens and team animal icons
  renderTokens(state.players, state.activeGameId);
  renderTeamAnimals(state.players);

  // Only auto-play video on initial connect (not on every sync)
  if (!_tvInitialized && state.currentVideo) {
    playVideo(state.currentVideo);
  }
  _tvInitialized = true;
});

socket.on('score:updated', (scores) => {
  if (gameState) gameState.scores = scores;
  updateScores(scores);
  // Re-render tokens so sizes reflect new scores
  if (gameState) renderTokens(gameState.players, gameState.activeGameId);
});

socket.on('team:renamed', (teamNames) => {
  if (gameState) gameState.teamNames = teamNames;
  updateTeamNames(teamNames);
  // Re-render tokens so team names update
  if (gameState) renderTokens(gameState.players, gameState.activeGameId);
});

socket.on('duck:updated', (counts) => {
  updateDucks(counts);
});

socket.on('game:activated', ({ gameId }) => {
  if (gameState) {
    gameState.activeGameId = gameId;
    gameState.games.forEach(g => {
      if (g.id === gameId) g.status = 'active';
    });
    gameState.games.forEach(game => {
      updateNodeVisual(game.id, game.status, game.winnerTeam);
    });
    renderTokens(gameState.players, gameId);

    // Auto-play intro video for this game (freeze on last frame — GM closes it)
    const introVideo = GAME_INTRO_VIDEOS[gameId];
    if (introVideo) {
      playFullscreenVideo(introVideo, true);
    }
  }
});

socket.on('game:completed', ({ gameId, winnerTeam }) => {
  if (gameState) {
    const game = gameState.games.find(g => g.id === gameId);
    if (game) {
      game.status = 'completed';
      game.winnerTeam = winnerTeam;
    }
    gameState.activeGameId = null;
    updateNodeVisual(gameId, 'completed', winnerTeam);
    showConfetti(winnerTeam);
  }
});

socket.on('game:reset', ({ gameId }) => {
  if (gameState) {
    const game = gameState.games.find(g => g.id === gameId);
    if (game) {
      game.status = 'active';
      game.winnerTeam = null;
    }
    gameState.activeGameId = gameId;
    updateNodeVisual(gameId, 'active', null);
    renderTokens(gameState.players, gameId);
  }
});

socket.on('video:play', ({ videoPath }) => {
  playVideo(videoPath);
});

socket.on('video:stop', () => {
  stopVideo();
});

socket.on('player:added', (player) => {
  if (gameState) {
    gameState.players.push(player);
    renderTeamAnimals(gameState.players);
  }
});

socket.on('player:removed', ({ playerId }) => {
  if (gameState) {
    gameState.players = gameState.players.filter(p => p.id !== playerId);
    renderTeamAnimals(gameState.players);
  }
});

socket.on('player:characterNameUpdated', ({ playerId, characterName }) => {
  if (gameState) {
    const player = gameState.players.find(p => p.id === playerId);
    if (player) player.characterName = characterName;
  }
});

// ─── Wild Run TV Display ─────────────────────────────────

// Load animal data for character cards
async function loadWRAnimals() {
  if (wrAnimalsData) return;
  try {
    const res = await fetch('/api/wildrun/animals');
    wrAnimalsData = await res.json();
  } catch (e) {
    console.error('Failed to load WR animals:', e);
  }
}

// Special tile data (mirrored from server for display)
const WR_SPECIAL_TILES = {
  11: { emoji: '🌿', name: 'Jungle Boost' },
  22: { emoji: '🍌', name: 'Banana Treat' },
  33: { emoji: '🕳️', name: 'Snake Pit' },
  44: { emoji: '🛤️', name: 'Shortcut Trail' },
  55: { emoji: '🍎', name: 'Energy Snack' },
  66: { emoji: '🔒', name: 'Caged' },
  77: { emoji: '🎉', name: 'Animal Parade' },
  88: { emoji: '🐃', name: 'Stampede' },
  99: { emoji: '📸', name: 'Photo Finish' },
};

function showWildRunOverlay() {
  document.getElementById('wildrun-overlay').classList.remove('hidden');
}

function hideWildRunOverlay() {
  document.getElementById('wildrun-overlay').classList.add('hidden');
}

// ─── Card Image Display ──────────────────────────────────
// Card images are in /assets/wild-run-cards/{animal}.png
function getCardImagePath(animal) {
  return `/assets/wild-run-cards/${animal}.png`;
}

// ─── Turn Tracker Bar ─────────────────────────────────────
function renderWRTurnBar() {
  const bar = document.getElementById('wr-tv-turn-bar');
  if (!wrState || !wrState.turnOrder || wrState.turnOrder.length === 0) {
    bar.innerHTML = '';
    return;
  }

  bar.innerHTML = wrState.turnOrder.map((id, i) => {
    const p = wrState.players.find(pl => pl.id === id);
    if (!p) return '';
    const data = wrAnimalsData ? wrAnimalsData[p.animal] : null;
    const emoji = data ? data.emoji : '?';
    const isCurrent = wrState.currentTurnIndex === i;
    const classes = [
      'wr-turn-token',
      p.team,
      isCurrent ? 'current' : '',
      p.finished ? 'finished' : '',
      p.skipNextTurn ? 'skipped' : '',
    ].filter(Boolean).join(' ');

    return `
      <div class="${classes}">
        <span class="token-emoji">${emoji}</span>
        <span class="token-name">${p.name}</span>
        <span class="token-pos">${p.position}</span>
      </div>
    `;
  }).join('');
}

// ─── Show Current Player Card ────────────────────────────
function showWRCharacterCard(player) {
  if (!player) return;

  const cardImg = document.getElementById('wr-tv-card-img');
  const nameBar = document.getElementById('wr-tv-player-name');

  cardImg.src = getCardImagePath(player.animal);
  nameBar.textContent = `${player.name}'s Turn`;
}

// ─── Dice Animation ──────────────────────────────────────
let _diceRollingInterval = null;

// Start rolling animation immediately (called when player taps roll on phone)
function startWRDiceRolling() {
  const diceEl = document.getElementById('wr-tv-dice');
  const face = document.getElementById('wr-tv-dice-face');

  // Clear any previous rolling
  if (_diceRollingInterval) clearInterval(_diceRollingInterval);

  diceEl.classList.remove('hidden');
  face.className = 'wr-tv-dice-face rolling';

  _diceRollingInterval = setInterval(() => {
    face.textContent = Math.floor(Math.random() * 6) + 1;
  }, 80);
}

// Show the final result (called when server sends the actual roll)
function showWRDiceResult(roll, callback) {
  const diceEl = document.getElementById('wr-tv-dice');
  const face = document.getElementById('wr-tv-dice-face');

  diceEl.classList.remove('hidden');

  // If no rolling animation was running, do a quick one first
  if (!_diceRollingInterval) {
    face.className = 'wr-tv-dice-face rolling';
    let count = 0;
    const quickRoll = setInterval(() => {
      face.textContent = Math.floor(Math.random() * 6) + 1;
      count++;
      if (count > 8) {
        clearInterval(quickRoll);
        face.textContent = roll;
        face.className = 'wr-tv-dice-face result';
        if (callback) setTimeout(callback, 2000);
      }
    }, 80);
  } else {
    clearInterval(_diceRollingInterval);
    _diceRollingInterval = null;
    face.textContent = roll;
    face.className = 'wr-tv-dice-face result';
    if (callback) setTimeout(callback, 2000);
  }
}

// Reset dice to idle state
function resetWRDice() {
  const face = document.getElementById('wr-tv-dice-face');
  if (_diceRollingInterval) {
    clearInterval(_diceRollingInterval);
    _diceRollingInterval = null;
  }
  face.className = 'wr-tv-dice-face';
  face.textContent = '?';
}

// ─── Event Banner ────────────────────────────────────────
function showWREventBanner(icon, msg, duration = 4000) {
  const banner = document.getElementById('wr-tv-event-banner');
  document.getElementById('wr-tv-event-icon').textContent = icon;
  document.getElementById('wr-tv-event-msg').textContent = msg;
  banner.classList.remove('hidden');

  clearTimeout(wrEventBannerTimeout);
  wrEventBannerTimeout = setTimeout(() => {
    banner.classList.add('hidden');
  }, duration);
}

// ─── Update all WR display ───────────────────────────────
function updateWRDisplay() {
  if (!wrState || !wrState.isActive) return;

  renderWRTurnBar();

  const current = wrState.currentPlayer;
  if (current) {
    showWRCharacterCard(current);
  }
}

// ─── Wild Run Socket Events ──────────────────────────────
socket.on('wildrun:state', (state) => {
  wrState = state;
  if (state.isActive && !state.isPaused) {
    loadWRAnimals().then(() => {
      showWildRunOverlay();
      updateWRDisplay();
    });
  } else if (!state.isActive || state.isPaused) {
    hideWildRunOverlay();
  }
});

socket.on('wildrun:gameStarted', () => {
  loadWRAnimals().then(() => {
    showWildRunOverlay();
    showWREventBanner('🏁', 'The Wild Run has begun!', 5000);
  });
});

// Player started rolling on their phone — start TV dice animation immediately
socket.on('wildrun:rolling', () => {
  startWRDiceRolling();
});

socket.on('wildrun:rollResult', (data) => {
  if (!wrState) return;

  // Show the final result on the dice
  showWRDiceResult(data.roll, () => {
    // After dice settles, show events
    if (data.result && data.result.events) {
      let delay = 0;
      data.result.events.forEach(e => {
        setTimeout(() => {
          showWREventBanner(e.icon, e.msg, 3500);
        }, delay);
        delay += 2000;
      });
    }
  });
});

socket.on('wildrun:turnAdvanced', (data) => {
  // Reset dice before showing next player
  resetWRDice();

  if (data.currentPlayer) {
    const p = data.currentPlayer;
    const pData = wrAnimalsData ? wrAnimalsData[p.animal] : null;
    const emoji = pData ? pData.emoji : '🎲';
    showWREventBanner(emoji, `${p.name}'s turn!`, 3000);
    showWRCharacterCard(p);
  }
  renderWRTurnBar();
});

socket.on('wildrun:abilityActivated', (data) => {
  if (data.events) {
    data.events.forEach((e, i) => {
      setTimeout(() => showWREventBanner(e.icon, e.msg, 4000), i * 2000);
    });
  }
  drawWRBoard();
});

socket.on('wildrun:eventResolved', (data) => {
  // Clear any existing event banner first
  const banner = document.getElementById('wr-tv-event-banner');
  banner.classList.add('hidden');
  clearTimeout(wrEventBannerTimeout);

  if (data.events) {
    data.events.forEach((e, i) => {
      setTimeout(() => showWREventBanner(e.icon, e.msg, 3500), i * 1500);
    });
  }

  // Update player positions from resolved event data
  if (data.state && data.state.players) {
    wrState.players = data.state.players;
  }
  drawWRBoard();
});

// ── Speed-Up Display ──────────────────────────────────────
socket.on('wildrun:speedUpExecuted', (data) => {
  if (!data.results || data.results.length === 0) return;

  // Show big banner first
  showWREventBanner('⚡', 'SPEED UP! All players advance +15 tiles!', 4000);

  // Then show each player's result sequentially
  let delay = 3000;
  data.results.forEach((r) => {
    const pData = wrAnimalsData ? wrAnimalsData[r.animal] : null;
    const emoji = pData ? pData.emoji : '?';

    // Show player move
    setTimeout(() => {
      showWREventBanner(emoji, `${r.playerName}: tile ${r.fromPos} → ${r.toPos}`, 2500);
    }, delay);
    delay += 2000;

    // Show any events for this player
    r.events.forEach(e => {
      setTimeout(() => {
        showWREventBanner(e.icon, e.msg, 3000);
      }, delay);
      delay += 1500;
    });
  });

  // Final redraw after all animations
  setTimeout(() => {
    updateWRDisplay();
    renderWRTurnBar();
  }, delay);
});

socket.on('wildrun:speedUpDeclined', () => {
  // Nothing to show
});

// Resize handler
window.addEventListener('resize', () => {
  if (wrState && wrState.isActive) {
    updateWRDisplay();
  }
});

// ─── Init ───────────────────────────────────────────────
init();
