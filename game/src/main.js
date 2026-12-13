// Tideglass Command controller: screens, selection, move/attack flow,
// the animated enemy phase, campaign progression and screenshot staging.
// Rules live in state.js/combat.js/ai.js; this file only drives them.

import { MISSIONS } from './config.js';
import { canAttackFrom, livingUnits, reachableTiles, unitAt } from './board.js';
import { previewAttack } from './combat.js';
import { enemyDangerTiles } from './ai.js';
import {
  activateEnemy, attackUnit, beginPhase, checkBattleEnd, createCampaignBattle,
  createEndlessBattle, createSkirmishBattle, getUnit, moveUnit, pushLog,
  spawnReinforcements, useAbility,
} from './state.js';
import { drawGame, layoutButtons, pixelToTile } from './render.js';
import { attachInput, hitButton } from './input.js';
import * as sound from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const baseSeed = Number(params.get('seed')) || 20261214;

const ui = {
  screen: 'title',
  battle: null,
  selected: null,
  hoverUnit: null,
  preview: null,
  cursor: [1, 4],
  mode: 'move',
  showDanger: false,
  dangerTiles: null,
  showHelp: false,
  muted: false,
  busy: false,
  banner: null,
  message: '',
  floaters: [],
  missionIndex: 0,
  levels: {},
  nextLabel: 'CONTINUE',
  campaignNote: '',
};
window.__tideglass = ui;

function announce(text) {
  statusLine.textContent = text;
  ui.message = text;
}

function refreshDanger() {
  ui.dangerTiles = ui.battle ? enemyDangerTiles(ui.battle) : null;
}

function select(unit) {
  ui.selected = unit;
  ui.mode = 'move';
  ui.preview = null;
  if (unit) {
    ui.cursor = [unit.x, unit.y];
    announce(unit.name + ' selected. HP ' + unit.hp + '/' + unit.maxHp
      + ', move ' + unit.move + ', range ' + unit.range[0] + '-' + unit.range[1] + '.');
    sound.playSelect();
  }
}

function firstReadyHero() {
  return livingUnits(ui.battle, 'hero').find((u) => !u.acted) || null;
}

function startBattle(battle) {
  ui.battle = battle;
  ui.screen = 'battle';
  ui.floaters = [];
  ui.banner = null;
  ui.busy = false;
  refreshDanger();
  select(firstReadyHero());
  announce(battle.title + '. ' + battle.brief);
}

function startCampaign(missionIndex) {
  ui.missionIndex = missionIndex;
  startBattle(createCampaignBattle(missionIndex, baseSeed + missionIndex * 131, ui.levels));
}

function describeEvents(events) {
  const battle = ui.battle;
  for (const event of events) {
    const defender = getUnit(battle, event.defenderId);
    const attacker = getUnit(battle, event.attackerId);
    if (!defender) continue;
    if (event.type === 'miss') {
      ui.floaters.push({ x: defender.x, y: defender.y, text: 'MISS', color: '#cfe8f5', age: 0 });
      pushLog(battle, attacker.name + ' misses ' + defender.name + ' (' + event.hit + '% to hit).');
      sound.playMiss();
    } else if (event.type === 'heal') {
      ui.floaters.push({ x: defender.x, y: defender.y, text: '+' + event.damage + ' HP', color: '#7dff9a', age: 0 });
      sound.playHeal();
    } else {
      const label = (event.crit ? 'CRIT ' : '') + '-' + event.damage;
      ui.floaters.push({ x: defender.x, y: defender.y, text: label, color: event.crit ? '#ffc857' : '#ff8fa0', age: 0 });
      pushLog(battle, (event.counter ? 'Counter: ' : event.chain ? 'Chain: ' : event.type === 'splash' ? 'Splash: ' : '')
        + attacker.name + ' hits ' + defender.name + ' for ' + event.damage + (event.crit ? ' (crit)' : '') + '.');
      if (event.crit) sound.playCrit(); else sound.playHit();
    }
    if (event.killed) {
      ui.floaters.push({ x: defender.x, y: defender.y, text: defender.name + ' DOWN', color: '#ffc857', age: 0 });
      pushLog(battle, defender.name + ' is defeated.');
      sound.playDeath();
    }
  }
  refreshDanger();
}

function afterAction() {
  const battle = ui.battle;
  checkBattleEnd(battle);
  if (battle.result) {
    finishBattle();
    return;
  }
  if (ui.selected && (ui.selected.hp <= 0 || ui.selected.acted)) {
    select(firstReadyHero());
  }
  refreshDanger();
}

