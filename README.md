# CROWNFALL

A small turn-based chess roguelike. You are a lone White King with a handful of embers;
the black court wants you dead. Survive 12 floors and topple the Hollow Regent.

## Play locally

ES modules need a web server (opening `index.html` from disk will not work):

```
python -m http.server 5173
```

then open http://localhost:5173.

## Tests

```
npm test
```

Runs the rules-engine tests and a headless bot simulation with Node's built-in test runner.
No dependencies.

## Controls

| Input | Action |
|---|---|
| Left-click adjacent tile / WASD QEZC / arrows / numpad | Step (stepping onto a piece strikes it) |
| Right-click or Space | Ember Burst toward the cursor |
| Shift + direction | Ember Burst in that direction |
| Click your King or R | Kindle (recover embers) |
| Hold Tab | Show every threat |
| Esc | Pause |

Debug URL flags: `?seed=1234`, `?floor=13`, `?debug=1` (FPS; K kills the enemy king, H sets its hp to 15 / 6 / 1).
