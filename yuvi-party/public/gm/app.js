// ─── GM Control Panel App ───────────────────────────────
const socket = io();

const ANIMAL_EMOJIS = {
  penguin: '🐧', koala: '🐨', monkey: '🐵', hippo: '🦛', gorilla: '🦍',
  giraffe: '🦒', tiger: '🐯', leopard: '🐆', lion: '🦁', elephant: '🐘',
  fox: '🦊', croc: '🐊', deer: '🦌', raccoon: '🦝'
};

const ALL_ANIMALS = Object.keys(ANIMAL_EMOJIS);

const GAME_ICONS = {
  'game-1': '🦆', 'game-2': '🐦', 'game-3': '🐊', 'game-4': '🎭', 'game-5': '🏇'
};

let gameState = null;
let selectedAnimal = null;
let selectedTeam = null;
let cameraStream = null;
let capturedImageData = null;
let wrState = null; // Wild Run state
let wrAnimalsData = null;

// ─── Panel Navigation ───────────────────────────────────
function showPanel(panelId) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.getElementById(`panel-${panelId}`).classList.add('active');
  document.getElementById('btn-back').classList.remove('hidden');

  const titles = {
    players: 'Players', avatar: 'Avatars', videos: 'Videos',
    scores: 'Scores', map: 'Map Control', wildrun: 'Wild Run'
  };
  document.getElementById('header-title').textContent = titles[panelId] || 'Game Master';

  // Refresh panel data
  if (panelId === 'players') refreshAnimalGrid();
  if (panelId === 'avatar') refreshAvatarSelect();
  if (panelId === 'videos') refreshVideoLists();
  if (panelId === 'map') refreshGameControls();
  if (panelId === 'wildrun') refreshWildRunPanel();
}

function showHome() {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.getElementById('panel-home').classList.add('active');
  document.getElementById('btn-back').classList.add('hidden');
  document.getElementById('header-title').textContent = 'Game Master';
  if (typeof stopCamera === 'function') stopCamera();
}

// ─── Player Management ──────────────────────────────────
function refreshAnimalGrid() {
  const grid = document.getElementById('animal-grid');
  const takenAnimals = gameState ? gameState.players.map(p => p.animal) : [];

  grid.innerHTML = ALL_ANIMALS.map(animal => {
    const taken = takenAnimals.includes(animal);
    const selected = selectedAnimal === animal;
    return `
      <button class="animal-option ${taken ? 'taken' : ''} ${selected ? 'selected' : ''}"
              onclick="selectAnimal('${animal}')" ${taken ? 'disabled' : ''}>
        <span class="emoji">${ANIMAL_EMOJIS[animal]}</span>
        <span>${animal}</span>
      </button>
    `;
  }).join('');
}

function selectAnimal(animal) {
  selectedAnimal = animal;
  refreshAnimalGrid();
}

function selectTeam(team) {
  selectedTeam = team;
  document.querySelectorAll('.team-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.team === team);
  });
}

function addPlayer() {
  const nameInput = document.getElementById('player-name');
  const name = nameInput.value.trim();

  if (!name) return showToast('Enter a player name');
  if (!selectedAnimal) return showToast('Select an animal');
  if (!selectedTeam) return showToast('Select a team');

  socket.emit('player:add', { name, animal: selectedAnimal, team: selectedTeam }, (res) => {
    if (res.success) {
      nameInput.value = '';
      selectedAnimal = null;
      selectedTeam = null;
      document.querySelectorAll('.team-btn').forEach(b => b.classList.remove('selected'));
      refreshAnimalGrid();
      showToast(`${name} added!`, 'success');
    } else {
      showToast(res.error, 'error');
    }
  });
}

function removePlayer(playerId) {
  if (confirm('Remove this player?')) {
    socket.emit('player:remove', { playerId });
  }
}

