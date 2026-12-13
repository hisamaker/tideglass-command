// Tideglass Command test suite: unit tests for rng/board/combat/ai,
// integration tests for abilities, phases, reinforcements and endings,
// data validation for every mission, and full auto-play simulations
// (greedy keeper bot vs the enemy AI) for balance and termination.

import test from 'node:test';
import assert from 'node:assert/strict';

import { COLS, COMBAT, ENEMY_KINDS, HERO_CLASSES, MISSIONS, ROWS, SKIRMISH_MAP, TERRAIN } from '../game/src/config.js';
import { makeRng, pick, randInt, shuffle } from '../game/src/rng.js';
import {
  attackTilesFrom, canAttackFrom, isFlanking, livingUnits, manhattan,
  neighbours, reachableTiles, terrainAt, threatTiles, unitAt,
} from '../game/src/board.js';
import { healUnit, hitChance, previewAttack, resolveStrike, strikeDamage } from '../game/src/combat.js';
import { enemyDangerTiles, planEnemyAction } from '../game/src/ai.js';
import {
  attackUnit, battleScore, beginPhase, checkBattleEnd, createCampaignBattle,
  createEndlessBattle, createSkirmishBattle, getUnit, makeUnit, moveUnit,
  runEnemyPhase, spawnReinforcements, useAbility,
} from '../game/src/state.js';

const flatMap = () => Array.from({ length: ROWS }, () => '.'.repeat(COLS));

function arena(setup) {
  const state = createCampaignBattle(0, 42);
  state.map = flatMap();
  state.units = [];
  state.reinforcements = [];
  setup(state);
  return state;
}

function add(state, side, kind, x, y) {
  const unit = makeUnit(side, kind, x, y);
  state.units.push(unit);
  return unit;
}

// ---------- rng ----------
test('rng is deterministic for a seed and differs across seeds', () => {
  const a = makeRng(7);
  const b = makeRng(7);
  const c = makeRng(8);
  const seqA = Array.from({ length: 20 }, () => a());
  assert.deepEqual(seqA, Array.from({ length: 20 }, () => b()));
  assert.notDeepEqual(seqA, Array.from({ length: 20 }, () => c()));
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

test('randInt stays inside inclusive bounds, pick and shuffle are sane', () => {
  const rng = makeRng(99);
  for (let i = 0; i < 500; i++) {
    const v = randInt(rng, 2, 5);
    assert.ok(v >= 2 && v <= 5 && Number.isInteger(v));
  }
  assert.equal(pick(rng, []), undefined);
  const list = shuffle(makeRng(3), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...list].sort(), [1, 2, 3, 4, 5, 6]);
});

// ---------- config data ----------
test('every mission map is 12x9 with known terrain and passable spawns', () => {
  assert.equal(MISSIONS.length, 6);
  for (const mission of MISSIONS) {
    assert.equal(mission.map.length, ROWS, mission.title);
    for (const row of mission.map) {
      assert.equal(row.length, COLS, mission.title);
      for (const letter of row) assert.ok(TERRAIN[letter], 'terrain ' + letter);
    }
    const taken = new Set();
    for (const [kind, x, y] of [...mission.heroes, ...mission.enemies]) {
      assert.ok(HERO_CLASSES[kind] || ENEMY_KINDS[kind], kind);
      assert.ok(TERRAIN[mission.map[y][x]].passable, mission.title + ' spawn ' + kind);
      assert.ok(!taken.has(x + ',' + y), 'duplicate spawn');
      taken.add(x + ',' + y);
    }
    assert.ok(mission.heroes.length >= 4 && mission.enemies.length >= 4);
  }
  for (const row of SKIRMISH_MAP) assert.equal(row.length, COLS);
});

test('class and enemy tables are complete and ordered sanely', () => {
  assert.equal(Object.keys(HERO_CLASSES).length, 5);
  assert.equal(Object.keys(ENEMY_KINDS).length, 6);
  for (const base of [...Object.values(HERO_CLASSES), ...Object.values(ENEMY_KINDS)]) {
    assert.ok(base.hp > 0 && base.atk > 0 && base.move >= 3);
    assert.ok(base.range[0] >= 1 && base.range[1] >= base.range[0]);
    assert.ok(base.name && base.glyph && base.blurb);
  }
  for (const base of Object.values(HERO_CLASSES)) {
    assert.ok(base.ability && base.cooldown >= 2);
  }
  assert.ok(ENEMY_KINDS.herald.boss);
  assert.equal(MISSIONS[5].objective, 'boss');
});

// ---------- board ----------
test('manhattan, neighbours and unitAt respect the grid', () => {
  assert.equal(manhattan(0, 0, 3, 4), 7);
  assert.equal(neighbours(0, 0).length, 2);
  assert.equal(neighbours(5, 4).length, 4);
  const state = arena((s) => { add(s, 'hero', 'warden', 2, 2); });
  assert.equal(unitAt(state.units, 2, 2).kind, 'warden');
  assert.equal(unitAt(state.units, 3, 3), null);
});

test('reachableTiles honours move points and terrain costs', () => {
  const state = arena((s) => { add(s, 'hero', 'scout', 0, 0); });
  const scout = state.units[0];
  const reach = reachableTiles(state, scout);
  assert.equal(reach.get('0,0'), 0);
  assert.ok(reach.has('6,0'));
  assert.ok(!reach.has('7,0'));
  state.map[0] = '.RR.........';
  const reefReach = reachableTiles(state, scout);
  assert.equal(reefReach.get('1,0'), 2);
  assert.equal(reefReach.get('2,0'), 4);
});

test('water and stone block, enemies block, allies can be passed', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 0, 4);
    add(s, 'hero', 'keeper', 1, 4);
    add(s, 'enemy', 'hound', 0, 3);
  });
  state.map[4] = '..W.........';
  const reach = reachableTiles(state, state.units[0]);
  assert.ok(!reach.has('1,4'), 'cannot stop on ally');
  assert.ok(reach.has('2,4') === false, 'water tile itself unreachable');
  assert.ok(!reach.has('0,3'), 'cannot stop on enemy');
  assert.ok(reach.has('0,2'), 'can walk around the enemy');
});

