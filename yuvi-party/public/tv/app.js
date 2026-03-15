// ─── TV Display App ─────────────────────────────────────
const socket = io();

const ANIMAL_EMOJIS = {
  penguin: '🐧', koala: '🐨', monkey: '🐵', hippo: '🦛', gorilla: '🦍',
  giraffe: '🦒', tiger: '🐯', leopard: '🐆', lion: '🦁', elephant: '🐘',
  fox: '🦊', snake: '🐍', deer: '🦌', raccoon: '🦝'
};

let wrAnimalsData = null;
let wrState = null;
let wrBoardDrawn = false;
let wrEventBannerTimeout = null;

// Game node positions on the map (x, y in SVG viewBox coordinates 1920x880)
const GAME_NODES = [
  { id: 'game-1', x: 280,  y: 520, name: 'Find Baby\nDucks', icon: '🦆' },
  { id: 'game-2', x: 640,  y: 230, name: 'Thirsty\nCrow', icon: '🐦' },
  { id: 'game-3', x: 1000, y: 480, name: 'Hungry\nCroc', icon: '🐊' },
  { id: 'game-4', x: 1300, y: 220, name: 'Mystery\nGame', icon: '🎭' },
  { id: 'game-5', x: 1620, y: 460, name: 'Animal\nDerby', icon: '🏇' },
];

// Character emoji placeholders near each node (will be replaced with images later)
const CHARACTER_DATA = [
  { emoji: '🦆', size: 60, offsetX: -120, offsetY: -20 },
  { emoji: '🐦', size: 55, offsetX: 10, offsetY: -100 },
  { emoji: '🐊', size: 60, offsetX: 110, offsetY: -10 },
  { emoji: '🎭', size: 55, offsetX: -10, offsetY: -100 },
  { emoji: '🏇', size: 55, offsetX: 110, offsetY: -30 },
];

// Stump image dimensions (in SVG units)
const STUMP_W = 150;
const STUMP_H = 95;

// Paths connecting nodes (serpentine route)
const NODE_PATHS = [
  [0, 1], [1, 2], [2, 3], [3, 4]
];

let gameState = null;
let tokenElements = {};
let animationFrameId = null;

// ─── Initialize ─────────────────────────────────────────
function init() {
  drawMapPaths();
  drawGameNodes();
  drawCharacters();
  loadQRCode();
}

// ─── Draw Trail Paths Between Nodes ─────────────────────
function drawMapPaths() {
  const pathsGroup = document.getElementById('map-paths');
  pathsGroup.innerHTML = '';

  NODE_PATHS.forEach(([fromIdx, toIdx]) => {
    const from = GAME_NODES[fromIdx];
    const to = GAME_NODES[toIdx];

    // Curved path between nodes
    const midX = (from.x + to.x) / 2;
    const midY = (from.y + to.y) / 2 - 40;

    const d = `M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`;

    // Trail shadow (wider, darker)
    const shadow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shadow.setAttribute('d', d);
    shadow.setAttribute('stroke', 'rgba(60,30,10,0.25)');
    shadow.setAttribute('stroke-width', '14');
    shadow.setAttribute('fill', 'none');
    shadow.setAttribute('stroke-linecap', 'round');
    pathsGroup.appendChild(shadow);

    // Main trail path (tan/dirt colored, dashed)
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke', 'rgba(180,140,80,0.45)');
    path.setAttribute('stroke-width', '8');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-dasharray', '18,10');
    path.setAttribute('stroke-linecap', 'round');
    pathsGroup.appendChild(path);

    // Dotted center line (lighter)
    const dots = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    dots.setAttribute('d', d);
    dots.setAttribute('stroke', 'rgba(255,220,150,0.3)');
    dots.setAttribute('stroke-width', '3');
    dots.setAttribute('fill', 'none');
    dots.setAttribute('stroke-dasharray', '4,14');
    dots.setAttribute('stroke-linecap', 'round');
    pathsGroup.appendChild(dots);
  });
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

    // Game icon on top of stump
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    icon.setAttribute('y', '-5');
    icon.setAttribute('text-anchor', 'middle');
    icon.setAttribute('font-size', '38');
    icon.setAttribute('class', 'node-icon');
    icon.setAttribute('filter', 'url(#shadow-text)');
    icon.textContent = node.icon;
    g.appendChild(icon);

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

// ─── Draw Character Placeholders Near Nodes ─────────────
function drawCharacters() {
  const charsGroup = document.getElementById('map-characters');
  charsGroup.innerHTML = '';

  GAME_NODES.forEach((node, idx) => {
    const charData = CHARACTER_DATA[idx];
    if (!charData) return;

    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'map-character');
    g.setAttribute('id', `char-${node.id}`);

    // Character emoji (placeholder — will be replaced with images)
    const emoji = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    emoji.setAttribute('x', String(node.x + charData.offsetX));
    emoji.setAttribute('y', String(node.y + charData.offsetY));
    emoji.setAttribute('text-anchor', 'middle');
    emoji.setAttribute('font-size', String(charData.size));
    emoji.setAttribute('filter', 'url(#shadow-text)');
    emoji.textContent = charData.emoji;
    g.appendChild(emoji);

    charsGroup.appendChild(g);
  });
}

