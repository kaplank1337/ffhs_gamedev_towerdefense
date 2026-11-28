const STEP = 1 / 60;
const MAX_FRAME_TIME = 0.25;
const ENEMY_TYPES = {
  raider: { name: 'Plünderer', health: 3, speed: 80, size: 0.6, color: '#596a53', gold: 2, shoots: true },
  runner: { name: 'Läufer', health: 2, speed: 120, size: 0.48, color: '#794b97', gold: 2, retreats: true },
  guard: { name: 'Schildwache', health: 5, speed: 64, size: 0.72, color: '#275d82', gold: 5, shielded: true },
};
const WAVES = [
  { types: ['raider', 'runner', 'raider'], interval: 1.8 },
  { types: ['runner', 'guard', 'raider', 'runner', 'guard'], interval: 1.6 },
  { types: ['guard', 'runner', 'guard', 'raider', 'guard', 'runner', 'guard'], interval: 1.4 },
];
const START_GOLD = 20;
const TOWER_COST = 10;
const PLAYER_HEALTH = 5;

// PVA 3: Rechtecke, Kollision, Wahrnehmung, Zustandsmaschine und Teilchen.
// Alle Geschwindigkeiten sind Pixel pro Sekunde, alle Zeiten Sekunden.
function touches(a, b) {
  return a.x < b.x + b.size && b.x < a.x + a.size &&
    a.y < b.y + b.size && b.y < a.y + a.size;
}

function moveWithCollisions(body, dx, dy, solids, grid) {
  // Kleine Schritte verhindern auch bei schnellen Bewegungen das Durchtunneln.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4));
  for (let i = 0; i < steps; i++) {
    for (const [axis, delta] of [['x', dx / steps], ['y', dy / steps]]) {
      body[axis] += delta;
      for (const wall of solids) {
        if (!touches(body, wall)) continue;
        // Auf der bewegten Achse bis an die Wand zurueckschieben.
        // Die andere Achse bleibt frei: Die Figur gleitet an der Wand entlang.
        if (delta > 0) body[axis] = wall[axis] - body.size;
        if (delta < 0) body[axis] = wall[axis] + wall.size;
      }
      const limit = axis === 'x' ? grid.width : grid.height;
      body[axis] = Math.max(0, Math.min(limit - body.size, body[axis]));
    }
  }
}

// Wie PVA 3.7: Alle 10 Pixel einen Punkt auf der Sichtlinie pruefen.
function blocksSight(a, b, wall) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return false;

  for (let step = 0; step < distance; step += 10) {
    const x = a.x + dx * step / distance;
    const y = a.y + dy * step / distance;
    if (x >= wall.x && x < wall.x + wall.size &&
        y >= wall.y && y < wall.y + wall.size) return true;
  }
  return false;
}

function centerOf(body) {
  return { x: body.x + body.size / 2, y: body.y + body.size / 2 };
}

function decideEnemy(state, distance, visible) {
  if (state === 'march' && visible && distance < 150) return 'attack';
  if (state === 'attack' && (!visible || distance > 210)) return 'march';
  return state; // Hysterese: Zwischen 150 und 210 bleibt der Zustand erhalten.
}

class EnemyBrain {
  constructor(game, pathFollow) {
    this.game = game;
    this.pathFollow = pathFollow;
    this.state = 'march';
    this.cooldown = 0.8;
    this.attackTime = 0;
    this.marchTime = 0;
    this.retreatTime = 0;
  }

  startRetreat() {
    this.state = 'retreat';
    this.retreatTime = 0.36;
  }

  update(entity, dt) {
    const game = this.game;
    const obstacles = game.solids();
    if (this.state === 'retreat') {
      this.pathFollow.retreat(entity, dt, obstacles);
      this.retreatTime -= dt;
      if (this.retreatTime <= 0) this.state = 'march';
      return;
    }
    if (!entity.type.shoots || this.marchTime > 0) {
      this.marchTime = Math.max(0, this.marchTime - dt);
      this.pathFollow.update(entity, dt, obstacles);
      return;
    }

    const a = centerOf(entity);
    const b = centerOf(game.player);
    // Wahrnehmen -> Entscheiden -> Handeln. Rundumsicht passt zum Fernkaempfer.
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    const visible = !obstacles.some(wall => blocksSight(a, b, wall));
    const next = decideEnemy(this.state, distance, visible);
    if (next !== this.state) {
      this.cooldown = 0.8; // Sichtbare Reaktionszeit.
      this.attackTime = 0;
    }
    this.state = next;
    if (this.state === 'march') {
      this.pathFollow.update(entity, dt, obstacles);
    } else {
      this.attackTime += dt;
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        game.shoot(entity, b.x - a.x, b.y - a.y, 'enemy');
        this.cooldown = 1.2;
      }
      // Auch an einer Deckung vorbei weiterlaufen, damit keine Welle stehen bleibt.
      if (this.attackTime >= 2.4) {
        this.state = 'march';
        this.marchTime = 2.4;
      }
    }
  }
}

