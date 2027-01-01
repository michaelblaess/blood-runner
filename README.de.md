# Blood Runner

<p align="center">
  <img src="docs/flags/gb.svg" height="13" alt=""> <a href="README.md">English</a> ·
  <img src="docs/flags/de.svg" height="13" alt=""> <b>Deutsch</b>
</p>

---

[![Drei Szenen: Gegner über dem Mutterschiff, Explosionen und die mechanische Krabbe als Endgegner](docs/screenshot.jpg)](https://www.michaelblaess.de/spiele/blood-runner/?lang=de)

Ein kleiner Weltraum-Shooter für den Browser, wie man ihn vom Atari ST und C64 kennt. Ein Level, ein Endgegner, rund 75 Sekunden.

**[Blood Runner im Browser spielen](https://www.michaelblaess.de/spiele/blood-runner/?lang=de)**

**Das ist nur ein kleines KI-Experiment** zu meinem Blogbeitrag [Blood vs Rattle - zwei neue Programmiersprachen im Vergleich](https://www.michaelblaess.de/blog/blood-vs-rattle/). Die Frage war, wie gut Claude mit [Blood](https://github.com/anomalyco/blood) zurechtkommt, einer Sprache, die erst seit zehn Tagen öffentlich ist.

Die Spiellogik ist komplett in Blood geschrieben und nach WebAssembly kompiliert: Bewegung, Gegner, Treffer, Wellen und Punkte. JavaScript zeichnet nur das Bild, spielt den Ton ab und reicht die Eingabe weiter.

## Lokal spielen

```sh
python -m http.server 8000 -d web
```

Danach http://localhost:8000 öffnen. Pfeiltasten oder WASD, am Handy mit dem Finger ziehen. Geschossen wird von selbst, P macht Pause, M schaltet den Ton aus.

Die Links zu Blogbeitrag, Impressum und Datenschutz funktionieren nur auf meiner Webseite.

## Bauen

Du brauchst Docker. Das Skript installiert Blood 0.0.30 in einem Container, führt `blood check` und `blood test` aus und schreibt `web/game.wasm`:

```sh
sh build.sh
node bot.mjs
```

`bot.mjs` spielt das Spiel ohne Browser, ein paar Mal mit einem Bot, der ausweicht, und einmal ganz ohne Eingabe.

Die Grafiken kommen aus einem Blender-Skript (`art/build.py`, getestet mit Blender 5.3), `art/pack.py` packt sie in einen Atlas:

```sh
blender -b --factory-startup --python-exit-code 1 -P art/build.py
python art/pack.py
```

## Was liegt wo?

| Pfad | Inhalt |
|---|---|
| `game/main.blood` | die ganze Spiellogik, mit Tests |
| `web/` | die fertige Seite: Zeichnen, Ton, Eingabe, Grafiken |
| `art/` | Blender-Skript für Schiffe, Endgegner und Mutterschiff |
| `bot.mjs` | spielt das Spiel ohne Browser |

## Gut zu wissen

- Blood ist Pre-Alpha. Eine neuere Version lehnt diesen Code vielleicht ab.
- Der Code ist mit Claude Code entstanden, die Musik mit einem KI-Musikmodell.
- Das ist ein privates Experiment und hat mit Anomaly und dem Rust-Projekt nichts zu tun. Ohne Gewähr.

## Lizenz

[Apache 2.0](LICENSE)
