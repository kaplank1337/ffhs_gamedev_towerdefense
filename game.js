const STEP = 1 / 60;
const MAX_FRAME_TIME = 0.25;

const input = {
  left: false,
  right: false,
  up: false,
  down: false,
};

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

class Movement {
  constructor(vx, vy, worldWidth, worldHeight) {
    this.vx = vx;
    this.vy = vy;
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
  }

  update(entity, dt) {
    entity.x += this.vx * dt;
    entity.y += this.vy * dt;

    if (entity.x < 0) {
      entity.x = 0;
      this.vx = Math.abs(this.vx);
    }

    if (entity.x + entity.size > this.worldWidth) {
      entity.x = this.worldWidth - entity.size;
      this.vx = -Math.abs(this.vx);
    }

    if (entity.y < 0) {
      entity.y = 0;
      this.vy = Math.abs(this.vy);
    }

    if (entity.y + entity.size > this.worldHeight) {
      entity.y = this.worldHeight - entity.size;
      this.vy = -Math.abs(this.vy);
    }
  }
}

class PlayerControl {
  constructor(speed, worldWidth, worldHeight) {
    this.speed = speed;
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
  }

  update(entity, dt) {
    let dirX = 0;
    let dirY = 0;

    if (input.left) dirX -= 1;
    if (input.right) dirX += 1;
    if (input.up) dirY -= 1;
    if (input.down) dirY += 1;

    const length = Math.hypot(dirX, dirY);
    if (length > 0) {
      dirX /= length;
      dirY /= length;
    }

    entity.x += dirX * this.speed * dt;
    entity.y += dirY * this.speed * dt;

    entity.x = Math.max(0, Math.min(entity.x, this.worldWidth - entity.size));
    entity.y = Math.max(0, Math.min(entity.y, this.worldHeight - entity.size));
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
    for (const component of this.components) {
      if (component.update) component.update(this, dt);
    }
  }

  render(ctx, alpha) {
    const drawX = this.prevX + (this.x - this.prevX) * alpha;
    const drawY = this.prevY + (this.y - this.prevY) * alpha;
    ctx.fillStyle = this.color;
    ctx.fillRect(drawX, drawY, this.size, this.size);
  }
}

class Game {
  constructor({ canvas, cols = 16, rows = 10, tileSize = 40 } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grid = new Grid(cols, rows, tileSize);
    this.entities = [];
    this.towers = new Map();
    this.lastTime = 0;
    this.accumulator = 0;
    this.running = false;
    this.debug = { dt: 0, alpha: 0, fps: 0, frames: 0, fpsLast: 0 };
    this._loop = this._loop.bind(this);
    this._onClick = this._onClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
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
    const worldWidth = this.grid.width;
    const worldHeight = this.grid.height;

    const player = new Entity(80, worldHeight / 2 - 16, 32, '#c8102e').add(
      new PlayerControl(220, worldWidth, worldHeight),
    );

    const movingObjectA = new Entity(320, 70, 24, '#5b6472').add(
      new Movement(140, 90, worldWidth, worldHeight),
    );

    const movingObjectB = new Entity(500, 250, 24, '#5b6472').add(
      new Movement(-90, 120, worldWidth, worldHeight),
    );

    this.entities.push(player, movingObjectA, movingObjectB);
  }

  _registerInput() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this.canvas.addEventListener('click', this._onClick);
  }

  _onKeyDown(event) {
    this._setKeyState(event, true);
  }

  _onKeyUp(event) {
    this._setKeyState(event, false);
  }

  _setKeyState(event, pressed) {
    switch (event.key) {
      case 'ArrowLeft':
      case 'a':
      case 'A':
        input.left = pressed;
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        input.right = pressed;
        break;
      case 'ArrowUp':
      case 'w':
      case 'W':
        input.up = pressed;
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        input.down = pressed;
        break;
      default:
        return;
    }
    event.preventDefault();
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
    const towerSize = this.grid.tileSize * 0.56;
    const tower = new Entity(center.x - towerSize / 2, center.y - towerSize / 2, towerSize, '#ff7a18');
    this.towers.set(key, tower);
    this.entities.push(tower);
  }

  update(dt) {
    for (const entity of this.entities) {
      entity.savePreviousState();
      entity.simulate(dt);
    }
  }

  render(alpha) {
    this.ctx.fillStyle = '#eef2f3';
    this.ctx.fillRect(0, 0, this.grid.width, this.grid.height);
    this.grid.draw(this.ctx);
    for (const entity of this.entities) entity.render(this.ctx, alpha);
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
    this.render(alpha);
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
