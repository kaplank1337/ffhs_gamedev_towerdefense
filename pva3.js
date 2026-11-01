// Begleitdatei zum Unterricht PVA 3, nicht Teil des laufenden Spiels.
// Diese Bausteine sind zur Erklaerung separat gesammelt.
// Die verwendete Implementierung steht in game.js; index.html laedt nur game.js.
// Nicht zusaetzlich einbinden, da sonst Namen doppelt deklariert werden.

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