class Particles {
  constructor() { this.items = []; }

  burst(x, y, color, count = 16) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 35 + Math.random() * 100;
      const life = 0.3 + Math.random() * 0.4;
      this.items.push({ x, y, vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed, life, maxLife: life, color });
    }
  }

  update(dt) {
    for (const p of this.items) {
      p.life -= dt;
      p.vy += 100 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.items = this.items.filter(p => p.life > 0);
  }

  render(ctx) {
    ctx.save();
    for (const p of this.items) {
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.restore();
  }
}


class Grid {
  constructor(cols, rows, tileSize) {
    this.cols = cols;
    this.rows = rows;
    this.tileSize = tileSize;
    this.width = cols * tileSize;
    this.height = rows * tileSize;
  }

  draw(ctx) {
    ctx.save();
    ctx.strokeStyle = '#cfd8dc';
    ctx.lineWidth = 1;

    for (let col = 0; col <= this.cols; col++) {
      const x = col * this.tileSize + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }

    for (let row = 0; row <= this.rows; row++) {
      const y = row * this.tileSize + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }

    ctx.restore();
  }

  toTile(px, py) {
    return {
      col: Math.floor(px / this.tileSize),
      row: Math.floor(py / this.tileSize),
    };
  }

  toPixelCenter(col, row) {
    return {
      x: col * this.tileSize + this.tileSize / 2,
      y: row * this.tileSize + this.tileSize / 2,
    };
  }

  inBounds(col, row) {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }
}

class PathFollow {
  constructor(grid, path, speed) {
    this.grid = grid;
    this.path = path;
    this.speed = speed;
    this.waypointIndex = 1; // Der Gegner startet bereits auf Wegpunkt 0.
  }

  update(entity, dt, solids = []) {
    if (this.waypointIndex >= this.path.length) return;
    // Erst weiterschalten, wenn der Wegpunkt wirklich erreicht ist.
    if (this.moveToward(entity, this.path[this.waypointIndex], this.speed * dt, solids)) {
      this.waypointIndex += 1;
    }
  }

  retreat(entity, dt, solids) {
    // Die bereits gelaufenen Felder bieten auch rueckwaerts einen freien Weg.
    const previous = this.path[this.waypointIndex - 1];
    if (this.moveToward(entity, previous, this.speed * dt, solids) && this.waypointIndex > 1) {
      this.waypointIndex -= 1;
    }
  }

  moveToward(entity, [col, row], step, solids) {
    const center = this.grid.toPixelCenter(col, row);
    const targetX = center.x - entity.size / 2;
    const targetY = center.y - entity.size / 2;
    const dx = targetX - entity.x;
    const dy = targetY - entity.y;
    const distance = Math.hypot(dx, dy);

    if (distance > 0) {
      // Hoechstens bis zum Wegpunkt bewegen und dabei Waende beachten.
      const travel = Math.min(step, distance);
      moveWithCollisions(entity, dx / distance * travel,
        dy / distance * travel, solids, this.grid);
    }
    return Math.hypot(targetX - entity.x, targetY - entity.y) < 0.01;
  }
}

class PlayerControl {
  constructor(game) { this.game = game; }

  update(entity, dt) {
    const game = this.game;
    const keys = game.keys;
    const dx = Number(keys.has('d') || keys.has('arrowright')) -
      Number(keys.has('a') || keys.has('arrowleft'));
    const dy = Number(keys.has('s') || keys.has('arrowdown')) -
      Number(keys.has('w') || keys.has('arrowup'));
    const length = Math.hypot(dx, dy);
    if (length > 0) {
      game.facing = { x: dx / length, y: dy / length };
      moveWithCollisions(entity, dx / length * 150 * dt,
        dy / length * 150 * dt, game.solids(), game.grid);
    }
    game.shotCooldown = Math.max(0, game.shotCooldown - dt);
    if (keys.has(' ') && game.shotCooldown === 0) {
      game.shoot(entity, game.facing.x, game.facing.y, 'player');
      game.shotCooldown = 0.3;
    }
  }
}

// Ein nicht ins Dokument eingefuegtes Canvas dient als Sprite Sheet.
function createSpriteSheet(color) {
  const frameSize = 16;
  const sheet = document.createElement('canvas');
  sheet.width = frameSize * 5; // Standbild + vier Laufbilder.
  sheet.height = frameSize;
  const ctx = sheet.getContext('2d');
  const strides = [0, -2, 0, 2, 0];
  for (let frame = 0; frame < strides.length; frame++) {
    const stride = strides[frame];
    const bob = frame === 2 || frame === 4 ? -1 : 0;
    ctx.save();
    ctx.translate(frame * frameSize, bob);
    ctx.fillStyle = '#263238';
    ctx.fillRect(4 + stride, 11, 3, 4);
    ctx.fillRect(9 - stride, 11, 3, 4);
    ctx.fillStyle = color;
    ctx.fillRect(4, 6, 8, 6);
    ctx.fillStyle = '#f2c49b';
    ctx.fillRect(5, 2, 7, 5);
    ctx.fillRect(11, 4, 2, 2); // Nase zeigt nach rechts.
    ctx.fillRect(7 - stride, 8, 3, 2);
    ctx.fillStyle = '#263238';
    ctx.fillRect(10, 3, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(4, 1, 8, 2);
    ctx.restore();
  }
  return sheet;
}

// Statisches Pixel-Sprite im gleichen 16-Pixel-Stil wie die Figuren.
class TowerSprite {
  constructor() {
    this.image = document.createElement('canvas');
    this.image.width = 16;
    this.image.height = 16;
    const ctx = this.image.getContext('2d');
    ctx.fillStyle = '#263238';
    ctx.fillRect(1, 13, 14, 3); // Dunkler Sockel und Aussenkontur.
    ctx.fillRect(3, 5, 10, 9);
    ctx.fillRect(2, 2, 3, 5); // Drei Zinnen.
    ctx.fillRect(7, 2, 2, 5);
    ctx.fillRect(11, 2, 3, 5);
    ctx.fillRect(2, 5, 12, 3);
    ctx.fillStyle = '#8795a1';
    ctx.fillRect(4, 7, 8, 6); // Mauerwerk.
    ctx.fillRect(3, 3, 1, 3);
    ctx.fillRect(7, 3, 1, 3);
    ctx.fillRect(12, 3, 1, 3);
    ctx.fillRect(3, 6, 10, 1);
    ctx.fillStyle = '#bac5ca';
    ctx.fillRect(4, 7, 2, 6); // Lichtkante links.
    ctx.fillRect(2, 14, 12, 1);
    ctx.fillStyle = '#5b6472';
    ctx.fillRect(10, 7, 2, 6); // Schatten und Mauerfugen.
    ctx.fillRect(4, 9, 3, 1);
    ctx.fillRect(9, 11, 3, 1);
    ctx.fillStyle = '#263238';
    ctx.fillRect(7, 8, 2, 4); // Schiessscharte.
    ctx.fillStyle = '#ff7a18';
    ctx.fillRect(10, 7, 2, 3); // Orangefarbenes Banner.
    ctx.fillStyle = '#ffd08a';
    ctx.fillRect(10, 7, 1, 2);
  }

  render(ctx, entity, drawX, drawY) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.image, drawX, drawY, entity.size, entity.size);
    ctx.restore();
  }
}