test('attack tiles respect min and max range', () => {
  const harpooner = makeUnit('hero', 'harpooner', 5, 4);
  const tiles = attackTilesFrom(harpooner, 5, 4);
  assert.ok(!tiles.has('5,4'));
  assert.ok(!tiles.has('6,4'), 'too close for range 2-3');
  assert.ok(tiles.has('7,4'));
  assert.ok(tiles.has('8,4'));
  assert.ok(!tiles.has('9,4'));
  assert.ok(canAttackFrom(harpooner, 5, 4, { x: 5, y: 7 }));
  assert.ok(!canAttackFrom(harpooner, 5, 4, { x: 5, y: 5 }));
});

test('threat tiles cover move plus range and flanking needs an ally opposite', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 5, 4);
    add(s, 'hero', 'scout', 7, 4);
    add(s, 'enemy', 'husk', 6, 4);
  });
  const [warden, , husk] = state.units;
  assert.ok(threatTiles(state, warden).size > 20);
  assert.ok(isFlanking(state, warden, husk));
  state.units[1].x = 7;
  state.units[1].y = 5;
  assert.ok(!isFlanking(state, warden, husk));
});

// ---------- combat ----------
test('hit chance: base, cover, high ground, flank, clamps', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 5, 4);
    add(s, 'enemy', 'husk', 6, 4);
  });
  const [warden, husk] = state.units;
  assert.equal(hitChance(state, warden, husk), COMBAT.baseHit);
  state.map[4] = '......R.....';
  assert.equal(hitChance(state, warden, husk), COMBAT.baseHit - 20);
  assert.equal(hitChance(state, warden, husk, { ignoreCover: true }), COMBAT.baseHit);
  state.map[4] = '.....H......';
  assert.equal(hitChance(state, warden, husk), COMBAT.baseHit + COMBAT.highGroundHit);
  state.map[4] = '......F.....';
  assert.equal(hitChance(state, warden, husk), COMBAT.baseHit - 15);
});

