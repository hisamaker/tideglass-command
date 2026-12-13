// Tideglass Command: static game data.
// Every class, enemy kind, terrain rule and campaign mission lives here so
// the rules modules stay small and the numbers are easy to balance.

// Board geometry: a fixed 12 by 9 grid keeps every mission readable at a
// glance and lets the whole battle fit one screen with no scrolling.
export const COLS = 12;
export const ROWS = 9;

// Terrain table. moveCost is the price of entering a tile (Infinity means
// impassable). cover lowers the chance to be hit, defense softens damage,
// heal restores HP at the start of the owner's phase.
export const TERRAIN = {
  '.': { name: 'Shore', moveCost: 1, cover: 0, defense: 0, heal: 0, passable: true },
  R: { name: 'Reef Cover', moveCost: 2, cover: 20, defense: 1, heal: 0, passable: true },
  H: { name: 'High Rock', moveCost: 2, cover: 10, defense: 1, heal: 0, passable: true, high: true },
  T: { name: 'Tide Pool', moveCost: 1, cover: 0, defense: 0, heal: 4, passable: true },
  F: { name: 'Fog Bank', moveCost: 1, cover: 15, defense: 0, heal: 0, passable: true, fog: true },
  B: { name: 'Beacon', moveCost: 1, cover: 10, defense: 1, heal: 2, passable: true },
  W: { name: 'Deep Water', moveCost: Infinity, cover: 0, defense: 0, heal: 0, passable: false },
  S: { name: 'Sea Stone', moveCost: Infinity, cover: 0, defense: 0, heal: 0, passable: false },
};

// The five keeper classes. range is [min, max] in Manhattan tiles.
// ability names the special action; cooldown is counted in own phases.
export const HERO_CLASSES = {
  warden: {
    name: 'Warden', glyph: 'W', hp: 36, atk: 10, def: 5, move: 4, range: [1, 1],
    ability: 'Bulwark Guard', cooldown: 3,
    blurb: 'Armoured front line. Bulwark Guard heals 7 and braces (+3 DEF).',
  },
  harpooner: {
    name: 'Harpooner', glyph: 'H', hp: 26, atk: 11, def: 2, move: 4, range: [2, 3],
    ability: 'Piercing Shot', cooldown: 3,
    blurb: 'Long harpoons from 2-3 tiles. Piercing Shot ignores cover.',
  },
  keeper: {
    name: 'Lantern Keeper', glyph: 'K', hp: 24, atk: 7, def: 2, move: 4, range: [1, 2],
    ability: 'Mend', cooldown: 2,
    blurb: 'Carries the light. Mend restores 11 HP to an ally within 3.',
  },
  stormcaller: {
    name: 'Stormcaller', glyph: 'S', hp: 23, atk: 12, def: 1, move: 4, range: [1, 2],
    ability: 'Chain Lightning', cooldown: 3,
    blurb: 'Glass cannon. Chain Lightning arcs to foes beside the target.',
  },
  scout: {
    name: 'Scout', glyph: 'C', hp: 27, atk: 9, def: 3, move: 6, range: [1, 1],
    ability: 'Twin Strike', cooldown: 2,
    blurb: 'Fastest feet on the shore. Twin Strike hits twice at 65%.',
  },
};

// The six fog-beast kinds the enemy AI fields.
export const ENEMY_KINDS = {
  hound: {
    name: 'Fog Hound', glyph: 'h', hp: 20, atk: 9, def: 1, move: 6, range: [1, 1],
    blurb: 'Fast pack hunter that rushes the weakest keeper.',
  },
  husk: {
    name: 'Brine Husk', glyph: 'u', hp: 34, atk: 10, def: 4, move: 3, range: [1, 1],
    blurb: 'Slow salt-crusted brute with a thick shell.',
  },
  archer: {
    name: 'Mist Archer', glyph: 'a', hp: 19, atk: 10, def: 1, move: 4, range: [2, 3],
    blurb: 'Shoots from the fog at 2-3 tiles and keeps its distance.',
  },
  wraith: {
    name: 'Tide Wraith', glyph: 'w', hp: 22, atk: 12, def: 0, move: 5, range: [1, 1],
    blurb: 'Glides far and hits hard, but shatters under focus fire.',
  },
  brute: {
    name: 'Coral Brute', glyph: 'b', hp: 44, atk: 13, def: 3, move: 3, range: [1, 1],
    blurb: 'Huge reef beast. Its slam splashes neighbours for half.',
  },
  herald: {
    name: 'Fog Herald', glyph: 'E', hp: 58, atk: 13, def: 4, move: 4, range: [1, 2],
    boss: true,
    blurb: 'Boss of the fog. Mends its beasts and strikes at 1-2 tiles.',
  },
};

