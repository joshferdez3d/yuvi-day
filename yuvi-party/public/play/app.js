// ─── Player App for The Wild Run ─────────────────────────
const socket = io();

let animalsData = null;
let myPlayerId = null;
let myAnimal = null;
let myName = null;
let myTeam = null;
let selectedAnimal = null;
let wrState = null; // wildrun state
let isMyTurn = false;
let rolling = false;
let hasRolledThisTurn = false;

// ─── Load animal data ────────────────────────────────────
async function init() {
  try {
    const res = await fetch('/api/wildrun/animals');
    animalsData = await res.json();
    renderAnimalGrid();
  } catch (e) {
    console.error('Failed to load animals data:', e);
  }

  // Check if we previously joined (session storage)
  const saved = sessionStorage.getItem('wildrun_player');
  if (saved) {
    const data = JSON.parse(saved);
    myPlayerId = data.playerId;
    myAnimal = data.animal;
    myName = data.name;
    myTeam = data.team;
    // Verify still valid
    socket.emit('wildrun:getState', {}, (state) => {
      if (state) {
        wrState = state;
        const stillIn = state.players.find(p => p.id === myPlayerId);
        if (stillIn) {
          showCharacterCard();
          if (state.isActive) {
            showScreen('game');
            updateGameScreen();
          }
        } else {
          // Removed, reset
          sessionStorage.removeItem('wildrun_player');
          myPlayerId = null;
          myAnimal = null;
        }
      }
    });
  }
}

// ─── Animal Grid ─────────────────────────────────────────
function renderAnimalGrid() {
  const grid = document.getElementById('animal-pick-grid');
  if (!animalsData) return;

  // Get claimed animals from state
  socket.emit('wildrun:getState', {}, (state) => {
    if (state) wrState = state;
    const claimed = wrState ? Object.keys(wrState.claimedAnimals) : [];

    grid.innerHTML = Object.entries(animalsData).map(([key, data]) => {
      const isTaken = claimed.includes(key);
      const isSelected = selectedAnimal === key;
      // Allow tapping taken animals — they'll get the rejoin flow
      return `
        <button class="animal-pick ${isTaken ? 'taken' : ''} ${isSelected ? 'selected' : ''}"
                onclick="pickAnimal('${key}')">
          <span class="pick-emoji">${data.emoji}</span>
          <span>${data.name}</span>
          ${isTaken ? '<span class="pick-taken-label">Taken</span>' : ''}
        </button>
      `;
    }).join('');

    // Check if we can offer a rejoin option
    checkRejoinOption();
  });
}

function pickAnimal(animal) {
  selectedAnimal = animal;
  renderAnimalGrid();
}

// ─── Rejoin flow ─────────────────────────────────────────
// If player ends up on claim screen but their animal is already claimed on the server,
// show a "Rejoin" button so they can reconnect without needing GM intervention.
function checkRejoinOption() {
  const saved = sessionStorage.getItem('wildrun_player');
  if (!saved || !wrState) return;

  const data = JSON.parse(saved);
  // If their animal is claimed on the server (under their old ID or any ID)
  const animalClaimed = wrState.claimedAnimals[data.animal];
  if (animalClaimed) {
    const area = document.getElementById('rejoin-area');
    const nameSpan = document.getElementById('rejoin-animal-name');
    const animalData = animalsData ? animalsData[data.animal] : null;
    nameSpan.textContent = animalData ? `${animalData.emoji} ${animalData.name}` : data.animal;
    area.classList.remove('hidden');
    // Store rejoin data
    area.dataset.animal = data.animal;
    area.dataset.name = data.name;
    area.dataset.team = data.team;
    area.dataset.oldPlayerId = data.playerId;
    area.dataset.serverPlayerId = animalClaimed;
  }
}

function rejoinAnimal() {
  const area = document.getElementById('rejoin-area');
  const animal = area.dataset.animal;
  const name = area.dataset.name;
  const team = area.dataset.team;
  const serverPlayerId = area.dataset.serverPlayerId;

  // Reconnect using the server's existing player ID for this animal
  myPlayerId = serverPlayerId;
  myAnimal = animal;
  myName = name;
  myTeam = team;

  // Update session storage with the server's player ID
  sessionStorage.setItem('wildrun_player', JSON.stringify({
    playerId: serverPlayerId, animal, name, team,
  }));

  area.classList.add('hidden');
  showCharacterCard();

  // If game is already active, jump straight to game screen
  if (wrState && wrState.isActive) {
    showScreen('game');
    updateGameScreen();
  }
}

