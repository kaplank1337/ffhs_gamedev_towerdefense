const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function read(file) {
  return readFileSync(path.join(__dirname, '..', file), 'utf8');
}

function loadLevelCode() {
  const context = vm.createContext();
  vm.runInContext(read('level.js'), context);
  return context;
}

test('same seed repeats the layout, even after another seed was loaded', () => {
  const context = loadLevelCode();
  const first = vm.runInContext('generateLevel(42)', context);
  const other = vm.runInContext('generateLevel(43)', context);
  const repeat = vm.runInContext('generateLevel(42)', context);
  assert.deepEqual(first, repeat);
  assert.notDeepEqual(first.path, other.path);
  assert.notDeepEqual(first.walls, other.walls);
});

test('generation retries a rejected candidate and rejects an isolated switch', () => {
  const context = loadLevelCode();
  const result = vm.runInContext(`
    const candidate = createLevelCandidate(mulberry32(8827));
    const next = generateLevel(8827);
    [isPlayableLevel(candidate), next.attempts, next.usedFallback, isPlayableLevel(next)];
  `, context);
  assert.deepEqual([...result], [false, 2, false, true]);

  const acceptsBlockedSwitch = vm.runInContext(`
    const blocked = generateLevel(42);
    blocked.switchTile = [0, 0];
    blocked.walls.push([1, 0], [0, 1]);
    isPlayableLevel(blocked);
  `, context);
  assert.equal(acceptsBlockedSwitch, false);
});

test('the retry limit loads a checked fallback and keeps the requested seed', () => {
  const context = loadLevelCode();
  const result = vm.runInContext(`
    let trials = 0;
    createLevelCandidate = () => {
      trials++;
      return { path: [] };
    };
    const level = generateLevel(17);
    [level.usedFallback, level.seed, trials, MAX_LEVEL_ATTEMPTS, isPlayableLevel(level)];
  `, context);
  const [usedFallback, seed, trials, limit, playable] = result;
  assert.equal(usedFallback, true);
  assert.equal(seed, 17);
  assert.equal(trials, limit);
  assert.equal(playable, true);
});

function loadGame() {
  const labels = [];
  const brush = new Proxy({}, { get: (object, key) => object[key] ?? (() => {}) });
  brush.fillText = label => labels.push(label);
  const dom = Object.fromEntries(['gameCanvas', 'levelForm', 'levelSeed', 'restartRound', 'roundStats', 'status']
    .map(id => [id, new EventTarget()]));
  const canvas = dom.gameCanvas;
  const input = dom.levelSeed;
  canvas.style = {};
  canvas.getContext = () => brush;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 640, height: 400 });
  canvas.focus = () => { canvas.focused = true; };
  input.reportValidity = () => true;
  const document = new EventTarget();
  document.createElement = () => ({ getContext: () => brush });
  document.getElementById = id => dom[id];
  const window = new EventTarget();
  const context = vm.createContext({ document, window, performance, requestAnimationFrame() {} });
  for (const [, script] of read('index.html').matchAll(/<script defer src="\.\/(.*?)"><\/script>/g)) {
    vm.runInContext(read(script), context, { filename: script });
  }
  document.dispatchEvent(new Event('DOMContentLoaded'));
  const types = vm.runInContext('ENEMY_TYPES', context);
  return { game: window.__game, dom, window, labels, types };
}

function clickTile(game, col, row) {
  const { x, y } = game.grid.toPixelCenter(col, row);
  game._onClick({ clientX: x, clientY: y });
}

function stepOn(game, object) {
  game.player.x = object.x;
  game.player.y = object.y;
  game.update(1 / 60);
}

