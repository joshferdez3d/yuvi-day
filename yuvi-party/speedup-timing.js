const { WildRunGame, ANIMALS_DATA } = require('./server/wildrun');

function rollDie() { return Math.floor(Math.random() * 6) + 1; }

function runGame(useSpeedUp) {
  const game = new WildRunGame();
  const allAnimals = Object.keys(ANIMALS_DATA);
  const shuffled = [...allAnimals].sort(() => Math.random() - 0.5);
  const picked = shuffled.slice(0, 8);
  const names = ['Ava','Ben','Cia','Dan','Eva','Fin','Gia','Han'];
  picked.forEach((a, i) => game.addPlayer('p'+i, a, names[i], i < 4 ? 'red' : 'blue'));
  const order = picked.map((_, i) => 'p'+i).sort(() => Math.random() - 0.5);
  game.setTurnOrder(order);
  game.startGame();

  let turns = 0, winner = null, speedUpDone = false;

  while (!winner && turns < 1500) {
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
      if (result.needsReroll) game.processRoll(rollDie(), cur.id);

      result.events.forEach(e => {
        if (e.effect === 'everyone_plus_1') game.players.forEach(p => { if (!p.finished) p.position = Math.min(100, p.position + 1); });
        if (e.effect === 'stampede') { const r = rollDie(); game.players.forEach(p => { if (!p.finished) p.position = Math.max(1, p.position - r); }); }
        if (e.effect === 'swap_behind') {
          const behind = game.players.filter(p => !p.finished && p.id !== cur.id && p.position < cur.position).sort((a, b) => b.position - a.position)[0];
          if (behind) { const t = cur.position; cur.position = behind.position; behind.position = t; }
        }
        if (e.action === 'rps' && e.involvedPlayers) {
          const loserId = e.involvedPlayers[Math.floor(Math.random() * e.involvedPlayers.length)];
          const loser = game.players.find(p => p.id === loserId);
          if (loser) loser.position = Math.max(1, loser.position - 2);
        }
      });

      if (useSpeedUp && !speedUpDone) {
        const trigger = game.checkSpeedUpTrigger();
        if (trigger) {
          game.processSpeedUp();
          speedUpDone = true;
        }
      }

      if (cur.finished) winner = cur;
    } catch (e) {}
    game.advanceTurn();
  }
  return turns;
}

const N = 30;
const noSpeedUp = [];
const withSpeedUp = [];

for (let i = 0; i < N; i++) {
  noSpeedUp.push(runGame(false));
  withSpeedUp.push(runGame(true));
}

const avg = arr => Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
const min = arr => Math.min(...arr);
const max = arr => Math.max(...arr);

console.log('═══════════════════════════════════════════');
console.log(`  SPEED-UP TIMING COMPARISON (${N} runs, 8 players)`);
console.log('═══════════════════════════════════════════');
console.log(`  Without speed-up: min ${min(noSpeedUp)} / avg ${avg(noSpeedUp)} / max ${max(noSpeedUp)} turns`);
console.log(`  With speed-up:    min ${min(withSpeedUp)} / avg ${avg(withSpeedUp)} / max ${max(withSpeedUp)} turns`);
console.log(`  Reduction: ~${Math.round((1 - avg(withSpeedUp) / avg(noSpeedUp)) * 100)}%`);
console.log('');
console.log(`  Est. real-time WITHOUT speed-up @ 20s/turn: ~${Math.round(avg(noSpeedUp) * 20 / 60)} min`);
console.log(`  Est. real-time WITH speed-up @ 20s/turn:    ~${Math.round(avg(withSpeedUp) * 20 / 60)} min`);
