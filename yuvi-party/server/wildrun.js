// ─── The Wild Run — Game Engine ─────────────────────────
// Tracks positions, turns, abilities, special tiles, and event detection.

const ANIMALS_DATA = {
  fox: {
    name: 'Fox', emoji: '🦊',
    advantage: { name: 'Clever Trick', desc: 'Rolled a 4? Roll again. You convinced everyone you deserve more.' },
    disadvantage: { name: 'Punished for Tricks', desc: 'Go back 2 spaces when you land on a number ending in 7.' },
  },
  leopard: {
    name: 'Leopard', emoji: '🐆',
    advantage: { name: 'Sprint', desc: 'Double your roll (use 3 times in the game).' },
    disadvantage: { name: 'Tired Out', desc: 'After a sprint, minus 2 steps on your next roll.' },
  },
  elephant: {
    name: 'Elephant', emoji: '🐘',
    advantage: { name: 'Kindness Rewarded', desc: 'Land on another player\'s square? Move 2 ahead instead of sharing.' },
    disadvantage: { name: 'Bumped', desc: 'Another player lands on your square? You move 2 steps back.' },
  },
  croc: {
    name: 'Croc', emoji: '🐊',
    advantage: { name: 'Slither', desc: '+2 when you land on numbers ending in 5.' },
    disadvantage: { name: 'Shed Skin', desc: 'Go back 2 spaces if you roll 1.' },
  },
  lion: {
    name: 'Lion', emoji: '🦁',
    advantage: { name: 'Royal Roar', desc: 'Roar and everyone loses a turn. Play twice! (Use 3 times).' },
    disadvantage: { name: 'Long Naps', desc: 'Sleep for a turn when you land on a multiple of 10.' },
  },
  deer: {
    name: 'Deer', emoji: '🦌',
    advantage: { name: 'Gallop', desc: 'Declare "Gallop!" before rolling and triple your roll (use 2 times).' },
    disadvantage: { name: 'Shy & Scared', desc: 'Anytime you move backward, move back 1 extra space.' },
  },
  giraffe: {
    name: 'Giraffe', emoji: '🦒',
    advantage: { name: 'High View', desc: 'Once per game, peek at the next special tile effect before deciding to move.' },
    disadvantage: { name: 'Wobbly', desc: 'Rolled a 1? Skip the next turn.' },
  },
  monkey: {
    name: 'Monkey', emoji: '🐵',
    advantage: { name: 'Swing Ahead', desc: 'Rolled a 5? Jump 2 extra spaces.' },
    disadvantage: { name: 'Banana Peel', desc: 'Landed on a number ending in 3? Skip a turn.' },
  },
  raccoon: {
    name: 'Raccoon', emoji: '🦝',
    advantage: { name: 'Night Runner', desc: 'Free re-roll every time you roll a 1.' },
    disadvantage: { name: 'Distracted', desc: 'Rolled a 6? Move only 3.' },
  },
  tiger: {
    name: 'Tiger', emoji: '🐯',
    advantage: { name: 'Pounce', desc: 'Land within 3 spaces behind someone? Jump to their square and push them back 2. (Optional)' },
    disadvantage: { name: 'Rest Mode', desc: 'Rest for the next turn after you rolled a 5.' },
  },
  penguin: {
    name: 'Penguin', emoji: '🐧',
    advantage: { name: 'Ice Glide', desc: 'Move +1 if you land on an even number.' },
    disadvantage: { name: 'Cold Feet', desc: 'Landed on a multiple of 10? Skip next turn.' },
  },
  koala: {
    name: 'Koala', emoji: '🐨',
    advantage: { name: 'Tree Climber', desc: 'Landing on multiples of 5 → move +2.' },
    disadvantage: { name: 'Sleepy', desc: 'If you roll a 2, skip the next turn.' },
  },
  hippo: {
    name: 'Hippo', emoji: '🦛',
    advantage: { name: 'Water Boost', desc: 'Send another animal back up to 4 steps, or ALL back 2 steps (use 2 times).' },
    disadvantage: { name: 'Heavy Steps', desc: 'Rolled a 6? Move only 5.' },
  },
  gorilla: {
    name: 'Gorilla', emoji: '🦍',
    advantage: { name: 'Mighty Push', desc: 'Push a player directly in front or behind you 5 steps back (use 2 times).' },
    disadvantage: { name: 'Banana Peel', desc: 'Landed on a number ending in 6? Move 5 steps back.' },
  },
};