// ─── Update Game Node Visual ────────────────────────────
function updateNodeVisual(gameId, status, winnerTeam) {
  const g = document.getElementById(`node-${gameId}`);
  if (!g) return;

  const glowRing = g.querySelector('.glow-ring');
  const stumpImg = g.querySelector('.stump-img');
  const nameBg = g.querySelector('.node-name-bg');

  // Remove all state classes
  g.classList.remove('active', 'completed', 'locked');

  if (status === 'active') {
    g.classList.add('active');
    // Gold glow ring
    if (glowRing) {
      glowRing.setAttribute('stroke', '#ffd700');
      glowRing.setAttribute('stroke-width', '4');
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
    // Team color glow
    if (glowRing) {
      glowRing.setAttribute('stroke', color);
      glowRing.setAttribute('stroke-width', '3');
      glowRing.style.opacity = '0.7';
    }
    if (stumpImg) stumpImg.setAttribute('filter', filterName);
    if (nameBg) {
      nameBg.setAttribute('stroke', color);
      nameBg.setAttribute('stroke-width', '2');
    }
    // Add a checkmark/flag above the stump
    if (!g.querySelector('.completion-flag')) {
      const flag = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      flag.setAttribute('y', '-55');
      flag.setAttribute('text-anchor', 'middle');
      flag.setAttribute('font-size', '30');
      flag.setAttribute('class', 'completion-flag');
      flag.setAttribute('filter', 'url(#shadow-text)');
      flag.textContent = winnerTeam === 'red' ? '🔴' : '🔵';
      g.appendChild(flag);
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

// ─── Player Tokens ──────────────────────────────────────
function renderTokens(players, activeGameId) {
  const tokensGroup = document.getElementById('player-tokens');

  // Find target node position
  let targetNode = GAME_NODES[0]; // default to first node
  if (activeGameId) {
    targetNode = GAME_NODES.find(n => n.id === activeGameId) || GAME_NODES[0];
  }

  // Arrange tokens — red on left side, blue on right side of the stump
  const redPlayers = players.filter(p => p.team === 'red');
  const bluePlayers = players.filter(p => p.team === 'blue');
  const allPlayers = [...redPlayers, ...bluePlayers];

  allPlayers.forEach((player, index) => {
    let tokenG = tokensGroup.querySelector(`#token-${player.id}`);
    const isNew = !tokenG;

    // Position: spread tokens around the stump in two arcs (red left, blue right)
    const isRed = player.team === 'red';
    const teamPlayers = isRed ? redPlayers : bluePlayers;
    const teamIndex = teamPlayers.indexOf(player);
    const teamCount = teamPlayers.length;

    // Arc angle range for each team
    const centerAngle = isRed ? -Math.PI * 0.75 : -Math.PI * 0.25;
    const spread = Math.min(Math.PI * 0.5, teamCount * 0.35);
    const startAngle = centerAngle - spread / 2;
    const angleStep = teamCount > 1 ? spread / (teamCount - 1) : 0;
    const angle = startAngle + teamIndex * angleStep;
    const radius = 115 + Math.floor(teamIndex / 4) * 55;

    const tx = targetNode.x + Math.cos(angle) * radius;
    const ty = targetNode.y + Math.sin(angle) * radius;

    if (isNew) {
      tokenG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      tokenG.setAttribute('id', `token-${player.id}`);

      // Drop shadow
      const shadowCirc = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
      shadowCirc.setAttribute('cx', '0');
      shadowCirc.setAttribute('cy', '28');
      shadowCirc.setAttribute('rx', '18');
      shadowCirc.setAttribute('ry', '6');
      shadowCirc.setAttribute('fill', 'rgba(0,0,0,0.3)');
      tokenG.appendChild(shadowCirc);

      // Border circle (team color)
      const border = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      border.setAttribute('r', '26');
      border.setAttribute('fill', player.team === 'red' ? '#dc2828' : '#2864dc');
      border.setAttribute('stroke', player.team === 'red' ? '#ff6b6b' : '#6bb3ff');
      border.setAttribute('stroke-width', '2');
      border.setAttribute('class', 'token-border');
      tokenG.appendChild(border);

      // Inner circle (wooden/earthy tone)
      const innerCirc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      innerCirc.setAttribute('r', '22');
      innerCirc.setAttribute('fill', '#2a1a0a');
      tokenG.appendChild(innerCirc);

      // Animal emoji
      const emoji = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      emoji.setAttribute('y', '8');
      emoji.setAttribute('text-anchor', 'middle');
      emoji.setAttribute('font-size', '24');
      emoji.textContent = player.emoji || ANIMAL_EMOJIS[player.animal] || '❓';
      tokenG.appendChild(emoji);

      // Player name label
      const nameLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      nameLabel.setAttribute('y', '44');
      nameLabel.setAttribute('text-anchor', 'middle');
      nameLabel.setAttribute('fill', '#fff');
      nameLabel.setAttribute('font-size', '12');
      nameLabel.setAttribute('font-weight', '700');
      nameLabel.setAttribute('font-family', 'Segoe UI, system-ui, sans-serif');
      nameLabel.setAttribute('filter', 'url(#shadow-text)');
      nameLabel.textContent = player.name.length > 10 ? player.name.slice(0, 9) + '…' : player.name;
      tokenG.appendChild(nameLabel);

      tokensGroup.appendChild(tokenG);

      // Appear animation
      tokenG.style.transformOrigin = 'center';
      tokenG.setAttribute('transform', `translate(${tx}, ${ty}) scale(0)`);
      requestAnimationFrame(() => {
        tokenG.setAttribute('transform', `translate(${tx}, ${ty}) scale(1)`);
      });
    }

    // Animate to position
    animateTokenTo(tokenG, tx, ty);
  });

  // Remove tokens for players that no longer exist
  const existingTokens = tokensGroup.querySelectorAll('[id^="token-"]');
  existingTokens.forEach(el => {
    const id = el.id.replace('token-', '');
    if (!players.find(p => p.id === id)) {
      el.remove();
    }
  });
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

// ─── Duck Counter ───────────────────────────────────────
function updateDucks(counts) {
  document.getElementById('duck-red').textContent = counts.red;
  document.getElementById('duck-blue').textContent = counts.blue;
}

// ─── Video Playback ─────────────────────────────────────
function playVideo(videoPath) {
  const isAvatarVideo = videoPath.includes('/avatars/') && videoPath.endsWith('.webm');

  if (isAvatarVideo) {
    playAvatarVideo(videoPath);
  } else {
    playFullscreenVideo(videoPath);
  }
}

function playFullscreenVideo(videoPath) {
  const overlay = document.getElementById('video-overlay');
  const player = document.getElementById('video-player');

  player.querySelector('source').src = videoPath;
  player.load();
  overlay.classList.remove('hidden');

  player.play().catch(err => console.error('Video play failed:', err));

  player.onended = () => {
    stopVideo();
  };
}

function playAvatarVideo(videoPath) {
  const overlay = document.getElementById('avatar-video-overlay');
  const player = document.getElementById('avatar-video-player');

  player.src = videoPath;
  player.load();
  overlay.classList.remove('hidden');

  player.play().catch(err => console.error('Avatar video play failed:', err));

  player.onended = () => {
    stopAvatarVideo();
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
}

function stopAvatarVideo() {
  const overlay = document.getElementById('avatar-video-overlay');
  const player = document.getElementById('avatar-video-player');
  player.pause();
  player.currentTime = 0;
  overlay.classList.add('hidden');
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

// ─── QR Code ────────────────────────────────────────────
async function loadQRCode() {
  try {
    const res = await fetch('/api/qr');
    const data = await res.json();
    document.getElementById('qr-img').src = data.qr;
  } catch (e) {
    console.log('QR code not available');
    document.getElementById('qr-overlay').style.display = 'none';
  }
}

// ─── Socket Events ──────────────────────────────────────
socket.on('state:sync', (state) => {
  gameState = state;
  updateScores(state.scores);
  updateDucks(state.duckCounts);

  // Update all game nodes
  state.games.forEach(game => {
    updateNodeVisual(game.id, game.status, game.winnerTeam);
  });

  // Render player tokens
  renderTokens(state.players, state.activeGameId);

  // Only auto-play video on initial connect (not on every sync)
  if (!gameState._initialized && state.currentVideo) {
    playVideo(state.currentVideo);
  }
  gameState._initialized = true;
});

socket.on('score:updated', (scores) => {
  updateScores(scores);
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

socket.on('video:play', ({ videoPath }) => {
  playVideo(videoPath);
});

socket.on('video:stop', () => {
  stopVideo();
});

socket.on('player:added', (player) => {
  if (gameState) {
    gameState.players.push(player);
    renderTokens(gameState.players, gameState.activeGameId);
  }
});

socket.on('player:removed', ({ playerId }) => {
  if (gameState) {
    gameState.players = gameState.players.filter(p => p.id !== playerId);
    renderTokens(gameState.players, gameState.activeGameId);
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
  drawWRBoard();
}

function hideWildRunOverlay() {
  document.getElementById('wildrun-overlay').classList.add('hidden');
}

// ─── Board Drawing (Canvas) ──────────────────────────────
function drawWRBoard() {
  const canvas = document.getElementById('wr-board-canvas');
  const container = document.getElementById('wr-tv-board');
  canvas.width = container.clientWidth;
  canvas.height = container.clientHeight;
  const ctx = canvas.getContext('2d');

  const W = canvas.width;
  const H = canvas.height;

  // Board layout: 10 columns, 10 rows, serpentine
  const cols = 10;
  const rows = 10;
  const margin = 40;
  const cardW = 260; // space for character card on left
  const diceW = 160; // space for dice on right
  const boardLeft = cardW + margin;
  const boardRight = W - diceW - margin;
  const boardTop = margin;
  const boardBottom = H - margin;
  const cellW = (boardRight - boardLeft) / cols;
  const cellH = (boardBottom - boardTop) / rows;

  ctx.clearRect(0, 0, W, H);

  // Draw tiles
  for (let tile = 1; tile <= 100; tile++) {
    const { x, y } = getTilePosition(tile, cols, rows, boardLeft, boardTop, cellW, cellH);

    // Tile background
    const isSpecial = WR_SPECIAL_TILES[tile];
    if (isSpecial) {
      ctx.fillStyle = 'rgba(255, 215, 0, 0.2)';
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.5)';
    } else {
      ctx.fillStyle = tile % 2 === 0 ? 'rgba(26, 58, 42, 0.6)' : 'rgba(20, 42, 32, 0.6)';
      ctx.strokeStyle = 'rgba(58, 106, 74, 0.4)';
    }

    const r = 4;
    ctx.beginPath();
    ctx.roundRect(x - cellW / 2 + 2, y - cellH / 2 + 2, cellW - 4, cellH - 4, r);
    ctx.fill();
    ctx.stroke();

    // Tile number
    ctx.fillStyle = isSpecial ? '#ffd700' : 'rgba(255,255,255,0.4)';
    ctx.font = `${isSpecial ? 'bold ' : ''}11px "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(tile, x, y - cellH / 5);

    // Special tile emoji
    if (isSpecial) {
      ctx.font = '16px serif';
      ctx.fillText(isSpecial.emoji, x, y + cellH / 5 + 4);
    }

    // Draw player tokens on this tile
    if (wrState) {
      const playersOnTile = wrState.players.filter(p => p.position === tile && !p.finished);
      playersOnTile.forEach((p, idx) => {
        const data = wrAnimalsData ? wrAnimalsData[p.animal] : null;
        const emoji = data ? data.emoji : '?';
        const teamColor = p.team === 'red' ? '#dc2828' : '#2864dc';

        const offsetX = (idx % 3 - 1) * 14;
        const offsetY = Math.floor(idx / 3) * 14 + 4;

        // Token circle
        ctx.beginPath();
        ctx.arc(x + offsetX, y + offsetY + 2, 10, 0, Math.PI * 2);
        ctx.fillStyle = teamColor;
        ctx.fill();

        // Emoji
        ctx.font = '12px serif';
        ctx.textAlign = 'center';
        ctx.fillText(emoji, x + offsetX, y + offsetY + 7);
      });
    }
  }

  // Draw Start and Finish labels
  const startPos = getTilePosition(1, cols, rows, boardLeft, boardTop, cellW, cellH);
  ctx.fillStyle = '#4CAF50';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START', startPos.x, startPos.y + cellH / 2 + 16);

  const finishPos = getTilePosition(100, cols, rows, boardLeft, boardTop, cellW, cellH);
  ctx.fillStyle = '#ffd700';
  ctx.fillText('FINISH 🏆', finishPos.x, finishPos.y - cellH / 2 - 8);

  wrBoardDrawn = true;
}

function getTilePosition(tile, cols, rows, boardLeft, boardTop, cellW, cellH) {
  // Serpentine layout: row 0 = bottom (tiles 1-10), row 1 = tiles 11-20 (right to left), etc.
  const tileIdx = tile - 1;
  const row = Math.floor(tileIdx / cols);
  let col = tileIdx % cols;

  // Odd rows go right-to-left (serpentine)
  if (row % 2 === 1) {
    col = cols - 1 - col;
  }

  // Row 0 is at the bottom
  const x = boardLeft + col * cellW + cellW / 2;
  const y = boardTop + (rows - 1 - row) * cellH + cellH / 2;

  return { x, y };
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

// ─── Character Card ──────────────────────────────────────
function showWRCharacterCard(player) {
  if (!player || !wrAnimalsData) return;

  const card = document.getElementById('wr-tv-card');
  const data = wrAnimalsData[player.animal];
  if (!data) return;

  document.getElementById('wr-tv-emoji').textContent = data.emoji;
  document.getElementById('wr-tv-name').textContent = data.name;
  document.getElementById('wr-tv-player').textContent = player.name;
  document.getElementById('wr-tv-adv').innerHTML = `<strong>${data.advantage.name}</strong>: ${data.advantage.desc}`;
  document.getElementById('wr-tv-disadv').innerHTML = `<strong>${data.disadvantage.name}</strong>: ${data.disadvantage.desc}`;

  card.classList.remove('hidden');
}

// ─── Dice Animation ──────────────────────────────────────
function showWRDiceRoll(roll, callback) {
  const diceEl = document.getElementById('wr-tv-dice');
  const face = document.getElementById('wr-tv-dice-face');

  diceEl.classList.remove('hidden');
  face.className = 'wr-tv-dice-face rolling';

  let count = 0;
  const interval = setInterval(() => {
    face.textContent = Math.floor(Math.random() * 6) + 1;
    count++;
    if (count > 12) {
      clearInterval(interval);
      face.textContent = roll;
      face.className = 'wr-tv-dice-face result';
      if (callback) setTimeout(callback, 2000);
      // Hide after a few seconds
      setTimeout(() => {
        diceEl.classList.add('hidden');
        face.className = 'wr-tv-dice-face';
        face.textContent = '?';
      }, 4000);
    }
  }, 80);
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
  drawWRBoard();

  const current = wrState.currentPlayer;
  if (current) {
    showWRCharacterCard(current);
  }
}

// ─── Wild Run Socket Events ──────────────────────────────
socket.on('wildrun:state', (state) => {
  wrState = state;
  if (state.isActive) {
    loadWRAnimals().then(() => {
      showWildRunOverlay();
      updateWRDisplay();
    });
  }
});

socket.on('wildrun:gameStarted', () => {
  loadWRAnimals().then(() => {
    showWildRunOverlay();
    showWREventBanner('🏁', 'The Wild Run has begun!', 5000);
  });
});

socket.on('wildrun:rollResult', (data) => {
  if (!wrState) return;

  const player = wrState.players.find(p => p.id === data.playerId);
  const playerName = player ? player.name : 'Unknown';

  showWRDiceRoll(data.roll, () => {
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
    // Redraw board
    drawWRBoard();
  });
});

socket.on('wildrun:turnAdvanced', (data) => {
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
    drawWRBoard();
    renderWRTurnBar();
  }, delay);
});

socket.on('wildrun:speedUpDeclined', () => {
  // Nothing to show
});

// Resize handler for board
window.addEventListener('resize', () => {
  if (wrBoardDrawn && wrState && wrState.isActive) {
    drawWRBoard();
  }
});

// ─── Init ───────────────────────────────────────────────
init();
