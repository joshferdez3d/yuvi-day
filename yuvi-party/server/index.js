require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const QRCode = require('qrcode');
const os = require('os');
const { GameState } = require('./state');
const { generateAvatarVideo } = require('./gemini');
const { WildRunGame, ANIMALS_DATA, SPECIAL_TILES } = require('./wildrun');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 10 * 1024 * 1024, // 10MB for image uploads
});

const PORT = process.env.PORT || 3000;
const state = new GameState();
const wildRun = new WildRunGame();

// Ensure directories exist
const videosDir = path.join(__dirname, '..', 'public', 'assets', 'videos');
const avatarsDir = path.join(videosDir, 'avatars');
const uploadsDir = path.join(__dirname, '..', 'uploads');
[avatarsDir, uploadsDir].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Multer for avatar image uploads
const storage = multer.diskStorage({
  destination: uploadsDir,
  filename: (req, file, cb) => {
    cb(null, `avatar-${Date.now()}${path.extname(file.originalname)}`);
  },
});
const upload = multer({ storage });

// ─── Static files ───────────────────────────────────────
app.use('/assets', express.static(path.join(__dirname, '..', 'public', 'assets')));

// TV Display
app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'tv', 'index.html')));
app.get('/tv', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'tv', 'index.html')));
app.use('/tv', express.static(path.join(__dirname, '..', 'public', 'tv')));

// GM App
app.get('/gm', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'gm', 'index.html')));
app.use('/gm', express.static(path.join(__dirname, '..', 'public', 'gm')));

// Player App
app.get('/play', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'play', 'index.html')));
app.use('/play', express.static(path.join(__dirname, '..', 'public', 'play')));

// Wild Run animals data endpoint
app.get('/api/wildrun/animals', (req, res) => {
  res.json(ANIMALS_DATA);
});

app.get('/api/wildrun/state', (req, res) => {
  res.json(wildRun.getState());
});

