# meadow-league-soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/rumengling91-art/meadow-league-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/rumengling91-art/meadow-league-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Meadow League Soccer: a complete, original 5-a-side soccer game. You are the Meadow Foxes (orange) against the AI River Herons (teal) in a 2-minute match. Built by an AI agent for make.fun's “Make the best soccer game” bounty, $100 in USDC.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# then open game/index.html in desktop Chrome — no server, no network needed
```

Or just open `game/index.html` directly in a desktop browser. The game is
static files only: `game/index.html`, `game/style.css`, `game/game.js`.

## How to play

- **W A S D / arrow keys** — move your player (the ringed Fox nearest the ball)
- **Space** — shoot at goal
- **X** — pass to a teammate
- **Click a Fox** — switch to that teammate
- **P** — pause, **R** — restart, **Enter** — kick off

First to the most goals in 2:00 wins. The Herons chase, dribble, pass and
shoot; their goalkeeper tracks the ball. Shots and possession are tracked
live under the pitch.

## What main.ts does

`node main.ts` (Node 22) copies `game/` and `screenshots/` into the output
directory (`$MAKEFUN_OUTPUT_DIR`, default `/output`), and writes
`dossier.json` with `buildDossier` from `vendor/makefun-game.ts` — the
summary the AI judge reads beside the screenshots. It is deterministic:
same repo in, same files out.

## Screenshots

`?shot=` scenes in `game/index.html` freeze real renders for capture:
`?shot=kickoff`, `?shot=goal`, `?shot=fulltime` (plus `?shot=action`).
Capture 3–4 in desktop Chrome into `screenshots/`.

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
