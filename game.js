const STEP = 1 / 60;
const MAX_FRAME_TIME = 0.25;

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
  }

  update(entity, dt) {
    const game = this.game;
    const a = centerOf(entity);
    const b = centerOf(game.player);
    // Wahrnehmen -> Entscheiden -> Handeln. Rundumsicht passt zum Fernkaempfer.
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    const visible = !game.solids().some(wall => blocksSight(a, b, wall));
    const next = decideEnemy(this.state, distance, visible);
    if (next !== this.state) this.cooldown = 0.8; // Sichtbare Reaktionszeit.
    this.state = next;
    if (this.state === 'march') {
      this.pathFollow.update(entity, dt, game.solids());
    } else {
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        game.shoot(entity, b.x - a.x, b.y - a.y, 'enemy');
        this.cooldown = 1.2;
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
    if (this.waypointIndex >= this.path.length) {
      const [col, row] = this.path[0];
      const start = this.grid.toPixelCenter(col, row);
      entity.x = start.x - entity.size / 2;
      entity.y = start.y - entity.size / 2;
      // Beim Neustart nicht quer durch das Spielfeld interpolieren.
      entity.prevX = entity.x;
      entity.prevY = entity.y;
      this.waypointIndex = 1;
      return;
    }

    const [col, row] = this.path[this.waypointIndex];
    const center = this.grid.toPixelCenter(col, row);
    const targetX = center.x - entity.size / 2;
    const targetY = center.y - entity.size / 2;
    const dx = targetX - entity.x;
    const dy = targetY - entity.y;
    const distance = Math.hypot(dx, dy);
    const step = this.speed * dt;

    if (distance > 0) {
      // Hoechstens bis zum Wegpunkt bewegen und dabei Waende beachten.
      const travel = Math.min(step, distance);
      moveWithCollisions(entity, dx / distance * travel,
        dy / distance * travel, solids, this.grid);
    }
    // Erst weiterschalten, wenn der Wegpunkt wirklich erreicht ist.
    if (Math.hypot(targetX - entity.x, targetY - entity.y) < 0.01) {
      this.waypointIndex += 1;
    }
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
    const dx = entity.x - oldX;
    const dy = entity.y - oldY;
    // PathFollow setzt beim Neustart auch prevX/prevY auf die Startposition.
    const restarted = entity.col === undefined &&
      entity.x === entity.prevX && entity.y === entity.prevY;
    this.animateMotion(restarted ? 0 : dx, restarted ? 0 : dy, dt);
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
  constructor({ canvas, cols = 16, rows = 10, tileSize = 40 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = new Grid(cols, rows, tileSize);
    this.entities = [];
    this.keys = new Set();
    this.towers = new Map();
    this.lastTime = 0;
    this.accumulator = 0;
    this.running = false;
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
    this.canvas.style.width = `${this.grid.width}px`;
    this.canvas.style.height = `${this.grid.height}px`;
    this.canvas.width = Math.round(this.grid.width * dpr);
    this.canvas.height = Math.round(this.grid.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _createScene() {
    this.entities = [];
    this.towers.clear();
    this.keys.clear();
    this.facing = { x: 1, y: 0 };
    this.shotCooldown = 0;
    this.invulnerable = 0;
    this.score = 0;
    this.health = 5;
    this.projectiles = [];
    this.particles = new Particles();
    this.message = 'Sammle Kristalle und finde den grünen Schalter.';
    const tile = (col, row) => ({
      x: col * this.grid.tileSize, y: row * this.grid.tileSize, size: this.grid.tileSize,
    });
    this.walls = [[5, 3], [5, 4], [5, 6], [5, 7], [9, 3], [10, 3], [11, 3]]
      .map(([col, row]) => tile(col, row));
    this.gate = { ...tile(5, 5), open: false };
    this.switch = { x: 140, y: 260, size: 24, active: false };
    this.pickups = [[3, 4], [7, 6], [11, 7]].map(([col, row]) => ({
      x: col * 40 + 12, y: row * 40 + 12, size: 16, collected: false,
    }));
    const player = new Entity(84, 204, 32, '#c8102e')
      .add(new PlayerControl(this)).add(new SpriteAnimation('#c8102e'));
    this.player = player;

    this.enemyPath = [
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
      [4, 2],
      [5, 2],
      [6, 2],
      [7, 2],
      [8, 2],
      [9, 2],
      [10, 2],
      [11, 2],
      [12, 2],
      [13, 2],
      [13, 3],
      [13, 4],
      [13, 5],
      [12, 5],
      [11, 5],
      [10, 5],
      [9, 5],
      [8, 5],
      [7, 5],
      [6, 5],
      [5, 5],
      [4, 5],
      [3, 5],
      [2, 5],
      [2, 6],
      [2, 7],
      [2, 8],
      [3, 8],
      [4, 8],
      [5, 8],
      [6, 8],
      [7, 8],
      [8, 8],
      [9, 8],
      [10, 8],
      [11, 8],
      [12, 8],
      [13, 8],
      [14, 8],
      [15, 8],
    ];
    const [startCol, startRow] = this.enemyPath[0];
    const start = this.grid.toPixelCenter(startCol, startRow);
    const enemySize = this.grid.tileSize * 0.6;
    const enemy = new Entity(
      start.x - enemySize / 2,
      start.y - enemySize / 2,
      enemySize,
      '#5b6472',
    );
    this.enemy = enemy;
    this.enemyHealth = 3;
    this.enemyBrain = new EnemyBrain(this, new PathFollow(this.grid, this.enemyPath, 80));
    enemy.add(this.enemyBrain);

    enemy.add(new SpriteAnimation(enemy.color));
    this.entities.push(player, enemy);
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
    if (!['w', 'a', 's', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'r'].includes(key)) return;
    event.preventDefault();
    if (key === 'r') {
      if (!event.repeat) this._createScene();
      return;
    }
    this.keys.add(key);
  }

  _onClick(event) {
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
      return;
    }
    const cell = { x: col * this.grid.tileSize, y: row * this.grid.tileSize, size: this.grid.tileSize };
    // Weg und Interaktionen bleiben erreichbar; nie in einer Figur bauen.
    if (this.enemyPath.some(([c, r]) => c === col && r === row) ||
      [...this.solids(), this.player, this.enemy, this.switch,
        ...this.pickups.filter(item => !item.collected)].some(body => touches(cell, body))) {
      this.message = 'Hier nicht bauen: Weg, Hindernis oder belegtes Feld.';
      return;
    }
    const center = this.grid.toPixelCenter(col, row);
    const towerSize = this.grid.tileSize * 0.8;
    const tower = new Entity(center.x - towerSize / 2, center.y - towerSize / 2, towerSize, '#ff7a18').add(new TowerSprite());
    tower.shotCooldown = 0;
    this.towers.set(key, tower);
    this.entities.push(tower);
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
    const target = centerOf(this.enemy);
    for (const tower of this.towers.values()) {
      tower.shotCooldown = Math.max(0, tower.shotCooldown - dt);
      const origin = centerOf(tower);
      const distance = Math.hypot(target.x - origin.x, target.y - origin.y);
      if (distance > this.grid.tileSize * 4 || tower.shotCooldown > 0) continue;
      // Turmschuesse verfolgen den Gegner ohne Zeitlimit und ignorieren Mauern.
      this.projectiles.push({ x: origin.x - 3, y: origin.y - 3,
        size: 6, owner: 'tower', life: Infinity });
      tower.shotCooldown = 1;
    }
  }

  updateTowerShot(shot, dt) {
    const target = centerOf(this.enemy);
    const origin = centerOf(shot);
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const distance = Math.hypot(dx, dy);
    const step = 320 * dt; // Schneller als der Gegner (80 Pixel/Sekunde).
    if (distance <= step) {
      // Am Ziel treffen, statt daran vorbeizufliegen oder durch null zu teilen.
      shot.life = 0;
      this.particles.burst(target.x, target.y, '#ff9b28');
      this.damageEnemy();
    } else {
      shot.x += dx / distance * step;
      shot.y += dy / distance * step;
    }
  }

  damageEnemy() {
    this.enemyHealth--;
    if (this.enemyHealth === 0) {
      this.score += 10;
      this.message = 'Gegner besiegt! +10 Punkte. Ein neuer Gegner kommt.';
      this.resetEnemy();
    }
  }

  resetEnemy() {
    // Der naechste Gegner darf keine noch fliegenden Zielgeschosse erben.
    for (const shot of this.projectiles) {
      if (shot.owner === 'tower') shot.life = 0;
    }
    const start = this.grid.toPixelCenter(...this.enemyPath[0]);
    this.enemy.x = start.x - this.enemy.size / 2;
    this.enemy.y = start.y - this.enemy.size / 2;
    this.enemy.savePreviousState();
    this.enemyHealth = 3;
    this.enemyBrain.pathFollow.waypointIndex = 1;
    this.enemyBrain.state = 'march';
    this.enemyBrain.cooldown = 0.8;
  }

  updateProjectiles(dt) {
    for (const shot of this.projectiles) {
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
        const wall = this.solids().some(body => touches(shot, body));
        const target = shot.owner === 'player' ? this.enemy : this.player;
        const hit = !wall && touches(shot, target);
        if (wall || hit) {
          shot.life = 0;
          this.particles.burst(shot.x, shot.y, wall ? '#8795a1' : '#ff9b28');
          if (hit && shot.owner === 'player') {
            this.damageEnemy();
          } else if (hit && this.invulnerable <= 0) {
            this.health--;
            this.invulnerable = 1;
            this.message = this.health > 0 ? 'Getroffen! Nutze die Mauern als Deckung.' : 'Besiegt – R startet neu.';
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter(shot => shot.life > 0);
  }

  update(dt) {
    this.particles.update(dt);
    if (this.health <= 0) return;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    for (const entity of this.entities) {
      entity.savePreviousState();
      entity.simulate(dt);
    }
    for (const item of this.pickups) {
      if (item.collected || !touches(this.player, item)) continue;
      item.collected = true;
      this.score += 5;
      const center = centerOf(item);
      this.particles.burst(center.x, center.y, '#16a085');
      this.message = 'Kristall aufgenommen! +5 Punkte.';
    }
    if (!this.switch.active && touches(this.player, this.switch)) {
      this.switch.active = true;
      this.gate.open = true;
      this.message = 'Schalter aktiviert: Das Tor ist offen.';
      this.particles.burst(this.switch.x + 12, this.switch.y + 12, '#16a085');
    }
    this.updateTowers(dt);
    this.updateProjectiles(dt);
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
    for (const entity of this.entities) entity.render(this.ctx, alpha, renderDt);
    for (const shot of this.projectiles) {
      this.ctx.fillStyle = shot.owner === 'tower' ? '#ff7a18' :
        shot.owner === 'player' ? '#245ac4' : '#db402d';
      this.ctx.fillRect(shot.x, shot.y, shot.size, shot.size);
    }
    this.particles.render(this.ctx); // Effekte ueber Welt/Figuren, unter dem HUD.
    this.ctx.fillStyle = this.enemyBrain.state === 'attack' ? '#c8102e' : '#263238';
    this.ctx.font = '11px monospace';
    this.ctx.fillText(`${this.enemyBrain.state} ${this.enemyHealth}/3`, this.enemy.x, this.enemy.y - 6);
    const aim = centerOf(this.player);
    this.ctx.strokeStyle = '#c8102e';
    this.ctx.beginPath();
    this.ctx.moveTo(aim.x, aim.y);
    this.ctx.lineTo(aim.x + this.facing.x * 23, aim.y + this.facing.y * 23);
    this.ctx.stroke();
    this._renderDebugOverlay();
    const status = `Leben: ${this.health}/5 · Punkte: ${this.score} · Tor: ${this.gate.open ? 'offen' : 'zu'} · ${this.message}`;
    const statusElement = document.getElementById('status');
    if (statusElement.textContent !== status) statusElement.textContent = status;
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
  const cols = 16;
  const rows = 10;
  const tileSize = 40;
  const gridSizeElement = document.getElementById('gridSize');
  const tileSizeElement = document.getElementById('tileSize');
  if (gridSizeElement) gridSizeElement.textContent = `${cols}×${rows}`;
  if (tileSizeElement) tileSizeElement.textContent = `${tileSize}`;
  const game = new Game({ canvas, cols, rows, tileSize });
  game.init();
  window.__game = game;
});