class SpriteAnimation {
  constructor(color, frameDuration = 0.1) {
    this.sheet = createSpriteSheet(color);
    this.frameSize = this.sheet.height;
    this.frameDuration = frameDuration;
    this.walkTime = 0;
    this.frame = 0;
    this.facing = 1;
  }

  updateAnimation(entity, dt, oldX, oldY) {
    this.animateMotion(entity.x - oldX, entity.y - oldY, dt);
  }

  animateMotion(dx, dy, dt) {
    if (dx === 0 && dy === 0) {
      this.frame = 0;
      return;
    }
    if (dx !== 0) this.facing = dx < 0 ? -1 : 1;
    this.walkTime = (this.walkTime + dt) % (4 * this.frameDuration);
    this.frame = 1 + Math.floor(this.walkTime / this.frameDuration);
  }

  render(ctx, entity, drawX, drawY) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(drawX + entity.size / 2, drawY + entity.size / 2);
    ctx.scale(this.facing, 1);
    ctx.drawImage(
      this.sheet,
      this.frame * this.frameSize, 0, this.frameSize, this.frameSize,
      -entity.size / 2, -entity.size / 2, entity.size, entity.size,
    );
    ctx.restore();
  }
}

class Entity {
  constructor(x, y, size, color) {
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.size = size;
    this.color = color;
    this.components = [];
  }

