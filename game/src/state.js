// Battle state and turn flow: creating battles (campaign, skirmish,
// endless), hero actions, abilities, the enemy phase, reinforcements and
// win/lose checks. The UI animates the events these functions return.

import { COLS, COMBAT, ENEMY_KINDS, HERO_CLASSES, MISSIONS, ROWS, SKIRMISH_MAP } from './config.js';
import { canAttackFrom, livingUnits, manhattan, neighbours, reachableTiles, terrainAt, unitAt } from './board.js';
import { healUnit, resolveStrike } from './combat.js';
import { planEnemyAction } from './ai.js';
import { makeRng, pick, randInt, shuffle } from './rng.js';

let nextUnitId = 1;

export function makeUnit(side, kind, x, y, level = 1) {
  const base = side === 'hero' ? HERO_CLASSES[kind] : ENEMY_KINDS[kind];
  const bonusHp = side === 'hero' ? (level - 1) * 3 : 0;
  const bonusAtk = side === 'hero' ? Math.floor((level - 1) / 1) : 0;
  return {
    id: nextUnitId++,
    side, kind, x, y, level,
    name: base.name, glyph: base.glyph,
    maxHp: base.hp + bonusHp, hp: base.hp + bonusHp,
    atk: base.atk + bonusAtk, def: base.def,
    move: base.move, range: [...base.range],
    ability: base.ability || null, cooldownMax: base.cooldown || 0, cooldown: 0,
    boss: Boolean(base.boss),
    moved: false, acted: false, guard: false,
  };
}

function baseState(mode, title, brief, objective, map, seed) {
  return {
    mode, title, brief, objective,
    map: [...map], seed,
    rng: makeRng(seed),
    units: [], turn: 1, phase: 'player',
    result: null, wave: 1,
    reinforcements: [],
    log: [],
    stats: { dealt: 0, taken: 0, kills: 0, heals: 0 },
  };
}

export function createCampaignBattle(missionIndex, seed, levels = {}) {
  const mission = MISSIONS[missionIndex];
  const state = baseState('campaign', mission.title, mission.brief, mission.objective, mission.map, seed);
  state.missionIndex = missionIndex;
  for (const [kind, x, y] of mission.heroes) {
    state.units.push(makeUnit('hero', kind, x, y, levels[kind] || 1));
  }
  for (const [kind, x, y] of mission.enemies) state.units.push(makeUnit('enemy', kind, x, y));
  state.reinforcements = (mission.reinforcements || []).map((r) => ({ turn: r.turn, units: r.units, done: false }));
  pushLog(state, mission.brief);
  return state;
}

const SKIRMISH_ENEMIES = ['hound', 'hound', 'husk', 'archer', 'wraith', 'archer', 'husk'];

export function createSkirmishBattle(seed) {
  const state = baseState('skirmish', 'Skirmish: Seeded Shore',
    'A seeded shore battle. Rout the fog pack: defeat all 7 enemies.', 'rout', SKIRMISH_MAP, seed);
  const rng = makeRng(seed ^ 0x9e3779b9);
  const heroKinds = ['warden', 'harpooner', 'keeper', 'stormcaller', 'scout'];
  heroKinds.forEach((kind, i) => state.units.push(makeUnit('hero', kind, i % 2, 2 + i)));
  const spots = [];
  for (let y = 0; y < ROWS; y++) for (let x = 8; x < COLS; x++) {
    if (terrainAt(state.map, x, y).passable) spots.push([x, y]);
  }
  shuffle(rng, spots);
  SKIRMISH_ENEMIES.forEach((kind, i) => {
    const [x, y] = spots[i];
    state.units.push(makeUnit('enemy', kind, x, y));
  });
  pushLog(state, state.brief);
  return state;
}

export function createEndlessBattle(seed) {
  const state = baseState('endless', 'Endless Waves: Wave 1',
    'Hold the beacon shore. Survive as many waves as you can.', 'endless', SKIRMISH_MAP, seed);
  const heroKinds = ['warden', 'harpooner', 'keeper', 'stormcaller', 'scout'];
  heroKinds.forEach((kind, i) => state.units.push(makeUnit('hero', kind, i % 2, 2 + i)));
  spawnWave(state, 1);
  pushLog(state, state.brief);
  return state;
}

// One endless wave: count and toughness grow, a brute leads every 3rd.
export function spawnWave(state, wave) {
  const rng = makeRng(state.seed + wave * 7919);
  const kinds = ['hound', 'archer', 'husk', 'wraith'];
  const count = Math.min(3 + wave, 9);
  const spots = [];
  for (let y = 0; y < ROWS; y++) for (let x = 9; x < COLS; x++) {
    if (terrainAt(state.map, x, y).passable && !unitAt(state.units, x, y)) spots.push([x, y]);
  }
  shuffle(rng, spots);
  for (let i = 0; i < count && i < spots.length; i++) {
    const kind = wave % 3 === 0 && i === 0 ? 'brute' : pick(rng, kinds);
    const beast = makeUnit('enemy', kind, spots[i][0], spots[i][1]);
    beast.maxHp += (wave - 1) * 2;
    beast.hp = beast.maxHp;
    beast.atk += Math.floor((wave - 1) / 2);
    state.units.push(beast);
  }
  state.title = 'Endless Waves: Wave ' + wave;
}