test('strike damage: attack minus defence, terrain, guard, share, floor of 1', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 5, 4);
    add(s, 'enemy', 'husk', 6, 4);
  });
  const [warden, husk] = state.units;
  assert.equal(strikeDamage(state, warden, husk), warden.atk - husk.def);
  state.map[4] = '......R.....';
  assert.equal(strikeDamage(state, warden, husk), warden.atk - husk.def - 1);
  husk.guard = true;
  assert.equal(strikeDamage(state, warden, husk), warden.atk - husk.def - 1 - COMBAT.guardDefense);
  assert.ok(strikeDamage(state, warden, husk, { share: 0.1 }) >= 1);
  warden.atk = 1;
  husk.def = 99;
  assert.equal(strikeDamage(state, warden, husk), 1);
});

test('preview matches resolution inputs and flags lethal and counter', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 5, 4);
    add(s, 'enemy', 'hound', 6, 4);
  });
  const [warden, hound] = state.units;
  const preview = previewAttack(state, warden, hound);
  assert.equal(preview.hit, hitChance(state, warden, hound));
  assert.ok(preview.canCounter);
  assert.ok(preview.counterDamage >= 1);
  hound.hp = 2;
  assert.ok(previewAttack(state, warden, hound).lethal);
  const archerState = arena((s) => {
    add(s, 'hero', 'harpooner', 3, 4);
    add(s, 'enemy', 'hound', 6, 4);
  });
  const ranged = previewAttack(archerState, archerState.units[0], archerState.units[1]);
  assert.ok(!ranged.canCounter, 'melee foe cannot counter at range 3');
});

test('resolveStrike is seeded, damages on hit and reports kills', () => {
  const run = () => {
    const state = arena((s) => {
      add(s, 'hero', 'warden', 5, 4);
      add(s, 'enemy', 'hound', 6, 4);
    });
    const rng = makeRng(1234);
    const events = [];
    for (let i = 0; i < 30; i++) {
      state.units[1].hp = 20;
      events.push(resolveStrike(state, state.units[0], state.units[1], rng));
    }
    return events.map((e) => [e.type, e.damage, e.crit]);
  };
  assert.deepEqual(run(), run());
  const state = arena((s) => {
    add(s, 'hero', 'stormcaller', 5, 4);
    add(s, 'enemy', 'hound', 6, 4);
  });
  state.units[1].hp = 1;
  let killed = false;
  for (let i = 0; i < 50 && !killed; i++) {
    killed = resolveStrike(state, state.units[0], state.units[1], makeRng(i)).killed;
  }
  assert.ok(killed);
});

test('healUnit caps at maxHp and ignores the dead', () => {
  const unit = makeUnit('hero', 'keeper', 0, 0);
  unit.hp = unit.maxHp - 3;
  assert.equal(healUnit(unit, 11), 3);
  assert.equal(unit.hp, unit.maxHp);
  unit.hp = 0;
  assert.equal(healUnit(unit, 11), 0);
});

// ---------- actions and abilities ----------
test('moveUnit spends the move and rejects illegal tiles', () => {
  const state = arena((s) => { add(s, 'hero', 'warden', 0, 0); });
  const warden = state.units[0];
  assert.ok(!moveUnit(state, warden, 11, 8));
  assert.ok(moveUnit(state, warden, 2, 1));
  assert.ok(!moveUnit(state, warden, 3, 1), 'second move refused');
});

test('attackUnit counters, spends the action and can end the battle', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 5, 4);
    add(s, 'enemy', 'hound', 6, 4);
  });
  const [warden, hound] = state.units;
  hound.hp = 1;
  let events = [];
  for (let i = 0; i < 40 && hound.hp > 0; i++) {
    warden.acted = false;
    events = attackUnit(state, warden, hound);
  }
  assert.ok(hound.hp <= 0);
  assert.equal(state.result, 'victory');
  assert.ok(events.some((e) => e.killed));
  assert.ok(warden.acted);
});

test('warden Bulwark Guard heals, braces and starts cooldown', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 5, 4);
    add(s, 'enemy', 'hound', 9, 4);
  });
  const warden = state.units[0];
  warden.hp = 10;
  const result = useAbility(state, warden, null);
  assert.ok(result.ok);
  assert.equal(warden.hp, 10 + COMBAT.guardHeal);
  assert.ok(warden.guard && warden.acted && warden.cooldown === warden.cooldownMax);
  warden.acted = false;
  assert.ok(!useAbility(state, warden, null).ok, 'cooldown blocks reuse');
});

