# Grimoire Royale

A 3D battle royale in the browser where spellbooks are the weapons. Drop from a flying book onto an island with 23 computer-controlled mages, loot chests, outrun the storm, and be the last one standing.

**Every spell you cast evolves your book.** Each cast adds a page (a hit adds another) and a little power. When the book is full you choose one of two evolutions. There are 7 books with 3 evolutions each.

## Play

Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

There is nothing to install or build.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| WASD | Move | Q | Conjure wall |
| Mouse / click | Aim / cast | C | Conjure ramp |
| Space | Jump, glide | Z / X | Choose an evolution |
| E | Open chest, take book | 1–4, wheel | Switch book |
| M | Map | Esc | Pause |

On phones and tablets, use the left thumb to move and drag on the right to look.

## Code

- `js/data.js`: books, evolutions, storm timing, difficulty. Change balance here.
- `js/world.js`: island, places, collision
- `js/mages.js`: movement, spells, evolution, loot, bots
- `js/hud.js`, `js/game.js`: interface, input, camera, match flow
- `js/audio.js`: synthesised sound
- `vendor/`: three.js r159 (MIT)
