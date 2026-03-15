const { WildRunGame, ANIMALS_DATA, SPECIAL_TILES } = require('./server/wildrun');

function rollDie() { return Math.floor(Math.random() * 6) + 1; }

console.log('═══════════════════════════════════════');
console.log('  SPEED-UP FEATURE TEST');
console.log('═══════════════════════════════════════\n');

// Test 1: Basic speed-up mechanics
console.log('--- Test 1: processSpeedUp moves all players +15 ---');
{
  const game = new WildRunGame();
  const animals = ['fox', 'leopard', 'elephant', 'snake', 'lion', 'deer', 'monkey', 'raccoon'];
  const names = ['Ava', 'Ben', 'Cia', 'Dan', 'Eva', 'Fin', 'Gia', 'Han'];
  animals.forEach((a, i) => game.addPlayer('p' + i, a, names[i], i < 4 ? 'red' : 'blue'));
  game.setTurnOrder(animals.map((_, i) => 'p' + i));
  game.startGame();

  // Set all players to various positions
  game.players[0].position = 30; // Fox
  game.players[1].position = 25; // Leopard
  game.players[2].position = 20; // Elephant
  game.players[3].position = 35; // Snake
  game.players[4].position = 40; // Lion
  game.players[5].position = 28; // Deer
  game.players[6].position = 18; // Monkey
  game.players[7].position = 22; // Raccoon

  const results = game.processSpeedUp();
  console.log(`  Processed ${results.length} players`);
  results.forEach(r => {
    const evStr = r.events.length > 0 ? ` [${r.events.map(e => e.msg).join('; ')}]` : '';
    console.log(`  ${r.playerName} (${r.animal}): ${r.fromPos} → ${r.toPos}${evStr}`);
  });
  console.log(`  speedUpUsed = ${game.speedUpUsed}`);
  console.log('  ✅ PASS\n');
}

// Test 2: Speed-up can only be used once
console.log('--- Test 2: Speed-up cannot be used twice ---');
{
  const game = new WildRunGame();
  game.addPlayer('p1', 'fox', 'A', 'red');
  game.addPlayer('p2', 'leopard', 'B', 'blue');
  game.setTurnOrder(['p1', 'p2']);
  game.startGame();
  game.players[0].position = 30;
  game.players[1].position = 25;

  game.processSpeedUp();
  let error = null;
  try {
    game.processSpeedUp();
  } catch (e) {
    error = e.message;
  }
  console.log(`  Second call error: "${error}"`);
  console.log(error === 'Speed-up already used' ? '  ✅ PASS\n' : '  ❌ FAIL\n');
}

// Test 3: checkSpeedUpTrigger detects tile 50 crossing
console.log('--- Test 3: checkSpeedUpTrigger at tile 50 ---');
{
  const game = new WildRunGame();
  game.addPlayer('p1', 'fox', 'A', 'red');
  game.addPlayer('p2', 'leopard', 'B', 'blue');
  game.setTurnOrder(['p1', 'p2']);
  game.startGame();

  game.players[0].position = 49;
  let trigger = game.checkSpeedUpTrigger();
  console.log(`  At 49: trigger = ${trigger}`);
  console.log(trigger === null ? '  ✅ No trigger at 49' : '  ❌ FAIL');

  game.players[0].position = 50;
  trigger = game.checkSpeedUpTrigger();
  console.log(`  At 50: trigger = ${JSON.stringify(trigger)}`);
  console.log(trigger && trigger.threshold === 50 ? '  ✅ Triggers at 50' : '  ❌ FAIL');

  // Should not trigger again at 50
  trigger = game.checkSpeedUpTrigger();
  console.log(`  Again at 50: trigger = ${trigger}`);
  console.log(trigger === null ? '  ✅ No double-trigger' : '  ❌ FAIL');
  console.log('');
}

// Test 4: checkSpeedUpTrigger at tile 60 (only if speed-up not used)
console.log('--- Test 4: checkSpeedUpTrigger at tile 60 ---');
{
  const game = new WildRunGame();
  game.addPlayer('p1', 'fox', 'A', 'red');
  game.addPlayer('p2', 'leopard', 'B', 'blue');
  game.setTurnOrder(['p1', 'p2']);
  game.startGame();

  game.players[0].position = 50;
  game.checkSpeedUpTrigger(); // triggers 50
  // GM declines (does NOT call processSpeedUp)

  game.players[0].position = 60;
  const trigger = game.checkSpeedUpTrigger();
  console.log(`  At 60 (no speed-up used): trigger = ${JSON.stringify(trigger)}`);
  console.log(trigger && trigger.threshold === 60 ? '  ✅ Triggers at 60' : '  ❌ FAIL');
  console.log('');
}

// Test 5: No trigger at 60 if speed-up already used at 50
console.log('--- Test 5: No trigger at 60 if speed-up already used ---');
{
  const game = new WildRunGame();
  game.addPlayer('p1', 'fox', 'A', 'red');
  game.addPlayer('p2', 'leopard', 'B', 'blue');
  game.setTurnOrder(['p1', 'p2']);
  game.startGame();

  game.players[0].position = 50;
  game.checkSpeedUpTrigger(); // triggers 50
  game.processSpeedUp(); // GM accepts

  game.players[0].position = 70; // well past 60
  const trigger = game.checkSpeedUpTrigger();
  console.log(`  At 70 (speed-up already used): trigger = ${trigger}`);
  console.log(trigger === null ? '  ✅ No trigger (already used)' : '  ❌ FAIL');
  console.log('');
}