test('keeper Mend needs a nearby ally and heals the fixed amount', () => {
  const state = arena((s) => {
    add(s, 'hero', 'keeper', 5, 4);
    add(s, 'hero', 'warden', 7, 4);
    add(s, 'enemy', 'hound', 9, 4);
  });
  const [keeper, warden] = state.units;
  warden.hp = 5;
  assert.ok(useAbility(state, keeper, warden).ok);
  assert.equal(warden.hp, 5 + COMBAT.healAmount);
  const far = arena((s) => {
    add(s, 'hero', 'keeper', 0, 0);
    add(s, 'hero', 'warden', 8, 8);
    add(s, 'enemy', 'hound', 9, 4);
  });
  assert.ok(!useAbility(far, far.units[0], far.units[1]).ok);
});

test('harpooner Piercing Shot reaches range 4 and ignores cover', () => {
  const state = arena((s) => {
    add(s, 'hero', 'harpooner', 2, 4);
    add(s, 'enemy', 'archer', 6, 4);
  });
  state.map[4] = '......R.....';
  const [harpooner, archer] = state.units;
  assert.ok(useAbility(state, harpooner, archer).ok);
  assert.ok(harpooner.acted);
});

test('stormcaller chain arcs to neighbours, scout strikes twice', () => {
  const state = arena((s) => {
    add(s, 'hero', 'stormcaller', 5, 4);
    add(s, 'enemy', 'hound', 6, 4);
    add(s, 'enemy', 'hound', 6, 5);
    add(s, 'enemy', 'hound', 9, 0);
  });
  const before = state.units[2].hp;
  const result = useAbility(state, state.units[0], state.units[1]);
  assert.ok(result.ok);
  assert.ok(result.events.some((e) => e.chain));
  assert.ok(state.units[2].hp <= before);
  const scoutState = arena((s) => {
    add(s, 'hero', 'scout', 5, 4);
    add(s, 'enemy', 'brute', 6, 4);
  });
  const twin = useAbility(scoutState, scoutState.units[0], scoutState.units[1]);
  assert.ok(twin.ok);
  assert.ok(twin.events.length >= 1 && twin.events.length <= 2);
});

test('coral brute slam splashes neighbours of its target', () => {
  const state = arena((s) => {
    add(s, 'enemy', 'brute', 5, 4);
    add(s, 'hero', 'warden', 6, 4);
    add(s, 'hero', 'keeper', 6, 5);
  });
  let splashed = false;
  for (let i = 0; i < 30 && !splashed; i++) {
    state.units[1].hp = 36;
    state.units[2].hp = 24;
    const events = attackUnit(state, state.units[0], state.units[1]);
    splashed = events.some((e) => e.type === 'splash');
  }
  assert.ok(splashed);
});

// ---------- phases, AI, endings ----------
test('beginPhase resets flags, ticks cooldowns and heals on tide pools', () => {
  const state = arena((s) => { add(s, 'hero', 'warden', 2, 2); });
  state.map[2] = '..T.........';
  const warden = state.units[0];
  warden.hp = 10;
  warden.moved = true;
  warden.acted = true;
  warden.guard = true;
  warden.cooldown = 2;
  beginPhase(state, 'hero');
  assert.equal(warden.hp, 14);
  assert.ok(!warden.moved && !warden.acted && !warden.guard);
  assert.equal(warden.cooldown, 1);
});

test('enemy AI moves toward keepers, attacks in range, prefers kills', () => {
  const far = arena((s) => {
    add(s, 'hero', 'warden', 0, 4);
    add(s, 'enemy', 'hound', 11, 4);
  });
  const plan = planEnemyAction(far, far.units[1]);
  assert.ok(plan.moveTo[0] < 11, 'hound advances');
  const near = arena((s) => {
    add(s, 'hero', 'keeper', 5, 4);
    add(s, 'hero', 'warden', 5, 6);
    add(s, 'enemy', 'hound', 6, 4);
  });
  near.units[0].hp = 3;
  const killPlan = planEnemyAction(near, near.units[2]);
  assert.equal(killPlan.targetId, near.units[0].id, 'finishes the wounded keeper');
});

