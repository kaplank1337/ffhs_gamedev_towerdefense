const LEVEL_COLS = 16;
const LEVEL_ROWS = 10;
const LEVEL_TILE_SIZE = 40;
const DEFAULT_LEVEL_SEED = 42;
const TOWER_RANGE_TILES = 4;
const MAX_LEVEL_ATTEMPTS = 20;

// Wie im PVA-4-Starter: Jeder Seed startet eine eigene Zufallsfolge.
function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function tileKey([col, row]) {
  return `${col},${row}`;
}

//prüt ob es immernoch auf der Karte ist
function inLevel([col, row]) {
  return Number.isInteger(col) && Number.isInteger(row) &&
    col >= 0 && col < LEVEL_COLS && row >= 0 && row < LEVEL_ROWS;
}


// Erzeugt einen Pfad, der die angegebenen Ecken verbindet. Die Ecken müssen in der Reihenfolge angegeben werden, in der sie verbunden werden sollen.
//
/* Spalte 0  1  2  3  4  5  6  7  8  9
Zeile 0   ·  ·  ·  ·  ·  ·  ·  ·  ·  ·
Zeile 1   S  →  →  →  →  →  A  ·  ·  ·
Zeile 2   ·  ·  ·  ·  ·  ·  ↓  ·  ·  ·
Zeile 3   ·  ·  ·  ·  ·  ·  B  ·  ·  ·
Zeile 4   ·  ·  C  ←  ←  ←  ←  ·  ·  ·
Zeile 5   ·  ·  ↓  ·  ·  ·  ·  ·  ·  ·
Zeile 6   ·  ·  D  →  →  →  →  →  →  Z*/
function pathFromCorners(corners) {
  let [col, row] = corners[0];
  const path = [[col, row]];
  for (const [nextCol, nextRow] of corners.slice(1)) {
    while (col !== nextCol || row !== nextRow) {
      if (col !== nextCol) col += Math.sign(nextCol - col);
      else row += Math.sign(nextRow - row);
      path.push([col, row]);
    }
  }
  return path;
}

//Erstellt Kandidatenlevel mit Pfad, Spielerstart, Tor, Schalter, Wänden und Aufsammelobjekten. Die Positionen werden zufällig gewählt, aber es wird nicht überprüft, ob das Level spielbar ist.
function createLevelCandidate(random) {
  const roll = (min, max) => min + Math.floor(random() * (max - min + 1));
  const top = roll(2, 3);
  const middle = roll(5, 6);
  const bottom = 8;
  const left = roll(2, 4);
  const right = roll(11, 13);
  const path = pathFromCorners([
    [0, top], [right, top], [right, middle], [left, middle],
    [left, bottom], [LEVEL_COLS - 1, bottom],
  ]);

  const playerStart = [1, 7];
  const gateCol = roll(left + 2, right - 2);
  const gate = [gateCol, middle];
  const switchTile = [gateCol - 1, middle + 1];
  const walls = [[gateCol, middle - 1], [gateCol, middle + 1]];
  const reserved = new Set([...path, playerStart, switchTile, ...walls].map(tileKey));
  const freeTiles = [];
  // Oberhalb von Zeile 2 liegt das Debug-Overlay. Dort keine Kristalle platzieren.
  for (let row = 2; row < LEVEL_ROWS; row++) {
    for (let col = 0; col < LEVEL_COLS; col++) {
      const tile = [col, row];
      if (!reserved.has(tileKey(tile))) freeTiles.push(tile);
    }
  }
  const takeTile = () => freeTiles.splice(roll(0, freeTiles.length - 1), 1)[0];
  const pickups = Array.from({ length: 3 }, takeTile);
  for (let i = 0; i < 6; i++) walls.push(takeTile());
  return { path, playerStart, gate, switchTile, walls, pickups };
}

