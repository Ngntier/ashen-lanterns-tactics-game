# ashen-lanterns-tactics-game

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Ngntier/ashen-lanterns-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/Ngntier/ashen-lanterns-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

Ashen Lanterns — Siege of the Drowned Bell: five lantern-keepers hold a flooded causeway against mire wraiths in speed-order turn-based tactics with terrain, forecasts and abilities.

## Run it

```sh
node serve.ts
```

---

# Ashen Lanterns — Siege of the Drowned Bell

A complete turn-based tactics game in the browser. Five lantern-keepers hold a flooded
causeway against the mire wraiths: every unit acts in speed order, terrain gives cover and
high ground, every strike is forecast before you commit, and the Drowned Bell must not fall.

## Play

```sh
node serve.ts          # serves game/ at http://localhost:8080
```

Then open the page in desktop Chrome. The game is static files only — no build step,
no network requests, all art drawn on canvas and all sound synthesised with WebAudio.

## How to play

- **Turn order** (right panel): units act one at a time, fastest first. The lit portrait is acting now.
- **Move, then act**: blue tiles are move range, red tiles are attack range from where you stand.
  Click to move (in steps, if you like), click a wraith in range to lock a **strike forecast**
  (hit chance, damage, crit, counterattack), then confirm — nothing is spent until you do.
- **Abilities** (Q, with cooldowns): Shield Bash stuns, Piercing Shot ignores cover at range 2–4,
  Mend heals and cleanses, Ember Bomb burns a 3×3 blast, Gale Dash grants +4 movement.
- **Terrain matters**: pines and ruins give cover and block ranged shots; mounds give high ground;
  black water stops everyone but the Tidecaller; bridges are exposed. Flanking raises hit chance,
  and allies beside the Warden gain +2 defence.
- **Defend the bell**: husks and brutes batter it when no keeper is in reach. Bell at 0 HP, or every
  keeper fallen, loses the siege. Rout the wraiths (Map I) or destroy the Bellwraith (Map II) to win.
- **Keyboard**: WASD/arrows move the cursor, Enter confirms, Esc cancels, Q ability, U undo move,
  E end turn, Tab inspects units, H help, M sound, R restart. Full mouse play too.
- Two maps × three difficulties (Story / Normal / Hard), chosen at the war table.

## Layout

- `game/index.html` + `game/style.css` — page shell and panels
- `game/src/data.js` — terrain, classes, maps, difficulties (static tables)
- `game/src/state.js` — battle construction and initiative order
- `game/src/rules.js` — movement flood-fill, line of sight, forecasts, damage, status, win/lose
- `game/src/ai.js` — wraith decision-making over the same forecast math the player sees
- `game/src/render.js` — canvas painting: terrain, overlays, silhouettes, effects
- `game/src/ui.js` — DOM panels, forecast card, menu/help/end overlays
- `game/src/input.js` — mouse/keyboard translation
- `game/src/audio.js` — WebAudio synthesis (bell tolls, bows, bombs, chimes)
- `game/src/main.js` — boot, animation clock, activation flow, player actions
- `main.ts` — hand-in: copies `game/` + `screenshots/` to the output dir, writes `dossier.json`
- `serve.ts` — tiny static server for local play
- `screenshots/` — real browser renders of the game

## Hand-in check

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nelit-ganti&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
