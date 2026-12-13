// Enemy AI: for each fog beast, score every reachable tile plus every
// attack it could make from there, then take the best plan. Scoring
// rewards kills, expected damage, cover and high ground, and punishes
// standing where many keepers can hit back. Pure over the battle state.

import { attackTilesFrom, canAttackFrom, livingUnits, manhattan, reachableTiles, terrainAt } from './board.js';
import { hitChance, strikeDamage } from './combat.js';

// Expected value of attacking target from tile (x, y). The beast is
// temporarily placed on the tile so terrain and flanking maths apply.
function attackScore(state, beast, x, y, target) {
  const homeX = beast.x;
  const homeY = beast.y;
  beast.x = x;
  beast.y = y;
  const hit = hitChance(state, beast, target) / 100;
  const damage = strikeDamage(state, beast, target);
  beast.x = homeX;
  beast.y = homeY;
  let score = hit * Math.min(damage, target.hp) * 2;
  if (damage >= target.hp) score += 40 + target.maxHp * 0.2; // secure the kill
  if (target.kind === 'keeper') score += 6; // silence the healer first
  if (target.kind === 'stormcaller') score += 4;
  score += (1 - target.hp / target.maxHp) * 8; // finish the wounded
  // A counterattack hurts: discount plans that invite one.
  if (canAttackFrom(target, target.x, target.y, { x, y })) {
    score -= strikeDamage(state, target, beast) * 0.35;
  }
  return score;
}

// How safe a tile feels: cover and high ground help, standing in many
// keeper threat ranges hurts, tide pools mend.
function tileScore(state, beast, x, y, keepers) {
  const terrain = terrainAt(state.map, x, y);
  let score = terrain.cover * 0.12 + terrain.defense * 1.5;
  if (terrain.high) score += 2;
  if (terrain.heal && beast.hp < beast.maxHp) score += terrain.heal * 0.8;
  for (const keeper of keepers) {
    const reach = keeper.move + keeper.range[1];
    if (manhattan(x, y, keeper.x, keeper.y) <= reach) score -= 1.6;
  }
  return score;
}

// Decide one beast's whole activation.
// Returns { moveTo: [x, y], targetId: id|null, healTargetId: id|null }.
export function planEnemyAction(state, beast) {
  const keepers = livingUnits(state, 'hero');
  if (!keepers.length) return { moveTo: [beast.x, beast.y], targetId: null, healTargetId: null };

  // The Fog Herald mends its most wounded beast instead of attacking
  // when an ally is badly hurt and no kill is on offer.
  if (beast.kind === 'herald') {
    const wounded = livingUnits(state, 'enemy')
      .filter((u) => u.id !== beast.id && u.hp < u.maxHp * 0.45)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    const killOnOffer = keepers.some(
      (k) => canAttackFrom(beast, beast.x, beast.y, k) && strikeDamage(state, beast, k) >= k.hp,
    );
    if (wounded && !killOnOffer) {
      return { moveTo: [beast.x, beast.y], targetId: null, healTargetId: wounded.id };
    }
  }

  const reachable = reachableTiles(state, beast);
  let best = null;
  for (const key of reachable.keys()) {
    const [x, y] = key.split(',').map(Number);
    const safety = tileScore(state, beast, x, y, keepers);
    // Approach pressure: prefer ending nearer the closest keeper so the
    // pack never stalls out of range, but ranged beasts keep distance.
    const nearest = Math.min(...keepers.map((k) => manhattan(x, y, k.x, k.y)));
    const ideal = beast.range[1] > 1 ? beast.range[1] : 1;
    const approach = -Math.abs(nearest - ideal) * 1.1;
    for (const target of keepers) {
      if (!canAttackFrom(beast, x, y, target)) continue;
      const score = attackScore(state, beast, x, y, target) + safety + approach;
      if (!best || score > best.score) best = { score, moveTo: [x, y], targetId: target.id };
    }
    const idleScore = safety + approach;
    if (!best || idleScore > best.score) best = { score: idleScore, moveTo: [x, y], targetId: null };
  }
  if (!best) return { moveTo: [beast.x, beast.y], targetId: null, healTargetId: null };
  return { moveTo: best.moveTo, targetId: best.targetId, healTargetId: null };
}

// Tiles where any living beast could strike next phase (danger overlay).
export function enemyDangerTiles(state) {
  const out = new Set();
  for (const beast of livingUnits(state, 'enemy')) {
    for (const key of reachableTiles(state, beast).keys()) {
      const [x, y] = key.split(',').map(Number);
      for (const tile of attackTilesFrom(beast, x, y)) out.add(tile);
    }
  }
  return out;
}
