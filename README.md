<div align="center">

<img src="icons/icon-192.png" width="96" alt="Crownfall icon">

# CROWNFALL

**One king. The black court. Thirteen floors.**

A turn-based chess roguelike in pixel art. It runs in your browser, with no dependencies and no build step.

### [▶ Play it now](https://crownfall-kappa.vercel.app)

<img src="docs/board.png" width="800" alt="The King facing the black court on floor 5">

</div>

## What is it?

You are the lone White King, and every black piece wants you dead. Step one tile at a time, watch where
the court can strike, and fire your **Ember Burst** to cut them down. Clear 12 floors, then beat the boss on floor 13.

- ♟️ **Chess pieces, roguelike rules.** Enemies move like the pieces you know, but they have health.
- 🔥 **Aim your Ember Burst.** A spread shot you point by hand.
- ✨ **Boons and burdens.** Every pact makes you stronger and the court nastier.
- 🕯️ **Crossroads events.** Shrines, coffers and wagers between floors.
- 👑 **Two bosses.** The Hollow Regent and the Gilded Warden.
- 📅 **Daily challenge.** One seed a day, the same for everyone.
- 📱 **Desktop and phone.** Keyboard, mouse or touch. Installs as an app and works offline.

<table>
<tr>
<td><img src="docs/title.png" alt="Title screen"></td>
<td><img src="docs/aim.png" alt="Aiming the Ember Burst"></td>
</tr>
<tr>
<td align="center">Title screen</td>
<td align="center">Aiming an Ember Burst</td>
</tr>
</table>

<div align="center">
<img src="docs/boss.png" width="800" alt="The Hollow Regent on floor 13">
<br>The Hollow Regent, floor 13
</div>

## How to play

1. **Move** onto a highlighted tile. Stepping onto a piece strikes it.
2. **Read the board.** Hold `Tab` to see every threatened tile.
3. **Burst** with `F`, aim, then fire.
4. **Kindle** with `R` to recover embers.
5. **Choose a pact** after each floor and climb.

The first time you play, a short tutorial walks you through it.

| Input | Action |
|---|---|
| Click a tile, `WASD` `QEZC`, arrows or numpad | Step / strike |
| `F` or the BURST button | Aim, then `Space` / click / `Enter` to fire |
| `Shift` + direction | Burst that way |
| `Space` or right-click | Quick-fire toward the cursor |
| `R` or click your King | Kindle |
| Hold `Tab` | Show threats |
| `Esc` | Cancel / pause |

Keys can be rebound in **Settings > Key Bindings**. On touch screens, use the bar at the bottom.

## Run it yourself

```
git clone https://github.com/MAcemek/crownfall.git
cd crownfall
python -m http.server 5173
```

Open http://localhost:5173. A web server is needed, so opening `index.html` directly will not work.

## Development

```
npm test            # rules engine, turn manager and a headless bot that plays the game
npm run typecheck
```

| Folder | What's in it |
|---|---|
| `src/rules/` | Pure, seeded game logic |
| `src/scenes/` | Screens |
| `src/gfx/` | Sprites, font and particles, all drawn in code |
| `src/core/` | Input, audio, music and saves |

Debug flags: `?seed=1234`, `?floor=13`, `?debug=1`. Runs using `floor` or `debug` are not recorded.
If you add a file under `src/`, add it to `PRECACHE` in `sw.js` and bump `CACHE`.

## License

[MIT](LICENSE)
