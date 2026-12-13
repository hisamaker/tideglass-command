// Board geometry: terrain lookup, movement reach (Dijkstra over terrain
// costs), attack-range tiles and adjacency. Pure functions over a battle
// state shaped like { map, units } so tests can drive them directly.

import { COLS, ROWS, TERRAIN } from './config.js';

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS;
}

export function terrainAt(map, x, y) {
  if (!inBounds(x, y)) return TERRAIN.W;
  return TERRAIN[map[y][x]] || TERRAIN['.'];
}

export function terrainLetter(map, x, y) {
  return inBounds(x, y) ? map[y][x] : 'W';
}

export function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function unitAt(units, x, y) {
  return units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function neighbours(x, y) {
  const out = [];
  for (const [dx, dy] of DIRS) {
    if (inBounds(x + dx, y + dy)) out.push([x + dx, y + dy]);
  }
  return out;
}

// Every tile a unit can end its move on, as a Map of "x,y" -> path cost.
// Enemy-occupied tiles block passage; ally tiles may be passed through but
// not stopped on. The unit's own tile is included with cost 0.
export function reachableTiles(state, unit) {
  const blocked = new Set();
  const occupied = new Set();
  for (const other of state.units) {
    if (other.hp <= 0 || other.id === unit.id) continue;
    occupied.add(other.x + ',' + other.y);
    if (other.side !== unit.side) blocked.add(other.x + ',' + other.y);
  }
  const best = new Map();
  const startKey = unit.x + ',' + unit.y;
  best.set(startKey, 0);
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [cost, x, y] = queue.shift();
    if (cost > best.get(x + ',' + y)) continue;
    for (const [nx, ny] of neighbours(x, y)) {
      const key = nx + ',' + ny;
      if (blocked.has(key)) continue;
      const step = terrainAt(state.map, nx, ny).moveCost;
      if (!Number.isFinite(step)) continue;
      const total = cost + step;
      if (total > unit.move) continue;
      if (total < (best.get(key) ?? Infinity)) {
        best.set(key, total);
        queue.push([total, nx, ny]);
      }
    }
  }
  for (const key of occupied) best.delete(key);
  if (!best.has(startKey)) best.set(startKey, 0);
  return best;
}

// Tiles inside a unit's weapon range from a given position, as "x,y" keys.
export function attackTilesFrom(unit, x, y) {
  const [min, max] = unit.range;
  const out = new Set();
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const d = manhattan(x, y, tx, ty);
      if (d >= min && d <= max) out.add(tx + ',' + ty);
    }
  }
  return out;
}

// Union of attack tiles over every tile the unit could move to: the red
// "danger / threat" overlay shown before moving.
export function threatTiles(state, unit) {
  const out = new Set();
  for (const key of reachableTiles(state, unit).keys()) {
    const [x, y] = key.split(',').map(Number);
    for (const tile of attackTilesFrom(unit, x, y)) out.add(tile);
  }
  return out;
}

export function canAttackFrom(unit, x, y, target) {
  const d = manhattan(x, y, target.x, target.y);
  return d >= unit.range[0] && d <= unit.range[1];
}

// Living units of one side, in roster order.
export function livingUnits(state, side) {
  return state.units.filter((u) => u.hp > 0 && u.side === side);
}

// True when an ally of the attacker stands on the opposite side of the
// defender: the classic flanking bonus, checked on both axes.
export function isFlanking(state, attacker, defender) {
  const dx = defender.x - attacker.x;
  const dy = defender.y - attacker.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
  const opposite = unitAt(state.units, defender.x + dx, defender.y + dy);
  return Boolean(opposite && opposite.side === attacker.side && opposite.id !== attacker.id);
}