function renderPlayerList() {
  const list = document.getElementById('player-list');
  if (!gameState || gameState.players.length === 0) {
    list.innerHTML = '<p class="empty-state">No players added yet</p>';
    return;
  }

  // Capture any unsaved character name values from the DOM before re-rendering
  const pendingNames = {};
  document.querySelectorAll('.p-character-input').forEach(input => {
    const pid = input.id.replace('char-name-', '');
    const val = input.value;
    if (val) pendingNames[pid] = val;
  });

  list.innerHTML = gameState.players.map(p => {
    // Use saved server value, but fall back to any unsaved DOM value
    const charName = p.characterName || pendingNames[p.id] || '';
    const isSaved = !!p.characterName;
    return `
    <div class="player-item ${p.team}">
      <div class="p-top-row">
        <span class="p-emoji">${ANIMAL_EMOJIS[p.animal]}</span>
        <span class="p-name">${p.name}</span>
        <span class="p-animal">${p.animal}</span>
        <button class="p-remove" onclick="removePlayer('${p.id}')">✕</button>
      </div>
      <div class="p-character-row">
        <input type="text" class="p-character-input" placeholder="Character name..."
               value="${charName}" maxlength="30"
               id="char-name-${p.id}">
        <button class="p-char-save" onclick="saveCharacterName('${p.id}')">Save</button>
        ${isSaved ? '<span class="p-char-set">✓</span>' : ''}
      </div>
    </div>
  `}).join('');
}

function saveCharacterName(playerId) {
  const input = document.getElementById(`char-name-${playerId}`);
  if (!input) return;
  const trimmed = input.value.trim();

  // Update local state immediately so any re-render shows it
  if (gameState) {
    const p = gameState.players.find(p => p.id === playerId);
    if (p) p.characterName = trimmed || null;
  }

  socket.emit('player:setCharacterName', { playerId, characterName: trimmed || null }, (res) => {
    if (res && res.success) {
      showToast(trimmed ? `Saved: ${trimmed}` : 'Character name cleared', 'success');
    } else if (res) {
      showToast(res.error, 'error');
    }
  });

  // Re-render immediately to show checkmark (don't wait for server round-trip)
  renderPlayerList();
}