function finishBattle() {
  const battle = ui.battle;
  ui.busy = false;
  ui.banner = null;
  if (battle.result === 'victory') {
    sound.playVictory();
    if (battle.mode === 'campaign') {
      for (const hero of livingUnits(battle, 'hero')) {
        ui.levels[hero.kind] = Math.min(6, (ui.levels[hero.kind] || 1) + 1);
      }
      ui.nextLabel = ui.missionIndex + 1 < MISSIONS.length
        ? 'NEXT: ' + MISSIONS[ui.missionIndex + 1].title.toUpperCase()
        : 'CAMPAIGN COMPLETE - TITLE';
    } else {
      ui.nextLabel = 'PLAY AGAIN';
    }
  } else {
    sound.playDefeat();
    ui.nextLabel = battle.mode === 'campaign' ? 'RETRY MISSION' : 'PLAY AGAIN';
  }
  window.setTimeout(() => { ui.screen = 'result'; }, shotMode ? 0 : 900);
}

function heroAttack(target) {
  const battle = ui.battle;
  const attacker = ui.selected;
  if (!attacker || attacker.acted) return;
  if (!canAttackFrom(attacker, attacker.x, attacker.y, target)) {
    announce(target.name + ' is out of range ' + attacker.range[0] + '-' + attacker.range[1] + '. Move closer first.');
    return;
  }
  describeEvents(attackUnit(battle, attacker, target));
  afterAction();
}

function heroAbility(target) {
  const battle = ui.battle;
  const unit = ui.selected;
  if (!unit) return;
  const result = useAbility(battle, unit, target);
  if (!result.ok) {
    announce(result.message);
    return;
  }
  sound.playAbility();
  pushLog(battle, result.message);
  describeEvents(result.events);
  afterAction();
}

function endPlayerTurn() {
  const battle = ui.battle;
  if (!battle || battle.phase !== 'player' || battle.result || ui.busy) return;
  ui.busy = true;
  ui.selected = null;
  ui.preview = null;
  battle.phase = 'enemy';
  ui.banner = 'ENEMY PHASE';
  sound.playTurn();
  describeEvents(beginPhase(battle, 'enemy'));
  const arrived = spawnReinforcements(battle);
  if (arrived.length) announce(arrived.length + ' fog beasts arrive as reinforcements!');
  refreshDanger();
  const queue = livingUnits(battle, 'enemy');
  window.setTimeout(() => { ui.banner = null; }, 700);
  const step = () => {
    if (battle.result) { finishBattle(); return; }
    const beast = queue.shift();
    if (!beast) {
      battle.turn += 1;
      battle.phase = 'player';
      ui.busy = false;
      describeEvents(beginPhase(battle, 'hero'));
      ui.banner = 'TURN ' + battle.turn + ' - PLAYER PHASE';
      window.setTimeout(() => { ui.banner = null; }, 700);
      sound.playTurn();
      refreshDanger();
      select(firstReadyHero());
      return;
    }
    if (beast.hp > 0) describeEvents(activateEnemy(battle, beast));
    refreshDanger();
    window.setTimeout(step, shotMode ? 0 : 620);
  };
  window.setTimeout(step, shotMode ? 0 : 760);
}

function clickTile(x, y) {
  const battle = ui.battle;
  if (!battle || battle.phase !== 'player' || battle.result || ui.busy) return;
  ui.cursor = [x, y];
  const clicked = unitAt(battle.units, x, y);
  const selected = ui.selected;
  if (ui.mode === 'ability' && selected) {
    heroAbility(clicked);
    return;
  }
  if (clicked && clicked.side === 'hero') {
    select(clicked);
    return;
  }
  if (clicked && clicked.side === 'enemy' && selected && !selected.acted) {
    heroAttack(clicked);
    return;
  }
  if (selected && !selected.moved && reachableTiles(battle, selected).has(x + ',' + y)) {
    if (moveUnit(battle, selected, x, y)) {
      sound.playMove();
      announce(selected.name + ' moves. Now attack a foe in red range, use an ability, or Wait.');
      refreshDanger();
      updatePreview();
    }
    return;
  }
  if (clicked) {
    ui.hoverUnit = clicked;
    announce(clicked.name + ': HP ' + clicked.hp + '/' + clicked.maxHp + ', ATK ' + clicked.atk
      + ', move ' + clicked.move + ', range ' + clicked.range[0] + '-' + clicked.range[1] + '.');
  }
}

