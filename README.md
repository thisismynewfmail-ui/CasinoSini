# Neon Casino

A play-money casino that runs on your own computer: fifteen games on one 3D neon
street, with accounts, ranks, trophies, nightly jobs, jackpots and an admin room.
Chips have no cash value.

## Run it

```
pip install -r requirements.txt
python start.py
```

Open http://127.0.0.1:5005. The first account you create is the admin. Other devices
on the same network can join at the LAN address printed at start-up; switch that off,
or change the port, under **Control room > Network**.

Players are saved as files in `data/`. To keep them somewhere else, set
`CASINO_DATA_DIR`.

## The games

| Reels | Flights | Digs | Drops | Wheels |
|---|---|---|---|---|
| Genie's Gold | Aether Crash | Gem Mines | Crystal Plinko | Fortune Wheel |
| Neon Heist | Abyss | Temple Climb | Nova Drop | The Orrery |
| Dragon's Hoard | Getaway | Pirate's Cove | Lucky Cat | Carnival Six |

Every outcome is drawn and paid on the server before the browser animates it. Each
game shows its real odds and return under **Odds** or **Settings > How this game pays**.

## How it is put together

```
app/games/<id>.py            one game: rules, odds, actions, trophies, nightly jobs
app/games/core.py            what a game is made of
app/table.py                 takes bets and settles rounds on a player's record
app/economy.py               ranks, lamp, nightly bonus, jobs and the house match, trophies
app/store.py                 player files, settings, jackpot pools
app/server.py                pages and API

static/js/core/              effects, sound, shaders, the bar and controls, the 3D street
static/js/worlds/<world>.js  a background shader and its music
static/js/games/<id>.js      how a game looks and plays
static/css/games/<id>.css, templates/games/<id>.html, static/img/emblems/<id>.svg
```

To add a game, write those files and put its id in the list in `app/games/__init__.py`.
Its building, sign, trophies and jobs appear on the street by themselves.

There is no build step: edit, reload.

## Tests

```
python -m unittest
```

They cover the odds and returns of every game and the API from sign-up to payout. They
use a throwaway data folder, never yours.