const SPECIAL_TILES = {
  11: { name: 'Jungle Boost', emoji: '🌿', desc: 'Roll again!', effect: 'roll_again' },
  22: { name: 'Banana Treat', emoji: '🍌', desc: 'Move +2!', effect: 'move_plus_2' },
  33: { name: 'Snake Pit', emoji: '🕳️', desc: 'Swap places with the person behind you!', effect: 'swap_behind' },
  44: { name: 'Shortcut Trail', emoji: '🛤️', desc: 'Jump to 50!', effect: 'jump_to_50' },
  55: { name: 'Energy Snack', emoji: '🍎', desc: 'Next turn: roll twice, choose the best!', effect: 'double_roll_next' },
  66: { name: 'Caged', emoji: '🔒', desc: 'Must roll a 6 to play next turn!', effect: 'caged' },
  77: { name: 'Animal Parade', emoji: '🎉', desc: 'Everyone moves +1!', effect: 'everyone_plus_1' },
  88: { name: 'Stampede', emoji: '🐃', desc: 'Roll die — everyone moves backward that many steps! (once per player)', effect: 'stampede' },
  99: { name: 'Photo Finish', emoji: '📸', desc: 'Must roll exact number to win. Overshoot = bounce back!', effect: 'photo_finish' },
};

class WildRunGame {
  constructor() {
    this.players = [];         // { id, animal, name, team, position, turnsTaken, skipNextTurn, ... }
    this.turnOrder = [];       // array of player IDs in play order
    this.currentTurnIndex = 0;
    this.isActive = false;
    this.isPaused = false;     // true when game is paused (TV hides overlay)
    this.pendingEvents = [];   // events waiting for GM confirmation
    this.moveLog = [];         // history of all moves
    this.claimedAnimals = {};  // animal -> playerId
    this.speedUpUsed = false;  // whether speed-up has been activated
    this.speedUpPrompted50 = false;  // whether GM was prompted at tile 50
    this.speedUpPrompted60 = false;  // whether GM was prompted at tile 60
  }

  // ── Setup ──
  addPlayer(playerId, animal, name, team) {
    if (this.claimedAnimals[animal]) throw new Error(`${animal} already claimed`);
    if (!ANIMALS_DATA[animal]) throw new Error(`Unknown animal: ${animal}`);

    const player = {
      id: playerId,
      animal,
      name,
      team,
      position: 0,       // 0 = not started, 1-100
      turnsTaken: 0,
      skipNextTurn: false,
      caged: false,        // must roll 6
      cagedTurns: 0,       // how many turns spent caged (auto-free after 3)
      doubleRollNext: false,
      sprintUsed: 0,       // leopard: max 3
      gallopUsed: 0,       // deer: max 2
      roarUsed: 0,         // lion: max 3
      waterBoostUsed: 0,   // hippo: max 2
      mightyPushUsed: 0,   // gorilla: max 2
      tiredOut: false,      // leopard after sprint
      triggeredStampede: false, // has this player triggered a stampede on tile 88
      lastRoll: null,
      finished: false,
    };

    this.players.push(player);
    this.claimedAnimals[animal] = playerId;
    return player;
  }

  removePlayer(playerId) {
    const player = this.players.find(p => p.id === playerId);
    if (player) {
      delete this.claimedAnimals[player.animal];
      this.players = this.players.filter(p => p.id !== playerId);
      this.turnOrder = this.turnOrder.filter(id => id !== playerId);
    }
  }

  setTurnOrder(playerIds) {
    this.turnOrder = playerIds;
    this.currentTurnIndex = 0;
  }

  startGame() {
    if (this.turnOrder.length === 0) throw new Error('Set turn order first');
    this.isActive = true;
    this.isPaused = false;
    this.currentTurnIndex = 0;
    this.players.forEach(p => { p.position = 0; p.turnsTaken = 0; });
  }

  pauseGame() {
    if (!this.isActive) throw new Error('Game is not active');
    this.isPaused = true;
  }

  resumeGame() {
    if (!this.isActive) throw new Error('Game is not active');
    this.isPaused = false;
  }

  getCurrentPlayer() {
    if (!this.isActive || this.turnOrder.length === 0) return null;
    const id = this.turnOrder[this.currentTurnIndex];
    return this.players.find(p => p.id === id);
  }