// Six campaign missions. Map rows use the TERRAIN letters above.
// heroes/enemies list [kind, col, row]. objective is 'rout' (defeat every
// enemy) or 'boss' (defeat the Fog Herald). reinforcements arrive at the
// start of the named enemy phase.
export const MISSIONS = [
  {
    title: 'Mission 1: First Fog',
    objective: 'rout',
    brief: 'Fog Hounds have reached the shore. Rout the pack: defeat all 4 enemies.',
    map: [
      '............',
      '..R......R..',
      '....WW......',
      '.T..WW...F..',
      '.....B......',
      '..F......R..',
      '....WW......',
      '..R..WW..T..',
      '............',
    ],
    heroes: [['warden', 1, 4], ['harpooner', 0, 3], ['keeper', 0, 5], ['scout', 1, 6]],
    enemies: [['hound', 9, 2], ['hound', 10, 4], ['hound', 9, 6], ['archer', 11, 4]],
  },
  {
    title: 'Mission 2: Reef Ambush',
    objective: 'rout',
    brief: 'Brine Husks hide in the reef. Reef Cover: -20% to be hit. Defeat all 5 enemies.',
    map: [
      '..R....R....',
      '.RRR..RRR...',
      '....HH......',
      '..R.HH..F...',
      '.T....B..R..',
      '..F......RR.',
      '....SS......',
      '.R..SS...R..',
      '....T....F..',
    ],
    heroes: [['warden', 1, 4], ['harpooner', 0, 2], ['keeper', 0, 6], ['stormcaller', 1, 5], ['scout', 2, 7]],
    enemies: [['husk', 8, 1], ['hound', 9, 3], ['archer', 11, 2], ['husk', 8, 6], ['hound', 10, 7]],
  },
  {
    title: 'Mission 3: The High Rocks',
    objective: 'rout',
    brief: 'Hold the High Rocks: +10% hit and +2 damage from above. Defeat all 6 enemies.',
    map: [
      '....HH......',
      '..R.HH...F..',
      '....HH..WW..',
      '.F......WW..',
      '..T..B......',
      '.....HH..R..',
      '..R..HH.....',
      '....HH...T..',
      '.F.......R..',
    ],
    heroes: [['warden', 2, 4], ['harpooner', 1, 3], ['keeper', 0, 4], ['stormcaller', 1, 5], ['scout', 2, 6]],
    enemies: [['hound', 8, 1], ['archer', 10, 2], ['wraith', 9, 4], ['husk', 8, 6], ['hound', 10, 7], ['archer', 11, 5]],
    reinforcements: [{ turn: 3, units: [['hound', 11, 0], ['hound', 11, 8]] }],
  },
  {
    title: 'Mission 4: Tide Pools',
    objective: 'rout',
    brief: 'Tide Pools heal 4 HP each phase. A Coral Brute guards the pools. Defeat all 7 enemies.',
    map: [
      '.T...FF...T.',
      '...R.FF.R...',
      '..WW....WW..',
      '.T.WW..WW.T.',
      '.....B......',
      '.R...FF...R.',
      '..WW.FF.WW..',
      '...R....R...',
      '.T...HH...T.',
    ],
    heroes: [['warden', 1, 4], ['harpooner', 0, 3], ['keeper', 0, 5], ['stormcaller', 1, 6], ['scout', 2, 4]],
    enemies: [['brute', 8, 4], ['wraith', 7, 2], ['archer', 11, 3], ['hound', 7, 6], ['husk', 10, 5], ['hound', 8, 1], ['archer', 11, 6]],
  },
  {
    title: 'Mission 5: Fog Crossing',
    objective: 'rout',
    brief: 'Fog Banks hide both sides: -15% to be hit inside. Reinforcements land on turn 3. Defeat all enemies.',
    map: [
      '..FF....FF..',
      '.FFFF..FFFF.',
      '..FF.RR.FF..',
      '....R..R....',
      '.T...B....T.',
      '....R..R....',
      '..FF.RR.FF..',
      '.FFFF..FFFF.',
      '..FF....FF..',
    ],
    heroes: [['warden', 1, 4], ['harpooner', 0, 2], ['keeper', 0, 6], ['stormcaller', 1, 5], ['scout', 2, 3]],
    enemies: [['wraith', 9, 2], ['hound', 8, 4], ['archer', 11, 4], ['husk', 9, 6], ['wraith', 10, 7], ['hound', 8, 1]],
    reinforcements: [{ turn: 3, units: [['hound', 11, 1], ['archer', 11, 7], ['wraith', 11, 4]] }],
  },
  {
    title: 'Mission 6: The Fog Herald',
    objective: 'boss',
    brief: 'Finale: defeat the Fog Herald. It mends its beasts each phase, so focus your fire.',
    map: [
      '..R..HH..R..',
      '....HHHH....',
      '.F...HH...F.',
      '...R....R...',
      '.T...B....T.',
      '...R....R...',
      '.F...HH...F.',
      '....HHHH....',
      '..R..HH..R..',
    ],
    heroes: [['warden', 1, 4], ['harpooner', 0, 3], ['keeper', 0, 5], ['stormcaller', 1, 6], ['scout', 2, 4]],
    enemies: [['herald', 9, 4], ['brute', 8, 2], ['wraith', 9, 6], ['archer', 11, 2], ['archer', 11, 6], ['hound', 8, 7], ['husk', 8, 1]],
    reinforcements: [{ turn: 4, units: [['hound', 11, 0], ['hound', 11, 8]] }],
  },
];

// Skirmish and Endless Waves reuse this open shore with seeded spawns.
export const SKIRMISH_MAP = [
  '..R......R..',
  '....HH......',
  '.F..HH...F..',
  '...WW..WW...',
  '.T...B....T.',
  '...WW..WW...',
  '.F.......F..',
  '....RR......',
  '..R......R..',
];

// Combat constants shared by preview, resolution and tests.
export const COMBAT = {
  baseHit: 85,
  minHit: 30,
  maxHit: 100,
  highGroundHit: 10,
  highGroundDamage: 2,
  flankHit: 10,
  critChance: 10,
  critMultiplier: 1.5,
  counterDamageShare: 0.7,
  healAmount: 11,
  guardHeal: 7,
  guardDefense: 3,
  chainShare: 0.5,
  twinShare: 0.65,
  bruteSplashShare: 0.5,
  heraldMend: 6,
};
