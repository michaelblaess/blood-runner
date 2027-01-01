# Blood Runner

<p align="center">
  <img src="docs/flags/gb.svg" height="13" alt=""> <b>English</b> ·
  <img src="docs/flags/de.svg" height="13" alt=""> <a href="README.de.md">Deutsch</a>
</p>

---

[![Three scenes: enemies above the mothership, explosions, and the mechanical crab as the boss](docs/screenshot.jpg)](https://www.michaelblaess.de/spiele/blood-runner/?lang=en)

A small vertical shoot 'em up for the browser, in the spirit of the Atari ST and C64 classics. One level, one boss, about 75 seconds.

**[Play Blood Runner in your browser](https://www.michaelblaess.de/spiele/blood-runner/?lang=en)**

**This is just a small AI experiment** to go with my blog post [Blood vs Rattle - two new programming languages compared](https://www.michaelblaess.de/en/blog/blood-vs-rattle/). The question was how well Claude gets along with [Blood](https://github.com/anomalyco/blood), a language that had been public for ten days.

All of the game logic is written in Blood and compiled to WebAssembly: movement, enemies, collisions, waves and score. JavaScript only draws the picture, plays the sound and passes the input on.

## Play locally

```sh
python -m http.server 8000 -d web
```

Then open http://localhost:8000. Arrow keys or WASD, on a phone drag with your finger. The ship fires by itself, P pauses, M mutes the sound.

The links to the blog post, imprint and privacy page only work on my website.

## Build

You need Docker. The script installs Blood 0.0.30 in a container, runs `blood check` and `blood test` and writes `web/game.wasm`:

```sh
sh build.sh
node bot.mjs
```

`bot.mjs` plays the game without a browser, a few runs with a dodging bot and one without any input.

The sprites come from a Blender script (`art/build.py`, tested with Blender 5.3), `art/pack.py` packs them into an atlas:

```sh
blender -b --factory-startup --python-exit-code 1 -P art/build.py
python art/pack.py
```

## What is where

| Path | Content |
|---|---|
| `game/main.blood` | the whole game logic, with tests |
| `web/` | the finished page: drawing, sound, input, sprites |
| `art/` | Blender script for ships, boss and mothership |
| `bot.mjs` | plays the game without a browser |

## Good to know

- Blood is pre-alpha. A newer version may refuse this code.
- The code was written with Claude Code, the music was generated with an AI music model.
- This is a private experiment and has nothing to do with Anomaly or the Rust project. No warranty.

## License

[Apache 2.0](LICENSE)