// ─── Avatar Video Generator ─────────────────────────────
function refreshAvatarSelect() {
  const select = document.getElementById('avatar-player-select');
  const current = select.value;
  select.innerHTML = '<option value="">Choose a player...</option>';
  if (gameState) {
    gameState.players.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${ANIMAL_EMOJIS[p.animal]} ${p.name}`;
      select.appendChild(opt);
    });
  }
  if (current) select.value = current;
}

function handlePhotoCapture(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    // Resize image to keep upload size reasonable
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement('canvas');
      const maxSize = 800;
      let w = img.width, h = img.height;
      if (w > h && w > maxSize) { h = (h * maxSize) / w; w = maxSize; }
      else if (h > maxSize) { w = (w * maxSize) / h; h = maxSize; }
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      capturedImageData = canvas.toDataURL('image/jpeg', 0.85);

      const preview = document.getElementById('avatar-preview');
      const placeholder = document.getElementById('camera-placeholder');
      preview.src = capturedImageData;
      preview.classList.remove('hidden');
      placeholder.classList.add('hidden');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function clearPhoto() {
  capturedImageData = null;
  document.getElementById('avatar-preview').classList.add('hidden');
  document.getElementById('camera-placeholder').classList.remove('hidden');
  document.getElementById('avatar-file-input').value = '';
}

function generateAvatar() {
  const playerId = document.getElementById('avatar-player-select').value;
  if (!playerId) return showToast('Select a player first');
  if (!capturedImageData) return showToast('Capture a photo first');

  const statusEl = document.getElementById('avatar-status');
  statusEl.className = 'status-message info';
  statusEl.textContent = '⏳ Uploading image...';
  statusEl.classList.remove('hidden');

  const btn = document.getElementById('btn-generate');
  btn.disabled = true;

  // Upload the image first
  socket.emit('avatar:upload', { playerId, imageData: capturedImageData }, (res) => {
    if (!res.success) {
      statusEl.className = 'status-message error';
      statusEl.textContent = '❌ Upload failed: ' + res.error;
      btn.disabled = false;
      return;
    }

    statusEl.textContent = '🎬 Generating animation... This may take a few minutes.';

    // Now trigger generation
    socket.emit('avatar:generate', { playerId }, (genRes) => {
      btn.disabled = false;
      if (genRes.success) {
        statusEl.className = 'status-message success';
        statusEl.textContent = '✅ Avatar video generated!';
      } else {
        statusEl.className = 'status-message error';
        statusEl.textContent = '❌ Generation failed: ' + genRes.error;
      }
    });
  });
}

// ─── Video Player ───────────────────────────────────────
async function refreshVideoLists() {
  // Preset videos
  const presetList = document.getElementById('preset-video-list');
  try {
    const res = await fetch('/api/videos/preset');
    const videos = await res.json();
    if (videos.length > 0) {
      presetList.innerHTML = videos.map(v => `
        <button class="video-item" onclick="playVideoOnTV('${v.path}')">
          <span class="v-icon">🎬</span>
          <span>${v.name}</span>
        </button>
      `).join('');
    } else {
      presetList.innerHTML = '<p class="empty-state">No preset videos. Add .mp4 files to assets/videos/preset/</p>';
    }
  } catch (e) {
    presetList.innerHTML = '<p class="empty-state">Could not load preset videos</p>';
  }

  // Avatar videos — scan the avatars folder on disk
  const avatarList = document.getElementById('avatar-video-list');
  try {
    const avatarRes = await fetch('/api/videos/avatars');
    const avatarVideos = await avatarRes.json();
    if (avatarVideos.length > 0) {
      avatarList.innerHTML = avatarVideos.map(v => `
        <button class="video-item" onclick="playVideoOnTV('${v.path}')">
          <span class="v-icon">🎭</span>
          <span>${v.name}</span>
        </button>
      `).join('');
    } else {
      avatarList.innerHTML = '<p class="empty-state">No avatar videos found</p>';
    }
  } catch (e) {
    avatarList.innerHTML = '<p class="empty-state">Could not load avatar videos</p>';
  }
}

function playVideoOnTV(videoPath) {
  socket.emit('video:play', { videoPath });
  showToast('Playing on TV...', 'success');
}

function stopVideoOnTV() {
  socket.emit('video:stop');
  showToast('Video stopped');
}

// ─── Score Management ───────────────────────────────────
function changeScore(team, delta) {
  socket.emit('score:update', { team, delta });
}

function changeScoreCustom(team, direction) {
  const input = document.getElementById(`${team}-score-input`);
  const value = parseInt(input.value) || 0;
  if (value <= 0) return showToast('Enter a positive number');
  const delta = value * direction;
  socket.emit('score:update', { team, delta });
}

function addDuck(team) {
  socket.emit('duck:add', { team });
}

function removeDuck(team) {
  socket.emit('duck:remove', { team });
}

function renameTeam(team, name) {
  if (!name || !name.trim()) return;
  socket.emit('team:rename', { team, name: name.trim() });
}

function updateTeamNames(teamNames) {
  if (!teamNames) return;
  const redInput = document.getElementById('red-team-name');
  const blueInput = document.getElementById('blue-team-name');
  if (redInput && document.activeElement !== redInput) redInput.value = teamNames.red;
  if (blueInput && document.activeElement !== blueInput) blueInput.value = teamNames.blue;
}

function updateScoreDisplay(scores) {
  document.getElementById('gm-red-score').textContent = scores.red;
  document.getElementById('gm-blue-score').textContent = scores.blue;
}

function updateDuckDisplay(counts) {
  document.getElementById('gm-duck-red').textContent = counts.red;
  document.getElementById('gm-duck-blue').textContent = counts.blue;
}

// ─── Map Control ────────────────────────────────────────
function refreshGameControls() {
  const list = document.getElementById('game-control-list');
  if (!gameState) return;

  list.innerHTML = gameState.games.map(game => {
    let itemClass = '';
    if (game.status === 'active') itemClass = 'active';
    else if (game.status === 'completed') itemClass = `completed-${game.winnerTeam}`;

    let actions = '';
    if (game.status === 'locked') {
      actions = `<button class="btn-activate" onclick="activateGame('${game.id}')">▶ Activate</button>`;
    } else if (game.status === 'active') {
      const pauseAction = game.id === 'game-5' ? 'deactivateWildRun()' : 'deactivateGame()';
      actions = `
        <button class="btn-win-red" onclick="completeGame('${game.id}', 'red')">🔴 Red Wins</button>
        <button class="btn-win-blue" onclick="completeGame('${game.id}', 'blue')">🔵 Blue Wins</button>
        <button class="btn-deactivate" onclick="${pauseAction}">⏸ Pause</button>
        <button class="btn-close-video" onclick="closeVideo()">✕ Close Video</button>
      `;
    } else {
      const winner = game.winnerTeam === 'red' ? '🔴 Red' : '🔵 Blue';
      actions = `
        <span style="color:#888; font-size:13px;">Won by ${winner}</span>
        <button class="btn-undo" onclick="resetGame('${game.id}')">↩ Undo</button>
      `;
    }

    let statusClass = game.status;
    let statusLabel = game.status.charAt(0).toUpperCase() + game.status.slice(1);

    return `
      <div class="game-control-item ${itemClass}">
        <div class="game-header">
          <span class="g-icon">${GAME_ICONS[game.id] || '🎮'}</span>
          <span class="g-name">${game.name}</span>
          <span class="game-status-badge ${statusClass}">${statusLabel}</span>
        </div>
        <div class="game-actions">${actions}</div>
      </div>
    `;
  }).join('');
}

function activateGame(gameId) {
  socket.emit('game:setActive', { gameId });
}

function closeVideo() {
  socket.emit('video:stop');
}

function deactivateGame() {
  socket.emit('game:setActive', { gameId: null });
}

function deactivateWildRun() {
  // Pause the Wild Run engine (hides TV overlay) AND deactivate the main game
  socket.emit('wildrun:pause', {}, () => {
    socket.emit('game:setActive', { gameId: null });
  });
}

function completeGame(gameId, winnerTeam) {
  if (confirm(`Award this game to ${winnerTeam.toUpperCase()} team?`)) {
    socket.emit('game:complete', { gameId, winnerTeam });
  }
}

function resetGame(gameId) {
  if (confirm('Undo this result and set the game back to active?')) {
    socket.emit('game:reset', { gameId });
  }
}

// ─── Wild Run Control ────────────────────────────────────
async function loadWRAnimals() {
  if (wrAnimalsData) return;
  try {
    const res = await fetch('/api/wildrun/animals');
    wrAnimalsData = await res.json();
  } catch (e) {
    console.error('Failed to load WR animals:', e);
  }
}

function refreshWildRunPanel() {
  loadWRAnimals();
  socket.emit('wildrun:getState', {}, (state) => {
    wrState = state;
    renderWRPanel();
  });
}

function renderWRPanel() {
  if (!wrState) return;

  if (wrState.isActive) {
    document.getElementById('wr-setup').classList.add('hidden');
    document.getElementById('wr-active').classList.remove('hidden');
    renderWRActiveTurn();
    renderWRPositions();
    renderWRAdjustSelect();

    // Update pause/resume button
    const pauseBtn = document.getElementById('btn-wr-pause');
    if (pauseBtn) {
      if (wrState.isPaused) {
        pauseBtn.textContent = '▶ Resume';
        pauseBtn.style.background = '#4CAF50';
        pauseBtn.onclick = wrResumeGame;
      } else {
        pauseBtn.textContent = '⏸ Pause';
        pauseBtn.style.background = '#555';
        pauseBtn.onclick = wrPauseGame;
      }
    }
  } else {
    document.getElementById('wr-setup').classList.remove('hidden');
    document.getElementById('wr-active').classList.add('hidden');
    renderWRTurnOrderList();
  }
}

function wrPopulateAnimalSelect() {
  const select = document.getElementById('wr-add-animal');
  if (!wrAnimalsData || !select) return;
  const claimed = wrState ? Object.keys(wrState.claimedAnimals) : [];
  select.innerHTML = Object.entries(wrAnimalsData)
    .filter(([key]) => !claimed.includes(key))
    .map(([key, data]) => `<option value="${key}">${data.emoji} ${data.name}</option>`)
    .join('');
}

function wrGMAddPlayer() {
  const name = document.getElementById('wr-add-name').value.trim();
  const animal = document.getElementById('wr-add-animal').value;
  const team = document.getElementById('wr-add-team').value;
  if (!name) return showToast('Enter a name', 'error');
  if (!animal) return showToast('No animals available', 'error');

  socket.emit('wildrun:gmAddPlayer', { name, animal, team }, (res) => {
    if (res.success) {
      document.getElementById('wr-add-name').value = '';
      showToast(`${name} added!`, 'success');
      refreshWildRunPanel();
    } else {
      showToast(res.error, 'error');
    }
  });
}

function wrGMRemovePlayer(playerId) {
  if (confirm('Remove this player from Wild Run?')) {
    socket.emit('wildrun:gmRemovePlayer', { playerId }, (res) => {
      if (res.success) {
        showToast('Player removed', 'success');
        refreshWildRunPanel();
      } else {
        showToast(res.error, 'error');
      }
    });
  }
}

function renderWRTurnOrderList() {
  wrPopulateAnimalSelect();
  const list = document.getElementById('wr-turn-order-list');
  if (!wrState || wrState.players.length === 0) {
    list.innerHTML = '<p class="empty-state">No players joined yet. Players join at /play or add above.</p>';
    return;
  }

  // Show players in turn order (or default order)
  const ordered = wrState.turnOrder.length > 0
    ? wrState.turnOrder.map(id => wrState.players.find(p => p.id === id)).filter(Boolean)
    : wrState.players;

  list.innerHTML = ordered.map((p, i) => {
    const data = wrAnimalsData ? wrAnimalsData[p.animal] : null;
    const emoji = data ? data.emoji : '❓';
    const teamClass = p.team || '';
    return `
      <div class="wr-order-item ${teamClass}" data-id="${p.id}">
        <span class="wr-order-num">${i + 1}</span>
        <span class="wr-order-emoji">${emoji}</span>
        <span class="wr-order-name">${p.name}</span>
        <span class="wr-order-animal">${p.animal}</span>
        <div class="wr-order-arrows">
          <button onclick="wrMoveOrder('${p.id}', -1)" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button onclick="wrMoveOrder('${p.id}', 1)" ${i === ordered.length - 1 ? 'disabled' : ''}>▼</button>
          <button onclick="wrGMRemovePlayer('${p.id}')" style="color:#ff6b6b">✕</button>
        </div>
      </div>
    `;
  }).join('');
}

function wrMoveOrder(playerId, direction) {
  if (!wrState) return;
  const order = wrState.turnOrder.length > 0
    ? [...wrState.turnOrder]
    : wrState.players.map(p => p.id);

  const idx = order.indexOf(playerId);
  if (idx < 0) return;
  const newIdx = idx + direction;
  if (newIdx < 0 || newIdx >= order.length) return;

  [order[idx], order[newIdx]] = [order[newIdx], order[idx]];

  socket.emit('wildrun:setTurnOrder', { order }, () => {
    refreshWildRunPanel();
  });
}

function wrShuffleTurnOrder() {
  if (!wrState || wrState.players.length === 0) return;
  const ids = wrState.players.map(p => p.id);
  // Fisher-Yates shuffle
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  socket.emit('wildrun:setTurnOrder', { order: ids }, () => {
    refreshWildRunPanel();
    showToast('Turn order shuffled!', 'success');
  });
}

function wrStartGame() {
  if (!wrState || wrState.players.length < 2) {
    return showToast('Need at least 2 players!', 'error');
  }
  if (wrState.turnOrder.length === 0) {
    return showToast('Set turn order first!', 'error');
  }
  if (confirm('Start The Wild Run?')) {
    socket.emit('wildrun:start', {}, (res) => {
      if (res.success) {
        showToast('The Wild Run has begun!', 'success');
        refreshWildRunPanel();
      } else {
        showToast(res.error, 'error');
      }
    });
  }
}

function wrPauseGame() {
  socket.emit('wildrun:pause', {}, (res) => {
    if (res && res.success) {
      showToast('Wild Run paused — TV returned to map', 'success');
      refreshWildRunPanel();
    }
  });
}

function wrResumeGame() {
  socket.emit('wildrun:resume', {}, (res) => {
    if (res && res.success) {
      showToast('Wild Run resumed!', 'success');
      refreshWildRunPanel();
    }
  });
}

function renderWRActiveTurn() {
  if (!wrState) return;

  const current = wrState.currentPlayer;
  const el = document.getElementById('wr-current-turn');

  if (!current) {
    el.innerHTML = '<p class="empty-state">No current player</p>';
    return;
  }

  const data = wrAnimalsData ? wrAnimalsData[current.animal] : null;
  const emoji = data ? data.emoji : '❓';

  el.innerHTML = `
    <div class="wr-turn-card ${current.team}">
      <div class="wr-turn-top">
        <span class="wr-turn-emoji">${emoji}</span>
        <div>
          <div class="wr-turn-name">${current.name}</div>
          <div class="wr-turn-animal">${data ? data.name : current.animal} — Tile ${current.position}</div>
        </div>
      </div>
      ${current.skipNextTurn ? '<div class="wr-turn-flag">⏭ Will skip next turn</div>' : ''}
      ${current.caged ? '<div class="wr-turn-flag">🔒 Caged! Must roll 6</div>' : ''}
      ${current.tiredOut ? '<div class="wr-turn-flag">😴 Tired (−2 next roll)</div>' : ''}
      ${current.doubleRollNext ? '<div class="wr-turn-flag">🎲 Double roll next!</div>' : ''}
    </div>
  `;
}

function renderWRPositions() {
  const list = document.getElementById('wr-positions');
  if (!wrState) return;

  const sorted = [...wrState.players].sort((a, b) => b.position - a.position);

  list.innerHTML = sorted.map(p => {
    const data = wrAnimalsData ? wrAnimalsData[p.animal] : null;
    const emoji = data ? data.emoji : '❓';
    const pct = p.position;
    return `
      <div class="wr-pos-item ${p.team}">
        <span class="wr-pos-emoji">${emoji}</span>
        <span class="wr-pos-name">${p.name}</span>
        <div class="wr-pos-bar">
          <div class="wr-pos-fill ${p.team}" style="width: ${pct}%"></div>
        </div>
        <span class="wr-pos-num">${p.position}</span>
        ${p.finished ? '<span class="wr-pos-finish">🏆</span>' : ''}
      </div>
    `;
  }).join('');
}

function renderWRAdjustSelect() {
  const select = document.getElementById('wr-adjust-player');
  if (!wrState) return;
  select.innerHTML = wrState.players.map(p => {
    const data = wrAnimalsData ? wrAnimalsData[p.animal] : null;
    const emoji = data ? data.emoji : '';
    return `<option value="${p.id}">${emoji} ${p.name} (${p.position})</option>`;
  }).join('');
}

function wrAdvanceTurn() {
  socket.emit('wildrun:advanceTurn', {}, (res) => {
    if (res.success) {
      refreshWildRunPanel();
    } else {
      showToast(res.error, 'error');
    }
  });
}

function wrManualPosition() {
  const playerId = document.getElementById('wr-adjust-player').value;
  const pos = parseInt(document.getElementById('wr-adjust-pos').value);
  if (!playerId || isNaN(pos)) return showToast('Select player and enter position');
  socket.emit('wildrun:setPosition', { playerId, position: pos }, (res) => {
    if (res.success) {
      showToast('Position updated!', 'success');
      refreshWildRunPanel();
    }
  });
}

function wrClearEventSections() {
  document.getElementById('wr-pending-events').classList.add('hidden');
  document.getElementById('wr-events-list').innerHTML = '';
  document.getElementById('wr-last-roll').classList.add('hidden');
  document.getElementById('wr-roll-info').innerHTML = '';
}

function wrResolveEvent(effect, playerId, targetId, extraData) {
  // Hide immediately on click so buttons can't be double-tapped
  wrClearEventSections();

  socket.emit('wildrun:resolveEvent', {
    effect, playerId, targetId, ...extraData
  }, (res) => {
    if (res.success) {
      showToast('Event resolved!', 'success');

      // Auto-advance turn after event resolution
      socket.emit('wildrun:advanceTurn', {}, () => {
        refreshWildRunPanel();
      });
    }
  });
}

// ─── Toast ──────────────────────────────────────────────
function showToast(message, type = 'info') {
  // Simple toast implementation
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.style.cssText = `
      position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%);
      padding: 12px 24px; border-radius: 24px; font-size: 14px; font-weight: 600;
      z-index: 999; transition: opacity 0.3s; pointer-events: none;
      font-family: Segoe UI, system-ui, sans-serif;
    `;
    document.body.appendChild(toast);
  }

  const colors = {
    info: { bg: '#333', color: '#fff' },
    success: { bg: '#1b5e20', color: '#a5d6a7' },
    error: { bg: '#b71c1c', color: '#ef9a9a' },
  };

  const c = colors[type] || colors.info;
  toast.style.background = c.bg;
  toast.style.color = c.color;
  toast.textContent = message;
  toast.style.opacity = '1';

  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.style.opacity = '0';
  }, 2500);
}

// ─── Socket Events ──────────────────────────────────────
socket.on('connect', () => {
  document.getElementById('connection-status').className = 'status-dot connected';
});

socket.on('disconnect', () => {
  document.getElementById('connection-status').className = 'status-dot disconnected';
});

socket.on('state:sync', (state) => {
  gameState = state;
  renderPlayerList();
  updateScoreDisplay(state.scores);
  updateDuckDisplay(state.duckCounts);
  updateTeamNames(state.teamNames);

  // Update whichever panel is active
  const activePanel = document.querySelector('.panel.active');
  if (activePanel) {
    const id = activePanel.id.replace('panel-', '');
    if (id === 'players') refreshAnimalGrid();
    if (id === 'avatar') refreshAvatarSelect();
    if (id === 'videos') refreshVideoLists();
    if (id === 'map') refreshGameControls();
    if (id === 'wildrun') refreshWildRunPanel();
  }
});

socket.on('score:updated', (scores) => {
  if (gameState) gameState.scores = scores;
  updateScoreDisplay(scores);
});

socket.on('team:renamed', (teamNames) => {
  if (gameState) gameState.teamNames = teamNames;
  updateTeamNames(teamNames);
});

socket.on('duck:updated', (counts) => {
  if (gameState) gameState.duckCounts = counts;
  updateDuckDisplay(counts);
});

// ── Wild Run events ──
socket.on('wildrun:state', (state) => {
  wrState = state;
  const activePanel = document.querySelector('.panel.active');
  if (activePanel && activePanel.id === 'panel-wildrun') {
    renderWRPanel();
  }
});

socket.on('wildrun:rollResult', (data) => {
  // Show roll result in pending events section
  if (!wrState) return;
  const player = wrState.players.find(p => p.id === data.playerId);
  if (!player) return;

  const rollInfo = document.getElementById('wr-roll-info');
  const rollSection = document.getElementById('wr-last-roll');
  if (!rollInfo || !rollSection) return;

  rollSection.classList.remove('hidden');

  const animalData = wrAnimalsData ? wrAnimalsData[player.animal] : null;
  const emoji = animalData ? animalData.emoji : '❓';

  let eventsHtml = data.result.events.map(e => `
    <div class="wr-event-item ${e.type}">
      <span>${e.icon}</span> ${e.msg}
    </div>
  `).join('');

  // Show bonus roll indicator
  const bonusRollHtml = data.rollAgain
    ? '<div class="wr-turn-flag" style="color:#ffd700;margin-top:6px;">🎲 Bonus roll incoming — player rolls again!</div>'
    : '';

  rollInfo.innerHTML = `
    <div class="wr-roll-card">
      <div class="wr-roll-header">
        <span>${emoji}</span>
        <span>${player.name}</span>
        <span class="wr-roll-dice">🎲 ${data.roll}</span>
        <span class="wr-roll-moved">${data.result.moved ? `→ Tile ${player.position}` : '(No move)'}</span>
      </div>
      ${eventsHtml}
      ${bonusRollHtml}
    </div>
  `;

  // Check if there are GM-actionable events (roll_again no longer needs GM confirmation)
  const gmEvents = data.result.events.filter(e =>
    ['special', 'rps', 'ability'].includes(e.type) &&
    ['swap_behind', 'everyone_plus_1', 'stampede', 'rps', 'tiger_pounce', 'water_boost_choose'].includes(e.action || e.effect)
  );

  if (gmEvents.length > 0) {
    renderWRPendingEvents(data.playerId, gmEvents);
  }
});

socket.on('wildrun:pendingEvents', (data) => {
  renderWRPendingEvents(data.playerId, data.events);
});

function renderWRPendingEvents(playerId, events) {
  const container = document.getElementById('wr-pending-events');
  const list = document.getElementById('wr-events-list');
  container.classList.remove('hidden');

  list.innerHTML = events.map(e => {
    let actions = '';
    let skipBtn = `<button class="btn-event-action small" style="background:#555" onclick="wrResolveEvent('skip_event','${playerId}')">⏭ Skip</button>`;

    if (e.effect === 'swap_behind') {
      actions = `<button class="btn-event-action" onclick="wrResolveEvent('swap_behind','${playerId}')">🔄 Swap with Player Behind</button>${skipBtn}`;
    } else if (e.effect === 'everyone_plus_1') {
      actions = `<button class="btn-event-action" onclick="wrResolveEvent('everyone_plus_1','${playerId}')">🎉 Everyone +1</button>${skipBtn}`;
    } else if (e.effect === 'stampede') {
      actions = `<button class="btn-event-action" onclick="wrResolveEvent('stampede','${playerId}')">🐃 Roll for Stampede</button>${skipBtn}`;
    } else if (e.action === 'rps') {
      // Show RPS resolution buttons for each involved player + draw option
      const involved = e.involvedPlayers || [];
      actions = `<p style="font-size:12px;color:#aaa;margin:6px 0">Play Rock-Paper-Scissors, then pick the loser:</p>` +
        involved.map(id => {
          const p = wrState.players.find(x => x.id === id);
          return p ? `<button class="btn-event-action small" onclick="wrResolveEvent('rps_winner','${playerId}','${id}')">${p.name} loses</button>` : '';
        }).join(' ') +
        `<button class="btn-event-action small" style="background:#666" onclick="wrResolveEvent('rps_draw','${playerId}')">🤝 Draw (no one moves)</button>`;
    } else if (e.action === 'tiger_pounce') {
      const targets = e.targets || [];
      actions = targets.map(tid => {
        const t = wrState.players.find(p => p.id === tid);
        return t ? `<button class="btn-event-action small" onclick="wrResolveEvent('tiger_pounce','${playerId}','${tid}')">Pounce on ${t.name}</button>` : '';
      }).join(' ') +
      `<button class="btn-event-action small" style="background:#555" onclick="wrResolveEvent('skip_event','${playerId}')">⏭ Skip Pounce</button>`;
    } else if (e.action === 'water_boost_choose') {
      const others = wrState.players.filter(p => p.id !== playerId && !p.finished);
      actions = `<p style="font-size:12px;color:#aaa;margin:6px 0">Choose target:</p>` +
        others.map(t => `<button class="btn-event-action small" onclick="wrResolveEvent('water_boost_single','${playerId}','${t.id}')">${t.name} −4</button>`).join(' ') +
        `<button class="btn-event-action" onclick="wrResolveEvent('water_boost_all','${playerId}')">All Others −2</button>${skipBtn}`;
    }

    return `
      <div class="wr-pending-event">
        <div class="wr-event-msg"><span>${e.icon}</span> ${e.msg}</div>
        <div class="wr-event-actions">${actions}</div>
      </div>
    `;
  }).join('');
}

// ── Clear events on turn advance and event resolution ──
socket.on('wildrun:turnAdvanced', () => {
  wrClearEventSections();
});

socket.on('wildrun:eventResolved', (data) => {
  wrClearEventSections();
  if (data.state) {
    wrState = data.state;
    const activePanel = document.querySelector('.panel.active');
    if (activePanel && activePanel.id === 'panel-wildrun') {
      renderWRPanel();
    }
  }
});

// ── Speed-Up Events ──
socket.on('wildrun:speedUpPrompt', (data) => {
  const modal = document.getElementById('speedup-modal');
  const msg = document.getElementById('speedup-msg');
  msg.textContent = `A player has crossed tile ${data.threshold}! (Leader is at tile ${data.maxPos})`;
  modal.classList.remove('hidden');
});

socket.on('wildrun:speedUpExecuted', (data) => {
  showToast('Speed-up activated! All players moved +15 tiles.', 'success');
  refreshWildRunPanel();
});

socket.on('wildrun:speedUpDeclined', () => {
  showToast('Continuing without speed-up.', 'info');
});

function wrSpeedUpRespond(accept) {
  document.getElementById('speedup-modal').classList.add('hidden');
  socket.emit('wildrun:speedUpResponse', { accept }, (res) => {
    if (res.success) {
      if (accept) {
        showToast('Speed-up executed!', 'success');
      }
      refreshWildRunPanel();
    } else {
      showToast(res.error, 'error');
    }
  });
}

socket.on('avatar:generating', ({ playerName }) => {
  showToast(`Generating video for ${playerName}...`);
});

socket.on('avatar:ready', ({ playerName }) => {
  showToast(`${playerName}'s avatar video is ready!`, 'success');
});

socket.on('avatar:error', ({ error }) => {
  showToast('Avatar generation failed: ' + error, 'error');
});