function updatePreview() {
  const battle = ui.battle;
  if (battle && ui.selected && ui.hoverUnit && ui.hoverUnit.side === 'enemy'
    && canAttackFrom(ui.selected, ui.selected.x, ui.selected.y, ui.hoverUnit)) {
    ui.preview = previewAttack(battle, ui.selected, ui.hoverUnit,
      ui.mode === 'ability' && ui.selected.kind === 'harpooner' ? { ignoreCover: true } : {});
  } else {
    ui.preview = null;
  }
}

function pressButton(id) {
  if (id === 'campaign') { ui.levels = {}; startCampaign(0); }
  else if (id === 'skirmish') startBattle(createSkirmishBattle(baseSeed + Math.floor(Math.random() * 100000)));
  else if (id === 'endless') startBattle(createEndlessBattle(baseSeed + Math.floor(Math.random() * 100000)));
  else if (id === 'help') ui.showHelp = true;
  else if (id === 'attack') { ui.mode = 'attack'; announce('Attack mode: click a foe inside the red range.'); }
  else if (id === 'ability') {
    if (ui.selected && ui.selected.kind === 'warden') heroAbility(null);
    else { ui.mode = 'ability'; announce(ui.selected.ability + ': click a target.'); }
  } else if (id === 'wait') {
    if (ui.selected) {
      ui.selected.acted = true;
      ui.selected.moved = true;
      pushLog(ui.battle, ui.selected.name + ' waits.');
      afterAction();
    }
  } else if (id === 'endturn') endPlayerTurn();
  else if (id === 'danger') { ui.showDanger = !ui.showDanger; refreshDanger(); }
  else if (id === 'quit') { ui.screen = 'title'; ui.battle = null; }
  else if (id === 'mute') { ui.muted = sound.setMuted(!ui.muted); }
  else if (id === 'title') { ui.screen = 'title'; }
  else if (id === 'next') {
    const battle = ui.battle;
    if (battle.mode === 'campaign' && battle.result === 'victory') {
      if (ui.missionIndex + 1 < MISSIONS.length) startCampaign(ui.missionIndex + 1);
      else { ui.campaignNote = 'Campaign complete: the fog is beaten back. Well played!'; ui.screen = 'title'; }
    } else if (battle.mode === 'campaign') startCampaign(ui.missionIndex);
    else if (battle.mode === 'skirmish') startBattle(createSkirmishBattle(baseSeed + Math.floor(Math.random() * 100000)));
    else startBattle(createEndlessBattle(baseSeed + Math.floor(Math.random() * 100000)));
  }
}

function onClick(px, py) {
  if (ui.showHelp) { ui.showHelp = false; return; }
  const button = hitButton(layoutButtons(ui), px, py);
  if (button) { pressButton(button.id); return; }
  if (ui.screen === 'battle') {
    const tile = pixelToTile(px, py);
    if (tile) clickTile(tile[0], tile[1]);
  }
}

function onHover(px, py) {
  if (ui.screen !== 'battle' || !ui.battle) return;
  const tile = pixelToTile(px, py);
  if (!tile) { ui.hoverUnit = null; ui.preview = null; return; }
  ui.cursor = tile;
  ui.hoverUnit = unitAt(ui.battle.units, tile[0], tile[1]);
  updatePreview();
}

function onKey(key) {
  const lower = key.toLowerCase();
  if (lower === 'h') { ui.showHelp = !ui.showHelp; return; }
  if (key === 'Escape') {
    if (ui.showHelp) ui.showHelp = false;
    else if (ui.screen === 'battle') { ui.mode = 'move'; ui.selected = null; }
    return;
  }
  if (lower === 'm') { ui.muted = sound.setMuted(!ui.muted); return; }
  if (ui.screen === 'title') {
    if (key === 'Enter' || key === ' ') pressButton('campaign');
    return;
  }
  if (ui.screen === 'result') {
    if (key === 'Enter' || key === ' ') pressButton('next');
    return;
  }
  if (ui.screen !== 'battle' || !ui.battle) return;
  const moves = {
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
  };
  if (lower === 'v') { ui.showDanger = !ui.showDanger; refreshDanger(); return; }
  const delta = moves[lower];
  if (delta) {
    ui.cursor = [
      Math.max(0, Math.min(11, ui.cursor[0] + delta[0])),
      Math.max(0, Math.min(8, ui.cursor[1] + delta[1])),
    ];
    ui.hoverUnit = unitAt(ui.battle.units, ui.cursor[0], ui.cursor[1]);
    updatePreview();
    return;
  }
  if (key === 'Enter' || key === ' ') clickTile(ui.cursor[0], ui.cursor[1]);
  else if (key === 'Tab') {
    const heroes = livingUnits(ui.battle, 'hero').filter((u) => !u.acted);
    if (heroes.length) {
      const index = ui.selected ? heroes.findIndex((u) => u.id === ui.selected.id) : -1;
      select(heroes[(index + 1) % heroes.length]);
    }
  } else if (key === '1') pressButton('attack');
  else if (key === '2') pressButton('ability');
  else if (key === '3') pressButton('wait');
  else if (lower === 'e') endPlayerTurn();
}