export function pushLog(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

export function getUnit(state, id) {
  return state.units.find((u) => u.id === id) || null;
}

// Move a hero to a reachable tile. Returns true when the move happened.
export function moveUnit(state, unit, x, y) {
  if (unit.moved || unit.hp <= 0) return false;
  const reach = reachableTiles(state, unit);
  if (!reach.has(x + ',' + y)) return false;
  unit.x = x;
  unit.y = y;
  unit.moved = true;
  return true;
}

function recordStrike(state, event) {
  const attacker = getUnit(state, event.attackerId);
  if (attacker && attacker.side === 'hero') {
    state.stats.dealt += event.damage;
    if (event.killed) state.stats.kills += 1;
  }
  if (attacker && attacker.side === 'enemy') state.stats.taken += event.damage;
}

// A normal attack plus the defender's counterattack when it survives and
// the attacker stands inside its range. Returns the strike events.
export function attackUnit(state, attacker, defender, options = {}) {
  const events = [];
  if (attacker.hp <= 0 || defender.hp <= 0) return events;
  if (!canAttackFrom(attacker, attacker.x, attacker.y, defender)) return events;
  const first = resolveStrike(state, attacker, defender, state.rng, options);
  recordStrike(state, first);
  events.push(first);
  // Coral Brute slam splash: neighbours of the target take half damage.
  if (attacker.kind === 'brute' && first.type === 'hit') {
    for (const [nx, ny] of neighbours(defender.x, defender.y)) {
      const splash = unitAt(state.units, nx, ny);
      if (splash && splash.side === defender.side && splash.id !== defender.id) {
        const amount = Math.max(1, Math.round(first.damage * COMBAT.bruteSplashShare));
        splash.hp = Math.max(0, splash.hp - amount);
        events.push({ type: 'splash', attackerId: attacker.id, defenderId: splash.id, damage: amount, killed: splash.hp <= 0 });
      }
    }
  }
  if (defender.hp > 0 && !options.noCounter && canAttackFrom(defender, defender.x, defender.y, attacker)) {
    const counter = resolveStrike(state, defender, attacker, state.rng, { share: COMBAT.counterDamageShare });
    counter.counter = true;
    recordStrike(state, counter);
    events.push(counter);
  }
  attacker.acted = true;
  checkBattleEnd(state);
  return events;
}

// The five hero abilities. target may be null for Bulwark Guard.
// Returns { ok, events, message } and spends the action on success.
export function useAbility(state, unit, target) {
  const fail = (message) => ({ ok: false, events: [], message });
  if (unit.side !== 'hero' || unit.hp <= 0 || unit.acted) return fail('That keeper cannot act.');
  if (unit.cooldown > 0) return fail(unit.ability + ' recharges in ' + unit.cooldown + ' turn(s).');
  const events = [];
  if (unit.kind === 'warden') {
    const healed = healUnit(unit, COMBAT.guardHeal);
    unit.guard = true;
    state.stats.heals += healed;
    events.push({ type: 'heal', defenderId: unit.id, damage: healed });
  } else if (unit.kind === 'keeper') {
    if (!target || target.side !== 'hero' || manhattan(unit.x, unit.y, target.x, target.y) > 3) {
      return fail('Mend needs an ally within 3 tiles.');
    }
    const healed = healUnit(target, COMBAT.healAmount);
    state.stats.heals += healed;
    events.push({ type: 'heal', defenderId: target.id, damage: healed });
  } else {
    if (!target || target.side !== 'enemy') return fail('Choose an enemy target.');
    if (unit.kind === 'harpooner') {
      const reach = manhattan(unit.x, unit.y, target.x, target.y);
      if (reach < 2 || reach > 4) return fail('Piercing Shot needs range 2-4.');
      events.push(...attackUnit(state, unit, target, { ignoreCover: true }));
    } else if (unit.kind === 'stormcaller') {
      if (!canAttackFrom(unit, unit.x, unit.y, target)) return fail('Chain Lightning needs range 1-2.');
      events.push(...attackUnit(state, unit, target, { noCounter: true }));
      for (const [nx, ny] of neighbours(target.x, target.y)) {
        const chained = unitAt(state.units, nx, ny);
        if (chained && chained.side === 'enemy') {
          const arc = resolveStrike(state, unit, chained, state.rng, { share: COMBAT.chainShare });
          arc.chain = true;
          recordStrike(state, arc);
          events.push(arc);
        }
      }
    } else if (unit.kind === 'scout') {
      if (!canAttackFrom(unit, unit.x, unit.y, target)) return fail('Twin Strike needs an adjacent foe.');
      events.push(...attackUnit(state, unit, target, { share: COMBAT.twinShare, noCounter: true }));
      if (target.hp > 0) {
        const second = resolveStrike(state, unit, target, state.rng, { share: COMBAT.twinShare });
        recordStrike(state, second);
        events.push(second);
      }
    }
  }
  unit.acted = true;
  unit.moved = true;
  unit.cooldown = unit.cooldownMax;
  checkBattleEnd(state);
  return { ok: true, events, message: unit.name + ' uses ' + unit.ability + '.' };
}

// Start-of-phase upkeep for one side: terrain healing, guard expiry,
// cooldown ticks and fresh move/action flags.
export function beginPhase(state, side) {
  const events = [];
  for (const unit of livingUnits(state, side)) {
    unit.moved = false;
    unit.acted = false;
    unit.guard = false;
    if (unit.cooldown > 0) unit.cooldown -= 1;
    const terrain = terrainAt(state.map, unit.x, unit.y);
    if (terrain.heal > 0 && unit.hp < unit.maxHp) {
      const healed = healUnit(unit, terrain.heal);
      if (healed > 0) events.push({ type: 'heal', defenderId: unit.id, damage: healed, terrain: terrain.name });
    }
  }
  return events;
}

// Run the whole enemy phase at once (the UI replays it with delays by
// calling stepEnemyPhase one beast at a time through the queue below).
export function runEnemyPhase(state) {
  const events = [];
  events.push(...beginPhase(state, 'enemy'));
  spawnReinforcements(state);
  for (const beast of livingUnits(state, 'enemy')) {
    if (state.result) break;
    events.push(...activateEnemy(state, beast));
  }
  if (!state.result) {
    state.turn += 1;
    state.phase = 'player';
    events.push(...beginPhase(state, 'hero'));
  }
  return events;
}

export function spawnReinforcements(state) {
  const arrived = [];
  for (const group of state.reinforcements) {
    if (group.done || state.turn < group.turn) continue;
    group.done = true;
    for (const [kind, x, y] of group.units) {
      let spot = [x, y];
      if (unitAt(state.units, x, y) || !terrainAt(state.map, x, y).passable) {
        spot = findFreeTile(state, x, y);
      }
      if (spot) {
        const beast = makeUnit('enemy', kind, spot[0], spot[1]);
        state.units.push(beast);
        arrived.push(beast);
      }
    }
  }
  if (arrived.length) pushLog(state, 'Reinforcements: ' + arrived.length + ' fog beasts arrive!');
  return arrived;
}

function findFreeTile(state, x, y) {
  for (let r = 1; r < COLS; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      if (terrainAt(state.map, nx, ny).passable && !unitAt(state.units, nx, ny)) return [nx, ny];
    }
  }
  return null;
}