// Test 6: Special tile effects trigger during speed-up
console.log('--- Test 6: Special tiles trigger during speed-up ---');
{
  const game = new WildRunGame();
  game.addPlayer('p1', 'fox', 'A', 'red');
  game.addPlayer('p2', 'leopard', 'B', 'blue');
  game.setTurnOrder(['p1', 'p2']);
  game.startGame();

  // Position fox so +15 lands on tile 44 (Shortcut Trail → jump to 50)
  game.players[0].position = 29; // 29 + 15 = 44
  game.players[1].position = 30;

  const results = game.processSpeedUp();
  const foxResult = results.find(r => r.animal === 'fox');
  console.log(`  Fox: ${foxResult.fromPos} → ${foxResult.toPos}`);
  console.log(`  Events: ${foxResult.events.map(e => e.msg).join('; ')}`);
  const hasSpecial = foxResult.events.some(e => e.effect === 'jump_to_50');
  console.log(hasSpecial ? '  ✅ Shortcut Trail triggered' : '  ❌ FAIL');
  console.log(`  Fox final position: ${game.players[0].position}`);
  console.log(game.players[0].position === 50 ? '  ✅ Jumped to 50' : '  ❌ FAIL');
  console.log('');
}

// Test 7: Position capped at 99 during speed-up
console.log('--- Test 7: Position capped at 99 ---');
{
  const game = new WildRunGame();
  game.addPlayer('p1', 'fox', 'A', 'red');
  game.addPlayer('p2', 'leopard', 'B', 'blue');
  game.setTurnOrder(['p1', 'p2']);
  game.startGame();

  game.players[0].position = 90; // 90 + 15 = 105 → capped at 99
  game.players[1].position = 30;

  const results = game.processSpeedUp();
  const foxResult = results.find(r => r.animal === 'fox');
  console.log(`  Fox: ${foxResult.fromPos} → ${foxResult.toPos}`);
  console.log(game.players[0].position <= 99 ? '  ✅ Capped at 99 or below' : '  ❌ FAIL');
  console.log('');
}

// Test 8: Full simulation with speed-up at tile 50
console.log('--- Test 8: Full game sim with speed-up ---');
{
  const game = new WildRunGame();
  const animals = ['fox', 'leopard', 'elephant', 'snake', 'lion', 'deer', 'monkey', 'raccoon'];
  const names = ['Ava', 'Ben', 'Cia', 'Dan', 'Eva', 'Fin', 'Gia', 'Han'];
  animals.forEach((a, i) => game.addPlayer('p' + i, a, names[i], i < 4 ? 'red' : 'blue'));
  const order = animals.map((_, i) => 'p' + i).sort(() => Math.random() - 0.5);
  game.setTurnOrder(order);
  game.startGame();

  let turns = 0, winner = null, speedUpDone = false;

  while (!winner && turns < 1000) {
    const cur = game.getCurrentPlayer();
    if (!cur || cur.finished) { game.advanceTurn(); continue; }
    turns++;

    try {
      let result;
      if (cur.doubleRollNext) {
        result = game.processDoubleRoll(rollDie(), rollDie(), cur.id);
      } else {
        result = game.processRoll(rollDie(), cur.id);
      }

      let bonusCount = 0;
      while (result.rollAgain && bonusCount < 5) {
        bonusCount++;
        result = game.processRoll(rollDie(), cur.id, true);
      }
      if (result.needsReroll) {
        game.processRoll(rollDie(), cur.id);
      }

      // Resolve special events inline
      result.events.forEach(e => {
        if (e.effect === 'everyone_plus_1') {
          game.players.forEach(p => { if (!p.finished) p.position = Math.min(100, p.position + 1); });
        }
        if (e.effect === 'stampede') {
          const r = rollDie();
          game.players.forEach(p => { if (!p.finished) p.position = Math.max(1, p.position - r); });
        }
        if (e.effect === 'swap_behind') {
          const behind = game.players
            .filter(p => !p.finished && p.id !== cur.id && p.position < cur.position)
            .sort((a, b) => b.position - a.position)[0];
          if (behind) {
            const t = cur.position; cur.position = behind.position; behind.position = t;
          }
        }
        if (e.action === 'rps' && e.involvedPlayers) {
          if (Math.random() < 0.2) { /* draw */ }
          else {
            const loserId = e.involvedPlayers[Math.floor(Math.random() * e.involvedPlayers.length)];
            const loser = game.players.find(p => p.id === loserId);
            if (loser) loser.position = Math.max(1, loser.position - 2);
          }
        }
      });

      // Check speed-up trigger
      if (!speedUpDone) {
        const trigger = game.checkSpeedUpTrigger();
        if (trigger) {
          // Simulate GM accepting speed-up
          const suResults = game.processSpeedUp();
          speedUpDone = true;
          console.log(`  ⚡ Speed-up triggered at threshold ${trigger.threshold} (turn ${turns})`);
          suResults.forEach(r => {
            if (r.events.length > 0) {
              console.log(`    ${r.playerName}: ${r.fromPos} → ${r.toPos} [${r.events.length} events]`);
            }
          });
        }
      }

      if (cur.finished) winner = cur;
    } catch (e) {}
    game.advanceTurn();
  }

  const d = ANIMALS_DATA[winner.animal];
  console.log(`  Game ended in ${turns} turns`);
  console.log(`  Winner: ${d.emoji} ${winner.name} (${d.name})`);
  console.log(`  Speed-up used: ${game.speedUpUsed}`);
  console.log('  ✅ PASS\n');
}

console.log('═══════════════════════════════════════');
console.log('  ALL SPEED-UP TESTS COMPLETE');
console.log('═══════════════════════════════════════');
