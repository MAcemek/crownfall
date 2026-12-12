# CROWNFALL

A small turn-based chess roguelike. You are a lone White King with a handful of embers;
the black court wants you dead. Survive 13 floors (12 courts, then the Hollow Regent) and topple the Regent.

## Play locally

ES modules need a web server (opening `index.html` from disk will not work):

```
python -m http.server 5173
```

then open http://localhost:5173.

## Tests

```
npm test
npm run typecheck
```

`npm test` runs the rules-engine tests, the turn-manager tests and a headless bot simulation with
Node's built-in test runner (about 90 s; no dependencies). `npm run typecheck` runs TypeScript 5
(fetched on demand through `npx`) over `src/rules/**` and `src/types.js`.

## Controls

Defaults; the primary keys can be rebound in SETTINGS > KEY BINDINGS (saved in your browser).
Arrow keys, numpad and Enter always work as well.

| Input | Action |
|---|---|
| Left-click a highlighted tile / WASD QEZC / arrows / numpad | Step (stepping onto a piece strikes it; gold brackets mark a 2-tile Procession stride) |
| F or the BURST button | Aim mode: aim with the mouse or arrow keys, Space / click / Enter fires |
| Mouse wheel or arrows in aim mode | Rotate the aim |
| Esc or right-click in aim mode | Cancel aiming (Esc outside aim mode pauses) |
| Space or right-click (outside aim mode) | Quick-fire an Ember Burst toward the cursor |
| Shift + direction | Ember Burst in that direction |
| Click your King or R | Kindle (recover embers) |
| Hold Tab | Show every threat |
| Esc | Pause (resume, restart, settings, how to play, main menu) |

The bottom action bar (BURST / KINDLE / THREATS / MENU) is also the touch control scheme: tap a tile to
move, tap BURST then drag to aim and tap FIRE, tap CANCEL to back out. On short landscape screens the
canvas scales to fill the window.

## Debug

URL flags: `?seed=1234` (fixed seed), `?floor=13` (jump to a floor, taking random pacts on the way),
`?debug=1` (FPS and turn state; K kills the enemy king or Regent, H sets its hp to 15 / 6 / 1).
Runs started with `?floor=` or played with `?debug=1` are practice runs: the end screen says
"PRACTICE - NOT RECORDED" and they never touch your wins, unlocks or high scores. Runs with no turns
played and no kills (for example an immediate restart) are never recorded either.
The page exposes `window.__crownfall` for poking at the live app from the console.