test('fog herald mends a badly wounded ally instead of attacking', () => {
  const state = arena((s) => {
    add(s, 'hero', 'warden', 0, 0);
    add(s, 'enemy', 'herald', 8, 4);
    add(s, 'enemy', 'brute', 8, 2);
  });
  state.units[2].hp = 5;
  const plan = planEnemyAction(state, state.units[1]);
  assert.equal(plan.healTargetId, state.units[2].id);
});

test('runEnemyPhase advances the turn and hands play back', () => {
  const state = createCampaignBattle(0, 555);
  const turnBefore = state.turn;
  runEnemyPhase(state);
  assert.equal(state.turn, turnBefore + 1);
  assert.equal(state.phase, 'player');
  for (const hero of livingUnits(state, 'hero')) assert.ok(!hero.acted);
});

test('reinforcements arrive on their turn and find free tiles', () => {
  const state = createCampaignBattle(2, 777);
  state.turn = 3;
  const before = livingUnits(state, 'enemy').length;
  const arrived = spawnReinforcements(state);
  assert.equal(arrived.length, 2);
  assert.equal(livingUnits(state, 'enemy').length, before + 2);
  assert.equal(spawnReinforcements(state).length, 0, 'only once');
});

test('boss objective ends on herald death, defeat on party wipe', () => {
  const boss = createCampaignBattle(5, 31);
  boss.units.find((u) => u.boss).hp = 0;
  assert.equal(checkBattleEnd(boss), 'victory');
  const wiped = createCampaignBattle(0, 31);
  for (const hero of livingUnits(wiped, 'hero')) hero.hp = 0;
  assert.equal(checkBattleEnd(wiped), 'defeat');
});

test('skirmish and endless battles spawn full squads deterministically', () => {
  const a = createSkirmishBattle(2024);
  const b = createSkirmishBattle(2024);
  assert.equal(livingUnits(a, 'hero').length, 5);
  assert.equal(livingUnits(a, 'enemy').length, 7);
  assert.deepEqual(
    a.units.map((u) => [u.kind, u.x, u.y]),
    b.units.map((u) => [u.kind, u.x, u.y]),
  );
  const endless = createEndlessBattle(9);
  assert.ok(livingUnits(endless, 'enemy').length >= 4);
  for (const enemy of livingUnits(endless, 'enemy')) enemy.hp = 0;
  checkBattleEnd(endless);
  assert.equal(endless.wave, 2);
  assert.ok(livingUnits(endless, 'enemy').length >= 4);
  assert.ok(battleScore(endless) >= 0);
});

test('danger tiles are a superset of current enemy attack tiles', () => {
  const state = createCampaignBattle(1, 64);
  const danger = enemyDangerTiles(state);
  assert.ok(danger.size > 30);
  for (const beast of livingUnits(state, 'enemy')) {
    for (const tile of attackTilesFrom(beast, beast.x, beast.y)) {
      assert.ok(danger.has(tile));
    }
  }
});