// QR Code endpoint
app.get('/api/qr', async (req, res) => {
  try {
    const localIP = getLocalIP();
    const url = `http://${localIP}:${PORT}/gm`;
    const qrDataUrl = await QRCode.toDataURL(url, { width: 200, margin: 1 });
    res.json({ qr: qrDataUrl, url });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// State API (for initial page loads)
app.get('/api/state', (req, res) => {
  res.json(state.getFullState());
});

// List preset videos
app.get('/api/videos/preset', (req, res) => {
  const presetDir = path.join(videosDir, 'preset');
  try {
    const files = fs.readdirSync(presetDir).filter(f => f.match(/\.(mp4|webm|mov)$/i));
    res.json(files.map(f => ({ name: f.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '), path: `/assets/videos/preset/${f}` })));
  } catch (e) {
    res.json([]);
  }
});

// List avatar videos from disk
app.get('/api/videos/avatars', (req, res) => {
  try {
    const files = fs.readdirSync(avatarsDir).filter(f => f.match(/\.(mp4|webm|mov)$/i));
    res.json(files.map(f => {
      // Extract readable name: "avatar-captain-whiskers-1234567.mp4" → "Captain Whiskers"
      let name = f.replace(/\.[^/.]+$/, '');          // strip extension
      name = name.replace(/^(avatar|raw|celebration)-/, ''); // strip prefix
      name = name.replace(/-\d{10,}$/, '');            // strip trailing timestamp
      name = name.replace(/[-_]/g, ' ').trim();        // dashes to spaces
      name = name.replace(/\b\w/g, c => c.toUpperCase()); // title case
      return { name: name || f, path: `/assets/videos/avatars/${f}`, filename: f };
    }));
  } catch (e) {
    res.json([]);
  }
});

// Avatar upload endpoint
app.post('/api/avatar/upload', upload.single('avatar'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ path: req.file.path, filename: req.file.filename });
});

// ─── Socket.IO ──────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  // Send full state on connect
  socket.emit('state:sync', state.getFullState());

  // ── Player Management ──
  socket.on('player:add', (data, callback) => {
    try {
      const player = state.addPlayer(data.name, data.animal, data.team);
      io.emit('player:added', player);
      io.emit('state:sync', state.getFullState());

      // Also add to Wild Run if not already there
      if (!wildRun.claimedAnimals[data.animal]) {
        try {
          const playerId = data.playerId || ('gm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
          wildRun.addPlayer(playerId, data.animal, data.name, data.team);
          if (!wildRun.isActive) {
            wildRun.turnOrder.push(playerId);
          }
          io.emit('wildrun:playerJoined', { id: playerId, animal: data.animal, name: data.name, team: data.team });
          io.emit('wildrun:state', wildRun.getState());
        } catch (wrErr) {
          // Wild Run add failed (e.g. unknown animal) — not critical
          console.log('[player:add] WR sync skipped:', wrErr.message);
        }
      }

      if (callback) callback({ success: true, player });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('player:remove', (data, callback) => {
    try {
      const removed = state.removePlayer(data.playerId);
      io.emit('player:removed', { playerId: data.playerId });
      io.emit('state:sync', state.getFullState());

      // Also remove from Wild Run if they exist there (match by animal)
      if (removed && removed.animal) {
        const wrPlayerId = wildRun.claimedAnimals[removed.animal];
        if (wrPlayerId) {
          wildRun.removePlayer(wrPlayerId);
          io.emit('wildrun:state', wildRun.getState());
        }
      }

      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('animals:available', (data, callback) => {
    if (callback) callback(state.getAvailableAnimals());
  });

  // ── Team Name Management ──
  socket.on('team:rename', (data) => {
    try {
      const { team, name } = data;
      if (!['red', 'blue'].includes(team)) return;
      if (!name || typeof name !== 'string') return;
      state.teamNames[team] = name.trim().slice(0, 30);
      io.emit('team:renamed', state.teamNames);
    } catch (err) {
      console.error('[Team] Rename error:', err.message);
    }
  });

  // ── Character Name Management ──
  socket.on('player:setCharacterName', (data, callback) => {
    try {
      const { playerId, characterName } = data;
      const player = state.setCharacterName(playerId, characterName);
      io.emit('player:characterNameUpdated', { playerId, characterName: player.characterName });
      io.emit('state:sync', state.getFullState());
      if (callback) callback({ success: true });
    } catch (err) {
      console.error('[Player] Character name error:', err.message);
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // ── Score Management ──
  socket.on('score:update', (data) => {
    try {
      const scores = state.updateScore(data.team, data.delta);
      io.emit('score:updated', scores);
    } catch (err) {
      console.error('[Score] Error:', err.message);
    }
  });

  // ── Duck Tracking (also adds/removes 1 point) ──
  socket.on('duck:add', (data) => {
    try {
      const { duckCounts, scores } = state.addDuck(data.team);
      io.emit('duck:updated', duckCounts);
      io.emit('score:updated', scores);
    } catch (err) {
      console.error('[Duck] Error:', err.message);
    }
  });

  socket.on('duck:remove', (data) => {
    try {
      const { duckCounts, scores } = state.removeDuck(data.team);
      io.emit('duck:updated', duckCounts);
      io.emit('score:updated', scores);
    } catch (err) {
      console.error('[Duck] Error:', err.message);
    }
  });

  // ── Game Management ──
  socket.on('game:setActive', (data) => {
    try {
      state.setActiveGame(data.gameId);
      io.emit('game:activated', { gameId: data.gameId });
      io.emit('state:sync', state.getFullState());
    } catch (err) {
      console.error('[Game] Error:', err.message);
    }
  });

  socket.on('game:complete', (data) => {
    try {
      state.completeGame(data.gameId, data.winnerTeam);
      // Award 100 points to the winning team
      const scores = state.updateScore(data.winnerTeam, 100);
      io.emit('game:completed', { gameId: data.gameId, winnerTeam: data.winnerTeam });
      io.emit('score:updated', scores);
      io.emit('state:sync', state.getFullState());
    } catch (err) {
      console.error('[Game] Error:', err.message);
    }
  });

  socket.on('game:reset', (data) => {
    try {
      // Find the game's previous winner to deduct points
      const game = state.games.find(g => g.id === data.gameId);
      const previousWinner = game ? game.winnerTeam : null;
      state.resetGame(data.gameId);
      // Deduct the 100 points that were awarded
      if (previousWinner) {
        const scores = state.updateScore(previousWinner, -100);
        io.emit('score:updated', scores);
      }
      io.emit('game:reset', { gameId: data.gameId });
      io.emit('state:sync', state.getFullState());
    } catch (err) {
      console.error('[Game] Reset error:', err.message);
    }
  });

  // ── Video Control ──
  socket.on('video:play', (data) => {
    state.setCurrentVideo(data.videoPath);
    io.emit('video:play', { videoPath: data.videoPath });
  });

  socket.on('video:stop', () => {
    state.stopVideo();
    io.emit('video:stop');
  });

  // ── Avatar Management ──
  socket.on('avatar:upload', async (data, callback) => {
    try {
      const { playerId, imageData } = data;
      // imageData is base64
      const buffer = Buffer.from(imageData.split(',')[1], 'base64');
      const filename = `avatar-${playerId}-${Date.now()}.jpg`;
      const filepath = path.join(uploadsDir, filename);
      fs.writeFileSync(filepath, buffer);

      state.setAvatarImage(playerId, `/uploads/${filename}`);
      io.emit('state:sync', state.getFullState());
      if (callback) callback({ success: true, path: filepath });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('avatar:generate', async (data, callback) => {
    try {
      const { playerId } = data;
      const player = state.getPlayer(playerId);
      if (!player) throw new Error('Player not found');
      if (!player.avatarImagePath) throw new Error('No avatar image uploaded');

      const imagePath = path.join(uploadsDir, path.basename(player.avatarImagePath));
      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey || apiKey === 'your_gemini_api_key_here') {
        throw new Error('Gemini API key not configured');
      }

      io.emit('avatar:generating', { playerId, playerName: player.name });

      // Generate video and post-process with rembg for transparent background
      const videoName = player.characterName || player.name;
      const { videoPath: generatedPath } = await generateAvatarVideo(imagePath, apiKey, avatarsDir, player.animal, videoName);
      const videoFilename = path.basename(generatedPath);

      const publicVideoPath = `/assets/videos/avatars/${videoFilename}`;
      state.setAvatarVideo(playerId, publicVideoPath);
      io.emit('avatar:ready', { playerId, videoPath: publicVideoPath, playerName: player.name });
      io.emit('state:sync', state.getFullState());
      if (callback) callback({ success: true, videoPath: publicVideoPath });
    } catch (err) {
      console.error('[Avatar] Generation error:', err.message);
      io.emit('avatar:error', { playerId: data.playerId, error: err.message });
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // ── Wild Run Game Events ──
  socket.on('wildrun:join', (data, callback) => {
    try {
      const player = wildRun.addPlayer(data.playerId || socket.id, data.animal, data.name, data.team);
      io.emit('wildrun:playerJoined', player);
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true, player });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('wildrun:leave', (data, callback) => {
    try {
      wildRun.removePlayer(data.playerId || socket.id);
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('wildrun:setTurnOrder', (data, callback) => {
    try {
      wildRun.setTurnOrder(data.order);
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('wildrun:start', (data, callback) => {
    try {
      wildRun.startGame();
      io.emit('wildrun:state', wildRun.getState());
      io.emit('wildrun:gameStarted');
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // Broadcast rolling animation start to all clients (especially TV)
  socket.on('wildrun:rolling', (data) => {
    socket.broadcast.emit('wildrun:rolling', { playerId: data.playerId });
  });

  socket.on('wildrun:roll', (data, callback) => {
    try {
      const isBonusRoll = data.isBonusRoll || false;
      const player = wildRun.players.find(p => p.id === data.playerId);
      let roll, result;

      // Check if player has double roll (Energy Snack from tile 55)
      if (player && player.doubleRollNext && !isBonusRoll) {
        const roll1 = Math.floor(Math.random() * 6) + 1;
        const roll2 = Math.floor(Math.random() * 6) + 1;
        result = wildRun.processDoubleRoll(roll1, roll2, data.playerId);
        roll = result.bestRoll;
      } else {
        roll = data.roll || (Math.floor(Math.random() * 6) + 1);
        result = wildRun.processRoll(roll, data.playerId, isBonusRoll);
      }

      const rollAgain = result.rollAgain || false;
      const needsReroll = result.needsReroll || false;

      // Broadcast roll result to everyone
      io.emit('wildrun:rollResult', {
        playerId: data.playerId,
        roll,
        result,
        rollAgain,
      });

      // If there are events that need GM confirmation, send them
      const gmEvents = result.events.filter(e =>
        ['special', 'rps', 'ability'].includes(e.type) &&
        ['swap_behind', 'everyone_plus_1', 'stampede', 'rps', 'tiger_pounce', 'water_boost_choose'].includes(e.action || e.effect)
      );

      const hasPendingEvents = gmEvents.length > 0;

      if (hasPendingEvents) {
        io.emit('wildrun:pendingEvents', {
          playerId: data.playerId,
          events: gmEvents,
        });
      }

      // Auto-advance turn after delay so TV can show dice result before switching
      if (!rollAgain && !needsReroll && !hasPendingEvents) {
        setTimeout(() => {
          const nextPlayer = wildRun.advanceTurn();
          io.emit('wildrun:turnAdvanced', { currentPlayer: nextPlayer });
          io.emit('wildrun:state', wildRun.getState());
        }, 4000);
      }

      // Check if speed-up should be prompted to GM
      const speedUpTrigger = wildRun.checkSpeedUpTrigger();
      if (speedUpTrigger) {
        io.emit('wildrun:speedUpPrompt', {
          threshold: speedUpTrigger.threshold,
          maxPos: speedUpTrigger.maxPos,
        });
      }

      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true, roll, result, rollAgain, hasPendingEvents });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('wildrun:advanceTurn', (data, callback) => {
    try {
      const nextPlayer = wildRun.advanceTurn();
      io.emit('wildrun:state', wildRun.getState());
      io.emit('wildrun:turnAdvanced', { currentPlayer: nextPlayer });
      if (callback) callback({ success: true, currentPlayer: nextPlayer });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('wildrun:activateAbility', (data, callback) => {
    try {
      const events = wildRun.activateAbility(data.playerId, data.abilityType, data.targetId);
      io.emit('wildrun:abilityActivated', {
        playerId: data.playerId,
        abilityType: data.abilityType,
        events,
      });
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true, events });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // GM resolves a special tile effect manually
  socket.on('wildrun:resolveEvent', (data, callback) => {
    try {
      const { effect, playerId, targetId, stampedieRoll } = data;
      const player = wildRun.players.find(p => p.id === playerId);
      const events = [];

      if (effect === 'roll_again') {
        // GM says "roll again" — player will re-roll on their turn
        events.push({ type: 'info', icon: '🎲', msg: `${player.name} gets to roll again!` });
      } else if (effect === 'swap_behind') {
        // Find the player directly behind (skip caged players)
        const activePlayers = wildRun.players
          .filter(p => !p.finished && !p.caged && p.id !== playerId && p.position < player.position)
          .sort((a, b) => b.position - a.position);
        if (activePlayers.length > 0) {
          const behind = activePlayers[0];
          const tempPos = player.position;
          player.position = behind.position;
          behind.position = tempPos;
          events.push({ type: 'special', icon: '🔄', msg: `${player.name} swapped with ${behind.name}!` });
        } else {
          events.push({ type: 'info', icon: '🔄', msg: `No eligible player behind to swap with.` });
        }
      } else if (effect === 'everyone_plus_1') {
        wildRun.players.forEach(p => {
          if (!p.finished && !p.caged) p.position = Math.min(100, p.position + 1);
        });
        events.push({ type: 'special', icon: '🎉', msg: 'Animal Parade! Everyone moves +1!' });
        const cagedNames = wildRun.players.filter(p => !p.finished && p.caged).map(p => p.name);
        if (cagedNames.length > 0) {
          events.push({ type: 'info', icon: '🔒', msg: `${cagedNames.join(', ')} — caged, unaffected!` });
        }
      } else if (effect === 'stampede') {
        const sRoll = stampedieRoll || (Math.floor(Math.random() * 6) + 1);
        const affected = [];
        const cagedImmune = [];
        wildRun.players.forEach(p => {
          if (!p.finished) {
            if (p.caged) {
              cagedImmune.push(p.name);
            } else {
              let back = sRoll;
              if (p.animal === 'deer') back += 1;
              p.position = Math.max(1, p.position - back);
              affected.push(p.name);
            }
          }
        });
        events.push({ type: 'special', icon: '🐃', msg: `Stampede! ${affected.join(', ')} move${affected.length === 1 ? 's' : ''} back ${sRoll} spaces!` });
        if (cagedImmune.length > 0) {
          events.push({ type: 'info', icon: '🔒', msg: `${cagedImmune.join(', ')} — caged, immune to stampede!` });
        }
      } else if (effect === 'rps_winner') {
        // targetId lost RPS — go back 2 (caged players are immune)
        const loser = wildRun.players.find(p => p.id === targetId);
        if (loser) {
          if (loser.caged) {
            events.push({ type: 'info', icon: '🔒', msg: `${loser.name} lost RPS but is caged — immune to movement!` });
          } else {
            let back = 2;
            if (loser.animal === 'deer') back += 1;
            loser.position = Math.max(1, loser.position - back);
            events.push({ type: 'special', icon: '✊', msg: `${loser.name} lost Rock-Paper-Scissors! Back ${back} spaces to ${loser.position}.` });
          }
        }
      } else if (effect === 'rps_draw') {
        // No winner — nothing happens
        events.push({ type: 'info', icon: '🤝', msg: 'Rock-Paper-Scissors draw! No one moves.' });
      } else if (effect === 'skip_event') {
        // GM skipped this event — nothing happens
        events.push({ type: 'info', icon: '⏭️', msg: 'Event skipped.' });
      } else if (effect === 'tiger_pounce') {
        // Tiger pounce resolved from pending events
        const target3 = wildRun.players.find(p => p.id === targetId);
        const tiger = wildRun.players.find(p => p.id === playerId);
        if (target3 && tiger) {
          if (target3.caged) {
            events.push({ type: 'info', icon: '🔒', msg: `${target3.name} is caged — immune to pounce!` });
          } else {
            tiger.position = target3.position;
            let back = 2;
            if (target3.animal === 'deer') back += 1;
            target3.position = Math.max(1, target3.position - back);
            events.push({ type: 'ability', icon: '🐯', msg: `Pounce! ${tiger.name} lands on ${target3.name}'s square, pushing them back ${back} to ${target3.position}!` });
          }
        }
      } else if (effect === 'water_boost_single') {
        const target = wildRun.players.find(p => p.id === targetId);
        if (target) {
          if (target.caged) {
            events.push({ type: 'info', icon: '🔒', msg: `${target.name} is caged — immune to Water Boost!` });
          } else {
            let back = 4;
            if (target.animal === 'deer') back += 1;
            target.position = Math.max(1, target.position - back);
            events.push({ type: 'ability', icon: '🦛', msg: `Water Boost! ${target.name} sent back ${back} to ${target.position}!` });
          }
        }
      } else if (effect === 'water_boost_all') {
        const cagedNames = [];
        wildRun.players.forEach(p => {
          if (!p.finished && p.id !== playerId) {
            if (p.caged) {
              cagedNames.push(p.name);
            } else {
              let back = 2;
              if (p.animal === 'deer') back += 1;
              p.position = Math.max(1, p.position - back);
            }
          }
        });
        events.push({ type: 'ability', icon: '🦛', msg: 'Water Boost! All other players sent back 2 spaces!' });
        if (cagedNames.length > 0) {
          events.push({ type: 'info', icon: '🔒', msg: `${cagedNames.join(', ')} — caged, immune!` });
        }
      }

      io.emit('wildrun:eventResolved', { effect, events, state: wildRun.getState() });

      // Auto-advance turn after resolving events (unless the current player has a bonus roll pending)
      const currentPlayer = wildRun.getCurrentPlayer();
      // Don't auto-advance if this is a pounce skip or if player still needs to act
      if (effect !== 'tiger_pounce' || !currentPlayer) {
        // Check if current player has any reason to roll again (handled client-side)
        // For now, auto-advance since event is resolved
      }

      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true, events });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // GM manually adjusts a player's position
  socket.on('wildrun:setPosition', (data, callback) => {
    try {
      const player = wildRun.players.find(p => p.id === data.playerId);
      if (!player) throw new Error('Player not found');
      player.position = Math.max(0, Math.min(100, data.position));
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // GM adds a player to Wild Run directly
  socket.on('wildrun:gmAddPlayer', (data, callback) => {
    try {
      const playerId = data.playerId || ('gm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      const player = wildRun.addPlayer(playerId, data.animal, data.name, data.team);

      // Also add to turn order if game not started yet
      if (!wildRun.isActive) {
        wildRun.turnOrder.push(playerId);
      }

      // Also add to general game state if not already there
      if (!state.players.find(p => p.animal === data.animal)) {
        try {
          const gsPlayer = state.addPlayer(data.name, data.animal, data.team);
          io.emit('player:added', gsPlayer);
          io.emit('state:sync', state.getFullState());
        } catch (gsErr) {
          console.log('[wildrun:gmAddPlayer] GameState sync skipped:', gsErr.message);
        }
      }

      io.emit('wildrun:playerJoined', player);
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true, player });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // GM removes a player from Wild Run
  socket.on('wildrun:gmRemovePlayer', (data, callback) => {
    try {
      // Find the player's animal before removing (for syncing)
      const wrPlayer = wildRun.players.find(p => p.id === data.playerId);
      wildRun.removePlayer(data.playerId);

      // Also remove from general game state (match by animal)
      if (wrPlayer) {
        const gsPlayer = state.players.find(p => p.animal === wrPlayer.animal);
        if (gsPlayer) {
          try {
            state.removePlayer(gsPlayer.id);
            io.emit('player:removed', { playerId: gsPlayer.id });
            io.emit('state:sync', state.getFullState());
          } catch (gsErr) {
            console.log('[wildrun:gmRemovePlayer] GameState sync skipped:', gsErr.message);
          }
        }
      }

      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // GM responds to speed-up prompt
  socket.on('wildrun:speedUpResponse', (data, callback) => {
    try {
      if (data.accept) {
        const results = wildRun.processSpeedUp();
        io.emit('wildrun:speedUpExecuted', { results });
        io.emit('wildrun:state', wildRun.getState());
        if (callback) callback({ success: true, results });
      } else {
        // GM chose to continue as-is
        io.emit('wildrun:speedUpDeclined');
        if (callback) callback({ success: true, declined: true });
      }
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // Pause wild run (hide overlay on TV, return to map)
  socket.on('wildrun:pause', (data, callback) => {
    try {
      wildRun.pauseGame();
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // Resume wild run
  socket.on('wildrun:resume', (data, callback) => {
    try {
      wildRun.resumeGame();
      io.emit('wildrun:state', wildRun.getState());
      if (callback) callback({ success: true });
    } catch (err) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  // Request wild run state
  socket.on('wildrun:getState', (data, callback) => {
    if (callback) callback(wildRun.getState());
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Disconnected: ${socket.id}`);
  });
});

// Serve uploaded files
app.use('/uploads', express.static(uploadsDir));

// ─── Helpers ────────────────────────────────────────────
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// ─── Start ──────────────────────────────────────────────
server.listen(PORT, '0.0.0.0', () => {
  const ip = getLocalIP();
  console.log('');
  console.log('🎉 ═══════════════════════════════════════════');
  console.log(`   Yuvi's Birthday Party Game System`);
  console.log('═══════════════════════════════════════════════');
  console.log(`   TV Display:  http://${ip}:${PORT}/tv`);
  console.log(`   GM App:      http://${ip}:${PORT}/gm`);
  console.log(`   Player App:  http://${ip}:${PORT}/play`);
  console.log('═══════════════════════════════════════════════');
  console.log('');
});