  // ── Dice Roll & Move ──
  processRoll(roll, playerId, isBonusRoll = false) {
    const player = this.players.find(p => p.id === playerId);
    if (!player) throw new Error('Player not found');

    const events = [];
    player.lastRoll = roll;
    if (!isBonusRoll) player.turnsTaken++;

    let effectiveRoll = roll;
    let newPosition = player.position;
    let rollAgain = false; // Will be true when player rolls a 6

    // ── Pre-move checks (modify the roll) ──

    // Caged: must roll 6 (auto-free after 3 failed turns)
    if (player.caged) {
      if (roll === 6) {
        player.caged = false;
        player.cagedTurns = 0;
        events.push({ type: 'info', icon: '🔓', msg: `${player.name} rolled a 6 and breaks free from the cage!` });
        // Breaking free with a 6 grants a bonus roll
        rollAgain = true;
        events.push({ type: 'info', icon: '🎲', msg: `Rolled a 6 — bonus roll!` });
        return { events, player, moved: false, rollAgain };
      } else {
        player.cagedTurns++;
        if (player.cagedTurns >= 3) {
          player.caged = false;
          player.cagedTurns = 0;
          events.push({ type: 'info', icon: '🔓', msg: `${player.name} has been caged for 3 turns — automatically freed! Plays next turn.` });
        } else {
          events.push({ type: 'warning', icon: '🔒', msg: `${player.name} is caged! Rolled ${roll}, needs a 6. (${player.cagedTurns}/3 turns)` });
        }
        return { events, player, moved: false, rollAgain: false };
      }
    }

    // Skip turn (only on regular rolls, not bonus rolls)
    if (player.skipNextTurn && !isBonusRoll) {
      player.skipNextTurn = false;
      events.push({ type: 'warning', icon: '⏭️', msg: `${player.name} skips this turn!` });
      return { events, player, moved: false, rollAgain: false };
    }

    // (Elephant Slow Start removed — replaced with Bumped disadvantage in post-move checks)

    // Raccoon: re-roll on 1
    if (player.animal === 'raccoon' && roll === 1) {
      events.push({ type: 'advantage', icon: '🦝', msg: `Night Runner! ${player.name} rolled a 1 — free re-roll!`, action: 'reroll' });
      return { events, player, moved: false, needsReroll: true, rollAgain: false };
    }

    // ── Standard roll-again-on-6 rule ──
    if (roll === 6) {
      rollAgain = true;
      events.push({ type: 'info', icon: '🎲', msg: `Rolled a 6 — bonus roll!` });
    }

    // Snake: shed skin on 1
    if (player.animal === 'croc' && roll === 1) {
      events.push({ type: 'disadvantage', icon: '🐊', msg: `Shed Skin! ${player.name} rolled 1 — go back 2 spaces.` });
      effectiveRoll = -2;
    }

    // Raccoon: distracted on 6
    if (player.animal === 'raccoon' && roll === 6) {
      events.push({ type: 'disadvantage', icon: '🦝', msg: `Distracted! ${player.name} rolled 6 but moves only 3.` });
      effectiveRoll = 3;
    }

    // Hippo: heavy steps on 6
    if (player.animal === 'hippo' && roll === 6) {
      events.push({ type: 'disadvantage', icon: '🦛', msg: `Heavy Steps! ${player.name} rolled 6 but moves only 5.` });
      effectiveRoll = 5;
    }

    // Tiger: rest after rolling 5
    if (player.animal === 'tiger' && roll === 5) {
      events.push({ type: 'disadvantage', icon: '🐯', msg: `Rest Mode! ${player.name} rolled 5 — must rest next turn.` });
      player.skipNextTurn = true;
    }

    // Leopard: tired out (after sprint)
    if (player.animal === 'leopard' && player.tiredOut) {
      events.push({ type: 'disadvantage', icon: '🐆', msg: `Tired Out! ${player.name} loses 2 steps from sprint fatigue.` });
      effectiveRoll = Math.max(1, effectiveRoll - 2);
      player.tiredOut = false;
    }

    // Fox: clever trick on 4 (also gives roll again — can chain with 6)
    if (player.animal === 'fox' && roll === 4) {
      rollAgain = true;
      events.push({ type: 'advantage', icon: '🦊', msg: `Clever Trick! ${player.name} rolled 4 — roll again!`, action: 'reroll' });
    }

    // Monkey: swing ahead on 5
    if (player.animal === 'monkey' && roll === 5) {
      events.push({ type: 'advantage', icon: '🐵', msg: `Swing Ahead! ${player.name} rolled 5 — jump 2 extra spaces!` });
      effectiveRoll = 7;
    }

    // ── Calculate new position ──
    if (effectiveRoll < 0) {
      // Moving backward
      let backAmount = Math.abs(effectiveRoll);
      if (player.animal === 'deer') {
        backAmount += 1;
        events.push({ type: 'disadvantage', icon: '🦌', msg: `Shy & Scared! ${player.name} moves 1 extra step back.` });
      }
      newPosition = Math.max(1, player.position - backAmount);
    } else {
      newPosition = player.position + effectiveRoll;
    }

    // Finish line & Photo Finish overshoot
    if (newPosition >= 100) {
      const overshoot = newPosition - 100;
      if (overshoot > 0) {
        // Bounce back from overshooting
        newPosition = 100 - overshoot;
        events.push({ type: 'warning', icon: '📸', msg: `Photo Finish! Overshot by ${overshoot} — bounced back to ${newPosition}!` });
      } else {
        // Exact landing on 100 — player finishes!
        newPosition = 100;
        player.finished = true;
        events.push({ type: 'success', icon: '🏆', msg: `${player.name} crosses the finish line!` });
      }
    }

    // Clamp
    newPosition = Math.max(0, Math.min(100, newPosition));
    player.position = newPosition;

    // ── Post-move checks (based on landing position) ──
    const initialLandingPosition = newPosition; // save before advantages modify it

    // Fox: punished on numbers ending in 7
    if (player.animal === 'fox' && newPosition % 10 === 7 && effectiveRoll > 0) {
      events.push({ type: 'disadvantage', icon: '🦊', msg: `Punished for Tricks! Landed on ${newPosition} (ends in 7) — go back 2.` });
      let back = 2;
      player.position = Math.max(1, player.position - back);
      newPosition = player.position;
    }

    // Snake: slither on numbers ending in 5
    if (player.animal === 'croc' && newPosition % 10 === 5 && effectiveRoll > 0) {
      events.push({ type: 'advantage', icon: '🐊', msg: `Slither! Landed on ${newPosition} (ends in 5) — move +2!` });
      player.position = Math.min(100, player.position + 2);
      newPosition = player.position;
    }

    // Penguin: Cold Feet on multiples of 10 (checked BEFORE Ice Glide so it actually triggers)
    if (player.animal === 'penguin' && newPosition % 10 === 0 && newPosition > 0) {
      events.push({ type: 'disadvantage', icon: '🐧', msg: `Cold Feet! Landed on ${newPosition} (multiple of 10) — skip next turn.` });
      player.skipNextTurn = true;
    }

    // Penguin: ice glide on even numbers (checked AFTER Cold Feet)
    if (player.animal === 'penguin' && newPosition % 2 === 0 && newPosition > 0 && effectiveRoll > 0) {
      events.push({ type: 'advantage', icon: '🐧', msg: `Ice Glide! Landed on even ${newPosition} — move +1!` });
      player.position = Math.min(100, player.position + 1);
      newPosition = player.position;
    }

    // Koala: tree climber on multiples of 5
    if (player.animal === 'koala' && newPosition % 5 === 0 && newPosition > 0) {
      events.push({ type: 'advantage', icon: '🐨', msg: `Tree Climber! Landed on ${newPosition} (multiple of 5) — move +2!` });
      player.position = Math.min(100, player.position + 2);
      newPosition = player.position;
    }

    // Lion: long naps on multiples of 10
    if (player.animal === 'lion' && newPosition % 10 === 0 && newPosition > 0) {
      events.push({ type: 'disadvantage', icon: '🦁', msg: `Long Nap! Landed on ${newPosition} (multiple of 10) — skip next turn.` });
      player.skipNextTurn = true;
    }

    // Monkey: banana peel on numbers ending in 3
    if (player.animal === 'monkey' && newPosition % 10 === 3) {
      events.push({ type: 'disadvantage', icon: '🐵', msg: `Banana Peel! Landed on ${newPosition} (ends in 3) — skip next turn.` });
      player.skipNextTurn = true;
    }

    // Koala: sleepy on roll 2
    if (player.animal === 'koala' && roll === 2) {
      events.push({ type: 'disadvantage', icon: '🐨', msg: `Sleepy! Rolled 2 — skip next turn.` });
      player.skipNextTurn = true;
    }

    // Giraffe: wobbly on roll 1
    if (player.animal === 'giraffe' && roll === 1) {
      events.push({ type: 'disadvantage', icon: '🦒', msg: `Wobbly! Rolled 1 — skip next turn.` });
      player.skipNextTurn = true;
    }

    // Gorilla: banana peel on numbers ending in 6
    if (player.animal === 'gorilla' && newPosition % 10 === 6) {
      events.push({ type: 'disadvantage', icon: '🦍', msg: `Banana Peel! Landed on ${newPosition} (ends in 6) — move 5 steps back.` });
      let back = 5;
      if (player.animal === 'deer') back += 1; // shy & scared
      player.position = Math.max(1, player.position - back);
      newPosition = player.position;
    }

    // Elephant advantage: kindness rewarded (elephant lands on same square as another player → +2)
    if (player.animal === 'elephant') {
      const othersOnSquare = this.players.filter(p => p.id !== player.id && p.position === newPosition && !p.finished);
      if (othersOnSquare.length > 0) {
        events.push({ type: 'advantage', icon: '🐘', msg: `Kindness Rewarded! Another player is on ${newPosition} — move +2!` });
        player.position = Math.min(100, player.position + 2);
        newPosition = player.position;
      }
    }

    // Elephant disadvantage: bumped (non-elephant lands on or passes through elephant's square → elephant moves 2 back)
    // Caged elephants are immune to bumps
    if (player.animal !== 'elephant') {
      const positionsToCheck = new Set([initialLandingPosition, newPosition]);
      positionsToCheck.forEach(checkPos => {
        const elephantsOnSquare = this.players.filter(p => p.animal === 'elephant' && p.id !== player.id && p.position === checkPos && !p.finished && !p.caged);
        elephantsOnSquare.forEach(e => {
          events.push({ type: 'disadvantage', icon: '🐘', msg: `Bumped! ${e.name} the Elephant was on ${checkPos} — pushed 2 steps back!` });
          e.position = Math.max(1, e.position - 2);
        });
      });
    }

    // ── Special tiles (only trigger when moving FORWARD) ──
    const movedForward = effectiveRoll > 0;
    const specialTile = SPECIAL_TILES[newPosition];
    if (specialTile && movedForward) {
      // Stampede: check per-triggerer — each player can only trigger it once
      if (specialTile.effect === 'stampede' && player.triggeredStampede) {
        // This player already triggered a stampede before — skip
        events.push({ type: 'info', icon: '🐃', msg: `${player.name} already triggered a Stampede before — no effect!` });
      } else {
        if (specialTile.effect === 'stampede') {
          player.triggeredStampede = true;
        }

        events.push({
          type: 'special',
          icon: specialTile.emoji,
          msg: `${specialTile.name}! ${specialTile.desc}`,
          effect: specialTile.effect,
          tile: newPosition,
        });

        // Auto-apply some effects
        if (specialTile.effect === 'move_plus_2') {
          player.position = Math.min(100, player.position + 2);
        } else if (specialTile.effect === 'jump_to_50' && player.position < 50) {
          player.position = 50;
        } else if (specialTile.effect === 'double_roll_next') {
          player.doubleRollNext = true;
        } else if (specialTile.effect === 'caged') {
          player.caged = true;
          player.cagedTurns = 0;
        }
        // roll_again from special tile (Jungle Boost at 11)
        if (specialTile.effect === 'roll_again') {
          rollAgain = true;
        }
        // swap_behind, everyone_plus_1, stampede, photo_finish → need GM action
      }
    }

    // ── Rock Paper Scissors check ──
    const othersOnSquare = this.players.filter(p => p.id !== player.id && p.position === player.position && !p.finished);
    if (othersOnSquare.length > 0 && player.animal !== 'elephant') {
      events.push({
        type: 'rps',
        icon: '✊',
        msg: `${player.name} landed on ${player.position} with ${othersOnSquare.map(p => p.name).join(', ')}! Rock-Paper-Scissors needed!`,
        action: 'rps',
        involvedPlayers: [player.id, ...othersOnSquare.map(p => p.id)],
      });
    }

    // ── Tiger pounce check ──
    if (player.animal === 'tiger') {
      const nearbyAhead = this.players.filter(p =>
        p.id !== player.id && !p.finished &&
        p.position > player.position && p.position <= player.position + 3
      );
      if (nearbyAhead.length > 0) {
        events.push({
          type: 'ability',
          icon: '🐯',
          msg: `Pounce available! ${nearbyAhead.map(p => `${p.name} (${p.position})`).join(', ')} within 3 spaces.`,
          action: 'tiger_pounce',
          targets: nearbyAhead.map(p => p.id),
        });
      }
    }

    // Log the move
    this.moveLog.push({
      playerId: player.id,
      animal: player.animal,
      name: player.name,
      roll,
      effectiveRoll,
      from: player.position - effectiveRoll,
      to: player.position,
      events: events.map(e => e.msg),
      timestamp: Date.now(),
    });

    return { events, player, moved: true, rollAgain };
  }