// ---------- auto-play simulation ----------
// Greedy keeper bot: mend the wounded, use abilities on cooldown, move to
// the best attacking tile, focus the weakest reachable foe.
function greedyHeroPhase(state) {
  for (const hero of livingUnits(state, 'hero')) {
    if (state.result || hero.hp <= 0) continue;
    if (hero.kind === 'keeper' && hero.cooldown === 0) {
      const wounded = livingUnits(state, 'hero')
        .filter((u) => u.hp < u.maxHp * 0.6 && manhattan(hero.x, hero.y, u.x, u.y) <= 3)
        .sort((a, b) => a.hp - b.hp)[0];
      if (wounded) { useAbility(state, hero, wounded); continue; }
    }
    if (hero.kind === 'warden' && hero.cooldown === 0 && hero.hp < hero.maxHp * 0.45) {
      useAbility(state, hero, null);
      continue;
    }
    let best = null;
    for (const key of reachableTiles(state, hero).keys()) {
      const [x, y] = key.split(',').map(Number);
      for (const foe of livingUnits(state, 'enemy')) {
        if (!canAttackFrom(hero, x, y, foe)) continue;
        const homeX = hero.x;
        const homeY = hero.y;
        hero.x = x; hero.y = y;
        const preview = previewAttack(state, hero, foe);
        hero.x = homeX; hero.y = homeY;
        const score = preview.hit * Math.min(preview.damageMax, foe.hp)
          + (preview.lethal ? 500 : 0) - preview.counterDamage * 8
          + terrainAt(state.map, x, y).cover * 0.3;
        if (!best || score > best.score) best = { score, x, y, foe };
      }
    }
    if (best) {
      moveUnit(state, hero, best.x, best.y);
      if (hero.cooldown === 0 && ['stormcaller', 'scout', 'harpooner'].includes(hero.kind)
        && manhattan(hero.x, hero.y, best.foe.x, best.foe.y) >= hero.range[0]) {
        const used = useAbility(state, hero, best.foe);
        if (!used.ok) attackUnit(state, hero, best.foe);
      } else {
        attackUnit(state, hero, best.foe);
      }
    } else {
      const foes = livingUnits(state, 'enemy');
      if (!foes.length) break;
      let bestTile = null;
      for (const key of reachableTiles(state, hero).keys()) {
        const [x, y] = key.split(',').map(Number);
        const nearest = Math.min(...foes.map((f) => manhattan(x, y, f.x, f.y)));
        const score = -nearest + terrainAt(state.map, x, y).cover * 0.05;
        if (!bestTile || score > bestTile.score) bestTile = { score, x, y };
      }
      if (bestTile) moveUnit(state, hero, bestTile.x, bestTile.y);
      hero.acted = true;
    }
  }
}

function simulate(state, maxTurns = 60) {
  let guard = 0;
  while (!state.result && guard < maxTurns) {
    greedyHeroPhase(state);
    if (state.result) break;
    runEnemyPhase(state);
    guard += 1;
  }
  return state;
}

test('auto-play: every campaign mission terminates with a result', () => {
  const levels = { warden: 3, harpooner: 3, keeper: 3, stormcaller: 3, scout: 3 };
  MISSIONS.forEach((mission, index) => {
    for (const seed of [11, 222, 3333]) {
      const state = simulate(createCampaignBattle(index, seed + index, levels));
      assert.ok(state.result, mission.title + ' seed ' + seed + ' must end');
      assert.ok(state.turn <= 61);
    }
  });
});

test('auto-play balance: greedy bot wins a healthy share, not all', () => {
  const levels = { warden: 3, harpooner: 3, keeper: 3, stormcaller: 3, scout: 3 };
  let wins = 0;
  let games = 0;
  MISSIONS.forEach((mission, index) => {
    for (let seed = 1; seed <= 6; seed++) {
      const state = simulate(createCampaignBattle(index, seed * 97 + index, levels));
      games += 1;
      if (state.result === 'victory') wins += 1;
    }
  });
  console.log('greedy bot campaign record: ' + wins + '/' + games + ' victories');
  assert.ok(wins >= games * 0.35, 'too hard: ' + wins + '/' + games);
  assert.ok(wins <= games * 0.97, 'too easy: ' + wins + '/' + games);
});

test('auto-play: skirmish seeds terminate and endless waves progress', () => {
  for (const seed of [5, 17, 42, 1001]) {
    const state = simulate(createSkirmishBattle(seed));
    assert.ok(state.result, 'skirmish seed ' + seed);
  }
  const endless = createEndlessBattle(123);
  let guard = 0;
  while (!endless.result && guard < 40) {
    greedyHeroPhase(endless);
    if (endless.result) break;
    runEnemyPhase(endless);
    guard += 1;
  }
  console.log('endless reached wave ' + endless.wave + ' result ' + endless.result);
  assert.ok(endless.wave >= 2, 'at least one wave cleared');
});

test('getUnit finds units and returns null for strangers', () => {
  const state = createCampaignBattle(0, 1);
  assert.equal(getUnit(state, state.units[0].id), state.units[0]);
  assert.equal(getUnit(state, 999999), null);
});
