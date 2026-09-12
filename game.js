const STEP = 1 / 60;
const MAX_FRAME_TIME = 0.25;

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

  update(entity, dt) {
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

    if (distance <= step) {
      // Genau am Wegpunkt stoppen, statt daran vorbeizulaufen.
      entity.x = targetX;
      entity.y = targetY;
      this.waypointIndex += 1;
    } else {
      entity.x += (dx / distance) * step;
      entity.y += (dy / distance) * step;
    }
  }
}

class PlayerControl {
  constructor(grid, moves) {
    this.grid = grid;
    this.moves = moves;
  }

  update(entity) {
    // Jeden gesammelten Tastendruck genau einmal verarbeiten.
    for (const move of this.moves) {
      const col = entity.col + move.col;
      const row = entity.row + move.row;
      if (this.grid.inBounds(col, row)) {
        entity.col = col;
        entity.row = row;
      }
    }
    this.moves.length = 0;

    // Die Pixelposition folgt ausschliesslich dem logischen Rasterfeld.
    const center = this.grid.toPixelCenter(entity.col, entity.row);
    entity.x = center.x - entity.size / 2;
    entity.y = center.y - entity.size / 2;
    // Die Simulationsposition springt sofort; EasedPosition glaettet nur die Darstellung.
    entity.prevX = entity.x;
    entity.prevY = entity.y;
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

// Reiner Darstellungszustand: schreibt niemals in die Entity zurueck.
class EasedPosition {
  constructor(x, y, rate = 16) {
    this.drawX = x;
    this.drawY = y;
    this.rate = rate;
  }

  updatePresentation(entity, dt) {
    const weight = 1 - Math.exp(-this.rate * dt);
    this.drawX += (entity.x - this.drawX) * weight;
    this.drawY += (entity.y - this.drawY) * weight;
    // Die exponentielle Annaeherung endet sonst mathematisch nie ganz.
    if (Math.hypot(entity.x - this.drawX, entity.y - this.drawY) < 0.05) {
      this.drawX = entity.x;
      this.drawY = entity.y;
    }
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
    // Nur Darstellungszustand aktualisieren, nachdem die Bewegung feststeht.
    const presentation = this.components.find(component => component.updatePresentation);
    if (!presentation) {
      for (const component of this.components) {
        if (component.updateAnimation) component.updateAnimation(this, dt, oldX, oldY);
      }
    }
  }

  render(ctx, alpha, renderDt = 0) {
    let drawX = this.prevX + (this.x - this.prevX) * alpha;
    let drawY = this.prevY + (this.y - this.prevY) * alpha;
    const renderer = this.components.find(component => component.render);
    const presentation = this.components.find(component => component.updatePresentation);
    if (presentation) {
      const oldDrawX = presentation.drawX;
      const oldDrawY = presentation.drawY;
      presentation.updatePresentation(this, renderDt);
      drawX = presentation.drawX;
      drawY = presentation.drawY;
      // Der Player animiert waehrend des sichtbaren Gleitens.
      if (renderer && renderer.animateMotion) {
        renderer.animateMotion(drawX - oldDrawX, drawY - oldDrawY, renderDt);
      }
    }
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
    this.playerMoves = [];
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
    const playerControl = new PlayerControl(this.grid, this.playerMoves);
    const player = new Entity(0, 0, this.grid.tileSize * 0.8, '#c8102e').add(playerControl);
    player.col = Math.min(2, this.grid.cols - 1);
    player.row = Math.floor(this.grid.rows / 2);
    playerControl.update(player);
    player.add(new EasedPosition(player.x, player.y));
    player.add(new SpriteAnimation(player.color));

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
    ).add(new PathFollow(this.grid, this.enemyPath, this.grid.tileSize * 2));

    enemy.add(new SpriteAnimation(enemy.color));
    this.entities.push(player, enemy);
  }

  _registerInput() {
    window.addEventListener('keydown', this._onKeyDown);
    this.canvas.addEventListener('click', this._onClick);
  }

  _onKeyDown(event) {
    let move;
    switch (event.key) {
      case 'ArrowLeft':
      case 'a':
      case 'A':
        move = { col: -1, row: 0 };
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        move = { col: 1, row: 0 };
        break;
      case 'ArrowUp':
      case 'w':
      case 'W':
        move = { col: 0, row: -1 };
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        move = { col: 0, row: 1 };
        break;
      default:
        return;
    }
    event.preventDefault();
    // Auto-Repeat ignorieren; schnelle einzelne Tastendruecke bleiben erhalten.
    if (event.repeat) return;
    this.playerMoves.push(move);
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
    const center = this.grid.toPixelCenter(col, row);
    const towerSize = this.grid.tileSize * 0.8;
    const tower = new Entity(center.x - towerSize / 2, center.y - towerSize / 2, towerSize, '#ff7a18').add(new TowerSprite());
    this.towers.set(key, tower);
    this.entities.push(tower);
  }

  update(dt) {
    for (const entity of this.entities) {
      entity.savePreviousState();
      entity.simulate(dt);
    }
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
    for (const entity of this.entities) entity.render(this.ctx, alpha, renderDt);
    this._renderDebugOverlay();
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
