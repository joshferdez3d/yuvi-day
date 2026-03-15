const { WildRunGame, ANIMALS_DATA } = require('./server/wildrun');

function rollDie() { return Math.floor(Math.random() * 6) + 1; }

for (let run = 1; run <= 5; run++) {
  const game = new WildRunGame();
  const animals = Object.keys(ANIMALS_DATA);
  const names = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N'];
  animals.forEach((a, i) => game.addPlayer('p'+i, a, names[i], i<7 ? 'red' : 'blue'));
  const order = animals.map((_, i) => 'p'+i).sort(() => Math.random() - 0.5);
  game.setTurnOrder(order);
  game.startGame();

  let turns = 0, errors = 0;

  while (game.players.some(p => p.finished === false) && turns < 1000) {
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
      // Bonus rolls
      let bonusCount = 0;
      while (result.rollAgain && bonusCount < 5) {
        bonusCount++;
        result = game.processRoll(rollDie(), cur.id, true);
      }
      // Reroll (raccoon)
      if (result.needsReroll) {
        game.processRoll(rollDie(), cur.id);
      }
      // Auto-resolve specials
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
          const loserId = e.involvedPlayers[Math.floor(Math.random() * e.involvedPlayers.length)];
          const loser = game.players.find(p => p.id === loserId);
          if (loser) loser.position = Math.max(1, loser.position - 2);
        }
      });
    } catch (e) {
      errors++;
      if (errors <= 3) console.log(`  ERR (run ${run}): ${cur.animal} — ${e.message}`);
    }
    game.advanceTurn();
  }

  const finished = game.players.filter(p => p.finished).length;
  const allDone = finished === 14;
  const status = allDone ? '✅ ALL DONE' : `⚠️ ${finished}/14`;
  console.log(`Run ${run}: ${turns} turns | ${status} | ${errors} errors`);
}