  add(component) {
    this.components.push(component);
    return this;
  }

  savePreviousState() {
    this.prevX = this.x;
    this.prevY = this.y;
  }

  simulate(dt) {
    const oldX = this.x;
    const oldY = this.y;
    for (const component of this.components) {
      if (component.update) component.update(this, dt);
    }
    for (const component of this.components) {
      if (component.updateAnimation) component.updateAnimation(this, dt, oldX, oldY);
    }
  }

  render(ctx, alpha) {
    const drawX = this.prevX + (this.x - this.prevX) * alpha;
    const drawY = this.prevY + (this.y - this.prevY) * alpha;
    const renderer = this.components.find(component => component.render);
    if (renderer) {
      renderer.render(ctx, this, drawX, drawY);
    } else {
      ctx.fillStyle = this.color;
      ctx.fillRect(drawX, drawY, this.size, this.size);
    }
  }
}

class Game {
  constructor({ canvas, seed = DEFAULT_LEVEL_SEED } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = new Grid(LEVEL_COLS, LEVEL_ROWS, LEVEL_TILE_SIZE);
    this.level = generateLevel(seed);
    this.entities = [];
    this.keys = new Set();
    this.towers = new Map();
    this.lastTime = 0;
    this.accumulator = 0;
    this.running = false;
    this.showDebug = false;
    this.debug = { dt: 0, alpha: 0, fps: 0, frames: 0, fpsLast: 0 };
    this._loop = this._loop.bind(this);
    this._onClick = this._onClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
  }

  init() {
    this._setupCanvas();
    this._createScene();
    this._registerInput();
    const now = performance.now();
    this.lastTime = now;
    this.debug.fpsLast = now;
    this.running = true;
    requestAnimationFrame(this._loop);
  }

