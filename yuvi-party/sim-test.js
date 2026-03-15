// ─── Full Game Simulation: The Wild Run ─────────────────
// Simulates a complete 14-player game, exercising all mechanics.
const { WildRunGame, ANIMALS_DATA, SPECIAL_TILES } = require('./server/wildrun');

const COLORS = {
  reset: '\x1b[0m', dim: '\x1b[2m', bold: '\x1b[1m',
  red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m',
  blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m',
  white: '\x1b[37m', bgYellow: '\x1b[43m', bgRed: '\x1b[41m',
};

const c = (color, text) => `${COLORS[color]}${text}${COLORS.reset}`;

// Stats tracking
const stats = {
  totalTurns: 0,
  totalRolls: 0,
  advantagesTriggered: 0,
  disadvantagesTriggered: 0,
  specialTilesHit: {},
  rpsEvents: 0,
  pounceEvents: 0,
  bonusRolls: 0,
  skippedTurns: 0,
  cagedTurns: 0,
  doubleRolls: 0,
  finishOrder: [],
  abilitiesUsed: { sprint: 0, gallop: 0, roar: 0, water_boost: 0, mighty_push: 0 },
  animalStats: {},
  errors: [],
};

// Initialize per-animal stats
Object.keys(ANIMALS_DATA).forEach(a => {
  stats.animalStats[a] = { rolls: 0, advTriggered: 0, disadvTriggered: 0, specialHits: 0, turnsSkipped: 0, position: 0 };
});

// ── Setup ──
const game = new WildRunGame();
const animals = Object.keys(ANIMALS_DATA);
const names = ['Ava', 'Ben', 'Cia', 'Dan', 'Eva', 'Fin', 'Gia', 'Han', 'Ivy', 'Jay', 'Kai', 'Lea', 'Max', 'Nia'];

animals.forEach((animal, i) => {
  const team = i < 7 ? 'red' : 'blue';
  game.addPlayer(`p${i}`, animal, names[i], team);
});

// Shuffle turn order
const turnOrder = animals.map((_, i) => `p${i}`).sort(() => Math.random() - 0.5);
game.setTurnOrder(turnOrder);
game.startGame();

console.log(c('bold', '\n╔══════════════════════════════════════════════════════════════╗'));
console.log(c('bold', '║       🏁  THE WILD RUN — FULL GAME SIMULATION  🏁          ║'));
console.log(c('bold', '╚══════════════════════════════════════════════════════════════╝\n'));
console.log(c('cyan', 'Players (turn order):'));
turnOrder.forEach((id, i) => {
  const p = game.players.find(pl => pl.id === id);
  const d = ANIMALS_DATA[p.animal];
  const teamCol = p.team === 'red' ? 'red' : 'blue';
  console.log(`  ${i + 1}. ${d.emoji} ${c(teamCol, p.name)} (${d.name}, ${p.team})`);
});
console.log('');

// ── Simulation Loop ──
const MAX_TURNS = 800; // safety cap
let turnCount = 0;
let roundCount = 0;
const activePlayers = () => game.players.filter(p => !p.finished);

function rollDie() { return Math.floor(Math.random() * 6) + 1; }

