// Canvas rendering: title screen, the 12x9 battle board with move and
// attack overlays, unit tokens with distinct silhouettes, the turn-order
// strip, forecast panel, terrain legend, log and result screen.
// Layout is a fixed 1280x800 stage scaled by CSS to fit the window.

import { COLS, ENEMY_KINDS, HERO_CLASSES, MISSIONS, ROWS, TERRAIN } from './config.js';
import { attackTilesFrom, livingUnits, reachableTiles, terrainAt, terrainLetter } from './board.js';
import { battleScore } from './state.js';

export const STAGE_W = 1280;
export const STAGE_H = 800;
export const TILE = 62;
export const BOARD_X = 24;
export const BOARD_Y = 96;
const PANEL_X = 792;
const PANEL_W = 464;

const COLORS = {
  bg: '#0b2233', panel: '#123146', panelEdge: '#2b5a78',
  ink: '#eaf6ff', dim: '#9fc3d8', gold: '#ffc857',
  hero: '#2fd4c4', heroDark: '#0e7c74', enemy: '#ff5d73', enemyDark: '#a51f38',
  move: 'rgba(40,140,255,0.50)', attack: 'rgba(255,60,75,0.42)',
  danger: 'rgba(255,140,40,0.17)', cursor: '#ffffff',
};

const TERRAIN_FILL = {
  '.': '#c9b083', R: '#8a7a5c', H: '#7d7468', T: '#3f9db8',
  F: '#aebfc4', B: '#d9a441', W: '#14506e', S: '#5c665f',
};

export function tileCenter(x, y) {
  return [BOARD_X + x * TILE + TILE / 2, BOARD_Y + y * TILE + TILE / 2];
}