  _setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.grid.width * dpr);
    this.canvas.height = Math.round(this.grid.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setSeed(seed) {
    this.level = generateLevel(seed);
    this._createScene();
  }

  _createScene() {
    this.entities = [];
    this.towers.clear();
    this.keys.clear();
    this.facing = { x: 1, y: 0 };
    this.shotCooldown = 0;
    this.invulnerable = 0;
    this.score = 0;
    this.health = PLAYER_HEALTH;
    this.gold = START_GOLD;
    this.phase = 'setup';
    this.wave = 0;
    this.remainingToSpawn = 0;
    this.spawnTimer = 0;
    this.enemies = [];
    this.projectiles = [];
    this.particles = new Particles();
    this.message = 'Baue Türme, sammle Kristalle und starte am grünen Schalter.';
    const { path, playerStart, walls, gate, switchTile, pickups } = this.level;
    const tileSize = this.grid.tileSize;
    const onTile = ([col, row], size) => {
      const center = this.grid.toPixelCenter(col, row);
      return { x: center.x - size / 2, y: center.y - size / 2, size };
    };
    this.walls = walls.map(tile => onTile(tile, tileSize));
    this.gate = { ...onTile(gate, tileSize), open: false };
    this.switch = { ...onTile(switchTile, tileSize * 0.6), active: false };
    this.pickups = pickups.map(tile => ({ ...onTile(tile, tileSize * 0.4), collected: false }));

    const start = onTile(playerStart, tileSize * 0.8);
    const player = new Entity(start.x, start.y, start.size, '#c8102e')
      .add(new PlayerControl(this)).add(new SpriteAnimation('#c8102e'));
    this.player = player;
    this.enemyPath = path;
    this.entities.push(player);
  }

  _spawnEnemy(type) {
    const start = this.grid.toPixelCenter(...this.enemyPath[0]);
    const size = this.grid.tileSize * type.size;
    const enemy = new Entity(start.x - size / 2, start.y - size / 2, size, type.color);
    enemy.type = type;
    enemy.health = type.health;
    enemy.shielded = Boolean(type.shielded);
    enemy.active = true;
    enemy.brain = new EnemyBrain(this, new PathFollow(this.grid, this.enemyPath, type.speed));
    enemy.add(enemy.brain).add(new SpriteAnimation(enemy.color));
    this.enemies.push(enemy);
    this.entities.push(enemy);
    return enemy;
  }

  _startWave(delay) {
    this.phase = 'defending';
    this.wave++;
    this.remainingToSpawn = WAVES[this.wave - 1].types.length;
    this.spawnTimer = delay;
    this.message = 'Verteidige das Ziel am rechten Rand.';
  }

  _updateWave(dt) {
    const wave = WAVES[this.wave - 1];
    if (this.remainingToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 1e-9) {
        const type = wave.types[wave.types.length - this.remainingToSpawn];
        this._spawnEnemy(ENEMY_TYPES[type]);
        this.remainingToSpawn--;
        this.spawnTimer = wave.interval;
      }
    } else if (this.enemies.length === 0) {
      this.projectiles.length = 0;
      if (this.wave === WAVES.length) this._finishRound('won');
      else this._startWave(4);
    }
  }

  _roundFinished() {
    return this.phase === 'won' || this.phase === 'lost';
  }

  _finishRound(result) {
    this.phase = result;
    this.keys.clear();
    this.message = result === 'won' ? 'Alle Wellen überstanden.' : 'Keine Leben mehr.';
  }

  _loseLife(message) {
    this.health--;
    this.message = message;
    if (this.health === 0) this._finishRound('lost');
  }

  _registerInput() {
    window.addEventListener('keydown', this._onKeyDown);
    this.canvas.addEventListener('click', this._onClick);
    window.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => this.keys.clear());
  }

  _onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (event.target?.closest?.('input, button')) return;
    if (!['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'r', 'g'].includes(key)) return;
    event.preventDefault();
    if (key === 'r') {
      if (!event.repeat) this._createScene();
      return;
    }
    if (key === 'g') {
      if (!event.repeat) this.showDebug = !this.showDebug;
      return;
    }
    if (!this._roundFinished()) this.keys.add(key);
  }

  _onClick(event) {
    if (this._roundFinished()) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (this.grid.width / rect.width);
    const y = (event.clientY - rect.top) * (this.grid.height / rect.height);
    const { col, row } = this.grid.toTile(x, y);
    if (!this.grid.inBounds(col, row)) return;
    const key = `${col},${row}`;
    const existingTower = this.towers.get(key);
    if (existingTower) {
      this.towers.delete(key);
      const index = this.entities.indexOf(existingTower);
      if (index >= 0) this.entities.splice(index, 1);
      this.message = 'Turm entfernt. Keine Erstattung.';
      return;
    }
    const cell = { x: col * this.grid.tileSize, y: row * this.grid.tileSize, size: this.grid.tileSize };
    if (this.enemyPath.some(([c, r]) => c === col && r === row) ||
      [...this.solids(), this.player, ...this.enemies, this.switch,
        ...this.pickups.filter(item => !item.collected)].some(body => touches(cell, body))) {
      this.message = 'Hier nicht bauen: Weg, Hindernis oder belegtes Feld.';
      return;
    }
    if (this.gold < TOWER_COST) {
      this.message = `Ein Turm kostet ${TOWER_COST} Gold.`;
      return;
    }
    // In der Vorbereitung muss der Schalter auch nach dem Bau erreichbar bleiben.
    if (!this.gate.open) {
      const player = centerOf(this.player);
      const start = this.grid.toTile(player.x, player.y);
      const blocked = new Set([...this.level.walls.map(tileKey), tileKey(this.level.gate), ...this.towers.keys(), key]);
      if (!floodFill([start.col, start.row], blocked).has(tileKey(this.level.switchTile))) {
        this.message = 'Lass den Zugang zum grünen Schalter frei.';
        return;
      }
    }
    const center = this.grid.toPixelCenter(col, row);
    const towerSize = this.grid.tileSize * 0.8;
    const tower = new Entity(center.x - towerSize / 2, center.y - towerSize / 2, towerSize, '#ff7a18').add(new TowerSprite());
    tower.shotCooldown = 0;
    this.towers.set(key, tower);
    this.entities.push(tower);
    this.gold -= TOWER_COST;
    this.message = `Turm gebaut. −${TOWER_COST} Gold.`;
  }

  solids() {
    return [...this.walls, ...this.towers.values(), ...(this.gate.open ? [] : [this.gate])];
  }

  shoot(entity, dx, dy, owner) {
    const length = Math.hypot(dx, dy) || 1;
    const center = centerOf(entity);
    this.projectiles.push({ x: center.x - 3, y: center.y - 3, size: 6,
      vx: dx / length * 320, vy: dy / length * 320, owner, life: 3 });
  }

  updateTowers(dt) {
    for (const tower of this.towers.values()) {
      tower.shotCooldown = Math.max(0, tower.shotCooldown - dt);
      if (tower.shotCooldown > 0) continue;
      const origin = centerOf(tower);
      let nearest = this.grid.tileSize * TOWER_RANGE_TILES;
      let target;
      for (const enemy of this.enemies) {
        if (!enemy.active || enemy.shielded) continue;
        const center = centerOf(enemy);
        const distance = Math.hypot(center.x - origin.x, center.y - origin.y);
        if (distance <= nearest) {
          nearest = distance;
          target = enemy;
        }
      }
      if (!target) continue;
      // Turmschuesse verfolgen den Gegner ohne Zeitlimit und ignorieren Mauern.
      this.projectiles.push({ x: origin.x - 3, y: origin.y - 3,
        size: 6, owner: 'tower', target, life: Infinity });
      tower.shotCooldown = 1;
    }
  }

  updateTowerShot(shot, dt) {
    if (!shot.target.active) {
      shot.life = 0;
      return;
    }
    const target = centerOf(shot.target);
    const origin = centerOf(shot);
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const distance = Math.hypot(dx, dy);
    const step = 320 * dt;
    if (distance <= step) {
      // Am Ziel treffen, statt daran vorbeizufliegen oder durch null zu teilen.
      shot.life = 0;
      this.particles.burst(target.x, target.y, '#ff9b28');
      this.damageEnemy(shot.target, shot.owner);
    } else {
      shot.x += dx / distance * step;
      shot.y += dy / distance * step;
    }
  }

  damageEnemy(enemy, source) {
    if (!enemy.active) return;
    if (enemy.shielded) {
      if (source !== 'player') return;
      enemy.shielded = false;
      this.message = 'Schild gebrochen. Jetzt können die Türme treffen.';
      const center = centerOf(enemy);
      this.particles.burst(center.x, center.y, '#4bbacf');
    }
    enemy.health--;
    if (enemy.health === 0) {
      enemy.active = false;
      this.score += 10;
      this.gold += enemy.type.gold;
      this.message = `${enemy.type.name} besiegt. +${enemy.type.gold} Gold.`;
    } else if (source === 'player' && enemy.type.retreats) {
      enemy.brain.startRetreat();
      this.message = 'Der Läufer weicht nach deinem Treffer zurück.';
    }
  }

  _resolveEscapes() {
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.brain.pathFollow.waypointIndex < this.enemyPath.length) continue;
      enemy.active = false;
      const center = centerOf(enemy);
      this.particles.burst(center.x, center.y, '#db402d');
      this._loseLife('Ein Gegner hat das Ziel erreicht. −1 Leben.');
      if (this._roundFinished()) break;
    }
  }

  updateProjectiles(dt) {
    const obstacles = this.solids();
    for (const shot of this.projectiles) {
      if (this._roundFinished()) break;
      if (shot.life <= 0) continue;
      if (shot.owner === 'tower') {
        this.updateTowerShot(shot, dt);
        continue;
      }
      shot.life -= dt;
      const steps = Math.max(1, Math.ceil(Math.hypot(shot.vx, shot.vy) * dt / 4));
      for (let i = 0; i < steps && shot.life > 0; i++) {
        shot.x += shot.vx * dt / steps;
        shot.y += shot.vy * dt / steps;
        const wall = obstacles.some(body => touches(shot, body));
        let target = null;
        if (!wall && shot.owner === 'player') {
          target = this.enemies.find(enemy => enemy.active && touches(shot, enemy));
        } else if (!wall && touches(shot, this.player)) {
          target = this.player;
        }
        if (wall || target) {
          shot.life = 0;
          this.particles.burst(shot.x, shot.y, wall ? '#8795a1' : '#ff9b28');
          if (target && shot.owner === 'player') {
            this.damageEnemy(target, shot.owner);
          } else if (target && this.invulnerable <= 0) {
            this.invulnerable = 1;
            this._loseLife('Getroffen! Nutze die Mauern als Deckung.');
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter(shot => shot.life > 0);
  }

  update(dt) {
    this.particles.update(dt);
    if (this._roundFinished()) return;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    for (const entity of this.entities) {
      entity.savePreviousState();
      entity.simulate(dt);
    }
    for (const item of this.pickups) {
      if (item.collected || !touches(this.player, item)) continue;
      item.collected = true;
      this.score += 5;
      this.gold += 5;
      const center = centerOf(item);
      this.particles.burst(center.x, center.y, '#16a085');
      this.message = 'Kristall eingesammelt. +5 Gold.';
    }
    if (!this.switch.active && touches(this.player, this.switch)) {
      this.switch.active = true;
      this.gate.open = true;
      this.particles.burst(this.switch.x + 12, this.switch.y + 12, '#16a085');
      this._startWave(3);
    }
    if (this.phase === 'setup') {
      this.updateProjectiles(dt);
      return;
    }
    this._resolveEscapes();
    if (!this._roundFinished()) {
      this.updateTowers(dt);
      this.updateProjectiles(dt);
    }
    this.enemies = this.enemies.filter(enemy => enemy.active);
    this.entities = this.entities.filter(entity => entity.active !== false);
    if (this._roundFinished()) return;

    this._updateWave(dt);
  }

  render(alpha, renderDt = 0) {
    this.ctx.fillStyle = '#eef2f3';
    this.ctx.fillRect(0, 0, this.grid.width, this.grid.height);
    // Dieselben Rasterkoordinaten fuer Wegdarstellung und Gegnerbewegung nutzen.
    const tileSize = this.grid.tileSize;
    this.ctx.fillStyle = '#dfc79e';
    for (const [col, row] of this.enemyPath) {
      this.ctx.fillRect(col * tileSize, row * tileSize, tileSize, tileSize);
    }
    this.grid.draw(this.ctx);
    for (const [tile, label, color] of [
      [this.enemyPath[0], 'START', '#854d32'],
      [this.enemyPath.at(-1), 'ZIEL', '#a63438'],
    ]) {
      const { x, y } = this.grid.toPixelCenter(...tile);
      this.ctx.fillStyle = color;
      this.ctx.fillRect(x - tileSize / 2 + 2, y - tileSize / 2 + 2, tileSize - 4, tileSize - 4);
      this.ctx.fillStyle = '#fff';
      this.ctx.font = 'bold 9px monospace';
      this.ctx.fillText(label, x - label.length * 2.7, y + 3);
    }
    for (const wall of this.walls) {
      this.ctx.fillStyle = '#526473';
      this.ctx.fillRect(wall.x, wall.y, wall.size, wall.size);
      this.ctx.strokeStyle = '#bac5ca';
      this.ctx.strokeRect(wall.x + 3, wall.y + 3, wall.size - 6, wall.size - 6);
    }
    this.ctx.fillStyle = this.switch.active ? '#166b51' : '#57ce98';
    this.ctx.fillRect(this.switch.x, this.switch.y, this.switch.size, this.switch.size);
    this.ctx.fillStyle = '#fff';
    this.ctx.font = '16px monospace';
    this.ctx.fillText('S', this.switch.x + 7, this.switch.y + 18);
    if (!this.gate.open) {
      this.ctx.fillStyle = '#c18c37';
      this.ctx.fillRect(this.gate.x, this.gate.y, this.gate.size, this.gate.size);
      this.ctx.fillStyle = '#fff';
      this.ctx.fillText('TOR', this.gate.x + 5, this.gate.y + 25);
    }
    for (const item of this.pickups) {
      if (item.collected) continue;
      this.ctx.fillStyle = '#16a085';
      this.ctx.beginPath();
      this.ctx.moveTo(item.x + 8, item.y);
      this.ctx.lineTo(item.x + 16, item.y + 8);
      this.ctx.lineTo(item.x + 8, item.y + 16);
      this.ctx.lineTo(item.x, item.y + 8);
      this.ctx.fill();
    }
    const renderAlpha = this._roundFinished() ? 1 : alpha;
    for (const entity of this.entities) entity.render(this.ctx, renderAlpha, renderDt);
    for (const shot of this.projectiles) {
      this.ctx.fillStyle = shot.owner === 'tower' ? '#ff7a18' :
        shot.owner === 'player' ? '#245ac4' : '#db402d';
      this.ctx.fillRect(shot.x, shot.y, shot.size, shot.size);
    }
    this.particles.render(this.ctx); // Effekte ueber Welt/Figuren, unter dem HUD.
    for (const enemy of this.enemies) {
      const x = enemy.prevX + (enemy.x - enemy.prevX) * renderAlpha;
      const y = enemy.prevY + (enemy.y - enemy.prevY) * renderAlpha;
      this.ctx.fillStyle = '#263238';
      this.ctx.fillRect(x, y - 5, enemy.size, 3);
      this.ctx.fillStyle = enemy.brain.state === 'attack' ? '#c8102e' : '#53a552';
      this.ctx.fillRect(x, y - 5, enemy.size * enemy.health / enemy.type.health, 3);
      if (enemy.brain.state === 'retreat') {
        this.ctx.fillStyle = '#663681';
        this.ctx.font = 'bold 15px system-ui';
        this.ctx.fillText('↶', x + enemy.size / 2 - 7, y - 8);
      }
      if (enemy.shielded) {
        this.ctx.strokeStyle = '#14859e';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(x - 1, y, enemy.size + 2, enemy.size);
      }
    }
    const aim = centerOf(this.player);
    this.ctx.strokeStyle = '#c8102e';
    this.ctx.beginPath();
    this.ctx.moveTo(aim.x, aim.y);
    this.ctx.lineTo(aim.x + this.facing.x * 23, aim.y + this.facing.y * 23);
    this.ctx.stroke();
    if (this.showDebug) this._renderDebugOverlay();
    if (this._roundFinished()) this._renderOutcome();
    this._renderStatus();
  }

  _renderStatus() {
    const levelStatus = `Seed ${this.level.seed}${this.level.usedFallback ? ' (Ersatzkarte)' : ''}`;
    const wave = this.wave === 0 ? 'Vorbereitung' : `Welle ${this.wave}/${WAVES.length}`;
    const stats = `${levelStatus} · ${wave} · Leben ${this.health}/${PLAYER_HEALTH} · Gold ${this.gold} · Punkte ${this.score}`;
    const statsElement = document.getElementById('roundStats');
    if (statsElement.textContent !== stats) statsElement.textContent = stats;
    let status = this.message;
    if (this.phase === 'defending' && this.remainingToSpawn === WAVES[this.wave - 1].types.length) {
      status = `Welle ${this.wave} startet in ${Math.ceil(this.spawnTimer)} s. ${this.message}`;
    }
    const statusElement = document.getElementById('status');
    if (statusElement.textContent !== status) statusElement.textContent = status;
  }

  _renderOutcome() {
    const ctx = this.ctx;
    const x = this.grid.width / 2;
    const y = this.grid.height / 2;
    const won = this.phase === 'won';
    ctx.save();
    ctx.fillStyle = 'rgba(22, 30, 36, 0.78)';
    ctx.fillRect(0, 0, this.grid.width, this.grid.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = won ? '#b3e39c' : '#ffb5a4';
    ctx.font = 'bold 36px system-ui';
    ctx.fillText(won ? 'Gewonnen!' : 'Game Over', x, y - 12);
    ctx.fillStyle = '#fff';
    ctx.font = '16px system-ui';
    ctx.fillText(`${this.message}  ·  ${this.score} Punkte`, x, y + 20);
    ctx.fillText('R oder Neustart für eine neue Runde', x, y + 48);
    ctx.restore();
  }

  _renderDebugOverlay() {
    this.ctx.save();
    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    this.ctx.fillRect(6, 6, 240, 55);
    this.ctx.fillStyle = '#1f2430';
    this.ctx.font = '12px monospace';
    this.ctx.fillText(`dt: ${(this.debug.dt * 1000).toFixed(1)} ms`, 12, 22);
    this.ctx.fillText(`alpha: ${this.debug.alpha.toFixed(2)}`, 12, 39);
    this.ctx.fillText(`fps: ${this.debug.fps}`, 130, 39);
    this.ctx.restore();
  }

  _loop(nowMs) {
    if (!this.running) return;
    let realDt = (nowMs - this.lastTime) / 1000;
    this.lastTime = nowMs;
    realDt = Math.min(realDt, MAX_FRAME_TIME);
    this.debug.dt = realDt;
    this.accumulator += realDt;
    while (this.accumulator >= STEP) {
      this.update(STEP);
      this.accumulator -= STEP;
    }
    const alpha = this.accumulator / STEP;
    this.debug.alpha = alpha;
    this.render(alpha, realDt);
    this._updateFps(nowMs);
    requestAnimationFrame(this._loop);
  }

  _updateFps(nowMs) {
    this.debug.frames += 1;
    if (nowMs - this.debug.fpsLast >= 1000) {
      this.debug.fps = this.debug.frames;
      this.debug.frames = 0;
      this.debug.fpsLast = nowMs;
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('gameCanvas');
  if (!canvas) throw new Error('Canvas mit der ID "gameCanvas" wurde nicht gefunden.');
  const game = new Game({ canvas });
  const form = document.getElementById('levelForm');
  const seedInput = document.getElementById('levelSeed');
  const restart = document.getElementById('restartRound');
  seedInput.value = game.level.seed;
  form.addEventListener('keydown', event => event.stopPropagation());
  form.addEventListener('focusin', () => game.keys.clear());
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!seedInput.reportValidity()) return;
    game.setSeed(seedInput.valueAsNumber);
    seedInput.value = game.level.seed;
    canvas.focus({ preventScroll: true });
  });
  restart.addEventListener('click', () => {
    game._createScene();
    canvas.focus({ preventScroll: true });
  });
  game.init();
  window.__game = game;
});
