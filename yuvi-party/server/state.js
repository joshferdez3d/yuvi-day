// In-memory game state manager
const { v4: uuidv4 } = require('crypto');

const ANIMALS = [
  'penguin', 'koala', 'monkey', 'hippo', 'gorilla',
  'giraffe', 'tiger', 'leopard', 'lion', 'elephant',
  'fox', 'croc', 'deer', 'raccoon'
];

const ANIMAL_EMOJIS = {
  penguin: '🐧', koala: '🐨', monkey: '🐵', hippo: '🦛', gorilla: '🦍',
  giraffe: '🦒', tiger: '🐯', leopard: '🐆', lion: '🦁', elephant: '🐘',
  fox: '🦊', croc: '🐊', deer: '🦌', raccoon: '🦝'
};

const GAMES = [
  { id: 'game-1', name: 'Find the Ducks', description: 'Find hidden ducks throughout the night!', status: 'locked', winnerTeam: null },
  { id: 'game-2', name: 'Thirsty Crow', description: 'Balance straw between lips & nose, place in bottle', status: 'locked', winnerTeam: null },
  { id: 'game-3', name: 'Ostrich Race', description: 'Race with a balloon between your knees!', status: 'locked', winnerTeam: null },
  { id: 'game-4', name: 'Hungry Croc', description: 'Aim and throw ball into crocodile mouth', status: 'locked', winnerTeam: null },
  { id: 'game-5', name: 'Wild Run', description: 'Snakes & ladders style board game', status: 'locked', winnerTeam: null },
  { id: 'game-6', name: 'Pinata', description: 'Smash the pinata!', status: 'locked', winnerTeam: null },
];

function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

class GameState {
  constructor() {
    this.players = [];
    this.games = JSON.parse(JSON.stringify(GAMES));
    this.scores = { red: 0, blue: 0 };
    this.teamNames = { red: 'Red Team', blue: 'Blue Team' };
    this.activeGameId = null;
    this.currentVideo = null;
    this.duckCounts = { red: 0, blue: 0 };
  }

  // Player management
  addPlayer(name, animal, team) {
    if (!ANIMALS.includes(animal)) throw new Error(`Invalid animal: ${animal}`);
    if (!['red', 'blue'].includes(team)) throw new Error(`Invalid team: ${team}`);
    if (this.players.find(p => p.animal === animal)) throw new Error(`Animal ${animal} already taken`);

    const player = {
      id: createId(),
      name,
      animal,
      team,
      emoji: ANIMAL_EMOJIS[animal],
      characterName: null,
      avatarImagePath: null,
      avatarVideoPath: null,
    };
    this.players.push(player);
    return player;
  }

  removePlayer(playerId) {
    const index = this.players.findIndex(p => p.id === playerId);
    if (index === -1) throw new Error('Player not found');
    const removed = this.players.splice(index, 1)[0];
    return removed;
  }

  getPlayer(playerId) {
    return this.players.find(p => p.id === playerId);
  }

  getAvailableAnimals() {
    const taken = this.players.map(p => p.animal);
    return ANIMALS.filter(a => !taken.includes(a));
  }

  // Score management
  updateScore(team, delta) {
    if (!['red', 'blue'].includes(team)) throw new Error('Invalid team');
    this.scores[team] = Math.max(0, this.scores[team] + delta);
    return this.scores;
  }

  // Duck tracking for Game 1 — also awards/removes 1 point
  addDuck(team) {
    if (!['red', 'blue'].includes(team)) throw new Error('Invalid team');
    this.duckCounts[team]++;
    this.scores[team] += 1;
    return { duckCounts: this.duckCounts, scores: this.scores };
  }

  removeDuck(team) {
    if (!['red', 'blue'].includes(team)) throw new Error('Invalid team');
    if (this.duckCounts[team] <= 0) return { duckCounts: this.duckCounts, scores: this.scores };
    this.duckCounts[team]--;
    this.scores[team] = Math.max(0, this.scores[team] - 1);
    return { duckCounts: this.duckCounts, scores: this.scores };
  }

  // Game management
  setActiveGame(gameId) {
    // Reset previous active game to locked if it wasn't completed
    this.games.forEach(g => {
      if (g.id === this.activeGameId && g.status === 'active') {
        g.status = 'locked';
      }
    });

    if (gameId === null) {
      this.activeGameId = null;
      return null;
    }

    const game = this.games.find(g => g.id === gameId);
    if (!game) throw new Error('Game not found');
    game.status = 'active';
    this.activeGameId = gameId;
    return game;
  }

  completeGame(gameId, winnerTeam) {
    const game = this.games.find(g => g.id === gameId);
    if (!game) throw new Error('Game not found');
    if (!['red', 'blue'].includes(winnerTeam)) throw new Error('Invalid team');
    game.status = 'completed';
    game.winnerTeam = winnerTeam;
    if (this.activeGameId === gameId) {
      this.activeGameId = null;
    }
    return game;
  }

  resetGame(gameId) {
    const game = this.games.find(g => g.id === gameId);
    if (!game) throw new Error('Game not found');
    game.status = 'active';
    game.winnerTeam = null;
    this.activeGameId = gameId;
    return game;
  }

  // Video management
  setCurrentVideo(videoPath) {
    this.currentVideo = videoPath;
    return this.currentVideo;
  }

  stopVideo() {
    this.currentVideo = null;
  }

  // Character name management
  setCharacterName(playerId, characterName) {
    const player = this.getPlayer(playerId);
    if (!player) throw new Error('Player not found');
    player.characterName = characterName || null;
    return player;
  }

  // Avatar management
  setAvatarImage(playerId, imagePath) {
    const player = this.getPlayer(playerId);
    if (!player) throw new Error('Player not found');
    player.avatarImagePath = imagePath;
    return player;
  }

  setAvatarVideo(playerId, videoPath) {
    const player = this.getPlayer(playerId);
    if (!player) throw new Error('Player not found');
    player.avatarVideoPath = videoPath;
    return player;
  }

  // Full state for sync
  getFullState() {
    return {
      players: this.players,
      games: this.games,
      scores: this.scores,
      teamNames: this.teamNames,
      activeGameId: this.activeGameId,
      currentVideo: this.currentVideo,
      duckCounts: this.duckCounts,
    };
  }
}

module.exports = { GameState, ANIMALS, ANIMAL_EMOJIS };