attachInput(canvas, { onClick, onHover, onKey });
window.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') event.preventDefault();
});

// Screenshot staging: deterministic mid-battle scenes rendered by the
// game's own code, so each shot shows real systems at work.
function stageShot() {
  if (!shotMode || shotMode === 'title') return;
  if (shotMode === 'cover') {
    ui.levels = { warden: 3, harpooner: 3, keeper: 3, stormcaller: 3, scout: 3 };
    startCampaign(2);
    const battle = ui.battle;
    battle.turn = 3;
    const place = (kind, x, y, hp) => {
      const unit = battle.units.find((u) => u.kind === kind);
      unit.x = x; unit.y = y;
      if (hp) unit.hp = hp;
      return unit;
    };
    place('warden', 5, 4, 29);
    place('harpooner', 4, 2, 26);
    place('keeper', 3, 5, 21);
    place('stormcaller', 4, 5, 18);
    place('scout', 6, 6, 24);
    place('wraith', 6, 4, 13);
    const archer = battle.units.filter((u) => u.kind === 'archer')[0];
    archer.x = 7; archer.y = 2; archer.hp = 14;
    pushLog(battle, 'Warden hits Tide Wraith for 9. Counter: 4 damage.');
    pushLog(battle, 'Stormcaller chains lightning into the pack.');
    select(battle.units.find((u) => u.kind === 'harpooner'));
    ui.hoverUnit = archer;
    ui.cursor = [7, 2];
    updatePreview();
    announce('Harpooner on High Rock: forecast vs Mist Archer. Blue = move, red = attack range.');
  } else if (shotMode === 'boss') {
    ui.levels = { warden: 5, harpooner: 5, keeper: 5, stormcaller: 5, scout: 5 };
    startCampaign(5);
    const battle = ui.battle;
    battle.turn = 4;
    const place = (kind, x, y, hp) => {
      const unit = battle.units.find((u) => u.kind === kind);
      unit.x = x; unit.y = y;
      if (hp) unit.hp = hp;
      return unit;
    };
    place('warden', 7, 4, 31);
    place('scout', 8, 5, 22);
    place('stormcaller', 6, 3, 19);
    place('harpooner', 5, 6, 24);
    place('keeper', 5, 4, 20);
    const herald = place('herald', 8, 4, 34);
    pushLog(battle, 'Fog Herald mends Coral Brute for 6 HP.');
    pushLog(battle, 'Scout flanks the Herald: +10% to hit.');
    select(battle.units.find((u) => u.kind === 'warden'));
    ui.hoverUnit = herald;
    ui.cursor = [8, 4];
    ui.showDanger = true;
    refreshDanger();
    updatePreview();
    announce('Boss finale: focus fire on the Fog Herald before it mends its beasts.');
  } else if (shotMode === 'result') {
    startCampaign(0);
    const battle = ui.battle;
    battle.turn = 6;
    battle.result = 'victory';
    battle.phase = 'over';
    battle.stats = { dealt: 96, taken: 31, kills: 4, heals: 11 };
    for (const enemy of livingUnits(battle, 'enemy')) enemy.hp = 0;
    ui.nextLabel = 'NEXT: MISSION 2: REEF AMBUSH';
    ui.screen = 'result';
  }
}
stageShot();

let lastTime = performance.now();
function frame(now) {
  const dt = now - lastTime;
  lastTime = now;
  for (const floater of ui.floaters) floater.age += dt;
  ui.floaters = ui.floaters.filter((f) => f.age < 1150);
  drawGame(ctx, ui);
  window.requestAnimationFrame(frame);
}
window.requestAnimationFrame(frame);