function simulateTurn(player) {
  const d = ANIMALS_DATA[player.animal];
  const animalStat = stats.animalStats[player.animal];
  stats.totalTurns++;
  animalStat.rolls++;
  
  let roll = rollDie();
  let isBonusRoll = false;
  let rollCount = 0;
  const MAX_ROLLS_PER_TURN = 10;
  
  do {
    rollCount++;
    if (rollCount > MAX_ROLLS_PER_TURN) break;
    
    stats.totalRolls++;
    let result;
    
    try {
      // Handle double roll (tile 55 energy snack)
      if (player.doubleRollNext && !isBonusRoll) {
        const roll1 = rollDie();
        const roll2 = rollDie();
        result = game.processDoubleRoll(roll1, roll2, player.id);
        roll = result.bestRoll;
        stats.doubleRolls++;
        console.log(`    ${c('magenta', '🍎 Double Roll:')} ${roll1} & ${roll2} → using ${c('bold', String(roll))}`);
      } else {
        roll = rollDie();
        result = game.processRoll(roll, player.id, isBonusRoll);
      }
      
      // Count events by type
      result.events.forEach(e => {
        if (e.type === 'advantage' || e.type === 'ability') {
          stats.advantagesTriggered++;
          animalStat.advTriggered++;
        }
        if (e.type === 'disadvantage') {
          stats.disadvantagesTriggered++;
          animalStat.disadvTriggered++;
        }
        if (e.type === 'special') {
          const tileName = e.msg.split('!')[0];
          stats.specialTilesHit[tileName] = (stats.specialTilesHit[tileName] || 0) + 1;
          animalStat.specialHits++;
        }
        if (e.type === 'rps') stats.rpsEvents++;
        if (e.action === 'tiger_pounce') stats.pounceEvents++;
        if (e.msg && e.msg.includes('skips this turn')) stats.skippedTurns++;
        if (e.msg && e.msg.includes('caged')) stats.cagedTurns++;
      });

      // Print significant events
      const significant = result.events.filter(e => 
        e.type !== 'info' || e.msg.includes('bonus') || e.msg.includes('breaks free')
      );
      significant.forEach(e => {
        let color = 'dim';
        if (e.type === 'advantage' || e.type === 'ability') color = 'green';
        if (e.type === 'disadvantage') color = 'red';
        if (e.type === 'special') color = 'yellow';
        if (e.type === 'rps') color = 'magenta';
        if (e.type === 'success') color = 'green';
        console.log(`    ${c(color, `${e.icon} ${e.msg}`)}`);
      });

      // Handle raccoon reroll
      if (result.needsReroll) {
        isBonusRoll = false;
        continue;
      }

      // Simulate GM resolving events
      result.events.forEach(e => {
        // RPS: randomly pick a loser (or draw)
        if (e.action === 'rps' && e.involvedPlayers) {
          const drawChance = Math.random();
          if (drawChance < 0.2) {
            // Draw - nothing happens
            console.log(`    ${c('magenta', '🤝 RPS Draw — no one moves')}`);
          } else {
            const loserId = e.involvedPlayers[Math.floor(Math.random() * e.involvedPlayers.length)];
            const loser = game.players.find(p => p.id === loserId);
            if (loser) {
              let back = 2;
              if (loser.animal === 'deer') back += 1;
              loser.position = Math.max(1, loser.position - back);
              console.log(`    ${c('magenta', `✊ RPS: ${loser.name} loses → moved back ${back} to ${loser.position}`)}`);
            }
          }
        }
        
        // Tiger pounce: 50% chance to pounce
        if (e.action === 'tiger_pounce' && e.targets) {
          if (Math.random() < 0.5) {
            const targetId = e.targets[0];
            const target = game.players.find(p => p.id === targetId);
            if (target && !game.isPlayerInLastPlace(targetId)) {
              player.position = target.position;
              let back = 2;
              if (target.animal === 'deer') back += 1;
              target.position = Math.max(1, target.position - back);
              console.log(`    ${c('yellow', `🐯 POUNCE! Tiger jumps to ${target.name}'s spot, pushing them back to ${target.position}`)}`);
            }
          } else {
            console.log(`    ${c('dim', '🐯 Tiger skips pounce')}`);
          }
        }

        // Special tile resolutions
        if (e.effect === 'swap_behind') {
          const behind = game.players
            .filter(p => !p.finished && p.id !== player.id && p.position < player.position)
            .sort((a, b) => b.position - a.position)[0];
          if (behind) {
            const tmp = player.position;
            player.position = behind.position;
            behind.position = tmp;
            console.log(`    ${c('yellow', `🔄 Swapped with ${behind.name}! Now at ${player.position}`)}`);
          }
        }
        if (e.effect === 'everyone_plus_1') {
          game.players.forEach(p => { if (!p.finished) p.position = Math.min(100, p.position + 1); });
          console.log(`    ${c('yellow', '🎉 Everyone moves +1!')}`);
        }
        if (e.effect === 'stampede') {
          const sRoll = rollDie();
          game.players.forEach(p => {
            if (!p.finished) {
              let back = sRoll;
              if (p.animal === 'elephant') back = Math.max(0, back - 2);
              p.position = Math.max(1, p.position - back);
            }
          });
          console.log(`    ${c('red', `🐃 STAMPEDE! Roll: ${sRoll} — everyone moves back!`)}`);
        }
      });

      // Randomly use active abilities (10% chance per turn if available)
      if (Math.random() < 0.1 && !isBonusRoll) {
        try {
          if (player.animal === 'leopard' && player.sprintUsed < 3) {
            game.activateAbility(player.id, 'sprint');
            stats.abilitiesUsed.sprint++;
            console.log(`    ${c('cyan', '🐆 Sprint activated!')}`);
          }
          if (player.animal === 'deer' && player.gallopUsed < 2) {
            game.activateAbility(player.id, 'gallop');
            stats.abilitiesUsed.gallop++;
            console.log(`    ${c('cyan', '🦌 Gallop activated!')}`);
          }
          if (player.animal === 'lion' && player.roarUsed < 3) {
            game.activateAbility(player.id, 'roar');
            stats.abilitiesUsed.roar++;
            console.log(`    ${c('cyan', '🦁 Royal Roar!')}`);
          }
        } catch (err) {
          // ability can't be used, that's fine
        }
      }

      // Check for bonus roll
      if (result.rollAgain) {
        stats.bonusRolls++;
        isBonusRoll = true;
        continue;
      }
      
      break; // Normal end of turn
    } catch (err) {
      stats.errors.push({ turn: turnCount, player: player.name, animal: player.animal, error: err.message });
      console.log(`    ${c('red', `⚠️ ERROR: ${err.message}`)}`);
      break;
    }
  } while (true);
  
  // Check if player finished
  if (player.finished && !stats.finishOrder.includes(player.id)) {
    stats.finishOrder.push(player.id);
    console.log(c('bold', `  🏆 ${d.emoji} ${player.name} FINISHES in place #${stats.finishOrder.length}!`));
  }
  
  animalStat.position = player.position;
}

// ── Main Game Loop ──
console.log(c('bold', '\n─── RACE BEGINS ───────────────────────────────────────────\n'));

while (activePlayers().filter(p => !p.finished).length > 0 && turnCount < MAX_TURNS) {
  const current = game.getCurrentPlayer();
  if (!current || current.finished) {
    game.advanceTurn();
    continue;
  }
  
  turnCount++;
  const d = ANIMALS_DATA[current.animal];
  const teamCol = current.team === 'red' ? 'red' : 'blue';
  
  // Print turn header (every turn for first 30, then every 10th, plus last 20)
  const verbose = turnCount <= 30 || turnCount % 10 === 0 || activePlayers().filter(p => !p.finished).length <= 3;
  if (verbose) {
    console.log(`${c('dim', `Turn ${turnCount}`)} │ ${d.emoji} ${c(teamCol, current.name)} (${d.name}) @ tile ${current.position}`);
  }
  
  simulateTurn(current);
  
  // Print positions periodically
  if (turnCount % 50 === 0) {
    console.log(c('dim', `\n  ── Standings after ${turnCount} turns ──`));
    const sorted = [...game.players].sort((a, b) => (b.finished ? 1000 : b.position) - (a.finished ? 1000 : a.position));
    sorted.forEach((p, i) => {
      const ad = ANIMALS_DATA[p.animal];
      const bar = '█'.repeat(Math.floor(p.position / 3)) + '░'.repeat(33 - Math.floor(p.position / 3));
      const status = p.finished ? c('green', 'FINISHED') : 
                     p.caged ? c('red', 'CAGED') : 
                     p.skipNextTurn ? c('yellow', 'SKIP') : `${p.position}`;
      console.log(`    ${i + 1}. ${ad.emoji} ${p.name.padEnd(4)} [${bar}] ${status}`);
    });
    console.log('');
  }
  
  game.advanceTurn();
}

// ── Final Results ──
console.log(c('bold', '\n╔══════════════════════════════════════════════════════════════╗'));
console.log(c('bold', '║                   📊  SIMULATION RESULTS  📊               ║'));
console.log(c('bold', '╚══════════════════════════════════════════════════════════════╝\n'));

// Finish order
console.log(c('bold', '🏆 Finish Order:'));
stats.finishOrder.forEach((id, i) => {
  const p = game.players.find(pl => pl.id === id);
  const d = ANIMALS_DATA[p.animal];
  const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `  ${i + 1}.`;
  console.log(`  ${medal} ${d.emoji} ${p.name} (${d.name}, ${p.team})`);
});

const unfinished = game.players.filter(p => !p.finished).sort((a, b) => b.position - a.position);
if (unfinished.length > 0) {
  console.log(c('dim', '\n  Still racing:'));
  unfinished.forEach(p => {
    const d = ANIMALS_DATA[p.animal];
    console.log(`    ${d.emoji} ${p.name} @ tile ${p.position}`);
  });
}

// Game stats
console.log(c('bold', '\n📈 Game Statistics:'));
console.log(`  Total turns: ${stats.totalTurns}`);
console.log(`  Total dice rolls: ${stats.totalRolls}`);
console.log(`  Bonus rolls (6s + fox 4s): ${stats.bonusRolls}`);
console.log(`  Turns skipped: ${stats.skippedTurns}`);
console.log(`  Caged turns: ${stats.cagedTurns}`);
console.log(`  Double rolls (tile 55): ${stats.doubleRolls}`);
console.log(`  Advantages triggered: ${stats.advantagesTriggered}`);
console.log(`  Disadvantages triggered: ${stats.disadvantagesTriggered}`);
console.log(`  RPS encounters: ${stats.rpsEvents}`);
console.log(`  Tiger pounce chances: ${stats.pounceEvents}`);

// Special tiles
console.log(c('bold', '\n🎯 Special Tiles Hit:'));
Object.entries(stats.specialTilesHit).sort((a, b) => b[1] - a[1]).forEach(([name, count]) => {
  console.log(`  ${name}: ${count} times`);
});

// Abilities used
console.log(c('bold', '\n⚡ Abilities Used:'));
Object.entries(stats.abilitiesUsed).forEach(([ability, count]) => {
  if (count > 0) console.log(`  ${ability}: ${count} times`);
});

// Per-animal breakdown
console.log(c('bold', '\n🐾 Per-Animal Breakdown:'));
console.log('  ' + 'Animal'.padEnd(10) + 'Rolls'.padStart(6) + 'Adv'.padStart(5) + 'Dis'.padStart(5) + 'Spec'.padStart(5) + 'Final'.padStart(6));
console.log('  ' + '─'.repeat(37));
Object.keys(ANIMALS_DATA).forEach(a => {
  const s = stats.animalStats[a];
  const d = ANIMALS_DATA[a];
  const p = game.players.find(pl => pl.animal === a);
  const final = p.finished ? '✅' : String(p.position);
  console.log(`  ${d.emoji} ${d.name.padEnd(8)} ${String(s.rolls).padStart(6)}${String(s.advTriggered).padStart(5)}${String(s.disadvTriggered).padStart(5)}${String(s.specialHits).padStart(5)} ${final.padStart(5)}`);
});

// Errors
if (stats.errors.length > 0) {
  console.log(c('bold', c('red', '\n⚠️ Errors Encountered:')));
  stats.errors.forEach(e => {
    console.log(`  Turn ${e.turn}: ${e.player} (${e.animal}) — ${e.error}`);
  });
} else {
  console.log(c('green', '\n✅ No errors encountered during simulation!'));
}

console.log(c('dim', `\nSimulation complete. ${turnCount} turns played.\n`));
