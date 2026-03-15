const { WildRunGame, ANIMALS_DATA } = require('./server/wildrun');

function rollDie() { return Math.floor(Math.random() * 6) + 1; }

const results = [];
const allAnimals = Object.keys(ANIMALS_DATA);

for (let run = 1; run <= 20; run++) {
  const game = new WildRunGame();
  // Pick 8 random animals
  const shuffled = [...allAnimals].sort(() => Math.random() - 0.5);
  const picked = shuffled.slice(0, 8);
  const names = ['Ava','Ben','Cia','Dan','Eva','Fin','Gia','Han'];
  picked.forEach((a, i) => game.addPlayer('p'+i, a, names[i], i < 4 ? 'red' : 'blue'));
  const order = picked.map((_, i) => 'p'+i).sort(() => Math.random() - 0.5);
  game.setTurnOrder(order);
  game.startGame();

  let turns = 0, winner = null;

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
      if (cur.finished) winner = cur;
    } catch (e) {}
    game.advanceTurn();
  }

  const sorted = [...game.players].sort((a, b) => b.position - a.position);
  results.push({ run, turns });

  const d = ANIMALS_DATA[winner.animal];
  console.log(`Run ${String(run).padStart(2)}: ${String(turns).padStart(3)} turns | Winner: ${d.emoji} ${winner.name} (${d.name})`);

  if (run === 20) {
    console.log('\n  Final standings (Run 20):');
    sorted.forEach((p, i) => {
      const ad = ANIMALS_DATA[p.animal];
      const status = p.finished ? '🏆 FINISHED' : `tile ${p.position}`;
      console.log(`    ${i+1}. ${ad.emoji} ${p.name.padEnd(4)} (${ad.name.padEnd(8)}) — ${status}`);
    });
  }
}

const turnsList = results.map(r => r.turns);
const min = Math.min(...turnsList);
const max = Math.max(...turnsList);
const avg = Math.round(turnsList.reduce((a, b) => a + b, 0) / turnsList.length);

console.log('\n════════════════════════════════════════');
console.log('  SUMMARY (20 runs, 8 players, first-to-finish)');
console.log('════════════════════════════════════════');
console.log(`  Turns:  min ${min} / avg ${avg} / max ${max}`);
console.log(`  Avg turns per player: ~${Math.round(avg / 8)}`);
console.log('');
console.log('  Estimated real-time (seconds per turn):');
console.log(`    @ 15 sec/turn: ${Math.round(avg*15/60)} min (${Math.round(min*15/60)}–${Math.round(max*15/60)})`);
console.log(`    @ 20 sec/turn: ${Math.round(avg*20/60)} min (${Math.round(min*20/60)}–${Math.round(max*20/60)})`);
console.log(`    @ 25 sec/turn: ${Math.round(avg*25/60)} min (${Math.round(min*25/60)}–${Math.round(max*25/60)})`);