test('the HTML loads the generator, seed form and restart change the live scene correctly', () => {
  const { game, dom, window, types } = loadGame();
  const canvas = dom.gameCanvas;
  const input = dom.levelSeed;
  assert.equal(game.level.seed, 42);
  assert.equal(input.value, 42);
  const original = game.enemyPath;
  input.valueAsNumber = 43;
  dom.levelForm.dispatchEvent(new Event('submit', { cancelable: true }));
  assert.equal(game.level.seed, 43);
  assert.equal(canvas.focused, true);
  assert.notDeepEqual(game.enemyPath, original);

  const enemy = game._spawnEnemy(types.raider);
  const route = enemy.brain.pathFollow;
  const gateIndex = game.enemyPath.findIndex(tile => String(tile) === String(game.level.gate));
  for (let i = 0; i < 2000; i++) route.update(enemy, 1 / 60, game.solids());
  assert.equal(route.waypointIndex, gateIndex);
  stepOn(game, game.switch);
  assert.equal(game.gate.open, true);
  for (let i = 0; i < 60; i++) route.update(enemy, 1 / 60, game.solids());
  assert.ok(route.waypointIndex > gateIndex);

  const restart = new Event('keydown', { cancelable: true });
  restart.key = 'r';
  window.dispatchEvent(restart);
  assert.equal(game.level.seed, 43);
  assert.equal(game.enemyPath, game.level.path);
  assert.equal(game.gate.open, false);
  game.render(0);
  assert.match(dom.roundStats.textContent, /^Seed 43/);
});

test('building spends gold and crystals pay once, with no passive income during a wave', () => {
  const { game } = loadGame();
  assert.equal(game.gold, 20);
  game.update(2);
  assert.equal(game.enemies.length, 0);
  assert.equal(game.gold, 20);
  clickTile(game, 0, 0);
  clickTile(game, 1, 0);
  clickTile(game, 2, 0);
  assert.equal(game.towers.size, 2);
  assert.equal(game.gold, 0);
  clickTile(game, 1, 0);
  assert.equal(game.towers.size, 1);
  assert.equal(game.gold, 0);

  stepOn(game, game.pickups[0]);
  game.update(1 / 60);
  assert.equal(game.gold, 5);
  stepOn(game, game.switch);
  for (let i = 0; i < 60; i++) game.update(1 / 60);
  assert.equal(game.gold, 5);
  assert.equal(game.wave, 1);
});

function startDefenseWithTwoTowers(game) {
  clickTile(game, 1, 2);
  clickTile(game, 3, 2);
  assert.equal(game.towers.size, 2);
  stepOn(game, game.switch);
  // Line up the player with the first stretch of the enemy path.
  const { x, y } = game.grid.toPixelCenter(6, game.enemyPath[0][1]);
  game.player.x = x - game.player.size / 2;
  game.player.y = y - game.player.size / 2;
  game._onKeyDown({ key: 'a', preventDefault() {} });
  game.update(1 / 60);
  game.keys.clear();
}

function finishDefense(game) {
  for (let i = 0; i < 10000 && game.phase === 'defending'; i++) game.update(1 / 60);
}

test('two towers lose the last wave when the player never shoots', () => {
  const { game } = loadGame();
  startDefenseWithTwoTowers(game);
  finishDefense(game);
  assert.equal(game.wave, 3);
  assert.equal(game.phase, 'lost');
  assert.equal(game.gold, 18); // Gold from the nine enemies without shields.
});

test('adding player shots to the same defense wins and restart restores the round', () => {
  const { game, dom, labels } = loadGame();
  startDefenseWithTwoTowers(game);
  game._onKeyDown({ key: ' ', preventDefault() {} });
  finishDefense(game);
  assert.equal(game.wave, 3);
  assert.equal(game.phase, 'won');
  assert.equal(game.score, 150);
  assert.equal(game.gold, 48);
  game.render(0);
  assert.ok(labels.includes('Gewonnen!'));
  clickTile(game, 0, 0);
  assert.equal(game.towers.size, 2);

  dom.restartRound.dispatchEvent(new Event('click'));
  assert.equal(game.phase, 'setup');
  assert.equal(game.wave, 0);
  assert.equal(game.gold, 20);
  assert.equal(game.health, 5);
  assert.equal(game.towers.size, 0);
});