  // ── Double Roll (Tile 55 Energy Snack) ──
  // Player rolls twice, picks the best. Called by server with both rolls.
  processDoubleRoll(roll1, roll2, playerId) {
    const player = this.players.find(p => p.id === playerId);
    if (!player) throw new Error('Player not found');
    if (!player.doubleRollNext) throw new Error('Player does not have double roll');

    player.doubleRollNext = false;
    const bestRoll = Math.max(roll1, roll2);
    const events = [{ type: 'info', icon: '🍎', msg: `Energy Snack! Rolled ${roll1} and ${roll2} — using ${bestRoll}!` }];

    // Process using the best roll
    const result = this.processRoll(bestRoll, playerId);
    result.events = [...events, ...result.events];
    result.doubleRollUsed = true;
    result.roll1 = roll1;
    result.roll2 = roll2;
    result.bestRoll = bestRoll;
    return result;
  }

  // ── Ability activation (GM triggered) ──
  activateAbility(playerId, abilityType, targetId) {
    const player = this.players.find(p => p.id === playerId);
    if (!player) throw new Error('Player not found');
    const events = [];

    const isTargetInLast = targetId ? this.isPlayerInLastPlace(targetId) : false;

    switch (abilityType) {
      case 'sprint': { // Leopard
        if (player.sprintUsed >= 3) throw new Error('Sprint already used 3 times');
        player.sprintUsed++;
        player.tiredOut = true;
        events.push({ type: 'ability', icon: '🐆', msg: `Sprint activated! (${player.sprintUsed}/3 used) Double this roll. Next turn: -2 penalty.`, action: 'double_roll' });
        break;
      }
      case 'gallop': { // Deer
        if (player.gallopUsed >= 2) throw new Error('Gallop already used 2 times');
        player.gallopUsed++;
        events.push({ type: 'ability', icon: '🦌', msg: `Gallop activated! (${player.gallopUsed}/2 used) Triple this roll!`, action: 'triple_roll' });
        break;
      }
      case 'roar': { // Lion
        if (player.roarUsed >= 3) throw new Error('Royal Roar already used 3 times');
        player.roarUsed++;
        const cagedRoar = [];
        this.players.forEach(p => {
          if (p.id !== playerId && !p.finished) {
            if (p.caged) {
              cagedRoar.push(p.name);
            } else {
              p.skipNextTurn = true;
            }
          }
        });
        events.push({ type: 'ability', icon: '🦁', msg: `Royal Roar! (${player.roarUsed}/3) Everyone else loses a turn! ${player.name} plays twice!`, action: 'play_twice' });
        if (cagedRoar.length > 0) {
          events.push({ type: 'info', icon: '🔒', msg: `${cagedRoar.join(', ')} — caged, immune to roar!` });
        }
        break;
      }
      case 'water_boost': { // Hippo
        if (player.waterBoostUsed >= 2) throw new Error('Water Boost already used 2 times');
        if (isTargetInLast) throw new Error('Cannot attack the player in last place!');
        player.waterBoostUsed++;
        events.push({ type: 'ability', icon: '🦛', msg: `Water Boost! (${player.waterBoostUsed}/2) Choose: send 1 player back 4, or ALL back 2.`, action: 'water_boost_choose' });
        break;
      }
      case 'mighty_push': { // Gorilla
        if (player.mightyPushUsed >= 2) throw new Error('Mighty Push already used 2 times');
        if (isTargetInLast) throw new Error('Cannot attack the player in last place!');
        const pushTarget = this.players.find(p => p.id === targetId);
        if (pushTarget && pushTarget.caged) {
          events.push({ type: 'info', icon: '🔒', msg: `${pushTarget.name} is caged — immune to Mighty Push!` });
          break;
        }
        player.mightyPushUsed++;
        if (pushTarget) {
          let back = 5;
          if (pushTarget.animal === 'deer') back += 1;
          pushTarget.position = Math.max(1, pushTarget.position - back);
          events.push({ type: 'ability', icon: '🦍', msg: `Mighty Push! ${pushTarget.name} slammed ${back} steps back to ${pushTarget.position}! (${player.mightyPushUsed}/2)` });
        }
        break;
      }
      case 'tiger_pounce': { // Tiger
        if (isTargetInLast) throw new Error('Cannot attack the player in last place!');
        const target2 = this.players.find(p => p.id === targetId);
        if (target2) {
          player.position = target2.position;
          let back = 2;
          if (target2.animal === 'deer') back += 1;
          target2.position = Math.max(1, target2.position - back);
          events.push({ type: 'ability', icon: '🐯', msg: `Pounce! ${player.name} lands on ${target2.name}'s square, pushing them back ${back} to ${target2.position}!` });
        }
        break;
      }
    }

    return events;
  }