// One beast's activation: follow the AI plan, then attack or mend.
export function activateEnemy(state, beast) {
  const events = [];
  if (beast.hp <= 0 || state.result) return events;
  const plan = planEnemyAction(state, beast);
  beast.x = plan.moveTo[0];
  beast.y = plan.moveTo[1];
  beast.moved = true;
  if (plan.healTargetId) {
    const ally = getUnit(state, plan.healTargetId);
    if (ally && ally.hp > 0) {
      const healed = healUnit(ally, COMBAT.heraldMend);
      events.push({ type: 'heal', defenderId: ally.id, damage: healed });
      pushLog(state, 'Fog Herald mends ' + ally.name + ' for ' + healed + ' HP.');
    }
  } else if (plan.targetId) {
    const target = getUnit(state, plan.targetId);
    if (target && target.hp > 0 && canAttackFrom(beast, beast.x, beast.y, target)) {
      events.push(...attackUnit(state, beast, target));
    }
  }
  beast.acted = true;
  checkBattleEnd(state);
  return events;
}

// Victory and defeat. Endless mode spawns the next wave instead of ending.
export function checkBattleEnd(state) {
  if (state.result) return state.result;
  const heroes = livingUnits(state, 'hero').length;
  const enemies = livingUnits(state, 'enemy').length;
  if (heroes === 0) {
    state.result = 'defeat';
    state.phase = 'over';
    pushLog(state, 'The last lantern goes out. Defeat.');
  } else if (state.objective === 'boss') {
    const boss = state.units.find((u) => u.boss);
    if (boss && boss.hp <= 0) {
      state.result = 'victory';
      state.phase = 'over';
      pushLog(state, 'The Fog Herald dissolves. Victory!');
    }
  } else if (enemies === 0) {
    if (state.objective === 'endless') {
      state.wave += 1;
      spawnWave(state, state.wave);
      pushLog(state, 'Wave cleared! Wave ' + state.wave + ' rolls in.');
      for (const hero of livingUnits(state, 'hero')) healUnit(hero, 5);
    } else {
      state.result = 'victory';
      state.phase = 'over';
      pushLog(state, 'The shore is clear. Victory!');
    }
  }
  return state.result;
}

// Score shown on the result screen.
export function battleScore(state) {
  const heroes = livingUnits(state, 'hero');
  const hpLeft = heroes.reduce((sum, u) => sum + u.hp, 0);
  let score = state.stats.kills * 100 + hpLeft * 5 - (state.turn - 1) * 25;
  if (state.result === 'victory') score += 500;
  if (state.objective === 'endless') score += (state.wave - 1) * 300;
  return Math.max(0, score);
}

export { randInt };