// ─── Claim Animal ────────────────────────────────────────
function claimAnimal() {
  const nameInput = document.getElementById('claim-name');
  const name = nameInput.value.trim();
  const errEl = document.getElementById('claim-error');

  if (!name) {
    errEl.textContent = 'Enter your name!';
    errEl.classList.remove('hidden');
    return;
  }
  if (!selectedAnimal) {
    errEl.textContent = 'Pick an animal!';
    errEl.classList.remove('hidden');
    return;
  }

  errEl.classList.add('hidden');

  // Check if this animal is already claimed — attempt rejoin by name match
  if (wrState && wrState.claimedAnimals[selectedAnimal]) {
    const existingPlayerId = wrState.claimedAnimals[selectedAnimal];
    const existingPlayer = wrState.players.find(p => p.id === existingPlayerId);
    if (existingPlayer && existingPlayer.name.toLowerCase() === name.toLowerCase()) {
      // Name matches — rejoin as this player
      myPlayerId = existingPlayerId;
      myAnimal = selectedAnimal;
      myName = existingPlayer.name;
      myTeam = existingPlayer.team;

      sessionStorage.setItem('wildrun_player', JSON.stringify({
        playerId: myPlayerId, animal: myAnimal, name: myName, team: myTeam,
      }));

      showCharacterCard();
      if (wrState.isActive) {
        showScreen('game');
        updateGameScreen();
      }
      return;
    } else {
      errEl.textContent = existingPlayer
        ? `${animalsData[selectedAnimal].name} is taken by ${existingPlayer.name}. Enter their name to rejoin, or pick another animal.`
        : `${animalsData[selectedAnimal].name} is already taken!`;
      errEl.classList.remove('hidden');
      return;
    }
  }

  // Determine team from existing game state players
  // Auto-assign to team with fewer players
  const redCount = wrState ? wrState.players.filter(p => p.team === 'red').length : 0;
  const blueCount = wrState ? wrState.players.filter(p => p.team === 'blue').length : 0;
  const team = redCount <= blueCount ? 'red' : 'blue';

  const playerId = 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  socket.emit('wildrun:join', {
    playerId,
    animal: selectedAnimal,
    name,
    team,
  }, (res) => {
    if (res.success) {
      myPlayerId = playerId;
      myAnimal = selectedAnimal;
      myName = name;
      myTeam = team;

      // Also add to main game state for map tokens
      socket.emit('player:add', { name, animal: selectedAnimal, team });

      // Save to session storage
      sessionStorage.setItem('wildrun_player', JSON.stringify({
        playerId, animal: selectedAnimal, name, team,
      }));

      showCharacterCard();
    } else {
      errEl.textContent = res.error;
      errEl.classList.remove('hidden');
    }
  });
}

// ─── Character Card ──────────────────────────────────────
function showCharacterCard() {
  if (!animalsData || !myAnimal) return;
  const data = animalsData[myAnimal];

  document.getElementById('my-emoji').textContent = data.emoji;
  document.getElementById('my-animal-name').textContent = data.name;
  document.getElementById('my-player-name').textContent = myName;

  const teamBadge = document.getElementById('my-team-badge');
  teamBadge.textContent = myTeam === 'red' ? 'Red Team' : 'Blue Team';
  teamBadge.className = `card-team ${myTeam}`;

  document.getElementById('my-adv-name').textContent = data.advantage.name;
  document.getElementById('my-adv-desc').textContent = data.advantage.desc;
  document.getElementById('my-disadv-name').textContent = data.disadvantage.name;
  document.getElementById('my-disadv-desc').textContent = data.disadvantage.desc;

  showScreen('waiting');
}

// ─── Game Screen ─────────────────────────────────────────
function updateGameScreen() {
  if (!wrState || !myPlayerId) return;

  const me = wrState.players.find(p => p.id === myPlayerId);
  if (!me) return;

  // Mini card
  document.getElementById('game-emoji').textContent = animalsData[myAnimal]?.emoji || '?';
  document.getElementById('game-name').textContent = myName;
  document.getElementById('game-position').textContent = me.position;

  // Advantage/Disadvantage info
  const animalInfo = animalsData[myAnimal];
  if (animalInfo) {
    document.getElementById('game-adv-text').textContent = `${animalInfo.advantage.name}: ${animalInfo.advantage.desc}`;
    document.getElementById('game-disadv-text').textContent = `${animalInfo.disadvantage.name}: ${animalInfo.disadvantage.desc}`;
  }

  // Turn indicator
  const currentPlayer = wrState.currentPlayer;
  isMyTurn = currentPlayer && currentPlayer.id === myPlayerId;
  const turnIndicator = document.getElementById('turn-indicator');
  const turnEmoji = document.getElementById('turn-emoji');
  const turnText = document.getElementById('turn-text');
  const btnRoll = document.getElementById('btn-roll');

  if (isMyTurn) {
    turnIndicator.className = 'turn-indicator my-turn';
    turnEmoji.textContent = '🎲';
    turnText.textContent = "It's YOUR turn!";
    // Only enable roll if not already rolled (pendingBonusRoll means they need to roll again)
    if (!hasRolledThisTurn || pendingBonusRoll) {
      btnRoll.disabled = false;
      document.getElementById('roll-status').textContent = pendingBonusRoll ? '🎲 Bonus roll! Roll again!' : 'Tap to roll!';
    }
  } else if (currentPlayer) {
    turnIndicator.className = 'turn-indicator waiting-turn';
    const cpData = animalsData[currentPlayer.animal];
    turnEmoji.textContent = cpData ? cpData.emoji : '⏳';
    turnText.textContent = `${currentPlayer.name}'s turn`;
    btnRoll.disabled = true;
    document.getElementById('roll-status').textContent = '';
  } else {
    turnIndicator.className = 'turn-indicator waiting-turn';
    turnEmoji.textContent = '⏳';
    turnText.textContent = 'Waiting...';
    btnRoll.disabled = true;
  }

  // Ability button
  updateAbilityButton(me);
}

