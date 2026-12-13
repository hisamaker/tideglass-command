// Combat maths: hit chance, damage, previews and strike resolution.
// Preview and resolution share one formula so the forecast panel never
// lies about the numbers it shows.

import { COMBAT } from './config.js';
import { canAttackFrom, isFlanking, terrainAt } from './board.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Chance in percent that attacker hits defender right now.
// options.ignoreCover is used by the Harpooner's Piercing Shot.
export function hitChance(state, attacker, defender, options = {}) {
  let chance = COMBAT.baseHit;
  const attackerTerrain = terrainAt(state.map, attacker.x, attacker.y);
  const defenderTerrain = terrainAt(state.map, defender.x, defender.y);
  if (attackerTerrain.high && !defenderTerrain.high) chance += COMBAT.highGroundHit;
  if (!options.ignoreCover) chance -= defenderTerrain.cover;
  if (isFlanking(state, attacker, defender)) chance += COMBAT.flankHit;
  return clamp(chance, COMBAT.minHit, COMBAT.maxHit);
}

// Damage of one landed strike before the small random swing.
// options.share scales the blow (counterattacks, chain arcs, twin hits).
export function strikeDamage(state, attacker, defender, options = {}) {
  const attackerTerrain = terrainAt(state.map, attacker.x, attacker.y);
  const defenderTerrain = terrainAt(state.map, defender.x, defender.y);
  let raw = attacker.atk - defender.def - defenderTerrain.defense;
  if (defender.guard) raw -= COMBAT.guardDefense;
  if (attackerTerrain.high && !defenderTerrain.high) raw += COMBAT.highGroundDamage;
  raw = Math.max(1, raw);
  if (options.share) raw = Math.max(1, Math.round(raw * options.share));
  return raw;
}

// Full forecast for the UI panel: hit chance, damage band, whether the
// defender can counter and for how much, and the kill flag.
export function previewAttack(state, attacker, defender, options = {}) {
  const hit = hitChance(state, attacker, defender, options);
  const damage = strikeDamage(state, attacker, defender, options);
  const canCounter = defender.hp > 0 && canAttackFrom(defender, defender.x, defender.y, attacker);
  const counterDamage = canCounter
    ? strikeDamage(state, defender, attacker, { share: COMBAT.counterDamageShare })
    : 0;
  const counterHit = canCounter ? hitChance(state, defender, attacker) : 0;
  return {
    hit,
    damageMin: Math.max(1, damage - 1),
    damageMax: damage + 1,
    critChance: COMBAT.critChance,
    lethal: damage - 1 >= defender.hp,
    canCounter,
    counterHit,
    counterDamage,
  };
}

// Resolve one strike against the defender, mutating HP and returning an
// event record the UI turns into floating text, sound and log lines.
export function resolveStrike(state, attacker, defender, rng, options = {}) {
  const hit = hitChance(state, attacker, defender, options);
  const roll = Math.floor(rng() * 100);
  if (roll >= hit) {
    return { type: 'miss', attackerId: attacker.id, defenderId: defender.id, hit, roll, damage: 0, crit: false, killed: false };
  }
  const crit = rng() * 100 < COMBAT.critChance;
  let damage = strikeDamage(state, attacker, defender, options);
  damage += Math.floor(rng() * 3) - 1;
  if (crit) damage = Math.round(damage * COMBAT.critMultiplier);
  damage = Math.max(1, damage);
  defender.hp = Math.max(0, defender.hp - damage);
  return {
    type: 'hit', attackerId: attacker.id, defenderId: defender.id,
    hit, roll, damage, crit, killed: defender.hp <= 0,
  };
}

// Heal a unit up to its maximum; returns the amount actually restored.
export function healUnit(unit, amount) {
  if (unit.hp <= 0) return 0;
  const before = unit.hp;
  unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  return unit.hp - before;
}