test('a player shot removes the shield and a tower finishing the enemy pays exactly once', () => {
  const { game, types } = loadGame();
  const guard = game._spawnEnemy(types.guard);
  game.damageEnemy(guard, 'tower');
  assert.equal(guard.health, 5);
  assert.equal(guard.shielded, true);
  game.damageEnemy(guard, 'player');
  assert.equal(guard.shielded, false);
  assert.equal(guard.health, 4);
  for (let i = 0; i < 5; i++) game.damageEnemy(guard, 'tower');
  assert.equal(guard.health, 0);
  assert.equal(game.gold, 25);
  assert.equal(game.score, 10);
});

test('a raider stops and shoots at a nearby visible player, then resumes marching', () => {
  const { game, types } = loadGame();
  stepOn(game, game.switch);
  const raider = game._spawnEnemy(types.raider);
  game.player.x = raider.x + 90;
  game.player.y = raider.y;
  const startX = raider.x;
  for (let i = 0; i < 50; i++) raider.brain.update(raider, 1 / 60);
  assert.equal(raider.brain.state, 'attack');
  assert.equal(raider.x, startX);
  assert.ok(game.projectiles.some(shot => shot.owner === 'enemy' && shot.vx > 0));

  game.player.x = raider.x + 240;
  raider.brain.update(raider, 1 / 60);
  assert.equal(raider.brain.state, 'march');
  assert.ok(raider.x > startX);
});

test('a surviving runner retreats after a real player projectile and then moves forward again', () => {
  const { game, types, labels } = loadGame();
  stepOn(game, game.switch);
  const runner = game._spawnEnemy(types.runner);
  for (let i = 0; i < 20; i++) game.update(1 / 60);

  const { x, y } = game.grid.toPixelCenter(4, game.enemyPath[0][1]);
  game.player.x = x - game.player.size / 2;
  game.player.y = y - game.player.size / 2;
  game._onKeyDown({ key: 'a', preventDefault() {} });
  game._onKeyDown({ key: ' ', preventDefault() {} });
  game.update(1 / 60);
  game.keys.clear();
  for (let i = 0; i < 40 && runner.brain.state !== 'retreat'; i++) game.update(1 / 60);
  assert.equal(runner.brain.state, 'retreat');
  assert.equal(runner.health, 1);
  game.render(0);
  assert.ok(labels.includes('↶'));
  const hitX = runner.x;
  for (let i = 0; i < 12; i++) game.update(1 / 60);
  assert.ok(runner.x < hitX);
  for (let i = 0; i < 10; i++) game.update(1 / 60);
  assert.equal(runner.brain.state, 'march');
  const retreatX = runner.x;
  for (let i = 0; i < 4; i++) game.update(1 / 60);
  assert.ok(runner.x > retreatX);

  const towerTarget = game._spawnEnemy(types.runner);
  game.damageEnemy(towerTarget, 'tower');
  assert.equal(towerTarget.brain.state, 'march');
});

test('each enemy that gets through costs exactly one life and defeat stops building', () => {
  const { game, labels, types } = loadGame();
  stepOn(game, game.switch);
  for (let i = 0; i < 5; i++) {
    const enemy = game._spawnEnemy(types.raider);
    enemy.brain.pathFollow.waypointIndex = game.enemyPath.length;
    game.update(1 / 60);
    assert.equal(enemy.active, false);
    assert.equal(game.health, 4 - i);
  }
  assert.equal(game.phase, 'lost');
  game.update(1);
  clickTile(game, 0, 0);
  assert.equal(game.towers.size, 0);
  assert.equal(game.health, 0);
  assert.equal(game.gold, 20);
  game.render(0);
  assert.ok(labels.includes('Game Over'));
});

test('enemies keep advancing if the player waits in cover on seed 8827', () => {
  const { game } = loadGame();
  game.setSeed(8827);
  stepOn(game, game.switch);
  for (let i = 0; i < 9000 && game.phase === 'defending'; i++) game.update(1 / 60);
  assert.equal(game.phase, 'lost');
});