function updateAbilityButton(me) {
  const area = document.getElementById('ability-area');
  const btn = document.getElementById('btn-ability');
  const iconEl = document.getElementById('ability-icon');
  const textEl = document.getElementById('ability-text');
  const usesEl = document.getElementById('ability-uses');

  let showAbility = false;
  let abilityType = null;
  let usesLeft = 0;
  let maxUses = 0;

  switch (me.animal) {
    case 'leopard':
      abilityType = 'sprint';
      maxUses = 3;
      usesLeft = maxUses - me.sprintUsed;
      showAbility = usesLeft > 0 && isMyTurn;
      iconEl.textContent = '🐆';
      textEl.textContent = 'Sprint! (Double Roll)';
      break;
    case 'deer':
      abilityType = 'gallop';
      maxUses = 2;
      usesLeft = maxUses - me.gallopUsed;
      showAbility = usesLeft > 0 && isMyTurn;
      iconEl.textContent = '🦌';
      textEl.textContent = 'Gallop! (Triple Roll)';
      break;
    case 'lion':
      abilityType = 'roar';
      maxUses = 3;
      usesLeft = maxUses - me.roarUsed;
      showAbility = usesLeft > 0 && isMyTurn;
      iconEl.textContent = '🦁';
      textEl.textContent = 'Royal Roar!';
      break;
    case 'hippo':
      abilityType = 'water_boost';
      maxUses = 2;
      usesLeft = maxUses - me.waterBoostUsed;
      showAbility = usesLeft > 0 && isMyTurn;
      iconEl.textContent = '🦛';
      textEl.textContent = 'Water Boost!';
      break;
    case 'gorilla':
      abilityType = 'mighty_push';
      maxUses = 2;
      usesLeft = maxUses - me.mightyPushUsed;
      showAbility = usesLeft > 0 && isMyTurn;
      iconEl.textContent = '🦍';
      textEl.textContent = 'Mighty Push!';
      break;
  }

  if (showAbility) {
    area.classList.remove('hidden');
    usesEl.textContent = `${usesLeft}/${maxUses} uses left`;
    btn.dataset.abilityType = abilityType;
  } else {
    area.classList.add('hidden');
  }
}

// ─── Dice Rolling ────────────────────────────────────────
let pendingBonusRoll = false; // true when player rolled a 6 and gets another roll

function rollDice() {
  if (!isMyTurn || rolling) return;
  rolling = true;

  const diceFace = document.getElementById('dice-face');
  const btnRoll = document.getElementById('btn-roll');
  btnRoll.disabled = true;

  // Notify TV to start dice animation immediately
  socket.emit('wildrun:rolling', { playerId: myPlayerId });

  // Rolling animation
  diceFace.className = 'dice-face rolling';
  let rollCount = 0;
  const rollInterval = setInterval(() => {
    diceFace.textContent = Math.floor(Math.random() * 6) + 1;
    rollCount++;
    if (rollCount > 15) {
      clearInterval(rollInterval);
      // Send roll to server (server generates actual roll)
      socket.emit('wildrun:roll', { playerId: myPlayerId, isBonusRoll: pendingBonusRoll }, (res) => {
        rolling = false;
        pendingBonusRoll = false;
        hasRolledThisTurn = true;
        if (res.success) {
          diceFace.textContent = res.roll;
          diceFace.className = 'dice-face result';
          document.getElementById('roll-status').textContent = `You rolled a ${res.roll}!`;

          // Show events
          if (res.result && res.result.events) {
            showEvents(res.result.events);
          }

          // If needs reroll (raccoon ability), re-enable after a moment
          if (res.result && res.result.needsReroll) {
            hasRolledThisTurn = false; // reroll doesn't count
            setTimeout(() => {
              btnRoll.disabled = false;
              document.getElementById('roll-status').textContent = 'Free re-roll! Tap to roll again!';
            }, 1500);
          }
          // If rolled a 6 (or fox's 4), player gets a bonus roll
          else if (res.rollAgain) {
            pendingBonusRoll = true;
            setTimeout(() => {
              btnRoll.disabled = false;
              diceFace.className = 'dice-face';
              diceFace.textContent = '?';
              document.getElementById('roll-status').textContent = '🎲 Bonus roll! Roll again!';
            }, 1500);
          }
          // Otherwise, button stays disabled — turn auto-advances on server
        } else {
          diceFace.className = 'dice-face';
          diceFace.textContent = '?';
          document.getElementById('roll-status').textContent = res.error || 'Roll failed';
          btnRoll.disabled = false;
        }
      });
    }
  }, 80);
}