// Gibt die Menge der erreichbaren Kacheln zurück, ausgehend von der Startkachel und unter Berücksichtigung der blockierten Kacheln.
function floodFill(start, blocked) {
  const visited = new Set();
  if (!inLevel(start) || blocked.has(tileKey(start))) return visited;
  const queue = [start];
  visited.add(tileKey(start));
  for (let i = 0; i < queue.length; i++) {
    const [col, row] = queue[i];
    const neighbors = [[col - 1, row], [col + 1, row], [col, row - 1], [col, row + 1]];
    for (const tile of neighbors) {
      const key = tileKey(tile);
      if (!inLevel(tile) || blocked.has(key) || visited.has(key)) continue;
      visited.add(key);
      queue.push(tile);
    }
  }
  return visited;
}

//Berechnet FLuglinienabstand zwischen zwei Kacheln. Die Kacheln müssen innerhalb des Levels liegen.
function tileDistance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}


function isPlayableLevel(level) {
  const { path, playerStart, gate, switchTile, walls, pickups } = level;
  if (path.length < 30 || path[0][0] !== 0 || path.at(-1)[0] !== LEVEL_COLS - 1) return false;
  const pathKeys = new Set(path.map(tileKey));
  if (pathKeys.size !== path.length || !path.every(inLevel)) return false;
  for (let i = 1; i < path.length; i++) {
    if (tileDistance(path[i - 1], path[i]) !== 1) return false;
  }

  const gateIndex = path.findIndex(tile => tileKey(tile) === tileKey(gate));
  if (gateIndex <= 0 || gateIndex === path.length - 1 || pickups.length !== 3) return false;
  const occupied = new Set(pathKeys);
  for (const tile of [playerStart, switchTile, ...walls, ...pickups]) {
    if (!inLevel(tile) || occupied.has(tileKey(tile))) return false;
    occupied.add(tileKey(tile));
  }

  // Vier Felder entsprechen 160 Pixeln und liegen ausserhalb der Angriffsdistanz beim Spielstart.
  if (tileDistance(playerStart, path[0]) < 4) return false;
  const wallKeys = new Set(walls.map(tileKey));
  const closedReach = floodFill(playerStart, new Set([...wallKeys, tileKey(gate)]));
  if (!closedReach.has(tileKey(switchTile))) return false;
  const openReach = floodFill(playerStart, wallKeys);
  if (!pickups.every(tile => openReach.has(tileKey(tile)))) return false;

  // Zwei erreichbare Bauplaetze sollen schon vor dem Oeffnen des Tors den Gegnerweg abdecken.
  const pathBeforeGate = path.slice(0, gateIndex);
  let buildable = 0;
  for (let row = 2; row < LEVEL_ROWS; row++) {
    for (let col = 0; col < LEVEL_COLS; col++) {
      const tile = [col, row];
      const key = tileKey(tile);
      if (occupied.has(key) || !closedReach.has(key)) continue;
      if (pathBeforeGate.some(point => tileDistance(tile, point) <= TOWER_RANGE_TILES)) {
        buildable++;
        if (buildable === 2) return true;
      }
    }
  }
  return false;
}


function generateLevel(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xFFFFFFFF) {
    throw new RangeError('Der Seed muss eine ganze Zahl von 0 bis 4294967295 sein.');
  }
  const random = mulberry32(seed);
  for (let attempts = 1; attempts <= MAX_LEVEL_ATTEMPTS; attempts++) {
    const level = createLevelCandidate(random);
    if (isPlayableLevel(level)) return { ...level, seed, attempts, usedFallback: false };
  }

  // Die bekannte M3-Karte dient nach dem Versuchslimit als Ersatz.
  const fallback = {
    path: pathFromCorners([[0, 2], [13, 2], [13, 5], [2, 5], [2, 8], [15, 8]]),
    playerStart: [1, 7],
    gate: [5, 5],
    switchTile: [3, 6],
    walls: [[5, 3], [5, 4], [5, 6], [5, 7], [9, 3], [10, 3], [11, 3]],
    pickups: [[3, 4], [7, 6], [11, 7]],
  };
  if (!isPlayableLevel(fallback)) throw new Error('Die Ersatzkarte ist ungueltig.');
  return { ...fallback, seed, attempts: MAX_LEVEL_ATTEMPTS, usedFallback: true };
}