  isPlayerInLastPlace(playerId) {
    const activePlayers = this.players.filter(p => !p.finished && p.position > 0);
    if (activePlayers.length <= 1) return false;
    const minPos = Math.min(...activePlayers.map(p => p.position));
    const player = activePlayers.find(p => p.id === playerId);
    return player && player.position === minPos;
  }

  // ── Speed-Up: Move all players +15 tiles, resolve effects in turn order ──
  processSpeedUp() {
    if (this.speedUpUsed) throw new Error('Speed-up already used');
    this.speedUpUsed = true;

    const results = []; // Array of { player, fromPos, toPos, events }

    // Process each player in turn order (caged players are immune)
    for (const playerId of this.turnOrder) {
      const player = this.players.find(p => p.id === playerId);
      if (!player || player.finished || player.position === 0) continue;
      if (player.caged) {
        results.push({
          playerId: player.id, playerName: player.name, animal: player.animal,
          fromPos: player.position, toPos: player.position,
          events: [{ type: 'info', icon: '🔒', msg: `${player.name} is caged — immune to speed-up!` }],
        });
        continue;
      }

      const fromPos = player.position;
      const events = [];
      let newPosition = player.position + 15;

      // Clamp to 99 max (user confirmed speed-up won't reach 100, but be safe)
      newPosition = Math.min(99, newPosition);
      player.position = newPosition;

      const initialLandingPosition = newPosition;

      // ── Post-move animal advantages/disadvantages (same as processRoll) ──

      // Fox: punished on numbers ending in 7
      if (player.animal === 'fox' && newPosition % 10 === 7) {
        events.push({ type: 'disadvantage', icon: '🦊', msg: `Punished for Tricks! Landed on ${newPosition} (ends in 7) — go back 2.` });
        player.position = Math.max(1, player.position - 2);
        newPosition = player.position;
      }

      // Snake: slither on numbers ending in 5
      if (player.animal === 'croc' && newPosition % 10 === 5) {
        events.push({ type: 'advantage', icon: '🐊', msg: `Slither! Landed on ${newPosition} (ends in 5) — move +2!` });
        player.position = Math.min(99, player.position + 2);
        newPosition = player.position;
      }

      // Penguin: Cold Feet on multiples of 10
      if (player.animal === 'penguin' && newPosition % 10 === 0 && newPosition > 0) {
        events.push({ type: 'disadvantage', icon: '🐧', msg: `Cold Feet! Landed on ${newPosition} (multiple of 10) — skip next turn.` });
        player.skipNextTurn = true;
      }

      // Penguin: ice glide on even numbers
      if (player.animal === 'penguin' && newPosition % 2 === 0 && newPosition > 0) {
        events.push({ type: 'advantage', icon: '🐧', msg: `Ice Glide! Landed on even ${newPosition} — move +1!` });
        player.position = Math.min(99, player.position + 1);
        newPosition = player.position;
      }

      // Koala: tree climber on multiples of 5
      if (player.animal === 'koala' && newPosition % 5 === 0 && newPosition > 0) {
        events.push({ type: 'advantage', icon: '🐨', msg: `Tree Climber! Landed on ${newPosition} (multiple of 5) — move +2!` });
        player.position = Math.min(99, player.position + 2);
        newPosition = player.position;
      }

      // Lion: long naps on multiples of 10
      if (player.animal === 'lion' && newPosition % 10 === 0 && newPosition > 0) {
        events.push({ type: 'disadvantage', icon: '🦁', msg: `Long Nap! Landed on ${newPosition} (multiple of 10) — skip next turn.` });
        player.skipNextTurn = true;
      }

      // Monkey: banana peel on numbers ending in 3
      if (player.animal === 'monkey' && newPosition % 10 === 3) {
        events.push({ type: 'disadvantage', icon: '🐵', msg: `Banana Peel! Landed on ${newPosition} (ends in 3) — skip next turn.` });
        player.skipNextTurn = true;
      }

      // Gorilla: banana peel on numbers ending in 6
      if (player.animal === 'gorilla' && newPosition % 10 === 6) {
        events.push({ type: 'disadvantage', icon: '🦍', msg: `Banana Peel! Landed on ${newPosition} (ends in 6) — move 5 steps back.` });
        let back = 5;
        if (player.animal === 'deer') back += 1;
        player.position = Math.max(1, player.position - back);
        newPosition = player.position;
      }

      // Elephant advantage: kindness rewarded
      if (player.animal === 'elephant') {
        const othersOnSquare = this.players.filter(p => p.id !== player.id && p.position === newPosition && !p.finished);
        if (othersOnSquare.length > 0) {
          events.push({ type: 'advantage', icon: '🐘', msg: `Kindness Rewarded! Another player is on ${newPosition} — move +2!` });
          player.position = Math.min(99, player.position + 2);
          newPosition = player.position;
        }
      }

      // Elephant disadvantage: bumped by non-elephants
      if (player.animal !== 'elephant') {
        const positionsToCheck = new Set([initialLandingPosition, newPosition]);
        positionsToCheck.forEach(checkPos => {
          const elephantsOnSquare = this.players.filter(p => p.animal === 'elephant' && p.id !== player.id && p.position === checkPos && !p.finished);
          elephantsOnSquare.forEach(e => {
            events.push({ type: 'disadvantage', icon: '🐘', msg: `Bumped! ${e.name} the Elephant was on ${checkPos} — pushed 2 steps back!` });
            e.position = Math.max(1, e.position - 2);
          });
        });
      }

      // ── Special tiles ──
      const specialTile = SPECIAL_TILES[newPosition];
      if (specialTile) {
        events.push({
          type: 'special',
          icon: specialTile.emoji,
          msg: `${specialTile.name}! ${specialTile.desc}`,
          effect: specialTile.effect,
          tile: newPosition,
        });

        // Auto-apply safe effects
        if (specialTile.effect === 'move_plus_2') {
          player.position = Math.min(99, player.position + 2);
        } else if (specialTile.effect === 'jump_to_50' && player.position < 50) {
          player.position = 50;
        } else if (specialTile.effect === 'double_roll_next') {
          player.doubleRollNext = true;
        } else if (specialTile.effect === 'caged') {
          player.caged = true;
          player.cagedTurns = 0;
        }
        // roll_again, swap_behind, everyone_plus_1, stampede → need GM action (returned as events)
      }

      results.push({
        playerId: player.id,
        playerName: player.name,
        animal: player.animal,
        fromPos,
        toPos: player.position,
        events,
      });
    }

    return results;
  }