export function pixelToTile(px, py) {
  const x = Math.floor((px - BOARD_X) / TILE);
  const y = Math.floor((py - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return [x, y];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size, color, align = 'left', weight = 'bold') {
  ctx.fillStyle = color;
  ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function wrapText(ctx, value, x, y, maxWidth, size, color, lineHeight) {
  ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
  const words = String(value).split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, cy, size, color);
      line = word;
      cy += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, size, color);
  return cy + lineHeight;
}

// Clickable buttons for the current screen; input.js hit-tests these.
export function layoutButtons(ui) {
  const buttons = [];
  if (ui.screen === 'title') {
    buttons.push({ id: 'campaign', label: 'CAMPAIGN: 6 MISSIONS', x: 440, y: 470, w: 400, h: 52 });
    buttons.push({ id: 'skirmish', label: 'SKIRMISH (SEEDED)', x: 440, y: 534, w: 400, h: 44 });
    buttons.push({ id: 'endless', label: 'ENDLESS WAVES', x: 440, y: 590, w: 400, h: 44 });
    buttons.push({ id: 'help', label: 'HOW TO PLAY (H)', x: 440, y: 646, w: 400, h: 44 });
  } else if (ui.screen === 'battle' && ui.battle && !ui.battle.result) {
    const sel = ui.selected;
    buttons.push({ id: 'attack', label: '1 ATTACK', x: PANEL_X, y: 470, w: 146, h: 42, disabled: !sel || sel.acted });
    buttons.push({
      id: 'ability',
      label: sel ? '2 ' + sel.ability.toUpperCase() : '2 ABILITY',
      x: PANEL_X + 158, y: 470, w: 180, h: 42,
      disabled: !sel || sel.acted || sel.cooldown > 0,
    });
    buttons.push({ id: 'wait', label: '3 WAIT', x: PANEL_X + 350, y: 470, w: 114, h: 42, disabled: !sel || sel.acted });
    buttons.push({ id: 'endturn', label: 'END TURN (E)', x: PANEL_X, y: 524, w: 226, h: 48, disabled: ui.battle.phase !== 'player' || ui.busy });
    buttons.push({ id: 'danger', label: ui.showDanger ? 'HIDE DANGER (V)' : 'SHOW DANGER (V)', x: PANEL_X + 238, y: 524, w: 226, h: 48 });
    buttons.push({ id: 'quit', label: 'QUIT TO TITLE', x: PANEL_X, y: 584, w: 226, h: 38 });
    buttons.push({ id: 'mute', label: ui.muted ? 'SOUND: OFF (M)' : 'SOUND: ON (M)', x: PANEL_X + 238, y: 584, w: 226, h: 38 });
  } else if (ui.screen === 'result') {
    buttons.push({ id: 'next', label: ui.nextLabel || 'CONTINUE', x: 440, y: 560, w: 400, h: 52 });
    buttons.push({ id: 'title', label: 'BACK TO TITLE', x: 440, y: 626, w: 400, h: 44 });
  }
  return buttons;
}

function drawButtons(ctx, ui) {
  for (const button of layoutButtons(ui)) {
    const active = (button.id === 'attack' && ui.mode === 'attack')
      || (button.id === 'ability' && ui.mode === 'ability');
    ctx.fillStyle = button.disabled ? '#274b5e' : active ? '#b8860b' : '#1d5f7a';
    roundRect(ctx, button.x, button.y, button.w, button.h, 9);
    ctx.fill();
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
    text(ctx, button.label, button.x + button.w / 2, button.y + button.h / 2 + 1,
      button.label.length > 18 ? 15 : 17, button.disabled ? COLORS.dim : '#ffffff', 'center');
  }
}

function drawTerrainTile(ctx, letter, x, y) {
  const px = BOARD_X + x * TILE;
  const py = BOARD_Y + y * TILE;
  ctx.fillStyle = TERRAIN_FILL[letter] || TERRAIN_FILL['.'];
  ctx.fillRect(px, py, TILE, TILE);
  // Deterministic speckle so tiles read as ground, not flat colour.
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  const seed = (x * 31 + y * 17) % 5;
  ctx.fillRect(px + 8 + seed * 9, py + 10 + seed * 7, 5, 3);
  ctx.fillRect(px + 40 - seed * 5, py + 44 - seed * 4, 6, 3);
  ctx.strokeStyle = 'rgba(20,40,55,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  ctx.save();
  ctx.translate(px + TILE / 2, py + TILE / 2);
  if (letter === 'R') {
    ctx.fillStyle = '#6d5b3f';
    for (const [ox, oy, r] of [[-14, 8, 11], [6, 12, 13], [14, -8, 9], [-8, -12, 8]]) {
      ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#97a86b';
    ctx.beginPath(); ctx.arc(4, 2, 7, 0, Math.PI * 2); ctx.fill();
  } else if (letter === 'H') {
    ctx.fillStyle = '#5d554b';
    ctx.beginPath();
    ctx.moveTo(-22, 18); ctx.lineTo(-4, -20); ctx.lineTo(8, -6); ctx.lineTo(20, -16); ctx.lineTo(24, 18);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath();
    ctx.moveTo(-9, -12); ctx.lineTo(-4, -20); ctx.lineTo(2, -11); ctx.closePath(); ctx.fill();
  } else if (letter === 'T') {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    for (const oy of [-12, 2, 16]) {
      ctx.beginPath();
      ctx.arc(-10, oy, 10, Math.PI * 0.15, Math.PI * 0.85);
      ctx.arc(12, oy, 10, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  } else if (letter === 'F') {
    ctx.fillStyle = 'rgba(240,248,250,0.65)';
    for (const [ox, oy, r] of [[-14, 4, 15], [8, -6, 17], [16, 12, 12], [-4, 14, 13]]) {
      ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (letter === 'B') {
    ctx.fillStyle = '#7a4b16';
    ctx.fillRect(-5, -6, 10, 26);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(0, -14, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,120,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -14, 17, 0, Math.PI * 2); ctx.stroke();
  } else if (letter === 'W') {
    ctx.strokeStyle = 'rgba(160,220,245,0.55)';
    ctx.lineWidth = 3;
    for (const oy of [-14, 0, 14]) {
      ctx.beginPath();
      ctx.moveTo(-24, oy);
      ctx.quadraticCurveTo(-12, oy - 7, 0, oy);
      ctx.quadraticCurveTo(12, oy + 7, 24, oy);
      ctx.stroke();
    }
  } else if (letter === 'S') {
    ctx.fillStyle = '#46524b';
    ctx.beginPath();
    ctx.moveTo(-20, 20); ctx.lineTo(-14, -14); ctx.lineTo(4, -22); ctx.lineTo(20, -6); ctx.lineTo(16, 20);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.moveTo(-8, -14); ctx.lineTo(2, 8); ctx.stroke();
  }
  ctx.restore();
}

// Distinct silhouettes per class and beast kind, drawn as vector shapes.
function drawUnitShape(ctx, unit) {
  const hero = unit.side === 'hero';
  const main = hero ? COLORS.hero : COLORS.enemy;
  const dark = hero ? COLORS.heroDark : COLORS.enemyDark;
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(0, 20, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.arc(0, 2, 21, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = main;
  ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.5;
  const kind = unit.kind;
  if (kind === 'warden') {
    ctx.beginPath();
    ctx.moveTo(0, -14); ctx.lineTo(11, -9); ctx.lineTo(11, 4); ctx.quadraticCurveTo(11, 13, 0, 16);
    ctx.quadraticCurveTo(-11, 13, -11, 4); ctx.lineTo(-11, -9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark; ctx.fillRect(-2, -11, 4, 22);
  } else if (kind === 'harpooner') {
    ctx.beginPath(); ctx.moveTo(-13, 13); ctx.lineTo(11, -13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(15, -15); ctx.lineTo(6, -14); ctx.lineTo(12, -6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-13, 13); ctx.lineTo(-6, 6); ctx.stroke();
  } else if (kind === 'keeper') {
    ctx.strokeRect(-8, -10, 16, 20);
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(0, -10); ctx.stroke();
  } else if (kind === 'stormcaller') {
    ctx.beginPath();
    ctx.moveTo(4, -16); ctx.lineTo(-8, 2); ctx.lineTo(-1, 2); ctx.lineTo(-5, 16);
    ctx.lineTo(9, -3); ctx.lineTo(1, -3); ctx.closePath(); ctx.fill();
  } else if (kind === 'scout') {
    ctx.beginPath(); ctx.arc(0, -2, 12, Math.PI, 0); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(-14, 14); ctx.lineTo(0, 6); ctx.lineTo(14, 14); ctx.lineTo(0, 11); ctx.closePath(); ctx.fill();
  } else if (kind === 'hound') {
    ctx.beginPath(); ctx.ellipse(-2, 4, 14, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(11, -4, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -10); ctx.lineTo(10, -17); ctx.lineTo(13, -10); ctx.closePath(); ctx.fill();
    ctx.fillRect(-12, 9, 4, 8); ctx.fillRect(4, 9, 4, 8);
  } else if (kind === 'husk') {
    ctx.beginPath(); ctx.arc(0, 4, 15, Math.PI, 0); ctx.fill();
    ctx.fillRect(-15, 4, 30, 9);
    ctx.strokeStyle = dark; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 6, 9, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 6, 4.5, Math.PI, 0); ctx.stroke();
  } else if (kind === 'archer') {
    ctx.beginPath(); ctx.arc(-2, 0, 14, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -10); ctx.lineTo(8, 10); ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(14, 0); ctx.lineWidth = 3.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(9, -4); ctx.lineTo(9, 4); ctx.closePath(); ctx.fill();
  } else if (kind === 'wraith') {
    ctx.beginPath();
    ctx.moveTo(-11, 14); ctx.quadraticCurveTo(-14, -12, 0, -15);
    ctx.quadraticCurveTo(14, -12, 11, 14); ctx.lineTo(5, 8); ctx.lineTo(0, 14); ctx.lineTo(-5, 8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(-4.5, -4, 2.6, 0, Math.PI * 2); ctx.arc(4.5, -4, 2.6, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'brute') {
    ctx.beginPath(); ctx.ellipse(0, 3, 16, 13, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-15, -6, 7, 0, Math.PI * 2); ctx.arc(15, -6, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.arc(-5, -2, 2.6, 0, Math.PI * 2); ctx.arc(5, -2, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-7, 6, 14, 3.5);
  } else if (kind === 'herald') {
    ctx.beginPath();
    ctx.moveTo(0, -18); ctx.lineTo(7, -6); ctx.lineTo(16, -11); ctx.lineTo(11, 2);
    ctx.lineTo(14, 15); ctx.lineTo(0, 9); ctx.lineTo(-14, 15); ctx.lineTo(-11, 2);
    ctx.lineTo(-16, -11); ctx.lineTo(-7, -6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawUnit(ctx, ui, unit) {
  const [cx, cy] = tileCenter(unit.x, unit.y);
  const done = unit.side === 'hero' && unit.acted && ui.battle.phase === 'player';
  ctx.save();
  ctx.translate(cx, cy - 2);
  if (done) ctx.globalAlpha = 0.45;
  if (ui.selected && ui.selected.id === unit.id) {
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.stroke();
  }
  if (unit.boss) {
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.stroke();
  }
  drawUnitShape(ctx, unit);
  ctx.restore();
  // HP bar with numbers: countable strength at a glance.
  const w = 50;
  const ratio = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(8,24,36,0.85)';
  ctx.fillRect(cx - w / 2, cy + 20, w, 13);
  ctx.fillStyle = ratio > 0.5 ? '#58d977' : ratio > 0.25 ? '#ffc857' : '#ff5d5d';
  ctx.fillRect(cx - w / 2 + 1, cy + 21, (w - 2) * ratio, 11);
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(4,24,36,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeText(unit.hp + '/' + unit.maxHp, cx, cy + 27);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(unit.hp + '/' + unit.maxHp, cx, cy + 27);
  if (unit.guard) text(ctx, 'GUARD', cx, cy - 30, 10, COLORS.gold, 'center');
}

function overlayTiles(ctx, tiles, fill) {
  ctx.fillStyle = fill;
  for (const key of tiles) {
    const [x, y] = key.split(',').map(Number);
    ctx.fillRect(BOARD_X + x * TILE + 2, BOARD_Y + y * TILE + 2, TILE - 4, TILE - 4);
  }
}

// Turn-order strip: every living unit as a chip, heroes first in the
// player phase, spent units dimmed, the selected one ringed in gold.
function drawTurnOrder(ctx, ui) {
  const battle = ui.battle;
  text(ctx, 'TURN ORDER', 24, 74, 14, COLORS.dim);
  const heroes = livingUnits(battle, 'hero');
  const enemies = livingUnits(battle, 'enemy');
  const ordered = battle.phase === 'enemy' ? [...enemies, ...heroes] : [...heroes, ...enemies];
  let x = 128;
  for (const unit of ordered.slice(0, 14)) {
    const spent = unit.side === 'hero' && unit.acted;
    ctx.fillStyle = unit.side === 'hero' ? COLORS.heroDark : COLORS.enemyDark;
    if (spent) ctx.globalAlpha = 0.4;
    roundRect(ctx, x, 58, 40, 32, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
    if (ui.selected && ui.selected.id === unit.id) {
      ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 3; ctx.stroke();
    }
    text(ctx, unit.glyph, x + 20, 71, 16, '#ffffff', 'center');
    text(ctx, String(unit.hp), x + 20, 84, 10, COLORS.dim, 'center');
    x += 46;
  }
}

function drawHeader(ctx, ui) {
  const battle = ui.battle;
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, STAGE_W, 52);
  text(ctx, 'TIDEGLASS COMMAND', 24, 27, 24, COLORS.gold);
  text(ctx, battle.title, 330, 27, 20, COLORS.ink);
  const phase = battle.result ? battle.result.toUpperCase()
    : battle.phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE';
  const phaseColor = battle.phase === 'player' && !battle.result ? COLORS.hero : COLORS.enemy;
  ctx.fillStyle = phaseColor;
  roundRect(ctx, 900, 9, 196, 34, 8);
  ctx.fill();
  text(ctx, phase, 998, 27, 18, '#06222e', 'center');
  text(ctx, 'TURN ' + battle.turn, 1190, 27, 20, COLORS.ink, 'center');
  drawTurnOrder(ctx, ui);
}

function unitCardLines(unit) {
  const base = unit.side === 'hero' ? HERO_CLASSES[unit.kind] : ENEMY_KINDS[unit.kind];
  return [
    unit.name + (unit.side === 'hero' ? '  Lv' + unit.level : '') + (unit.boss ? '  BOSS' : ''),
    'HP ' + unit.hp + '/' + unit.maxHp + '   ATK ' + unit.atk + '   DEF ' + unit.def,
    'MOVE ' + unit.move + '   RANGE ' + unit.range[0] + '-' + unit.range[1]
      + (unit.ability ? '   ' + unit.ability + (unit.cooldown ? ' (' + unit.cooldown + ')' : ' READY') : ''),
    base.blurb,
  ];
}

function drawSidePanel(ctx, ui) {
  const battle = ui.battle;
  ctx.fillStyle = COLORS.panel;
  roundRect(ctx, PANEL_X, 96, PANEL_W, 360, 12);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  const focus = ui.hoverUnit || ui.selected;
  let y = 122;
  if (focus) {
    const lines = unitCardLines(focus);
    text(ctx, (ui.hoverUnit && ui.selected && ui.hoverUnit.id !== ui.selected.id ? 'TARGET: ' : 'SELECTED: ') + lines[0],
      PANEL_X + 18, y, 21, focus.side === 'hero' ? COLORS.hero : COLORS.enemy);
    text(ctx, lines[1], PANEL_X + 18, y + 28, 18, COLORS.ink);
    text(ctx, lines[2], PANEL_X + 18, y + 54, 16, COLORS.dim);
    y = wrapText(ctx, lines[3], PANEL_X + 18, y + 80, PANEL_W - 36, 15, COLORS.dim, 20);
  } else {
    text(ctx, 'Select a keeper (click or Tab)', PANEL_X + 18, y, 19, COLORS.ink);
    y += 30;
  }
  // Damage forecast: the preview that makes positioning decisions real.
  if (ui.preview && ui.selected && ui.hoverUnit) {
    const p = ui.preview;
    ctx.fillStyle = 'rgba(255,200,87,0.14)';
    roundRect(ctx, PANEL_X + 14, y + 2, PANEL_W - 28, 86, 9);
    ctx.fill();
    text(ctx, 'FORECAST: ' + ui.selected.name + ' -> ' + ui.hoverUnit.name, PANEL_X + 26, y + 20, 16, COLORS.gold);
    text(ctx, 'Hit ' + p.hit + '%   Damage ' + p.damageMin + '-' + p.damageMax
      + '   Crit ' + p.critChance + '%' + (p.lethal ? '   LETHAL' : ''),
      PANEL_X + 26, y + 46, 17, COLORS.ink);
    text(ctx, p.canCounter
      ? 'Counter: ' + p.counterHit + '% for ' + p.counterDamage + ' damage'
      : 'No counterattack from this range',
      PANEL_X + 26, y + 70, 15, COLORS.dim);
    y += 96;
  }
  // Objective and counts stay visible all battle.
  const heroes = livingUnits(battle, 'hero').length;
  const enemies = livingUnits(battle, 'enemy').length;
  y = Math.max(y + 8, 330);
  text(ctx, 'OBJECTIVE', PANEL_X + 18, y, 14, COLORS.dim);
  y = wrapText(ctx, battle.brief, PANEL_X + 18, y + 22, PANEL_W - 36, 15, COLORS.ink, 20);
  text(ctx, 'Keepers alive: ' + heroes + '    Enemies left: ' + enemies
    + (battle.objective === 'endless' ? '    Wave: ' + battle.wave : ''),
    PANEL_X + 18, 438, 16, COLORS.gold);
}

function drawLegendAndLog(ctx, ui) {
  // Terrain legend under the board.
  const items = [
    ['R', 'Reef -20%'], ['H', 'High +10%/+2'], ['T', 'Pool +4 HP'],
    ['F', 'Fog -15%'], ['B', 'Beacon +2 HP'], ['W', 'Water blocked'],
  ];
  let x = 24;
  for (const [letter, label] of items) {
    ctx.fillStyle = TERRAIN_FILL[letter];
    ctx.fillRect(x, 664, 20, 20);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.strokeRect(x + 0.5, 664.5, 19, 19);
    text(ctx, label, x + 26, 675, 13.5, COLORS.dim);
    x += 26 + label.length * 7.4 + 14;
  }
  text(ctx, 'Blue = move range   Red = attack range   Orange = enemy danger   Tab = next keeper   E = end turn',
    24, 704, 14, COLORS.dim);
  // Battle log, newest last.
  ctx.fillStyle = 'rgba(10,34,51,0.9)';
  roundRect(ctx, 24, 720, 744, 66, 9);
  ctx.fill();
  const lines = ui.battle.log.slice(-3);
  lines.forEach((line, i) => text(ctx, line, 40, 738 + i * 19, 14.5, COLORS.ink));
  if (ui.message) wrapText(ctx, ui.message, PANEL_X, 646, PANEL_W, 15, COLORS.gold, 20);
  text(ctx, 'Click keeper -> blue tile moves -> red foe attacks.', PANEL_X, 700, 14, COLORS.dim);
  text(ctx, 'Flank for +10% hit. Cover and fog hide you.', PANEL_X, 722, 14, COLORS.dim);
  text(ctx, 'Campaign progress: mission ' + Math.min(ui.missionIndex + 1, 6) + ' of 6', PANEL_X, 744, 14, COLORS.dim);
}

function drawBattle(ctx, ui) {
  const battle = ui.battle;
  drawHeader(ctx, ui);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) drawTerrainTile(ctx, terrainLetter(battle.map, x, y), x, y);
  }
  if (ui.showDanger && ui.dangerTiles) overlayTiles(ctx, ui.dangerTiles, COLORS.danger);
  if (ui.selected && battle.phase === 'player' && !battle.result) {
    overlayTiles(ctx, attackTilesFrom(ui.selected, ui.selected.x, ui.selected.y), COLORS.attack);
    if (!ui.selected.moved) overlayTiles(ctx, reachableTiles(battle, ui.selected).keys(), COLORS.move);
  }
  // Keyboard cursor.
  if (ui.cursor) {
    ctx.strokeStyle = COLORS.cursor;
    ctx.lineWidth = 3;
    ctx.strokeRect(BOARD_X + ui.cursor[0] * TILE + 3, BOARD_Y + ui.cursor[1] * TILE + 3, TILE - 6, TILE - 6);
  }
  const sorted = [...battle.units].filter((u) => u.hp > 0).sort((a, b) => a.y - b.y);
  for (const unit of sorted) drawUnit(ctx, ui, unit);
  drawSidePanel(ctx, ui);
  drawButtons(ctx, ui);
  drawLegendAndLog(ctx, ui);
  // Floating combat text.
  for (const floater of ui.floaters) {
    const [cx, cy] = tileCenter(floater.x, floater.y);
    ctx.globalAlpha = Math.max(0, 1 - floater.age / 1100);
    text(ctx, floater.text, cx, cy - 34 - floater.age / 28, 22, floater.color, 'center');
    ctx.globalAlpha = 1;
  }
  if (ui.banner) {
    ctx.fillStyle = 'rgba(6,28,42,0.82)';
    ctx.fillRect(0, 330, STAGE_W, 110);
    text(ctx, ui.banner, STAGE_W / 2, 385, 52, COLORS.gold, 'center');
  }
}

function drawTitle(ctx, ui) {
  // Sea gradient backdrop with a lighthouse beam and fog banks.
  const gradient = ctx.createLinearGradient(0, 0, 0, STAGE_H);
  gradient.addColorStop(0, '#0a2e47');
  gradient.addColorStop(0.62, '#0e4a63');
  gradient.addColorStop(1, '#082233');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.fillStyle = 'rgba(255,233,168,0.20)';
  ctx.beginPath();
  ctx.moveTo(180, 150); ctx.lineTo(980, 60); ctx.lineTo(1040, 210); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8eef2';
  ctx.fillRect(158, 150, 44, 250);
  ctx.fillStyle = '#c94f4f';
  ctx.fillRect(158, 205, 44, 42);
  ctx.fillRect(158, 295, 44, 42);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(180, 138, 24, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(230,242,248,0.16)';
  for (const [x, y, r] of [[1050, 620, 110], [1180, 700, 130], [920, 730, 90], [180, 740, 120]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  text(ctx, 'TIDEGLASS COMMAND', STAGE_W / 2, 118, 72, COLORS.gold, 'center');
  text(ctx, 'Turn-based tactics: five lantern keepers against the fog beasts', STAGE_W / 2, 172, 24, COLORS.ink, 'center');
  const features = [
    '12x9 grid battles - move and attack ranges always shown',
    '5 keeper classes with abilities - 6 enemy kinds - boss finale',
    '6 campaign missions + Skirmish + Endless Waves',
    'Terrain matters: reef cover, high rocks, tide pools, fog banks',
    'Damage forecast, counterattacks, flanking, enemy AI',
  ];
  features.forEach((line, i) => text(ctx, line, STAGE_W / 2, 232 + i * 34, 21, COLORS.dim, 'center'));
  // Class roster chips with stats: countable depth on the title screen.
  const kinds = Object.keys(HERO_CLASSES);
  kinds.forEach((kind, i) => {
    const base = HERO_CLASSES[kind];
    const x = 150 + i * 202;
    ctx.fillStyle = 'rgba(10,40,60,0.88)';
    roundRect(ctx, x, 412, 186, 44, 9);
    ctx.fill();
    ctx.strokeStyle = COLORS.hero;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, base.name, x + 93, 427, 15.5, COLORS.hero, 'center');
    text(ctx, 'HP ' + base.hp + ' ATK ' + base.atk + ' MOV ' + base.move, x + 93, 446, 12.5, COLORS.dim, 'center');
  });
  drawButtons(ctx, ui);
  text(ctx, 'Mouse + keyboard. Works offline. Seed shown in battle for replays.', STAGE_W / 2, 728, 16, COLORS.dim, 'center');
  if (ui.campaignNote) text(ctx, ui.campaignNote, STAGE_W / 2, 756, 16, COLORS.gold, 'center');
}

function drawResult(ctx, ui) {
  const battle = ui.battle;
  const victory = battle.result === 'victory';
  const gradient = ctx.createLinearGradient(0, 0, 0, STAGE_H);
  gradient.addColorStop(0, victory ? '#0d3d33' : '#3d1220');
  gradient.addColorStop(1, '#081c2c');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  text(ctx, victory ? 'VICTORY' : battle.objective === 'endless' ? 'THE FOG PREVAILS' : 'DEFEAT',
    STAGE_W / 2, 150, 76, victory ? COLORS.gold : COLORS.enemy, 'center');
  text(ctx, battle.title, STAGE_W / 2, 216, 26, COLORS.ink, 'center');
  const heroes = livingUnits(battle, 'hero');
  const rows = [
    ['Turns taken', String(battle.turn)],
    ['Enemies defeated', String(battle.stats.kills)],
    ['Damage dealt', String(battle.stats.dealt)],
    ['Damage taken', String(battle.stats.taken)],
    ['Healing done', String(battle.stats.heals)],
    ['Keepers standing', heroes.length + ' of ' + battle.units.filter((u) => u.side === 'hero').length],
  ];
  if (battle.objective === 'endless') rows.push(['Waves survived', String(battle.wave - (victory ? 0 : 1))]);
  rows.forEach(([label, value], i) => {
    text(ctx, label, 480, 282 + i * 36, 21, COLORS.dim);
    text(ctx, value, 800, 282 + i * 36, 21, COLORS.ink, 'right');
  });
  text(ctx, 'SCORE  ' + battleScore(battle), STAGE_W / 2, 282 + rows.length * 36 + 16, 34, COLORS.gold, 'center');
  drawButtons(ctx, ui);
}

function drawHelp(ctx, ui) {
  ctx.fillStyle = 'rgba(4,20,32,0.94)';
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  text(ctx, 'HOW TO PLAY', STAGE_W / 2, 74, 44, COLORS.gold, 'center');
  const lines = [
    'Goal: defeat the enemy force on each map. Mission 6: defeat the Fog Herald.',
    'Each keeper may move once (blue tiles) and act once per Player Phase, in any order.',
    'Click a keeper, click a blue tile to move, click a red-range foe to attack.',
    'Hover a foe to read the forecast: hit %, damage band, crit, counterattack.',
    'Abilities: Warden heals and guards, Harpooner pierces cover at range 2-4,',
    'Lantern Keeper mends an ally, Stormcaller chains lightning, Scout strikes twice.',
    'Terrain: Reef Cover -20% to be hit, High Rock +10% hit and +2 damage,',
    'Tide Pool heals 4 HP, Fog Bank -15% to be hit, Beacon heals 2 HP.',
    'Flanking (ally opposite the foe) adds +10% hit. Defenders counterattack.',
    'Keys: Arrows/WASD move cursor, Enter/Space select, Tab next keeper,',
    '1 attack mode, 2 ability, 3 wait, E end turn, V danger overlay, M mute, H help.',
    'Campaign: survivors level up between missions (+3 HP, +1 ATK per level).',
    '',
    'Press H or Esc to return.',
  ];
  lines.forEach((line, i) => text(ctx, line, STAGE_W / 2, 140 + i * 40, 21, COLORS.ink, 'center'));
  text(ctx, MISSIONS.length + ' missions - ' + Object.keys(HERO_CLASSES).length + ' classes - '
    + Object.keys(ENEMY_KINDS).length + ' enemy kinds - ' + Object.keys(TERRAIN).length + ' terrain types',
    STAGE_W / 2, 740, 18, COLORS.dim, 'center');
}

// Entry point called every animation frame by main.js.
export function drawGame(ctx, ui) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  if (ui.screen === 'title') drawTitle(ctx, ui);
  else if (ui.screen === 'result') drawResult(ctx, ui);
  else if (ui.battle) drawBattle(ctx, ui);
  if (ui.showHelp) drawHelp(ctx, ui);
}