function useAbility() {
  const btn = document.getElementById('btn-ability');
  const abilityType = btn.dataset.abilityType;
  if (!abilityType || !myPlayerId) return;

  socket.emit('wildrun:activateAbility', {
    playerId: myPlayerId,
    abilityType,
  }, (res) => {
    if (res.success) {
      showEvents(res.events);
    } else {
      addEvent({ type: 'warning', icon: '⚠️', msg: res.error });
    }
  });
}

// ─── Events ──────────────────────────────────────────────
function showEvents(events) {
  events.forEach(event => addEvent(event));
}

function addEvent(event) {
  const feed = document.getElementById('events-feed');
  const el = document.createElement('div');
  el.className = `event-item ${event.type}`;
  el.innerHTML = `
    <span class="event-icon">${event.icon}</span>
    <span class="event-msg">${event.msg}</span>
  `;
  feed.insertBefore(el, feed.firstChild);

  // Keep max 15 events
  while (feed.children.length > 15) {
    feed.removeChild(feed.lastChild);
  }
}

// ─── Screen Navigation ──────────────────────────────────
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`screen-${name}`).classList.add('active');
}

// ─── Socket Events ──────────────────────────────────────
socket.on('wildrun:state', (state) => {
  wrState = state;
  if (myPlayerId) {
    // Check if game is active
    if (state.isActive && document.getElementById('screen-waiting').classList.contains('active')) {
      showScreen('game');
    }
    updateGameScreen();
  } else {
    // Re-render animal grid to update claimed status
    renderAnimalGrid();
  }
});

socket.on('wildrun:gameStarted', () => {
  if (myPlayerId) {
    showScreen('game');
    addEvent({ type: 'info', icon: '🏁', msg: 'The Wild Run has begun!' });
  }
});

socket.on('wildrun:rollResult', (data) => {
  // Show other players' roll results
  if (data.playerId !== myPlayerId && wrState) {
    const player = wrState.players.find(p => p.id === data.playerId);
    if (player) {
      addEvent({
        type: 'info',
        icon: '🎲',
        msg: `${player.name} rolled a ${data.roll}!`,
      });
      if (data.result && data.result.events) {
        data.result.events.forEach(e => {
          addEvent(e);
        });
      }
    }
  }
});

socket.on('wildrun:turnAdvanced', (data) => {
  // Update current player in local state
  if (wrState && data.currentPlayer) {
    wrState.currentPlayer = data.currentPlayer;
    wrState.currentTurnIndex = data.currentTurnIndex;
  }

  if (data.currentPlayer && data.currentPlayer.id === myPlayerId) {
    // It's now my turn — reset dice and roll state
    hasRolledThisTurn = false;
    pendingBonusRoll = false;
    document.getElementById('dice-face').className = 'dice-face';
    document.getElementById('dice-face').textContent = '?';
  } else {
    // Not my turn — ensure button is disabled
    hasRolledThisTurn = true;
  }
  updateGameScreen();
});

socket.on('wildrun:abilityActivated', (data) => {
  if (data.playerId !== myPlayerId && data.events) {
    data.events.forEach(e => addEvent(e));
  }
});

socket.on('wildrun:eventResolved', (data) => {
  if (data.events) {
    data.events.forEach(e => addEvent(e));
  }
  // Update local state with resolved positions
  if (data.state) {
    wrState = data.state;
    updateGameScreen();
  }
});

socket.on('wildrun:speedUpExecuted', (data) => {
  addEvent({ type: 'info', icon: '⚡', msg: 'Speed Up! All players moved +15 tiles forward!' });
  if (data.results) {
    data.results.forEach(r => {
      r.events.forEach(e => addEvent(e));
    });
  }
  // State will be updated via wildrun:state event
});

socket.on('wildrun:playerJoined', (player) => {
  if (player.id !== myPlayerId) {
    renderAnimalGrid();
  }
});

// ─── Init ───────────────────────────────────────────────
init();