  // Check if speed-up prompt should be shown (call after each roll)
  checkSpeedUpTrigger() {
    if (this.speedUpUsed) return null;

    const maxPos = Math.max(...this.players.filter(p => !p.finished && p.position > 0).map(p => p.position));

    if (!this.speedUpPrompted50 && maxPos >= 50) {
      this.speedUpPrompted50 = true;
      return { threshold: 50, maxPos };
    }

    if (!this.speedUpPrompted60 && maxPos >= 60) {
      this.speedUpPrompted60 = true;
      return { threshold: 60, maxPos };
    }

    return null;
  }

  // ── Turn management ──
  advanceTurn() {
    if (this.turnOrder.length === 0) return null;
    this.currentTurnIndex = (this.currentTurnIndex + 1) % this.turnOrder.length;

    // Skip finished players
    let attempts = 0;
    while (attempts < this.turnOrder.length) {
      const current = this.getCurrentPlayer();
      if (current && !current.finished) return current;
      this.currentTurnIndex = (this.currentTurnIndex + 1) % this.turnOrder.length;
      attempts++;
    }
    return null; // all finished
  }

  // ── State ──
  getState() {
    return {
      players: this.players,
      turnOrder: this.turnOrder,
      currentTurnIndex: this.currentTurnIndex,
      currentPlayer: this.getCurrentPlayer(),
      isActive: this.isActive,
      isPaused: this.isPaused,
      pendingEvents: this.pendingEvents,
      moveLog: this.moveLog.slice(-20), // last 20 moves
      claimedAnimals: this.claimedAnimals,
    };
  }

  getAnimalData(animal) {
    return ANIMALS_DATA[animal] || null;
  }

  getAllAnimalsData() {
    return ANIMALS_DATA;
  }
}

module.exports = { WildRunGame, ANIMALS_DATA, SPECIAL_TILES };
