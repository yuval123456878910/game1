# Grimoire Royale

A 3D battle royale in the browser where spellbooks are the weapons. Drop from a flying book onto an island with friends and computer-controlled mages, loot chests, outrun the storm, and be the last one standing.

**Every spell you cast evolves your book.** Each cast adds a page (a hit adds another) and a little power. When the book is full you choose one of two evolutions. There are 9 kinds of book with 3 evolutions each.

Play now: https://grimoire-royale.onrender.com (the free server sleeps when idle and takes about a minute to wake)

**Play with friends.** Make a room and send the link, or use quick match. Up to 16 people share a match, and computer mages fill the empty places.

**Your own books.** Every player owns a library and starts each match with up to two books from it. When your round ends there is a 15% chance (30% for a win) to forge a stronger copy of the book you cast most: a higher tier and one extra perk.

**Clans.** Start one or join with a code. Clan mates wear the same tag, cannot hurt each other and win together (the room host can switch this off).

**Accounts.** A username and password keep your books and clan on every device.

**Building.** Only two rare special books can build: the Rampart Scroll raises walls and the Stairway Saga raises ramps. Find them on the island.

## Run

    npm install
    npm start        # http://localhost:8000
    npm test

Opening `index.html` directly also works, for solo play only.

Settings (environment variables): `PORT`, `SAVE_SECRET` (long random text that signs player saves; keep it the same between restarts), `DATABASE_URL` (Postgres, where players, clans and accounts are stored), `DATA_FILE` (a file used instead when there is no database), `MAX_ROOMS`.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| WASD | Move | Z / X | Choose an evolution |
| Mouse / click | Aim / cast | 1–4, wheel | Switch book |
| Space | Jump, glide | M | Map |
| E | Open chest, take book | Esc | Pause |

On phones and tablets, use the left thumb to move and drag on the right to look.

## Code

- `js/data.js`: books, evolutions, storm timing, difficulty. Change balance here.
- `server.js`: web server, rooms, clans, saves
- `js/sim.js`: the match as the server runs it (the server decides hits, health and loot)
- `js/net.js`, `js/panels.js`: connection, lobby, library and clan screens
- `js/profile.js`: owned books and forging
- `js/world.js`: island, places, collision
- `js/mages.js`: movement, spells, evolution, loot, bots
- `js/hud.js`, `js/game.js`: interface, input, camera, match flow
- `js/audio.js`: synthesised sound
- `vendor/`: three.js r159 (MIT)
