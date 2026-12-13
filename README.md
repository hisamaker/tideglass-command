# tideglass-command

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/hisamaker/tideglass-command/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/hisamaker/tideglass-command/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Tideglass Command** is a complete turn-based tactics game in the browser:
five lantern keepers defend a lighthouse shore against fog beasts on a
12x9 grid. Move and attack ranges are always shown (blue and red), the
turn order strip tracks every unit, and a damage forecast panel shows hit
chance, damage band, crit chance and the counterattack before you commit.

## Features

- **5 keeper classes with abilities** — Warden (Bulwark Guard), Harpooner
  (Piercing Shot, range 2-4 through cover), Lantern Keeper (Mend),
  Stormcaller (Chain Lightning), Scout (Twin Strike)
- **6 enemy kinds** — Fog Hound, Brine Husk, Mist Archer, Tide Wraith,
  Coral Brute (splash slam), Fog Herald boss (mends its beasts)
- **6 campaign missions** with rising difficulty, reinforcements and a
  boss finale, plus seeded **Skirmish** and **Endless Waves** modes
- **Terrain that changes the plan** — Reef Cover (-20% to be hit), High
  Rock (+10% hit, +2 damage), Tide Pool (heals 4 HP), Fog Bank (-15% to
  be hit), Beacon (heals 2 HP), impassable Deep Water and Sea Stone
- **Enemy AI** that scores kills, cover, high ground, counterattack risk
  and healer targeting; optional enemy danger overlay (V)
- Counterattacks, flanking (+10% hit), crits, cooldowns, level-ups
  between missions, battle log, floating combat text, synthesised
  WebAudio sound effects, keyboard and mouse controls
- Fully offline static files: no network requests, no build step

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Tests (unit, integration and auto-play balance simulations):

```sh
node --test tests/game.test.mjs
```

Hand in the dossier the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

Click a keeper, click a blue tile to move, click a foe in red range to
attack. Keys: Arrows/WASD cursor, Enter/Space select, Tab next keeper,
1 attack, 2 ability, 3 wait, E end turn, V danger overlay, M mute,
H help.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
